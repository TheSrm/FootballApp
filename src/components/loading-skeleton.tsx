export function LoadingSkeleton() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-14 pt-7">
      <div className="border-b border-ink/20 pb-4">
        <div className="h-4 w-32 animate-pulse bg-rule/40" />
        <div className="mt-3 h-10 w-64 animate-pulse bg-rule/40" />
      </div>
      <section className="mt-6">
        <div className="h-6 w-24 animate-pulse bg-rule/40" />
        <div className="mt-3 space-y-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 animate-pulse bg-rule/20" />
          ))}
        </div>
      </section>
    </main>
  );
}