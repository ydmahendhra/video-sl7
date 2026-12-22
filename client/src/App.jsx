import { Suspense, lazy, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AdminRoute, ProtectedRoute } from './components/ProtectedRoute';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import MobileBottomNav from './components/MobileBottomNav';
import HomePage from './pages/HomePage';

const CatalogPage = lazy(() => import('./pages/CatalogPage'));
const DonghuaDetailsPage = lazy(() => import('./pages/DonghuaDetailsPage'));
const WatchPage = lazy(() => import('./pages/WatchPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const UserPage = lazy(() => import('./pages/UserPage'));
const CoinWalletPage = lazy(() => import('./pages/CoinWalletPage'));
const CoinPurchasePage = lazy(() => import('./pages/CoinPurchasePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const InfoPage = lazy(() => import('./pages/InfoPage'));

function RouteLoader() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-72 rounded-2xl skeleton-shimmer" />
    </main>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <div className="flex min-h-screen flex-col bg-[#030407] pb-20 text-[#F1F5FF] md:pb-24">
        <ScrollToTop />
        <Navbar />

        <div className="flex-1">
          <Suspense fallback={<RouteLoader />}>
            <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<LoginPage />} />

            <Route
              path="/donghua"
              element={
                <CatalogPage
                  title="Donghua Series"
                  subtitle="Explore Chinese cultivation, fantasy & action Donghua in Sub and Tamil Dub"
                  mode="donghua"
                />
              }
            />
            <Route
              path="/movies"
              element={
                <CatalogPage
                  title="Donghua Movies"
                  subtitle="Full-length Free and Premium Donghua feature films"
                  mode="movies"
                />
              }
            />
            <Route
              path="/ongoing"
              element={
                <CatalogPage
                  title="Ongoing Donghua"
                  subtitle="Currently airing Donghua series updated weekly"
                  mode="donghua"
                  presetStatus="Ongoing"
                />
              }
            />
            <Route
              path="/completed"
              element={
                <CatalogPage
                  title="Completed Donghua"
                  subtitle="Complete finished Donghua seasons ready to binge"
                  mode="donghua"
                  presetStatus="Completed"
                />
              }
            />
            <Route
              path="/search"
              element={
                <CatalogPage
                  title="Search Donghua & Movies"
                  subtitle="Filter across all Donghua series, Donghua Movies, genres, and statuses"
                  mode="all"
                />
              }
            />

            <Route path="/donghua/:id" element={<DonghuaDetailsPage />} />
            <Route path="/movie/:id" element={<DonghuaDetailsPage isMovieMode />} />

            <Route path="/watch/movie/:movieId" element={<WatchPage isMovieMode />} />
            <Route path="/watch/:donghuaId/:episodeNumber?" element={<WatchPage />} />

            {/* Authenticated User Routes */}
            <Route
              path="/user"
              element={
                <ProtectedRoute>
                  <UserPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <UserPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/wallet"
              element={
                <ProtectedRoute>
                  <CoinWalletPage />
                </ProtectedRoute>
              }
            />
            <Route path="/coins" element={<CoinPurchasePage />} />
            <Route path="/buy-coins" element={<CoinPurchasePage />} />

            {/* Protected Admin Routes */}
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminPage activeTab="dashboard" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/donghua"
              element={
                <AdminRoute>
                  <AdminPage activeTab="donghua" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/episodes"
              element={
                <AdminRoute>
                  <AdminPage activeTab="episodes" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/movies"
              element={
                <AdminRoute>
                  <AdminPage activeTab="movies" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/media"
              element={
                <AdminRoute>
                  <AdminPage activeTab="media" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <AdminRoute>
                  <AdminPage activeTab="users" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/payments"
              element={
                <AdminRoute>
                  <AdminPage activeTab="payments" />
                </AdminRoute>
              }
            />

            {/* Legal & Info */}
            <Route path="/about" element={<InfoPage type="about" />} />
            <Route path="/contact" element={<InfoPage type="contact" />} />
            <Route path="/privacy" element={<InfoPage type="privacy" />} />
            <Route path="/dmca" element={<InfoPage type="dmca" />} />
            <Route path="/terms" element={<InfoPage type="terms" />} />

            <Route
              path="*"
              element={
                <CatalogPage
                  title="Explore Donghua & Movies"
                  subtitle="Browse our complete DONGHUA TAMIL library"
                  mode="all"
                />
              }
            />
            </Routes>
          </Suspense>
        </div>

        <Footer />
        <MobileBottomNav />
      </div>
    </AuthProvider>
  );
}
