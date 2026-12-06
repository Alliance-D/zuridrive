// Skeleton Loading Components

export function CardSkeleton() {
  return (
    <div className="bg-sand-dark rounded-lg h-64 animate-pulse" />
  );
}

export function TextSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2">
      {[...Array(lines)].map((_, i) => (
        <div
          key={i}
          className={`bg-sand-dark rounded h-4 animate-pulse ${
            i === lines - 1 ? "w-3/4" : "w-full"
          }`}
        />
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {[...Array(rows)].map((_, i) => (
        <div key={i} className="h-12 bg-sand-dark rounded animate-pulse" />
      ))}
    </div>
  );
}
