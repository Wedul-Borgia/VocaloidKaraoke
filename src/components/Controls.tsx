import { useSelectionTrack, moveSelection } from "./selection";
import { useRef, type ReactNode } from "react";
import { Search, X, type LucideIcon } from "lucide-react";

export function SearchField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (text: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  function clear() {
    onChange("");
    input.current?.focus();
  }
  return (
    <div className="searchField">
      <Search aria-hidden="true" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            clear();
          }
        }}
      />
      {value && (
        <button
          type="button"
          className="clearSearch"
          aria-label="清空关键词"
          onClick={clear}
        >
          <X />
        </button>
      )}
    </div>
  );
}

export function SegmentedControl({
  label,
  options,
  index,
  onSelect,
  className = "",
}: {
  label: string;
  options: readonly string[];
  index: number;
  onSelect: (index: number) => void;
  className?: string;
}) {
  const track = useSelectionTrack<HTMLDivElement>(index);
  return (
    <div
      ref={track}
      onKeyDown={moveSelection}
      role="group"
      aria-label={label}
      className={"studyTabs segmented " + className}
    >
      {options.map((title, i) => (
        <button
          type="button"
          key={title}
          className={i === index ? "active" : ""}
          aria-pressed={i === index}
          onClick={() => onSelect(i)}
        >
          {title}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty emptyState">
      <Icon aria-hidden="true" />
      <strong>{title}</strong>
      <small>{children}</small>
      {action}
    </div>
  );
}
