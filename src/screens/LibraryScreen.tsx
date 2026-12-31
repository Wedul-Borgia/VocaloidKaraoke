import { MediaImport } from "../features/library/MediaImport";
import { useState, useRef, useLayoutEffect, useMemo } from "react";
import { useSelectionTrack, moveSelection } from "../components/selection";
import { allowsInterfaceMotion, motionPreference } from "../browser/motion";
import { LayoutGrid, List } from "lucide-react";
import { Hint } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { SearchField, EmptyState } from "../components/Controls";

import type { Song, Version } from "../domain/types.ts";
import type { Enter } from "./SongList";
import { PageHeading } from "../client/AppLayout";
import type { ReactNode } from "react";
import { Plus, SearchX, BookOpen, Pencil, Play } from "lucide-react";
import { source, states } from "../domain/model.ts";
import { SongList, VersionProgress } from "./SongList";
import { Modal } from "../components/Modal";
import { ChevronLeft,ChevronRight } from "lucide-react";
import {
  catalog,
  collections,
  findSongs,
  readingLine,
  type Collection,
} from "../domain/catalog";
export function LibraryScreen({
  catalogPage,setCatalogPage,
  songs, update,
  library,
  inspect,
  collection,
  selectCollection,
  manage,
  change,
  missing,
  busyCover,
  completeCovers,
  coverStatus,
  actions,
  onAdd,
  query,
  search,
  order,
  sort,
  filter,
  choose,
  enter,
}: {
  catalogPage:number;
  setCatalogPage:(page:number)=>void;
  songs: Song[];
  update: (next: Song[]) => Promise<boolean>;
  library: Song[];
  inspect: (key: string) => void;
  collection: Collection;
  selectCollection: (name: Collection) => void;
  manage: (version: Version, action: "edit" | "version") => void;
  change: (song: Song) => Promise<boolean>;
  missing: Song[];
  busyCover: boolean;
  completeCovers: () => void;
  coverStatus: string;
  actions: ReactNode;
  onAdd: () => void;
  query: string;
  search: (s: string) => void;
  order: string;
  sort: (value: string) => void;
  filter: string;
  choose: (s: string) => void;
  enter: Enter;
}) {
  const [mediaOpen, setMediaOpen] = useState(false);
  const [grid, setGrid] = useState(() => {
    try {
      return localStorage.getItem("uta:libraryView") === "grid";
    } catch {
      return false;
    }
  });
  const track = useSelectionTrack<HTMLDivElement>(collection);
  const list = useRef<HTMLElement>(null);
  const origins = useRef(new Map<HTMLElement, DOMRect>());
  function switchView(next: boolean) {
    if (grid === next) return;
    if (allowsInterfaceMotion()) {
      const covers = list.current?.querySelectorAll<HTMLElement>(".cover");
      for (const cover of covers ?? []) {
        const rect = cover.getBoundingClientRect();
        if (rect.top >= innerHeight) break;
        if (rect.bottom > 0) origins.current.set(cover, rect);
        if (origins.current.size >= 16) break;
      }
    }
    setGrid(next);
    try {
      localStorage.setItem("uta:libraryView", next ? "grid" : "list");
    } catch {
      /* Session only. */
    }
  }
  useLayoutEffect(() => {
    if (!origins.current.size) return;
    // The previous effect cancels the old animations after switchView measured
    // their current positions. Read all destinations before writing transforms.
    const moves = Array.from(origins.current, ([cover, from]) => ({
      cover,
      from,
      to: cover.getBoundingClientRect(),
    }));
    origins.current.clear();
    if (!allowsInterfaceMotion()) return;
    const style = getComputedStyle(list.current!);
    // The CSS optimizer can serialize 200ms as .2s. WAAPI expects milliseconds.
    const time = style.getPropertyValue("--enter").trim();
    const duration = parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
    const easing = style.getPropertyValue("--ease-out").trim();
    const animations: Animation[] = [];
    for (const { cover, from, to } of moves) {
      if (!to.width || !to.height || to.top > innerHeight || to.bottom <= 0)
        continue;
      const dx = from.x + from.width / 2 - to.x - to.width / 2;
      const dy = from.y + from.height / 2 - to.y - to.height / 2;
      animations.push(
        cover.animate(
          [
            {
              transform: `translate(${dx}px,${dy}px) scale(${from.width / to.width},${from.height / to.height})`,
            },
            { transform: "none" },
          ],
          { duration, easing },
        ),
      );
    }
    const media = motionPreference();
    const cancel = () => animations.forEach((a) => a.cancel());
    media.addEventListener("change", cancel, { once: true });
    return () => {
      media.removeEventListener("change", cancel);
      cancel();
    };
  }, [grid]);
  const entries = useMemo(() => catalog(library), [library]);
  const { results, counts } = useMemo(()=>findSongs(
    entries,
    query,
    filter,
    collection,
    order,
  ),[entries,query,filter,collection,order]);
  const pageSize=60;
  const pages=Math.ceil(results.length/pageSize);
  const page=Math.max(1,Math.min(pages,catalogPage));
  const start=(page-1)*pageSize;
  const pager=pages>1&&<div className="catalogPager">
    <Button aria-label="上一页" disabled={page===1} onClick={()=>setCatalogPage(page-1)}><ChevronLeft/>上一页</Button>
    <select aria-label="跳转曲库页码" value={page} onChange={e=>setCatalogPage(Number(e.target.value))}>
      {Array.from({length:pages},(_,i)=><option key={i} value={i+1}>第 {i+1} / {pages} 页</option>)}
    </select>
    <Button aria-label="下一页" disabled={page===pages} onClick={()=>setCatalogPage(page+1)}>下一页<ChevronRight/></Button>
  </div>;
  useLayoutEffect(() => {
    // When searching from the pinned toolbar, show the first new result.
    if (list.current && list.current.getBoundingClientRect().top < 0)
      window.scrollTo(0, 0);
  }, [query, filter, order, collection,page]);
  const [editing, setEditing] = useState<string>();
  const current = editing
    ? entries.find((item) => item.s.id === editing)
    : undefined;
  const reset = () => {
    setCatalogPage(1);
    search("");
    choose("");
    selectCollection("全部歌曲");
  };
  return (
    <>
      {mediaOpen && <MediaImport songs={songs} update={update} done={()=>{setMediaOpen(false);reset();}}/>}
      <PageHeading page={1}>
        <div className="libraryActions">
          {!!missing.length && (
            <button
              title="按视频编号获取缺失封面，已有封面保持不变"
              disabled={busyCover}
              onClick={completeCovers}
            >
              {busyCover ? "获取中…" : "补齐封面 · " + missing.length}
            </button>
          )}
          {actions}
          <Button onClick={()=>setMediaOpen(true)}>本地导入</Button>
          <Button variant="primary" onClick={onAdd}>
            <Plus />
            添加歌曲
          </Button>
        </div>
      </PageHeading>
      {coverStatus && (
        <p className="hint" role="status">
          {coverStatus}
        </p>
      )}
      <div className="catalogToolbar">
        <div className="tools libraryFilters">
          <SearchField
            label="搜索曲库"
            placeholder="搜索歌名、别名、歌手或版本"
            value={query}
            onChange={value=>{setCatalogPage(1);search(value);}}
          />
          <select
            aria-label="掌握状态"
            value={filter}
            onChange={(e) => {setCatalogPage(1);choose(e.target.value);}}
          >
            <option value="">全部状态</option>
            {["会唱", ...states].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <select
            aria-label="曲库排序"
            value={order}
            onChange={(e) => {setCatalogPage(1);sort(e.target.value);}}
          >
            <option>最近练习</option>
            <option>歌名排序</option>
          </select>
        </div>
        <div
          ref={track}
          onKeyDown={moveSelection}
          className="collectionTabs"
          role="group"
          aria-label="按练习情况筛选"
        >
          {collections.map((name) => (
            <button
              key={name}
              aria-pressed={name === collection}
              onClick={() => {setCatalogPage(1);selectCollection(name);}}
            >
              {name}
              <span>{counts[name]}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="resultLine">
        <span role="status">
          {results.length === library.length
            ? "共 " + library.length + " 首"
            : "找到 " + results.length + " / " + library.length + " 首"}
        </span>
        {(query || filter || collection !== "全部歌曲") && (
          <button className="link" onClick={reset}>
            清除筛选
          </button>
        )}
        <div
          onKeyDown={moveSelection}
          role="group"
          aria-label="曲库视图"
          className="viewSwitch"
        >
          {[List, LayoutGrid].map((Icon, i) => {
            const label = i ? "封面视图" : "列表视图";
            return (
              <Hint key={label} text={label}>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={label}
                  aria-pressed={grid === !!i}
                  onClick={() => switchView(!!i)}
                >
                  <Icon />
                </Button>
              </Hint>
            );
          })}
        </div>
      </div>
      {pager}
      <section
        ref={list}
        className={
          grid && results.length ? "panel albumGrid" : "panel catalogList"
        }
      >
        {results.length ? (
          <SongList
            inspect={inspect}
            enter={enter}
            choices={results.slice(start,start+pageSize)}
            review={collection === "待复习"}
            manage={({ s }) => setEditing(s.id)}
          />
        ) : (
          <EmptyState icon={SearchX} title="没有匹配的歌曲">
            {collection === "待复习"
              ? "当前范围内没有待复习片段。"
              : "试试其他关键词，或清除筛选条件。"}
          </EmptyState>
        )}
      </section>
      {pager}
      {current && (
        <Modal
          title={current.s.name}
          label="曲库歌曲管理"
          className="collectionManager"
          icon={Pencil}
          closeLabel="关闭歌曲管理"
          close={() => setEditing(undefined)}
          dismissOutside
        >
          <label className="libraryState">
            整曲状态
            <select
              value={current.s.state}
              onChange={(event) =>
                change({ ...current.s, state: event.target.value })
              }
            >
              {states.map((state) => (
                <option key={state}>{state}</option>
              ))}
            </select>
          </label>
          <div className="row versionHeading">
            <strong>视频版本 · {current.versions.length}</strong>
            <button
              className="link"
              onClick={() => {
                setEditing(undefined);
                manage(current.versions[0].v, "version");
              }}
            >
              <Plus />
              添加视频版本
            </button>
          </div>
          {current.versions.map((item) => (
            <section className="libraryVersion" key={item.v.key}>
              <strong>{item.v.label}</strong>
              <small>{source(item.v.key)}</small>
              <VersionProgress item={item} />
              <div className="versionActions">
                <button className="primary" onClick={() => enter(item.v)}>
                  <Play />
                  练歌
                </button>
                {!!item.total && (
                  <button
                    onClick={() => enter(item.v, readingLine(item.v), true)}
                  >
                    <BookOpen />
                    精读
                  </button>
                )}
                <button
                  className="link"
                  onClick={() => {
                    setEditing(undefined);
                    manage(item.v, "edit");
                  }}
                >
                  <Pencil />
                  编辑信息
                </button>
              </div>
            </section>
          ))}
        </Modal>
      )}
    </>
  );
}
