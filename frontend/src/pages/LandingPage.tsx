import { useState, type SubmitEventHandler } from "react";
import { useNavigate } from "react-router-dom";
import HousingSearchBar from "../components/HousingSearchBar";
import Navigation from "../components/Navigation";
import { destinations } from "../data/destinations";
import { TAMPERE_PLACES } from "../data/tamperePlaces";
import "./LandingPage.css";

function LandingPage() {
  const navigate = useNavigate();

  const [location, setLocation] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [budget, setBudget] = useState("");
  const [minimumBedrooms, setMinimumBedrooms] = useState("");

  const handleSearch: SubmitEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();

    const search = new URLSearchParams();

    if (location.trim()) {
      search.set("location", location.trim());
    }

    if (destinationId) {
      search.set("destination", destinationId);
    }

    const query = search.toString();

    navigate(query ? `/explore?${query}` : "/explore");
  };

  return (
    <div className="landing-page">
      <Navigation />

      <main>
        <section className="landing-hero">
          <div className="landing-hero__content">
            <p className="eyebrow">Plan before you move</p>

            <h1>Find housing that fits your housing budget</h1>

            <p className="landing-hero__description">
              Compare rent, utilities and internet against your monthly housing
              budget. Food, transport and moving costs are excluded.
            </p>

            <HousingSearchBar
              location={location}
              destinationId={destinationId}
              budget={budget}
              minimumBedrooms={minimumBedrooms}
              destinations={destinations}
              placeSuggestions={TAMPERE_PLACES}
              showBudget={false}
              showBedrooms={false}
              submitLabel="Compare"
              onLocationChange={setLocation}
              onDestinationChange={setDestinationId}
              onBudgetChange={setBudget}
              onMinimumBedroomsChange={setMinimumBedrooms}
              onSubmit={handleSearch}
            />
          </div>
        </section>

        <section
          className="comparison-steps"
          id="how-it-works"
          aria-labelledby="comparison-steps-title"
        >
          <div className="section-heading">
            <p className="eyebrow">How it works</p>
            <h2 id="comparison-steps-title">
              See the costs behind each housing option
            </h2>
          </div>

          <ol className="step-list">
            <li>
              <span aria-hidden="true">01</span>
              <h3>Choose a location</h3>
              <p>Search by neighbourhood or housing address.</p>
            </li>

            <li>
              <span aria-hidden="true">02</span>
              <h3>Set a housing budget</h3>
              <p>Save the amount available for rent, utilities and internet.</p>
            </li>

            <li>
              <span aria-hidden="true">03</span>
              <h3>Compare monthly costs</h3>
              <p>Review rent, utilities, internet, and housing totals.</p>
            </li>
          </ol>
        </section>
      </main>
    </div>
  );
}

export default LandingPage;
