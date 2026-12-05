"use client";

import { useMemo, useState } from "react";
import { Facts, Gap, Photo, type AdView } from "./Annonces";
import { dateCourte, euros, m2price } from "@/lib/format";

const days = (from?: string | null, to?: string | null) =>
  from && to ? Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000)) : null;

export default function BiensVendus({ ads }: { ads: AdView[] }) {
  const [kind, setKind] = useState<"Retirée de Leboncoin" | "Ancienne recherche">("Retirée de Leboncoin");
  const removed = useMemo(
    () =>
      ads
        .filter((a) => !a.active && (a.removedReason ?? "Retirée de Leboncoin") === kind && !a.duplicateOf)
        .sort((a, b) => (b.removedAt ?? "").localeCompare(a.removedAt ?? "")),
    [ads, kind],
  );
  const counts = {
    retirees: ads.filter((a) => !a.active && (a.removedReason ?? "Retirée de Leboncoin") === "Retirée de Leboncoin").length,
    anciennes: ads.filter((a) => !a.active && a.removedReason === "Ancienne recherche").length,
  };

  return (
    <section className="block" aria-labelledby="sold-title">
      <div className="block-head">
        <h2 id="sold-title">Biens vendus</h2>
        <p>
          Les annonces qui ont disparu de Leboncoin : le bien est le plus souvent vendu ou sous offre, parfois simplement retiré. Le dernier prix affiché
          donne une idée du prix de vente, avant négociation.
        </p>
      </div>
      <div className="chips">
        <button className={`chip ${kind === "Retirée de Leboncoin" ? "is-on" : ""}`} onClick={() => setKind("Retirée de Leboncoin")}>
          Retirés de Leboncoin ({counts.retirees})
        </button>
        <button className={`chip ${kind === "Ancienne recherche" ? "is-on" : ""}`} onClick={() => setKind("Ancienne recherche")}>
          Anciennes recherches ({counts.anciennes})
        </button>
      </div>
      {removed.length === 0 ? (
        <p className="empty">
          {kind === "Retirée de Leboncoin"
            ? "Aucune annonce n’a encore disparu de Leboncoin. Elles apparaîtront ici au fil des collectes du matin."
            : "Aucune ancienne recherche : les annonces d’une ville apparaissent ici quand tu changes de ville."}
        </p>
      ) : (
        <ul className="ad-list">
          {removed.map((ad) => {
            const online = days(ad.firstPublication ?? ad.firstSeen, ad.removedAt);
            const first = ad.priceHistory?.[0]?.price;
            return (
              <li key={ad.id} className="ad-row is-sold">
                <div className="ad-row-photo">
                  <Photo ad={ad} />
                </div>
                <div className="ad-row-main">
                  <span className="ad-row-title">{ad.subject}</span>
                  <Facts ad={ad} />
                  <p className="where">
                    {ad.district || ad.city || "—"}{" "}
                    <span className="muted">
                      ({ad.etat === "Travaux à prévoir" ? "travaux à prévoir" : ad.etat === "Récente" ? "récente" : "ancienne"})
                    </span>
                  </p>
                  <p className="muted small">
                    En ligne du {dateCourte(ad.firstPublication ?? ad.firstSeen)} au {dateCourte(ad.removedAt)}
                    {online != null ? `, soit ${online} jours` : ""}.{" "}
                    <a href={ad.url} target="_blank" rel="noopener noreferrer">
                      Ancienne annonce
                    </a>
                  </p>
                </div>
                <div className="ad-row-price">
                  <div className="prices">
                    <div className="price-main">{euros(ad.price)}</div>
                    {first && first !== ad.price ? <div className="price-drop">Affiché {euros(first)} au départ</div> : null}
                  </div>
                  <span className="muted small">{m2price(ad.m2)}</span>
                </div>
                <div className="ad-row-gap">
                  <Gap gap={ad.gap} />
                  <span className="muted small">par rapport à la référence</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
