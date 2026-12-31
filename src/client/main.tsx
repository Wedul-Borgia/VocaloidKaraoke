import { useEffect, useRef, useState } from "react";
import type { Snapshot } from "../domain/repository";
import { ConfirmationProvider } from "@/components/ui/confirm";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { App } from "./App";
import { trackKeyboard } from "../browser/keyboard";
import { browserLibrary } from "../browser/store";
import { LoadingSkeleton } from "@/components/ui/skeleton";
export default function ClientApp() {
  const [initial, setInitial] = useState<Snapshot>();
  const [status, setStatus] = useState<"loading" | "blocked" | "failed">(
    "loading",
  );
  const started = useRef(false);
  useEffect(trackKeyboard, []);
  useEffect(() => {
    // Strict Mode replays effects. Keep a single load and its upgrade callback.
    if (started.current) return;
    started.current = true;
    browserLibrary
      .load(() => setStatus("blocked"))
      .then(setInitial)
      .catch(() => setStatus("failed"));
  }, []);

  useEffect(() => {
    const keyboard = () => {
      const { dataset } = document.documentElement;
      if (!dataset.keyboard) dataset.keyboard = "true";
    };
    const pointer = () => {
      delete document.documentElement.dataset.keyboard;
    };
    document.addEventListener("keydown", keyboard, true);
    document.addEventListener("pointerdown", pointer, true);
    return () => {
      document.removeEventListener("keydown", keyboard, true);
      document.removeEventListener("pointerdown", pointer, true);
    };
  }, []);

  if (initial)
    return (
      <TooltipProvider delayDuration={450}>
        <ConfirmationProvider>
          <App repository={browserLibrary} initial={initial} />
          <Toaster
            theme="dark"
            position="bottom-right"
            duration={2700}
            visibleToasts={2}
            toastOptions={{ className: "utaToast" }}
          />
        </ConfirmationProvider>
      </TooltipProvider>
    );
  return (
    <main className="libraryStartup">
      {status === "loading" ? (
        <LoadingSkeleton label="正在打开曲库…" />
      ) : status === "blocked" ? (
        <p role="status">
          正在升级本地曲库。请先关闭其他旧版练歌页面，关闭后会自动继续。
        </p>
      ) : (
        <>
          <h2>无法打开曲库</h2>
          <p role="alert">
            请检查本机服务、Node.js
            24、数据目录和浏览器存储权限，保留原数据后重试。
          </p>
          <button className="primary" onClick={() => location.reload()}>
            重新加载曲库
          </button>
        </>
      )}
    </main>
  );
}
