import { Component, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { api } from './api/client';
import { ThemeProvider } from './context/ThemeContext';
import { AdminRoute, ArtistRoute, ProtectedRoute } from './components/ProtectedRoute';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import MobileBottomNav from './components/MobileBottomNav';
import HomePage from './pages/HomePage';
import SponsoredFeed, { PageAdBoundary } from './components/SponsoredFeed';
import { getRewardReturn, clearRewardReturn } from './utils/rewardReturn';

const CatalogPage = lazy(() => import('./pages/CatalogPage'));
const DonghuaDetailsPage = lazy(() => import('./pages/DonghuaDetailsPage'));
const WatchPage = lazy(() => import('./pages/WatchPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const ArtistDashboardPage = lazy(() => import('./pages/ArtistDashboardPage'));
const UserPage = lazy(() => import('./pages/UserPage'));
const FavouritesPage = lazy(() => import('./pages/FavouritesPage'));
const ContinueWatchingPage = lazy(() => import('./pages/ContinueWatchingPage'));
const CoinWalletPage = lazy(() => import('./pages/CoinWalletPage'));
const CoinPurchasePage = lazy(() => import('./pages/CoinPurchasePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const InfoPage = lazy(() => import('./pages/InfoPage'));

function RouteLoader() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-72 rounded-2xl skeleton-shimmer" />
    </main>
  );
}

function WatchRoute({ isMovieMode = false }) {
  const { pathname } = useLocation();
  return <WatchPage key={pathname} isMovieMode={isMovieMode} />;
}

function RouteMotion({ children }) {
  const { pathname, state } = useLocation();
  const authReveal = state?.authReveal === true;
  const container = useRef(null);
  useLayoutEffect(() => {
    const publicContent = pathname === '/' || /^\/(library|donghua|movies|movie|watch|ongoing|completed|search|favourites|continue-watching|user|profile)(\/|$)/.test(pathname);
    if (!publicContent || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    // Opacity only: no transformed ancestor for fullscreen media or fixed controls.
    const motion = container.current?.animate?.(authReveal
      ? [{ opacity: 0 }, { opacity: 0.45, offset: .3 }, { opacity: 1 }]
      : [{ opacity: 0.84 }, { opacity: 1 }], {
      duration: authReveal ? 700 : 260, easing: 'cubic-bezier(.22,.72,.25,1)',
    });
    return () => motion?.cancel();
  }, [pathname, authReveal]);
  return <div ref={container}>{children}</div>;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function WatchAdCompleteHandler() {
  const { key } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const { account, authLoading } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState('');

  useEffect(() => {
    if (authLoading) return undefined;
    let cancelled = false;
    async function verify() {
      setFailure('');
      const binding = getRewardReturn(window, new URLSearchParams(search).get('sid') || '', account?.id);
      if (binding?.ambiguous) {
        setFailure('ambiguous_session');
        return;
      }
      // Use exactly the same deployed API origin as start, poll and claim.
      // Retry infrastructure failures on the genuine completion page;
      // never infer completion from a timer or ordinary profile navigation.
      let data;
      for (let i = 0; i < 2; i++) {
        try {
          data = await api.verifyAdRewardReturn(key, binding);
          if (data?.status !== 'error' && data?.status) break;
        } catch (err) {
          if (err.status === 403) { setFailure('request_blocked'); return; }
          if (err.status === 400) { setFailure('invalid_session'); return; }
        }
        if (i === 0) await new Promise(resolve => setTimeout(resolve, 1200));
        if (cancelled) return;
      }
      if (cancelled) return;
      const status = data?.status || 'error';
      if (['verified', 'claimed', 'expired', 'too_fast'].includes(status)) {
        clearRewardReturn(window, data?.sessionId || binding?.sessionId);
        const sid = data?.sessionId ? `&sessionId=${encodeURIComponent(data.sessionId)}` : '';
        const pid = data?.providerIndex ? `&providerIndex=${encodeURIComponent(data.providerIndex)}` : '';
        navigate(`/user?coin=silver&adStatus=${encodeURIComponent(status)}${sid}${pid}`, { replace: true });
      } else {
        // Do not throw away the completion URL on a temporary failure.
        // A retry will use the original exact callback, not a second ad view.
        setFailure(status);
      }
    }
    verify();
    return () => { cancelled = true; };
  }, [key, search, navigate, account?.id, authLoading, attempt]);

  const failureMessages = {
    invalid_destination: 'This ad link is using an outdated completion URL. Please report the link to the administrator.',
    invalid_session: 'The ad session could not be authenticated. Check that you are signed into the same account.',
    invalid: 'The ad completion URL or session could not be authenticated.',
    no_session: 'Your active ad session could not be found. Check that you are signed in with the same browser and account, then retry.',
    ambiguous_session: 'Multiple ads are open. Use the original ad tab, or complete one ad link at a time.',
    request_blocked: 'The verification request was blocked. Please retry in the same browser.',
    error: 'The verification server is temporarily unavailable. Retry verification without watching the ad again.',
  };

  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-8 shadow-cardBlue">
        {!failure ? <>
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#1558C9] border-t-[#D4FF24]" />
          <p className="mt-4 font-display text-base font-bold text-white">Verifying Advertisement Completion...</p>
        </> : <>
          <p className="font-display text-base font-bold text-white">Advertisement verification needs attention</p>
          <p className="mt-3 text-sm text-slate-300">{failureMessages[failure] || failureMessages.error}</p>
          <p className="mt-2 text-xs text-slate-400">Status: {failure}</p>
          {failure !== 'invalid_destination' && failure !== 'ambiguous_session' && (
            <button type="button" className="mt-5 rounded-xl bg-[#1558C9] px-4 py-2 text-sm font-bold text-white" onClick={() => setAttempt(value => value + 1)}>Retry Verification</button>
          )}
          <button type="button" className="mt-3 block w-full text-sm font-semibold text-[#6DA2FF]" onClick={() => navigate(`/user?coin=silver&adStatus=${encodeURIComponent(failure === 'request_blocked' ? 'error' : failure)}`, { replace: true })}>Return to Silver Coins</button>
        </>}
      </div>
    </main>
  );
}

function reloadFreshApp() {
  const url = new URL(window.location.href);
  // A plain reload can still reuse a cached HTML shell from the last deployment.
  url.searchParams.set('__dt_reload', String(Date.now()));
  window.location.replace(url.href);
}

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error) {
    const msg = String(error?.message || '');
    const isChunkError =
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('Loading chunk');
    if (isChunkError) {
      try {
        const lastReload = Number(sessionStorage.getItem('dt_chunk_reload') || 0);
        if (Date.now() - lastReload > 15000 && !new URL(window.location.href).searchParams.has('__dt_reload')) {
          sessionStorage.setItem('dt_chunk_reload', String(Date.now()));
          reloadFreshApp();
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="mx-auto max-w-lg px-4 py-16 text-center">
          <div className="rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-8 shadow-cardBlue">
            <h1 className="font-display text-xl font-bold text-white">Something went wrong</h1>
            <p className="mt-2 text-xs text-[#94A3C0]">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={reloadFreshApp}
              className="mt-5 rounded-full bg-[#1558C9] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1045A1]"
            >
              Reload Page
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const { pathname } = useLocation();
  const adminView = pathname === '/admin' || pathname.startsWith('/admin/');
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
        <PageAdBoundary>
        <div className={`flex min-h-screen flex-col bg-[#030407] text-[#F1F5FF] ${adminView ? '' : 'dt-site-shell pb-24 md:pb-24'}`}>
          <ScrollToTop />
          {!adminView && <Navbar />}

          <div className="flex-1">
            <Suspense fallback={<RouteLoader />}>
            <RouteMotion>
            <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<LoginPage />} />

            <Route
              path="/library"
              element={
                <CatalogPage
                  key="library"
                  title="Library"
                  subtitle="Browse all Donghua series, Donghua Movies, and collections"
                  mode="all"
                />
              }
            />
            <Route
              path="/donghua"
              element={
                <CatalogPage
                  key="donghua"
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
                  key="movies"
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
                  key="ongoing"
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
                  key="completed"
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
                  key="search"
                  title="Search Donghua & Movies"
                  subtitle="Filter across all Donghua series, Donghua Movies, genres, and statuses"
                  mode="all"
                />
              }
            />

            <Route path="/donghua/:id" element={<DonghuaDetailsPage />} />
            <Route path="/movie/:id" element={<DonghuaDetailsPage isMovieMode />} />

            <Route path="/watch/movie/:movieId" element={<WatchRoute isMovieMode />} />
            <Route path="/watch/movie/:movieId/:partNumber" element={<WatchRoute isMovieMode />} />
            <Route path="/watch/:donghuaId/:episodeNumber?" element={<WatchRoute />} />
            <Route path="/watch-ad-complete/:key" element={<WatchAdCompleteHandler />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ForgotPasswordPage />} />

            {/* Authenticated User Routes */}
            <Route
              path="/favourites"
              element={
                <ProtectedRoute>
                  <FavouritesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/continue-watching"
              element={
                <ProtectedRoute>
                  <ContinueWatchingPage />
                </ProtectedRoute>
              }
            />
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
            <Route
              path="/admin/security"
              element={
                <AdminRoute>
                  <AdminPage activeTab="security" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/analytics"
              element={
                <AdminRoute>
                  <AdminPage activeTab="analytics" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/artists"
              element={
                <AdminRoute>
                  <AdminPage activeTab="artists" />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/staff"
              element={
                <AdminRoute>
                  <AdminPage activeTab="staff" />
                </AdminRoute>
              }
            />
            <Route
              path="/artist"
              element={
                <ArtistRoute>
                  <ArtistDashboardPage />
                </ArtistRoute>
              }
            />

            {/* Legal & Info */}
            <Route path="/about" element={<InfoPage type="about" />} />
            <Route path="/contact" element={<InfoPage type="contact" />} />
            <Route path="/privacy" element={<InfoPage type="privacy" />} />
            <Route path="/refund" element={<InfoPage type="refund" />} />
            <Route path="/dmca" element={<InfoPage type="dmca" />} />
            <Route path="/terms" element={<InfoPage type="terms" />} />

            <Route
              path="*"
              element={
                <CatalogPage
                  key="fallback"
                  title="Explore Donghua & Movies"
                  subtitle="Browse our complete DONGHUA TAMIL library"
                  mode="all"
                />
              }
            />
            </Routes>
            </RouteMotion>
            </Suspense>
          </div>

          {!pathname.startsWith('/watch/') && <SponsoredFeed />}
          {!adminView && <Footer />}
          {!adminView && <MobileBottomNav />}
        </div>
        </PageAdBoundary>
        </AuthProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}
