import { ingest } from "@/lib/analyse";
import { authorized, corsHeaders } from "@/lib/cors";
import { readStore, writeStore } from "@/lib/store";
import type { RawAd } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}

// Reçoit la collecte du jour (envoyée depuis l'onglet Leboncoin) et met à jour les annonces.
export async function POST(req: Request) {
  const headers = corsHeaders(req.headers.get("origin"));
  if (!authorized(req)) return Response.json({ error: "Jeton invalide" }, { status: 401, headers });

  let payload: { ads?: RawAd[]; complete?: boolean };
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "Corps JSON illisible" }, { status: 400, headers });
  }
  if (!Array.isArray(payload.ads) || payload.ads.length === 0)
    return Response.json({ error: "Aucune annonce reçue" }, { status: 400, headers });

  const store = await readStore();
  const { added, newDeals } = await ingest(store, payload.ads, payload.complete === true);
  await writeStore(store);

  const active = Object.values(store.ads).filter((a) => a.active);
  return Response.json(
    {
      ok: true,
      received: payload.ads.length,
      active: active.length,
      added: added.length,
      deals: active.filter((a) => a.verdict === "Bonne affaire").length,
      newDeals: newDeals.map((a) => ({
        id: a.id,
        url: a.url,
        titre: a.subject,
        etat: a.etat,
        annee: a.buildingYear ?? null,
        prix: a.price,
        travaux: a.works,
        prixAvecTravaux: a.works ? a.totalPrice : null,
        surface: a.square,
        prixM2Retenu: Math.round(a.totalM2),
        ecartPct: Math.round(a.totalGap * 1000) / 10,
        reference: a.refSource,
        quartier: a.district ?? null,
        dpe: a.dpe ?? null,
        terrain: a.land ?? null,
        horsZone: a.inZone === false,
        localisationImprecise: a.inZone === null,
        ancienPrix: a.oldPrice ?? null,
        mention: a.mention,
      })),
    },
    { headers },
  );
}
