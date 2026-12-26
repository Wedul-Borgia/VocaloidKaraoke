import {requestCover} from "../../browser/api";
import { useRef, useState } from "react";
import { Disc3, ImagePlus } from "lucide-react";
import { videoKey } from "../../domain/model.ts";

async function thumbnail(blob: Blob) {
  if (
    blob.size > 15 * 1024 * 1024 ||
    !/^image\/(png|jpeg|webp)$/i.test(blob.type)
  )
    throw Error("请选择 15 MB 以内的 JPG、PNG 或 WebP 图片。");
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const edge = Math.min(bitmap.width, bitmap.height);
    canvas
      .getContext("2d")!
      .drawImage(
        bitmap,
        (bitmap.width - edge) / 2,
        (bitmap.height - edge) / 2,
        edge,
        edge,
        0,
        0,
        256,
        256,
      );
    return canvas.toDataURL("image/jpeg", 0.86);
  } finally {
    bitmap.close();
  }
}
export async function fetchCover(key: string) {
  const r = await requestCover(key);
  if (!r.ok) throw Error("视频封面不可用，请重试或选择本地图片。");
  return thumbnail(await r.blob());
}
export function CoverPicker({
  initial,
  video,
}: {
  initial?: string;
  video?: string;
}) {
  const [cover, set] = useState(initial ?? ""),
    [busy, load] = useState(false),
    [error, warn] = useState("");
  const file = useRef<HTMLInputElement>(null);
  async function request(get: () => Promise<string>) {
    load(true);
    warn("");
    try {
      set(await get());
    } catch (e) {
      warn(
        e instanceof Error && /[一-龥]/.test(e.message)
          ? e.message
          : "加载失败，请重试或选择其他图片。",
      );
    } finally {
      load(false);
    }
  }
  return (
    <div className="coverPicker">
      <span className="cover">
        {cover ? <img src={cover} alt="封面预览" /> : <Disc3 />}
      </span>
      <input type="hidden" name="cover" value={cover} />
      <input
        ref={file}
        hidden
        type="file"
        accept="image/jpeg,image/webp,image/png"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) request(() => thumbnail(f));
        }}
      />
      <div>
        <small>歌曲封面 · 所有版本共用</small>
        <div className="tools">
          {video !== "demo" && (
            <button
              disabled={busy}
              type="button"
              onClick={(e) => {
                const url =
                  e.currentTarget.form?.querySelector<HTMLInputElement>(
                    "[name=url]",
                  )?.value;
                request(() => fetchCover(video || videoKey(url?.trim() ?? "")));
              }}
            >
              获取视频封面
            </button>
          )}
          <button
            disabled={busy}
            type="button"
            onClick={() => file.current?.click()}
          >
            <ImagePlus size={14} />
            本地图片
          </button>
          {cover && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                set("");
                warn("");
              }}
            >
              移除
            </button>
          )}
        </div>
        {busy && (
          <small role="status" data-cover-busy>
            正在处理封面…
          </small>
        )}
        {error && <small role="alert">{error}</small>}
      </div>
    </div>
  );
}
