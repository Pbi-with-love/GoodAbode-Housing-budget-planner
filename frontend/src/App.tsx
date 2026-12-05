import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthProvider";
import { FavoritesProvider } from "./favorites/FavoritesProvider";
import { SocialRealtimeProvider } from "./realtime/SocialRealtimeProvider";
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

// The explorer and listing detail page pull in MapLibre, which the landing page never needs.
const AssistantPage = lazy(() => import("./pages/AssistantPage"));
const CommunityFeedPage = lazy(() => import("./pages/CommunityFeedPage"));
const CommunityGroupsPage = lazy(() => import("./pages/CommunityGroupsPage"));
const CommunityGroupDetailPage = lazy(() => import("./pages/CommunityGroupDetailPage"));
const CommunityPostDetailPage = lazy(() => import("./pages/CommunityPostDetailPage"));
const MessagesPage = lazy(() => import("./pages/MessagesPage"));
const ExplorePage = lazy(() => import("./pages/ExplorePage"));
const HomesPage = lazy(() => import("./pages/HomesPage"));
const ListingDetailPage = lazy(() => import("./pages/ListingDetailPage"));

function App() {
  return (
    <AuthProvider>
      <SocialRealtimeProvider>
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
                <Route path="/homes" element={<HomesPage />} />
                <Route path="/listings/:id" element={<ListingDetailPage />} />
                <Route path="/locations" element={<Navigate to="/admin/locations" replace />} />
                <Route path="/admin/locations" element={<LocationsPage />} />
                <Route path="/housing" element={<HousingPage key="housing" />} />
                <Route path="/admin" element={<HousingPage key="admin" admin />} />
                <Route path="/budget" element={<BudgetPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/assistant" element={<AssistantPage />} />
                <Route path="/community" element={<CommunityFeedPage key="general" />} />
                <Route path="/community/groups" element={<CommunityGroupsPage key="all" />} />
                <Route path="/community/my-groups" element={<CommunityGroupsPage key="mine" mine />} />
                <Route path="/community/groups/:groupId" element={<CommunityGroupDetailPage />} />
                <Route path="/community/my-posts" element={<CommunityFeedPage key="mine" mine />} />
                <Route path="/community/posts/:postId" element={<CommunityPostDetailPage />} />
                <Route path="/messages" element={<MessagesPage />} />
                <Route path="/messages/:conversationId" element={<MessagesPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </PageErrorBoundary>
        </FavoritesProvider>
      </SocialRealtimeProvider>
    </AuthProvider>
  );
}

export default App;
