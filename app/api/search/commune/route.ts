import { canEdit } from "@/lib/auth";
import { communeSales } from "@/lib/dvf";
import { readSettings } from "@/lib/settings";
import { writeJson } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Étape 2 : ventes DVF d'une commune (appelée une fois par commune, pour suivre l'avancement).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { code?: string; commune?: string; searchId?: string };
  const settings = await readSettings();
  if (!canEdit(req, settings, body.code)) return Response.json({ error: "Code incorrect." }, { status: 403 });
  const p = settings.pending;
  if (!p || p.searchId !== body.searchId || !body.commune || !(body.commune in p.communes))
    return Response.json({ error: "Changement de recherche introuvable : recommence." }, { status: 409 });
  const { rows, files, errors, source } = await communeSales(body.commune, p.center, settings.radiusKm);
  await writeJson(`dvf-parts/${p.searchId}/${body.commune}.json`, rows);
  return Response.json({ commune: p.communes[body.commune], ventes: rows.length, fichiers: files, erreurs: errors, source });
}
