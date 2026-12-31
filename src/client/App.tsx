import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { CoverPicker } from "../features/library/Cover";
import { useLibrary } from "../features/library/useLibrary";
import { useState, useEffect, Suspense, lazy } from "react";
import type { LibraryRepository, Snapshot } from "../domain/repository";
import { Archive,Download, Upload, Check, FileWarning, Music2 } from "lucide-react";
import { backup } from "../browser/download";
import { Modal } from "../components/Modal";
import { planImport, parseBackup, mergeBackup } from "../domain/library.ts";
import type { Collection } from "../domain/catalog";
import { CompanionProvider } from "../features/companion/CompanionProvider";
import { HomeScreen } from "../screens/HomeScreen";
import { LibraryScreen } from "../screens/LibraryScreen";
import { JournalScreen } from "../screens/JournalScreen";
import { currentTarget, type TrainingRound } from "../domain/training";
import { dailyTraining, type DailyPlan } from "../domain/daily";
import { useReview } from "../screens/ReviewWorkspace";
import type { SavedTerm } from "../domain/types";

import {
  states,
  uid,
  videoKey,
  type Line,
  type Song,
  type Version,
} from "../domain/model.ts";
import { LoadingSkeleton } from "@/components/ui/skeleton";
import "../styles/style.css";
import "../styles/controls.css";
import "../screens/collection.css";
import "../screens/review.css";
import "../styles/motion.css";
import "../styles/mobile.css";
import { AppHeader } from "./AppLayout";

const VocabularyScreen = lazy(() =>
  import("../screens/VocabularyScreen").then((m) => ({
    default: m.VocabularyScreen,
  })),
);
const ProgressView = lazy(() => import("../screens/ProgressView"));
const Room = lazy(() =>
  import("../features/practice/room").then((m) => ({ default: m.Room })),
);
type Origin = { key: string; id: string; offset: number };
export function App({
  initial,
  repository,
}: {
  initial: Snapshot;
  repository: LibraryRepository;
}) {
  const [daily, setDaily] = useState<DailyPlan>();
  const [minutes, setMinutes] = useState(15);
  const [insight, inspect] = useState<string>();
  const [training, setTraining] = useState<TrainingRound>();
  const [page, setPage] = useState(0),
    [room, open] = useState({
      key: "",
      at: 0,
      line: "",
      reading: false,
      backPage: 1,
      term: undefined as SavedTerm | undefined,
      trail: [] as Origin[],
      returnOffset: undefined as number | undefined,
    });
  const [modal, show] = useState(""),
    [catalogPage, setCatalogPage] = useState(1),
    [query, search] = useState(""),
    [filter, choose] = useState(""),
    [collection, selectCollection] = useState<Collection>("全部歌曲"),
    [libraryTarget, targetVersion] = useState<string>(),
    [order, sort] = useState("最近练习"),
    [err, error] = useState("");
  const [incoming, preview] = useState<Song[]>([]),
    journal = useReview("全部记录"),
    book = useReview("全部单词");
  const {
    versions,
    lines,
    pending,
    recent,
    library,
    songs,
    failed,
    outdated,
    retry,
    position,
    addPractice,
    change,
    update,
    missing,
    busyCover,
    coverStatus,
    completeCovers,
  } = useLibrary(initial, repository, page !== 4);
  useEffect(() => {
    if (!failed) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [failed]);
  const analyzed = insight
    ? versions.find((x) => x.v.key === insight)
    : undefined;
  const active = versions.find((x) => x.v.key === (libraryTarget ?? room.key));
  const [duplicate, setDuplicate] = useState<Version>();
  function close() {
    targetVersion(undefined);
    setDuplicate(undefined);
    preview([]);
    show("");
    error("");
  }
  function enter(
    v: Version,
    l?: Line,
    reading = false,
    trail: Origin[] = [],
    returnOffset?: number,
    term?: SavedTerm,
  ) {
    if (!trail.length && returnOffset === undefined) setTraining(undefined);
    close();
    open({
      key: v.key,
      backPage:
        page === 4 ? room.backPage : page === 2 || page === 3 ? page : 1,
      term,
      line: l?.id || "",
      reading,
      trail,
      returnOffset,
      at: l
        ? Math.max(0, l.a - (v.lyricLeadMs ?? 0) - (reading ? 0 : 2000))
        : v.pos,
    });
    go(4);
  }
  function changeTraining(next?: TrainingRound) {
    if (next) {
      const target = currentTarget(next);
      if (page !== 4 || room.key !== target.key) {
        const version = versions.find((x) => x.v.key === target.key)?.v;
        if (!version) return;
        enter(
          version,
          version.lines.find((l) => l.id === target.id),
        );
      }
    }
    setTraining(next);
    if (!next && training?.daily) go(0);
  }
  function go(next: number) {
    setDaily(undefined);
    if (next !== 4) setTraining(undefined);
    setPage(next);
    window.scrollTo(0, 0);
  }
  function save(form: HTMLFormElement) {
    const f = new FormData(form),
      get = (x: string) => String(f.get(x) || "").trim();
    let key = "";
    if (modal !== "edit") {
      try {
        key = videoKey(get("url"));
      } catch {
        return error(
          "请填完整的 B 站视频或 YouTube 链接。短链 b23.tv 请先打开后复制地址。",
        );
      }
      const found = versions.find((x) => x.v.key === key);
      if (found) {
        setDuplicate(found.v);
        error("这个视频已收藏在《" + found.s.name + "》中。");
        return;
      }
    }
    const v = {
      key,
      url: get("url"),
      label: get("label") || "伴奏",
      pos: 0,
      visited: 0,
      lines: [],
    };
    if (modal === "version" && active) {
      change({ ...active.s, versions: [...active.s.versions, v] });
      enter(v);
      return;
    }
    if (form.querySelector("[data-cover-busy]"))
      return error("请等待封面处理完成");
    const info = {
      cover: get("cover") || undefined,
      name: get("name"),
      author: get("author"),
      singer: get("singer"),
      alias: get("alias"),
    };
    if (!info.name) return error("请填写歌名");
    if (modal === "edit" && active) {
      change({
        ...active.s,
        ...info,
        versions: active.s.versions.map((x) =>
          x === active.v ? { ...x, label: v.label } : x,
        ),
      });
      close();
      return;
    }
    update([
      { ...info, id: uid(), versions: [v], history: [], state: states[0] },
      ...songs,
    ]);
    enter(v);
  }
  const [transfer,setTransfer]=useState(false);
  function backupActions(libraryPage: boolean) {
    return (
      <>
        <Button disabled={!!failed || outdated} onClick={()=>setTransfer(true)}><Archive/>备份与迁移</Button>
        <button onClick={() => backup(songs)}>
          <Download />
          {libraryPage ? "导出曲库" : "导出备份"}
        </button>
        <label className="btn importButton">
          <Upload />
          {libraryPage ? "导入曲库" : "导入备份"}
          <input
            aria-label={libraryPage ? "导入曲库" : "导入备份"}
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                preview(parseBackup(await file.text(), versions));
                show("import");
              } catch {
                error(
                  "无法识别备份，请选择从曲库或手帐导出的 JSON 文件。原记录未改变。",
                );
                show("invalidBackup");
              }
            }}
          />
        </label>
      </>
    );
  }
  const plan = planImport(songs, versions, incoming);
  const { duplicateVideos, conflicts, additions } = plan;
  function merge(replace: boolean) {
    try {
      update(
        mergeBackup(songs, plan, replace),
        replace ? conflicts.map((s) => s.id) : [],
      ).then((ok) => {
        if (ok)
          toast.success("曲库已导入", {
            description:
              "新增 " +
              additions.length +
              " 首，覆盖 " +
              (replace ? conflicts.length : 0) +
              " 首",
          });
      });
      close();
    } catch {
      error("不同歌曲包含同一个视频，请先检查备份。");
    }
  }
  return (
    <CompanionProvider>
      {transfer && <Suspense fallback={<Modal title="备份与迁移" icon={Archive} close={()=>setTransfer(false)}><LoadingSkeleton label="正在加载备份工具…"/></Modal>}><BackupCenter songs={songs} update={update} close={()=>setTransfer(false)}/></Suspense>}
      <AppHeader page={page} go={go} versions={versions} enter={enter} />
      <main className="wrap" key={page} data-screen={page}>
        {outdated && !failed && page !== 4 && (
          <p className="hint" role="status">
            其他标签页已更新曲库。导出的是本页副本，刷新后可查看最新曲库。
          </p>
        )}
        {failed && (
          <section role="alert" className="saveWarning">
            <div>
              <strong>
                {failed === "conflict"
                  ? "其他标签页已修改曲库，自动保存已暂停"
                  : "本机存储失败，自动保存已暂停"}
              </strong>
              <small>
                {failed === "conflict"
                  ? "请先导出本页副本，再刷新查看已保存的版本。刷新会丢失本页未保存的更改。"
                  : "请导出本页副本，检查浏览器存储空间后重试。"}
              </small>
            </div>
            <Button onClick={() => backup(songs)}>
              <Download />
              导出本页副本
            </Button>
            {failed === "storage" && (
              <Button
                variant="primary"
                onClick={() =>
                  void retry().then((ok) => {
                    if (ok) toast.success("已保存本页更改");
                  })
                }
              >
                重试保存
              </Button>
            )}
          </section>
        )}
        {analyzed && (
          <Suspense fallback={<LoadingSkeleton label="正在加载学习进度…" />}>
            <ProgressView
              {...analyzed}
              close={() => inspect(undefined)}
              change={change}
              select={inspect}
              enter={(v, l, read) => {
                inspect(undefined);
                enter(v, l, read);
              }}
            />
          </Suspense>
        )}
        {page === 0 && (
          <HomeScreen
            inspect={inspect}
            recent={recent}
            lines={lines}
            minutes={minutes}
            setMinutes={setMinutes}
            startDaily={(plan) => {
              if (plan.words.length) {
                go(3);
                setDaily(plan);
              } else if (plan.sentences.length)
                changeTraining(dailyTraining(plan));
            }}
            versions={versions}
            onAdd={() => show("add")}
            pending={pending}
            go={(page) => {
              if (page === 1) {
                setCatalogPage(1);
                search("");
                choose("");
                selectCollection("全部歌曲");
              }
              go(page);
            }}
            enter={enter}
          />
        )}
        {page === 1 && (
          <LibraryScreen
            catalogPage={catalogPage}
            setCatalogPage={setCatalogPage}
            songs={songs}
            update={update}
            inspect={inspect}
            library={library}
            missing={missing}
            busyCover={busyCover}
            completeCovers={completeCovers}
            coverStatus={coverStatus}
            actions={backupActions(true)}
            collection={collection}
            selectCollection={selectCollection}
            change={change}
            manage={(v, action) => {
              targetVersion(v.key);
              show(action);
            }}
            onAdd={() => show("add")}
            query={query}
            search={search}
            filter={filter}
            order={order}
            sort={sort}
            choose={choose}
            enter={enter}
          />
        )}
        {page === 2 && (
          <JournalScreen
            songs={songs}
            view={journal}
            actions={backupActions(false)}
            pending={pending}
            startTraining={changeTraining}
            enter={enter}
          />
        )}
        {page === 3 && (
          <Suspense fallback={<LoadingSkeleton label="正在打开生词本…" />}>
            <VocabularyScreen
              view={book}
              daily={daily}
              home={() => go(0)}
              continueDaily={() => {
                if (daily?.sentences.length)
                  changeTraining(dailyTraining(daily));
              }}
              lines={lines}
              enter={enter}
              openTerm={({ v, l, term }) =>
                enter(v, l, true, [], undefined, term)
              }
              change={change}
            />
          </Suspense>
        )}
        {page === 4 && active && (
          <Suspense fallback={<LoadingSkeleton label="正在打开练习室…" />}>
            <Room
              songs={songs}
              reading={room.reading}
              returnOffset={room.returnOffset}
              example={(v, l, from, offset) =>
                enter(v, l, true, [
                  ...room.trail,
                  { key: room.key, id: from.id, offset },
                ])
              }
              returnToLine={
                room.trail.length
                  ? () => {
                      const last = room.trail.at(-1)!;
                      const v = versions.find((x) => x.v.key === last.key)?.v;
                      if (v)
                        enter(
                          v,
                          v.lines.find((l) => l.id === last.id),
                          true,
                          room.trail.slice(0, -1),
                          last.offset,
                        );
                    }
                  : undefined
              }
              position={position}
              addPractice={addPractice}
              key={room.key + room.at + room.line}
              {...active}
              start={room.at}
              line={room.line}
              change={change}
              enter={enter}
              show={show}
              back={() => go(training?.daily ? 0 : room.backPage)}
              backLabel={
                training?.daily
                  ? "返回首页"
                  : room.backPage === 2
                    ? "返回手帐"
                    : room.backPage === 3
                      ? "返回生词本"
                      : "曲库"
              }
              initialTerm={room.term}
              training={room.trail.length ? undefined : training}
              changeTraining={changeTraining}
            />
          </Suspense>
        )}
      </main>
      {modal === "invalidBackup" ? (
        <Modal icon={FileWarning} title="导入失败" close={close} dismissOutside>
          <p role="alert">{err}</p>
          <div className="modalActions">
            <Button variant="primary" onClick={close}>
              返回
            </Button>
          </div>
        </Modal>
      ) : modal === "import" ? (
        <Modal icon={Upload} title="导入预览" close={close} dismissOutside>
          <p className="importSummary">
            新增 {additions.length} 首，冲突 {conflicts.length} 首
          </p>
          {!!conflicts.length && (
            <div className="importConflicts">
              <p>
                选择覆盖会替换以下歌曲的所有记录，包括歌词、收藏和练习历史。
              </p>
              <ul>
                {conflicts.map((s) => (
                  <li key={s.id}>{s.name}</li>
                ))}
              </ul>
            </div>
          )}
          {!!duplicateVideos.length && (
            <p>
              以下歌曲的视频已归属其他歌曲，将跳过整首以保留已有记录。
              {duplicateVideos.map((s) => s.name).join("、")}
            </p>
          )}
          <div className="modalActions">
            <button
              className="primary"
              disabled={!additions.length}
              onClick={() => merge(false)}
            >
              只加新歌
            </button>
            {!!conflicts.length && (
              <Button variant="destructive" onClick={() => merge(true)}>
                导入并覆盖冲突
              </Button>
            )}
          </div>
          <p role="alert">{err}</p>
        </Modal>
      ) : (
        modal && (
          <Modal
            icon={Music2}
            className="songFormDialog"
            title={
              modal === "edit"
                ? "编辑歌曲"
                : modal === "version"
                  ? "添加视频版本"
                  : "添加歌曲"
            }
            close={close}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save(e.currentTarget);
              }}
            >
              {modal !== "edit" && (
                <label>
                  视频链接
                  <input
                    onChange={() => {
                      setDuplicate(undefined);
                      error("");
                    }}
                    required
                    name="url"
                    placeholder="B 站或 YouTube 完整视频网址"
                  />
                </label>
              )}
              {modal !== "version" && (
                <label>
                  歌名
                  <input
                    required
                    name="name"
                    defaultValue={modal === "edit" ? active?.s.name : ""}
                  />
                </label>
              )}
              {modal !== "version" && (
                <CoverPicker
                  initial={modal === "edit" ? active?.s.cover : undefined}
                  video={modal === "edit" ? active?.v.key : undefined}
                />
              )}
              <label>
                版本与调号
                <input
                  name="label"
                  placeholder="伴奏、原唱、降调 -2…"
                  defaultValue={modal === "edit" ? active?.v.label : ""}
                />
              </label>
              {modal !== "version" &&
                (["author", "singer", "alias"] as const).map((n, i) => (
                  <label key={n}>
                    {["作者 / P 主", "演唱者", "别名 / 读音"][i]}
                    <input
                      name={n}
                      defaultValue={modal === "edit" ? active?.s[n] : ""}
                    />
                  </label>
                ))}
              <span role="alert">{err}</span>
              {duplicate && (
                <button type="button" onClick={() => enter(duplicate)}>
                  打开已收藏的版本
                </button>
              )}
              <div className="modalActions">
                <Button onClick={close}>取消</Button>
                <Button variant="primary" type="submit">
                  <Check />
                  保存
                </Button>
              </div>
            </form>
          </Modal>
        )
      )}
    </CompanionProvider>
  );
}

const BackupCenter = lazy(()=>import("../features/library/BackupCenter"));
