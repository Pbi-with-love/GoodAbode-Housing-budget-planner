import { Link } from "react-router-dom";
function LandingPage() {
  return (
    <main>
      <h1>Find housing that fits your budget</h1>
      <p>Compare your monthly housing costs with the budget you set.</p>
      <Link to="/explore">Start exploring</Link>
    </main>
  );
}
export default LandingPage;
