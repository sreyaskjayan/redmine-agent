export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse p-6 lg:p-8" aria-busy="true" aria-label="Loading">
      <div className="mb-2 h-7 w-40 rounded bg-slate-200" />
      <div className="mb-8 h-4 w-72 rounded bg-slate-100" />
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex gap-4 border-b border-slate-100 px-4 py-4 last:border-0">
            <div className="h-4 w-12 rounded bg-slate-100" />
            <div className="h-4 flex-1 rounded bg-slate-100" />
            <div className="h-4 w-24 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
