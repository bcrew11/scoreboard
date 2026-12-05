/**
 * Accent library and team-inspired colorways. These are color palettes only:
 * no logos, wordmarks or team imagery, and not officially licensed themes.
 */
import { ensureContrast, isHex, onColor } from "./color";

export interface AccentPreset {
  id: string;
  name: string;
  primary: string;
  /** Optional secondary chart accent. */
  secondary?: string;
}

export const ACCENTS: AccentPreset[] = [
  { id: "white", name: "White", primary: "#F2F2F2" },
  { id: "silver", name: "Silver", primary: "#A8ADB5" },
  { id: "slate", name: "Slate", primary: "#94A3B8" },
  { id: "volt", name: "Volt", primary: "#D9FA68" },
  { id: "lime", name: "Lime", primary: "#A3E635" },
  { id: "emerald", name: "Emerald", primary: "#34D399" },
  { id: "mint", name: "Mint", primary: "#83D6AC" },
  { id: "forest", name: "Forest", primary: "#4D946A" },
  { id: "teal", name: "Teal", primary: "#2DD4BF" },
  { id: "cyan", name: "Cyan", primary: "#22D3EE" },
  { id: "ice", name: "Ice", primary: "#8CB8F8" },
  { id: "sky", name: "Sky", primary: "#38BDF8" },
  { id: "royal", name: "Royal", primary: "#5275FF" },
  { id: "indigo", name: "Indigo", primary: "#818CF8" },
  { id: "violet", name: "Violet", primary: "#A78BFA" },
  { id: "lavender", name: "Lavender", primary: "#C4B5FD" },
  { id: "magenta", name: "Magenta", primary: "#E879F9" },
  { id: "pink", name: "Pink", primary: "#F472B6" },
  { id: "rose", name: "Rose", primary: "#FB7185" },
  { id: "red", name: "Red", primary: "#F05252" },
  { id: "crimson", name: "Crimson", primary: "#C92F48" },
  { id: "orange", name: "Orange", primary: "#FB923C" },
  { id: "amber", name: "Amber", primary: "#F2BA59" },
  { id: "gold", name: "Gold", primary: "#E4CD87" },
  { id: "copper", name: "Copper", primary: "#D08A5C" },
  { id: "sand", name: "Sand", primary: "#CFC1A1" },
];

export interface TeamColorway extends AccentPreset {
  secondary: string;
  /** Raw team colors, shown as swatches in settings. */
  swatches: string[];
}

export const TEAMS: TeamColorway[] = [
  { id: "auburn-tigers", name: "Auburn Tigers", primary: "#E87722", secondary: "#0C2340", swatches: ["#0C2340", "#E87722"] },
  { id: "philadelphia-phillies", name: "Philadelphia Phillies", primary: "#E81828", secondary: "#002D72", swatches: ["#E81828", "#002D72", "#FFFFFF"] },
  { id: "new-orleans-saints", name: "New Orleans Saints", primary: "#D3BC8D", secondary: "#101820", swatches: ["#D3BC8D", "#101820"] },
  { id: "green-bay-packers", name: "Green Bay Packers", primary: "#FFB612", secondary: "#203731", swatches: ["#203731", "#FFB612"] },
  { id: "atlanta-braves", name: "Atlanta Braves", primary: "#CE1141", secondary: "#13274F", swatches: ["#CE1141", "#13274F"] },
  { id: "montreal-canadiens", name: "Montreal Canadiens", primary: "#AF1E2D", secondary: "#192168", swatches: ["#AF1E2D", "#192168", "#FFFFFF"] },
];

export const DEFAULT_ACCENT = "ice";

export interface AppearancePrefs {
  mode: "dark" | "light" | "system";
  accent: string;
  customAccent: string | null;
  customSecondary: string | null;
  swapAccents: boolean;
  motion: "system" | "reduce" | "full";
}

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  mode: "dark",
  accent: DEFAULT_ACCENT,
  customAccent: null,
  customSecondary: null,
  swapAccents: false,
  motion: "system",
};

export const BACKGROUNDS = { dark: "#0A0A0A", light: "#FAFAFA" } as const;
export const SURFACES = { dark: "#141414", light: "#FFFFFF" } as const;

export function findPreset(id: string): AccentPreset | TeamColorway | undefined {
  return ACCENTS.find((a) => a.id === id) ?? TEAMS.find((t) => t.id === id);
}

/** Resolve raw primary/secondary colors for preferences (before contrast adjustment). */
export function rawColors(p: AppearancePrefs): { primary: string; secondary: string | null } {
  let primary: string, secondary: string | null;
  if (p.accent === "custom" && isHex(p.customAccent)) {
    primary = p.customAccent;
    secondary = isHex(p.customSecondary) ? p.customSecondary : null;
  } else {
    const preset = findPreset(p.accent) ?? findPreset(DEFAULT_ACCENT)!;
    primary = preset.primary;
    secondary = preset.secondary ?? null;
  }
  if (p.swapAccents && secondary) [primary, secondary] = [secondary, primary];
  return { primary, secondary };
}

/**
 * CSS custom properties for a scheme. Accents are lifted (on dark) or
 * deepened (on light) until they meet WCAG AA contrast against both the page
 * background and card surfaces, so a navy secondary becomes an accessible blue.
 */
export function themeVars(p: AppearancePrefs, scheme: "dark" | "light"): Record<string, string> {
  const { primary, secondary } = rawColors(p);
  const bg = BACKGROUNDS[scheme];
  const surface = SURFACES[scheme];
  const fit = (c: string) => ensureContrast(ensureContrast(c, bg, 4.5), surface, 4.5);
  const accent = fit(primary);
  const accent2 = secondary ? fit(secondary) : scheme === "dark" ? "#A0A0A0" : "#5C5C5C";
  return {
    "--accent": accent,
    "--accent-2": accent2,
    "--accent-fg": onColor(accent),
    "--accent-raw": primary,
  };
}

export function varsToCss(vars: Record<string, string>): string {
  return Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";");
}
