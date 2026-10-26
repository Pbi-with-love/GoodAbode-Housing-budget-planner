import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Navigation from "../components/Navigation";
import "./AuthPages.css";

type RegisterStatus = "idle" | "submitting" | "error";

function RegisterPage() {
  const navigate = useNavigate();
  const { register } = useAuth();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<RegisterStatus>("idle");
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setStatus("submitting");
    setErrorMessage("");

    try {
      await register({ name, email, password });
      navigate("/", { replace: true });
    } catch (error) {
      setStatus("error");
      setErrorMessage(
        error instanceof Error ? error.message : "Unable to register.",
      );
    }
  }

  return (
    <div className="auth-page">
      <Navigation />

      <main className="auth-page__main">
        <div className="auth-card">
          <p className="eyebrow">Get started</p>
          <h1>Create an account</h1>
          <p className="auth-card__description">
            Sign up to save locations and compare housing.
          </p>

          <form
            className="auth-form"
            aria-label="Create an account"
            onSubmit={handleSubmit}
          >
            <div className="auth-form__field">
              <label htmlFor="register-name">Name</label>
              <input
                id="register-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            <div className="auth-form__field">
              <label htmlFor="register-email">Email</label>
              <input
                id="register-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>

            <div className="auth-form__field">
              <label htmlFor="register-password">Password</label>
              <input
                id="register-password"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={8}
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
              {status === "submitting" ? "Creating account…" : "Create account"}
            </button>
          </form>

          <p className="auth-card__footer">
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export default RegisterPage;
