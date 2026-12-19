"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const pages = [
  { href: "/auth", label: "Account" },
  { href: "/", label: "Home" },
  { href: "/workspace", label: "Overview" },
  { href: "/workspace/lab", label: "Simulation Lab" },
  { href: "/workspace/investigations", label: "Investigations" },
  { href: "/workspace/optimization", label: "Optimization" },
  { href: "/workspace/twin", label: "3D Digital Twin" },
  { href: "/workspace/intelligence", label: "Energy Intelligence" },
  { href: "/workspace/billing", label: "Billing & Reports" },
  { href: "/workspace/settings", label: "Settings" },
];

export default function SiteHeader() {
  const pathname = usePathname();
  if (["/", "/auth", "/setup", "/workspace", "/workspace/settings", "/workspace/lab", "/workspace/billing", "/workspace/twin", "/workspace/intelligence", "/workspace/investigations", "/workspace/optimization"].includes(pathname)) return <a className="skip-link" href="#main-content">Skip to content</a>;

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link className="wordmark" href="/">Urja <span>Netra</span></Link>
          <nav className="site-nav" aria-label="Main navigation">
            {pages.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
    </>
  );
}
