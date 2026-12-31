import { createExtractorFromData } from "node-unrar-js/esm/index.esm";

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const response = await fetch("/unrar.wasm");
    if (!response.ok) throw new Error();
    const extractor = await createExtractorFromData({
      wasmBinary: await response.arrayBuffer(),
      data: await data.arrayBuffer(),
    });
    const names: string[] = [];
    let size = 0;
    let count = 0;
    for (const entry of extractor.getFileList().fileHeaders) {
      size += entry.unpSize;
      const path = entry.name.replaceAll("\\", "/");
      if (++count > 1500 || size > 384 * 1024 ** 2 || /(^|\/)\.\.(\/|$)|:|^\//.test(path)) {
        self.postMessage({ error: "RAR 路径异常或内容过大，请解压后选择文件夹。" });
        return;
      }
      if (!entry.flags.directory && /\.(json|png|moc3|txt)$/i.test(path))
        names.push(entry.name);
    }
    const entries: [string, Uint8Array][] = [];
    if (names.length) {
      for (const { fileHeader, extraction } of extractor.extract({ files: names }).files) {
        if (extraction) entries.push([fileHeader.name.replaceAll("\\", "/"), extraction]);
      }
    }
    self.postMessage({ entries });
  } catch {
    self.postMessage({ error: "RAR 解压失败。加密包或分卷包请先自行解压，再选择模型文件夹。" });
  }
};
