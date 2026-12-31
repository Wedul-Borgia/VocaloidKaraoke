import { useState } from "react";
import { blank, matchesAnswer, normalizeAnswer } from "../../domain/japanese";
import type { Line } from "../../domain/types";

export function ListeningAnswer({line,fill,onFirst}:{
  line:Line;fill:boolean;onFirst:(correct:boolean)=>void;
}) {
  const [text,setText]=useState("");
  const [result,setResult]=useState<boolean>();
  const [checked,setChecked]=useState(false);
  const answer=fill?blank(line.jp)?.answer:line.jp;
  if(!answer) return null;
  function check() {
    if(!normalizeAnswer(text)) return;
    const correct=matchesAnswer(text,answer!,fill?"":line.kana);
    if(!checked) onFirst(correct);
    setChecked(true);
    setResult(correct);
  }
  return <div className="listeningAnswer">
    <label>{fill?"填写空缺词语":"写下听到的日文"}
      <input lang="ja" type="text" value={text} autoComplete="off" spellCheck={false}
        onChange={e=>{setText(e.target.value);setResult(undefined);}}
        onKeyDown={e=>{
          e.stopPropagation();
          if(e.key==="Enter"&&!e.nativeEvent.isComposing&&e.keyCode!==229) {
            e.preventDefault(); check();
          }
        }}/>
    </label>
    <small>忽略标点、空格和平假名与片假名的区别。{!fill&&line.kana.trim()?"也可输入已保存的整句假名。":""}</small>
    <button disabled={!normalizeAnswer(text)} onClick={check}>核对答案</button>
    {result!==undefined && <div role="status" data-correct={result}>
      {result?"回答正确":"再听一次，核对写法"} · <span lang="ja">{answer}</span>
      {line.zh && <small>{line.zh}</small>}
    </div>}
  </div>;
}
