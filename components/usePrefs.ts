"use client";

import { useEffect, useState } from "react";
import { DEFAULT_PREFS, type Prefs } from "@/lib/evaluate";

const KEY = "veille-maisons:criteres";

/** Critères personnels, gardés dans le navigateur : chacun a les siens. */
export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) });
    } catch {
      /* navigateur sans stockage : on garde les valeurs par défaut */
    }
    setLoaded(true);
  }, []);

  const update = (next: Prefs) => {
    setPrefs(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* rien à faire : les critères valent pour cette visite */
    }
  };
  return { prefs, setPrefs: update, loaded };
}
