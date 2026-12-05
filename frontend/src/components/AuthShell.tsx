import type { ReactNode } from "react";
import heroTampere from "../assets/hero-tampere.jpg";
import Navigation from "./Navigation";
import "../pages/AuthPages.css";

type AuthShellProps = {
  eyebrow: string;
  heading: string;
  headingId: string;
  description: string;
  brandHeadline: string;
  brandSummary: string;
  footer: ReactNode;
  children: ReactNode;
};

const BRAND_HIGHLIGHTS = [
  {
    title: "Real monthly costs upfront",
    detail: "Compare rent, utilities, and internet before you commit.",
    icon: (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 7.5A7 7 0 0 0 6 11v2a7 7 0 0 0 13 3.5" />
        <path d="M4 10h10" />
        <path d="M4 14h9" />
      </svg>
    ),
  },
  {
    title: "Built for Tampere newcomers",
    detail: "Explore neighborhoods, campus commutes, and everyday services.",
    icon: (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    ),
  },
  {
    title: "Direct tenant & landlord chat",
    detail: "Message locally, save shortlisted homes, or publish your own listing.",
    icon: (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
];

export function AlertIcon() {
  return (
    <svg
      className="auth-inline-icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

export function SpinnerIcon() {
  return (
    <svg
      className="auth-spinner"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" />
    </svg>
  );
}

function AuthShell({
  eyebrow,
  heading,
  headingId,
  description,
  brandHeadline,
  brandSummary,
  footer,
  children,
}: AuthShellProps) {
  return (
    <div className="auth-page">
      <Navigation />

      <main className="auth-page__main">
        <div className="auth-split">
          <aside className="auth-brand" aria-label="About GoodAbode">
            <img
              src={heroTampere}
              alt=""
              aria-hidden="true"
              className="auth-brand__photo"
            />
            <div className="auth-brand__scrim" aria-hidden="true" />

            <div className="auth-brand__content">
              <div className="auth-brand__top">
                <span className="auth-brand__badge">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 10.5 12 3l9 7.5" />
                    <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
                  </svg>
                  GoodAbode · Finland
                </span>

                <h2 className="auth-brand__headline">{brandHeadline}</h2>
                <p className="auth-brand__summary">{brandSummary}</p>
              </div>

              <ul className="auth-brand__points">
                {BRAND_HIGHLIGHTS.map((item) => (
                  <li key={item.title} className="auth-brand__point">
                    <span className="auth-brand__point-icon">{item.icon}</span>
                    <span className="auth-brand__point-text">
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <section className="auth-card" aria-labelledby={headingId}>
            <div className="auth-card__header">
              <p className="auth-card__eyebrow">{eyebrow}</p>
              <h1 id={headingId}>{heading}</h1>
              <p className="auth-card__description">{description}</p>
            </div>

            {children}

            <div className="auth-card__footer">{footer}</div>
          </section>
        </div>
      </main>
    </div>
  );
}

export default AuthShell;
