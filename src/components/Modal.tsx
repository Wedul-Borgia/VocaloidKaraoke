import { Button } from "@/components/ui/button";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";

export function Modal({
  title,
  icon: Icon,
  navigation,
  section,
  close,
  children,
  className = "",
  closeLabel = "关闭",
  dismissOutside = false,
  label,
}: {
  title: string;
  icon?: LucideIcon;
  navigation?: ReactNode;
  section?: number;
  close: () => void;
  children: ReactNode;
  className?: string;
  closeLabel?: string;
  dismissOutside?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const outside = useRef(false);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    if (window.matchMedia("(pointer:fine)").matches)
      dialog
        .querySelector<HTMLElement>(
          "form input:not([type=hidden],[type=file],[type=checkbox]):not([disabled]),form textarea",
        )
        ?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
  useLayoutEffect(() => {
    if (section !== undefined) ref.current?.scrollTo(0, 0);
  }, [section]);
  function onBackdrop(x: number, y: number) {
    const r = ref.current!.getBoundingClientRect();
    return x < r.left || x > r.right || y < r.top || y > r.bottom;
  }
  return (
    <dialog
      ref={ref}
      className={"appModal " + className}
      aria-labelledby={label ? undefined : id}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!e.currentTarget.querySelector('[role="alertdialog"]')) close();
      }}
      onPointerCancel={() => {
        outside.current = false;
      }}
      onPointerDown={(e) => {
        outside.current = dismissOutside && onBackdrop(e.clientX, e.clientY);
      }}
      onClick={(e) => {
        if (
          outside.current &&
          e.target === ref.current &&
          onBackdrop(e.clientX, e.clientY)
        )
          close();
        outside.current = false;
      }}
    >
      <div className="modalHeading">
        <div className="row">
          <h2 id={id}>
            {Icon && <Icon aria-hidden="true" />}
            {title}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label={closeLabel}
            title={closeLabel}
            onClick={close}
          >
            <X />
          </Button>
        </div>
        {navigation}
      </div>
      {children}
    </dialog>
  );
}
