"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { AdRow, LatestCard, TopCard, type AdView } from "./Annonces";
import { m2price, num, updatedLabel } from "@/lib/format";

const AddressSearch = dynamic(() => import("./AddressSearch"), { ssr: false, loading: () => <div className="search-loading" /> });

type Props = {
  ads: AdView[];
  updatedAt: string | null;
  market: { zoneMedian: number; medianLast24m: number; nVentes: number };
};

const ETATS = ["Tous", "Récente", "Ancienne", "Travaux à prévoir"] as const;
const VERDICTS = ["Bonne affaire", "Sous le marché", "Prix de marché", "Au-dessus du marché"] as const;

export default function Dashboard({ ads, updatedAt, market }: Props) {
  const active = useMemo(() => ads.filter((a) => a.active), [ads]);
  const comparable = useMemo(() => active.filter((a) => a.kind === "Revente" && !a.duplicateOf), [active]);
  const deals = useMemo(
    () => comparable
        .filter((a) => a.verdict === "Bonne affaire")
        // Les annonces sans quartier connu passent après : leur référence est la moins fiable.
        .sort((a, b) => Number(a.inZone === null) - Number(b.inZone === null) || a.totalGap - b.totalGap),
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
  const askingMedian = useMemo(() => {
    const v = comparable.map((a) => a.m2).sort((x, y) => x - y);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  }, [comparable]);

  const [verdicts, setVerdicts] = useState<string[]>(["Bonne affaire", "Sous le marché"]);
  const [etat, setEtat] = useState<(typeof ETATS)[number]>("Tous");
  const [zoneOnly, setZoneOnly] = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  const list = useMemo(() => {
    let rows = showOthers ? active : comparable;
    if (!showOthers) rows = rows.filter((a) => verdicts.includes(a.verdict));
    if (etat !== "Tous") rows = rows.filter((a) => a.etat === etat);
    if (zoneOnly) rows = rows.filter((a) => a.inZone === true);
    return [...rows].sort((a, b) => a.totalGap - b.totalGap);
  }, [active, comparable, verdicts, etat, zoneOnly, showOthers]);

  const [hero, ...rest] = deals;
  const toggle = (v: string) => setVerdicts((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));

  return (
    <div className="page">
      <header className="topbar">
        <a href="#" className="brand">
          Veille maisons <span>Vannes</span>
        </a>
        <nav aria-label="Sections">
          <a href="#top">Top annonces</a>
          <a href="#nouveautes">Nouveautés</a>
          <a href="#adresse">Ventes autour d’une adresse</a>
          <a href="#toutes">Toutes les annonces</a>
        </nav>
        <p className="updated">{updatedLabel(updatedAt)}</p>
      </header>

      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-text">
            <h1 id="hero-title">
              {deals.length === 0
                ? "Aucune maison sous le prix du marché pour l’instant"
                : `${deals.length} maison${deals.length > 1 ? "s" : ""} affichée${deals.length > 1 ? "s" : ""} sous le prix du marché`}
            </h1>
            <p className="lede">
              Maisons de 90 à 140 m² à Vannes, comparées aux ventes réelles du quartier. Les ventes DVF se négocient en médiane à{" "}
              <strong>{m2price(market.zoneMedian)}</strong> ({m2price(market.medianLast24m)} sur les deux dernières années) ; les annonces
              comparables demandent <strong>{m2price(askingMedian)}</strong>.
            </p>
            <dl className="pulse">
              <div>
                <dt>Annonces en ligne</dt>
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
          </div>
          {hero ? <TopCard ad={hero} rank={1} hero /> : <div className="hero-empty">La première collecte n’a pas encore eu lieu.</div>}
        </section>

        <section id="top" className="block" aria-labelledby="top-title">
          <div className="block-head">
            <h2 id="top-title">Top annonces</h2>
            <p>
              Classées par écart au prix de référence. Pour une maison avec travaux, l’écart est calculé sur le prix augmenté de 1 500 €/m² de
              travaux.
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
            <p>Les 12 maisons publiées le plus récemment, hors offres de constructeurs. Fais défiler les photos de chaque bien.</p>
          </div>
          <div className="latest-strip">
            {latest.map((ad) => (
              <LatestCard key={ad.id} ad={ad} />
            ))}
          </div>
        </section>

        <section id="adresse" className="block" aria-labelledby="addr-title">
          <div className="block-head">
            <h2 id="addr-title">Ventes autour d’une adresse</h2>
            <p>Les maisons vendues dans un rayon de 1 km, à Vannes et dans les communes voisines (source DVF).</p>
          </div>
          <AddressSearch />
        </section>

        <section id="toutes" className="block" aria-labelledby="all-title">
          <div className="block-head">
            <h2 id="all-title">Toutes les annonces</h2>
            <p>{list.length} annonce{list.length > 1 ? "s" : ""} pour ces filtres.</p>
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
              <input type="checkbox" checked={zoneOnly} onChange={(e) => setZoneOnly(e.target.checked)} /> Dans mes 43 sections
            </label>
            <label className="check">
              <input type="checkbox" checked={showOthers} onChange={(e) => setShowOthers(e.target.checked)} /> Inclure constructeurs, viagers
              et doublons
            </label>
          </div>
          <ul className="ad-list">
            {list.map((ad) => (
              <AdRow key={ad.id} ad={ad} />
            ))}
          </ul>
        </section>
      </main>

      <footer className="footer">
        <details>
          <summary>Comment les annonces sont évaluées</summary>
          <ul>
            <li>
              Référence : médiane des ventes réelles (DVF) de maisons de 90 à 130 m², juillet 2021 à juin 2026, dans la section cadastrale
              quand l’adresse est connue (au moins 5 ventes), sinon dans le quartier indiqué par Leboncoin, sinon sur toute la zone (
              {num(market.nVentes)} ventes).
            </li>
            <li>
              État du bien : lu dans le texte de l’annonce. Récente = construite en 2010 ou après, ou décrite comme récente, neuve, RE 2020.
              Travaux à prévoir = travaux, rénovation ou rafraîchissement mentionnés : on ajoute alors 1 500 €/m² au prix.
            </li>
            <li>
              Bonne affaire : prix retenu au moins 15 % sous la référence. Sous le marché : 5 à 15 % ; prix de marché : −5 % à +10 %.
            </li>
            <li>
              Les prix d’annonce incluent souvent les honoraires : un écart de 5 à 10 % avec les ventes réelles est normal. Une localisation
              imprécise, un DPE F ou G ou un petit terrain expliquent souvent un prix bas.
            </li>
          </ul>
        </details>
        <p className="muted small">Sources : Leboncoin (annonces, photos), DVF Etalab (ventes), Base Adresse Nationale, cadastre IGN.</p>
      </footer>
    </div>
  );
}
