import { AuthShell } from "@/components/auth/auth-shell";

export const metadata = { title: "Setup required" };

export default function SetupPage() {
  return (
    <AuthShell title="Setup required">
      <div className="flex flex-col gap-3 text-sm text-fg-2">
        <p>Scoreboard is not connected to a database yet.</p>
        <ol className="list-decimal pl-5">
          <li>Create a Supabase project and run the migrations in <code className="mono text-fg">supabase/migrations</code>.</li>
          <li>Copy <code className="mono text-fg">.env.example</code> to <code className="mono text-fg">.env.local</code> and fill in the project URL and keys.</li>
          <li>Restart the server.</li>
        </ol>
        <p>The README walks through each step.</p>
      </div>
    </AuthShell>
  );
}
