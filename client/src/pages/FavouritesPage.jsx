import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Heart } from 'lucide-react';
import { api } from '../api/client';
import DonghuaCard from '../components/DonghuaCard';
import { SkeletonGrid } from '../components/SkeletonCard';

export default function FavouritesPage() {
  const [watchlist, setWatchlist] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    async function loadFavourites() {
      setLoading(true);
      setError('');
      try {
        const res = await api.getWatchlist();
        if (!ignore) {
          setWatchlist(Array.isArray(res) ? res : []);
        }
      } catch (err) {
        if (!ignore) {
          setError(err.message || 'Unable to load your favourites.');
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadFavourites();
    return () => {
      ignore = true;
    };
  }, []);

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-5 shadow-cardBlue sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#1558C9]/40 bg-[#1558C9]/15 text-[#D4FF24]">
            <Heart className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-xl font-extrabold text-white sm:text-2xl">
              My Favourites ({watchlist.length})
            </h1>
            <p className="text-xs text-[#8496B8] sm:text-sm">
              All Donghua series and Donghua Movies saved to your favourites
            </p>
          </div>
        </div>
        <Link
          to="/library"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#1558C9]/40 bg-[#1558C9]/15 px-4 py-2 text-xs font-bold text-white transition hover:bg-[#1558C9]"
        >
          <Bookmark className="h-3.5 w-3.5" />
          Browse Library
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <SkeletonGrid count={6} />
      ) : watchlist.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#1558C9]/40 bg-[#0B0E17] p-10 text-center shadow-cardBlue">
          <Heart className="mx-auto h-10 w-10 text-[#1558C9]" />
          <h2 className="mt-3 font-display text-lg font-bold text-white">
            No favourites saved yet
          </h2>
          <p className="mt-1 text-sm text-[#8496B8]">
            Save your favourite Donghua series and Donghua Movies to access them quickly here.
          </p>
          <Link
            to="/library"
            className="mt-5 inline-flex items-center rounded-full bg-[#1558C9] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#1045A1]"
          >
            Explore Library
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {watchlist.map((item) => (
            <DonghuaCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </main>
  );
}
