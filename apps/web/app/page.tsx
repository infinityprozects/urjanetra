import Link from "next/link";

export default function Landing() {
  return (
    <main id="main-content" className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">See where your energy goes.</h1>
          <p>Track electricity room by room, investigate unexpected demand, and preview a correction in a simulated building.</p>
          <div className="twin-orbit">
            <Link className="button button-primary" href="/setup">Get Started</Link>
            <Link className="button" href="/workspace/lab?scope=demo">Try Demo</Link>
          </div>
        </div>
      </section>
      <section className="entry-grid" aria-label="Explore Urja Netra">
        <Link href="/workspace" className="entry-panel">
          <h2>Energy Overview</h2>
          <p>Check live load, hourly demand, and estimated costs across four sector presets.</p>
        </Link>
        <Link href="/workspace/lab?scope=demo" className="entry-panel">
          <h2>Simulation Lab</h2>
          <p>Start a campus run, speed up the clock, and schedule an after-hours load.</p>
        </Link>
        <Link href="/workspace/investigations" className="entry-panel">
          <h2>Investigations</h2>
          <p>Review meter evidence, possible causes, and the simulated impact of a correction.</p>
        </Link>
      </section>
    </main>
  );
}
