import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Clock, Folder, Heart, Home, User } from 'lucide-react';

export default function MobileBottomNav() {
  const { pathname } = useLocation();
  const [isFullscreen, setIsFullscreen] = useState(false);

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

  if (isFullscreen) return null;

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

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1C2640] bg-[#0B0E17]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:bottom-4 md:left-1/2 md:right-auto md:w-auto md:min-w-[460px] md:-translate-x-1/2 md:rounded-2xl md:border md:px-3 md:pb-0 md:shadow-cardBlue"
    >
      <div className="dt-bottom-nav-track grid grid-cols-5" style={{ '--dt-nav-index': Math.max(activeIndex, 0) }}>
        <span aria-hidden="true" className="dt-bottom-nav-indicator" data-visible={activeIndex >= 0} />
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              to={item.to}
              aria-label={item.ariaLabel}
              aria-current={item.active ? 'page' : undefined}
              className={`dt-bottom-nav-link flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
                item.active
                  ? 'text-[#D4FF24]'
                  : 'text-[#8496B8] hover:text-white'
              }`}
            >
              <span
                className="dt-bottom-nav-icon flex h-7 w-10 items-center justify-center rounded-full transition"
              >
                <Icon className="h-4.5 w-4.5" strokeWidth={item.active ? 2.4 : 2} />
              </span>
              <span className="max-w-full truncate px-1 leading-none">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
