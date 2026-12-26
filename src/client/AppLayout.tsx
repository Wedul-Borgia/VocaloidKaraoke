import { SongFinder } from "@/components/SongFinder";
import type { VersionRef, Version } from "@/domain/types";
import { SettingsButton } from "../features/settings/Settings";
import type { ReactNode } from "react";
import { useSelectionTrack } from "../components/selection";
import { AudioLines, House, Library, BookOpen, BookMarked } from "lucide-react";
import "../styles/layout.css";

const pages = [
  { title: "首页", Icon: House },
  { title: "我的曲库", Icon: Library },
  { title: "练习手帐", Icon: BookOpen },
  { title: "生词本", Icon: BookMarked },
] as const;

export function AppHeader({
  page,
  go,
  versions,
  enter,
}: {
  page: number;
  versions: VersionRef[];
  enter: (v: Version) => void;
  go: (page: number) => void;
}) {
  const nav = useSelectionTrack<HTMLElement>(page);
  return (
    <header className="siteHeader">
      <div className="wrap bar">
        <button className="logo" onClick={() => go(0)}>
          <AudioLines />
          うたノート
        </button>
        <nav ref={nav} aria-label="主导航">
          {pages.map(({ title, Icon }, i) => (
            <button
              key={title}
              aria-current={page === i ? "page" : undefined}
              onClick={() => go(i)}
            >
              <Icon />
              {title}
            </button>
          ))}
        </nav>
        <div className="headerActions">
          <SongFinder versions={versions} enter={enter} />
          <SettingsButton />
        </div>
      </div>
    </header>
  );
}

export function PageHeading({
  page,
  children,
}: {
  page: 1 | 2 | 3;
  children?: ReactNode;
}) {
  const { title, Icon } = pages[page];
  return (
    <div className="row pageHeading">
      <h2>
        <Icon />
        {title}
      </h2>
      {children}
    </div>
  );
}
