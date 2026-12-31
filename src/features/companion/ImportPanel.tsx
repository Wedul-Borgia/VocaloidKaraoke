import { useEffect, useRef, useState } from "react";
import { installCore } from "./core";
import { loadCore } from "./render";
import { ModelError } from "./local";

const coreName = "live2dcubismcore.min.js";
const coreUrl = "https://cubism.live2d.com/sdk-web/core/05/live2dcubismcore.min.js";
async function unpack(file: File) {
  if (file.size > 256 * 1024 ** 2) throw new ModelError("文件过大，请解压后选择文件夹。");
  if (file.name === coreName) return [file];
  if (/\.rar$/i.test(file.name)) {
    const worker = new Worker(new URL("./rar.worker.ts", import.meta.url));
    try {
      const entries = await new Promise<[string, Uint8Array][]>((resolve, reject) => {
        worker.onmessage = ({data}) => data.error ? reject(new ModelError(data.error)) : resolve(data.entries);
        worker.onerror = () => reject(new ModelError("RAR 解压器加载失败，请解压后选择文件夹。"));
        worker.postMessage(file);
      });
      return toFiles(entries);
    } finally {
      worker.terminate();
    }
  }
  if (!/\.zip$/i.test(file.name)) throw new ModelError("请选择 ZIP、RAR 或 " + coreName);
  const { unzipSync } = await import("fflate");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let total = 0;
  let count = 0;
  function extract(coreOnly: boolean) {
    return unzipSync(bytes, { filter(entry) {
      const path = entry.name;
      if (path.startsWith("__MACOSX/") || /(^|\/)\._/.test(path)) return false;
      if (coreOnly ? path.split("/").pop() !== coreName : !/\.(json|png|moc3|txt)$/i.test(path)) return false;
      total += entry.originalSize;
      if (++count > 1500 || total > 384 * 1024 ** 2 || /(^|\/)\.\.(\/|$)|[:\\]|^\//.test(path))
        throw new ModelError("压缩包路径异常或内容过大，请解压后选择文件夹。");
      return true;
    }});
  }
  // SDK archives can also contain sample models. Only import the runtime from them.
  const sdk = extract(true);
  const entries = Object.entries(count ? sdk : extract(false));
  return toFiles(entries);
}

function toFiles(entries: [string, Uint8Array][]) {
  if (!entries.length) throw new ModelError("压缩包中没有找到 Core 或模型。");
  return entries.map(([path, data]) => {
    const part = new File([new Uint8Array(data)], path.split("/").pop()!);
    Object.defineProperty(part, "webkitRelativePath", { value: path });
    return part;
  });
}

export function ImportPanel({busy, onModel}: {busy: boolean; onModel: (files: File[]) => Promise<void>}) {
  const input = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  const [working, setWorking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { void loadCore().then(() => setReady(true), () => setReady(false)); }, []);
  async function install(file: File) {
    await installCore(file);
    await loadCore();
    setReady(true);
    setMessage("Core 已保存在此浏览器。");
  }
  async function download() {
    if (busy || downloading || working || ready) return;
    setDownloading(true);
    setMessage("");
    try {
      const response = await fetch(coreUrl, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error();
      await install(new File([await response.blob()], coreName));
    } catch (error) {
      setMessage(error instanceof ModelError ? error.message :
        "安装失败，请检查网络和浏览器存储权限，或手动导入 Web SDK。");
    } finally {
      setDownloading(false);
    }
  }
  async function accept(files: File[]) {
    if (working || downloading || busy || !files.length) return;
    setWorking(true);
    setMessage("");
    try {
      let model: File[] | undefined;
      for (const file of files) {
        const parts = await unpack(file);
        if (parts[0].name === coreName) {
          await install(parts[0]);
        } else {
          if (model) throw new ModelError("每次只能导入一个模型。");
          model = parts;
        }
      }
      if (model) {
        await loadCore();
        await onModel(model);
      }
    } catch (error) {
      setMessage(error instanceof ModelError ? error.message : "导入失败，请检查 ZIP 格式和浏览器存储权限。");
    } finally {
      setWorking(false);
    }
  }
  return <section className="liveImport">
    <p>① Cubism Core · {ready ? "已就绪" : "待安装"}<br/>
      <a href="https://www.live2d.com/en/sdk/download/web/" target="_blank" rel="noreferrer">阅读协议并下载 Web SDK ↗</a>
      {" · "}<a href={coreUrl} target="_blank" rel="noreferrer">Core 05 ↗</a>
    </p>
    {!ready && <button type="button" className="installCore" disabled={busy || working || downloading} onClick={download}>
      {downloading ? "正在下载并校验…" : "同意协议并一键安装 Core"}
    </button>}
    {message && <p role="status">{message}</p>}
    <p>② <a href="https://www.live2d.com/en/learn/sample/" target="_blank" rel="noreferrer">官方示例模型 ↗</a>
      {" · "}<a href="https://www.bilibili.com/video/BV1B1Mo67E3g/" target="_blank" rel="noreferrer">Miku 原发布页 ↗</a><br/>
      仅导入获准使用的模型。Miku 禁止二传、二改和商用，请先确认用途。
    </p>
    <input hidden ref={input} type="file" multiple accept=".zip,.rar,.js" onChange={e => {
      void accept(Array.from(e.target.files ?? []));
      e.target.value = "";
    }}/>
    <button type="button" disabled={busy || working || downloading} onClick={() => input.current?.click()}
      onDragOver={e => e.preventDefault()} onDrop={e => {
        e.preventDefault();
        void accept(Array.from(e.dataTransfer.files));
      }}>
      {working ? "正在导入…" : "拖入文件或点击选择"}
      <small>模型 RAR / ZIP、SDK ZIP 或 Core JS · 仅本地处理</small>
    </button>
  </section>;
}
