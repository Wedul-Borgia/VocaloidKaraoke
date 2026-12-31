import { pack, unpack } from "./transfer";

self.onmessage = async ({data}) => {
  try {
    const result = data instanceof Blob ? await unpack(data) : await pack(data);
    self.postMessage({result});
  } catch (error) {
    const message = error instanceof Error && /^(所选内容|备份清单|此 ZIP)/.test(error.message)
      ? error.message : "无法处理备份。请检查格式、完整性与浏览器可用内存。";
    self.postMessage({message});
  }
};
