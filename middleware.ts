import { NextResponse, type NextRequest } from "next/server";

// Si la variable SITE_PASSWORD est définie, le site demande un identifiant et un mot de passe
// (fenêtre du navigateur). Sans cette variable, il est ouvert à tous.
// Les deux adresses utilisées par la veille quotidienne restent protégées par leur propre jeton.
export const config = {
  matcher: ["/((?!api/ingest|api/known|api/settings|_next/static|_next/image|favicon.ico).*)"],
};

export function middleware(req: NextRequest) {
  const user = process.env.SITE_USER || "vannes";
  const pass = process.env.SITE_PASSWORD;
  if (!pass) return NextResponse.next();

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
