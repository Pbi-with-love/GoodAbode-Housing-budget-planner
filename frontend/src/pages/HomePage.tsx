import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import CardPaginator from "../components/CardPaginator";
import CtaBanner from "../components/CtaBanner";
import Hero from "../components/Hero";
import Navigation from "../components/Navigation";
import { BUDGET_SETTINGS_PATH, hasUsableBudget, type Budget } from "../lib/budget";
import { money, type HousingOption } from "../lib/housing";
import { fetchBudget } from "../services/budgetService";
import { listHousingOptions } from "../services/housingService";
import "./HomePage.css";

type WithinBudgetOption = HousingOption & {
  remaining: number;
};

function HomePage() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const heroRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [options, setOptions] = useState<HousingOption[]>([]);
  const [budget, setBudget] = useState<Budget | null>(null);
  const [budgetChecked, setBudgetChecked] = useState(false);
  const [loading, setLoading] = useState(true);

  const mainRef = useRef<HTMLElement>(null);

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

  /* Section entrance observer: adds .visible once when a .home-section enters viewport */
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;

    const sections = main.querySelectorAll<HTMLElement>(".home-section");
    if (sections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.1 },
    );

    for (const section of sections) {
      observer.observe(section);
    }

    return () => observer.disconnect();
  });

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoading(true);
      try {
        const result = await listHousingOptions();
        if (!cancelled) {
          setOptions(result);
        }

        if (session) {
          const b = await fetchBudget(session);
          if (!cancelled) {
            setBudget(hasUsableBudget(b) ? b : null);
            setBudgetChecked(true);
          }
        } else {
          if (!cancelled) {
            setBudget(null);
            setBudgetChecked(true);
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchData();
    return () => {
      cancelled = true;
    };
  }, [session]);

  const handleExplore = useCallback(
    (id: string) => {
      navigate(`/explore?housing_id=${encodeURIComponent(id)}`);
    },
    [navigate],
  );

  const newInTampere = options.slice(0, 9);

  const withinBudgetOptions = useMemo<WithinBudgetOption[]>(() => {
    if (!budget) return [];
    return options
      .filter((option) => budget.amount - option.total >= 0)
      .map((option): WithinBudgetOption => ({
        ...option,
        budget_status: "within" as const,
        remaining: budget.amount - option.total,
      }))
      .sort((a, b) => b.remaining - a.remaining)
      .slice(0, 9);
  }, [options, budget]);

  const bestValue = useMemo(() => {
    if (options.length === 0) return [];
    return [...options]
      .filter((o) => o.size_m2 > 0)
      .sort((a, b) => a.total / a.size_m2 - b.total / b.size_m2)
      .slice(0, 9);
  }, [options]);

  const bestValueExtraFacts = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of bestValue) {
      map.set(o.id, `${money(o.total / o.size_m2)}/m²`);
    }
    return map;
  }, [bestValue]);

  return (
    <div className="home-page">
      <Navigation transparent scrolled={scrolled} />

      <main ref={mainRef}>
        <Hero ref={heroRef} />

        {loading ? (
          <p className="home-page__loading" role="status">
            Loading&hellip;
          </p>
        ) : newInTampere.length === 0 ? (
          <p className="home-page__empty">
            No listings yet. Check back soon.
          </p>
        ) : (
          <div className="home-section">
            <CardPaginator
              title="New in Tampere"
              viewAllHref="/explore"
              items={newInTampere}
              onExplore={handleExplore}
            />
          </div>
        )}

        {!loading && budgetChecked && (
          !session ? (
            <div className="home-section">
              <CtaBanner
                title="See what fits your budget"
                text="Set your monthly budget and we'll show you homes that match."
                buttonLabel="Sign up to get started"
                buttonHref="/register"
              />
            </div>
          ) : !budget ? (
            <div className="home-section">
              <CtaBanner
                title="See what fits your budget"
                text="Set your monthly budget and we'll show you homes that match."
                buttonLabel="Set your budget"
                buttonHref={BUDGET_SETTINGS_PATH}
              />
            </div>
          ) : withinBudgetOptions.length > 0 ? (
            <div className="home-section">
              <CardPaginator
                title="Within your budget"
                viewAllHref="/explore"
                items={withinBudgetOptions}
                onExplore={handleExplore}
              />
            </div>
          ) : (
            <div className="home-section">
              <p className="home-page__empty">
                No homes within your budget yet. <Link className="home-budget-link" to={BUDGET_SETTINGS_PATH}>Try adjusting your budget.</Link>
              </p>
            </div>
          )
        )}

        {!loading && bestValue.length > 0 && (
          <div className="home-section">
            <CardPaginator
              title="Best value"
              viewAllHref="/explore"
              items={bestValue}
              onExplore={handleExplore}
              extraFacts={bestValueExtraFacts}
            />
          </div>
        )}

        <section
          className="how-it-works home-section"
          aria-labelledby="how-it-works-title"
        >
          <h2 className="how-it-works__title" id="how-it-works-title">
            How GoodAbode works
          </h2>
          <ol className="steps">
            <li className="step">
              <div className="step__icon" aria-hidden="true" />
              <h3 className="step__heading">Set your budget</h3>
              <p className="step__text">
                Tell us what you can spend each month, including rent,
                utilities, and internet.
              </p>
            </li>
            <li className="step">
              <div className="step__icon" aria-hidden="true" />
              <h3 className="step__heading">Explore homes</h3>
              <p className="step__text">
                Browse housing options on a map, filtered by area, type, and
                price.
              </p>
            </li>
            <li className="step">
              <div className="step__icon" aria-hidden="true" />
              <h3 className="step__heading">Compare costs</h3>
              <p className="step__text">
                See the real monthly total for each home and how it fits your
                budget.
              </p>
            </li>
          </ol>
        </section>
      </main>
    </div>
  );
}

export default HomePage;
