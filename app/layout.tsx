import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@/styles/interaction.css";
import "@/styles/theme.css";

export const metadata: Metadata = { title: "うたノート · 日语练歌手帐" };
export const viewport: Viewport = {
  themeColor: "#09151f",
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body style={{ margin: 0, backgroundColor: "var(--background)" }}>
        {children}
      </body>
    </html>
  );
}
