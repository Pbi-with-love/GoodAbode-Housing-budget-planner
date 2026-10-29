import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import "./Navigation.css";

type NavigationProps = {
  transparent?: boolean;
  scrolled?: boolean;
};

function Navigation({ transparent = false, scrolled = false }: NavigationProps = {}) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  async function handleLogout() {
    await logout();
    navigate("/");
  }

  return (
    <header
      className={[
        "site-header",
        transparent && "site-header--transparent",
        transparent && scrolled && "site-header--scrolled",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Link className="group-name" to="/">
        GoodCode
      </Link>

      <nav aria-label="Main navigation">
        <NavLink to="/" end>
          Home
        </NavLink>
        <NavLink to="/explore">Explore</NavLink>
        <NavLink to="/locations">Locations</NavLink>
        <NavLink to="/housing">Housing</NavLink>
        <NavLink to="/budget">Budget</NavLink>
      </nav>

      <div className="site-header__auth">
        {user ? (
          <>
            <Link className="site-header__user" to="/account">
              {user.name}
            </Link>
            <button
              type="button"
              className="site-header__logout"
              onClick={() => {
                void handleLogout();
              }}
            >
              Log out
            </button>
          </>
        ) : (
          <>
            <Link to="/login">Log in</Link>
            <Link to="/register">Register</Link>
          </>
        )}
      </div>
    </header>
  );
}

export default Navigation;
