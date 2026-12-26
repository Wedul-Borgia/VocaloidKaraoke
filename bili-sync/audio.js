// Request only the audio representation already selected by this embed.
// No host permissions, arbitrary input URLs, video requests or persistent cache.
(() => {
  if (parent === window) return;
  const allowed = new Set(["http://localhost:5173", "http://127.0.0.1:5173"]);
  const max = 32 * 1024 * 1024;
  let active;
  function track() {
    for (const entry of performance.getEntriesByType("resource").reverse()) {
      const url = new URL(entry.name);
      if (
        url.protocol === "https:" &&
        (/\.bilivideo\.(com|cn)$/.test(url.hostname) ||
          /^upos-[a-z0-9-]+\.akamaized\.net$/.test(url.hostname)) &&
        /[-.]302\d\d\.m4s$/i.test(url.pathname)
      )
        return url;
    }
  }
  async function read(signal) {
    const v = document.querySelector("video");
    const url = track();
    if (!url || !v || v.mediaKeys || !v.duration || v.duration > 1200)
      throw Error(
        "没有找到可读取的当前音轨，请确认视频已加载且不超过 20 分钟。",
      );
    const src = v.currentSrc;
    const res = await fetch(url, {
      signal,
      headers: { Range: "bytes=0-" },
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
    });
    if (!res.ok || !res.body)
      throw Error("当前音轨请求失败（" + res.status + "），请改用标签页采集。");
    if (Number(res.headers.get("content-length")) > max)
      throw Error("音轨不可用或超过 32 MB。");
    const reader = res.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        throw Error("音轨超过 32 MB。");
      }
      chunks.push(value);
    }
    if (
      src !== v.currentSrc ||
      v.mediaKeys ||
      v !== document.querySelector("video") ||
      track()?.pathname !== url.pathname
    )
      throw Error("播放器音轨已变化，请重试。");
    return new Blob(chunks).arrayBuffer();
  }
  addEventListener("message", async (e) => {
    if (
      e.source !== parent ||
      !allowed.has(e.origin) ||
      e.data?.channel !== "uta-read-audio" ||
      !e.ports[0]
    )
      return;
    const port = e.ports[0];
    const ctrl = new AbortController();
    active?.abort();
    active = ctrl;
    port.onmessage = () => ctrl.abort();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const bytes = await read(ctrl.signal);
      ctrl.signal.throwIfAborted();
      port.postMessage({ bytes }, [bytes]);
    } catch (err) {
      port.postMessage({
        error:
          err.name === "Error"
            ? err.message
            : "音轨读取失败或超时，可改用标签页采集。",
      });
    } finally {
      clearTimeout(timer);
      port.close();
      if (active === ctrl) active = null;
    }
  });
})();
