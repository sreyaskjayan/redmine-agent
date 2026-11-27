import type { SearchParams } from "./data";

/** `path` with the current query, changed by `changes` (an empty or undefined value removes the key). */
export function hrefWith(path: string, current: SearchParams, changes: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) if (typeof v === "string" && v) params.set(k, v);
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined || v === "") params.delete(k);
    else params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export const cn = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(" ");
