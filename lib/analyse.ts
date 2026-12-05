import refs from "./references.json";
import type { Ad, Etat, Kind, RawAd, Store, Verdict } from "./types";

export const WORKS_PER_M2 = 1500; // estimation forfaitaire des travaux, en €/m²
export const DEAL_THRESHOLD = -0.15; // écart à partir duquel une annonce est une « bonne affaire »

type Refs = {
  zoneMedian: number;
  medianLast24m: number;
  nVentes: number;
  sections: Record<string, { n: number; median: number }>;
  districts: Record<string, { sections: string[]; median: number }>;
  zoneSections: string[];
};
export const REFS = refs as Refs;

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ");

function excerpt(text: string, re: RegExp): string | null {
  const m = re.exec(text);
  if (!m) return null;
  const start = Math.max(0, text.lastIndexOf(" ", Math.max(0, m.index - 40)));
  const end = Math.min(text.length, m.index + m[0].length + 45);
  const cut = text.slice(start, end).trim();
  return (start > 0 ? "… " : "") + cut + (end < text.length ? " …" : "");
}

const WORKS = [
  /travaux (sont |seront )?a (prevoir|envisager)/,
  /a renover/,
  /renovation (complete |totale |globale |energetique )?a prevoir/,
  /a rafraichir/,
  /rafraichissement (est |sont )?a prevoir/,
  /prevoir (des |quelques |un |une )?(travaux|rafraichissements?|renovation)/,
  /a restaurer/,
  /a remettre au gout du jour/,
  /a moderniser/,
  /a rehabiliter/,
  /necessit(e|ant) (des |quelques |un |une )?(travaux|rafraichissement|renovation)/,
  /travaux de renovation a/,
  /gros travaux/,
  /a remettre en etat/,
];
const NO_WORKS = /(aucun|aucuns|pas de|sans|zero) (gros )?travaux/;
const RECENT = [
  /(construction|maison|villa|pavillon|habitation) (tres |assez |plutot |de )?recente/,
  /recente construction/,
  /\bre ?2020\b/,
  /\brt ?2012\b/,
  /construite? en 20[12]\d/,
  /(maison|villa|construction) neuve/,
  /garantie decennale/,
  /moins de (5|6|7|8|9|10) ans/,
  /\bbbc\b/,
  /(livree|achevee) en 20[12]\d/,
];

export function classify(raw: RawAd): { etat: Etat; mention: string | null; kind: Kind } {
  const text = norm(`${raw.subject ?? ""} \n ${raw.body ?? ""}`);
  const cond = norm(raw.condition ?? "");
  const year = raw.buildingYear ?? null;

  let worksMention: string | null = null;
  for (const re of WORKS) {
    worksMention = excerpt(text, re);
    if (worksMention) break;
  }
  if (!worksMention && /renover|rafraichir|travaux/.test(cond)) worksMention = `État indiqué : ${raw.condition}`;
  const noWorks = excerpt(text, NO_WORKS);
  const strongWorks = worksMention && /a renover|a rafraichir|etat indique/.test(norm(worksMention));

  let recentMention: string | null = null;
  for (const re of RECENT) {
    recentMention = excerpt(text, re);
    if (recentMention) break;
  }

  let etat: Etat;
  let mention: string | null;
  if (worksMention && (!noWorks || strongWorks)) {
    etat = "Travaux à prévoir";
    mention = worksMention;
  } else if (recentMention || (year && year >= 2010) || /neuf/.test(cond)) {
    etat = "Récente";
    mention = recentMention ?? (year ? `Construite en ${year}` : `État indiqué : ${raw.condition}`);
  } else {
    etat = "Ancienne";
    mention = noWorks;
  }

  const subj = norm(raw.subject ?? "");
  let kind: Kind = "Revente";
  if (/viager/.test(text)) kind = "Viager";
  else if (/^recherche|\brecherche (une )?maison\b/.test(subj)) kind = "Recherche";
  else if (/vendu occupe|bien occupe|vente occupee/.test(text)) kind = "Vendu occupé";
  else if (
    /projet de construction|avec terrain a vannes|maison neuve personnalisee|construction d'une maison neuve|sous reserve de l'implantation|terrain \+ maison|maison \+ terrain/.test(
      text,
    )
  )
    kind = "Constructeur";
  else if (
    etat === "Récente" &&
    (!year || year >= new Date().getFullYear()) &&
    /re ?2020|neuve personnalisee|projet|seuil carbone/.test(text) &&
    !/construite? en 20[12]\d/.test(text)
  )
    kind = "Constructeur";

  return { etat, mention, kind };
}

export function reference(ad: { section: string | null; locationType?: string | null; district?: string | null }) {
  const precise = ad.locationType === "street" || ad.locationType === "streetNumber";
  if (precise && ad.section && REFS.zoneSections.includes(ad.section)) {
    const s = REFS.sections[ad.section];
    if (s && s.n >= 5) return { refM2: s.median, refSource: `Section ${ad.section}`, inZone: true };
    const d = ad.district ? REFS.districts[ad.district] : undefined;
    if (d) return { refM2: d.median, refSource: `Quartier ${ad.district}`, inZone: true };
    return { refM2: REFS.zoneMedian, refSource: "Médiane de la zone", inZone: true };
  }
  const d = ad.district ? REFS.districts[ad.district] : undefined;
  if (d) return { refM2: d.median, refSource: `Quartier ${ad.district}`, inZone: true };
  if (!ad.district || ad.locationType === "city")
    return { refM2: REFS.zoneMedian, refSource: "Médiane de la zone (localisation imprécise)", inZone: null };
  return { refM2: REFS.zoneMedian, refSource: `Médiane de la zone (hors zone : ${ad.district})`, inZone: false };
}

export function verdictFor(kind: Kind, gap: number, duplicate: boolean): Verdict {
  if (kind !== "Revente") return "Non comparable";
  if (duplicate) return "Doublon";
  if (gap <= DEAL_THRESHOLD) return "Bonne affaire";
  if (gap <= -0.05) return "Sous le marché";
  if (gap < 0.1) return "Prix de marché";
  return "Au-dessus du marché";
}

async function lookupSection(lat: number, lng: number, cache: Store["sectionCache"]): Promise<string | null> {
  const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  if (key in cache) return cache[key];
  try {
    const geom = encodeURIComponent(JSON.stringify({ type: "Point", coordinates: [lng, lat] }));
    const res = await fetch(`https://apicarto.ign.fr/api/cadastre/feuille?geom=${geom}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { features?: { properties?: { section?: string; code_insee?: string } }[] };
    const p = json.features?.[0]?.properties;
    const section = p?.section ? (p.code_insee === "56260" ? p.section : `${p.code_insee}:${p.section}`) : null;
    cache[key] = section;
    return section;
  } catch {
    return null;
  }
}

/** Fusionne une collecte dans le stock existant et renvoie les nouveautés. */
export async function ingest(store: Store, raws: RawAd[], complete: boolean) {
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const added: string[] = [];
  const becameDeal: string[] = [];

  for (const raw of raws) {
    if (!raw?.id || !raw.price || !raw.square) continue;
    const id = String(raw.id);
    seen.add(id);
    const prev = store.ads[id];
    const wasDeal = prev?.active && prev.verdict === "Bonne affaire";

    // Le texte n'est envoyé que pour les annonces nouvelles ou modifiées : sinon on garde l'analyse précédente.
    const merged: RawAd = { ...(prev ?? {}), ...stripUndefined(raw), id };
    const hasDetail = Boolean(raw.body) || Boolean(prev?.hasDetail);
    const cls = raw.body || !prev ? classify(merged) : { etat: prev.etat, mention: prev.mention, kind: prev.kind };
    // Une baisse de prix sans nouveau texte : on garde la classification mais le type peut dépendre du titre.
    if (!raw.body && prev) {
      const fromTitle = classify({ ...merged, body: "" });
      if (fromTitle.kind !== "Revente") cls.kind = fromTitle.kind;
    }

    let section = raw.section ?? prev?.section ?? null;
    const precise = merged.locationType === "street" || merged.locationType === "streetNumber";
    if (!section && precise && merged.lat && merged.lng) section = await lookupSection(merged.lat, merged.lng, store.sectionCache);

    const ref = reference({ section, locationType: merged.locationType, district: merged.district });
    const works = cls.etat === "Travaux à prévoir" ? Math.round(merged.square * WORKS_PER_M2) : null;
    const totalPrice = merged.price + (works ?? 0);
    const m2 = merged.price / merged.square;
    const totalM2 = totalPrice / merged.square;

    const oldPrice = merged.oldPrice && merged.oldPrice > merged.price ? merged.oldPrice : prev && prev.price > merged.price ? prev.price : merged.oldPrice ?? null;

    store.ads[id] = {
      ...merged,
      oldPrice: oldPrice && oldPrice > merged.price ? oldPrice : null,
      kind: cls.kind,
      etat: cls.etat,
      mention: cls.mention,
      section,
      ...ref,
      works,
      totalPrice,
      m2,
      totalM2,
      gap: m2 / ref.refM2 - 1,
      totalGap: totalM2 / ref.refM2 - 1,
      verdict: "Prix de marché",
      duplicateOf: null,
      firstSeen: prev?.firstSeen ?? now,
      lastSeen: now,
      active: true,
      removedAt: null,
      hasDetail,
    };
    if (!prev) added.push(id);
    if (!wasDeal) becameDeal.push(id);
  }

  if (complete) {
    for (const ad of Object.values(store.ads)) {
      if (ad.active && !seen.has(ad.id)) {
        ad.active = false;
        ad.removedAt = now;
      }
    }
  }

  // Doublons (même bien chez plusieurs agences) : même prix au millier près et même surface.
  // On garde l'annonce la mieux localisée ; si une des copies parle de travaux, on en tient compte.
  const precision = (a: Ad) => (a.locationType === "street" || a.locationType === "streetNumber" ? 2 : a.locationType === "district" ? 1 : 0);
  const groups = new Map<string, Ad[]>();
  for (const ad of Object.values(store.ads)) {
    ad.duplicateOf = null;
    if (!ad.active || ad.kind !== "Revente") continue;
    const key = `${Math.round(ad.price / 1000)}_${ad.square}`;
    groups.set(key, [...(groups.get(key) ?? []), ad]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => precision(b) - precision(a) || a.firstSeen.localeCompare(b.firstSeen) || a.id.localeCompare(b.id));
    const [main, ...copies] = group;
    const withWorks = group.find((a) => a.etat === "Travaux à prévoir");
    if (withWorks && main.etat !== "Travaux à prévoir") {
      main.etat = "Travaux à prévoir";
      main.mention = `${withWorks.mention ?? "Travaux mentionnés"} (annonce d'une autre agence)`;
      main.works = Math.round(main.square * WORKS_PER_M2);
      main.totalPrice = main.price + main.works;
      main.totalM2 = main.totalPrice / main.square;
      main.totalGap = main.totalM2 / main.refM2 - 1;
    }
    for (const c of copies) c.duplicateOf = main.id;
  }
  for (const ad of Object.values(store.ads)) ad.verdict = verdictFor(ad.kind, ad.totalGap, Boolean(ad.duplicateOf));

  store.updatedAt = now;
  const newDeals = becameDeal.map((id) => store.ads[id]).filter((a) => a && a.verdict === "Bonne affaire");
  return { added, newDeals };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")) as Partial<T>;
}
