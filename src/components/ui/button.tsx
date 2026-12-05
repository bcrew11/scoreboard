import Link from "next/link";
import { cn } from "./cn";

type Variant = "default" | "primary" | "ghost" | "danger" | "accent";
type Size = "sm" | "md" | "lg";

const base = "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors duration-150 select-none disabled:opacity-40 disabled:pointer-events-none active:scale-[0.98] transition-transform";
const variants: Record<Variant, string> = {
  default: "border border-line bg-surface text-fg hover:bg-hover",
  primary: "bg-fg text-bg hover:opacity-90",
  accent: "bg-accent text-accent-fg hover:opacity-90",
  ghost: "text-fg-2 hover:text-fg hover:bg-hover",
  danger: "border border-line text-fg hover:bg-hover hover:border-fg-3",
};
const sizes: Record<Size, string> = { sm: "h-8 px-3 text-[13px]", md: "h-9 px-3.5 text-sm", lg: "h-12 px-5 text-base" };

export function buttonClass(variant: Variant = "default", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

export function Button({ variant = "default", size = "md", className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type="button" className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({ variant = "default", size = "md", className, ...props }: React.ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
