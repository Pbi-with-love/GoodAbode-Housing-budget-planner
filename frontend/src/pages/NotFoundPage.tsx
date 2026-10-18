import { Link } from "react-router-dom";
import Navigation from "../components/Navigation";

function NotFoundPage() {
  return (
    <div className="not-found">
      <Navigation />
      <main>
        <p className="eyebrow">404</p>
        <h1>This page does not exist</h1>
        <p>
          The address may be mistyped, or the page may have moved. Head back to
          the planner to keep going.
        </p>
        <Link className="primary-action" to="/">
          Back to home
        </Link>
      </main>
    </div>
  );
}

export default NotFoundPage;
