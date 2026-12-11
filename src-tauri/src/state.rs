use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use serde::Serialize;
use uuid::Uuid;

use crate::approval::{ApprovalBroker, ApprovalKind};
use crate::audit::AuditLog;
use crate::error::{AppError, Result};
use crate::hosts::HostStore;
use crate::model::Host;
use crate::policy::{DeniedReason, Gate, PolicyEngine};
use crate::sftp::{self, FileEntry};
use crate::snippets::SnippetStore;
use crate::ssh::{CommandOutput, SshManager};
use crate::vault::Vault;

#[derive(Debug, Clone, Serialize)]
pub struct McpInfo {
    pub url: String,
    pub running: bool,
}

#[derive(Clone)]
pub struct Services {
    pub vault: Arc<Vault>,
    pub hosts: Arc<HostStore>,
    pub identities: Arc<crate::identities::IdentityStore>,
    pub collections: Arc<crate::collections::CollectionStore>,
    pub policy: Arc<PolicyEngine>,
    pub approval: Arc<ApprovalBroker>,
    pub audit: Arc<AuditLog>,
    pub ssh: Arc<SshManager>,
    pub snippets: Arc<SnippetStore>,
    pub ai_pool: Arc<crate::ai_pool::AiPool>,
}

// Turn a local path the AI named into a real path: expand a leading ~ to the
// user's home, otherwise take it as given. The AI can name any local file
// directly; the protected-path kill switch (checked separately, for local paths
// too) is what keeps sensitive files off limits.
fn resolve_local(path: &str) -> PathBuf {
    if path == "~" {
        if let Some(h) = crate::util::home_dir() {
            return h;
        }
    }
    if let Some(rest) = path.strip_prefix("~/").or_else(|| path.strip_prefix("~\\")) {
        if let Some(h) = crate::util::home_dir() {
            return h.join(rest);
        }
    }
    PathBuf::from(path)
}

fn plain_local(path: &std::path::Path) -> bool {
    if !cfg!(windows) {
        return true;
    }
    let text = path.to_string_lossy();
    let mut lead = text.chars().take(2).filter(|c| matches!(c, '\\' | '/'));
    let doubled = lead.next().is_some() && lead.next().is_some();
    match path.components().next() {
        Some(std::path::Component::Prefix(p)) => {
            matches!(p.kind(), std::path::Prefix::Disk(_) | std::path::Prefix::VerbatimDisk(_))
        }
        _ => !doubled,
    }
}

fn effective_local(path: &std::path::Path) -> PathBuf {
    let mut base = std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf());
    if cfg!(windows) {
        if let Some(name) = base.file_name().map(|n| n.to_string_lossy().into_owned()) {
            let clean = name
                .split(':')
                .next()
                .unwrap_or("")
                .trim_end_matches(['.', ' '])
                .to_string();
            if !clean.is_empty() {
                base.set_file_name(clean);
            }
        }
    }
    loop {
        let mut tail = Vec::new();
        while std::fs::symlink_metadata(&base).is_err() {
            match (
                base.parent().map(|p| p.to_path_buf()),
                base.components().next_back().map(|c| c.as_os_str().to_os_string()),
            ) {
                (Some(parent), Some(name)) if !parent.as_os_str().is_empty() => {
                    tail.push(name);
                    base = parent;
                }
                _ => break,
            }
        }
        let mut out = std::fs::canonicalize(&base).unwrap_or(base);
        let mut lexical = false;
        for name in tail.into_iter().rev() {
            if name == ".." {
                out.pop();
                lexical = true;
            } else {
                out.push(name);
            }
        }
        if !lexical {
            return out;
        }
        base = out;
    }
}

impl Services {
    pub async fn ai_run_command(&self, host_id: Uuid, command: &str) -> Result<CommandOutput> {
        self.require_unlocked()?;
        let host = self.hosts.get(host_id)?;
        let host_id_s = host.id.to_string();

        self.require_active(&host, command)?;
        if self.policy.mentions_protected(command) {
            self.trip_protected(&host.name, &host_id_s, command, command).await;
            return Err(AppError::PathNotAllowed(
                "this command refers to a protected path. AI access has been stopped; re-enable it yourself to continue."
                    .into(),
            ));
        }

        crate::commands::ensure_reviewed(self, &host)?;
        match self.policy.gate(host.ai_policy) {
            Gate::Denied(reason) => {
                self.record_denied(&host_id_s, &host.name, command, reason);
                Err(reason_to_err(reason))
            }
            Gate::NeedsApproval => {
                let approved = self
                    .approval
                    .request(ApprovalKind::Command, host_id_s.clone(), host.name.clone(), command.to_string())
                    .await;
                if !approved {
                    self.audit.record(
                        host_id_s,
                        host.name.clone(),
                        command.to_string(),
                        "denied",
                        None,
                        false,
                        Some("declined by the user".to_string()),
                    );
                    return Err(AppError::ApprovalDenied);
                }
                let host = self.hosts.get(host_id)?;
                match self.policy.gate(host.ai_policy) {
                    Gate::Denied(reason) => {
                        self.record_denied(&host_id_s, &host.name, command, reason);
                        Err(reason_to_err(reason))
                    }
                    _ => self.execute_and_record(&host, command, "approved").await,
                }
            }
            Gate::Allowed => self.execute_and_record(&host, command, "allowed").await,
        }
    }

    /// Kill switch: the AI tried to touch a protected path. Turn AI access off
    /// entirely (so it cannot try another route), tell the user, and record it.
    /// The user has to turn AI back on by hand.
    async fn trip_protected(&self, host_name: &str, host_id: &str, action: &str, offending: &str) {
        self.policy.disable();
        self.ai_pool.clear();
        self.approval
            .notify_stopped(host_name.to_string(), offending.to_string());
        self.audit.record(
            host_id.to_string(),
            host_name.to_string(),
            action.to_string(),
            "blocked",
            None,
            false,
            Some("protected path; AI access stopped".to_string()),
        );
    }

    fn record_denied(&self, host_id: &str, host_name: &str, command: &str, reason: DeniedReason) {
        let (text, scope) = match reason {
            DeniedReason::HostLocked => ("host locked", host_id),
            DeniedReason::AiInactive => ("AI off", ""),
        };
        self.audit.record_denied(scope, host_id, host_name, command, text);
    }

    // A stale MCP client must not fire the 'AI stopped' alarm while AI is off,
    // and the guards below must not depend on a second read of the switch.
    fn require_active(&self, host: &Host, action: &str) -> Result<()> {
        if self.policy.is_active() {
            return Ok(());
        }
        self.record_denied(&host.id.to_string(), &host.name, action, DeniedReason::AiInactive);
        Err(AppError::AiDisabled)
    }

    fn require_active_id(&self, host_id: Uuid, action: &str) -> Result<()> {
        self.require_active(&self.hosts.get(host_id)?, action)
    }

    fn require_unlocked(&self) -> Result<()> {
        if self.vault.is_unlocked() {
            Ok(())
        } else {
            Err(AppError::VaultLocked)
        }
    }

    fn regate(&self, host_id: Uuid, files: bool) -> Result<()> {
        let host = self.hosts.get(host_id)?;
        crate::commands::ensure_reviewed(self, &host)?;
        let policy = if files { host.ai_file_policy } else { host.ai_policy };
        match self.policy.gate(policy) {
            Gate::Denied(reason) => Err(reason_to_err(reason)),
            _ => Ok(()),
        }
    }

    async fn execute_and_record(
        &self,
        host: &crate::model::Host,
        command: &str,
        decision: &str,
    ) -> Result<CommandOutput> {
        let result = self.pooled_exec(host, command).await;
        match &result {
            Ok(out) => {
                let success = out.exit_signal.is_none() && out.exit_status == Some(0);
                let detail = out
                    .exit_signal
                    .as_ref()
                    .map(|s| format!("terminated by signal {s}"));
                self.audit.record(
                    host.id.to_string(),
                    host.name.clone(),
                    command.to_string(),
                    decision,
                    out.exit_status,
                    success,
                    detail,
                );
            }
            Err(e) => self.audit.record(
                host.id.to_string(),
                host.name.clone(),
                command.to_string(),
                "error",
                None,
                false,
                Some(e.to_string()),
            ),
        }
        result
    }

    /// Gate a file action purely by the host's Files policy: Free runs without
    /// asking, Ask prompts for approval, Blocked is denied.
    async fn authorize_file(
        &self,
        host_id: Uuid,
        action: &str,
    ) -> Result<(Host, &'static str)> {
        let host = self.hosts.get(host_id)?;
        crate::commands::ensure_reviewed(self, &host)?;
        let hid = host.id.to_string();
        let gate = self.policy.gate(host.ai_file_policy);
        if let Gate::Denied(reason) = gate {
            self.record_denied(&hid, &host.name, action, reason);
            return Err(reason_to_err(reason));
        }
        let needs_approval = matches!(gate, Gate::NeedsApproval);
        if !needs_approval {
            return Ok((host, "allowed"));
        }
        let approved = self
            .approval
            .request(ApprovalKind::File, hid.clone(), host.name.clone(), action.to_string())
            .await;
        if !approved {
            self.audit.record(
                hid,
                host.name.clone(),
                action.to_string(),
                "denied",
                None,
                false,
                Some("declined by the user".to_string()),
            );
            return Err(AppError::ApprovalDenied);
        }
        let host = self.hosts.get(host_id)?;
        match self.policy.gate(host.ai_file_policy) {
            Gate::Denied(reason) => {
                self.record_denied(&hid, &host.name, action, reason);
                Err(reason_to_err(reason))
            }
            _ => Ok((host, "approved")),
        }
    }

    fn audit_file(&self, host: &Host, action: &str, decision: &str, result: &Result<u64>) {
        match result {
            Ok(bytes) => self.audit.record(
                host.id.to_string(),
                host.name.clone(),
                action.to_string(),
                decision,
                None,
                true,
                Some(format!("{bytes} bytes")),
            ),
            Err(e) => self.audit.record(
                host.id.to_string(),
                host.name.clone(),
                action.to_string(),
                "error",
                None,
                false,
                Some(e.to_string()),
            ),
        }
    }

    async fn pooled_exec(&self, host: &Host, command: &str) -> Result<CommandOutput> {
        let allowed = || self.regate(host.id, false);
        let session = self.ai_pool.session(&self.ssh, &self.vault, host, &allowed).await?;
        let result = self.ssh.exec_on(&session, host, command).await;
        let Err(e) = &result else {
            return result;
        };
        let never_started = matches!(e, AppError::Ssh(m) if m.starts_with("Channel:"));
        self.ai_pool.discard(host.id, session).await;
        if !never_started {
            return result;
        }
        allowed()?;
        let session = self.ai_pool.session(&self.ssh, &self.vault, host, &allowed).await?;
        self.ssh.exec_on(&session, host, command).await
    }

    async fn checked_sftp(&self, host: &Host, action: &str, remote: &str) -> Result<sftp::SftpHandle> {
        let h = self.pooled_sftp(host).await?;
        if let Some(real) = h.resolve(remote).await {
            self.guard_protected(host.id, action, &real).await?;
        }
        Ok(h)
    }

    async fn pooled_sftp(&self, host: &Host) -> Result<sftp::SftpHandle> {
        let allowed = || self.regate(host.id, true);
        let session = self.ai_pool.session(&self.ssh, &self.vault, host, &allowed).await?;
        match sftp::on_session(session.clone()).await {
            Err(_) if session.is_closed() => {
                allowed()?;
                let session = self.ai_pool.session(&self.ssh, &self.vault, host, &allowed).await?;
                sftp::on_session(session).await
            }
            other => other,
        }
    }

    pub async fn ai_sftp_list(&self, host_id: Uuid, path: &str) -> Result<Vec<FileEntry>> {
        self.require_unlocked()?;
        let action = format!("sftp list {path}");
        self.require_active_id(host_id, &action)?;
        self.guard_protected(host_id, &action, path).await?;
        let (host, decision) = self.authorize_file(host_id, &action).await?;
        let result = match self.checked_sftp(&host, &action, path).await {
            Ok(h) => h.list(path).await,
            Err(e) => Err(e),
        };
        match &result {
            Ok(entries) => self.audit.record(
                host.id.to_string(),
                host.name.clone(),
                action,
                decision,
                None,
                true,
                Some(format!("{} entries", entries.len())),
            ),
            Err(e) => self.audit.record(
                host.id.to_string(),
                host.name.clone(),
                action,
                "error",
                None,
                false,
                Some(e.to_string()),
            ),
        }
        result
    }

    /// If the remote path is protected, trip the kill switch and return an error;
    /// otherwise Ok. Protected paths are off-limits to the AI for both reads and
    /// writes. Callers check require_active first.
    async fn guard_protected(&self, host_id: Uuid, action: &str, remote: &str) -> Result<()> {
        if self.policy.is_protected(remote) {
            return Err(self.refuse_protected(host_id, action, remote).await);
        }
        Ok(())
    }

    async fn refuse_protected(&self, host_id: Uuid, action: &str, path: &str) -> AppError {
        let (hid, hname) = match self.hosts.get(host_id) {
            Ok(h) => (h.id.to_string(), h.name),
            Err(_) => (host_id.to_string(), "unknown host".to_string()),
        };
        self.trip_protected(&hname, &hid, action, path).await;
        AppError::PathNotAllowed(format!(
            "'{path}' is protected. AI access has been stopped; re-enable it yourself to continue."
        ))
    }

    fn refuse_share(&self, host_id: Uuid, action: &str) -> AppError {
        if self.policy.is_active() {
            if let Ok(h) = self.hosts.get(host_id) {
                let hid = h.id.to_string();
                self.audit.record_denied(&hid, &hid, &h.name, action, "network or device path");
            }
        }
        AppError::PathNotAllowed("network shares and device paths cannot be used for AI transfers".into())
    }

    async fn guard_local(&self, host_id: Uuid, action: &str, raw: &str, path: &std::path::Path) -> Result<()> {
        self.guard_protected(host_id, action, raw).await?;
        if !path.is_absolute() {
            return Err(AppError::PathNotAllowed("use an absolute local path or one starting with ~/".into()));
        }
        if !plain_local(path) {
            return Err(self.refuse_share(host_id, action));
        }
        let effective = effective_local(path);
        let shown = effective.to_string_lossy().into_owned();
        self.guard_protected(host_id, action, &shown).await?;
        if !plain_local(&effective) {
            return Err(self.refuse_share(host_id, action));
        }
        if self.policy.is_app_data(&effective) {
            return Err(self.refuse_protected(host_id, action, raw).await);
        }
        Ok(())
    }

    pub async fn ai_sftp_download(&self, host_id: Uuid, remote: &str, local: &str) -> Result<u64> {
        self.require_unlocked()?;
        let action = format!("sftp download {remote} -> {local}");
        self.require_active_id(host_id, &action)?;
        // The local target is unconstrained, but a protected path on either side
        // (e.g. writing onto a local authorized_keys) still trips the kill switch.
        self.guard_protected(host_id, &action, remote).await?;
        let local_path = resolve_local(local);
        self.guard_local(host_id, &action, local, &local_path).await?;
        let (host, decision) = self.authorize_file(host_id, &action).await?;
        if let Some(parent) = local_path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let result = match self.checked_sftp(&host, &action, remote).await {
            Ok(h) => h.download(remote, &local_path, &sftp::Xfer::limited(sftp::MAX_AI_DOWNLOAD)).await,
            Err(e) => Err(e),
        };
        self.audit_file(&host, &action, decision, &result);
        result
    }

    pub async fn ai_sftp_upload(&self, host_id: Uuid, local: &str, remote: &str) -> Result<u64> {
        self.require_unlocked()?;
        let action = format!("sftp upload {local} -> {remote}");
        self.require_active_id(host_id, &action)?;
        self.guard_protected(host_id, &action, remote).await?;
        let local_path = resolve_local(local);
        self.guard_local(host_id, &action, local, &local_path).await?;
        let (host, decision) = self.authorize_file(host_id, &action).await?;
        let result = match self.checked_sftp(&host, &action, remote).await {
            Ok(h) => h.upload(&local_path, remote, &sftp::Xfer::default()).await,
            Err(e) => Err(e),
        };
        self.audit_file(&host, &action, decision, &result);
        result
    }
}

fn reason_to_err(reason: DeniedReason) -> AppError {
    match reason {
        DeniedReason::HostLocked => AppError::HostLocked,
        DeniedReason::AiInactive => AppError::AiDisabled,
    }
}

pub struct AppState {
    pub services: Services,
    pub mcp: Mutex<McpInfo>,
    pub mcp_cancel: tokio_util::sync::CancellationToken,
    pub mcp_token_path: std::path::PathBuf,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_local_expands_home_and_passes_through() {
        let home = std::env::var_os("USERPROFILE")
            .or_else(|| std::env::var_os("HOME"))
            .map(PathBuf::from);

        if let Some(h) = home {
            assert_eq!(resolve_local("~"), h);
            assert_eq!(resolve_local("~/notes/a.txt"), h.join("notes/a.txt"));
        }
        // Anything without a leading ~ is taken verbatim, absolute or relative.
        assert_eq!(resolve_local("/etc/hosts"), PathBuf::from("/etc/hosts"));
        assert_eq!(resolve_local("relative/x"), PathBuf::from("relative/x"));
    }

    #[test]
    fn effective_local_resolves_parent_dirs_after_missing_dirs() {
        let base = std::env::temp_dir().join(format!("kestral_effective_{}", Uuid::new_v4()));
        std::fs::create_dir_all(base.join("data")).unwrap();
        let real = std::fs::canonicalize(&base).unwrap();
        let sneaky = base.join("missing").join("..").join("data").join("x.json");
        assert_eq!(effective_local(&sneaky), real.join("data").join("x.json"));
        let deeper = base.join("a").join("b").join("..").join("..").join("data");
        assert_eq!(effective_local(&deeper), real.join("data"));
        let _ = std::fs::remove_dir_all(&base);
    }

    #[cfg(windows)]
    #[test]
    fn network_and_device_paths_are_not_plain_local() {
        for bad in [
            r"\\localhost\c$\Users\x\.kestral\ai_caps.json",
            r"\\?\UNC\localhost\c$\Users\x\.kestral\ai_caps.json",
            r"\\.\pipe\x",
            r"\\?\GLOBALROOT\Device\HarddiskVolume3\x",
            "//server/share/x",
        ] {
            assert!(!plain_local(std::path::Path::new(bad)), "{bad}");
        }
        for good in [r"C:\Users\x\notes.txt", r"\\?\C:\Users\x\notes.txt", "relative/x", r"\temp\x"] {
            assert!(plain_local(std::path::Path::new(good)), "{good}");
        }
    }
}
