import Dashboard from "@/components/Dashboard";
import type { AdView } from "@/components/Annonces";
import { publicSettings, readSettings } from "@/lib/settings";
import { readJson, readStore } from "@/lib/store";
import { recompute } from "@/lib/analyse";
import type { DvfZone } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [store, settings] = await Promise.all([readStore(), readSettings()]);
  // Version d'essai : les règles d'analyse en test s'appliquent tout de suite aux annonces affichées (sans rien enregistrer).
  if (process.env.VERCEL_ENV === "preview") recompute(store, await readJson<DvfZone>("dvf-zone.json"), settings);
  // Le texte complet des annonces n'est pas envoyé au navigateur.
  const ads: AdView[] = Object.values(store.ads).map(({ body: _body, ...rest }) => ({
    ...rest,
    priceHistory: rest.priceHistory ?? [],
    refM2: rest.refM2 ?? null,
    refN: rest.refN ?? 0,
    distanceKm: rest.distanceKm ?? null,
  }));
  return <Dashboard ads={ads} updatedAt={store.updatedAt} settings={publicSettings(settings)} />;
}
