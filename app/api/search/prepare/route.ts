import { canEdit } from "@/lib/auth";
import { communesAround, findCenter } from "@/lib/dvf";
import { hashCode, readSettings, writeSettings } from "@/lib/settings";
import type { City } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Étape 1 du changement de recherche : centre (mairie) et communes à télécharger.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { city?: City; code?: string; newCode?: string };
  const settings = await readSettings();
  const firstCode = !settings.codeHash && typeof body.newCode === "string" && body.newCode.trim().length >= 4;
  if (!firstCode && !canEdit(req, settings, body.code))
    return Response.json({ error: settings.codeHash ? "Code incorrect." : "Choisis un code d'au moins 4 caractères." }, { status: 403 });
  const city = body.city;
  if (!city?.code || !city.nom || !Array.isArray(city.codesPostaux) || !city.codesPostaux.length)
    return Response.json({ error: "Ville invalide." }, { status: 400 });

  if (firstCode) settings.codeHash = hashCode(body.newCode!);
  const center = await findCenter(city);
  const communes = await communesAround(center, settings.radiusKm);
  const searchId = city.code === settings.city.code ? settings.searchId : `${city.code}-${Date.now().toString(36)}`;
  settings.pending = { searchId, city, center, communes, startedAt: new Date().toISOString() };
  await writeSettings(settings);
  return Response.json({ searchId, center, communes });
}
