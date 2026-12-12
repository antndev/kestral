import { Children, isValidElement, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, ReactElement, ReactNode } from "react";
import { ChevronIcon } from "./icons";
import { Menu, type MenuEntry } from "./Menu";

type Opt = { value: string; label: string; disabled?: boolean };
type Row = Opt | { heading: string };

type OptionProps = { value?: string | number; disabled?: boolean; children?: ReactNode };

function text(node: ReactNode): string {
  return Children.toArray(node)
    .map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : isValidElement<{ children?: ReactNode }>(c) ? text(c.props.children) : ""))
    .join("");
}

function rows(children: ReactNode): Row[] {
  const out: Row[] = [];
  for (const c of Children.toArray(children)) {
    if (!isValidElement(c)) continue;
    const el = c as ReactElement<OptionProps & { label?: string }>;
    if (el.type === "optgroup") {
      out.push({ heading: el.props.label ?? "" });
      out.push(...rows(el.props.children));
    } else if (el.type === "option") {
      const label = text(el.props.children);
      out.push({ value: el.props.value === undefined ? label : String(el.props.value), label, disabled: el.props.disabled });
    }
  }
  return out;
}

type Props = {
  id?: string;
  value: string;
  onChange(e: { target: { value: string } }): void;
  disabled?: boolean;
  title?: string;
  style?: CSSProperties;
  quiet?: boolean;
  children: ReactNode;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "data-field"?: string;
};

/** Drop-in for a native select: same props and option children, but the list opens as the app's own menu. */
const quietStyle: CSSProperties = { height: 28, margin: "0 -8px 0 auto", padding: "0 8px", border: 0, borderRadius: 6, color: "var(--text-2)" };

export function Select({ id, value, onChange, disabled, title, style, quiet, children, ...aria }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const all = rows(children);
  const opts = all.filter((r): r is Opt => "value" in r);
  const current = opts.find((o) => o.value === value) ?? opts.find((o) => o.disabled && o.value === "");
  const pick = (v: string) => {
    if (v !== value) onChange({ target: { value: v } });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " " || (e.altKey && e.key === "ArrowDown")) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(true);
    }
  };

  const entries: MenuEntry[] = all.map((r) => ("heading" in r ? r : r.disabled && r.value === "" ? undefined : { label: r.label, disabled: r.disabled, checked: r.value === value, onSelect: () => pick(r.value) }));

  return (
    <>
      <button
        ref={ref}
        id={id}
        type="button"
        title={title}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={aria["aria-label"]}
        aria-invalid={aria["aria-invalid"]}
        aria-describedby={aria["aria-describedby"]}
        data-field={aria["data-field"]}
        data-select=""
        data-quiet={quiet ? "" : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
        style={{ ...(quiet ? quietStyle : style), display: "flex", alignItems: "center", gap: 6, minWidth: 0, textAlign: "left", cursor: disabled ? "default" : "pointer" }}
      >
        <span style={{ flex: quiet ? "0 1 auto" : 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: current && !current.disabled ? undefined : "var(--text-3)" }}>{current?.label ?? ""}</span>
        <span aria-hidden="true" style={{ display: "flex", flex: "none", color: "var(--text-2)" }}>
          <ChevronIcon size={14} />
        </span>
      </button>
      {open && ref.current && (
        <Menu anchor={{ el: ref.current }} label={aria["aria-label"] ?? title ?? "Choose"} align={quiet ? "end" : "start"} minWidth={Math.round(ref.current.getBoundingClientRect().width)} items={entries} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
