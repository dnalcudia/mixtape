// Proxy: se ejecuta antes de cada petición. Es la "puerta" de la app.
//
// Mixtape no tiene usuarios ni contraseñas: confía en que solo tú, desde tu propio Mac, le hablas.
// Escuchar solo en 127.0.0.1 impide que otro equipo de la red entre, pero no basta:
//  - CSRF: cualquier web que visites podría hacer que TU navegador mande peticiones a
//    http://127.0.0.1:3000 (descargar, exportar, borrar…) sin que te enteres.
//  - DNS rebinding: una web maliciosa puede hacer que su dominio apunte a 127.0.0.1 y leer las respuestas.
// Por eso aquí se rechaza todo lo que no venga de la propia app.
import { NextResponse, type NextRequest } from "next/server";

const LOCAL_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function deny(reason: string) {
  return new NextResponse(`Mixtape solo acepta peticiones de la propia app (${reason}).`, { status: 403 });
}

export function proxy(request: NextRequest) {
  // 1) El nombre al que se llamó tiene que ser local (contra DNS rebinding)
  const host = request.headers.get("host") ?? "";
  if (!LOCAL_HOST.test(host)) return deny("host");

  // 2) Sec-Fetch-Site lo pone el navegador y una web no puede falsificarlo:
  //    "same-origin" = desde la propia app; "none" = lo escribiste tú en la barra de direcciones.
  const site = request.headers.get("sec-fetch-site");
  const isApi = request.nextUrl.pathname.startsWith("/api/");
  const unsafe = !SAFE_METHODS.has(request.method);
  if ((isApi || unsafe) && site && site !== "same-origin" && site !== "none") return deny("origen");

  // 3) Para lo que cambia cosas (POST, DELETE…), además el Origin tiene que ser este mismo servidor
  if (unsafe) {
    const origin = request.headers.get("origin");
    if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return deny("origen"); // "null", otra web…
  }
  return NextResponse.next();
}

export const config = {
  // Todo menos los archivos estáticos de Next (JS, CSS, fuentes)
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
