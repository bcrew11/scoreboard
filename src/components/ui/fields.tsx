import { cn } from "./cn";

export const inputClass = "h-10 w-full rounded-md border border-line bg-bg-2 px-3 text-sm text-fg placeholder:text-fg-3 focus:border-fg-3 focus:outline-none";

export function Field({ label, hint, error, children, htmlFor, className }: { label: string; hint?: string; error?: string | null; children: React.ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-fg-2">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-fg-3">{hint}</p>}
      {error && <p className="text-xs text-fg" role="alert">{error}</p>}
    </div>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputClass, props.className)} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(inputClass, "appearance-none pr-8", props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(inputClass, "h-auto min-h-20 py-2", props.className)} />;
}

export function Checkbox({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-fg-2">
      <input type="checkbox" {...props} className="h-4 w-4 accent-[var(--fg)]" />
      {label}
    </label>
  );
}
