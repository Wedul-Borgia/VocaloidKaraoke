(() => {
  if (parent === window) return;
  const allowed = new Set(["http://127.0.0.1:5173", "http://localhost:5173"]);
  let target = "",
    pending = null,
    blocked = false,
    last = "",
    timer;
  function report() {
    const v = document.querySelector("video");
    if (!v || !target || v.readyState < 1) return;
    if (pending) {
      const { action, ms } = pending;
      pending = null;
      blocked = false;
      if (action === "pause" || action === "cue") v.pause();
      if (action !== "pause" && (action !== "init" || ms > 0))
        v.currentTime = ms / 1000;
      if (action === "playAt" || action === "init")
        v.play().catch((err) => {
          blocked = err.name === "NotAllowedError";
        });
    }
    if (!v.paused) blocked = false;
    const data = {
      channel: "uta-progress",
      ms: Math.round(v.currentTime * 1000),
      duration: Math.round(v.duration * 1000),
      paused: v.paused,
      blocked,
    };
    const key = JSON.stringify(data);
    if (key !== last) {
      parent.postMessage(data, target);
      last = key;
    }
  }
  window.addEventListener("message", (e) => {
    if (
      e.source !== parent ||
      !allowed.has(e.origin) ||
      e.data?.channel !== "uta-control"
    )
      return;
    const { action, ms } = e.data;
    if (!["init", "playAt", "cue", "pause"].includes(action)) return;
    if (action !== "pause" && (!Number.isFinite(ms) || ms < 0)) return;
    target = e.origin;
    pending = { action, ms };
    if (!timer) timer = setInterval(report, 80);
    report();
  });
})();
