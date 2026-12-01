import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AdminRoute, ProtectedRoute } from './components/ProtectedRoute';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import HomePage from './pages/HomePage';
import CatalogPage from './pages/CatalogPage';
import AnimeDetailsPage from './pages/AnimeDetailsPage';
import WatchPage from './pages/WatchPage';
import AdminPage from './pages/AdminPage';
import UserPage from './pages/UserPage';
import LoginPage from './pages/LoginPage';
import InfoPage from './pages/InfoPage';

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
      <div className="flex min-h-screen flex-col bg-[#0B0F19] text-slate-100">
        <ScrollToTop />
        <Navbar />

        <div className="flex-1">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<LoginPage />} />
            <Route
              path="/anime"
              element={
                <CatalogPage
                  title="Anime Series"
                  subtitle="Explore Japanese Anime series"
                  presetCategory="Anime"
                />
              }
            />
            <Route
              path="/donghua"
              element={
                <CatalogPage
                  title="Popular Donghua"
                  subtitle="Chinese cultivation & martial arts Donghua in Sub and Tamil Dub"
                  presetCategory="Donghua"
                />
              }
            />
            <Route
              path="/movies"
              element={
                <CatalogPage
                  title="Anime & Donghua Movies"
                  subtitle="Full-length Free and Premium animated feature films"
                  presetCategory="Movie"
                />
              }
            />
            <Route
              path="/ongoing"
              element={
                <CatalogPage
                  title="Ongoing Releases"
                  subtitle="Currently airing Anime & Donghua series"
                  presetStatus="Ongoing"
                />
              }
            />
            <Route
              path="/completed"
              element={
                <CatalogPage
                  title="Completed Series"
                  subtitle="Complete Anime & Donghua seasons"
                  presetStatus="Completed"
                />
              }
            />
            <Route
              path="/search"
              element={
                <CatalogPage
                  title="Search & Explore"
                  subtitle="Filter across all Anime, Donghua, Movies, genres, and languages"
                />
              }
            />
            <Route path="/anime/:id" element={<AnimeDetailsPage />} />
            <Route path="/watch/movie/:movieId" element={<WatchPage isMovieMode />} />
            <Route path="/watch/:animeId/:episodeNumber?" element={<WatchPage />} />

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

            {/* Protected Admin Routes */}
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminPage activeTab="anime" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/anime"
              element={
                <AdminRoute>
                  <AdminPage activeTab="anime" />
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
              path="/admin/movies"
              element={
                <AdminRoute>
                  <AdminPage activeTab="movies" />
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
              path="/admin/users"
              element={
                <AdminRoute>
                  <AdminPage activeTab="users" />
                </AdminRoute>
              }
            />

            <Route path="/about" element={<InfoPage type="about" />} />
            <Route path="/contact" element={<InfoPage type="contact" />} />
            <Route path="/privacy" element={<InfoPage type="privacy" />} />
            <Route
              path="*"
              element={
                <CatalogPage
                  title="Explore All Titles"
                  subtitle="Browse our complete Anime & Donghua library"
                />
              }
            />
          </Routes>
        </div>

        <Footer />
      </div>
    </AuthProvider>
  );
}
