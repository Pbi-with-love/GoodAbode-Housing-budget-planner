import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import PageErrorBoundary from "./components/PageErrorBoundary";
import LandingPage from "./pages/LandingPage";
import NotFoundPage from "./pages/NotFoundPage";

// The explorer pulls in Leaflet, which the landing page never needs.
const ExplorePage = lazy(() => import("./pages/ExplorePage"));

function App() {
  return (
    <PageErrorBoundary>
      <Suspense
        fallback={
          <p className="route-loading" role="status">
            Loading…
          </p>
        }
      >
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </PageErrorBoundary>
  );
}

export default App;
