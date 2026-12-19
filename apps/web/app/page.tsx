import Link from "next/link";
import styles from "./landing.module.css";

const sectors = [
  ["Residential", "residential"],
  ["Education", "education"],
  ["Manufacturing", "industrial"],
  ["Office", "commercial"],
] as const;

export default function Landing() {
  return (
    <div className={styles.landing}>
      <div className={styles.stage}>
        <header className={styles.header}>
          <Link className={styles.wordmark} href="/" aria-label="Urja Netra home">
            <span className={styles.symbol} aria-hidden="true" />Urja Netra
          </Link>
          <span className={styles.rule} aria-hidden="true" />
          <nav aria-label="Main navigation">
            <Link href="/workspace">Platform</Link>
            <Link href="/auth" className={styles.signIn}>Sign in</Link>
          </nav>
        </header>
        <main id="main-content" className={styles.main}>
          <img className={styles.model} src="/earth-circuit/campus-model.webp"
            width="1280" height="594" fetchPriority="high"
            alt="Architectural model of a home, school, factory and office linked by orange energy paths." />
          <div className={styles.intro}>
            <h1><span>Energy in</span><span>perspective.</span></h1>
            <p>Understand where power goes. Decide what changes.</p>
            <div className={styles.actions}>
              <Link className={styles.primary} href="/setup">Get started</Link>
              <Link className={styles.demo} href="/workspace/lab?scope=demo">Try demo</Link>
            </div>
          </div>
          <nav aria-label="Explore sector simulations" className={styles.sectors}>
            {sectors.map(([label, source]) => <Link key={source} href={`/workspace/twin?view=live&source=${source}`}>{label}</Link>)}
          </nav>
        </main>
      </div>
    </div>
  );
}
