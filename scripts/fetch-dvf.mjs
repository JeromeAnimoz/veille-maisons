// Télécharge les ventes DVF géolocalisées (Etalab) de Vannes et des communes voisines,
// garde les ventes de maisons des 48 derniers mois et écrit public/data/dvf-maisons.json.
// Lancé automatiquement avant chaque build (npm run build) : chaque déploiement remet les ventes à jour.
import { promises as fs } from "fs";
import path from "path";

const COMMUNES = {
  "56260": "Vannes",
  "56243": "Séné",
  "56206": "Saint-Avé",
  "56003": "Arradon",
  "56164": "Ploeren",
  "56158": "Plescop",
  "56251": "Theix-Noyalo",
  "56231": "Saint-Nolff",
};
const MONTHS_KEPT = 48; // les fichiers DVF ont 6 à 12 mois de retard : on garde de la marge
const OUT = path.join(process.cwd(), "public", "data", "dvf-maisons.json");
const BASE = process.env.DVF_BASE_URL || "https://files.data.gouv.fr/geo-dvf/latest/csv";

export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...data] = rows;
  return data.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

const num = (v) => (v === undefined || v === "" ? null : Number(String(v).replace(",", ".")));

/** Regroupe les lignes par mutation et ne garde que les ventes d'une seule maison. */
export function houseSales(records) {
  const byMutation = new Map();
  for (const r of records) {
    if (r.nature_mutation !== "Vente") continue;
    const list = byMutation.get(r.id_mutation) ?? [];
    list.push(r);
    byMutation.set(r.id_mutation, list);
  }
  const out = [];
  for (const rows of byMutation.values()) {
    const locals = new Map();
    for (const r of rows) {
      if (!r.type_local) continue;
      locals.set(`${r.id_parcelle}|${r.type_local}|${r.surface_reelle_bati}|${r.numero_disposition}`, r);
    }
    const all = [...locals.values()];
    const houses = all.filter((r) => r.type_local === "Maison");
    if (houses.length !== 1 || all.some((r) => r.type_local === "Appartement" || r.type_local.startsWith("Local"))) continue;
    const h = houses[0];
    const price = num(h.valeur_fonciere), surface = num(h.surface_reelle_bati);
    const lat = num(h.latitude), lon = num(h.longitude);
    if (!price || !surface || lat == null || lon == null) continue;
    const parcels = new Map();
    for (const r of rows) {
      const s = num(r.surface_terrain);
      if (s) parcels.set(`${r.id_parcelle}|${r.code_nature_culture}`, s);
    }
    const terrain = [...parcels.values()].reduce((a, b) => a + b, 0);
    const numero = h.adresse_numero ? `${parseInt(h.adresse_numero, 10)}${h.adresse_suffixe || ""} ` : "";
    const voie = (h.adresse_nom_voie || "").toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase())
      .replace(/ (De|Du|Des|La|Le|Les|Et|Au|Aux|L'|D')(?=[\s\p{L}])/gu, (m) => m.toLowerCase());
    out.push([
      h.date_mutation,
      Math.round(price),
      Math.round(surface),
      num(h.nombre_pieces_principales) || null,
      Math.round(terrain) || null,
      Math.round(lat * 1e6) / 1e6,
      Math.round(lon * 1e6) / 1e6,
      `${numero}${voie}`.trim(),
      h.code_commune,
    ]);
  }
  return out;
}

async function main() {
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth() - MONTHS_KEPT, 1).toISOString().slice(0, 10);
  const years = [];
  for (let y = now.getFullYear() - Math.ceil(MONTHS_KEPT / 12) - 1; y <= now.getFullYear(); y++) years.push(y);

  const rows = [];
  let ok = 0, failed = 0;
  for (const year of years) {
    for (const code of Object.keys(COMMUNES)) {
      const url = `${BASE}/${year}/communes/${code.slice(0, 2)}/${code}.csv`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (res.status === 404) continue;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        rows.push(...houseSales(parseCsv(await res.text())).filter((r) => r[0] >= since));
        ok++;
      } catch (e) {
        failed++;
        console.warn(`DVF : échec pour ${url} (${e.message})`);
      }
    }
  }

  if (ok === 0) {
    console.warn("DVF : aucun fichier téléchargé, le fichier existant est conservé.");
    try { await fs.access(OUT); } catch {
      await fs.mkdir(path.dirname(OUT), { recursive: true });
      await fs.writeFile(OUT, JSON.stringify({ generatedAt: now.toISOString(), latestDate: null, communes: COMMUNES, rows: [] }));
    }
    return;
  }
  rows.sort((a, b) => b[0].localeCompare(a[0]));
  const latestDate = rows[0]?.[0] ?? null;
  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(
    OUT,
    JSON.stringify({
      generatedAt: now.toISOString(),
      latestDate,
      communes: COMMUNES,
      columns: ["date", "prix", "surface", "pieces", "terrain", "lat", "lon", "adresse", "commune"],
      rows,
    }),
  );
  console.log(`DVF : ${rows.length} ventes de maisons écrites (${ok} fichiers, ${failed} échecs, dernière vente ${latestDate}).`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
