import { NavLink } from "react-router-dom";
import Navigation from "./Navigation";
import SignInRequired from "./SignInRequired";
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

export function CommunitySignedOutView({ heading }: { heading: string }) {
  return (
    <div className="community-page">
      <Navigation />
      <SignInRequired title={heading} text="Sign in to join groups, share posts, and take part in community discussions." />
    </div>
  );
}
