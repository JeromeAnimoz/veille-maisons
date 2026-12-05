import { NextResponse, type NextRequest } from "next/server";

// Tout le site est protégé par un identifiant et un mot de passe (fenêtre du navigateur),
// sauf les deux adresses utilisées par la veille quotidienne, protégées par leur propre jeton.
export const config = {
  matcher: ["/((?!api/ingest|api/known|_next/static|_next/image|favicon.ico).*)"],
};

export function middleware(req: NextRequest) {
  const user = process.env.SITE_USER || "vannes";
  const pass = process.env.SITE_PASSWORD;
  if (!pass) return new NextResponse("Mot de passe du site non configuré (variable SITE_PASSWORD).", { status: 503 });

  const header = req.headers.get("authorization");
  if (header?.startsWith("Basic ")) {
    try {
      const decoded = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0)));
      const i = decoded.indexOf(":");
      if (decoded.slice(0, i) === user && decoded.slice(i + 1) === pass) return NextResponse.next();
    } catch {
      /* en-tête illisible : on redemande */
    }
  }
  return new NextResponse("Accès réservé.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Veille maisons Vannes", charset="UTF-8"' },
  });
}
