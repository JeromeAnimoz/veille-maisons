import { hashCode } from "./settings";
import type { Settings } from "./types";

/** Droit de modifier la recherche : bon code, ou jeton de la veille (pour l'administration). */
export function canEdit(req: Request, settings: Settings, code: unknown): boolean {
  const token = process.env.INGEST_TOKEN;
  if (token && req.headers.get("authorization") === `Bearer ${token}`) return true;
  if (!settings.codeHash) return false;
  return typeof code === "string" && hashCode(code) === settings.codeHash;
}
