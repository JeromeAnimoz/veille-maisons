// Évaluation d'une annonce selon les critères d'une personne (utilisée par le site et par la veille du matin).
import type { Kind, Verdict } from "./types";

export type Prefs = {
  prixMin: number | null;
  prixMax: number | null;
  surfaceMin: number | null;
  surfaceMax: number | null;
  travauxM2: number; // coût estimé des travaux, en €/m²
  seuil: number; // écart (en %) à partir duquel une annonce est une « bonne affaire », ex. 15
};

export const DEFAULT_PREFS: Prefs = {
  prixMin: null,
  prixMax: null,
  surfaceMin: 90,
  surfaceMax: 140,
  travauxM2: 1500,
  seuil: 15,
};

/** Des travaux sont comptés quand l'annonce en parle, ou quand rien n'indique une maison récente ou sans travaux. */
export const hasWorks = (etat: string) => etat === "Travaux à prévoir" || etat === "Travaux supposés" || etat === "Ancienne";

type Evaluable = {
  price: number;
  square: number;
  etat: string;
  kind: Kind;
  refM2: number | null;
  duplicateOf: string | null;
};

export function evaluate(ad: Evaluable, prefs: Prefs) {
  const works = hasWorks(ad.etat) ? Math.round(ad.square * prefs.travauxM2) : null;
  const totalPrice = ad.price + (works ?? 0);
  const m2 = ad.price / ad.square;
  const totalM2 = totalPrice / ad.square;
  const gap = ad.refM2 ? m2 / ad.refM2 - 1 : null;
  const totalGap = ad.refM2 ? totalM2 / ad.refM2 - 1 : null;
  let verdict: Verdict;
  if (ad.kind !== "Revente") verdict = "Non comparable";
  else if (ad.duplicateOf) verdict = "Doublon";
  else if (totalGap == null) verdict = "Non comparable";
  else if (totalGap <= -prefs.seuil / 100) verdict = "Bonne affaire";
  else if (totalGap <= -0.05) verdict = "Sous le marché";
  else if (totalGap < 0.1) verdict = "Prix de marché";
  else verdict = "Au-dessus du marché";
  return { works, totalPrice, m2, totalM2, gap, totalGap, verdict };
}

export function matchesPrefs(ad: { price: number; square: number }, prefs: Prefs) {
  return (
    (prefs.prixMin == null || ad.price >= prefs.prixMin) &&
    (prefs.prixMax == null || ad.price <= prefs.prixMax) &&
    (prefs.surfaceMin == null || ad.square >= prefs.surfaceMin) &&
    (prefs.surfaceMax == null || ad.square <= prefs.surfaceMax)
  );
}
