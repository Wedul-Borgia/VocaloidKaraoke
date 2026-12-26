import * as Tooltip from "@radix-ui/react-tooltip";
import type { ReactElement } from "react";
export const TooltipProvider = Tooltip.Provider;
export function Hint({
  text,
  children,
}: {
  text: string;
  children: ReactElement;
}) {
  return (
    <Tooltip.Root disableHoverableContent>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={8}
          collisionPadding={8}
          className="uiHint tw:rounded-lg tw:bg-popover tw:px-3 tw:py-2 tw:text-sm tw:text-foreground"
        >
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
