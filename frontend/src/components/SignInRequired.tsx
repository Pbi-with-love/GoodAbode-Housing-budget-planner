import { Link, useLocation } from "react-router-dom";
import "./SignInRequired.css";

export default function SignInRequired({ title, text }: { title: string; text: string }) {
  const location = useLocation();
  const state = { from: location.pathname + location.search + location.hash };
  return (
    <main className="sign-in-required">
      <div className="sign-in-required__card">
        <svg className="sign-in-required__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
        <h1>{title}</h1>
        <p>{text}</p>
        <div className="sign-in-required__actions">
          <Link className="sign-in-required__primary" to="/login" state={state}>Sign in</Link>
          <Link className="sign-in-required__secondary" to="/register" state={state}>Create an account</Link>
        </div>
      </div>
    </main>
  );
}
