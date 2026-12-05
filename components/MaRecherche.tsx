"use client";

import { useEffect, useState } from "react";
import { DEFAULT_PREFS, type Prefs } from "@/lib/evaluate";
import type { PublicSettings } from "@/lib/settings";
import type { City } from "@/lib/types";
import { dateCourte, euros, num } from "@/lib/format";

type Props = {
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  settings: PublicSettings;
  dvf: { latestDate: string | null; communes: number; ventes: number } | null;
};

type Step = { label: string; done: boolean; detail?: string };

const toNum = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\s/g, "")) || null);

function NumField({ label, value, onChange, suffix }: { label: string; value: number | null; onChange: (v: number | null) => void; suffix: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="field-input">
        <input inputMode="numeric" value={value ?? ""} placeholder="—" onChange={(e) => onChange(toNum(e.target.value))} />
        <em>{suffix}</em>
      </span>
    </label>
  );
}

const samePrefs = (a: Prefs, b: Prefs) => (Object.keys(DEFAULT_PREFS) as (keyof Prefs)[]).every((k) => a[k] === b[k]);

function checkPrefs(p: Prefs): string | null {
  if (p.prixMin != null && p.prixMax != null && p.prixMin > p.prixMax) return "Le prix minimum dépasse le prix maximum.";
  if (p.surfaceMin != null && p.surfaceMax != null && p.surfaceMin > p.surfaceMax) return "La surface minimum dépasse la surface maximum.";
  if (p.seuil <= 0 || p.seuil >= 100) return "Le seuil « bonne affaire » doit être compris entre 1 et 99 %.";
  return null;
}

export default function MaRecherche({ prefs, setPrefs, settings, dvf }: Props) {
  // Les champs modifient un brouillon ; rien ne change à l'affichage avant « Valider mes critères ».
  const [draft, setDraft] = useState<Prefs>(prefs);
  const [saved, setSaved] = useState(false);
  useEffect(() => setDraft(prefs), [prefs]);
  const set = (patch: Partial<Prefs>) => {
    setDraft({ ...draft, ...patch });
    setSaved(false);
  };
  const dirty = !samePrefs(draft, prefs);
  const draftError = checkPrefs(draft);
  const validate = () => {
    if (draftError) return;
    setPrefs(draft);
    setSaved(true);
  };

  // Ville de la recherche (partagée)
  const [cityQuery, setCityQuery] = useState("");
  const [cities, setCities] = useState<(City & { population?: number })[]>([]);
  const [city, setCity] = useState<City | null>(null);
  const [code, setCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notifyMsg, setNotifyMsg] = useState<string | null>(null);

  useEffect(() => {
    if (cityQuery.trim().length < 2 || cityQuery === city?.nom) {
      setCities([]);
      return;
    }
    const t = setTimeout(() => {
      fetch(
        `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(cityQuery)}&fields=nom,code,codesPostaux,codeDepartement,population&boost=population&limit=6`,
      )
        .then((r) => r.json())
        .then((list: { nom: string; code: string; codesPostaux: string[]; codeDepartement: string; population?: number }[]) =>
          setCities(list.map((c) => ({ nom: c.nom, code: c.code, codesPostaux: c.codesPostaux, departement: c.codeDepartement, population: c.population }))),
        )
        .catch(() => setCities([]));
    }, 250);
    return () => clearTimeout(t);
  }, [cityQuery, city]);

  const authBody = () => (settings.hasCode ? { code } : { newCode });

  async function post<T>(url: string, body: object): Promise<T> {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((json as { error?: string }).error ?? `Erreur ${res.status}`);
    return json as T;
  }

  async function run(target: City) {
    setConfirming(false);
    setError(null);
    const list: Step[] = [{ label: "Repérage de la mairie et des communes à moins de 5 km", done: false }];
    setSteps([...list]);
    try {
      const prep = await post<{ searchId: string; communes: Record<string, string> }>("/api/search/prepare", { city: target, ...authBody() });
      // Une fois le code créé, il sert aux étapes suivantes.
      const auth = settings.hasCode ? { code } : { code: newCode };
      list[0] = { ...list[0], done: true, detail: `${Object.keys(prep.communes).length} communes` };
      const codes = Object.keys(prep.communes);
      codes.forEach((c) => list.push({ label: `Ventes DVF : ${prep.communes[c]}`, done: false }));
      list.push({ label: "Recalcul des annonces", done: false });
      setSteps([...list]);
      // Trois communes à la fois.
      let i = 0;
      const worker = async () => {
        while (i < codes.length) {
          const k = i++;
          const r = await post<{ ventes: number }>("/api/search/commune", { searchId: prep.searchId, commune: codes[k], ...auth });
          list[k + 1] = { ...list[k + 1], done: true, detail: `${r.ventes} ventes` };
          setSteps([...list]);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      const fin = await post<{ ventes: number }>("/api/search/finish", { searchId: prep.searchId, ...auth });
      list[list.length - 1] = { ...list[list.length - 1], done: true, detail: `${num(fin.ventes)} ventes de maisons` };
      setSteps([...list]);
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function saveNotify() {
    setNotifyMsg(null);
    try {
      await post("/api/settings", { notifyPrefs: prefs, ...(settings.hasCode ? { code } : { newCode }) });
      setNotifyMsg("Les notifications du matin utilisent maintenant tes critères.");
    } catch (e) {
      setNotifyMsg((e as Error).message);
    }
  }

  const sameCity = city?.code === settings.city.code;
  const codeOk = settings.hasCode ? code.length > 0 : newCode.trim().length >= 4;
  const np = settings.notifyPrefs;

  return (
    <div className="settings">
      <section className="panel" aria-labelledby="crit-title">
        <h2 id="crit-title">Mes critères</h2>
        <p className="panel-note">
          Ils ne changent que ton affichage, sur cet appareil : chaque personne garde les siens, et la collecte du matin n’en dépend pas.
        </p>
        <div className="fields">
          <NumField label="Prix minimum" value={draft.prixMin} onChange={(v) => set({ prixMin: v })} suffix="€" />
          <NumField label="Prix maximum" value={draft.prixMax} onChange={(v) => set({ prixMax: v })} suffix="€" />
          <NumField label="Surface minimum" value={draft.surfaceMin} onChange={(v) => set({ surfaceMin: v })} suffix="m²" />
          <NumField label="Surface maximum" value={draft.surfaceMax} onChange={(v) => set({ surfaceMax: v })} suffix="m²" />
          <NumField label="Coût des travaux" value={draft.travauxM2} onChange={(v) => set({ travauxM2: v ?? 0 })} suffix="€/m²" />
          <NumField label="Bonne affaire à partir de" value={draft.seuil} onChange={(v) => set({ seuil: v ?? 0 })} suffix="% sous la référence" />
        </div>
        <p className="panel-note small">
          Les annonces sont relevées de 50 à 300 m², quel que soit le prix : tes critères filtrent ensuite ce que tu vois. Le coût des travaux s’applique
          aux maisons dont l’annonce mentionne des travaux.
        </p>
        <div className="form-actions">
          <button className="btn" disabled={!dirty || Boolean(draftError)} onClick={validate}>
            Valider mes critères
          </button>
          {dirty ? (
            <button className="btn-ghost" onClick={() => setDraft(prefs)}>
              Annuler les modifications
            </button>
          ) : null}
          {!samePrefs(draft, DEFAULT_PREFS) ? (
            <button className="btn-ghost" onClick={() => set(DEFAULT_PREFS)}>
              Revenir aux valeurs par défaut
            </button>
          ) : null}
          <p className={`form-status ${draftError ? "is-error" : dirty ? "is-pending" : saved ? "is-ok" : ""}`} role="status">
            {draftError ??
              (dirty ? (
                "Modifications pas encore validées."
              ) : saved ? (
                <>
                  Critères enregistrés. <a href="#tableau">Voir le tableau de bord</a>
                </>
              ) : (
                ""
              ))}
          </p>
        </div>
      </section>

      <section className="panel" aria-labelledby="notif-title">
        <h2 id="notif-title">Notifications du matin</h2>
        <p className="panel-note">
          Elles signalent les nouvelles bonnes affaires selon ces critères : prix {np.prixMin ? `dès ${euros(np.prixMin)}` : "sans minimum"},{" "}
          {np.prixMax ? `jusqu’à ${euros(np.prixMax)}` : "sans maximum"}, surface {np.surfaceMin ?? 0} à {np.surfaceMax ?? "∞"} m², travaux{" "}
          {num(np.travauxM2)} €/m², seuil −{np.seuil} %.
        </p>
        <div className="row-actions">
          {settings.hasCode ? (
            <input className="code" type="password" placeholder="Code de modification" value={code} onChange={(e) => setCode(e.target.value)} />
          ) : (
            <input className="code" type="password" placeholder="Choisis un code (4 caractères min.)" value={newCode} onChange={(e) => setNewCode(e.target.value)} />
          )}
          <button className="btn" disabled={!codeOk || dirty} onClick={saveNotify}>
            Utiliser mes critères pour les notifications
          </button>
        </div>
        {dirty && <p className="panel-note small">Valide d’abord tes critères ci-dessus.</p>}
        {notifyMsg && <p className="panel-note">{notifyMsg}</p>}
      </section>

      <section className="panel" aria-labelledby="ville-title">
        <h2 id="ville-title">Ville de la recherche</h2>
        <p className="panel-note">
          Commune pour tout le monde. Actuellement : <strong>{settings.city.nom}</strong> ({settings.city.codesPostaux.join(", ")}), ventes DVF dans un rayon de{" "}
          {settings.radiusKm} km autour de la {settings.center.source}
          {dvf ? `, ${num(dvf.ventes)} ventes de maisons dans ${dvf.communes} communes, jusqu’au ${dateCourte(dvf.latestDate)}` : ""}.
        </p>
        <div className="combo city-combo">
          <input
            type="search"
            placeholder="Nouvelle ville, ex. Auray"
            value={cityQuery}
            onChange={(e) => {
              setCityQuery(e.target.value);
              setCity(null);
            }}
            aria-label="Nouvelle ville"
          />
          {cities.length > 0 && (
            <ul className="suggestions" role="listbox">
              {cities.map((c) => (
                <li key={c.code} role="option" aria-selected={false}>
                  <button
                    type="button"
                    onClick={() => {
                      setCity(c);
                      setCityQuery(c.nom);
                      setCities([]);
                    }}
                  >
                    {c.nom} ({c.codesPostaux[0]}
                    {c.codesPostaux.length > 1 ? "…" : ""}, {c.departement})
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="row-actions">
          {settings.hasCode ? (
            <input className="code" type="password" placeholder="Code de modification" value={code} onChange={(e) => setCode(e.target.value)} />
          ) : (
            <input className="code" type="password" placeholder="Choisis un code (4 caractères min.)" value={newCode} onChange={(e) => setNewCode(e.target.value)} />
          )}
          <button className="btn" disabled={!city || !codeOk || Boolean(steps && !error)} onClick={() => setConfirming(true)}>
            {sameCity ? "Mettre à jour les ventes DVF" : "Changer la recherche"}
          </button>
        </div>
        {!settings.hasCode && (
          <p className="panel-note small">Le code protège la ville et les notifications. Garde-le pour toi : sans lui, les autres peuvent consulter mais pas modifier.</p>
        )}
      </section>

      {confirming && city && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="modal">
            <h3 id="confirm-title">{sameCity ? `Mettre à jour les ventes de ${city.nom} ?` : `Passer la recherche sur ${city.nom} ?`}</h3>
            <ul>
              <li>Les ventes DVF de maisons à moins de {settings.radiusKm} km de la mairie seront téléchargées : une à deux minutes.</li>
              {!sameCity && <li>Les annonces de {settings.city.nom} passent dans « Biens vendus », rubrique « Anciennes recherches ».</li>}
              {!sameCity && <li>Les annonces de {city.nom} arriveront à la prochaine collecte, demain à 7h31.</li>}
              <li>Le changement vaut pour tous ceux qui utilisent le site.</li>
            </ul>
            <div className="row-actions">
              <button className="btn-ghost" onClick={() => setConfirming(false)}>
                Annuler
              </button>
              <button className="btn" onClick={() => run(city)}>
                {sameCity ? "Mettre à jour" : `Passer sur ${city.nom}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {steps && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="progress-title">
          <div className="modal">
            <h3 id="progress-title">{error ? "Le changement n’a pas abouti" : "Changement de recherche en cours"}</h3>
            <div className="progress" aria-hidden>
              <span style={{ width: `${(steps.filter((s) => s.done).length / steps.length) * 100}%` }} />
            </div>
            <ol className="steps">
              {steps.map((s) => (
                <li key={s.label} className={s.done ? "done" : ""}>
                  {s.label}
                  {s.detail ? <span className="muted"> : {s.detail}</span> : null}
                </li>
              ))}
            </ol>
            {error && (
              <>
                <p className="error">{error}</p>
                <button className="btn-ghost" onClick={() => setSteps(null)}>
                  Fermer
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
