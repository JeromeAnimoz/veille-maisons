import { promises as fs } from "fs";
import path from "path";
import type { Store } from "./types";

// Les annonces sont gardées dans un fichier JSON :
// - en ligne, dans le stockage Blob de Vercel (privé) ;
// - en local (sans stockage Blob connecté), dans data/store.local.json.
const BLOB_PATH = "veille/annonces.json";
const LOCAL_PATH = path.join(process.cwd(), "data", "store.local.json");
const ACCESS = (process.env.BLOB_ACCESS === "public" ? "public" : "private") as "public" | "private";

const empty = (): Store => ({ updatedAt: null, ads: {}, sectionCache: {} });
// Vercel fournit soit un jeton (BLOB_READ_WRITE_TOKEN), soit l'identifiant du stockage (BLOB_STORE_ID, connexion OIDC).
const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

export async function readStore(): Promise<Store> {
  try {
    if (useBlob()) {
      const { get } = await import("@vercel/blob");
      const res = await get(BLOB_PATH, { access: ACCESS, useCache: false });
      if (!res || res.statusCode !== 200) return empty();
      const text = await new Response(res.stream).text();
      return { ...empty(), ...(JSON.parse(text) as Store) };
    }
    const text = await fs.readFile(LOCAL_PATH, "utf8");
    return { ...empty(), ...(JSON.parse(text) as Store) };
  } catch (e) {
    if ((e as { code?: string }).code !== "ENOENT") console.error("Lecture des annonces impossible :", e);
    return empty();
  }
}

export async function writeStore(store: Store): Promise<void> {
  const body = JSON.stringify(store);
  if (useBlob()) {
    const { put } = await import("@vercel/blob");
    await put(BLOB_PATH, body, {
      access: ACCESS,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 60,
    });
    return;
  }
  await fs.mkdir(path.dirname(LOCAL_PATH), { recursive: true });
  await fs.writeFile(LOCAL_PATH, body);
}
