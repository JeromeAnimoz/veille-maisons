import { distanceKm, median } from "./geo";
import type { DvfZone } from "./types";

// Prix de référence d'une annonce : médiane du prix au m² des maisons de surface comparable
// vendues autour du bien (DVF), sur les 36 derniers mois publiés.
const MIN_SALES = 6;
const MONTHS = 36;

type Located = { lat?: number | null; lng?: number | null; locationType?: string | null; square: number };

export function prepareZone(zone: DvfZone | null) {
  if (!zone || !zone.rows.length) return null;
  const latest = zone.latestDate ? new Date(zone.latestDate) : new Date();
  latest.setMonth(latest.getMonth() - MONTHS);
  const since = latest.toISOString().slice(0, 10);
  // Prix au m² plausibles uniquement (écarte parts de biens, ventes familiales, grandes propriétés).
  const sales = zone.rows
    .filter((r) => r[0] >= since)
    .map((r) => ({ m2: r[1] / r[2], surface: r[2], lat: r[5], lon: r[6] }))
    .filter((s) => s.m2 >= 1000 && s.m2 <= 12000);
  return { sales, center: zone.center, radiusKm: zone.radiusKm };
}
export type PreparedZone = NonNullable<ReturnType<typeof prepareZone>>;

export function referenceFor(ad: Located, z: PreparedZone | null) {
  if (!z) return { refM2: null, refN: 0, refSource: "Ventes DVF non chargées", inZone: null, distanceKm: null };
  const comparable = z.sales.filter((s) => s.surface >= ad.square * 0.75 && s.surface <= ad.square * 1.33);
  const precise = ad.locationType === "street" || ad.locationType === "streetNumber";
  const located = ad.lat != null && ad.lng != null && ad.locationType !== "city";
  const dist = located ? distanceKm(z.center.lat, z.center.lon, ad.lat!, ad.lng!) : null;
  const inZone = dist == null ? null : dist <= z.radiusKm;

  if (located) {
    // Adresse connue : 1 km puis 2 km. Quartier seulement (position approximative) : 1,5 km puis 3 km.
    for (const r of precise ? [1, 2] : [1.5, 3]) {
      const near = comparable.filter((s) => distanceKm(ad.lat!, ad.lng!, s.lat, s.lon) <= r);
      if (near.length >= MIN_SALES)
        return {
          refM2: median(near.map((s) => s.m2)),
          refN: near.length,
          refSource: `${near.length} ventes à moins de ${String(r).replace(".", ",")} km`,
          inZone,
          distanceKm: dist,
        };
    }
  }
  const pool = comparable.length >= MIN_SALES ? comparable : z.sales;
  return {
    refM2: median(pool.map((s) => s.m2)),
    refN: pool.length,
    refSource: located ? `${pool.length} ventes dans le rayon de la recherche` : `${pool.length} ventes de la zone (localisation imprécise)`,
    inZone,
    distanceKm: dist,
  };
}
