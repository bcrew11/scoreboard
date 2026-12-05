import { Wordmark } from "../layout/wordmark";

export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="safe-top flex min-h-dvh items-center justify-center px-5">
      <div className="w-full max-w-sm">
        <div className="mb-10"><Wordmark /></div>
        <h1 className="mb-6 text-xl font-semibold tracking-tight">{title}</h1>
        {children}
      </div>
    </main>
  );
}
