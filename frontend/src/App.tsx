import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthProvider";
import { FavoritesProvider } from "./favorites/FavoritesProvider";
import PageErrorBoundary from "./components/PageErrorBoundary";
import ScrollToTop from "./components/ScrollToTop";
import AccountPage from "./pages/AccountPage";
import BudgetPage from "./pages/BudgetPage";
import HousingPage from "./pages/HousingPage";
import HomePage from "./pages/HomePage";
import LocationsPage from "./pages/LocationsPage";
import LoginPage from "./pages/LoginPage";
import NotFoundPage from "./pages/NotFoundPage";
import RegisterPage from "./pages/RegisterPage";

// The explorer pulls in MapLibre, which the landing page never needs.
const ExplorePage = lazy(() => import("./pages/ExplorePage"));

function App() {
  return (
    <AuthProvider>
      <FavoritesProvider>
        <ScrollToTop />
        <PageErrorBoundary>
          <Suspense
            fallback={
              <p className="route-loading" role="status">
                Loading…
              </p>
            }
          >
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/explore" element={<ExplorePage />} />
              <Route path="/locations" element={<Navigate to="/admin/locations" replace />} />
              <Route path="/admin/locations" element={<LocationsPage />} />
              <Route path="/housing" element={<HousingPage key="housing" />} />
              <Route path="/admin" element={<HousingPage key="admin" admin />} />
              <Route path="/budget" element={<BudgetPage />} />
              <Route path="/account" element={<AccountPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </PageErrorBoundary>
      </FavoritesProvider>
    </AuthProvider>
  );
}

export default App;
