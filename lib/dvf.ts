import { distanceKm } from "./geo";
import type { City, Sale } from "./types";

// Source principale : l'API de l'application DVF d'Etalab (app.dvf.etalab.gouv.fr), section cadastrale par section.
// Elle suit la dernière publication DVF (5 ans glissants), alors que les fichiers geo-dvf peuvent avoir plusieurs mois de retard.
// Secours : les fichiers geo-dvf par commune et par année.
const APP_DVF = "https://app.dvf.etalab.gouv.fr/api/mutations3";
const CADASTRE = "https://cadastre.data.gouv.fr/bundler/cadastre-etalab/communes";
const DVF_BASE = process.env.DVF_BASE_URL || "https://files.data.gouv.fr/geo-dvf/latest/csv";
export const YEARS_BACK = 6; // fichiers geo-dvf : on tente les 6 dernières années, les absentes sont ignorées

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...data] = rows;
  if (!header) return [];
  return data.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

const num = (v?: string) => (v === undefined || v === "" ? null : Number(String(v).replace(",", ".")));

const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase())
    .replace(/ (De|Du|Des|La|Le|Les|Et|Au|Aux|L'|D')(?=[\s\p{L}])/gu, (m) => m.toLowerCase());

/** Regroupe les lignes par mutation et ne garde que les ventes d'une seule maison. */
export function houseSales(records: Record<string, string>[]): Sale[] {
  const byMutation = new Map<string, Record<string, string>[]>();
  for (const r of records) {
    if (r.nature_mutation !== "Vente") continue;
    const list = byMutation.get(r.id_mutation) ?? [];
    list.push(r);
    byMutation.set(r.id_mutation, list);
  }
  const out: Sale[] = [];
  for (const rows of byMutation.values()) {
    const locals = new Map<string, Record<string, string>>();
    for (const r of rows) if (r.type_local) locals.set(`${r.id_parcelle}|${r.type_local}|${r.surface_reelle_bati}|${r.numero_disposition}`, r);
    const all = [...locals.values()];
    const houses = all.filter((r) => r.type_local === "Maison");
    if (houses.length !== 1 || all.some((r) => r.type_local === "Appartement" || r.type_local.startsWith("Local"))) continue;
    const h = houses[0];
    const price = num(h.valeur_fonciere);
    const surface = num(h.surface_reelle_bati);
    const lat = num(h.latitude);
    const lon = num(h.longitude);
    if (!price || !surface || lat == null || lon == null) continue;
    const parcels = new Map<string, number>();
    for (const r of rows) {
      const s = num(r.surface_terrain);
      if (s) parcels.set(`${r.id_parcelle}|${r.code_nature_culture}`, s);
    }
    const terrain = [...parcels.values()].reduce((a, b) => a + b, 0);
    const numero = h.adresse_numero ? `${parseInt(h.adresse_numero, 10)}${h.adresse_suffixe || ""} ` : "";
    out.push([
      h.date_mutation,
      Math.round(price),
      Math.round(surface),
      num(h.nombre_pieces_principales) || null,
      Math.round(terrain) || null,
      Math.round(lat * 1e6) / 1e6,
      Math.round(lon * 1e6) / 1e6,
      `${numero}${titleCase(h.adresse_nom_voie || "")}`.trim(),
      h.code_commune,
    ]);
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// L'API renvoie « nan » ou « None » pour les champs vides.
const clean = (r: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null || v === "nan" || v === "None" ? "" : String(v)])) as Record<string, string>;

/** Sections cadastrales d'une commune (ex. « 000AB »). */
async function sectionsOf(code: string): Promise<string[]> {
  const res = await fetch(`${CADASTRE}/${code}/geojson/sections`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`cadastre HTTP ${res.status}`);
  const json = (await res.json()) as { features: { properties: { id: string } }[] };
  return json.features.map((f) => f.properties.id.slice(5));
}

/** Toutes les lignes DVF d'une commune, section par section, via l'API de l'application DVF. */
async function apiRecords(code: string) {
  const sections = await sectionsOf(code);
  const records: Record<string, string>[] = [];
  const fetchSection = async (section: string): Promise<boolean> => {
    try {
      const res = await fetch(`${APP_DVF}/${code}/${section}`, { signal: AbortSignal.timeout(12000) });
      if (res.status === 404) return true;
      if (!res.ok) return false;
      const json = (await res.json()) as { mutations: Record<string, unknown>[] };
      records.push(...json.mutations.map(clean));
      return true;
    } catch {
      return false;
    }
  };
  // Premier passage à 3 requêtes en parallèle, puis les sections en échec une par une, avec une pause croissante.
  let failed: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < sections.length) {
      const section = sections[next++];
      if (!(await fetchSection(section))) failed.push(section);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  for (let round = 1; round <= 3 && failed.length; round++) {
    await sleep(1500 * round);
    const retry = failed;
    failed = [];
    for (const section of retry) {
      if (!(await fetchSection(section))) failed.push(section);
      await sleep(250);
    }
  }
  return { records, sections: sections.length, failed };
}

/** Ventes de maisons d'une commune, sur toute la période publiée, dans le rayon autour du centre. */
export async function communeSales(code: string, center: { lat: number; lon: number }, radiusKm: number) {
  const inRadius = (sales: Sale[]) => sales.filter((s) => distanceKm(center.lat, center.lon, s[5], s[6]) <= radiusKm);
  let why = "";
  try {
    const api = await apiRecords(code);
    if (api.failed.length === 0) {
      return { rows: inRadius(houseSales(api.records)), files: api.sections, errors: [] as string[], source: "app.dvf.etalab.gouv.fr" };
    }
    why = `sections sans réponse : ${api.failed.join(", ")}`;
  } catch (e) {
    why = (e as Error).message;
  }
  const fallback = await geoDvfSales(code, center, radiusKm);
  return { ...fallback, errors: [`API DVF : ${why}`, ...fallback.errors], source: "geo-dvf" };
}

/** Secours : fichiers geo-dvf par année. */
async function geoDvfSales(code: string, center: { lat: number; lon: number }, radiusKm: number) {
  const now = new Date().getFullYear();
  const dep = code.startsWith("97") ? code.slice(0, 3) : code.slice(0, 2);
  const rows: Sale[] = [];
  let files = 0;
  const errors: string[] = [];
  await Promise.all(
    Array.from({ length: YEARS_BACK + 1 }, (_, i) => now - i).map(async (year) => {
      const url = `${DVF_BASE}/${year}/communes/${dep}/${code}.csv`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(40000) });
        if (res.status === 404) return;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const sales = houseSales(parseCsv(await res.text()));
        rows.push(...sales.filter((s) => distanceKm(center.lat, center.lon, s[5], s[6]) <= radiusKm));
        files++;
      } catch (e) {
        errors.push(`${year} : ${(e as Error).message}`);
      }
    }),
  );
  return { rows, files, errors };
}

/** Mairie de la commune (Annuaire de l'administration), sinon centre de la commune (API Géo). */
export async function findCenter(city: City): Promise<{ lat: number; lon: number; source: "mairie" | "centre de la commune" }> {
  try {
    const where = encodeURIComponent(`code_insee_commune="${city.code}" and pivot like "mairie"`);
    const res = await fetch(
      `https://api-lannuaire.service-public.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/records?where=${where}&limit=5`,
      { signal: AbortSignal.timeout(10000) },
    );
    const json = (await res.json()) as { results?: { nom?: string; adresse?: string }[] };
    const mairie = json.results?.find((r) => /^mairie/i.test(r.nom ?? "") && !/annexe|déléguée/i.test(r.nom ?? "")) ?? json.results?.[0];
    const adresses = mairie?.adresse ? (JSON.parse(mairie.adresse) as { latitude?: string; longitude?: string }[]) : [];
    const a = adresses.find((x) => x.latitude && x.longitude);
    if (a) return { lat: Number(a.latitude), lon: Number(a.longitude), source: "mairie" };
  } catch {
    /* on passe au centre de la commune */
  }
  const res = await fetch(`https://geo.api.gouv.fr/communes/${city.code}?fields=centre`, { signal: AbortSignal.timeout(10000) });
  const json = (await res.json()) as { centre: { coordinates: [number, number] } };
  return { lon: json.centre.coordinates[0], lat: json.centre.coordinates[1], source: "centre de la commune" };
}

/** Communes dont une partie peut se trouver dans le rayon (centre de commune à moins de rayon + 6 km). */
export async function communesAround(center: { lat: number; lon: number }, radiusKm: number): Promise<Record<string, string>> {
  const res = await fetch("https://geo.api.gouv.fr/communes?fields=nom,code,centre&format=json", { signal: AbortSignal.timeout(30000) });
  const all = (await res.json()) as { nom: string; code: string; centre?: { coordinates: [number, number] } }[];
  const out: Record<string, string> = {};
  for (const c of all) {
    if (!c.centre) continue;
    const [lon, lat] = c.centre.coordinates;
    if (distanceKm(center.lat, center.lon, lat, lon) <= radiusKm + 6) out[c.code] = c.nom;
  }
  return out;
}
