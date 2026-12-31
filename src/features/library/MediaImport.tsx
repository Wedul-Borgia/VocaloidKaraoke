import { useRef, useState } from "react";
import { FolderOpen } from "lucide-react";
import { Modal } from "../../components/Modal";
import { pendingMedia } from "../../browser/store";
import { localVersions, withMedia } from "../../domain/media";
import { validate, type Song } from "../../domain/model";

export function MediaImport({ songs, update, done }: {
  songs: Song[];
  update: (next: Song[]) => Promise<boolean>;
  done: () => void;
}) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof localVersions>>>([]);
  const [target, setTarget] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  async function preview(files: File[]) {
    if (busy || !files.length) return;
    setBusy(true);
    setRows([]);
    setError("");
    try {
      const result = await localVersions(files);
      setRows(result);
      setName(result[0].version.label);
    } catch (e) {
      setError(e instanceof Error ? e.message : "文件读取失败。");
    } finally { setBusy(false); }
  }
  async function save() {
    if (busy || !rows.length) return;
    setBusy(true);
    setError("");
    try {
      const next = withMedia(songs, rows.map(row => row.version), target, name);
      validate({ version: 1, songs: next });
      for (const row of rows) pendingMedia.set(row.version.key, row.file);
      const saved = await update(next);
      if (!saved) {
        setError("尚未写入，请关闭窗口并按曲库提示重试。");
        setRows([]);
        return;
      }
      done();
    } catch { setError("无法保存，请检查字幕格式及本机空间。"); }
    finally { setBusy(false); }
  }
  return <Modal title="导入本地媒体" icon={FolderOpen} close={() => {if (!busy) done();}}>
    <div className="mediaImport">
      <input ref={input} hidden multiple type="file" aria-label="选择本地媒体和字幕"
        accept=".mp3,.wav,.flac,.ogg,.opus,.aac,.m4a,.mp4,.webm,.mov,.m4v,.lrc,.srt,.ass"
        onChange={e => {void preview(Array.from(e.target.files ?? [])); e.target.value="";}}/>
      <button disabled={busy} className="mediaDrop" onClick={() => input.current?.click()}
        onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault(); void preview(Array.from(e.dataTransfer.files));}}>
        <FolderOpen/>选择或拖入音视频和同名字幕
        <small>可多选 · MP3、WAV、MP4、WebM 等 · LRC / SRT / ASS</small>
      </button>
      {rows.length > 0 && <>
        <label>导入方式
          <select value={target} onChange={e=>setTarget(e.target.value)} disabled={busy}>
            <option value="">每个文件新建一首歌</option>
            <option value="group">合并为同一首歌的多个版本</option>
            <optgroup label="添加版本到已有歌曲">
              {songs.filter(s=>s.id!=="demo").map(s=><option key={s.id} value={s.id}>{s.name} {s.author}</option>)}
            </optgroup>
          </select>
        </label>
        {target==="group" && <label>歌曲名称<input value={name} onChange={e=>setName(e.target.value)}/></label>}
        {rows.map(({file,version},i)=><label key={version.key}>
          <span>{file.name} · {version.lines.length ? version.lines.length+" 行歌词" : "暂无歌词"}</span>
          <input aria-label={(target?"版本名":"歌名")+(i+1)} value={version.label} disabled={busy}
            onChange={e=>setRows(rows.map((r,j)=>i===j?{...r,version:{...version,label:e.target.value}}:r))}/>
        </label>)}
      </>}
      <small>文件仅保存在当前浏览器。实际播放取决于浏览器解码支持。JSON 备份不含媒体，清除站点数据前请保留原文件。</small>
      {error && <p role="alert">{error}</p>}
      <button className="primary" onClick={save} disabled={busy || !rows.length || (target==="group"&&!name.trim()) || rows.some(r=>!r.version.label.trim())}>
        {busy ? "处理中…" : "导入曲库 ("+rows.length+")"}
      </button>
    </div>
  </Modal>;
}
