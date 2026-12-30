import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, Search } from 'lucide-react';
import { api } from '../api/client';
import DonghuaCard from '../components/DonghuaCard';
import EmptyState from '../components/EmptyState';
import { SkeletonGrid } from '../components/SkeletonCard';
import { ResponsiveAdBanner } from '../components/AdsterraSlot';

export default function CatalogPage({
  title,
  subtitle,
  mode = 'all',
  presetStatus = 'all',
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState(initialQuery);
  const [typeFilter, setTypeFilter] = useState(mode);
  const [statusFilter, setStatusFilter] = useState(presetStatus);
  const [selectedGenre, setSelectedGenre] = useState('all');
  const [visibleCount, setVisibleCount] = useState(24);

  useEffect(() => {
    setQuery(searchParams.get('q') || '');
  }, [searchParams]);

  useEffect(() => {
    setTypeFilter(mode);
  }, [mode]);

  useEffect(() => {
    setStatusFilter(presetStatus);
  }, [presetStatus]);

  useEffect(() => {
    setVisibleCount(24);
  }, [typeFilter, statusFilter, selectedGenre, query]);

  useEffect(() => {
    let ignore = false;
    async function loadCatalog() {
      setLoading(true);
      setError('');
      try {
        let loaded = [];
        if (typeFilter === 'donghua') {
          loaded = await api.getDonghuaList(
            statusFilter !== 'all' ? { status: statusFilter } : {}
          );
        } else if (typeFilter === 'movies') {
          loaded = await api.getMoviesList();
        } else {
          const [donghuas, movies] = await Promise.all([
            api.getDonghuaList(statusFilter !== 'all' ? { status: statusFilter } : {}),
            statusFilter === 'Ongoing' ? Promise.resolve([]) : api.getMoviesList(),
          ]);
          loaded = [
            ...(Array.isArray(donghuas) ? donghuas : []),
            ...(Array.isArray(movies) ? movies : []),
          ];
        }

        if (!ignore) {
          setItems(Array.isArray(loaded) ? loaded : []);
        }
      } catch (err) {
        if (!ignore) {
          setItems([]);
          setError(err.message || 'Failed to load catalog');
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadCatalog();
    return () => {
      ignore = true;
    };
  }, [typeFilter, statusFilter]);

  const availableGenres = useMemo(() => {
    const genreSet = new Set();
    items.forEach((item) => {
      if (Array.isArray(item.genres)) {
        item.genres.forEach((g) => genreSet.add(g));
      }
    });
    return ['all', ...Array.from(genreSet).sort()];
  }, [items]);

  useEffect(() => {
    if (!loading && !availableGenres.includes(selectedGenre)) setSelectedGenre('all');
  }, [availableGenres, loading, selectedGenre]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedGenre !== 'all' && !item.genres?.includes(selectedGenre)) {
        return false;
      }
      if (!q) return true;
      return (
        item.title?.toLowerCase().includes(q) ||
        item.altTitle?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.genres?.some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [items, query, selectedGenre]);

  function handleQueryChange(nextVal) {
    setQuery(nextVal);
    if (nextVal) {
      setSearchParams({ q: nextVal }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  }

  const changeType = next => {
    setTypeFilter(next);
    setSelectedGenre('all');
    if (next === 'movies') setStatusFilter('all');
  };

  const emptyMessage =
    typeFilter === 'movies'
      ? 'No Donghua Movies available yet.'
      : 'No Donghua available yet.';

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mb-8 rounded-2xl border border-[#1C2640] bg-[#0B0E17] p-6 shadow-cardBlue sm:p-8">
        <h1 className="font-display text-2xl font-extrabold text-white sm:text-4xl">
          {title}
        </h1>
        {subtitle && <p className="mt-2 text-sm text-[#8496B8]">{subtitle}</p>}

        {/* Filter Bar */}
        <div className="mt-6 grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Search Donghua or Movies by title, genre..."
              className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-10 pr-4 text-sm text-white placeholder-[#6E7FA3] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
            />
          </div>

          {mode === 'all' && presetStatus === 'all' && (
            <div className="md:col-span-2">
              <select
                value={typeFilter}
                onChange={(e) => changeType(e.target.value)}
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2.5 text-sm font-medium text-[#E8EEFF] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              >
                <option value="all">All Content</option>
                <option value="donghua">Donghua Only</option>
                <option value="movies">Donghua Movies</option>
              </select>
            </div>
          )}

          {presetStatus === 'all' && typeFilter !== 'movies' && (
            <div className="md:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setSelectedGenre('all'); }}
                className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] px-3 py-2.5 text-sm font-medium text-[#E8EEFF] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
              >
                <option value="all">All Status</option>
                <option value="Ongoing">Ongoing</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          )}

          <div className="relative md:col-span-3">
            <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
            <select
              value={selectedGenre}
              onChange={(e) => setSelectedGenre(e.target.value)}
              className="w-full rounded-xl border border-[#1558C9]/35 bg-[#111624] py-2.5 pl-9 pr-3 text-sm font-medium text-[#E8EEFF] focus:border-[#1558C9] focus:bg-[#111624] focus:outline-none"
            >
              {availableGenres.map((genre) => (
                <option key={genre} value={genre}>
                  {genre === 'all' ? 'All Genres' : genre}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Top Responsive Ad Banner */}
      <ResponsiveAdBanner className="mb-8" />

      {error && (
        <div className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/15 p-4 text-sm text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <SkeletonGrid count={12} />
      ) : filteredItems.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {filteredItems.slice(0, visibleCount).map((item) => (
              <DonghuaCard key={`${item.contentType}-${item.id}`} item={item} />
            ))}
          </div>
          {visibleCount < filteredItems.length && (
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 24)}
                className="rounded-full border border-[#1558C9]/50 bg-[#0B0E17] px-6 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#D4FF24] shadow-cardBlue transition hover:border-[#D4FF24] hover:bg-[#1558C9] hover:text-white"
              >
                Load More ({filteredItems.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      ) : (
        <EmptyState
          title={query ? 'No matching results found' : emptyMessage}
          description={
            query
              ? `No Donghua or Donghua Movies matched "${query}". Try another keyword.`
              : 'Add new content in the Admin Panel to populate this library.'
          }
        />
      )}

      {/* Bottom Responsive Ad Banner */}
      <ResponsiveAdBanner className="mt-10" />
    </main>
  );
}
