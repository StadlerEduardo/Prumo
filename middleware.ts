import { NextResponse, type NextRequest } from "next/server";

/**
 * Proteção de acesso por senha (HTTP Basic Auth) para todo o app e a API.
 *
 * Ative definindo `PRUMO_BASIC_AUTH="usuario:senha-forte"` no ambiente do servidor.
 * Sem a variável, o app fica aberto: adequado só para uso local (`localhost`).
 * O Prumo ainda não tem contas de usuário; esta é a barreira mínima antes de publicar.
 */

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** Comparação em tempo constante (compara os hashes, que têm sempre o mesmo tamanho). */
async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

export async function middleware(req: NextRequest) {
  const expected = process.env.PRUMO_BASIC_AUTH;
  if (!expected) return NextResponse.next();

  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    let provided = "";
    try {
      provided = atob(header.slice(6));
    } catch {
      provided = "";
    }
    if (await safeEqual(provided, expected)) return NextResponse.next();
  }

  return new NextResponse("Autenticação necessária", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Prumo", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}

export const config = {
  // Tudo, exceto os arquivos estáticos gerados pelo Next.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
