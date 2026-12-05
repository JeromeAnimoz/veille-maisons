import { ingest } from "@/lib/analyse";
import { authorized, corsHeaders } from "@/lib/cors";
import { readSettings } from "@/lib/settings";
import { readJson, readStore, writeStore } from "@/lib/store";
import type { DvfZone, RawAd } from "@/lib/types";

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

  const [store, settings, zone] = await Promise.all([readStore(), readSettings(), readJson<DvfZone>("dvf-zone.json")]);
  const { added, newDeals } = ingest(store, payload.ads, payload.complete === true, zone, settings);
  await writeStore(store);

  const active = Object.values(store.ads).filter((a) => a.active);
  return Response.json(
    {
      ok: true,
      ville: settings.city.nom,
      received: payload.ads.length,
      active: active.length,
      added: added.length,
      removed: Object.values(store.ads).filter((a) => a.removedAt && a.removedAt === store.updatedAt).length,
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
        ecartPct: a.totalGap == null ? null : Math.round(a.totalGap * 1000) / 10,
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
