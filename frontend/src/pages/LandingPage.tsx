import { useEffect, useRef, useState } from "react";
import Hero from "../components/Hero";
import Navigation from "../components/Navigation";
import "./LandingPage.css";

function LandingPage() {
  const heroRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;

    const observer = new IntersectionObserver(
      ([entry]) => setScrolled(!entry.isIntersecting),
      { threshold: 0 },
    );

    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="landing-page">
      <Navigation transparent scrolled={scrolled} />

      <main>
        <Hero ref={heroRef} />

        <section
          className="comparison-steps"
          id="how-it-works"
          aria-labelledby="comparison-steps-title"
        >
          <div className="section-heading">
            <p className="eyebrow">How it works</p>
            <h2 id="comparison-steps-title">
              See the costs behind each housing option
            </h2>
          </div>

          <ol className="step-list">
            <li>
              <span aria-hidden="true">01</span>
              <h3>Choose a location</h3>
              <p>Search by neighbourhood or housing address.</p>
            </li>

            <li>
              <span aria-hidden="true">02</span>
              <h3>Add your destination</h3>
              <p>Select the campus or place you regularly travel to.</p>
            </li>

            <li>
              <span aria-hidden="true">03</span>
              <h3>Compare monthly costs</h3>
              <p>Review rent, utilities, internet, and housing totals.</p>
            </li>
          </ol>
        </section>
      </main>
    </div>
  );
}

export default LandingPage;
