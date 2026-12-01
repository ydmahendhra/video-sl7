import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, RotateCcw, Search } from 'lucide-react';
import { api } from '../api/client';
import AnimeCard from '../components/AnimeCard';
import { SkeletonGrid } from '../components/SkeletonCard';
import EmptyState from '../components/EmptyState';

export default function CatalogPage({
  title = 'Browse Catalog',
  subtitle = 'Discover Anime, Donghua, and Movies',
  presetCategory = 'all',
  presetStatus = 'all',
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const [allItems, setAllItems] = useState([]);
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(presetCategory);
  const [status, setStatus] = useState(presetStatus);
  const [language, setLanguage] = useState('all');
  const [genre, setGenre] = useState('all');
  const [sort, setSort] = useState('latest');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCategory(presetCategory);
    setStatus(presetStatus);
  }, [presetCategory, presetStatus]);

  useEffect(() => {
    setQuery(searchParams.get('q') || '');
  }, [searchParams]);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const list = query.trim()
          ? await api.searchAnime(query.trim())
          : await api.getAnimeList({ sort });
        setAllItems(list);
      } catch {
        setAllItems([]);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [query, sort]);

  const availableGenres = useMemo(() => {
    const set = new Set();
    allItems.forEach((item) => (item.genres || []).forEach((g) => set.add(g)));
    return Array.from(set).sort();
  }, [allItems]);

  const filteredItems = useMemo(() => {
    return allItems
      .filter((item) => {
        if (category !== 'all' && item.category.toLowerCase() !== category.toLowerCase()) {
          return false;
        }
        if (status !== 'all' && item.status.toLowerCase() !== status.toLowerCase()) {
          return false;
        }
        if (
          language !== 'all' &&
          !(item.languages || []).some((l) => l.toLowerCase() === language.toLowerCase())
        ) {
          return false;
        }
        if (
          genre !== 'all' &&
          !(item.genres || []).some((g) => g.toLowerCase() === genre.toLowerCase())
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sort === 'rating') return (b.rating || 0) - (a.rating || 0);
        if (sort === 'year') return (b.releaseYear || 0) - (a.releaseYear || 0);
        return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
      });
  }, [allItems, category, status, language, genre, sort]);

  function handleReset() {
    setQuery('');
    setCategory(presetCategory);
    setStatus(presetStatus);
    setLanguage('all');
    setGenre('all');
    setSort('latest');
    setSearchParams({});
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">{title}</h1>
          <p className="mt-1 text-sm text-slate-400">
            {query ? `Showing search results for "${query}"` : subtitle}
          </p>
        </div>

        <div className="text-xs font-semibold text-slate-400">
          {filteredItems.length} {filteredItems.length === 1 ? 'title' : 'titles'} found
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="mb-8 rounded-2xl border border-white/10 bg-[#101626] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                const val = e.target.value;
                setQuery(val);
                if (val.trim()) {
                  setSearchParams({ q: val });
                } else {
                  setSearchParams({});
                }
              }}
              placeholder="Filter by title, genre, language..."
              className="w-full rounded-xl border border-white/10 bg-[#0B0F19] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-[#7B2CFF]"
            />
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-slate-200 outline-none focus:border-[#7B2CFF]"
          >
            <option value="all">All Categories</option>
            <option value="Anime">Anime</option>
            <option value="Donghua">Donghua</option>
            <option value="Movie">Movies</option>
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-slate-200 outline-none focus:border-[#7B2CFF]"
          >
            <option value="all">All Status</option>
            <option value="Ongoing">Ongoing</option>
            <option value="Completed">Completed</option>
          </select>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Filter by language"
            className="rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-slate-200 outline-none focus:border-[#7B2CFF]"
          >
            <option value="all">All Languages</option>
            <option value="Tamil">Tamil</option>
            <option value="English">English</option>
            <option value="Japanese">Japanese</option>
            <option value="Chinese">Chinese</option>
          </select>

          <div className="flex gap-2">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort results"
              className="w-full rounded-xl border border-white/10 bg-[#0B0F19] px-3 py-2 text-sm text-slate-200 outline-none focus:border-[#7B2CFF]"
            >
              <option value="latest">Latest</option>
              <option value="rating">Top Rated</option>
              <option value="year">Newest Year</option>
            </select>

            <button
              type="button"
              onClick={handleReset}
              title="Reset Filters"
              aria-label="Reset filters"
              className="flex shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0B0F19] px-3 text-slate-300 transition hover:border-[#7B2CFF] hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Genre Chips */}
        {availableGenres.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-3">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-semibold text-slate-400">
              <Filter className="h-3.5 w-3.5" />
              Genres:
            </span>
            <button
              type="button"
              onClick={() => setGenre('all')}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                genre === 'all'
                  ? 'bg-[#7B2CFF] text-white'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              All
            </button>
            {availableGenres.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGenre(g)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  genre === g
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results Grid */}
      {loading ? (
        <SkeletonGrid count={12} />
      ) : filteredItems.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {filteredItems.map((item) => (
            <AnimeCard key={item.id} anime={item} />
          ))}
        </div>
      ) : (
        <EmptyState
          title="No matching titles found"
          description="Try clearing a filter or searching with another keyword."
          actionLabel="Reset Filters"
          onAction={handleReset}
        />
      )}
    </main>
  );
}
