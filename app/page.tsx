"use client";

import dynamic from "next/dynamic";

// The library, audio engine and extension bridge belong to this browser.
const ClientApp = dynamic(() => import("@/client/main"), { ssr: false });

export default function Home() {
  return <ClientApp />;
}
