use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::Arc;

use russh::client;
use russh::keys::ssh_key;
use russh::keys::{decode_secret_key, PrivateKeyWithHashAlg};
use russh::ChannelMsg;
use serde::Serialize;

use crate::agent::AgentContext;
use crate::audit::AuditLog;
use crate::error::{AppError, Result};
use crate::hostkey;
use crate::hosts::HostStore;
use crate::identities::IdentityStore;
use crate::known_hosts::{self, Verdict};
use crate::model::{AuthMethod, Host};
use crate::util::blocking;
use crate::vault::{SecretKind, Vault};

#[derive(Debug, Clone, Serialize)]
pub struct CommandOutput {
    pub stdout: String,
    pub stderr: String,
    pub exit_status: Option<i32>,
    pub exit_signal: Option<String>,
}

/// Why the host key check refused a connection, so connect can report it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
enum KeyOutcome {
    Pending = 0,
    Trusted,
    Changed,
    Rejected,
    Revoked,
    Unreadable,
}

impl KeyOutcome {
    fn from_u8(v: u8) -> Self {
        match v {
            1 => Self::Trusted,
            2 => Self::Changed,
            3 => Self::Rejected,
            4 => Self::Revoked,
            5 => Self::Unreadable,
            _ => Self::Pending,
        }
    }
}

const PROMPT_IDLE: u8 = 0;
const PROMPT_OPEN: u8 = 1;
const PROMPT_DONE: u8 = 2;
/// `connect_progress` gave up (timeout or its future was dropped). russh keeps
/// the handshake running in its own task, so a late host key check must not ask
/// the user or save anything for a connection that already failed.
const PROMPT_ABANDONED: u8 = 3;

/// State shared between the handshake's host key check and `connect_progress`.
#[derive(Default)]
struct KeyCheck {
    outcome: AtomicU8,
    prompt: AtomicU8,
}

impl KeyCheck {
    fn set(&self, outcome: KeyOutcome) {
        self.outcome.store(outcome as u8, Ordering::SeqCst);
    }
    fn outcome(&self) -> KeyOutcome {
        KeyOutcome::from_u8(self.outcome.load(Ordering::SeqCst))
    }
    fn abandoned(&self) -> bool {
        self.prompt.load(Ordering::SeqCst) == PROMPT_ABANDONED
    }
    fn advance(&self, from: u8, to: u8) -> bool {
        self.prompt
            .compare_exchange(from, to, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
    }
}

/// Marks the key check abandoned when `connect_progress` stops waiting for the
/// handshake without a result (timeout, or the caller dropped the future). A
/// question that is already on screen stays answerable.
struct AbandonGuard(Option<Arc<KeyCheck>>);

impl Drop for AbandonGuard {
    fn drop(&mut self) {
        if let Some(check) = self.0.take() {
            let _ = check.advance(PROMPT_IDLE, PROMPT_ABANDONED)
                || check.advance(PROMPT_DONE, PROMPT_ABANDONED);
        }
    }
}

pub struct ClientHandler {
    host: String,
    port: u16,
    check: Arc<KeyCheck>,
    agent: Option<Arc<AgentContext>>,
    _via: Option<Arc<client::Handle<ClientHandler>>>,
    forwarded: Option<ForwardedTx>,
}

pub struct ForwardedChannel {
    pub channel: russh::Channel<client::Msg>,
    pub address: String,
    pub port: u32,
}

pub type ForwardedTx = tokio::sync::mpsc::UnboundedSender<ForwardedChannel>;

impl ClientHandler {
    async fn save_key(&self, key: &ssh_key::PublicKey) {
        let (host, port, key) = (self.host.clone(), self.port, key.clone());
        let (h, p) = (host.clone(), port);
        if let Err(e) = blocking(move || known_hosts::append(&host, port, &key)).await {
            tracing::warn!("saving the host key failed: {e}");
            hostkey::notify_save_failed(&h, p, &e.to_string());
        }
    }
}

impl client::Handler for ClientHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &ssh_key::PublicKey,
    ) -> std::result::Result<bool, Self::Error> {
        if self.check.abandoned() {
            return Ok(false);
        }
        let (host, port) = (self.host.clone(), self.port);
        let fp = server_public_key
            .fingerprint(ssh_key::HashAlg::Sha256)
            .to_string();
        let key_type = server_public_key.algorithm().as_str().to_string();

        let verified = {
            let (host, key) = (host.clone(), server_public_key.clone());
            blocking(move || known_hosts::verify(&host, port, &key)).await
        };
        let verdict = match verified {
            Ok(v) => v,
            Err(e) => {
                tracing::error!("reading known hosts failed for {host}:{port}: {e}, refused");
                self.check.set(KeyOutcome::Unreadable);
                return Ok(false);
            }
        };

        match verdict {
            Verdict::Trusted => {
                self.check.set(KeyOutcome::Trusted);
                Ok(true)
            }
            Verdict::Changed(saved) => {
                // Covers a same-algorithm mismatch and a known host suddenly
                // offering another algorithm (possible downgrade MITM).
                let lines: Vec<usize> = saved.iter().map(|e| e.line).collect();
                tracing::error!(
                    "Host key CHANGED for {host}:{port} (known_hosts lines {lines:?}), fingerprint {fp}, refused"
                );
                self.check.set(KeyOutcome::Changed);
                if !self.check.abandoned() {
                    hostkey::notify_changed(&host, port, &key_type, &fp, &saved);
                }
                Ok(false)
            }
            Verdict::Revoked => {
                tracing::error!("Host key of {host}:{port} ({fp}) is marked @revoked, refused");
                self.check.set(KeyOutcome::Revoked);
                Ok(false)
            }
            Verdict::Unknown => {
                if !self.check.advance(PROMPT_IDLE, PROMPT_OPEN) {
                    tracing::info!(
                        "connect to {host}:{port} was abandoned, the new host key is not asked about"
                    );
                    return Ok(false);
                }
                let decision = hostkey::ask(&host, port, &key_type, &fp).await;
                self.check.advance(PROMPT_OPEN, PROMPT_DONE);
                match decision {
                    None => {
                        tracing::info!("TOFU: new host {host}:{port} accepted, fingerprint {fp}");
                        self.save_key(server_public_key).await;
                        self.check.set(KeyOutcome::Trusted);
                        Ok(true)
                    }
                    Some(d) if d.accept => {
                        tracing::info!(
                            "user trusted new host {host}:{port} ({fp}){}",
                            if d.save {
                                ", saved to known_hosts"
                            } else {
                                " for this connection"
                            }
                        );
                        if d.save {
                            self.save_key(server_public_key).await;
                        }
                        self.check.set(KeyOutcome::Trusted);
                        Ok(true)
                    }
                    Some(_) => {
                        tracing::warn!("user did not trust new host {host}:{port} ({fp})");
                        self.check.set(KeyOutcome::Rejected);
                        Ok(false)
                    }
                }
            }
        }
    }

    async fn server_channel_open_forwarded_tcpip(
        &mut self,
        channel: russh::Channel<client::Msg>,
        connected_address: &str,
        connected_port: u32,
        _originator_address: &str,
        _originator_port: u32,
        _session: &mut client::Session,
    ) -> std::result::Result<(), Self::Error> {
        if let Some(tx) = &self.forwarded {
            let _ = tx.send(ForwardedChannel {
                channel,
                address: connected_address.to_string(),
                port: connected_port,
            });
        }
        Ok(())
    }

    async fn server_channel_open_agent_forward(
        &mut self,
        channel: russh::Channel<client::Msg>,
        _session: &mut client::Session,
    ) -> std::result::Result<(), Self::Error> {
        if let Some(ctx) = &self.agent {
            tokio::spawn(crate::agent::serve(channel.into_stream(), ctx.clone()));
        } else {
            let _ = channel.close().await;
        }
        Ok(())
    }
}

const NEXT_ADDRESS_AFTER: std::time::Duration = std::time::Duration::from_millis(250);

// Alternates the address families, starting with the one the resolver put first.
fn connect_order(addrs: &[std::net::SocketAddr]) -> Vec<std::net::SocketAddr> {
    let first_v6 = addrs.first().is_some_and(std::net::SocketAddr::is_ipv6);
    let (same, other): (Vec<_>, Vec<_>) = addrs.iter().copied().partition(|a| a.is_ipv6() == first_v6);
    let (mut same, mut other) = (same.into_iter(), other.into_iter());
    let mut out = Vec::with_capacity(addrs.len());
    loop {
        match (same.next(), other.next()) {
            (None, None) => return out,
            (a, b) => out.extend(a.into_iter().chain(b)),
        }
    }
}

// Happy Eyeballs (RFC 8305), in short: each turn of the loop (a failure, or 250 ms
// without an answer) starts the next address, they all share one time budget,
// and the first connection wins. A dead IPv6 route then costs a quarter second instead
// of the whole budget.
async fn race_connect(addrs: &[std::net::SocketAddr], budget: std::time::Duration, label: &str) -> Result<tokio::net::TcpStream> {
    let deadline = tokio::time::Instant::now() + budget;
    let mut queue = connect_order(addrs).into_iter().peekable();
    let mut tries = tokio::task::JoinSet::new();
    let mut failed = None;
    loop {
        if let Some(addr) = queue.next() {
            tries.spawn(async move { (addr, tokio::net::TcpStream::connect(addr).await) });
        }
        if tries.is_empty() {
            return Err(failed.unwrap_or_else(|| AppError::Ssh(format!("No address found for {label}"))));
        }
        tokio::select! {
            Some(done) = tries.join_next() => match done {
                Ok((_, Ok(stream))) => return Ok(stream),
                Ok((addr, Err(e))) if e.kind() == std::io::ErrorKind::ConnectionRefused => {
                    failed = Some(AppError::Ssh(format!("{addr} refused the connection. Nothing listens on port {}, or a firewall rejects it.", addr.port())));
                }
                Ok((addr, Err(e))) => failed = Some(AppError::Ssh(format!("Could not connect to {addr}: {e}"))),
                Err(e) => failed = Some(AppError::Ssh(format!("Could not connect to {label}: {e}"))),
            },
            _ = tokio::time::sleep(NEXT_ADDRESS_AFTER), if queue.peek().is_some() => {}
            _ = tokio::time::sleep_until(deadline) => {
                return Err(AppError::Ssh(format!("{label} did not answer within {} s. The server may be off, or a firewall drops the connection.", budget.as_secs())));
            }
        }
    }
}

pub struct SshManager {
    audit: Arc<AuditLog>,
    hosts: Arc<HostStore>,
    identities: Arc<IdentityStore>,
}

pub struct Connected {
    pub session: client::Handle<ClientHandler>,
    pub auth: String,
}

type ConnectFuture = std::pin::Pin<
    Box<dyn std::future::Future<Output = std::result::Result<client::Handle<ClientHandler>, russh::Error>> + Send>,
>;

const MAX_JUMPS: usize = 5;

fn key_family(a: &ssh_key::Algorithm) -> String {
    if matches!(a, ssh_key::Algorithm::Rsa { .. }) {
        "rsa".into()
    } else {
        a.as_str().to_string()
    }
}

impl SshManager {
    pub fn new(audit: Arc<AuditLog>, hosts: Arc<HostStore>, identities: Arc<IdentityStore>) -> Self {
        Self { audit, hosts, identities }
    }

    pub async fn connect(
        &self,
        host: &Host,
        vault: &Arc<Vault>,
    ) -> Result<client::Handle<ClientHandler>> {
        Ok(self.connect_info(host, vault, &|_, _| {}, None).await?.session)
    }

    pub async fn connect_info(
        &self,
        host: &Host,
        vault: &Arc<Vault>,
        on_stage: &(dyn Fn(&str, &str) + Sync),
        password: Option<&str>,
    ) -> Result<Connected> {
        self.connect_chain(host, vault, on_stage, None, password).await
    }

    pub async fn connect_forwarding(
        &self,
        host: &Host,
        vault: &Arc<Vault>,
        tx: ForwardedTx,
    ) -> Result<client::Handle<ClientHandler>> {
        Ok(self.connect_chain(host, vault, &|_, _| {}, Some(tx), None).await?.session)
    }

    async fn connect_chain(
        &self,
        host: &Host,
        vault: &Arc<Vault>,
        on_stage: &(dyn Fn(&str, &str) + Sync),
        forwarded: Option<ForwardedTx>,
        password: Option<&str>,
    ) -> Result<Connected> {
        let chain = self.jump_chain(host)?;
        self.connect_through(&chain, host, vault, on_stage, forwarded, password).await
    }

    pub async fn connect_route(
        &self,
        host: &Host,
        chain: &[Host],
        vault: &Arc<Vault>,
    ) -> Result<client::Handle<ClientHandler>> {
        Ok(self.connect_through(chain, host, vault, &|_, _| {}, None, None).await?.session)
    }

    async fn connect_through(
        &self,
        chain: &[Host],
        host: &Host,
        vault: &Arc<Vault>,
        on_stage: &(dyn Fn(&str, &str) + Sync),
        forwarded: Option<ForwardedTx>,
        password: Option<&str>,
    ) -> Result<Connected> {
        let mut via: Option<Arc<client::Handle<ClientHandler>>> = None;
        for jump in chain {
            on_stage("jumping", &jump.name);
            let hop = self
                .connect_one(jump, vault, via.take(), &|_, _| {}, None, None)
                .await
                .map_err(|e| match e {
                    AppError::Canceled => e,
                    other => AppError::Ssh(format!("Jump host {}: {other}", jump.name)),
                })?;
            on_stage("jumped", &jump.name);
            via = Some(Arc::new(hop.session));
        }
        self.connect_one(host, vault, via, on_stage, forwarded, password).await
    }

    pub fn jump_chain(&self, host: &Host) -> Result<Vec<Host>> {
        let mut chain = Vec::new();
        let mut seen = vec![host.id];
        let mut next = host.jump_host_id;
        while let Some(id) = next {
            if seen.contains(&id) {
                return Err(AppError::Ssh("The jump hosts form a loop. Check the jump host of each host in the chain.".into()));
            }
            if chain.len() >= MAX_JUMPS {
                return Err(AppError::Ssh(format!("More than {MAX_JUMPS} jump hosts in a row are not supported.")));
            }
            seen.push(id);
            let jump = self
                .hosts
                .get(id)
                .map_err(|_| AppError::Ssh(format!("The jump host of {} no longer exists.", host.name)))?;
            next = jump.jump_host_id;
            chain.push(jump);
        }
        chain.reverse();
        Ok(chain)
    }

    pub fn route_key(&self, host: &Host, chain: &[Host]) -> String {
        let mut hops = chain.to_vec();
        hops.push(host.clone());
        let route: Vec<_> = hops.iter().map(|h| (h, self.identities.resolve(h).ok())).collect();
        serde_json::to_string(&route).unwrap_or_default()
    }

    async fn preferred_for(&self, host: &Host) -> russh::Preferred {
        let mut preferred = russh::Preferred::default();
        let (h, port) = (host.hostname.clone(), host.port);
        let known = blocking(move || Ok(known_hosts::known_algorithms(&h, port)))
            .await
            .unwrap_or_default();
        if known.is_empty() {
            return preferred;
        }
        let families: Vec<String> = known.iter().map(key_family).collect();
        let (mut first, rest): (Vec<_>, Vec<_>) = preferred
            .key
            .iter()
            .cloned()
            .partition(|a| families.contains(&key_family(a)));
        first.extend(rest);
        preferred.key = std::borrow::Cow::Owned(first);
        preferred
    }

    #[allow(clippy::too_many_arguments)]
    async fn connect_one(
        &self,
        host: &Host,
        vault: &Arc<Vault>,
        via: Option<Arc<client::Handle<ClientHandler>>>,
        on_stage: &(dyn Fn(&str, &str) + Sync),
        forwarded: Option<ForwardedTx>,
        password: Option<&str>,
    ) -> Result<Connected> {
        let budget = std::time::Duration::from_secs(u64::from(host.options.connect_timeout_secs.unwrap_or(15).clamp(3, 300)));
        let keepalive = match host.options.keepalive_secs {
            Some(0) => None,
            Some(n) => Some(std::time::Duration::from_secs(u64::from(n.clamp(5, 3600)))),
            None => Some(std::time::Duration::from_secs(15)),
        };
        let config = Arc::new(client::Config {
            inactivity_timeout: None,
            keepalive_interval: keepalive,
            keepalive_max: 8,
            nodelay: true,
            preferred: self.preferred_for(host).await,
            ..Default::default()
        });

        let check = Arc::new(KeyCheck::default());
        let handler = ClientHandler {
            host: host.hostname.clone(),
            port: host.port,
            check: check.clone(),
            agent: AgentContext::build(host, vault, self.audit.clone(), {
                let (hosts, vault, id) = (self.hosts.clone(), vault.clone(), host.id);
                Box::new(move |key: &str| {
                    hosts.get(id).is_ok_and(|h| h.forward_agent && h.agent_keys.iter().any(|k| k == key))
                        && vault.list_secrets().is_ok_and(|s| s.iter().any(|m| m.id == key))
                })
            }),
            _via: via.clone(),
            forwarded,
        };

        let mut abandon = AbandonGuard(Some(check.clone()));
        let connect_fut: ConnectFuture = match via {
            Some(jump) => {
                on_stage("connecting", &format!("{}:{}", host.hostname, host.port));
                let channel = tokio::time::timeout(
                    budget,
                    jump.channel_open_direct_tcpip(host.hostname.clone(), u32::from(host.port), "127.0.0.1", 0),
                )
                .await
                .map_err(|_| AppError::Ssh(format!("The jump host could not reach {}:{} in time", host.hostname, host.port)))?
                .map_err(|e| AppError::Ssh(format!("The jump host could not reach {}:{}: {e}", host.hostname, host.port)))?;
                Box::pin(client::connect_stream(config, channel.into_stream(), handler))
            }
            None => {
                let literal = host.hostname.parse::<std::net::IpAddr>().is_ok();
                if !literal {
                    on_stage("resolving", &host.hostname);
                }
                let addrs: Vec<std::net::SocketAddr> = tokio::time::timeout(budget, tokio::net::lookup_host((host.hostname.as_str(), host.port)))
                    .await
                    .map_err(|_| AppError::Ssh(format!("Looking up {} took too long", host.hostname)))?
                    .map_err(|_| AppError::Ssh(format!("No address found for {}. Check the spelling, or your network and DNS.", host.hostname)))?
                    .collect();
                let first = addrs
                    .first()
                    .copied()
                    .ok_or_else(|| AppError::Ssh(format!("Could not find {}", host.hostname)))?;
                if !literal {
                    on_stage("resolved", &first.ip().to_string());
                }
                on_stage("connecting", &first.to_string());
                let label = if host.hostname.contains(':') { format!("[{}]:{}", host.hostname, host.port) } else { format!("{}:{}", host.hostname, host.port) };
                let stream = race_connect(&addrs, budget, &label).await?;
                let _ = stream.set_nodelay(true);
                Box::pin(client::connect_stream(config, stream, handler))
            }
        };
        tokio::pin!(connect_fut);
        // The 15 s budget is for the network. While the user is looking at the
        // host key question it is paused, and after the answer the handshake
        // gets one fresh budget to finish.
        let mut deadline = tokio::time::Instant::now() + budget;
        let mut grace_used = false;
        let result = loop {
            tokio::select! {
                r = &mut connect_fut => break Some(r),
                _ = tokio::time::sleep_until(deadline) => {
                    match check.prompt.load(Ordering::SeqCst) {
                        PROMPT_OPEN => {}
                        PROMPT_DONE if !grace_used => grace_used = true,
                        _ => break None,
                    }
                    deadline = tokio::time::Instant::now() + budget;
                }
            }
        };
        if result.is_some() {
            abandon.0 = None;
        }
        drop(abandon);
        let target = format!("{}:{}", host.hostname, host.port);
        let mut session = match result {
            Some(Ok(session)) => session,
            Some(Err(e)) => {
                return Err(match check.outcome() {
                    KeyOutcome::Changed => AppError::HostKeyChanged(target),
                    KeyOutcome::Rejected => AppError::HostKeyRejected(target),
                    KeyOutcome::Revoked => AppError::HostKeyRevoked(target),
                    KeyOutcome::Unreadable => AppError::Ssh(format!(
                        "The host key of {target} could not be checked because the known hosts could not be read"
                    )),
                    KeyOutcome::Pending | KeyOutcome::Trusted => {
                        AppError::Ssh(format!("Connection failed: {e}"))
                    }
                });
            }
            None => {
                return Err(AppError::Ssh(format!(
                    "{target} took the connection but did not finish the SSH handshake within {} s",
                    budget.as_secs()
                )))
            }
        };

        let (user, auth) = self.identities.resolve(host)?;
        let (method, credential) = match (&auth, password) {
            (_, Some(_)) => ("password", String::new()),
            (AuthMethod::Password { secret_id }, None) => ("password", secret_id.clone()),
            (AuthMethod::Key { secret_id }, None) => ("key", secret_id.clone()),
            _ => ("agent", String::new()),
        };
        let label = match (method, credential.as_str()) {
            ("password", "") => "the password you entered".to_string(),
            ("password", c) => format!("the password {c}"),
            ("key", c) => c.to_string(),
            _ => "your SSH agent".to_string(),
        };
        on_stage("authenticating", &label);
        let login = async {
            match password {
                Some(pw) => self.authenticate_password(&mut session, &user, pw).await,
                None => self.authenticate(&mut session, &user, &auth, vault).await,
            }
        };
        let (result, summary) = tokio::time::timeout(std::time::Duration::from_secs(120), login)
            .await
            .map_err(|_| AppError::Ssh("Signing in took longer than 2 minutes. Check the network and any prompt from your SSH agent, then try again.".into()))??;
        if let client::AuthResult::Failure { remaining_methods, .. } = &result {
            let names: Vec<&str> = remaining_methods.iter().map(<&str>::from).filter(|m| *m != "none").collect();
            let message = if names.is_empty() { "Permission denied".to_string() } else { format!("Permission denied ({})", names.join(",")) };
            return Err(AppError::AuthFailed { user, method: method.into(), credential, message });
        }
        Ok(Connected { session, auth: summary })
    }

    async fn authenticate_password(
        &self,
        session: &mut client::Handle<ClientHandler>,
        user: &str,
        password: &str,
    ) -> Result<(russh::client::AuthResult, String)> {
        let first = session
            .authenticate_password(user.to_string(), password)
            .await
            .map_err(|e| AppError::Ssh(format!("Auth (password): {e}")))?;
        let offers_kbd = matches!(&first, client::AuthResult::Failure { remaining_methods, .. } if remaining_methods.iter().any(|m| matches!(m, russh::MethodKind::KeyboardInteractive)));
        if first.success() || !offers_kbd {
            return Ok((first, "Password".into()));
        }
        let mut reply = session
            .authenticate_keyboard_interactive_start(user.to_string(), None::<String>)
            .await
            .map_err(|e| AppError::Ssh(format!("Auth (keyboard-interactive): {e}")))?;
        for _ in 0..4 {
            match reply {
                client::KeyboardInteractiveAuthResponse::Success => return Ok((client::AuthResult::Success, "Password".into())),
                client::KeyboardInteractiveAuthResponse::Failure { remaining_methods, partial_success } => {
                    return Ok((client::AuthResult::Failure { remaining_methods, partial_success }, "Password".into()));
                }
                client::KeyboardInteractiveAuthResponse::InfoRequest { prompts, .. } => {
                    let answers = prompts.iter().map(|p| if p.echo { String::new() } else { password.to_string() }).collect();
                    reply = session
                        .authenticate_keyboard_interactive_respond(answers)
                        .await
                        .map_err(|e| AppError::Ssh(format!("Auth (keyboard-interactive): {e}")))?;
                }
            }
        }
        Ok((first, "Password".into()))
    }

    pub async fn exec_on(
        &self,
        session: &client::Handle<ClientHandler>,
        host: &Host,
        command: &str,
    ) -> Result<CommandOutput> {
        let mut channel = session
            .channel_open_session()
            .await
            .map_err(|e| AppError::Ssh(format!("Channel: {e}")))?;
        if host.forward_agent {
            if let Err(e) = channel.agent_forward(true).await {
                tracing::warn!("requesting agent forwarding failed: {e}");
            }
        }
        channel
            .exec(true, command)
            .await
            .map_err(|e| AppError::Ssh(format!("exec: {e}")))?;
        let _ = channel.eof().await;

        const MAX_OUTPUT: usize = 16 * 1024 * 1024;

        let mut stdout: Vec<u8> = Vec::new();
        let mut stderr: Vec<u8> = Vec::new();
        let mut exit_status: Option<i32> = None;
        let mut exit_signal: Option<String> = None;
        let mut out_truncated = false;
        let mut err_truncated = false;

        let collect = async {
            while let Some(msg) = channel.wait().await {
                match msg {
                    ChannelMsg::Data { ref data } => {
                        append_capped(&mut stdout, data, MAX_OUTPUT, &mut out_truncated)
                    }
                    ChannelMsg::ExtendedData { ref data, ext } => {
                        if ext == 1 {
                            append_capped(&mut stderr, data, MAX_OUTPUT, &mut err_truncated)
                        }
                    }
                    ChannelMsg::ExitStatus { exit_status: code } => {
                        exit_status = Some(code as i32);
                    }
                    ChannelMsg::ExitSignal {
                        signal_name,
                        core_dumped,
                        error_message,
                        ..
                    } => {
                        let mut s = format!("{signal_name:?}");
                        if core_dumped {
                            s.push_str(" (core dumped)");
                        }
                        if !error_message.is_empty() {
                            s.push_str(&format!(": {error_message}"));
                        }
                        exit_signal = Some(s);
                    }
                    _ => {}
                }
            }
        };

        // Bound the run: a runaway command (e.g. `yes`) must not hang the request
        // or grow the buffer without limit and OOM the whole app.
        if tokio::time::timeout(std::time::Duration::from_secs(300), collect)
            .await
            .is_err()
        {
            exit_signal.get_or_insert_with(|| "timed out after 300s".to_string());
            let _ = channel.signal(russh::Sig::KILL).await;
            let _ = channel.close().await;
        }

        let mut stdout = String::from_utf8_lossy(&stdout).into_owned();
        if out_truncated {
            stdout.push_str("\n[output truncated at 16 MB]");
        }
        let mut stderr = String::from_utf8_lossy(&stderr).into_owned();
        if err_truncated {
            stderr.push_str("\n[output truncated at 16 MB]");
        }
        Ok(CommandOutput {
            stdout,
            stderr,
            exit_status,
            exit_signal,
        })
    }

    async fn authenticate(
        &self,
        session: &mut client::Handle<ClientHandler>,
        user: &str,
        auth: &AuthMethod,
        vault: &Arc<Vault>,
    ) -> Result<(russh::client::AuthResult, String)> {
        match auth {
            AuthMethod::Password { secret_id } => {
                if vault.secret_kind(secret_id)? != SecretKind::Password {
                    return Err(AppError::Ssh(format!(
                        "{secret_id} is a private key, not a password. Pick a password for password sign-in."
                    )));
                }
                let bytes = vault.get_secret(secret_id)?;
                let password = zeroize::Zeroizing::new(
                    std::str::from_utf8(&bytes)
                        .map_err(|_| AppError::Ssh("Password is not valid UTF-8".into()))?
                        .to_owned(),
                );
                self.authenticate_password(session, user, password.as_str()).await
            }
            AuthMethod::Key { secret_id } => {
                if vault.secret_kind(secret_id)? != SecretKind::PrivateKey {
                    return Err(AppError::Ssh(format!(
                        "{secret_id} is a password, not a private key. Pick a key for key sign-in."
                    )));
                }
                let bytes = vault.get_secret(secret_id)?;
                let key_str = std::str::from_utf8(&bytes)
                    .map_err(|_| AppError::Ssh("Key is not valid UTF-8".into()))?;
                let key = decode_secret_key(key_str, None)
                    .map_err(|e| AppError::Ssh(format!("Load key: {e}")))?;
                let summary = format!("{} key", crate::local_agent::algorithm_label(key.public_key()));
                let hash = if key.algorithm().is_rsa() {
                    session
                        .best_supported_rsa_hash()
                        .await
                        .map_err(|e| AppError::Ssh(format!("RSA-Hash: {e}")))?
                        .flatten()
                } else {
                    None
                };
                let r = session
                    .authenticate_publickey(
                        user.to_string(),
                        PrivateKeyWithHashAlg::new(Arc::new(key), hash),
                    )
                    .await
                    .map_err(|e| AppError::Ssh(format!("Auth (key): {e}")))?;
                Ok((r, summary))
            }
            AuthMethod::Agent => {
                let (_, mut agent) = crate::local_agent::connect().await?;
                let identities = agent
                    .request_identities()
                    .await
                    .map_err(|e| AppError::Ssh(format!("The SSH agent did not answer: {e}")))?;
                if identities.is_empty() {
                    return Err(AppError::Ssh("Your SSH agent has no keys loaded. Add one with ssh-add.".into()));
                }
                let mut rsa_hash: Option<Option<ssh_key::HashAlg>> = None;
                let mut last = None;
                for identity in &identities {
                    let key = identity.public_key().into_owned();
                    let hash = if key.algorithm().is_rsa() {
                        if rsa_hash.is_none() {
                            rsa_hash = Some(
                                session
                                    .best_supported_rsa_hash()
                                    .await
                                    .map_err(|e| AppError::Ssh(format!("RSA-Hash: {e}")))?
                                    .flatten(),
                            );
                        }
                        rsa_hash.flatten()
                    } else {
                        None
                    };
                    let label = crate::local_agent::algorithm_label(&key);
                    let r = session
                        .authenticate_publickey_with(user.to_string(), key, hash, &mut agent)
                        .await
                        .map_err(|e| AppError::Ssh(format!("Auth (agent): {e}")))?;
                    if r.success() {
                        return Ok((r, format!("{label} via agent")));
                    }
                    last = Some(r);
                }
                Ok((last.expect("identities is not empty"), "SSH agent".into()))
            }
            AuthMethod::Identity { .. } => Err(AppError::Ssh("An identity cannot point to another identity".into())),
        }
    }
}

/// Append `data` to `buf` up to `cap` bytes total, setting `truncated` if any
/// bytes had to be dropped.
fn append_capped(buf: &mut Vec<u8>, data: &[u8], cap: usize, truncated: &mut bool) {
    if buf.len() >= cap {
        *truncated = true;
        return;
    }
    let take = (cap - buf.len()).min(data.len());
    buf.extend_from_slice(&data[..take]);
    if take < data.len() {
        *truncated = true;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::SocketAddr;

    #[test]
    fn address_families_take_turns_starting_with_the_first() {
        let a: Vec<SocketAddr> = ["[::1]:22", "[::2]:22", "1.1.1.1:22", "[::3]:22", "2.2.2.2:22"].iter().map(|s| s.parse().unwrap()).collect();
        let order: Vec<String> = connect_order(&a).iter().map(ToString::to_string).collect();
        assert_eq!(order, ["[::1]:22", "1.1.1.1:22", "[::2]:22", "2.2.2.2:22", "[::3]:22"]);
        assert!(connect_order(&[]).is_empty());
    }

    #[tokio::test]
    async fn a_dead_first_address_does_not_hold_up_a_live_one() {
        let live = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let dead: SocketAddr = "192.0.2.1:22".parse().unwrap();
        let started = std::time::Instant::now();
        let stream = race_connect(&[dead, live.local_addr().unwrap()], std::time::Duration::from_secs(10), "test:22").await;
        assert!(stream.is_ok());
        assert!(started.elapsed() < std::time::Duration::from_secs(3), "{:?}", started.elapsed());
    }

    #[tokio::test]
    async fn nobody_answering_ends_after_the_budget_with_the_host_named() {
        let dead: SocketAddr = "192.0.2.1:22".parse().unwrap();
        let err = race_connect(&[dead], std::time::Duration::from_millis(400), "example.com:22").await.unwrap_err();
        assert!(err.to_string().contains("example.com:22 did not answer"), "{err}");
    }
}
