import Dashboard from "@/components/Dashboard";
import type { AdView } from "@/components/Annonces";
import { publicSettings, readSettings } from "@/lib/settings";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [store, settings] = await Promise.all([readStore(), readSettings()]);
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
