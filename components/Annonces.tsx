"use client";

import { useRef, useState } from "react";
import type { Ad } from "@/lib/types";
import { depuis, euros, m2price, num, pct } from "@/lib/format";

export type AdView = Omit<Ad, "body">;

const isSafe = (u?: string | null) => Boolean(u && /^https:\/\//.test(u));

/** Jauge de marée : où se situe le prix retenu par rapport à la référence du quartier (trait central). */
export function Gauge({ gap, label }: { gap: number; label?: string }) {
  const clamped = Math.max(-0.5, Math.min(0.5, gap));
  const left = 50 + clamped * 100;
  return (
    <div className="gauge" role="img" aria-label={label ?? `Écart à la référence : ${pct(gap)}`}>
      <span className="gauge-ref" />
      <span className={`gauge-dot ${gap < 0 ? "is-below" : "is-above"}`} style={{ left: `${left}%` }} />
    </div>
  );
}

export function Gap({ gap, big }: { gap: number; big?: boolean }) {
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

export function Prices({ ad, size = "md" }: { ad: AdView; size?: "md" | "lg" }) {
  return (
    <div className={`prices prices-${size}`}>
      <div className="price-main">{euros(ad.price)}</div>
      {ad.works ? (
        <div className="price-works">
          <strong>{euros(ad.totalPrice)}</strong> avec travaux estimés ({euros(ad.works)})
        </div>
      ) : null}
      {ad.oldPrice ? (
        <div className="price-drop">
          Baissé de {pct(ad.price / ad.oldPrice - 1).replace("−", "")}, était {euros(ad.oldPrice)}
        </div>
      ) : null}
    </div>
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
  const label =
    ad.etat === "Récente"
      ? `Récente${ad.buildingYear ? `, ${ad.buildingYear}` : ""}`
      : ad.etat === "Travaux à prévoir"
        ? "Travaux à prévoir"
        : `Ancienne${ad.buildingYear ? `, ${ad.buildingYear}` : ""}`;
  return <span className={`tag tag-${ad.etat === "Récente" ? "new" : ad.etat === "Ancienne" ? "old" : "works"}`}>{label}</span>;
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
      {where} <span className="muted">({precision}{ad.inZone === false ? ", hors de tes sections" : ""})</span>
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
        <div className="top-gap">
          <Gap gap={ad.totalGap} big={hero} />
          <span className="muted small">
            par rapport à {m2price(ad.refM2)}, {refLabel(ad.refSource)}
          </span>
        </div>
        <Gauge gap={ad.totalGap} />
        <Prices ad={ad} size={hero ? "lg" : "md"} />
        <div className="row-wrap">
          <EtatTag ad={ad} />
          <Facts ad={ad} />
        </div>
        <Where ad={ad} />
        {hero && ad.mention ? <p className="mention">« {ad.mention} »</p> : null}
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
        <Prices ad={ad} />
        <div className="latest-meta">
          <EtatTag ad={ad} />
          {ad.kind === "Revente" ? (
            <span className={`verdict v-${slug(ad.verdict)}`}>
              {ad.verdict} <Gap gap={ad.totalGap} />
            </span>
          ) : (
            <span className="verdict v-non-comparable">{ad.kind}</span>
          )}
        </div>
        <Facts ad={ad} />
        <Where ad={ad} />
      </div>
    </article>
  );
}

/** « Section CT » → « médiane de la section CT » ; « Quartier Gare » → « médiane du quartier Gare »… */
export function refLabel(src: string) {
  if (src.startsWith("Section ")) return `médiane de la section ${src.slice(8)}`;
  if (src.startsWith("Quartier ")) return `médiane du quartier ${src.slice(9)}`;
  return "médiane de toute la zone";
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]+/g, "-");

export function AdRow({ ad }: { ad: AdView }) {
  return (
    <li className="ad-row">
      <a href={ad.url} target="_blank" rel="noopener noreferrer" className="ad-row-photo">
        <Photo ad={ad} />
      </a>
      <div className="ad-row-main">
        <a href={ad.url} target="_blank" rel="noopener noreferrer" className="ad-row-title">
          {ad.subject}
        </a>
        <div className="row-wrap">
          <EtatTag ad={ad} />
          <Facts ad={ad} />
        </div>
        <Where ad={ad} />
        {ad.mention && ad.etat === "Travaux à prévoir" ? <p className="mention small">« {ad.mention} »</p> : null}
      </div>
      <div className="ad-row-price">
        <Prices ad={ad} />
        <span className="muted small">{m2price(ad.totalM2)} retenus</span>
      </div>
      <div className="ad-row-gap">
        {ad.kind === "Revente" ? (
          <>
            <Gap gap={ad.totalGap} />
            <Gauge gap={ad.totalGap} />
            <span className={`verdict v-${slug(ad.verdict)}`}>{ad.verdict}</span>
          </>
        ) : (
          <span className="verdict v-non-comparable">{ad.kind}</span>
        )}
      </div>
    </li>
  );
}
