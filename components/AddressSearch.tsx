"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as LMap, LayerGroup } from "leaflet";
import { dateCourte, distance, euros, m2price, median, num } from "@/lib/format";

type Sale = { date: string; prix: number; surface: number; pieces: number | null; terrain: number | null; lat: number; lon: number; adresse: string; commune: string; dist: number; m2: number };
type DvfFile = { latestDate: string | null; communes: Record<string, string>; center: { lat: number; lon: number }; radiusKm: number; rows: [string, number, number, number | null, number | null, number, number, string, string][] };
type Suggestion = { label: string; lat: number; lon: number };

const RADIUS_MAX = 1000;
const RADIUS_MIN = 100;
const rayonLabel = (m: number) => (m >= 1000 ? `${String(m / 1000).replace(".", ",")} km` : `${m} m`);
async function geocode(q: string, near: { lat: number; lon: number }): Promise<Suggestion[]> {
  const params = `q=${encodeURIComponent(q)}&limit=6&lat=${near.lat}&lon=${near.lon}`;
  const urls = [`https://api-adresse.data.gouv.fr/search/?${params}`, `https://data.geopf.fr/geocodage/search?${params}`];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const json = (await res.json()) as { features: { properties: { label: string }; geometry: { coordinates: [number, number] } }[] };
      return json.features.map((f) => ({ label: f.properties.label, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
    } catch {
      /* on essaie le service suivant */
    }
  }
  throw new Error("geocodage");
}

export default function AddressSearch({ center }: { center: { lat: number; lon: number } }) {
  const [dvf, setDvf] = useState<DvfFile | null>(null);
  const [dvfError, setDvfError] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [geoError, setGeoError] = useState(false);
  const [place, setPlace] = useState<Suggestion | null>(null);
  const [months, setMonths] = useState(24);
  const [minSurface, setMinSurface] = useState("");
  const [maxSurface, setMaxSurface] = useState("");
  // Rayon réglable (100 m à 1 km) pour écarter un secteur voisin aux prix très différents.
  const [radius, setRadius] = useState(RADIUS_MAX);
  const [hovered, setHovered] = useState<number | null>(null);
  // Vente choisie d'un clic dans la liste (ou sur la carte) : son point grossit et la carte s'y centre si besoin.
  const [selected, setSelected] = useState<number | null>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);

  useEffect(() => {
    fetch("/api/dvf")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setDvf)
      .catch(() => setDvfError(true));
  }, []);

  // Suggestions d'adresses pendant la saisie
  useEffect(() => {
    if (query.trim().length < 4 || query === place?.label) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      geocode(query, center)
        .then((s) => {
          setSuggestions(s);
          setGeoError(false);
        })
        .catch(() => setGeoError(true));
    }, 250);
    return () => clearTimeout(t);
  }, [query, place]);

  const sales: Sale[] = useMemo(() => {
    if (!dvf || !place) return [];
    // La période se compte à partir de la dernière vente publiée (DVF a plusieurs mois de retard).
    const since = dvf.latestDate ? new Date(dvf.latestDate) : new Date();
    since.setMonth(since.getMonth() - months);
    const iso = since.toISOString().slice(0, 10);
    const min = Number(minSurface) || 0;
    const max = Number(maxSurface) || Infinity;
    return dvf.rows
      .filter((r) => r[0] >= iso && r[2] >= min && r[2] <= max)
      .map(([date, prix, surface, pieces, terrain, lat, lon, adresse, commune]) => ({
        date, prix, surface, pieces, terrain, lat, lon, adresse,
        commune: dvf.communes[commune] ?? commune,
        dist: distance(place.lat, place.lon, lat, lon),
        m2: prix / surface,
      }))
      .filter((s) => s.dist <= radius)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [dvf, place, months, minSurface, maxSurface, radius]);

  useEffect(() => setSelected(null), [sales]);

  const typical = sales.filter((s) => s.m2 >= 1500 && s.m2 <= 9000);
  const stats = {
    n: sales.length,
    m2: median(typical.map((s) => s.m2)),
    prix: median(sales.map((s) => s.prix)),
    surface: median(sales.map((s) => s.surface)),
  };

  // Carte (Leaflet est chargé seulement côté navigateur)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!mapEl.current || map.current) return;
      const leaflet = await import("leaflet");
      if (cancelled || !mapEl.current) return;
      L.current = leaflet;
      map.current = leaflet
        .map(mapEl.current, { scrollWheelZoom: false, zoomControl: true })
        .setView([center.lat, center.lon], 13);
      leaflet
        // Fond de carte « Plan IGN » de la Géoplateforme : gratuit et sans clé.
        .tileLayer(
          "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
          { attribution: '&copy; <a href="https://www.ign.fr/">IGN</a>, Géoplateforme', maxZoom: 19, minZoom: 6 },
        )
        .addTo(map.current);
      layer.current = leaflet.layerGroup().addTo(map.current);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const leaflet = L.current;
    if (!leaflet || !map.current || !layer.current) return;
    layer.current.clearLayers();
    if (!place) return;
    leaflet.circle([place.lat, place.lon], { radius, color: "#1E6B66", weight: 1.5, fillOpacity: 0.05 }).addTo(layer.current);
    leaflet.circleMarker([place.lat, place.lon], { radius: 7, color: "#1F2A33", fillColor: "#1F2A33", fillOpacity: 1 }).addTo(layer.current);
    const color = (s: Sale) => (stats.m2 != null && s.m2 < stats.m2 ? "#1E6B66" : "#8E3B46");
    const label = (s: Sale) => `${s.adresse || "Adresse non renseignée"}, ${s.commune} : ${euros(s.prix)}, ${num(s.surface)} m², ${dateCourte(s.date)}`;
    sales.forEach((s, i) => {
      if (i === selected) return; // dessinée en dernier, au-dessus des autres
      leaflet
        .circleMarker([s.lat, s.lon], {
          radius: i === hovered ? 9 : 6,
          weight: i === hovered ? 3 : 1,
          color: "#ffffff",
          fillColor: color(s),
          fillOpacity: 0.9,
        })
        .bindTooltip(label(s))
        .on("mouseover", () => setHovered(i))
        .on("click", () => pick(i, true))
        .addTo(layer.current!);
    });
    const s = selected != null ? sales[selected] : null;
    if (s) {
      leaflet
        .circleMarker([s.lat, s.lon], { radius: 26, stroke: false, fillColor: color(s), fillOpacity: 0.18, interactive: false })
        .addTo(layer.current);
      leaflet
        .circleMarker([s.lat, s.lon], { radius: 14, weight: 4, color: "#1F2A33", fillColor: color(s), fillOpacity: 1 })
        .bindTooltip(label(s), { permanent: true, direction: "top", offset: [0, -14] })
        .on("click", () => pick(selected!, true))
        .addTo(layer.current);
      if (!map.current.getBounds().pad(-0.1).contains([s.lat, s.lon])) map.current.panTo([s.lat, s.lon], { animate: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, sales, hovered, selected]);

  useEffect(() => {
    const leaflet = L.current;
    if (!place || !map.current || !leaflet) return;
    // La carte cadre le cercle de recherche, quel que soit le rayon choisi.
    map.current.flyToBounds(leaflet.latLng(place.lat, place.lon).toBounds(radius * 2.2), { duration: 0.5 });
  }, [place, radius]);

  // Un clic choisit la vente ; un second clic sur la même la désélectionne.
  function pick(i: number, fromMap = false) {
    setSelected((cur) => (cur === i ? null : i));
    if (fromMap) document.getElementById(`vente-${i}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const choose = (s: Suggestion) => {
    setPlace(s);
    setQuery(s.label);
    setSuggestions([]);
  };

  return (
    <div className="search">
      <div className="search-panel">
        <form className="search-form" onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="adresse-input">Adresse du bien</label>
          <div className="combo">
            <input
              id="adresse-input"
              type="search"
              autoComplete="off"
              placeholder="Ex. 12 rue de l’Hermine, Vannes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Entrée choisit la première adresse proposée (le formulaire n'a pas de bouton d'envoi).
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (suggestions[0]) choose(suggestions[0]);
                else if (query.trim().length >= 4)
                  geocode(query, center)
                    .then((s) => s[0] && choose(s[0]))
                    .catch(() => setGeoError(true));
              }}
              aria-autocomplete="list"
              aria-controls="adresse-suggestions"
            />
            {suggestions.length > 0 && (
              <ul id="adresse-suggestions" className="suggestions" role="listbox">
                {suggestions.map((s) => (
                  <li key={s.label} role="option" aria-selected={false}>
                    <button type="button" onClick={() => choose(s)}>
                      {s.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {geoError && <p className="error">Le service d’adresses ne répond pas. Réessaie dans un instant.</p>}
          <div className="filters">
            <label>
              Période
              <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                <option value={12}>12 derniers mois publiés</option>
                <option value={24}>24 derniers mois publiés</option>
                <option value={36}>36 derniers mois publiés</option>
              </select>
            </label>
            <label className="radius-field">
              Rayon : {rayonLabel(radius)}
              <input
                type="range"
                min={RADIUS_MIN}
                max={RADIUS_MAX}
                step={50}
                value={radius}
                onChange={(e) => setRadius(Number(e.target.value))}
                aria-valuetext={rayonLabel(radius)}
              />
            </label>
            <label>
              Surface min.
              <input inputMode="numeric" value={minSurface} onChange={(e) => setMinSurface(e.target.value.replace(/\D/g, ""))} placeholder="m²" />
            </label>
            <label>
              Surface max.
              <input inputMode="numeric" value={maxSurface} onChange={(e) => setMaxSurface(e.target.value.replace(/\D/g, ""))} placeholder="m²" />
            </label>
          </div>
        </form>

        {dvfError && <p className="error">Les ventes DVF ne sont pas encore téléchargées pour cette recherche. Lance le téléchargement depuis l’onglet « Ma recherche ».</p>}
        {!place && !dvfError && (
          <p className="hint">
            Tape une adresse : tu verras les maisons vendues autour (jusqu’à 1 km, rayon réglable), avec leur prix réel, leur surface et leur date de vente. Clique sur une vente pour la repérer sur la carte.
            {dvf?.latestDate ? ` Les ventes sont publiées avec retard : données DVF jusqu’au ${dateCourte(dvf.latestDate)}.` : ""}
          </p>
        )}

        {place && (
          <>
            <dl className="search-stats">
              <div>
                <dt>Ventes à moins de {rayonLabel(radius)}</dt>
                <dd>{stats.n}</dd>
              </div>
              <div>
                <dt>Prix médian au m²</dt>
                <dd>{m2price(stats.m2)}</dd>
              </div>
              <div>
                <dt>Prix médian</dt>
                <dd>{euros(stats.prix)}</dd>
              </div>
              <div>
                <dt>Surface médiane</dt>
                <dd>{stats.surface ? `${num(stats.surface)} m²` : "—"}</dd>
              </div>
            </dl>
            {stats.n === 0 ? (
              <p className="hint">Aucune vente de maison dans ce rayon sur la période. Élargis le rayon ou la période, ou retire les filtres de surface.</p>
            ) : (
              <ol className="sales">
                {sales.map((s, i) => (
                  <li
                    key={`${s.date}${s.adresse}${s.prix}`}
                    id={`vente-${i}`}
                    className={[i === hovered ? "is-hovered" : "", i === selected ? "is-selected" : ""].join(" ").trim() || undefined}
                    onMouseEnter={() => setHovered(i)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => pick(i)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        pick(i);
                      }
                    }}
                    tabIndex={0}
                    aria-pressed={i === selected}
                    aria-label={`Montrer sur la carte : ${s.adresse || "adresse non renseignée"}, ${s.commune}`}
                  >
                    <div>
                      <p className="sale-addr">
                        {s.adresse || "Adresse non renseignée"}, {s.commune}
                      </p>
                      <p className="muted small">
                        Vendue le {dateCourte(s.date)}, à {num(Math.round(s.dist / 10) * 10)} m
                      </p>
                    </div>
                    <div className="sale-figs">
                      <strong>{euros(s.prix)}</strong>
                      <span>
                        {num(s.surface)} m²{s.pieces ? `, ${s.pieces} p.` : ""}
                        {s.terrain ? `, terrain ${num(s.terrain)} m²` : ""}
                      </span>
                      <span className={stats.m2 && s.m2 < stats.m2 ? "below" : "above"}>{m2price(s.m2)}</span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
      <div className="search-map" ref={mapEl} aria-label="Carte des ventes autour de l’adresse" />
    </div>
  );
}
