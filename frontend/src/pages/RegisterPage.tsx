import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import AuthShell, { AlertIcon, SpinnerIcon } from "../components/AuthShell";
import PasswordField from "../components/PasswordField";
import { parseRegisterRole, userRole, type RegisterRole } from "../lib/auth";
import {
  mapRegisterServerError,
  safeRedirectTarget,
  validateEmail,
  validateName,
  validatePassword,
  type RegisterField,
  type ServerAuthError,
} from "../lib/authValidation";

type RegisterStatus = "idle" | "submitting" | "error";

type RoleOption = {
  value: RegisterRole;
  title: string;
  description: string;
  icon: ReactNode;
};

const ROLE_OPTIONS: RoleOption[] = [
  {
    value: "tenant",
    title: "I'm looking for a home",
    description:
      "Search listings, save favorites, track your budget, and message landlords.",
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
        <path d="M9.5 21v-6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6" />
      </svg>
    ),
  },
  {
    value: "landlord",
    title: "I'm renting out a home",
    description:
      "Publish listings with photos, manage availability, and answer tenants.",
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="7.5" cy="15.5" r="4.5" />
        <path d="m10.8 12.2 8.7-8.7" />
        <path d="m16 7 3 3" />
        <path d="m19 4 2 2" />
      </svg>
    ),
  },
];

function CheckIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { register } = useAuth();

  const roleParam = searchParams.get("role");
  const [lastRoleParam, setLastRoleParam] = useState(roleParam);
  const [role, setRole] = useState<RegisterRole>(() =>
    parseRegisterRole(roleParam),
  );

  if (roleParam !== lastRoleParam) {
    setLastRoleParam(roleParam);
    setRole(parseRegisterRole(roleParam));
  }

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<RegisterField, string>>
  >({});
  const [touched, setTouched] = useState<Partial<Record<RegisterField, boolean>>>(
    {},
  );
  const [status, setStatus] = useState<RegisterStatus>("idle");
  const [serverError, setServerError] = useState<ServerAuthError | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const isSubmitting = status === "submitting";
  const tenantRedirect = safeRedirectTarget(location.state, "/explore");

  function validateField(field: RegisterField, value: string): string | null {
    switch (field) {
      case "name":
        return validateName(value);
      case "email":
        return validateEmail(value);
      case "password":
        return validatePassword(value, "register");
    }
  }

  function updateFieldError(field: RegisterField, value: string) {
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

  function handleBlur(field: RegisterField, value: string) {
    setTouched((prev) => ({ ...prev, [field]: true }));
    updateFieldError(field, value);
  }

  function handleFieldChange(field: RegisterField, value: string) {
    if (field === "name") setName(value);
    if (field === "email") setEmail(value);
    if (field === "password") setPassword(value);

    if (serverError) {
      setServerError(null);
    }
    if (touched[field] || fieldErrors[field]) {
      updateFieldError(field, value);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    const nextErrors: Partial<Record<RegisterField, string>> = {};
    const nameError = validateName(name);
    const emailError = validateEmail(email);
    const passwordError = validatePassword(password, "register");

    if (nameError) nextErrors.name = nameError;
    if (emailError) nextErrors.email = emailError;
    if (passwordError) nextErrors.password = passwordError;

    setTouched({ name: true, email: true, password: true });
    setFieldErrors(nextErrors);
    setServerError(null);

    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.name) {
        nameRef.current?.focus();
      } else if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setStatus("submitting");

    try {
      const createdSession = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      });
      const resolvedRole = createdSession?.user
        ? userRole(createdSession.user)
        : role;
      const target =
        resolvedRole === "landlord" ? "/housing" : tenantRedirect;
      navigate(target, { replace: true });
    } catch (error) {
      const mapped = mapRegisterServerError(error);
      setStatus("error");
      setServerError(mapped);
      if (mapped.field) {
        setFieldErrors((prev) => ({ ...prev, [mapped.field!]: mapped.message }));
        if (mapped.field === "name") nameRef.current?.focus();
        if (mapped.field === "email") emailRef.current?.focus();
        if (mapped.field === "password") passwordRef.current?.focus();
      }
    }
  }

  return (
    <AuthShell
      eyebrow="Get started"
      heading="Create an account"
      headingId="register-heading"
      description="Choose how you plan to use GoodAbode, then set up your details."
      brandHeadline="Renting in Finland, without the guesswork."
      brandSummary="Designed for students, newcomers, and local landlords across Tampere. See real housing costs clearly and connect directly."
      footer={
        <p>
          Already have an account?{" "}
          <Link to="/login" state={location.state}>
            Log in
          </Link>
        </p>
      }
    >
      <form
        className="auth-form"
        aria-label="Create an account"
        noValidate
        onSubmit={handleSubmit}
      >
        <fieldset className="auth-role-group" disabled={isSubmitting}>
          <legend className="auth-role-group__legend">
            How will you use GoodAbode?
          </legend>
          <div className="auth-role-cards">
            {ROLE_OPTIONS.map((option) => {
              const selected = role === option.value;
              return (
                <label
                  key={option.value}
                  className={`auth-role-card${selected ? " auth-role-card--selected" : ""}`}
                >
                  <input
                    type="radio"
                    name="role"
                    value={option.value}
                    checked={selected}
                    onChange={() => setRole(option.value)}
                    className="auth-role-card__input visually-hidden"
                  />
                  <span className="auth-role-card__top">
                    <span className="auth-role-card__icon" aria-hidden="true">
                      {option.icon}
                    </span>
                    <span
                      className="auth-role-card__indicator"
                      aria-hidden="true"
                    >
                      {selected && <CheckIcon />}
                    </span>
                  </span>
                  <span className="auth-role-card__title">{option.title}</span>
                  <span className="auth-role-card__desc">
                    {option.description}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="auth-form__field">
          <label htmlFor="register-name">Name</label>
          <input
            ref={nameRef}
            id="register-name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Aino Virtanen"
            value={name}
            disabled={isSubmitting}
            aria-required="true"
            aria-invalid={fieldErrors.name ? true : undefined}
            aria-describedby={fieldErrors.name ? "register-name-error" : undefined}
            className={
              fieldErrors.name ? "auth-input auth-input--invalid" : "auth-input"
            }
            onChange={(event) => handleFieldChange("name", event.target.value)}
            onBlur={() => handleBlur("name", name)}
          />
          {fieldErrors.name && (
            <p
              id="register-name-error"
              className="auth-field__error"
              aria-live="polite"
            >
              <AlertIcon />
              <span>{fieldErrors.name}</span>
            </p>
          )}
        </div>

        <div className="auth-form__field">
          <label htmlFor="register-email">Email</label>
          <input
            ref={emailRef}
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            disabled={isSubmitting}
            aria-required="true"
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={
              fieldErrors.email ? "register-email-error" : undefined
            }
            className={
              fieldErrors.email ? "auth-input auth-input--invalid" : "auth-input"
            }
            onChange={(event) => handleFieldChange("email", event.target.value)}
            onBlur={() => handleBlur("email", email)}
          />
          {fieldErrors.email && (
            <p
              id="register-email-error"
              className="auth-field__error"
              aria-live="polite"
            >
              <AlertIcon />
              <span>{fieldErrors.email}</span>
            </p>
          )}
        </div>

        <PasswordField
          id="register-password"
          label="Password"
          value={password}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          hint="Use 8 to 128 characters."
          error={fieldErrors.password}
          disabled={isSubmitting}
          inputRef={passwordRef}
          onChange={(value) => handleFieldChange("password", value)}
          onBlur={() => handleBlur("password", password)}
        />

        {serverError && (
          <div className="auth-form__error" role="alert">
            <AlertIcon />
            <div className="auth-form__error-body">
              <p>{serverError.message}</p>
              {serverError.isEmailConflict && (
                <p className="auth-form__error-action">
                  Already registered?{" "}
                  <Link to="/login" state={location.state}>
                    Log in instead
                  </Link>
                </p>
              )}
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
          <span>{isSubmitting ? "Creating account…" : "Create account"}</span>
        </button>
      </form>
    </AuthShell>
  );
}

export default RegisterPage;
