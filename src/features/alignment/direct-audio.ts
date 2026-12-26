export async function readBiliAudio(
  frame: HTMLIFrameElement | null,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const target = frame?.contentWindow;
  if (!target) throw Error("请先加载 B 站视频。");
  const { port1, port2 } = new MessageChannel();
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const cancel = () => {
      port1.postMessage("cancel");
      finish();
      reject(Error("已取消或读取超时。"));
    };
    const timer = setTimeout(cancel, 32000);
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      port1.close();
    }
    signal.addEventListener("abort", cancel, { once: true });
    port1.onmessage = ({ data }) => {
      finish();
      if (
        data?.bytes instanceof ArrayBuffer &&
        data.bytes.byteLength <= 32 * 1024 * 1024
      )
        resolve(data.bytes);
      else reject(Error(data?.error || "未取得完整音轨。"));
    };
    target.postMessage(
      { channel: "uta-read-audio" },
      "https://player.bilibili.com",
      [port2],
    );
  });
  return bytes;
}

export async function decodeTrack(
  bytes: ArrayBuffer,
  duration: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const ctx = new OfflineAudioContext(1, 1, 12000);
  const decoded = await ctx.decodeAudioData(bytes).catch(() => {
    throw Error("浏览器无法解码这条音轨。");
  });
  signal.throwIfAborted();
  if (!duration || Math.abs(decoded.duration * 1000 - duration) > 1000)
    throw Error("音轨时长与当前视频不符，请使用标签页采集。");
  return decoded;
}
