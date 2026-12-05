import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import AuthShell, { AlertIcon, SpinnerIcon } from "../components/AuthShell";
import PasswordField from "../components/PasswordField";
import {
  mapLoginServerError,
  safeRedirectTarget,
  validateEmail,
  validatePassword,
  type LoginField,
} from "../lib/authValidation";

type LoginStatus = "idle" | "submitting" | "error";

function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<LoginField, string>>
  >({});
  const [touched, setTouched] = useState<Partial<Record<LoginField, boolean>>>(
    {},
  );
  const [status, setStatus] = useState<LoginStatus>("idle");
  const [errorMessage, setErrorMessage] = useState("");

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const isSubmitting = status === "submitting";
  const redirectTo = safeRedirectTarget(location.state, "/");

  function validateField(field: LoginField, value: string): string | null {
    return field === "email"
      ? validateEmail(value)
      : validatePassword(value, "login");
  }

  function updateFieldError(field: LoginField, value: string) {
    const message = validateField(field, value);
    setFieldErrors((prev) => {
      if (message) {
        return { ...prev, [field]: message };
      }
      if (!(field in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function handleBlur(field: LoginField, value: string) {
    setTouched((prev) => ({ ...prev, [field]: true }));
    updateFieldError(field, value);
  }

  function handleFieldChange(field: LoginField, value: string) {
    if (field === "email") setEmail(value);
    if (field === "password") setPassword(value);

    if (errorMessage) {
      setErrorMessage("");
    }
    if (touched[field] || fieldErrors[field]) {
      updateFieldError(field, value);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    const nextErrors: Partial<Record<LoginField, string>> = {};
    const emailError = validateEmail(email);
    const passwordError = validatePassword(password, "login");

    if (emailError) nextErrors.email = emailError;
    if (passwordError) nextErrors.password = passwordError;

    setTouched({ email: true, password: true });
    setFieldErrors(nextErrors);
    setErrorMessage("");

    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setStatus("submitting");

    try {
      await login({ email: email.trim(), password });
      navigate(redirectTo, { replace: true });
    } catch (error) {
      setStatus("error");
      setErrorMessage(mapLoginServerError(error));
    }
  }

  return (
    <AuthShell
      eyebrow="Welcome back"
      heading="Log in"
      headingId="login-heading"
      description="Sign in to your GoodAbode account to continue where you left off."
      brandHeadline="Pick up your home search in Finland."
      brandSummary="Access your saved apartments, monthly budget tracker, messages with landlords, or your own published listings."
      footer={
        <p>
          New here?{" "}
          <Link to="/register" state={location.state}>
            Create an account
          </Link>
        </p>
      }
    >
      <form
        className="auth-form"
        aria-label="Log in"
        noValidate
        onSubmit={handleSubmit}
      >
        <div className="auth-form__field">
          <label htmlFor="login-email">Email</label>
          <input
            ref={emailRef}
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            disabled={isSubmitting}
            aria-required="true"
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={
              fieldErrors.email ? "login-email-error" : undefined
            }
            className={
              fieldErrors.email ? "auth-input auth-input--invalid" : "auth-input"
            }
            onChange={(event) => handleFieldChange("email", event.target.value)}
            onBlur={() => handleBlur("email", email)}
          />
          {fieldErrors.email && (
            <p
              id="login-email-error"
              className="auth-field__error"
              aria-live="polite"
            >
              <AlertIcon />
              <span>{fieldErrors.email}</span>
            </p>
          )}
        </div>

        <PasswordField
          id="login-password"
          label="Password"
          value={password}
          autoComplete="current-password"
          placeholder="Enter your password"
          error={fieldErrors.password}
          disabled={isSubmitting}
          inputRef={passwordRef}
          onChange={(value) => handleFieldChange("password", value)}
          onBlur={() => handleBlur("password", password)}
        />

        {errorMessage && (
          <div className="auth-form__error" role="alert">
            <AlertIcon />
            <div className="auth-form__error-body">
              <p>{errorMessage}</p>
            </div>
          </div>
        )}

        <button
          type="submit"
          className="auth-form__submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting || undefined}
        >
          {isSubmitting && <SpinnerIcon />}
          <span>{isSubmitting ? "Logging in…" : "Log in"}</span>
        </button>
      </form>
    </AuthShell>
  );
}

export default LoginPage;
