import it from "../../design/i18n/it.json";

/**
 * String catalogue. Screens only ever call t(key); adding English means adding en.json here
 * with the same keys, without touching screen logic.
 */
export type Catalogue = Record<string, string>;
const CATALOGUES: Record<string, Catalogue> = { it };
export const DEFAULT_LOCALE = "it";

let current: Catalogue = it;
export let locale = DEFAULT_LOCALE;

export function setLocale(l: string): void {
  current = CATALOGUES[l] ?? it;
  locale = CATALOGUES[l] ? l : DEFAULT_LOCALE;
}

/** Looks up a key and fills {placeholders}. Unknown keys return the key itself so gaps are visible in tests. */
export function t(key: string, vars: Record<string, string | number> = {}): string {
  const s = current[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, x: string) => (x in vars ? String(vars[x]) : `{${x}}`));
}

export function hasKey(key: string): boolean {
  return key in current;
}

/** Decimal score in the locale's style ("1,5"). */
export function fmtNumber(n: number): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n);
}
