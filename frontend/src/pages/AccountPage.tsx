import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Navigation from "../components/Navigation";
import "./AccountPage.css";

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function AccountPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/");
  }

  if (!user) {
    return (
      <div className="account-page">
        <Navigation />

        <main className="account-page__main">
          <div className="account-card">
            <p className="eyebrow">Account</p>
            <h1>You are not signed in</h1>
            <p className="account-card__description">
              Log in to view your account details.
            </p>
            <Link className="account-card__link" to="/login">
              Log in
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="account-page">
      <Navigation />

      <main className="account-page__main">
        <div className="account-card">
          <p className="eyebrow">Account</p>
          <h1>Your account</h1>

          <dl className="account-details">
            <div>
              <dt>Name</dt>
              <dd>{user.name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt>Member since</dt>
              <dd>{formatDate(user.created_at)}</dd>
            </div>
          </dl>

          <button
            type="button"
            className="account-card__logout"
            onClick={() => {
              void handleLogout();
            }}
          >
            Log out
          </button>
        </div>
      </main>
    </div>
  );
}

export default AccountPage;
