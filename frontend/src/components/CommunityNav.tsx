import { Link, NavLink, useLocation } from "react-router-dom";
import Navigation from "./Navigation";
import "./CommunityNav.css";

export function CommunitySubNav() {
  return (
    <nav className="community-subnav" aria-label="Community sections">
      <NavLink to="/community" end>
        General feed
      </NavLink>
      <NavLink to="/community/groups">Groups</NavLink>
      <NavLink to="/community/my-groups">My groups</NavLink>
      <NavLink to="/community/my-posts">My posts</NavLink>
    </nav>
  );
}

export function CommunitySignedOutView({
  heading = "Community",
  message = "Sign in to join groups, share posts, and take part in community discussions.",
}: {
  heading?: string;
  message?: string;
}) {
  const location = useLocation();
  const from = `${location.pathname}${location.search}`;
  return (
    <div className="community-page">
      <Navigation />
      <main className="community-main community-signed-out">
        <h1>{heading}</h1>
        <p>{message}</p>
        <Link className="community-btn community-btn--primary" to="/login" state={{ from }}>
          Sign in
        </Link>
      </main>
    </div>
  );
}
