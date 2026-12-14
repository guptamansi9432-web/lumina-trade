export default function AppLoading() {
  return (
    <div role="status" aria-label="Loading records" className="space-y-6 motion-safe:animate-pulse">
      <div className="h-8 w-48 rounded bg-slate-200 dark:bg-slate-800" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card h-28 p-5">
            <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="mt-4 h-8 w-32 rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>
      <div className="card h-72 p-5">
        <div className="h-5 w-40 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="mt-4 space-y-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-9 rounded bg-slate-100 dark:bg-slate-800/60" />
          ))}
        </div>
      </div>
    </div>
  )
}
