import Dashboard from "@/components/Dashboard";
import type { AdView } from "@/components/Annonces";
import { REFS } from "@/lib/analyse";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Page() {
  const store = await readStore();
  // Le texte complet des annonces n'est pas envoyé au navigateur.
  const ads: AdView[] = Object.values(store.ads).map(({ body: _body, ...rest }) => rest);
  return (
    <Dashboard
      ads={ads}
      updatedAt={store.updatedAt}
      market={{ zoneMedian: REFS.zoneMedian, medianLast24m: REFS.medianLast24m, nVentes: REFS.nVentes }}
    />
  );
}
