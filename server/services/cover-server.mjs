export async function videoCover(key, signal, send = fetch) {
  const options = {
    signal,
    redirect: "error",
    headers: { "User-Agent": "Mozilla/5.0" },
  };
  let url;
  if (/^yt:[\w-]{11}$/.test(key)) {
    url = new URL("https://i.ytimg.com/vi/" + key.slice(3) + "/hqdefault.jpg");
  } else {
    const id = /^(BV\w{10}|av\d+):[1-9]\d{0,4}$/.exec(key)?.[1];
    if (!id) throw Error("key");
    const api = new URL("https://api.bilibili.com/x/web-interface/view");
    api.searchParams.set(
      id.startsWith("av") ? "aid" : "bvid",
      id.startsWith("av") ? id.slice(2) : id,
    );
    options.headers.Referer = "https://www.bilibili.com/";
    const meta = await send(api, options);
    if (!meta.ok) throw Error("metadata");
    const json = await meta.json();
    const pic = json.data?.pic;
    if (json.code !== 0 || typeof pic !== "string") throw Error("missing");
    url = new URL(pic);
    if (
      !/^i\d+\.hdslb\.com$/.test(url.hostname) ||
      url.port ||
      url.username ||
      url.password ||
      !/^https?:$/.test(url.protocol) ||
      !url.pathname.startsWith("/bfs/") ||
      url.pathname.endsWith("/transparent.png")
    )
      throw Error("image");
    url.protocol = "https:";
    url.pathname += "@320w_320h_1c.webp";
  }
  const image = await send(url, options);
  const type = image.headers.get("content-type")?.split(";")[0];
  if (!image.ok || !["image/jpeg", "image/png", "image/webp"].includes(type))
    throw Error("format");
  const chunks = [];
  let size = 0;
  for await (const bytes of image.body) {
    size += bytes.length;
    if (size > 2 * 1024 * 1024) throw Error("size");
    chunks.push(bytes);
  }
  return { type, buffer: Buffer.concat(chunks) };
}
