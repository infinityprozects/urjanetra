import Link from "next/link";

export default function Brand({ className = "" }: { className?: string }) {
  return (
    <Link className={`earth-brand ${className}`} href="/" aria-label="Urja Netra home">
      <span>URJA<span lang="hi">नेत्र</span></span>
    </Link>
  );
}
