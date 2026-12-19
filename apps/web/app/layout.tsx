import type { ReactNode } from "react";
import SiteHeader from "./site-header";
import "./style.css";
import "./earth.css";

export const metadata = { title: "Urja Netra" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en-IN"><body><SiteHeader />{children}</body></html>;
}
