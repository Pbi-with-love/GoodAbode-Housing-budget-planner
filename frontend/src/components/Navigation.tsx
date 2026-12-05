import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { userRole } from "../lib/auth";
import { useAuth } from "../auth/AuthContext";
import "./Navigation.css";
import MessageUnreadBadge from "./MessageUnreadBadge";

type NavigationProps = {
  transparent?: boolean;
  scrolled?: boolean;
};

function Navigation({ transparent = false, scrolled = false }: NavigationProps = {}) {
  const navigate = useNavigate();
  const { user, session, logout } = useAuth();
  const [hidden, setHidden] = useState(false);
  const lastScrollY = useRef(0);

  useEffect(() => {
    function handleScroll() {
      const currentY = window.scrollY;
      const goingDown = currentY > lastScrollY.current;
      const pastThreshold = currentY > 80;

      setHidden(goingDown && pastThreshold);
      lastScrollY.current = currentY;
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  async function handleLogout() {
    await logout();
    navigate("/");
  }

  const classes = [
    "site-header",
    transparent ? "site-header--transparent" : "site-header--fixed",
    transparent && scrolled && "site-header--scrolled",
    hidden && "site-header--hidden",
  ]
    .filter(Boolean)
    .join(" ");

  const role = userRole(user);
  const showHousingLink =
    user !== null && (role === "landlord" || role === "admin");

  return (
    <header className={classes}>
      <Link className="group-name" to="/">
        GoodAbode
      </Link>

      <nav aria-label="Main navigation">
        <NavLink to="/" end>
          Home
        </NavLink>
        <NavLink to="/explore">Explore</NavLink>
        <NavLink to="/homes">All homes</NavLink>
        {showHousingLink && <NavLink to="/housing">Housing</NavLink>}
        <NavLink to="/community">Community</NavLink>
        {user && <NavLink to="/messages" className="nav-messages-link"><span>Messages</span>{session && <MessageUnreadBadge key={session.access_token} session={session} />}</NavLink>}
        <NavLink to="/assistant">AI assistant</NavLink>
        {role === "admin" && <NavLink to="/admin">Admin</NavLink>}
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
