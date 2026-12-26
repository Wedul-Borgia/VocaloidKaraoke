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
      if (action === "rate") v.playbackRate = ms;
      if (action === "mute") v.muted = !v.muted;
      if (
        action === "playAt" ||
        action === "cue" ||
        (action === "init" && ms > 0)
      )
        v.currentTime = ms / 1000;
      if (action === "playAt" || action === "init" || action === "play")
        v.play().catch((err) => {
          blocked = err.name === "NotAllowedError";
        });
    }
    if (!v.paused) blocked = false;
    // The embedded clock can retain its previous label on a paused seek to 0.
    // Only correct the label after the media element confirms the seek.
    if (v.paused && !v.seeking && v.currentTime === 0) {
      const clock = document.querySelector(".bpx-player-ctrl-time-current");
      if (
        clock &&
        !clock.childElementCount &&
        /^\d+:\d{2}(?::\d{2})?$/.test(clock.textContent.trim())
      ) {
        const zero = clock.textContent.trim().replace(/\d/g, "0");
        if (clock.textContent.trim() !== zero) clock.textContent = zero;
      }
    }
    const data = {
      channel: "uta-progress",
      ms: Math.round(v.currentTime * 1000),
      duration: Math.round(v.duration * 1000),
      paused: v.paused,
      ended: v.ended,
      controls: 2,
      directAudio: true,
      rate: v.playbackRate,
      muted: v.muted,
      blocked,
    };
    const key = JSON.stringify(data);
    if (key !== last) {
      parent.postMessage(data, target);
      last = key;
    }
  }
  // Capture media events even when the embed replaces its video element.
  for (const event of [
    "pause",
    "playing",
    "seeked",
    "waiting",
    "ended",
    "ratechange",
  ]) {
    document.addEventListener(
      event,
      (e) => {
        if (target && e.target instanceof HTMLVideoElement) report();
      },
      true,
    );
  }
  window.addEventListener("message", (e) => {
    if (
      e.source !== parent ||
      !allowed.has(e.origin) ||
      e.data?.channel !== "uta-control"
    )
      return;
    const { action, ms } = e.data;
    if (
      !["init", "playAt", "cue", "pause", "play", "rate", "mute"].includes(
        action,
      )
    )
      return;
    if (
      ["init", "playAt", "cue", "rate"].includes(action) &&
      (!Number.isFinite(ms) || ms < 0)
    )
      return;
    if (action === "rate" && (ms < 0.5 || ms > 2)) return;
    target = e.origin;
    pending = { action, ms };
    if (!timer) timer = setInterval(report, 32);
    report();
  });
})();
