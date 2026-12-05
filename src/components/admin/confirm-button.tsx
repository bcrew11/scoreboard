"use client";
import { buttonClass } from "../ui/button";

/** Submit button that asks for explicit confirmation before a dangerous action. */
export function ConfirmButton({ message, children, variant = "danger", size = "sm" }: { message: string; children: React.ReactNode; variant?: "danger" | "default" | "ghost" | "primary"; size?: "sm" | "md" }) {
  return (
    <button type="submit" className={buttonClass(variant, size)} onClick={(e) => { if (!confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
