import { useEffect, useRef, useState, type ReactNode } from "react";
import { dropdownStyles } from "./GraphPage.styles";

export interface FilterOption {
  value: string;
  label: string;
  icon: ReactNode;
  count: number;
}

// One filter menu of the pull requests header. Every filter uses it, so they
// all look and behave the same: the first row clears the filter, and each
// other row carries how many PRs picking it would leave.
export default function FilterDropdown({
  title,
  allLabel,
  allIcon,
  unit,
  options,
  selected,
  onChange,
  emptyText,
  single = false,
  isMobile,
}: {
  // Tooltip of the trigger: what the menu filters by.
  title: string;
  allLabel: string;
  allIcon: ReactNode;
  // Plural noun for the trigger when several values are picked.
  unit: string;
  options: FilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  emptyText?: string;
  // One value at a time; picking one closes the menu.
  single?: boolean;
  isMobile: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    // Capture phase: the graph canvas stops mousedown propagation, so a
    // bubbling listener never sees clicks on it.
    document.addEventListener("mousedown", handleClick, true);
    return () => document.removeEventListener("mousedown", handleClick, true);
  }, [open]);

  const pick = (value: string) => {
    if (single) {
      onChange([value]);
      setOpen(false);
    } else {
      onChange(
        selected.includes(value)
          ? selected.filter((v) => v !== value)
          : [...selected, value],
      );
    }
  };

  const sole =
    selected.length === 1 ? options.find((o) => o.value === selected[0]) : undefined;
  const triggerText =
    selected.length === 0
      ? allLabel
      : selected.length === 1
        ? (sole?.label ?? selected[0])
        : `${selected.length} ${unit}`;

  return (
    <div
      ref={ref}
      style={{ ...dropdownStyles.wrapper, ...(isMobile ? dropdownStyles.wrapperMobile : {}) }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <button
        type="button"
        style={{ ...dropdownStyles.trigger, ...(isMobile ? dropdownStyles.triggerMobile : {}) }}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={selected.length > 0 ? `${title}: ${selected.map((v) => options.find((o) => o.value === v)?.label ?? v).join(", ")}` : title}
      >
        <span style={dropdownStyles.triggerLabel}>
          {sole?.icon ?? allIcon}
          <span style={dropdownStyles.itemName}>{triggerText}</span>
        </span>
        <svg width="10" height="10" viewBox="0 0 10 10" style={{ marginLeft: 2, flexShrink: 0 }} aria-hidden>
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
      </button>
      {open && (
        <div style={{ ...dropdownStyles.menu, ...(isMobile ? dropdownStyles.menuMobile : {}) }}>
          <Row
            icon={allIcon}
            label={allLabel}
            checked={selected.length === 0}
            onClick={() => {
              onChange([]);
              if (single) setOpen(false);
            }}
          />
          <div style={dropdownStyles.list}>
            {options.length === 0 && emptyText && (
              <div style={dropdownStyles.empty}>{emptyText}</div>
            )}
            {options.map((o) => (
              <Row
                key={o.value}
                icon={o.icon}
                label={o.label}
                count={o.count}
                checked={selected.includes(o.value)}
                onClick={() => pick(o.value)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Row({
  icon,
  label,
  count,
  checked,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  count?: number;
  checked: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="contributor-dropdown-item"
      style={dropdownStyles.item}
      onClick={onClick}
      aria-pressed={checked}
      title={count === undefined ? undefined : `${label}: ${count} PR${count === 1 ? "" : "s"}`}
    >
      <span style={dropdownStyles.itemIcon}>{icon}</span>
      <span style={dropdownStyles.itemName}>{label}</span>
      <span style={dropdownStyles.count}>{count}</span>
      {/* The tick keeps its place when it is hidden, so picking a row moves nothing. */}
      <svg
        width="12"
        height="12"
        viewBox="0 0 16 16"
        fill="var(--color-link)"
        style={{ flexShrink: 0, visibility: checked ? "visible" : "hidden" }}
        aria-hidden
      >
        <path d="M13.78 4.22a.75.75 0 010 1.06l-7.25 7.25a.75.75 0 01-1.06 0L2.22 9.28a.75.75 0 011.06-1.06L6 10.94l6.72-6.72a.75.75 0 011.06 0z" />
      </svg>
    </button>
  );
}

export function OctIcon({ path }: { path: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" style={{ flexShrink: 0 }} aria-hidden>
      <path d={path} />
    </svg>
  );
}

export function ColorDot({ color }: { color: string }) {
  return <span style={{ ...dropdownStyles.dot, background: color }} />;
}

export function Avatar({ src }: { src: string }) {
  return <img src={src} alt="" style={dropdownStyles.avatar} />;
}
