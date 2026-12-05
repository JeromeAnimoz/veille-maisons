import { promises as fs } from "fs";
import path from "path";
import type { Store } from "./types";

// Les données du site sont des fichiers JSON :
// - en ligne, dans le stockage Blob de Vercel (privé) ;
// - en local (sans stockage Blob connecté), dans le dossier data/.
const ACCESS = (process.env.BLOB_ACCESS === "public" ? "public" : "private") as "public" | "private";
// Vercel fournit soit un jeton (BLOB_READ_WRITE_TOKEN), soit l'identifiant du stockage (BLOB_STORE_ID, connexion OIDC).
const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const localPath = (name: string) => path.join(process.cwd(), "data", name.replace(/\//g, "__"));

export async function readJson<T>(name: string): Promise<T | null> {
  try {
    if (useBlob()) {
      const { get } = await import("@vercel/blob");
      const res = await get(`veille/${name}`, { access: ACCESS, useCache: false });
      if (!res || res.statusCode !== 200) return null;
      return JSON.parse(await new Response(res.stream).text()) as T;
    }
    return JSON.parse(await fs.readFile(localPath(name), "utf8")) as T;
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code !== "ENOENT" && !String(e).includes("not found")) console.error(`Lecture de ${name} impossible :`, e);
    return null;
  }
}

export async function writeJson(name: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value);
  if (useBlob()) {
    const { put } = await import("@vercel/blob");
    await put(`veille/${name}`, body, {
      access: ACCESS,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 60,
    });
    return;
  }
  await fs.mkdir(path.dirname(localPath(name)), { recursive: true });
  await fs.writeFile(localPath(name), body);
}

export async function readStore(): Promise<Store> {
  const s = await readJson<Store>("annonces.json");
  return { updatedAt: s?.updatedAt ?? null, ads: s?.ads ?? {} };
}

export const writeStore = (store: Store) => writeJson("annonces.json", store);
