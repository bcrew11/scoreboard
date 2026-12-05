"use client";
import { Plus } from "lucide-react";
import { Button } from "../ui/button";
import { useAddResult, type OpenOptions } from "./add-result-context";

export function AddResultButton({ label = "Add result", variant = "primary", ...options }: OpenOptions & { label?: string; variant?: "primary" | "default" }) {
  const { open, enabled } = useAddResult();
  if (!enabled) return null;
  return <Button variant={variant} onClick={() => open(options)}><Plus size={15} />{label}</Button>;
}
