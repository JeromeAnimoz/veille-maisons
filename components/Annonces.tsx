"use client";

import { useRef, useState } from "react";
import type { Ad } from "@/lib/types";
import { depuis, euros, m2price, num, pct } from "@/lib/format";

export type AdView = Omit<Ad, "body">;

const isSafe = (u?: string | null) => Boolean(u && /^https:\/\//.test(u));

/** Jauge de marée : où se situe le prix retenu par rapport à la référence du quartier (trait central). */
export function Gauge({ gap, label }: { gap: number | null; label?: string }) {
  if (gap == null) return null;
  const clamped = Math.max(-0.5, Math.min(0.5, gap));
  const left = 50 + clamped * 100;
  return (
    <div className="gauge" role="img" aria-label={label ?? `Écart à la référence : ${pct(gap)}`}>
      <span className="gauge-ref" />
      <span className={`gauge-dot ${gap < 0 ? "is-below" : "is-above"}`} style={{ left: `${left}%` }} />
    </div>
  );
}

export function Gap({ gap, big }: { gap: number | null; big?: boolean }) {
  if (gap == null) return <span className="gap">—</span>;
  return <span className={`gap ${gap < 0 ? "is-below" : "is-above"} ${big ? "gap-big" : ""}`}>{pct(gap)}</span>;
}

export function Photo({ ad, className }: { ad: AdView; className?: string }) {
  const [broken, setBroken] = useState(false);
  const src = ad.images?.find(isSafe);
  if (!src || broken)
    return (
      <div className={`photo photo-empty ${className ?? ""}`} aria-hidden>
        <span>Pas de photo</span>
      </div>
    );
  return (
    <img
      className={`photo ${className ?? ""}`}
      src={src}
      alt={ad.subject}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

export function Carousel({ ad }: { ad: AdView }) {
  const imgs = (ad.images ?? []).filter(isSafe).slice(0, 6);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  if (imgs.length === 0) return <Photo ad={ad} className="carousel-empty" />;
  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const next = (i + imgs.length) % imgs.length;
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  };
  return (
    <div className="carousel">
      <div
        className="carousel-track"
        ref={track}
        onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
      >
        {imgs.map((src, i) => (
          <img key={src} src={src} alt={`${ad.subject}, photo ${i + 1}`} loading="lazy" referrerPolicy="no-referrer" />
        ))}
      </div>
      {imgs.length > 1 && (
        <>
          <button className="carousel-btn prev" onClick={() => go(index - 1)} aria-label="Photo précédente">
            ‹
          </button>
          <button className="carousel-btn next" onClick={() => go(index + 1)} aria-label="Photo suivante">
            ›
          </button>
          <span className="carousel-count">
            {index + 1}/{imgs.length}
          </span>
        </>
      )}
    </div>
  );
}

/** Écart d'un prix au prix du marché, en petit. */
function GapLine({ gap }: { gap: number | null }) {
  if (gap == null) return null;
  return (
    <p className="price-gap">
      <Gap gap={gap} /> {gap < 0 ? "sous le" : "au-dessus du"} marché
    </p>
  );
}

/** Les deux prix d'une maison, chacun avec son écart au marché : celui de l'annonce et l'estimation après travaux. */
export function Prices({ ad, size = "md" }: { ad: AdView; size?: "md" | "lg" }) {
  const works = ad.works; // null : pas de travaux ; 0 : travaux mais coût réglé à 0 €/m²
  const comparable = ad.kind === "Revente";
  return (
    <div className={`prices prices-${size}`}>
      <dl className="price-pair">
        <div>
          <dt>Prix</dt>
          <dd>{euros(ad.price)}</dd>
          <p className="price-m2">{m2price(ad.m2)}</p>
          {comparable ? <GapLine gap={ad.gap} /> : null}
        </div>
        <div>
          <dt>Après travaux</dt>
          <dd>{euros(works ? ad.totalPrice : ad.price)}</dd>
          <p className="price-m2">{m2price(works ? ad.totalM2 : ad.m2)}</p>
          {comparable ? <GapLine gap={ad.totalGap} /> : null}
          <p className="price-note">
            {works
              ? `dont ${euros(works)} de travaux${ad.etat === "Travaux supposés" ? " supposés" : ""}`
              : works === 0
                ? "travaux non chiffrés : coût réglé à 0 €/m² dans Ma recherche"
                : ad.etat === "Récente"
                  ? "maison récente, sans travaux"
                  : "sans travaux selon l’annonce"}
          </p>
        </div>
      </dl>
      {ad.oldPrice ? (
        <p className="price-drop">
          Baissé de {pct(ad.price / ad.oldPrice - 1).replace("−", "")}, était {euros(ad.oldPrice)}
        </p>
      ) : null}
    </div>
  );
}

/** Prix du marché retenu pour la comparaison. */
export function MarketRef({ ad }: { ad: AdView }) {
  if (ad.kind !== "Revente") return <p className="market-ref muted">{ad.kind} : pas de comparaison avec le marché</p>;
  if (ad.refM2 == null) return <p className="market-ref muted">Pas assez de ventes comparables pour situer le prix</p>;
  return (
    <p className="market-ref muted">
      Prix du marché : {m2price(ad.refM2)}, médiane de {ad.refSource}
    </p>
  );
}

export function Facts({ ad }: { ad: AdView }) {
  const items = [
    `${num(ad.square)} m²`,
    ad.rooms ? `${ad.rooms} pièces` : null,
    ad.land ? `terrain ${num(ad.land)} m²` : null,
    ad.dpe ? `DPE ${ad.dpe.toUpperCase()}` : null,
  ].filter(Boolean) as string[];
  return (
    <ul className="facts">
      {items.map((t) => (
        <li key={t} className={/DPE [FG]/.test(t) ? "warn" : undefined}>
          {t}
        </li>
      ))}
    </ul>
  );
}

export function EtatTag({ ad }: { ad: AdView }) {
  const year = ad.buildingYear ? `, ${ad.buildingYear}` : "";
  const label = ad.etat === "Travaux à prévoir" ? ad.etat : `${ad.etat}${year}`;
  const tone = ad.etat === "Récente" ? "new" : ad.etat === "Sans travaux" ? "old" : ad.etat === "Travaux supposés" ? "guess" : "works";
  const title =
    ad.etat === "Travaux supposés" ? "L’annonce ne dit pas que la maison est récente, neuve ou sans travaux : des travaux sont comptés par défaut." : undefined;
  return (
    <span className={`tag tag-${tone}`} title={title}>
      {label}
    </span>
  );
}

function Where({ ad }: { ad: AdView }) {
  const where = ad.district || ad.city || "Vannes";
  const precision =
    ad.locationType === "street" || ad.locationType === "streetNumber"
      ? "adresse connue"
      : ad.locationType === "district"
        ? "quartier"
        : "localisation imprécise";
  return (
    <p className="where">
      {where}{" "}
      <span className="muted">
        ({precision}
        {ad.distanceKm != null ? `, à ${String(Math.round(ad.distanceKm * 10) / 10).replace(".", ",")} km du centre` : ""}
        {ad.inZone === false ? ", hors du rayon" : ""})
      </span>
    </p>
  );
}

export function TopCard({ ad, rank, hero }: { ad: AdView; rank: number; hero?: boolean }) {
  return (
    <article className={`top-card ${hero ? "is-hero" : ""}`}>
      <a href={ad.url} target="_blank" rel="noopener noreferrer" className="top-photo">
        <Photo ad={ad} />
        <span className="rank" aria-label={`Rang ${rank}`}>
          {rank}
        </span>
      </a>
      <div className="top-body">
        <Facts ad={ad} />
        <Prices ad={ad} size={hero ? "lg" : "md"} />
        <div className="row-wrap">
          <EtatTag ad={ad} />
        </div>
        <Where ad={ad} />
        {hero && ad.mention ? <p className="mention">« {ad.mention} »</p> : null}
        <MarketRef ad={ad} />
        <a className="open-link" href={ad.url} target="_blank" rel="noopener noreferrer">
          Voir l’annonce sur Leboncoin
        </a>
      </div>
    </article>
  );
}

export function LatestCard({ ad }: { ad: AdView }) {
  const fresh = ad.firstPublication && Date.now() - new Date(ad.firstPublication).getTime() < 3 * 86400000;
  return (
    <article className="latest-card">
      <Carousel ad={ad} />
      <div className="latest-body">
        <p className="latest-when">
          {fresh ? <span className="dot-new" aria-hidden /> : null}
          Publiée {depuis(ad.firstPublication)}
        </p>
        <h3 className="latest-title">
          <a href={ad.url} target="_blank" rel="noopener noreferrer">
            {ad.subject}
          </a>
        </h3>
        <Facts ad={ad} />
        <Prices ad={ad} />
        <div className="latest-meta">
          <EtatTag ad={ad} />
          {ad.kind === "Revente" ? (
            <span className={`verdict v-${slug(ad.verdict)}`}>
              {ad.verdict}
            </span>
          ) : (
            <span className="verdict v-non-comparable">{ad.kind}</span>
          )}
        </div>
        <Where ad={ad} />
        <MarketRef ad={ad} />
      </div>
    </article>
  );
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]+/g, "-");

export function AdRow({ ad }: { ad: AdView }) {
  return (
    <li className="bien-ligne">
      <a href={ad.url} target="_blank" rel="noopener noreferrer" className="bien-ligne-photo">
        <Photo ad={ad} />
      </a>
      <div className="bien-ligne-main">
        <a href={ad.url} target="_blank" rel="noopener noreferrer" className="bien-ligne-title">
          {ad.subject}
        </a>
        <div className="row-wrap">
          <EtatTag ad={ad} />
          <Facts ad={ad} />
        </div>
        <Where ad={ad} />
        {ad.mention && ad.etat === "Travaux à prévoir" ? <p className="mention small">« {ad.mention} »</p> : null}
      </div>
      <div className="bien-ligne-price">
        <Prices ad={ad} />
      </div>
      <div className="bien-ligne-gap">
        {ad.kind === "Revente" ? (
          <>
            <span className={`verdict v-${slug(ad.verdict)}`}>{ad.verdict}</span>
            <MarketRef ad={ad} />
          </>
        ) : (
          <span className="verdict v-non-comparable">{ad.kind}</span>
        )}
      </div>
    </li>
  );
}
