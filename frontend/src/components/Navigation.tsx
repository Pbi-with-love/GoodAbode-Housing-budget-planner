import { Link, NavLink } from "react-router-dom";
import "./Navigation.css";
function Navigation() {
  return (
    <header className="site-header">
      <Link className="group-name" to="/">
        GoodCode
      </Link>
      <nav aria-label="Main navigation">
        <NavLink to="/" end>
          Home
        </NavLink>
        <NavLink to="/explore">Explore</NavLink>
      </nav>
    </header>
  );
}

export default Navigation;
