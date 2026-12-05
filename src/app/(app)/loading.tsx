import { Skeleton } from "@/components/ui/empty";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Skeleton className="mb-6 h-7 w-48" />
      <div className="mb-4 grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-5 md:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => <div key={i}><Skeleton className="h-3 w-16" /><Skeleton className="mt-2 h-8 w-20" /></div>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-lg border border-line bg-surface p-4 lg:col-span-7">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="mb-3 h-5 w-full" />)}</div>
        <div className="rounded-lg border border-line bg-surface p-4 lg:col-span-5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="mb-3 h-5 w-full" />)}</div>
      </div>
    </div>
  );
}
