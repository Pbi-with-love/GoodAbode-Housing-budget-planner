import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HousingOption } from "../lib/housing";
import HomeHousingCard from "./HomeHousingCard";
import "./CardPaginator.css";

type CardPaginatorProps = {
  title: string;
  viewAllHref: string;
  items: HousingOption[];
  maxItems?: number;
  onExplore: (id: string) => void;
  extraFacts?: Map<string, string>;
};

function usePageSize(): number {
  const getSize = useCallback((): number => {
    if (typeof window === "undefined") return 3;
    if (window.matchMedia("(max-width: 680px)").matches) return 1;
    if (window.matchMedia("(max-width: 1024px)").matches) return 2;
    return 3;
  }, []);

  const [pageSize, setPageSize] = useState(getSize);

  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 680px)");
    const tabletQuery = window.matchMedia("(max-width: 1024px)");

    const update = () => setPageSize(getSize());

    mobileQuery.addEventListener("change", update);
    tabletQuery.addEventListener("change", update);
    return () => {
      mobileQuery.removeEventListener("change", update);
      tabletQuery.removeEventListener("change", update);
    };
  }, [getSize]);

  return pageSize;
}

export default function CardPaginator({
  title,
  viewAllHref,
  items,
  maxItems = 9,
  onExplore,
  extraFacts,
}: CardPaginatorProps) {
  const pageSize = usePageSize();
  const [page, setPage] = useState(0);

  // Reset to page 0 when items reference changes
  const prevItemsRef = useRef(items);
  useEffect(() => {
    if (prevItemsRef.current !== items) {
      setPage(0);
      prevItemsRef.current = items;
    }
  }, [items]);

  const capped = useMemo(
    () => items.slice(0, maxItems),
    [items, maxItems],
  );

  const totalPages = Math.max(1, Math.ceil(capped.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const start = currentPage * pageSize;
  const visible = capped.slice(start, start + pageSize);

  const isFirst = currentPage === 0;
  const isLast = currentPage >= totalPages - 1;

  return (
    <section className="section">
      <div className="section__header">
        <h2 className="section__title">{title}</h2>
        <div className="section__controls">
          <a className="section__view-all" href={viewAllHref}>
            View all
          </a>
          <button
            type="button"
            className="section__nav-btn"
            disabled={isFirst}
            aria-label="Previous page"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            &larr;
          </button>
          <button
            type="button"
            className="section__nav-btn"
            disabled={isLast}
            aria-label="Next page"
            onClick={() =>
              setPage((p) => Math.min(totalPages - 1, p + 1))
            }
          >
            &rarr;
          </button>
        </div>
      </div>
      <div className="card-grid">
        {visible.map((option) => (
          <HomeHousingCard
            key={option.id}
            option={option}
            onExplore={onExplore}
            extraFact={extraFacts?.get(option.id)}
          />
        ))}
      </div>
    </section>
  );
}
