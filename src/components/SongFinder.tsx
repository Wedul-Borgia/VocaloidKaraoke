import * as Popover from "@radix-ui/react-popover";
import { useEffect, useRef, useState } from "react";
import { Search, Music2, ArrowUpRight, X } from "lucide-react";
import { Button } from "./ui/button";
import { SearchField } from "./Controls";
import type { Version, VersionRef } from "../domain/types";
import { source } from "../domain/model";

export function SongFinder({
  versions,
  enter,
}: {
  versions: VersionRef[];
  enter: (v: Version) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLDivElement>(null);
  function toggle(value: boolean) {
    setOpen(value);
    setQuery("");
    setActive(0);
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== "k" ||
        e.isComposing ||
        e.repeat ||
        e.altKey ||
        e.shiftKey ||
        document.fullscreenElement ||
        document.querySelector(
          "dialog[open],[role=alertdialog],.stage.ktv,.wideReading,.timelineFullscreen",
        )
      )
        return;
      e.preventDefault();
      toggle(!open);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [open]);
  const key = query.normalize("NFKC").trim().toLowerCase();
  const terms = key.split(/\s+/);
  const results = open
    ? versions
        .filter(({ s, v }) => {
          const text = [
            s.name,
            s.alias,
            s.author,
            s.singer,
            v.label,
            source(v.key),
            v.key !== "demo" && !v.key.startsWith("local:") && !v.key.startsWith("yt:") ? "B站 bilibili" : "",
          ]
            .join(" ")
            .normalize("NFKC")
            .toLowerCase();
          return terms.every((term) => text.includes(term));
        })
        .sort((a, b) => b.v.visited - a.v.visited)
    : [];
  function jump(v: Version) {
    toggle(false);
    enter(v);
  }
  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild>
        <Button
          className="finderTrigger"
          aria-label="快速切歌"
          aria-keyshortcuts="Control+k Meta+k"
          title="快速切歌 (Ctrl / ⌘ + K)"
        >
          <Search />
          <span>快速切歌</span>
          <kbd>Ctrl K</kbd>
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="快速切歌"
          ref={input}
          align="end"
          sideOffset={10}
          collisionPadding={10}
          className="songFinder"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            input.current?.querySelector("input")?.focus();
          }}
          onEscapeKeyDown={(e) => {
            if (e.isComposing) {
              e.preventDefault();
              return;
            }
            if (query) {
              e.preventDefault();
              input.current?.querySelector(".finderResults")?.scrollTo(0, 0);
              setQuery("");
              setActive(0);
            }
          }}
          onKeyDown={(e) => {
            if (
              e.nativeEvent.isComposing ||
              !(e.target instanceof HTMLInputElement) ||
              !results.length
            )
              return;
            if (e.key === "Enter") {
              e.preventDefault();
              jump((results[active] ?? results[0]).v);
              return;
            }
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const next =
              (active + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
              results.length;
            setActive(next);
            input.current
              ?.querySelectorAll(".finderItem")
              [next]?.scrollIntoView({ block: "nearest" });
          }}
        >
          <div className="finderHead">
            <SearchField
              label="查找歌曲版本"
              placeholder="歌名、演唱者或版本"
              value={query}
              onChange={(value) => {
                input.current?.querySelector(".finderResults")?.scrollTo(0, 0);
                setQuery(value);
                setActive(0);
              }}
            />
            <Popover.Close asChild>
              <Button variant="ghost" size="icon" aria-label="关闭快速切歌">
                <X />
              </Button>
            </Popover.Close>
          </div>
          <small role="status">
            {key
              ? "找到 " + results.length + " 个版本"
              : "最近练习 · " + results.length + " 个版本"}
          </small>
          <div className="finderResults">
            {results.map(({ s, v }, i) => (
              <button
                className="finderItem"
                key={v.key}
                data-selected={i === active}
                aria-current={i === active ? "true" : undefined}
                onClick={() => jump(v)}
                onFocus={() => setActive(i)}
              >
                {s.cover ? (
                  <img alt="" src={s.cover} loading="lazy" />
                ) : (
                  <Music2 />
                )}
                <span>
                  <strong>{s.name}</strong>
                  <small>
                    {[s.singer || s.author, source(v.key), v.label]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <ArrowUpRight />
              </button>
            ))}
            {!results.length && (
              <p>
                {versions.length
                  ? "没有匹配的版本，试试其他关键词。"
                  : "曲库里还没有歌曲，请先在「我的曲库」添加歌曲。"}
              </p>
            )}
          </div>
          <small className="finderKeys">↑ ↓ 选择　 Enter 打开　 Esc 返回</small>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
