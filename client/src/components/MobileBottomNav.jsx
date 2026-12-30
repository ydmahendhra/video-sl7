import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Clock, Folder, Heart, Home, User } from 'lucide-react';
import { isPublicAdRoute, requiresCleanPage } from '../utils/adManager';

const TAB_COLORS = [
  ['#1375b9', '#244cc4', 'rgba(37,99,235,.40)'],
  ['#a9470c', '#bf5a10', 'rgba(249,115,22,.38)'],
  ['#ad1949', '#c42b64', 'rgba(225,29,72,.36)'],
  ['#08634d', '#087b61', 'rgba(16,185,129,.36)'],
  ['#7133af', '#8639c3', 'rgba(168,85,247,.38)'],
];

export default function MobileBottomNav() {
  const { pathname } = useLocation();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pendingIndex, setPendingIndex] = useState(null);
  const navigate = useNavigate();
  const timer = useRef(null);
  const pill = useRef(null);
  const previousIndex = useRef(-1);

  useEffect(() => {
    setPendingIndex(null);
    return () => { clearTimeout(timer.current); timer.current = null; };
  }, [pathname]);

  useEffect(() => {
    function handleFsChange() {
      setIsFullscreen(
        Boolean(document.fullscreenElement || document.webkitFullscreenElement)
      );
    }
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, []);

  const items = [
    {
      id: 'home',
      label: 'Home',
      ariaLabel: 'Home',
      to: '/',
      icon: Home,
      active: pathname === '/',
    },
    {
      id: 'library',
      label: 'Library',
      ariaLabel: 'Library',
      to: '/library',
      icon: Folder,
      active:
        pathname === '/library' ||
        pathname === '/donghua' ||
        pathname === '/movies' ||
        pathname === '/ongoing' ||
        pathname === '/completed' ||
        pathname === '/search' ||
        pathname.startsWith('/donghua/') ||
        pathname.startsWith('/movie/') ||
        pathname.startsWith('/watch/'),
    },
    {
      id: 'favourites',
      label: 'Favourites',
      ariaLabel: 'Favourites',
      to: '/favourites',
      icon: Heart,
      active: pathname === '/favourites',
    },
    {
      id: 'continue',
      label: 'Continue',
      ariaLabel: 'Continue Watching',
      to: '/continue-watching',
      icon: Clock,
      active: pathname === '/continue-watching',
    },
    {
      id: 'profile',
      label: 'My Profile',
      ariaLabel: 'My Profile',
      to: '/user',
      icon: User,
      active:
        pathname === '/user' ||
        pathname === '/profile' ||
        pathname === '/wallet' ||
        pathname === '/coins' || pathname === '/buy-coins',
    },
  ];

  const activeIndex = items.findIndex((item) => item.active);
  const selectedIndex = pendingIndex ?? activeIndex;
  const [start, end, glow] = TAB_COLORS[Math.max(0, selectedIndex)];

  useLayoutEffect(() => {
    const previous = previousIndex.current;
    previousIndex.current = selectedIndex;
    if (previous < 0 || selectedIndex < 0 || previous === selectedIndex ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const stretch = 1 + Math.min(Math.abs(previous - selectedIndex) * .14, .35);
    const animation = pill.current?.animate?.([
      { transform: 'scale(1,1)' },
      { transform: 'scale(' + stretch + ',' + (1 / Math.sqrt(stretch)) + ')', offset: .31 },
      { transform: 'scale(1,1)' },
    ], { duration: 420, easing: 'cubic-bezier(.34,1.3,.64,1)' });
    return () => animation?.cancel();
  }, [selectedIndex]);

  function handleDockClick(event, item, index) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    clearTimeout(timer.current);
    timer.current = null;
    // A provider script requires a clean document on protected routes. Let the
    // dock finish its motion before that reload, without weakening ad isolation.
    if (pathname !== item.to && !isPublicAdRoute(item.to) &&
        requiresCleanPage(false, false) &&
        !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      event.preventDefault();
      setPendingIndex(index);
      timer.current = setTimeout(() => {
        timer.current = null;
        navigate(item.to);
      }, 390);
    } else {
      setPendingIndex(null);
    }
  }

  if (isFullscreen) return null;

  return (
    <nav aria-label="Bottom Navigation" className="dt-elastic-dock">
      <div className="dt-bottom-nav-track" data-selected={selectedIndex >= 0}
        style={{ '--dt-nav-index': Math.max(selectedIndex, 0), '--dt-pill-start': start,
          '--dt-pill-end': end, '--dt-pill-glow': glow }}>
        <span aria-hidden="true" className="dt-bottom-nav-indicator" data-visible={selectedIndex >= 0}>
          <span ref={pill} className="dt-bottom-nav-liquid" />
        </span>
        {items.map((item, index) => {
          const Icon = item.icon;
          const selected = selectedIndex === index;
          return (
            <Link key={item.id} to={item.to} aria-label={item.ariaLabel}
              title={item.ariaLabel} aria-current={item.active ? 'page' : undefined}
              data-selected={selected} data-tab={item.id}
              onClick={(event) => handleDockClick(event, item, index)}
              className="dt-bottom-nav-link">
              <Icon aria-hidden="true" className="dt-bottom-nav-icon" strokeWidth={selected ? 2.4 : 2} />
              <span className="dt-bottom-nav-label">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
