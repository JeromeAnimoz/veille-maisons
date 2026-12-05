import { evaluate, matchesPrefs, type Prefs } from "./evaluate";
import { prepareZone, referenceFor } from "./reference";
import type { Ad, DvfZone, Etat, Kind, RawAd, Settings, Store } from "./types";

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
const RENOVATED = [
  /(entierement|totalement|completement|integralement|recemment|parfaitement) renovee?s?\b/,
  /renovee? (en|de|courant) 20[12]\d/,
  /refaite? a neuf/,
  /renovation (complete|totale|integrale|recente) (realisee|effectuee|faite)/,
];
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

  let renovated: string | null = null;
  for (const re of RENOVATED) {
    renovated = excerpt(text, re);
    if (renovated) break;
  }

  // Règle : sans mention d'une maison récente, neuve ou sans travaux, on suppose des travaux à prévoir.
  let etat: Etat;
  let mention: string | null;
  if (worksMention && (!noWorks || strongWorks)) {
    etat = "Travaux à prévoir";
    mention = worksMention;
  } else if (recentMention || (year && year >= 2010) || /neuf/.test(cond)) {
    etat = "Récente";
    mention = recentMention ?? (year ? `Construite en ${year}` : `État indiqué : ${raw.condition}`);
  } else if (noWorks || renovated) {
    etat = "Sans travaux";
    mention = noWorks ?? renovated;
  } else {
    etat = "Travaux supposés";
    mention = null;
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

const precision = (a: Ad) => (a.locationType === "street" || a.locationType === "streetNumber" ? 2 : a.locationType === "district" ? 1 : 0);

/** Recalcule références, doublons et verdicts (réglages de notification) des annonces de la recherche en cours. */
export function recompute(store: Store, zone: DvfZone | null, settings: Settings) {
  const z = prepareZone(zone);
  // État du bien recalculé à partir du texte gardé, pour appliquer la règle des travaux en vigueur.
  for (const ad of Object.values(store.ads)) {
    if (ad.body) {
      const cls = classify(ad as RawAd);
      ad.etat = cls.etat;
      ad.mention = cls.mention;
      ad.kind = cls.kind;
    } else if ((ad.etat as string) === "Ancienne") ad.etat = "Travaux supposés";
  }
  const current = Object.values(store.ads).filter((a) => a.active && (a.searchId ?? settings.searchId) === settings.searchId);
  for (const ad of current) Object.assign(ad, referenceFor(ad, z));

  // Doublons (même bien chez plusieurs agences) : même prix au millier près et même surface.
  // On garde l'annonce la mieux localisée ; si une des copies parle de travaux, on en tient compte.
  for (const ad of Object.values(store.ads)) ad.duplicateOf = null;
  const groups = new Map<string, Ad[]>();
  for (const ad of current) {
    if (ad.kind !== "Revente") continue;
    const key = `${Math.round(ad.price / 1000)}_${ad.square}`;
    groups.set(key, [...(groups.get(key) ?? []), ad]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => precision(b) - precision(a) || a.firstSeen.localeCompare(b.firstSeen) || a.id.localeCompare(b.id));
    const [main, ...copies] = group;
    // Une autre agence peut en dire plus : travaux mentionnés d'abord, sinon maison récente ou sans travaux.
    const withWorks = group.find((a) => a.etat === "Travaux à prévoir");
    const stated = group.find((a) => a.etat === "Récente" || a.etat === "Sans travaux");
    if (withWorks && main.etat !== "Travaux à prévoir") {
      main.etat = "Travaux à prévoir";
      main.mention = `${withWorks.mention ?? "Travaux mentionnés"} (annonce d'une autre agence)`;
    } else if (!withWorks && stated && main.etat === "Travaux supposés") {
      main.etat = stated.etat;
      main.mention = `${stated.mention ?? stated.etat} (annonce d'une autre agence)`;
    }
    for (const c of copies) c.duplicateOf = main.id;
  }
  for (const ad of Object.values(store.ads)) Object.assign(ad, evaluate(ad, settings.notifyPrefs));
}

/** Fusionne une collecte dans le stock existant et renvoie les nouveautés. */
export function ingest(store: Store, raws: RawAd[], complete: boolean, zone: DvfZone | null, settings: Settings) {
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const added: string[] = [];
  const wasDeal = new Set(Object.values(store.ads).filter((a) => a.active && a.verdict === "Bonne affaire").map((a) => a.id));

  for (const raw of raws) {
    if (!raw?.id || !raw.price || !raw.square) continue;
    const id = String(raw.id);
    seen.add(id);
    const prev = store.ads[id];

    // Le texte n'est envoyé que pour les annonces nouvelles ou modifiées : sinon on garde l'analyse précédente.
    const merged: RawAd = { ...(prev ?? {}), ...stripEmpty(raw), id };
    const cls = raw.body || !prev ? classify(merged) : { etat: prev.etat, mention: prev.mention, kind: prev.kind };
    if (!raw.body && prev) {
      const fromTitle = classify({ ...merged, body: "" });
      if (fromTitle.kind !== "Revente") cls.kind = fromTitle.kind;
    }

    const history = prev?.priceHistory?.length ? [...prev.priceHistory] : [{ date: prev?.firstSeen ?? now, price: prev?.price ?? merged.price }];
    if (history[history.length - 1].price !== merged.price) history.push({ date: now, price: merged.price });
    const before = Math.max(...history.map((h) => h.price), merged.oldPrice ?? 0);

    store.ads[id] = {
      ...(merged as Ad),
      oldPrice: before > merged.price ? before : null,
      kind: cls.kind,
      etat: cls.etat,
      mention: cls.mention,
      searchId: settings.searchId,
      firstSeen: prev?.firstSeen ?? now,
      lastSeen: now,
      active: true,
      removedAt: null,
      removedReason: null,
      priceHistory: history,
      hasDetail: Boolean(raw.body) || Boolean(prev?.hasDetail),
      duplicateOf: null,
    } as Ad;
    if (!prev) added.push(id);
  }

  if (complete) {
    for (const ad of Object.values(store.ads)) {
      if (ad.active && !seen.has(ad.id) && (ad.searchId ?? settings.searchId) === settings.searchId) {
        ad.active = false;
        ad.removedAt = now;
        ad.removedReason = "Retirée de Leboncoin";
      }
    }
  }

  recompute(store, zone, settings);
  store.updatedAt = now;
  const newDeals = Object.values(store.ads).filter(
    (a) => a.active && a.verdict === "Bonne affaire" && !wasDeal.has(a.id) && matchesPrefs(a, settings.notifyPrefs),
  );
  return { added, newDeals };
}

/** Passe les annonces de l'ancienne recherche dans l'historique. */
export function archiveSearch(store: Store, searchId: string) {
  const now = new Date().toISOString();
  for (const ad of Object.values(store.ads)) {
    if (ad.active && (ad.searchId ?? searchId) === searchId) {
      ad.active = false;
      ad.removedAt = now;
      ad.removedReason = "Ancienne recherche";
    }
  }
}

export type { Prefs };

function stripEmpty<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")) as Partial<T>;
}
