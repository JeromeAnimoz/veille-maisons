"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { AdRow, LatestCard, TopCard, type AdView } from "./Annonces";
import BiensVendus from "./BiensVendus";
import MaRecherche from "./MaRecherche";
import { usePrefs } from "./usePrefs";
import { evaluate, matchesPrefs } from "@/lib/evaluate";
import { median } from "@/lib/geo";
import type { PublicSettings } from "@/lib/settings";
import { m2price, num, updatedLabel } from "@/lib/format";

const AddressSearch = dynamic(() => import("./AddressSearch"), { ssr: false, loading: () => <div className="search-loading" /> });

type Props = { ads: AdView[]; updatedAt: string | null; settings: PublicSettings };
type Tab = "tableau" | "biens-vendus" | "ma-recherche";
type Zone = { latestDate: string | null; communes: Record<string, string>; rows: [string, number, number, ...unknown[]][] };

const ETATS = ["Tous", "Récente", "Sans travaux", "Travaux à prévoir", "Travaux supposés"] as const;
const VERDICTS = ["Bonne affaire", "Sous le marché", "Prix de marché", "Au-dessus du marché"] as const;

// Tri de « Toutes les annonces » : par défaut, les plus sous le marché d'abord.
type SortKey = "ecart" | "surface" | "prix" | "total";
type Sort = { key: SortKey; dir: 1 | -1 };
const sortValue: Record<SortKey, (a: AdView) => number | null> = {
  ecart: (a) => a.totalGap ?? null,
  surface: (a) => a.square,
  prix: (a) => a.price,
  total: (a) => a.totalPrice ?? a.price,
};

function SortButton({ k, label, sort, setSort }: { k: SortKey; label: string; sort: Sort; setSort: (s: Sort) => void }) {
  const on = sort.key === k;
  return (
    <button
      type="button"
      className={`tri-btn ${on ? "is-on" : ""}`}
      onClick={() => setSort(on ? { key: k, dir: sort.dir === 1 ? -1 : 1 } : { key: k, dir: 1 })}
      aria-label={`Trier par ${label.toLowerCase()}${on ? (sort.dir === 1 ? ", croissant" : ", décroissant") : ""}`}
    >
      {label}
      <span aria-hidden className="tri-arrow">
        {on ? (sort.dir === 1 ? "↑" : "↓") : "↕"}
      </span>
    </button>
  );
}

export default function Dashboard({ ads: rawAds, updatedAt, settings }: Props) {
  const { prefs, setPrefs } = usePrefs();
  const [tab, setTab] = useState<Tab>("tableau");
  const [zone, setZone] = useState<Zone | null>(null);

  // Onglet choisi par l'adresse (#biens-vendus, #ma-recherche), pour pouvoir partager un lien direct.
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.replace("#", "");
      setTab(h === "biens-vendus" || h === "ma-recherche" ? h : "tableau");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    fetch("/api/dvf")
      .then((r) => (r.ok ? r.json() : null))
      .then(setZone)
      .catch(() => setZone(null));
  }, []);

  // Chaque annonce est évaluée avec les critères de la personne qui regarde.
  const ads = useMemo(() => rawAds.map((a) => ({ ...a, ...evaluate(a, prefs) })), [rawAds, prefs]);
  const active = useMemo(() => ads.filter((a) => a.active && matchesPrefs(a, prefs)), [ads, prefs]);
  const comparable = useMemo(() => active.filter((a) => a.kind === "Revente" && !a.duplicateOf), [active]);
  const deals = useMemo(
    () =>
      comparable
        .filter((a) => a.verdict === "Bonne affaire")
        // Les annonces sans quartier connu passent après : leur référence est la moins fiable.
        .sort((a, b) => Number(a.inZone === null) - Number(b.inZone === null) || (a.totalGap ?? 0) - (b.totalGap ?? 0)),
    [comparable],
  );
  const latest = useMemo(
    () =>
      [...active]
        .filter((a) => !a.duplicateOf && a.kind !== "Constructeur" && a.kind !== "Recherche")
        .sort((a, b) => (b.firstPublication ?? "").localeCompare(a.firstPublication ?? ""))
        .slice(0, 12),
    [active],
  );
  const week = Date.now() - 7 * 86400000;
  const newThisWeek = active.filter((a) => a.firstPublication && new Date(a.firstPublication).getTime() > week).length;
  const drops = comparable.filter((a) => a.oldPrice).length;
  const askingMedian = median(comparable.map((a) => a.m2));

  // Prix médian des ventes DVF de maisons dans la fourchette de surface choisie (36 derniers mois publiés).
  const market = useMemo(() => {
    if (!zone?.rows.length) return null;
    const since = new Date(zone.latestDate ?? Date.now());
    since.setMonth(since.getMonth() - 36);
    const iso = since.toISOString().slice(0, 10);
    const rows = zone.rows.filter(
      (r) => r[0] >= iso && (prefs.surfaceMin == null || r[2] >= prefs.surfaceMin) && (prefs.surfaceMax == null || r[2] <= prefs.surfaceMax),
    );
    const m2 = rows.map((r) => r[1] / r[2]).filter((v) => v >= 1000 && v <= 12000);
    return { median: median(m2), n: m2.length, communes: Object.keys(zone.communes).length, ventes: zone.rows.length, latestDate: zone.latestDate };
  }, [zone, prefs.surfaceMin, prefs.surfaceMax]);

  const [verdicts, setVerdicts] = useState<string[]>(["Bonne affaire", "Sous le marché"]);
  const [etat, setEtat] = useState<(typeof ETATS)[number]>("Tous");
  const [zoneOnly, setZoneOnly] = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: "ecart", dir: 1 });
  const list = useMemo(() => {
    let rows = showOthers ? active : comparable;
    if (!showOthers) rows = rows.filter((a) => verdicts.includes(a.verdict));
    if (etat !== "Tous") rows = rows.filter((a) => a.etat === etat);
    if (zoneOnly) rows = rows.filter((a) => a.inZone === true);
    const value = sortValue[sort.key];
    // Les annonces sans valeur (ex. pas de référence de marché) restent en fin de liste.
    return [...rows].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
      return (va - vb) * sort.dir;
    });
  }, [active, comparable, verdicts, etat, zoneOnly, showOthers, sort]);

  const [hero, ...rest] = deals;
  const toggle = (v: string) => setVerdicts((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
  const surfaceLabel =
    prefs.surfaceMin != null && prefs.surfaceMax != null
      ? `de ${prefs.surfaceMin} à ${prefs.surfaceMax} m²`
      : prefs.surfaceMin != null
        ? `de plus de ${prefs.surfaceMin} m²`
        : prefs.surfaceMax != null
          ? `de moins de ${prefs.surfaceMax} m²`
          : "de toutes surfaces";
  const go = (t: Tab) => {
    window.location.hash = t === "tableau" ? "" : t;
    setTab(t);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="page">
      <header className="topbar">
        <a href="#" className="brand" onClick={() => go("tableau")}>
          Veille maisons <span>{settings.city.nom}</span>
        </a>
        <nav aria-label="Onglets" className="tabs">
          <button className={tab === "tableau" ? "is-on" : ""} onClick={() => go("tableau")}>
            Tableau de bord
          </button>
          <button className={tab === "biens-vendus" ? "is-on" : ""} onClick={() => go("biens-vendus")}>
            Biens vendus
          </button>
          <button className={tab === "ma-recherche" ? "is-on" : ""} onClick={() => go("ma-recherche")}>
            Ma recherche
          </button>
        </nav>
        <p className="updated">{updatedLabel(updatedAt)}</p>
      </header>

      <main>
        {tab === "biens-vendus" && <BiensVendus ads={ads} />}
        {tab === "ma-recherche" && (
          <MaRecherche
            prefs={prefs}
            setPrefs={setPrefs}
            settings={settings}
            dvf={market ? { latestDate: market.latestDate, communes: market.communes, ventes: market.ventes } : null}
          />
        )}

        {tab === "tableau" && (
          <>
            <section className="hero" aria-labelledby="hero-title">
              <div className="hero-text">
                <h1 id="hero-title">Trouvez le bien de vos rêves au juste prix</h1>
                <p className="hero-count">
                  {deals.length === 0
                    ? "Aucune maison sous le prix du marché pour l’instant"
                    : `${deals.length} maison${deals.length > 1 ? "s" : ""} sous le prix du marché en ce moment`}
                </p>
                <p className="lede">
                  Maisons {surfaceLabel} à {settings.city.nom}, comparées aux ventes réelles autour de chaque bien.
                  {market?.median ? (
                    <>
                      {" "}
                      Dans un rayon de {settings.radiusKm} km, les ventes DVF se négocient en médiane à <strong>{m2price(market.median)}</strong>
                    </>
                  ) : null}
                  {askingMedian ? (
                    <>
                      {market?.median ? " ; les" : " Les"} annonces comparables demandent <strong>{m2price(askingMedian)}</strong>.
                    </>
                  ) : market?.median ? (
                    "."
                  ) : null}
                </p>
                <dl className="pulse">
                  <div>
                    <dt>Annonces dans mes critères</dt>
                    <dd>{num(active.length)}</dd>
                  </div>
                  <div>
                    <dt>Nouvelles cette semaine</dt>
                    <dd>{num(newThisWeek)}</dd>
                  </div>
                  <div>
                    <dt>Prix baissés</dt>
                    <dd>{num(drops)}</dd>
                  </div>
                </dl>
                <p className="muted small hero-hint">
                  Critères : bonne affaire à partir de −{prefs.seuil} %, travaux à {num(prefs.travauxM2)} €/m².{" "}
                  <a href="#ma-recherche" onClick={() => go("ma-recherche")}>
                    Modifier
                  </a>
                </p>
              </div>
              {hero ? (
                <TopCard ad={hero} rank={1} hero />
              ) : (
                <div className="hero-empty">
                  {rawAds.some((a) => a.active)
                    ? "Aucune annonce ne passe le seuil avec tes critères actuels."
                    : `Les annonces de ${settings.city.nom} arriveront à la prochaine collecte du matin.`}
                </div>
              )}
            </section>

            <section id="top" className="block" aria-labelledby="top-title">
              <div className="block-head">
                <h2 id="top-title">Top annonces</h2>
                <p>
                  Classées par écart au prix de référence : la médiane des ventes de maisons de surface comparable autour du bien. Pour une maison avec
                  travaux, l’écart est calculé sur le prix augmenté de {num(prefs.travauxM2)} €/m².
                </p>
              </div>
              {rest.length ? (
                <div className="top-grid">
                  {rest.slice(0, 8).map((ad, i) => (
                    <TopCard key={ad.id} ad={ad} rank={i + 2} />
                  ))}
                </div>
              ) : (
                <p className="empty">Les autres bonnes affaires apparaîtront ici.</p>
              )}
            </section>

            <section id="nouveautes" className="block" aria-labelledby="new-title">
              <div className="block-head">
                <h2 id="new-title">Dernières annonces</h2>
                <p>Les 12 maisons publiées le plus récemment dans tes critères, hors offres de constructeurs. Fais défiler les photos de chaque bien.</p>
              </div>
              {latest.length ? (
                <div className="latest-strip">
                  {latest.map((ad) => (
                    <LatestCard key={ad.id} ad={ad} />
                  ))}
                </div>
              ) : (
                <p className="empty">Aucune annonce dans tes critères pour l’instant.</p>
              )}
            </section>

            <section id="adresse" className="block" aria-labelledby="addr-title">
              <div className="block-head">
                <h2 id="addr-title">Historique des ventes sur le secteur</h2>
                <p>Les maisons vendues jusqu’à 1 km (rayon réglable) autour d’une adresse de la zone de recherche (source DVF).</p>
              </div>
              <AddressSearch center={settings.center} />
            </section>

            <section id="toutes" className="block" aria-labelledby="all-title">
              <div className="block-head">
                <h2 id="all-title">Toutes les annonces</h2>
                <p>
                  {list.length} annonce{list.length > 1 ? "s" : ""} pour ces filtres.
                </p>
              </div>
              <div className="toolbar" role="group" aria-label="Filtres">
                <div className="chips">
                  {VERDICTS.map((v) => (
                    <button key={v} className={`chip ${verdicts.includes(v) && !showOthers ? "is-on" : ""}`} onClick={() => toggle(v)} disabled={showOthers}>
                      {v}
                    </button>
                  ))}
                </div>
                <label className="select-label">
                  État
                  <select value={etat} onChange={(e) => setEtat(e.target.value as (typeof ETATS)[number])}>
                    {ETATS.map((e) => (
                      <option key={e} value={e}>
                        {e === "Tous" ? "Tous les états" : e}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="check">
                  <input type="checkbox" checked={zoneOnly} onChange={(e) => setZoneOnly(e.target.checked)} /> À moins de {settings.radiusKm} km du centre
                </label>
                <label className="check">
                  <input type="checkbox" checked={showOthers} onChange={(e) => setShowOthers(e.target.checked)} /> Inclure constructeurs, viagers et
                  doublons
                </label>
              </div>
              <div className="tri" role="group" aria-label="Trier les annonces">
                <span className="tri-label">Trier par</span>
                <span className="tri-col tri-col-main">
                  <SortButton k="surface" label="Surface" sort={sort} setSort={setSort} />
                </span>
                <span className="tri-col tri-col-price">
                  <SortButton k="prix" label="Prix de l’annonce" sort={sort} setSort={setSort} />
                  <SortButton k="total" label="Prix après travaux" sort={sort} setSort={setSort} />
                </span>
                <span className="tri-col tri-col-gap">
                  <SortButton k="ecart" label="Écart au marché" sort={sort} setSort={setSort} />
                </span>
              </div>
              <ul className="bien-liste">
                {list.map((ad) => (
                  <AdRow key={ad.id} ad={ad} />
                ))}
              </ul>
            </section>
          </>
        )}
      </main>

      <footer className="footer">
        <details>
          <summary>Comment les annonces sont évaluées</summary>
          <ul>
            <li>
              Référence : médiane du prix au m² des maisons de surface comparable (−25 % à +33 %) vendues à moins de 1 km du bien quand l’adresse est
              connue, 1,5 km quand seul le quartier l’est, sur les 36 derniers mois de ventes publiées (DVF). S’il y a moins de 6 ventes, le rayon
              s’élargit, puis la référence devient la médiane de toute la zone.
            </li>
            <li>
              État du bien : lu dans le texte de l’annonce. Récente = construite en 2010 ou après, ou décrite comme récente, neuve, RE 2020. Travaux à
              prévoir = travaux, rénovation ou rafraîchissement mentionnés : on ajoute alors le coût des travaux choisi dans « Ma recherche ».
            </li>
            <li>
              Bonne affaire : prix retenu sous la référence d’au moins le seuil choisi. Sous le marché : 5 % au moins ; prix de marché : −5 % à +10 %.
            </li>
            <li>
              Les prix d’annonce incluent souvent les honoraires : un écart de 5 à 10 % avec les ventes réelles est normal. Une localisation imprécise,
              un DPE F ou G ou un petit terrain expliquent souvent un prix bas.
            </li>
          </ul>
        </details>
        <p className="muted small">Sources : Leboncoin (annonces, photos), DVF Etalab (ventes), Base Adresse Nationale, Annuaire de l’administration, IGN.</p>
      </footer>
    </div>
  );
}
