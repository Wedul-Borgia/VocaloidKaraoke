import { useEffect, useRef, useState } from "react";
import { requestStudy } from "../../browser/api";
import { useProfile } from "../settings/ai-profile";
import { SettingsButton } from "../settings/Settings";
import "./coach.css";

export function CoachAdvice({question,summary,options=0,onPick}:{
  question:string; summary:string; options?:number; onPick?:(index:number)=>void;
}) {
  const [profile]=useProfile("DeepSeek");
  const [reply,setReply]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const current=useRef<AbortController|null>(null);
  function cancel() {
    current.current?.abort();
    current.current=null;
    setBusy(false);
  }
  useEffect(()=>{
    setReply(""); setError(""); setBusy(false);
    return ()=>{current.current?.abort(); current.current=null;};
  },[question,profile.key,profile.model]);
  async function ask() {
    if(current.current || !profile.key) return;
    const controller=new AbortController();
    current.current=controller;
    setBusy(true); setReply(""); setError("");
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(65000)]);
    try {
      const res=await requestStudy({mode:"companionChat",question,history:[],key:profile.key,model:profile.model},signal);
      const data=await res.json();
      signal.throwIfAborted();
      if(!res.ok || typeof data.answer!=="string" || !data.answer.trim()){
        setError(data.error==="key"?"请检查 DeepSeek 密钥。":"暂时没有收到建议，请稍后重试。");
        return;
      }
      let text=data.answer.trim();
      const match=/^(\d+)[.、]?\s*\n([\s\S]+)$/.exec(text);
      if(match && +match[1]>=1 && +match[1]<=options && !data.truncated){
        onPick?.(+match[1]-1);
        text=match[2].trim();
      }
      setReply(text+(data.truncated?"（回答已截断）":""));
    } catch {
      if(!controller.signal.aborted) setError(signal.aborted?"请求超时，请重试。":"连接失败，仍可使用本地建议。");
    } finally {
      if(current.current===controller){current.current=null;setBusy(false);}
    }
  }
  return <div className="coachAdvice">
    <small>{summary}</small>
    <small>点击生成后，DeepSeek 会收到上述统计、练习要求和可选方案名称及数量。不会发送音频、歌词、歌名或笔记。</small>
    {profile.key ? <button type="button" className="link" onClick={busy?cancel:ask}>
      {busy?"取消生成":reply?"重新生成建议":"生成 AI 建议"}
    </button> : <div>使用本地建议，配置 DeepSeek 后可生成 AI 建议。<SettingsButton inline /></div>}
    {error && <span role="alert">{error}</span>}
    {reply && <div className="coachReply" role="status">{reply}</div>}
  </div>;
}
