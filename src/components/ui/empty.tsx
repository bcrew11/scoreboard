import { cn } from "./cn";

export function EmptyState({ title, children, action, className }: { title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-10 text-center", className)}>
      <div aria-hidden className="mb-1 grid grid-cols-3 gap-[3px] opacity-60">
        {Array.from({ length: 9 }, (_, i) => <span key={i} className={cn("h-1.5 w-1.5 rounded-[1px]", i === 4 ? "bg-fg-3" : "bg-line")} />)}
      </div>
      <p className="text-sm font-medium text-fg">{title}</p>
      {children && <div className="max-w-sm text-[13px] text-fg-2">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

export function ErrorState({ title = "Something went wrong", children }: { title?: string; children?: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-lg border border-line bg-surface px-4 py-6 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="mt-1 text-[13px] text-fg-2">{children}</div>}
    </div>
  );
}
