import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";

export default function NotFound() {
  return <AuthShell title="Not found"><p className="text-sm text-fg-2">That page does not exist. <Link href="/" className="text-fg underline">Go to Overview</Link>.</p></AuthShell>;
}
