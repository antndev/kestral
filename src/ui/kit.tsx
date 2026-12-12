import { Children, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode, Ref } from "react";
import { CloseIcon, PlusIcon, SearchIcon } from "./icons";
import { IS_MAC, statusColor } from "./mock";
import type { Status } from "./mock";

export const keyboardFocus = (el: Element) => el.matches(":focus-visible") && !document.documentElement.hasAttribute("data-mouse");
export const srOnly: CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" };
export const oneLine: CSSProperties = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
export const errLine: CSSProperties = { margin: 0, fontSize: 12, color: "var(--err)", overflowWrap: "anywhere" };
export const pageBtn: CSSProperties = { display: "flex", alignItems: "center", gap: 6, height: 32, padding: "0 12px", border: "1px solid var(--btn-line)", borderRadius: 6, background: "var(--btn)", color: "var(--btn-text)", cursor: "pointer", boxSizing: "border-box", whiteSpace: "nowrap" };
export const primaryBtn: CSSProperties = { ...pageBtn, background: "var(--pri)", color: "var(--pri-text)", fontWeight: 500 };
export const dangerBtn: CSSProperties = { ...pageBtn, color: "var(--err)" };
export const rowBtn: CSSProperties = { ...pageBtn, width: 144, justifyContent: "center" };
export const smallBtn: CSSProperties = { display: "flex", alignItems: "center", gap: 6, height: 28, padding: "0 10px", border: "1px solid var(--btn-line)", borderRadius: 6, background: "var(--btn)", color: "var(--btn-text)", fontSize: 12, cursor: "pointer", boxSizing: "border-box", whiteSpace: "nowrap" };
export const smallPrimaryBtn: CSSProperties = { ...smallBtn, background: "var(--pri)", color: "var(--pri-text)", fontWeight: 500 };
export const iconBtn: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, padding: 0, border: 0, borderRadius: 6, background: "transparent", color: "var(--text-2)", cursor: "pointer", flex: "none" };
export const linkBtn: CSSProperties = { padding: 0, border: 0, background: "transparent", color: "var(--link)", textDecoration: "underline", textUnderlineOffset: 2, fontSize: 12, cursor: "pointer" };
export const field: CSSProperties = { width: "100%", height: 32, padding: "0 10px", border: "1px solid var(--line)", borderRadius: 6, background: "var(--bg-sunken)", color: "var(--text)", boxSizing: "border-box" };
export const fieldLabel: CSSProperties = { display: "block", marginBottom: 6, fontSize: 12, fontWeight: 500, color: "var(--text-2)" };
export const sectionLabel: CSSProperties = { margin: "0 0 8px", fontSize: 12, fontWeight: 500, color: "var(--text-2)" };
export const tabular: CSSProperties = { fontVariantNumeric: "tabular-nums" };
const infoRow: CSSProperties = { display: "flex", alignItems: "center", gap: 16, minHeight: 40, padding: "6px 14px", boxSizing: "border-box" };
export const nameLink: CSSProperties = { padding: 0, border: 0, background: "transparent", color: "var(--text)", font: "inherit", textDecoration: "underline", textDecorationColor: "var(--text-3)", textUnderlineOffset: 3, cursor: "pointer" };
export const group: CSSProperties = { border: "1px solid var(--group-line)", borderRadius: 8, background: "var(--bg-group)", overflow: "hidden" };
export const muted: CSSProperties = { color: "var(--text-3)" };
export const th: CSSProperties = { height: 32, padding: "0 12px", fontWeight: 500, textAlign: "left", color: "var(--text-2)", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" };
export const td: CSSProperties = { height: 40, padding: "0 12px", borderBottom: "1px solid var(--line-soft)" };

/** Returns a ref that is false once the component has unmounted, to drop late async results. */
export function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}

export type Notice = { tone: "ok" | "err"; text: string } | null;

/** A notice that clears itself: after 4 seconds, an error after 8. */
export function useNotice<N extends { tone: "ok" | "err" } = NonNullable<Notice>>(): [N | null, (n: N | null) => void] {
  const [notice, set] = useState<N | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = useCallback((n: N | null) => {
    window.clearTimeout(timer.current);
    set(n);
    if (n) timer.current = window.setTimeout(() => set(null), n.tone === "err" ? 8000 : 4000);
  }, []);
  return [notice, show];
}

export function StatusText({ notice, style }: { notice: Notice; style?: CSSProperties }) {
  const last = useRef<Notice>(null);
  if (notice) last.current = notice;
  const n = notice ?? last.current;
  return (
    <span role="status" aria-hidden={notice ? undefined : true} title={n?.text} style={{ ...oneLine, fontSize: 12, color: n?.tone === "err" ? "var(--err)" : "var(--text-2)", opacity: notice ? 1 : 0, transition: "opacity 160ms ease-out", ...style }}>
      {n?.text}
    </span>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  const w = size > 16 ? 2.5 : 2;
  const r = (size - w) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg aria-hidden="true" data-keep-motion width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "none", animation: "kst-spin 0.8s linear infinite" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={w} style={{ stroke: "color-mix(in srgb, currentColor 25%, transparent)" }} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeDasharray={`${c * 0.3} ${c}`} />
    </svg>
  );
}

let leaveFn: (() => Promise<boolean>) | null = null;
let leaving: Promise<boolean> | null = null;

export function useLeave(leave: (() => Promise<boolean>) | false) {
  const ref = useRef(leave);
  ref.current = leave;
  const on = !!leave;
  useEffect(() => {
    if (!on) return;
    const fn = () => (ref.current ? ref.current() : Promise.resolve(true));
    leaveFn = fn;
    return () => {
      if (leaveFn === fn) leaveFn = null;
    };
  }, [on]);
}

function leave(): Promise<boolean> {
  if (!leaveFn) return Promise.resolve(true);
  return (leaving ??= leaveFn().catch(() => false).finally(() => (leaving = null)));
}

export function whenLeft(then: () => void, always = false) {
  if (!leaveFn) return then();
  void leave().then((ok) => (ok || always) && then());
}

export const pageNav: CSSProperties = { flex: "0 0 280px", display: "flex", flexDirection: "column", gap: 2, minWidth: 0, padding: "12px 10px", borderRight: "1px solid var(--line)", boxSizing: "border-box", overflow: "auto" };
export const pageBody: CSSProperties = { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", padding: "24px 28px 28px", overflow: "auto", scrollbarGutter: "stable", boxSizing: "border-box" };
export const pageColumn: CSSProperties = { width: "100%", maxWidth: 760, margin: "0 auto" };
export const pageTitle: CSSProperties = { margin: "0 0 8px", fontSize: 16, fontWeight: 600 };
export const row: CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, padding: "12px 14px" };
export const blockRow: CSSProperties = { display: "grid", gap: 10, padding: "12px 14px" };
export const rowHead: CSSProperties = { flex: "1 1 220px", minWidth: 0 };
export const sub: CSSProperties = { margin: "2px 0 0", fontSize: 12, color: "var(--text-2)" };
export const navItem = (active: boolean, dim = false): CSSProperties => ({ height: 32, flex: "none", padding: "0 10px", border: 0, borderRadius: 6, background: active ? "var(--sel)" : undefined, color: dim ? "var(--text-3)" : "var(--text)", textAlign: "left", cursor: "pointer" });

export function Toggle(p: { on: boolean; onChange(v: boolean): void; label?: string; labelledBy?: string; describedBy?: string; disabled?: boolean; title?: string }) {
  const settled = useRef(false);
  useEffect(() => {
    if (!p.disabled) settled.current = true;
  }, [p.disabled]);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={p.on}
      aria-label={p.label}
      aria-labelledby={p.labelledBy}
      aria-describedby={p.describedBy}
      disabled={p.disabled}
      title={p.title}
      onClick={() => p.onChange(!p.on)}
      style={{ position: "relative", display: "block", flex: "none", width: 30, height: 18, padding: 0, border: 0, borderRadius: 9, background: p.on ? "var(--accent)" : "var(--light-ring)", cursor: "pointer", transition: settled.current ? "background-color 120ms" : "none" }}
    >
      <span aria-hidden="true" style={{ position: "absolute", top: 2, left: p.on ? 14 : 2, width: 14, height: 14, borderRadius: "50%", background: "#FFFFFF", transition: settled.current ? "left 120ms ease-out" : "none" }} />
    </button>
  );
}

export function UpdateDot({ corner }: { corner?: boolean }) {
  return (
    <span title="Update available" style={{ position: corner ? "absolute" : "relative", top: corner ? 4 : undefined, right: corner ? 4 : undefined, width: 6, height: 6, flex: "none", borderRadius: "50%", background: "var(--accent)" }}>
      <span style={srOnly}>Update available</span>
    </span>
  );
}

export function ScreenHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <h1 style={srOnly}>{title}</h1>
      {children && (
        <div data-screen-head style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, minHeight: 56, flex: "none", padding: "12px 10px", boxSizing: "border-box" }}>
          {children}
        </div>
      )}
    </>
  );
}

export function ListHead({ filter, add }: { filter: ReactNode; add?: ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 8, flex: "none" }}>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>{filter}</div>
      {add}
    </div>
  );
}

export function AddButton({ label, onClick, disabled }: { label: string; onClick(e: ReactMouseEvent<HTMLButtonElement>): void; disabled?: boolean }) {
  return (
    <button type="button" data-icon-btn aria-label={label} title={label} onClick={onClick} disabled={disabled} style={{ ...iconBtn, width: 32, height: 32 }}>
      <PlusIcon size={16} sw={1.25} />
    </button>
  );
}

export function SplitView({ list, children, detailLabel, top }: { list: ReactNode; children: ReactNode; detailLabel: string; top?: ReactNode }) {
  const detail = useRef<HTMLElement>(null);
  useEffect(() => {
    const inside = (t: EventTarget | null) => t instanceof Node && !!detail.current?.contains(t);
    const click = (e: MouseEvent) => {
      if (leaveFn && !inside(e.target) && !(e.target instanceof Element && e.target.closest('[role="menu"], [data-anim="overlay"], [data-no-leave]'))) void leave();
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing || !leaveFn || !(inside(e.target) || e.target === document.body)) return;
      e.preventDefault();
      void leave();
    };
    document.addEventListener("click", click, true);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener("keydown", key);
    };
  }, []);
  return (
    <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
      <div style={{ flex: "0 0 280px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8, padding: "12px 10px", borderRight: "1px solid var(--line)", boxSizing: "border-box", overflow: "auto" }}>{list}</div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        {top && <div style={{ display: "flex", flex: "none", padding: "12px 28px 0" }}>{top}</div>}
        <section ref={detail} aria-label={detailLabel} style={{ flex: 1, minHeight: 0, padding: "24px 28px", overflow: "auto", scrollbarGutter: "stable", boxSizing: "border-box" }}>
          <div style={{ width: "100%", maxWidth: 760, display: "flex", flexDirection: "column", gap: 20 }}>{children}</div>
        </section>
      </div>
    </div>
  );
}

export function ListFilter({ value, onChange, placeholder, onKeyDown, inputRef }: { value: string; onChange(v: string): void; placeholder: string; onKeyDown?(e: KeyboardEvent<HTMLInputElement>): void; inputRef?: Ref<HTMLInputElement> }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 6, height: 32, flex: "none", padding: "0 10px", border: "1px solid var(--line)", borderRadius: 6, background: "var(--bg-sunken)", color: "var(--text-2)", boxSizing: "border-box" }}>
      <SearchIcon size={14} />
      <span style={srOnly}>{placeholder}</span>
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented) return;
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder={placeholder}
        style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: "var(--text)" }}
      />
      {value && (
        <button
          type="button"
          data-icon-btn
          tabIndex={-1}
          aria-label="Clear search"
          title="Clear"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            onChange("");
            e.currentTarget.parentElement?.querySelector("input")?.focus();
          }}
          style={{ ...iconBtn, width: 20, height: 20, marginRight: -4 }}
        >
          <CloseIcon />
        </button>
      )}
    </label>
  );
}

export function ListItem({
  icon,
  iconColor,
  title,
  sub,
  selected,
  trailing,
  onSelect,
  onOpen,
  onKeyDown,
  onMenu,
  buttonRef,
  badge,
}: {
  badge?: ReactNode;
  icon: ReactNode;
  iconColor?: string;
  title: ReactNode;
  sub?: ReactNode;
  selected: boolean;
  trailing?: ReactNode;
  onSelect(e: ReactMouseEvent<HTMLButtonElement>): void;
  onOpen?(): void;
  onKeyDown?(e: KeyboardEvent<HTMLButtonElement>): void;
  onMenu?(e: ReactMouseEvent<HTMLButtonElement>): void;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <li style={{ position: "relative", display: "flex", alignItems: "center" }}>
      <button
        ref={buttonRef}
        type="button"
        aria-current={selected}
        onClick={onSelect}
        onDoubleClick={onOpen}
        onContextMenu={onMenu}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onOpen) {
            e.preventDefault();
            onOpen();
            return;
          }
          onKeyDown?.(e);
        }}
        style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: 8, paddingRight: trailing ? 52 : 8, border: 0, borderRadius: 6, background: selected ? "var(--sel)" : "transparent", color: "var(--text)", textAlign: "left", cursor: "pointer", transition: "background 120ms" }}
      >
        <span aria-hidden="true" data-list-icon style={{ display: "flex", flex: "none", color: iconColor ?? "var(--text-2)" }}>{icon}</span>
        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <span style={{ ...oneLine, fontWeight: 500 }}>{title}</span>
          {sub !== undefined && <span style={{ ...oneLine, fontSize: 12, color: "var(--text-2)" }}>{sub}</span>}
        </span>
        {badge && <span style={{ display: "flex", flex: "none", marginLeft: "auto", paddingRight: 4 }}>{badge}</span>}
      </button>
      {trailing && <span style={{ position: "absolute", right: 8, display: "flex", alignItems: "center" }}>{trailing}</span>}
    </li>
  );
}

export function List({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul aria-label={label} style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 2 }}>
      {children}
    </ul>
  );
}

export type Fact = [string, ReactNode];

/** When the element unmounts, a frozen, inert copy fades out in its place, so closing is as smooth as opening. */
export function useExitFade(ref: { current: HTMLElement | null }) {
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentNode;
    if (!el || !parent) return;
    return () => {
      const ghost = el.cloneNode(true) as HTMLElement;
      if (getComputedStyle(el).position !== "fixed") {
        const r = el.getBoundingClientRect();
        Object.assign(ghost.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0", boxSizing: "border-box" });
      }
      queueMicrotask(() => {
        if (el.isConnected || !parent.isConnected) return;
        for (const n of [ghost, ...ghost.querySelectorAll("[id], [role], [aria-modal]")]) ["id", "role", "aria-modal"].forEach((a) => n.removeAttribute(a));
        ghost.setAttribute("aria-hidden", "true");
        ghost.inert = true;
        ghost.dataset.anim = "out";
        parent.appendChild(ghost);
        const done = () => ghost.remove();
        ghost.addEventListener("animationend", (e) => e.target === ghost && done());
        setTimeout(done, 500);
      });
    };
  }, [ref]);
}

/** Folds its content open and shut; it stays mounted until the shut animation ends. Opening on mount is not animated. */
export function Collapse({ open, id, children }: { open: boolean; id?: string; children: ReactNode }) {
  const [state, setState] = useState<{ shown: boolean; anim?: "reveal" | "conceal" }>({ shown: open });
  if (open && (!state.shown || state.anim === "conceal")) setState({ shown: true, anim: "reveal" });
  else if (!open && state.shown && state.anim !== "conceal") setState({ shown: true, anim: "conceal" });
  if (!state.shown) return null;
  return (
    <div id={id} data-anim={state.anim} onAnimationEnd={(e) => e.target === e.currentTarget && setState({ shown: state.anim !== "conceal" })}>
      <div>{children}</div>
    </div>
  );
}

export function Facts({ rows }: { rows: Fact[] }) {
  return (
    <dl data-rows style={{ ...group, margin: 0 }}>
      {rows.map(([label, value], i) => (
        <div key={i} style={infoRow}>
          <dt style={{ flex: "none" }}>{label}</dt>
          <dd title={typeof value === "string" ? value : undefined} style={{ ...oneLine, overflow: "clip", overflowClipMargin: 8, flex: 1, margin: 0, textAlign: "right", color: "var(--text-2)" }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Block({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <section style={{ ...group, display: "flex", flexDirection: "column", gap: 8, padding: "6px 14px 12px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 28 }}>
        <h3 style={{ flex: 1, margin: 0, fontSize: 13, fontWeight: 400 }}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function StatusDot({ status }: { status: Status }) {
  if (status === "idle") return null;
  return <span aria-hidden="true" data-anim={status === "warn" ? "pulse" : undefined} data-keep-motion={status === "warn" || undefined} style={{ display: "block", flex: "none", width: 8, height: 8, borderRadius: "50%", background: statusColor(status) }} />;
}


export function DetailHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
      <div style={{ flex: "1 1 240px", minWidth: 0 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600, lineHeight: "28px", overflowWrap: "anywhere" }}>{title}</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 12, height: 20, margin: "2px 0 0", color: "var(--text-2)" }}>{sub}</div>
      </div>
      {actions && <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "none" }}>{actions}</div>}
    </div>
  );
}

export function Actions({ left, style, children }: { left?: ReactNode; style?: CSSProperties; children: ReactNode }) {
  const buttons = Children.toArray(children);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: 8, ...style }}>
      {left && <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 8 }}>{left}</div>}
      {IS_MAC ? buttons : buttons.reverse()}
    </div>
  );
}

export function EditFooter({ left, status, children }: { left?: ReactNode; status?: ReactNode; children: ReactNode }) {
  return (
    <Actions style={{ paddingTop: 16, borderTop: "1px solid var(--line)" }} left={<>{left}<div style={{ flex: 1 }} />{status}</>}>
      {children}
    </Actions>
  );
}

export function EmptyState({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 24, textAlign: "center", color: "var(--text-2)" }}>
      {icon && <span aria-hidden="true" data-empty-icon style={{ display: "flex", color: "var(--text-2)" }}>{icon}</span>}
      {children}
    </div>
  );
}

export function arrowNav<T extends { id: string }>(items: T[], index: number, e: KeyboardEvent, select: (id: string) => void, focus: (id: string) => void) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const next = items[Math.min(items.length - 1, Math.max(0, index + (e.key === "ArrowDown" ? 1 : -1)))];
  if (!next) return;
  select(next.id);
  focus(next.id);
}
