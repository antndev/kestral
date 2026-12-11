import { CSSProperties, KeyboardEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

export const segItem = (on: boolean, extra?: CSSProperties): CSSProperties => ({
  position: "relative",
  height: 28,
  padding: "0 10px",
  border: 0,
  borderRadius: 4,
  background: "transparent",
  color: on ? "var(--text)" : "var(--text-2)",
  cursor: "pointer",
  whiteSpace: "nowrap",
  transition: "color 160ms",
  ...extra,
});

export function SegGroup({ label, labelledBy, value, style, role = "group", title, children }: { label?: string; labelledBy?: string; value: unknown; style?: CSSProperties; role?: string; title?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const g = ref.current;
    if (!g) return;
    const measure = () => {
      const b = g.querySelector<HTMLElement>(':scope > [aria-pressed="true"], :scope > [aria-checked="true"]');
      setBox(b ? { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(g);
    return () => ro.disconnect();
  }, [value]);

  useEffect(() => {
    if (!box || ready) return;
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, [box, ready]);

  return (
    <div ref={ref} role={role} aria-label={label} aria-labelledby={labelledBy} title={title} style={{ position: "relative", display: "flex", padding: 2, border: "1px solid var(--line)", borderRadius: 6, background: "var(--bg-sunken)", ...style }}>
      {box && (
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: box.w,
            height: box.h,
            transform: `translate(${box.x}px, ${box.y}px)`,
            borderRadius: 4,
            background: "var(--bg)",
            boxShadow: "0 0 0 1px var(--line)",
            transition: ready ? "transform 240ms var(--ease-out), width 240ms var(--ease-out)" : "none",
            pointerEvents: "none",
          }}
        />
      )}
      {children}
    </div>
  );
}

/** Radio group with roving tabindex: one tab stop, arrow keys move and select. `reselect` lets a click on the selected option fire onChange again. */
export function Segmented<T extends string | number>({
  label,
  labelledBy,
  value,
  options,
  onChange,
  disabled,
  title,
  small,
  reselect,
}: {
  label?: string;
  labelledBy?: string;
  value: T | null;
  options: { value: T; label: string; disabled?: boolean; title?: string }[];
  onChange(v: T): void;
  disabled?: boolean;
  title?: string;
  small?: boolean;
  reselect?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const sel = options.findIndex((o) => o.value === value);
  const onKey = (e: KeyboardEvent, i: number) => {
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 1, End: -1 } as Record<string, number>)[e.key];
    if (!step) return;
    e.preventDefault();
    const n = options.length;
    for (let k = 0, j = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : i + step; k < n; k++, j += step) {
      const at = ((j % n) + n) % n;
      if (options[at].disabled) continue;
      refs.current[at]?.focus();
      if (options[at].value !== value) onChange(options[at].value);
      return;
    }
  };
  return (
    <SegGroup role="radiogroup" label={label} labelledBy={labelledBy} title={title} value={value} style={{ display: "inline-flex", flex: "none" }}>
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === sel}
          tabIndex={i === Math.max(sel, 0) ? 0 : -1}
          disabled={disabled || o.disabled}
          title={o.title}
          onClick={() => (i !== sel || reselect) && onChange(o.value)}
          onKeyDown={(e) => onKey(e, i)}
          style={segItem(i === sel, small ? { height: 24, padding: "0 8px", fontSize: 12 } : { padding: "0 12px" })}
        >
          {o.label}
        </button>
      ))}
    </SegGroup>
  );
}
