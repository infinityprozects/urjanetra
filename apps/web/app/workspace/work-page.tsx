"use client";
import { type ReactNode } from "react";
import WorkspaceNav from "./workspace-nav";
import { useAccount } from "../auth/account";
import layout from "./overview.module.css";
import "./work-pages.css";
import "./intelligence-twin.css";

export default function WorkPage({ children, demo = false }: { children: ReactNode; demo?: boolean }) {
  const {session} = useAccount();
  return <div className={`earth work-page ${layout.workspace}`}>
    <WorkspaceNav source={session && !demo ? "site" : "session"} owner={false} signedIn={!!session}/>
    <div className="work-body">{children}</div>
  </div>;
}
