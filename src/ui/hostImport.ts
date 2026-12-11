import * as api from "../api";
import type { Host, SshConfigHost } from "../api";

export const NEW_HOST_EXTRAS = { jump_host_id: null, options: api.DEFAULT_HOST_OPTIONS };

function jumpTarget(jump: string, hosts: Pick<Host, "id" | "name" | "hostname" | "port" | "username">[]): string | null {
  let spec = jump.trim();
  const at = spec.lastIndexOf("@");
  const user = at >= 0 ? spec.slice(0, at) : "";
  if (at >= 0) spec = spec.slice(at + 1);
  let port = 22;
  const v6 = /^\[(.+)\](?::(\d+))?$/.exec(spec);
  if (v6) {
    spec = v6[1];
    if (v6[2]) port = Number(v6[2]);
  } else if (/^[^:]+:\d+$/.test(spec)) {
    const [h, p] = spec.split(":");
    spec = h;
    port = Number(p);
  }
  const name = spec.toLowerCase();
  const byName = hosts.find((h) => h.name.trim().toLowerCase() === name);
  if (byName) return byName.id;
  const byAddr = hosts.find((h) => h.hostname.toLowerCase() === name && h.port === port && (!user || h.username === user));
  return byAddr?.id ?? null;
}

export async function linkProxyJumps(created: { host: Host; config: SshConfigHost }[]): Promise<string[]> {
  const pending = created.filter((c) => c.config.proxy_jump);
  if (pending.length === 0) return [];
  const all = await api.hostList();
  const imported = new Set(created.map((c) => c.host.id));
  const problems: string[] = [];
  for (const c of pending) {
    const hops = c.config.proxy_jump!.split(",");
    const ids = hops.map((j) => jumpTarget(j, all.filter((h) => h.id !== c.host.id)));
    const missing = hops.filter((_, i) => !ids[i]);
    if (missing.length) {
      problems.push(`${c.host.name}: jump host ${missing.join(", ")} is not one of your hosts, so it connects directly`);
      continue;
    }
    const links: [string, string][] = [[c.host.id, ids[ids.length - 1]!], ...ids.slice(1).map((id, i): [string, string] => [id!, ids[i]!])];
    for (const [id, jump] of links) {
      const fresh = all.find((h) => h.id === id);
      if (!fresh || id === jump || (id !== c.host.id && (!imported.has(id) || fresh.jump_host_id))) continue;
      try {
        await api.hostUpdate({ ...fresh, jump_host_id: jump });
        fresh.jump_host_id = jump;
      } catch (e) {
        problems.push(`${fresh.name}: ${String((e as { message?: string })?.message ?? e)}`);
      }
    }
  }
  return problems;
}
