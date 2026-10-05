import { Link } from "react-router-dom";
import Navigation from "../components/Navigation";
import "./LandingPage.css";

function LandingPage() {
  return (
    <div className="landing-page">
      <Navigation />
      <main>
        <section className="hero">
          <div className="hero-content">
            <p className="hero-label">Plan before you move</p>
            <h1>Find housing that fits your budget</h1>
            <p className="hero-description">
              Compare your monthly housing costs with the budget you set.
            </p>
            <div className="hero-actions">
              <Link className="primary-action" to="/explore">
                Start exploring
              </Link>
              <a className="secondary-action" href="#how-it-works">
                How it works
              </a>
            </div>
          </div>
        </section>

        <section className="steps" id="how-it-works">
          <div className="section-heading">
            <p className="section-label">how it works</p>
            <h2>A clearer view of your housing costs</h2>
            <p>Include rent, utilities, and internet expenses</p>
          </div>
          <ol className="step-list">
            <li>
              <span>01</span>
              <h3>Set your budget</h3>
            </li>
            <li>
              <span>02</span>
              <h3>Add housing costs</h3>
            </li>
            <li>
              <span>03</span>
              <h3>Check affordability</h3>
            </li>
          </ol>
          <div className="steps-cta">
            <Link className="primary-action" to="/explore">
              Start exploring
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
export default LandingPage;
