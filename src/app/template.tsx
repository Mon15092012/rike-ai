import type { ReactNode } from "react";

// Remounts on route change, so every page slides in smoothly.
export default function Template({ children }: { children: ReactNode }) {
  return <div className="rike-page-enter h-full">{children}</div>;
}
