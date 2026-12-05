import { createHash } from "crypto";
import { readJson, writeJson } from "./store";
import { DEFAULT_PREFS } from "./evaluate";
import type { City, Settings } from "./types";

// Recherche par défaut : Vannes, centre = mairie (place Maurice-Marchais).
export const DEFAULT_SETTINGS: Settings = {
  searchId: "56260",
  city: { code: "56260", nom: "Vannes", codesPostaux: ["56000"], departement: "56" },
  center: { lat: 47.65835, lon: -2.76097, source: "mairie" },
  radiusKm: 5,
  codeHash: null,
  updatedAt: "2026-12-05T00:00:00.000Z",
  notifyPrefs: DEFAULT_PREFS,
  pending: null,
  history: [],
};

// Surface relevée sur Leboncoin : large, chacun filtre ensuite selon ses propres critères.
export const COLLECT_SQUARE = "50-300";

export async function readSettings(): Promise<Settings> {
  const s = await readJson<Settings>("settings.json");
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
}

export const writeSettings = (s: Settings) => writeJson("settings.json", { ...s, updatedAt: new Date().toISOString() });

export const hashCode = (code: string) => createHash("sha256").update(`veille-maisons:${code.trim()}`).digest("hex");

export function leboncoinSearchUrl(city: City) {
  // Une entrée « Ville_CodePostal » par code postal couvre toute la commune.
  const locations = city.codesPostaux.map((cp) => `${city.nom.replace(/ /g, "-")}_${cp}`).join(",");
  return `https://www.leboncoin.fr/recherche?category=9&locations=${locations}&real_estate_type=1&square=${COLLECT_SQUARE}`;
}

/** Réglages publics (sans le code). */
export function publicSettings(s: Settings) {
  return {
    searchId: s.searchId,
    city: s.city,
    center: s.center,
    radiusKm: s.radiusKm,
    hasCode: Boolean(s.codeHash),
    notifyPrefs: s.notifyPrefs,
    updatedAt: s.updatedAt,
    searchUrl: leboncoinSearchUrl(s.city),
    pending: s.pending ? { city: s.pending.city, startedAt: s.pending.startedAt } : null,
    history: s.history,
  };
}
export type PublicSettings = ReturnType<typeof publicSettings>;
