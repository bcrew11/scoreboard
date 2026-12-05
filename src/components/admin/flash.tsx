export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const error = typeof sp.error === "string" ? sp.error : null;
  if (!ok && !error) return null;
  return <p role={error ? "alert" : "status"} className={`mb-4 rounded-md border px-3 py-2 text-sm ${error ? "border-fg-3 text-fg" : "border-line text-fg-2"}`}>{error ?? ok}</p>;
}
