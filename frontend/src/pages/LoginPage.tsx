import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Navigation from "../components/Navigation";
import "./AuthPages.css";

type LoginStatus = "idle" | "submitting" | "error";

function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<LoginStatus>("idle");
  const [errorMessage, setErrorMessage] = useState("");

  const redirectTo =
    (location.state as { from?: string } | null)?.from ?? "/";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setStatus("submitting");
    setErrorMessage("");

    try {
      await login({ email, password });
      navigate(redirectTo, { replace: true });
    } catch (error) {
      setStatus("error");
      setErrorMessage(
        error instanceof Error ? error.message : "Unable to log in.",
      );
    }
  }

  return (
    <div className="auth-page">
      <Navigation />

      <main className="auth-page__main">
        <div className="auth-card">
          <p className="eyebrow">Welcome back</p>
          <h1>Log in</h1>
          <p className="auth-card__description">
            Sign in to your GoodAbode account.
          </p>

          <form className="auth-form" aria-label="Log in" onSubmit={handleSubmit}>
            <div className="auth-form__field">
              <label htmlFor="login-email">Email</label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>

            <div className="auth-form__field">
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>

            {errorMessage && (
              <p className="auth-form__error" role="alert">
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              className="auth-form__submit"
              disabled={status === "submitting"}
            >
              {status === "submitting" ? "Logging in…" : "Log in"}
            </button>
          </form>

          <p className="auth-card__footer">
            New here? <Link to="/register">Create an account</Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export default LoginPage;
