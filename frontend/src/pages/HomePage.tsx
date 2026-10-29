import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import CardPaginator from "../components/CardPaginator";
import CtaBanner from "../components/CtaBanner";
import Hero from "../components/Hero";
import Navigation from "../components/Navigation";
import type { Budget } from "../lib/budget";
import type { HousingOption } from "../lib/housing";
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
            setBudget(b);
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
      .map((option) => {
        const remaining = budget.amount - option.total;
        return remaining >= 0
          ? { ...option, status: "within" as const, remaining }
          : null;
      })
      .filter((o): o is WithinBudgetOption => o !== null)
      .sort((a, b) => b.remaining - a.remaining)
      .slice(0, 9);
  }, [options, budget]);

  return (
    <div className="home-page">
      <Navigation transparent scrolled={scrolled} />

      <main>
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
          <CardPaginator
            title="New in Tampere"
            viewAllHref="/explore"
            items={newInTampere}
            onExplore={handleExplore}
          />
        )}

        {!loading && budgetChecked && (
          !session ? (
            <section className="section">
              <CtaBanner
                title="See what fits your budget"
                text="Set your monthly budget and we\u2019ll show you homes that match."
                buttonLabel="Sign up to get started"
                buttonHref="/register"
              />
            </section>
          ) : !budget ? (
            <section className="section">
              <CtaBanner
                title="See what fits your budget"
                text="Set your monthly budget and we\u2019ll show you homes that match."
                buttonLabel="Set your budget"
                buttonHref="/budget"
              />
            </section>
          ) : withinBudgetOptions.length > 0 ? (
            <CardPaginator
              title="Within your budget"
              viewAllHref="/explore"
              items={withinBudgetOptions}
              onExplore={handleExplore}
            />
          ) : (
            <section className="section">
              <p className="home-page__empty">
                No homes within your budget yet. Try adjusting your budget.
              </p>
            </section>
          )
        )}

        <section
          className="how-it-works"
          aria-labelledby="how-it-works-title"
        >
          <h2 className="how-it-works__title" id="how-it-works-title">
            How GoodCode works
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
