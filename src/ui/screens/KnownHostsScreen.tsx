import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { writeText as clipWrite } from "@tauri-apps/plugin-clipboard-manager";
import * as api from "../../api";
import type { Host, HostKeyChanged, KnownHostEntry } from "../../api";
import { IS_MAC, MONO, errText } from "../mock";
import { CheckIcon, ShieldIcon, WarningIcon } from "../icons";
import { Overlay, useModalLayer } from "../overlays/Dialogs";
import { ItemMenu, MoreButton, useMenu } from "../Menu";
import { Stable } from "../Stable";
import { Block, DetailHead, EmptyState, Facts, List, ListFilter, ListHead, ListItem, ScreenHeader, SplitView, arrowNav, chip, errLine, oneLine, pageBtn, primaryBtn, smallBtn, useNotice } from "../kit";


const dangerOutlineBtn: CSSProperties = { ...pageBtn, border: "1px solid var(--err)", background: "transparent", color: "var(--err)" };

function disabledLook(disabled: boolean): CSSProperties {
  return disabled ? { opacity: 0.55, cursor: "default" } : {};
}

async function sshPath(file?: string): Promise<string | undefined> {
  try {
    const home = await api.localHome();
    const sep = home.includes("\\") ? "\\" : "/";
    const dir = `${home.replace(/[\\/]+$/, "")}${sep}.ssh`;
    return file ? `${dir}${sep}${file}` : dir;
  } catch {
    return undefined;
  }
}

/** "ssh-ed25519" -> "ED25519", "ecdsa-sha2-nistp256" -> "ECDSA"; already short names pass through. */
function keyTypeLabel(t: string): string {
  const k = t.trim();
  if (k === "ssh-ed25519") return "ED25519";
  if (k === "sk-ssh-ed25519@openssh.com") return "ED25519-SK";
  if (k === "ssh-rsa") return "RSA";
  if (k === "ssh-dss") return "DSA";
  if (k.startsWith("ecdsa-sha2-")) return "ECDSA";
  if (k.startsWith("sk-ecdsa-sha2-")) return "ECDSA-SK";
  return k.toUpperCase() || "Unknown";
}

function hostLabel(host: string, port: number): string {
  return port === 22 ? host : `${host}:${port}`;
}

/** Parses one pattern of a known_hosts host field ("name" or "[name]:port"). */
function parsePattern(p: string): { host: string; port: number } {
  const m = /^\[(.+)\]:(\d+)$/.exec(p);
  return m ? { host: m[1], port: Number(m[2]) } : { host: p, port: 22 };
}

/** The readable names of a host field; hashed parts are left out. */
function plainNames(e: KnownHostEntry): string[] {
  return e.hosts
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("|1|"));
}

/**
 * Identity of an entry independent of its line number, which shifts whenever the file changes.
 * Selection and removal go by this, so a stale list can never remove someone else's line.
 */
function entryId(e: KnownHostEntry): string {
  return `${e.hosts}\u0000${e.key_type}\u0000${e.fingerprint}`;
}

function rowKey(e: KnownHostEntry): string {
  return `${e.line}\u0000${entryId(e)}`;
}

function entryName(e: KnownHostEntry): string {
  return e.hashed ? `hashed entry on line ${e.line}` : hostLabel(e.host, e.port);
}

/* ---------- host matching, mirroring the backend's hosts_match ---------- */

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** OpenSSH glob: `*` any run, `?` one character. */
function globMatch(pattern: string, text: string): boolean {
  const p = Array.from(pattern);
  const t = Array.from(text);
  let pi = 0;
  let ti = 0;
  let star: [number, number] | null = null;
  while (ti < t.length) {
    if (pi < p.length && (p[pi] === "?" || p[pi] === t[ti])) {
      pi++;
      ti++;
    } else if (pi < p.length && p[pi] === "*") {
      star = [pi, ti];
      pi++;
    } else if (star) {
      pi = star[0] + 1;
      ti = star[1] + 1;
      star = [star[0], star[1] + 1];
    } else {
      return false;
    }
  }
  return p.slice(pi).every((c) => c === "*");
}

const hmacKeys = new Map<string, Promise<CryptoKey>>();

/** One `|1|base64(salt)|base64(HMAC-SHA1(salt, name))` part against several spellings of a name. */
async function hashedMatch(entry: string, candidates: string[]): Promise<boolean> {
  const [, , salt, hash] = entry.split("|");
  if (!salt || !hash) return false;
  try {
    const want = b64ToBytes(hash);
    let pending = hmacKeys.get(salt);
    if (!pending) hmacKeys.set(salt, (pending = crypto.subtle.importKey("raw", b64ToBytes(salt), { name: "HMAC", hash: "SHA-1" }, false, ["sign"])));
    const key = await pending;
    for (const c of candidates) {
      const got = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(c)));
      if (got.length === want.length && got.every((b, i) => b === want[i])) return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function hostsMatch(field: string, host: string, port: number): Promise<boolean> {
  const target = port === 22 ? host : `[${host}]:${port}`;
  const lower = target.toLowerCase();
  let matched = false;
  for (const entry of field.split(",")) {
    if (entry.startsWith("|1|")) {
      if (await hashedMatch(entry, [target, lower])) matched = true;
      continue;
    }
    const negated = entry.startsWith("!");
    const pattern = negated ? entry.slice(1) : entry;
    if (globMatch(pattern.toLowerCase(), lower)) {
      if (negated) return false;
      matched = true;
    }
  }
  return matched;
}

/* ---------- screen ---------- */

function changedWhen(at: number | undefined): string {
  if (!at) return "changed";
  const d = new Date(at);
  if (d.toDateString() === new Date().toDateString()) return `changed today at ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
  return `changed on ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
}

export function KnownHostsScreen(p: {
  changed: (HostKeyChanged & { at?: number })[];
  hosts?: Host[];
  active?: boolean;
  onReviewChanged(c: HostKeyChanged): void;
  onDismissChanged(c: HostKeyChanged): void;
}) {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const [entries, setEntries] = useState<KnownHostEntry[] | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [changedRows, setChangedRows] = useState<Set<string>>(new Set());
  const [rowHosts, setRowHosts] = useState<Map<string, Host[]>>(new Map());
  const [notice, setNotice] = useNotice();
  const [transfer, setTransfer] = useState<"" | "import" | "export">("");
  const [confirm, setConfirm] = useState<KnownHostEntry[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const menu = useMenu<string>();
  const fileMenu = useMenu<string>();
  const anchor = useRef<string | null>(null);
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const copyTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.knownHostsList();
      if (!alive.current) return;
      setEntries(list);
      setLoadErr("");
    } catch (e) {
      if (alive.current) setLoadErr(errText(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  // Keyed by content so a parent passing a fresh array each render does not trigger reloads.
  const changedKey = p.changed.map((c) => `${c.host}\u0000${c.port}\u0000${c.key_type}\u0000${c.fingerprint}`).join("\u0001");
  const changedRef = useRef(p.changed);
  changedRef.current = p.changed;

  useEffect(() => {
    refresh();
  }, [refresh, changedKey]);

  const wasActive = useRef(p.active);
  useEffect(() => {
    if (p.active && wasActive.current === false) refresh();
    wasActive.current = p.active;
  }, [p.active, refresh]);

  const hostsKey = (p.hosts ?? []).map((h) => `${h.id}\u0000${h.name}\u0000${h.hostname}\u0000${h.port}`).join("\u0001");
  const hostsRef = useRef(p.hosts ?? []);
  hostsRef.current = p.hosts ?? [];
  useEffect(() => {
    const hosts = hostsRef.current;
    if (!entries || hosts.length === 0) {
      setRowHosts(new Map());
      return;
    }
    let live = true;
    (async () => {
      const out = new Map<string, Host[]>();
      for (const e of entries) {
        const hit: Host[] = [];
        for (const h of hosts) if (await hostsMatch(e.hosts, h.hostname, h.port)) hit.push(h);
        if (hit.length) out.set(rowKey(e), hit);
      }
      if (live) setRowHosts(out);
    })();
    return () => {
      live = false;
    };
  }, [entries, hostsKey]);

  const nameFor = (host: string, port: number) => (p.hosts ?? []).find((h) => h.hostname.toLowerCase() === host.toLowerCase() && h.port === port)?.name;

  // Which rows hold a saved key for a host whose key changed. Rows are matched the way the
  // backend matches them (wildcards, negations, hashed names), which needs async hashing.
  useEffect(() => {
    const changed = changedRef.current;
    if (!entries || changed.length === 0) {
      setChangedRows(new Set());
      return;
    }
    let live = true;
    (async () => {
      const hits = new Set<string>();
      for (const e of entries) {
        for (const c of changed) {
          if (await hostsMatch(e.hosts, c.host, c.port)) {
            hits.add(rowKey(e));
            break;
          }
        }
      }
      if (live) setChangedRows(hits);
    })();
    return () => {
      live = false;
    };
  }, [entries, changedKey]);

  // One banner per host and port, even when it reported several new keys.
  const banners = useMemo(() => {
    const groups = new Map<string, (HostKeyChanged & { at?: number })[]>();
    for (const c of p.changed) {
      const k = `${c.host}\u0000${c.port}`;
      groups.set(k, [...(groups.get(k) ?? []), c]);
    }
    return [...groups.entries()];
  }, [p.changed]);

  const visible = useMemo(() => {
    const all = entries ?? [];
    const q = filter.trim().toLowerCase();
    if (!q) return all;
    const word = q.replace(/[()]/g, "");
    return all.filter(
      (e) =>
        plainNames(e).some((n) => n.toLowerCase().includes(q)) ||
        (rowHosts.get(rowKey(e)) ?? []).some((h) => h.name.toLowerCase().includes(q) || hostLabel(h.hostname, h.port).toLowerCase().includes(q)) ||
        e.fingerprint.toLowerCase().includes(q) ||
        keyTypeLabel(e.key_type).toLowerCase().includes(q) ||
        (e.hashed && word.length >= 3 && "hashed".startsWith(word)),
    );
  }, [entries, filter, rowHosts]);

  const shownName = (e: KnownHostEntry) => {
    const m = rowHosts.get(rowKey(e));
    return m ? m.map((h) => h.name).join(", ") : entryName(e);
  };

  // Only rows the user can see stay selected, so a bulk remove never touches hidden or vanished entries.
  useEffect(() => {
    setSelected((cur) => {
      if (cur.size === 0) return cur;
      const shown = new Set(visible.map(entryId));
      const next = new Set([...cur].filter((id) => shown.has(id)));
      return next.size === cur.size ? cur : next;
    });
  }, [visible]);

  const chosen = visible.filter((e) => selected.has(entryId(e)));
  const current = chosen.length === 1 ? chosen[0] : chosen.length === 0 ? visible[0] ?? null : null;
  const isSel = (e: KnownHostEntry) => (chosen.length ? selected.has(entryId(e)) : e === current);
  const ids = visible.map((e) => ({ id: entryId(e) }));

  function pick(e: KnownHostEntry, ev?: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) {
    const id = entryId(e);
    const order = ids.map((x) => x.id);
    const from = order.indexOf(anchor.current ?? (current ? entryId(current) : id));
    if (ev?.shiftKey && from >= 0) {
      const to = order.indexOf(id);
      setSelected(new Set(order.slice(Math.min(from, to), Math.max(from, to) + 1)));
      return;
    }
    anchor.current = id;
    if (ev && (IS_MAC ? ev.metaKey : ev.ctrlKey)) {
      setSelected((cur) => {
        const next = new Set(cur.size ? cur : current ? [entryId(current)] : []);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      return;
    }
    setSelected(new Set([id]));
  }

  function describe(e: KnownHostEntry) {
    const matched = rowHosts.get(rowKey(e));
    const addresses = e.hashed
      ? (matched ?? []).map((h) => hostLabel(h.hostname, h.port))
      : plainNames(e).map((a) => {
          const x = parsePattern(a);
          return hostLabel(x.host, x.port);
        });
    const title = matched ? matched.map((h) => h.name).join(", ") : e.hashed ? "Hashed entry" : hostLabel(e.host, e.port);
    return { matched, title, addresses: [...new Set(addresses)].filter((a) => a !== title) };
  }

  async function copyFingerprint(e: KnownHostEntry) {
    try {
      await clipWrite(e.fingerprint);
      if (!alive.current) return;
      setCopied(rowKey(e));
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => alive.current && setCopied(null), 1400);
    } catch (err) {
      if (alive.current) setNotice({ tone: "err", text: `Could not copy: ${errText(err)}` });
    }
  }

  async function importFile() {
    if (transfer) return;
    setNotice(null);
    let path: string | null = null;
    try {
      const picked = await openDialog({ multiple: false, directory: false, title: "Import known_hosts", defaultPath: await sshPath() });
      path = typeof picked === "string" ? picked : null;
    } catch (e) {
      if (alive.current) setNotice({ tone: "err", text: errText(e) });
      return;
    }
    if (!path || !alive.current) return;
    setTransfer("import");
    try {
      const added = await api.knownHostsImport(path);
      if (!alive.current) return;
      setNotice({
        tone: "ok",
        text: !added ? "Nothing new to import. Every entry was already known." : `Imported ${added} ${added === 1 ? "entry" : "entries"}.`,
      });
      await refresh();
    } catch (e) {
      if (alive.current) setNotice({ tone: "err", text: `Import failed: ${errText(e)}` });
    } finally {
      if (alive.current) setTransfer("");
    }
  }

  async function exportFile() {
    if (transfer) return;
    setNotice(null);
    let path: string | null = null;
    try {
      const picked = await saveDialog({ title: "Export to known_hosts", defaultPath: (await sshPath("known_hosts")) ?? "known_hosts" });
      path = typeof picked === "string" ? picked : null;
    } catch (e) {
      if (alive.current) setNotice({ tone: "err", text: errText(e) });
      return;
    }
    if (!path || !alive.current) return;
    setTransfer("export");
    try {
      const n = await api.knownHostsExport(path);
      if (!alive.current) return;
      setNotice({ tone: "ok", text: !n ? "Nothing to export. That file already has every entry." : `Exported ${n} ${n === 1 ? "entry" : "entries"} to ${path}.` });
    } catch (e) {
      if (alive.current) setNotice({ tone: "err", text: `Export failed: ${errText(e)}` });
    } finally {
      if (alive.current) setTransfer("");
    }
  }

  /** Looks the entries up again by identity right before removing, so shifted lines are never hit. */
  async function remove(list: KnownHostEntry[]) {
    const want = new Set(list.map(entryId));
    const done = list.length === 1 ? `Removed ${shownName(list[0])}.` : `Removed ${list.length} entries.`;
    const fresh = await api.knownHostsList();
    const hits = fresh.filter((e) => want.has(entryId(e)));
    if (new Set(hits.map(entryId)).size !== want.size) {
      if (alive.current) await refresh();
      throw new Error("The list changed, so nothing was removed. Check it and try again.");
    }
    await api.knownHostsRemove(hits.map((e) => e.line), hits);
    if (!alive.current) return;
    setSelected((cur) => new Set([...cur].filter((id) => !want.has(id))));
    setNotice({ tone: "ok", text: done });
    await refresh();
    const left = await api.knownHostsList().catch(() => null);
    if (!left || !alive.current) return;
    for (const c of changedRef.current) {
      let still = false;
      for (const e of left) {
        if (await hostsMatch(e.hosts, c.host, c.port)) {
          still = true;
          break;
        }
      }
      if (!still) p.onDismissChanged(c);
    }
  }

  const lastNotice = useRef(notice);
  if (notice) lastNotice.current = notice;
  const shownNotice = notice ?? lastNotice.current;
  const removeBtn: CSSProperties = { ...pageBtn, color: "var(--err)" };

  function single(e: KnownHostEntry) {
    const d = describe(e);
    const isCopied = copied === rowKey(e);
    return (
      <>
        <DetailHead
          title={d.title}
          sub={`${keyTypeLabel(e.key_type)} key`}
          actions={
            <>
              <button type="button" onClick={() => copyFingerprint(e)} style={primaryBtn}>
                <Stable text={isCopied ? "Copied" : "Copy fingerprint"} alts={["Copy fingerprint", "Copied"]} />
              </button>
              <button type="button" onClick={() => setConfirm([e])} style={removeBtn}>Remove…</button>
            </>
          }
        />
        <Block title="Key">
          <Facts
            rows={[
              ["Address", e.hashed && !d.matched ? <span style={{ color: "var(--text-3)" }} title="OpenSSH stored this name hashed, so it cannot be shown.">Hashed</span> : d.addresses.join(", ") || d.title],
              ["Key type", keyTypeLabel(e.key_type)],
              [
                "Fingerprint",
                <button
                  type="button"
                  onClick={() => copyFingerprint(e)}
                  title={isCopied ? "Copied" : `${e.fingerprint}\nClick to copy`}
                  aria-label={isCopied ? "Fingerprint copied" : "Copy fingerprint"}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%", padding: 0, border: 0, background: "transparent", fontFamily: MONO, fontSize: 12, color: isCopied ? "var(--ok)" : "var(--text)", cursor: "copy" }}
                >
                  <span style={oneLine}>{e.fingerprint}</span>
                  <span aria-hidden="true" style={{ display: "flex", flex: "none", width: 12, visibility: isCopied ? "visible" : "hidden" }}><CheckIcon size={12} /></span>
                </button>,
              ],
            ]}
          />
        </Block>
        <Block title="Used by">
          {d.matched ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {d.matched.map((h) => <span key={h.id} style={chip} title={hostLabel(h.hostname, h.port)}>{h.name}</span>)}
            </div>
          ) : (
            <p style={{ margin: 0, color: "var(--text-3)" }}>Not used by any saved host</p>
          )}
        </Block>
      </>
    );
  }

  return (
    <main style={{ position: "relative", flex: 1, minWidth: 0, display: "flex", flexDirection: "column", minHeight: 0 }}>
      <ScreenHeader title="Known hosts" />

      {banners.map(([key, group]) => {
        const first = group[0];
        const name = nameFor(first.host, first.port) ?? hostLabel(first.host, first.port);
        return (
          <div key={key} role="alert" style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, margin: "12px 10px 0", padding: "12px 14px", border: "1px solid var(--warn)", borderRadius: 8, background: "var(--warn-tint)" }}>
            <span style={{ color: "var(--warn)", display: "flex" }}><WarningIcon size={18} /></span>
            <p style={{ flex: "1 1 320px", margin: 0, overflowWrap: "anywhere" }}>
              The host key of <strong>{name}</strong> {changedWhen(Math.max(...group.map((c) => c.at ?? 0)) || undefined)}. Check it before you connect again.
            </p>
            <button type="button" onClick={() => p.onReviewChanged(group[group.length - 1])} style={{ display: "flex", alignItems: "center", height: 28, padding: "0 12px", border: 0, borderRadius: 6, background: "var(--btn)", color: "var(--btn-text)", fontSize: 12, fontWeight: 500, cursor: "pointer" }}>Review</button>
            <button type="button" onClick={() => group.forEach((c) => p.onDismissChanged(c))} style={{ height: 28, padding: "0 10px", border: 0, borderRadius: 6, background: "transparent", color: "var(--text-2)", fontSize: 12, cursor: "pointer" }}>Dismiss</button>
          </div>
        );
      })}

      {loadErr && entries === null ? (
        <EmptyState>
          <span style={{ color: "var(--err)", fontSize: 12 }}>Could not read the known hosts: {loadErr}</span>
          <button type="button" onClick={refresh} disabled={loading} style={{ ...smallBtn, ...disabledLook(loading) }}>Try again</button>
        </EmptyState>
      ) : entries === null ? (
        <EmptyState>Loading…</EmptyState>
      ) : entries.length === 0 ? (
        <EmptyState icon={<ShieldIcon size={20} />}>
          <span>No known hosts yet</span>
          <span style={{ fontSize: 12, color: "var(--text-3)" }}>Hosts you trust when you connect are saved here, encrypted in your vault.</span>
          <button type="button" onClick={importFile} disabled={!!transfer} style={{ ...primaryBtn, ...disabledLook(!!transfer) }}>
            <Stable text={transfer === "import" ? "Importing…" : "Import known_hosts"} alts={["Import known_hosts", "Importing…"]} />
          </button>
        </EmptyState>
      ) : (
        <SplitView
          detailLabel="Known host details"
          list={
            <>
              <ListHead filter={<ListFilter value={filter} onChange={setFilter} placeholder="Search known hosts" />} add={<MoreButton menu={fileMenu} itemKey="file" label="Import or export known hosts" />} />
              {loadErr && <p style={{ ...errLine, margin: "0 8px" }}>Could not refresh: {loadErr}</p>}
              {visible.length === 0 ? (
                <p style={{ margin: 8, fontSize: 12, color: "var(--text-2)" }}>No entries match “{filter.trim()}”.</p>
              ) : (
                <List label="Known hosts">
                  {visible.map((e, i) => {
                    const d = describe(e);
                    const rk = rowKey(e);
                    const changed = changedRows.has(rk);
                    return (
                      <ListItem
                        key={rk}
                        buttonRef={(el) => {
                          if (el) itemRefs.current.set(entryId(e), el);
                          else itemRefs.current.delete(entryId(e));
                        }}
                        icon={changed ? <WarningIcon /> : <ShieldIcon />}
                        iconColor={changed ? "var(--warn)" : undefined}
                        title={<span title={e.hosts} style={e.hashed && !d.matched ? { color: "var(--text-2)" } : undefined}>{d.title}</span>}
                        sub={[changed ? "Key changed" : "", keyTypeLabel(e.key_type), ...d.addresses].filter(Boolean).join(" · ")}
                        selected={isSel(e)}
                        onSelect={(ev) => pick(e, ev)}
                        onMenu={(ev) => {
                          if (!isSel(e)) pick(e);
                          menu.openAt(ev, rk);
                        }}
                        onKeyDown={(ev) => {
                          if ((IS_MAC ? ev.metaKey : ev.ctrlKey) && ev.key.toLowerCase() === "a") {
                            ev.preventDefault();
                            setSelected(new Set(ids.map((x) => x.id)));
                            return;
                          }
                          arrowNav(ids, i, ev, (id) => {
                            anchor.current = id;
                            setSelected(new Set([id]));
                          }, (id) => itemRefs.current.get(id)?.focus());
                        }}
                      />
                    );
                  })}
                </List>
              )}
            </>
          }
        >
          {chosen.length > 1 ? (
            <>
              <DetailHead
                title={`${chosen.length} known hosts selected`}
                actions={
                  <>
                    <button type="button" onClick={() => setConfirm(chosen)} style={removeBtn}>Remove…</button>
                    <button type="button" onClick={() => setSelected(new Set())} style={pageBtn}>Clear selection</button>
                  </>
                }
              />
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {chosen.map((e) => <span key={rowKey(e)} style={chip}>{describe(e).title}</span>)}
              </div>
            </>
          ) : current ? (
            single(current)
          ) : null}
        </SplitView>
      )}

      <ItemMenu
        menu={menu}
        label="Known host actions"
        items={(k) => {
          const e = visible.find((x) => rowKey(x) === k);
          if (!e) return [];
          const many = chosen.length > 1 && selected.has(entryId(e));
          return [{ label: "Copy fingerprint", onSelect: () => copyFingerprint(e) }, null, { label: many ? `Remove ${chosen.length} entries…` : "Remove…", danger: true, onSelect: () => setConfirm(many ? chosen : [e]) }];
        }}
      />
      <ItemMenu
        menu={fileMenu}
        label="Known hosts file"
        items={() => [
          { label: "Import known_hosts…", disabled: !!transfer, onSelect: importFile },
          { label: "Export known_hosts…", disabled: !!transfer, onSelect: exportFile },
        ]}
      />

      <div
        aria-hidden={notice ? undefined : true}
        inert={notice ? undefined : true}
        style={{ position: "absolute", left: "50%", bottom: 20, zIndex: 5, display: "flex", alignItems: "center", gap: 8, height: 40, maxWidth: "calc(100% - 56px)", padding: "0 14px", border: "1px solid var(--line)", borderRadius: 8, background: "var(--bg)", boxShadow: "var(--shadow)", boxSizing: "border-box", opacity: notice ? 1 : 0, transform: `translate(-50%, ${notice ? 0 : 8}px)`, transition: "opacity 140ms ease-out, transform 140ms ease-out", pointerEvents: notice ? "auto" : "none" }}
      >
        {shownNotice && <span role="status" title={shownNotice.text} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12, color: shownNotice.tone === "err" ? "var(--err)" : "var(--text)" }}>{shownNotice.text}</span>}
      </div>

      {confirm && <RemoveDialog entries={confirm} nameOf={shownName} onConfirm={() => remove(confirm)} onClose={() => setConfirm(null)} />}
    </main>
  );
}

const LIST_MAX = 5;

/** Destructive, so Escape only (no backdrop close) and focus starts on Cancel. */
function RemoveDialog({ entries, nameOf, onConfirm, onClose }: { entries: KnownHostEntry[]; nameOf(e: KnownHostEntry): string; onConfirm(): Promise<void>; onClose(): void }) {
  const ref = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const close = () => {
    if (!busy) onClose();
  };
  const z = useModalLayer(ref, { onEscape: close, initialFocus: cancelRef });

  useEffect(() => {
    if (err) cancelRef.current?.focus();
  }, [err]);

  const single = entries.length === 1;
  async function run() {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      await onConfirm();
      if (alive.current) onClose();
    } catch (e) {
      if (!alive.current) return;
      setErr(errText(e));
      setBusy(false);
    }
  }

  const cancelBtn = (
    <button key="cancel" ref={cancelRef} type="button" onClick={close} disabled={busy} style={{ ...pageBtn, padding: "0 14px", ...disabledLook(busy) }}>Cancel</button>
  );
  const removeBtn = (
    <button key="remove" type="button" onClick={run} disabled={busy} style={{ ...dangerOutlineBtn, padding: "0 14px", ...disabledLook(busy) }}>
      <Stable text={busy ? "Removing…" : "Remove"} alts={["Remove", "Removing…"]} />
    </button>
  );
  const shown = entries.slice(0, LIST_MAX);
  const more = entries.length - shown.length;

  return (
    <Overlay z={z}>
      <section ref={ref} role="alertdialog" aria-modal="true" aria-label={single ? "Remove known host" : "Remove known hosts"} tabIndex={-1} style={{ width: 440, maxWidth: "100%", maxHeight: "100%", overflow: "auto", display: "flex", flexDirection: "column", gap: 14, padding: 24, borderRadius: 12, background: "var(--bg)", color: "var(--text)", boxShadow: "var(--shadow)", boxSizing: "border-box", outline: "none" }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{single ? "Remove known host" : `Remove ${entries.length} known hosts`}</h2>
        <div style={{ color: "var(--text-2)", lineHeight: 1.5, overflowWrap: "anywhere" }}>
          {single ? (
            <p style={{ margin: 0 }}>
              Remove the {keyTypeLabel(entries[0].key_type)} key of <strong style={{ color: "var(--text)" }}>{nameOf(entries[0])}</strong> from your known hosts?
            </p>
          ) : (
            <>
              <p style={{ margin: 0 }}>Remove these entries from your known hosts?</p>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {shown.map((e) => (
                  <li key={rowKey(e)}>
                    <span style={{ color: "var(--text)" }}>{nameOf(e)}</span> ({keyTypeLabel(e.key_type)})
                  </li>
                ))}
                {more > 0 && <li>and {more} more</li>}
              </ul>
            </>
          )}
          <p style={{ margin: "8px 0 0" }}>You will be asked to verify the host key again on the next connection.</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
          <p role="alert" title={err || undefined} style={{ flex: "1 1 0", minWidth: 0, margin: 0, fontSize: 12, lineHeight: "16px", color: "var(--err)", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{err}</p>
          {IS_MAC ? [cancelBtn, removeBtn] : [removeBtn, cancelBtn]}
        </div>
      </section>
    </Overlay>
  );
}
