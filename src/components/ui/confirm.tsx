import * as Alert from "@radix-ui/react-alert-dialog";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "./button";

type Ask = (
  title: string,
  action: string,
  description: string,
) => Promise<boolean>;
const Context = createContext<Ask | null>(null);
export function useConfirm() {
  const ask = useContext(Context);
  if (!ask) throw Error("ConfirmationProvider missing");
  return ask;
}

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [question, set] = useState<{
    title: string;
    action: string;
    description: string;
    container: HTMLElement;
    trigger: HTMLElement | null;
  }>();
  const pending = useRef<((result: boolean) => void) | null>(null);
  const ask = useCallback<Ask>((title, action, description) => {
    if (pending.current) return Promise.resolve(false);
    const trigger =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    // Native dialogs live above body portals. Keep the prompt in the active top layer.
    trigger?.closest<HTMLElement>("[popover]:popover-open")?.hidePopover();
    const container =
      trigger?.closest<HTMLElement>("dialog:modal") ??
      Array.from(document.querySelectorAll<HTMLElement>("dialog:modal")).at(
        -1,
      ) ??
      (document.fullscreenElement instanceof HTMLElement
        ? document.fullscreenElement
        : document.body);
    return new Promise((resolve) => {
      pending.current = resolve;
      set({ title, action, description, container, trigger });
    });
  }, []);
  function finish(result: boolean) {
    const resolve = pending.current;
    pending.current = null;
    set(undefined);
    resolve?.(result);
  }
  return (
    <Context.Provider value={ask}>
      {children}
      {question && (
        <Alert.Root
          open
          onOpenChange={(open) => {
            if (!open) finish(false);
          }}
        >
          <Alert.Portal container={question.container}>
            <Alert.Overlay className="confirmShade" />
            <Alert.Content
              className="confirmBox"
              onEscapeKeyDown={(event) => {
                event.preventDefault();
                if (!event.isComposing) finish(false);
              }}
              onCloseAutoFocus={(e) => {
                e.preventDefault();
                question.trigger?.focus({ preventScroll: true });
              }}
            >
              <Alert.Title>
                <TriangleAlert />
                {question.title}
              </Alert.Title>
              <Alert.Description>{question.description}</Alert.Description>
              <div className="confirmActions">
                <Alert.Cancel asChild>
                  <Button>取消</Button>
                </Alert.Cancel>
                <Alert.Action asChild>
                  <Button
                    variant="destructive"
                    onClick={(e) => {
                      e.preventDefault();
                      finish(true);
                    }}
                  >
                    {question.action}
                  </Button>
                </Alert.Action>
              </div>
            </Alert.Content>
          </Alert.Portal>
        </Alert.Root>
      )}
    </Context.Provider>
  );
}
