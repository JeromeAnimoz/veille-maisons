import { archiveSearch, recompute } from "@/lib/analyse";
import { canEdit } from "@/lib/auth";
import { readSettings, writeSettings } from "@/lib/settings";
import { readJson, readStore, writeJson, writeStore } from "@/lib/store";
import type { DvfZone, Sale } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Étape 3 : assemble les ventes, active la nouvelle recherche et recalcule les annonces.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { code?: string; searchId?: string };
  const settings = await readSettings();
  if (!canEdit(req, settings, body.code)) return Response.json({ error: "Code incorrect." }, { status: 403 });
  const p = settings.pending;
  if (!p || p.searchId !== body.searchId) return Response.json({ error: "Changement de recherche introuvable : recommence." }, { status: 409 });

  const rows: Sale[] = [];
  const missing: string[] = [];
  for (const code of Object.keys(p.communes)) {
    const part = await readJson<Sale[]>(`dvf-parts/${p.searchId}/${code}.json`);
    if (part) rows.push(...part);
    else missing.push(p.communes[code]);
  }
  if (!rows.length) return Response.json({ error: "Aucune vente DVF téléchargée : recommence dans un instant." }, { status: 502 });
  rows.sort((a, b) => b[0].localeCompare(a[0]));
  const used = new Set(rows.map((r) => r[8]));
  const zone: DvfZone = {
    searchId: p.searchId,
    generatedAt: new Date().toISOString(),
    latestDate: rows[0][0],
    center: { lat: p.center.lat, lon: p.center.lon },
    radiusKm: settings.radiusKm,
    communes: Object.fromEntries(Object.entries(p.communes).filter(([c]) => used.has(c))),
    rows,
  };
  await writeJson("dvf-zone.json", zone);

  const store = await readStore();
  const cityChanged = p.city.code !== settings.city.code;
  if (cityChanged) {
    archiveSearch(store, settings.searchId);
    settings.history = [
      ...settings.history,
      { searchId: settings.searchId, city: settings.city.nom, from: settings.updatedAt, to: new Date().toISOString() },
    ];
  }
  Object.assign(settings, { searchId: p.searchId, city: p.city, center: p.center, pending: null });
  recompute(store, zone, settings);
  await Promise.all([writeStore(store), writeSettings(settings)]);
  return Response.json({ ok: true, ville: p.city.nom, ventes: rows.length, communes: Object.keys(zone.communes).length, manquantes: missing, cityChanged });
}
