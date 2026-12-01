export function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/5 bg-[#111828]">
      <div className="aspect-[3/4] w-full skeleton-shimmer" />
      <div className="space-y-2 p-3">
        <div className="h-4 w-4/5 rounded skeleton-shimmer" />
        <div className="flex justify-between">
          <div className="h-3 w-12 rounded skeleton-shimmer" />
          <div className="h-3 w-16 rounded skeleton-shimmer" />
        </div>
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 6 }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {Array.from({ length: count }).map((_, idx) => (
        <SkeletonCard key={idx} />
      ))}
    </div>
  );
}
