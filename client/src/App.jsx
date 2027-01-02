import { Component, Suspense, lazy, useEffect, useLayoutEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { api } from './api/client';
import { hostedPaymentReturn, clearHostedCheckout, regularPaymentReturn, clearRegularCheckout } from './utils/hostedPayment';
import { ThemeProvider } from './context/ThemeContext';
import { AdminRoute, ArtistRoute, ProtectedRoute } from './components/ProtectedRoute';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import MobileBottomNav from './components/MobileBottomNav';
import HomePage from './pages/HomePage';
import SponsoredFeed, { PageAdBoundary } from './components/SponsoredFeed';
import { rewardReturnProfileUrl } from './utils/rewardReturn';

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

// Payment Pages may return to Home or another configured route rather than
// Profile/Wallet. Recover there too, without requiring an admin or another buy.
function HostedPaymentReturnObserver() {
  const { account, refreshAuth } = useAuth();
  const { pathname, search } = useLocation();
  const lastAccountChecked = useRef('');
  useEffect(() => {
    if (account?.role !== 'user' || /^\/(user|profile|wallet)(?:\/|$)/.test(pathname)) return;
    const hint = hostedPaymentReturn(account.id, search);
    const regular = regularPaymentReturn(account.id, search);
    const checkoutRoute = /^\/(coins|buy-coins)(?:\/|$)/.test(pathname);
    const checkRegular = regular && (!checkoutRoute || /(?:order_id|razorpay_payment_id|razorpay_order_id)=/.test(search));
    // A configured payment-page redirect can omit all query parameters, and
    // a different www/apex origin or browser tab can lose the local hint.
    // Do one authenticated recovery check on the first eligible landing too.
    const firstCheck = lastAccountChecked.current !== account.id;
    if (!hint.orderId && !hint.returnPaymentId && !checkRegular && (!firstCheck || checkoutRoute)) return;
    lastAccountChecked.current = account.id;
    const checkHosted = Boolean(hint.orderId || hint.returnPaymentId || firstCheck);
    let disposed = false, working = false, pending = true, last = 0;
    async function recover() {
      if (disposed || working || !pending || document.visibilityState === 'hidden' || Date.now() - last < 10000) return;
      working = true; last = Date.now();
      try {
        let shouldRefresh = false;
        pending = false;
        if (checkHosted) {
          try {
            const result = await api.recoverLiveGoldPayment(hint);
            pending = result?.pending === true;
            if (result?.completed && !disposed) {
              clearHostedCheckout(account.id, result.orderId);
              shouldRefresh = true;
            }
          } catch { pending = true; }
        }
        if (checkRegular) {
          try {
            const result = await api.getCoinOrderStatus(regular);
            const state = result?.order?.status;
            if (state === 'completed' && !disposed) {
              clearRegularCheckout(account.id, result.order.orderId);
              shouldRefresh = true;
            } else if (['failed', 'cancelled', 'expired'].includes(state)) clearRegularCheckout(account.id, result.order.orderId);
            else pending = true;
          } catch { pending = true; }
        }
        if (!disposed && shouldRefresh) void refreshAuth();
      } catch { /* temporary API outage: retry on next poll */ }
      finally { working = false; }
    }
    void recover();
    const interval = setInterval(recover, 15000);
    const timeout = setTimeout(() => clearInterval(interval), 300000);
    window.addEventListener('focus', recover);
    document.addEventListener('visibilitychange', recover);
    return () => {
      disposed = true;
      clearInterval(interval); clearTimeout(timeout);
      window.removeEventListener('focus', recover);
      document.removeEventListener('visibilitychange', recover);
    };
  }, [account?.id, account?.role, pathname, search, refreshAuth]);
  return null;
}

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
  // Preserve the real provider callback while immediately displaying the
  // existing Silver Coin list. Verification and credit run inside that list.
  return <Navigate to={rewardReturnProfileUrl(key, search)} replace />;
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
          <HostedPaymentReturnObserver />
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
