import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { CheckIcon, DotsIcon } from "./icons";
import { useExitFade } from "./kit";

type MenuItem = {
  label: string;
  hint?: string;
  disabled?: boolean;
  /** Tooltip, e.g. why the entry is disabled. */
  title?: string;
  danger?: boolean;
  /** Set on every item of a pick-one list; the chosen one gets a check mark. */
  checked?: boolean;
  onSelect(): void | Promise<void>;
};

type Heading = { heading: string };

/** `null` renders a separator; leading, trailing and doubled separators are dropped. */
export type MenuEntry = MenuItem | Heading | null | false | undefined;

export type MenuAnchor = { x: number; y: number } | { el: HTMLElement };

type Open<K> = { anchor: MenuAnchor; key: K; fromButton: boolean };

const isItem = (e: MenuItem | Heading | null): e is MenuItem => !!e && !("heading" in e);

function tidy(entries: MenuEntry[]): (MenuItem | Heading | null)[] {
  const out: (MenuItem | Heading | null)[] = [];
  for (const e of entries) {
    if (e === false || e === undefined) continue;
    if (e === null && (out.length === 0 || out[out.length - 1] === null)) continue;
    out.push(e);
  }
  while (out.length && out[out.length - 1] === null) out.pop();
  return out;
}

/**
 * One menu state per screen. Rows call `openAt` from onContextMenu, the "…" button
 * calls `toggle`; both open the same menu for the same item, so actions never differ
 * between right click and the button.
 */
export function useMenu<K = string>() {
  const [open, setOpen] = useState<Open<K> | null>(null);
  const buttons = useRef(new Map<string, HTMLElement>());
  const openAt = useCallback((e: ReactMouseEvent, key: K, fallback?: HTMLElement | null) => {
    e.preventDefault();
    e.stopPropagation();
    const el = fallback ?? buttons.current.get(String(key)) ?? (e.currentTarget as HTMLElement);
    setOpen({ anchor: e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { el }, key, fromButton: false });
  }, []);
  const toggle = useCallback((el: HTMLElement, key: K) => {
    setOpen((o) => (o && o.fromButton && o.key === key ? null : { anchor: { el }, key, fromButton: true }));
  }, []);
  const close = useCallback(() => setOpen(null), []);
  const registerButton = useCallback((key: K, el: HTMLElement | null) => {
    if (el) buttons.current.set(String(key), el);
    else buttons.current.delete(String(key));
  }, []);
  return { open, openAt, toggle, close, registerButton };
}

export type MenuState<K = string> = ReturnType<typeof useMenu<K>>;

const moreBtn: CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none", width: 32, height: 32, padding: 0, border: "1px solid var(--btn-line)", borderRadius: 6, background: "var(--btn)", color: "var(--text-2)", cursor: "pointer", boxSizing: "border-box" };
const moreBtnSmall: CSSProperties = { ...moreBtn, width: 28, height: 28, border: 0, background: "transparent" };

/** The "…" trigger. `small` is the borderless variant for table rows and list headers. */
export function MoreButton<K>({ menu, itemKey, label, small, hidden, icon, color, title }: { menu: MenuState<K>; itemKey: K; label: string; small?: boolean; hidden?: boolean; icon?: ReactNode; color?: string; title?: string }) {
  const expanded = !!menu.open && menu.open.fromButton && menu.open.key === itemKey;
  return (
    <button
      ref={(el) => menu.registerButton(itemKey, el)}
      type="button"
      data-icon-btn={small ? "" : undefined}
      data-hover-only={hidden ? "" : undefined}
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={expanded}
      title={title}
      onClick={(e) => menu.toggle(e.currentTarget, itemKey)}
      style={{ ...(small ? moreBtnSmall : moreBtn), ...(expanded ? { background: "var(--btn-hover)" } : null), color: color ?? "var(--text-2)" }}
    >
      {icon ?? <DotsIcon />}
    </button>
  );
}

/** Renders the open menu of a `useMenu` state. `items` gets the item key and how it was opened. */
export function ItemMenu<K>({ menu, label, items }: { menu: MenuState<K>; label: string; items(key: K, fromButton: boolean): MenuEntry[] }) {
  if (!menu.open) return null;
  const { anchor, key, fromButton } = menu.open;
  return <Menu key={`${String(key)}-${fromButton}`} anchor={anchor} label={label} items={items(key, fromButton)} onClose={menu.close} />;
}

/** The one popup menu of the app: measured before it shows, flips to stay on screen, full keyboard support. */
export function Menu({ anchor, label, items, onClose, align = "end", minWidth = 180 }: { anchor: MenuAnchor; label: string; items: MenuEntry[]; onClose(): void; align?: "start" | "end"; minWidth?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitFade(ref);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const [active, setActive] = useState(-1);
  const prevFocus = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const typed = useRef({ text: "", at: 0 });
  const list = tidy(items);
  const enabled = list.flatMap((it, i) => (isItem(it) && !it.disabled ? [i] : []));
  const picking = list.some((it) => isItem(it) && it.checked !== undefined);

  useLayoutEffect(() => {
    const m = ref.current?.getBoundingClientRect();
    if (!m) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left: number;
    let below: number;
    let above: number;
    if ("el" in anchor) {
      const b = anchor.el.getBoundingClientRect();
      left = align === "start" ? b.left : b.right - m.width;
      below = b.bottom + 4;
      above = b.top - 4;
    } else {
      left = anchor.x;
      below = anchor.y;
      above = anchor.y;
    }
    const room = vh - 8 - below;
    const fitsBelow = m.height <= room || room >= above - 8;
    const maxHeight = Math.min(m.height, fitsBelow ? room : above - 8);
    setPos({ left: Math.max(8, Math.min(left, vw - m.width - 8)), top: fitsBelow ? below : above - maxHeight, maxHeight });
  }, [anchor, align]);

  useEffect(() => {
    if (!pos) return;
    const chosen = list.findIndex((it) => isItem(it) && it.checked && !it.disabled);
    const first = chosen >= 0 ? chosen : enabled[0];
    if (first !== undefined) {
      setActive(first);
      const el = ref.current?.querySelector<HTMLButtonElement>(`[data-idx="${first}"]`);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "nearest" });
    } else ref.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos !== null]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t)) return;
      if ("el" in anchor && anchor.el.contains(t)) return;
      onCloseRef.current();
    };
    const close = () => onCloseRef.current();
    const onScroll = (e: Event) => {
      const t = e.target as Node;
      if (ref.current?.contains(t)) return;
      if (t instanceof Element && t.closest(".xterm")) return;
      if ("el" in anchor && !t.contains(anchor.el)) return;
      close();
    };
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [anchor]);

  const restore = () => {
    const back = "el" in anchor ? anchor.el : prevFocus.current;
    if (back?.isConnected) back.focus({ preventScroll: true });
  };

  const focusItem = (i: number, scroll = false) => {
    setActive(i);
    const el = ref.current?.querySelector<HTMLButtonElement>(`[data-idx="${i}"]`);
    el?.focus({ preventScroll: true });
    if (scroll) el?.scrollIntoView({ block: "nearest" });
  };

  const typeAhead = (key: string) => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > 600 ? key : t.text + key;
    t.at = now;
    const q = t.text.toLowerCase();
    const from = Math.max(0, enabled.indexOf(active));
    const order = [...enabled.slice(t.text.length > 1 ? from : from + 1), ...enabled.slice(0, from + 1)];
    const hit = order.find((i) => {
      const it = list[i];
      return isItem(it) && it.label.toLowerCase().startsWith(q);
    });
    if (hit !== undefined) focusItem(hit, true);
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      restore();
      return;
    }
    if (enabled.length === 0) return;
    if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      typeAhead(e.key);
      return;
    }
    const pos = enabled.indexOf(active);
    let next: number | undefined;
    if (e.key === "ArrowDown") next = enabled[(pos + 1) % enabled.length];
    else if (e.key === "ArrowUp") next = enabled[(pos <= 0 ? enabled.length : pos) - 1];
    else if (e.key === "Home") next = enabled[0];
    else if (e.key === "End") next = enabled[enabled.length - 1];
    if (next === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    focusItem(next, true);
  };

  const host = document.querySelector(".t-dark, .t-light") ?? document.body;
  const stop = (e: { stopPropagation(): void }) => e.stopPropagation();

  return createPortal(
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseDown={stop}
      onPointerDown={stop}
      onClick={stop}
      onDoubleClick={stop}
      style={{ position: "fixed", left: pos?.left ?? 0, top: pos?.top ?? 0, maxHeight: pos?.maxHeight, overflowY: "auto", visibility: pos ? "visible" : "hidden", zIndex: 120, minWidth, maxWidth: Math.max(360, minWidth), display: "flex", flexDirection: "column", padding: 4, borderRadius: 8, background: "var(--bg)", boxShadow: "var(--shadow)", color: "var(--text)", fontSize: 13, boxSizing: "border-box", outline: "none" }}
    >
      {list.map((it, i) =>
        isItem(it) ? (
          <button
            key={`${it.label}-${i}`}
            type="button"
            role={picking ? "menuitemradio" : "menuitem"}
            aria-checked={picking ? !!it.checked : undefined}
            data-idx={i}
            aria-disabled={it.disabled || undefined}
            title={it.title}
            onMouseEnter={() => !it.disabled && focusItem(i)}
            onMouseLeave={() => setActive(-1)}
            onFocus={() => setActive(i)}
            onClick={() => {
              if (it.disabled) return;
              onClose();
              restore();
              void it.onSelect();
            }}
            style={{ display: "flex", flex: "none", alignItems: "center", gap: 8, height: 28, padding: picking ? "0 10px 0 8px" : "0 10px", border: 0, borderRadius: 4, outline: "none", background: active === i && !it.disabled ? "var(--sel)" : "transparent", color: it.disabled ? "var(--text-3)" : it.danger ? "var(--err)" : "var(--text)", fontSize: 13, textAlign: "left", whiteSpace: "nowrap", cursor: it.disabled ? "default" : "pointer" }}
          >
            {picking && <span style={{ display: "flex", flex: "none", width: 12, color: "var(--text-2)" }}>{it.checked && <CheckIcon />}</span>}
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{it.label}</span>
            {it.hint && <span style={{ flex: "none", marginLeft: 16, fontSize: 12, color: active === i ? "var(--text-2)" : "var(--text-3)" }}>{it.hint}</span>}
          </button>
        ) : it ? (
          <div key={`head-${i}`} role="presentation" style={{ flex: "none", padding: "8px 10px 4px", fontSize: 11, fontWeight: 500, color: "var(--text-3)" }}>
            {it.heading}
          </div>
        ) : (
          <div key={`sep-${i}`} role="separator" style={{ flex: "none", height: 1, margin: "4px 6px", background: "var(--line-soft)" }} />
        ),
      )}
    </div>,
    host,
  );
}
