import type { ReactNode } from "react";
import "./concepts.css";

export default function ConceptLayout({children}:{children:ReactNode}) {
  return <div className="un-concepts">{children}</div>;
}
