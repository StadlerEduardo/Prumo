import { NextResponse, type NextRequest } from "next/server";
import { isISODate } from "./finance";

/**
 * Defesas compartilhadas pelas rotas que alteram dados.
 *
 * - Bloqueio de CSRF: um site de terceiros não pode gravar nada no Prumo de quem o visita.
 * - Limite de tamanho do corpo lido de forma incremental (não confia só no Content-Length).
 * - Limites de valores e datas para impedir números absurdos que distorcem os cálculos.
 */

/** Maior valor aceito em um lançamento, envelope ou limiar: R$ 1 bilhão. */
export const MAX_AMOUNT = 1_000_000_000;
export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

export const KB = 1024;
export const MB = 1024 * KB;

export function isValidAmount(n: number): boolean {
  return Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT;
}

export function isReasonableDate(iso: string): boolean {
  if (!isISODate(iso)) return false;
  const year = Number(iso.slice(0, 4));
  return year >= MIN_YEAR && year <= MAX_YEAR;
}

function forbidden(error: string, status = 403) {
  console.warn("[api] bloqueado:", error);
  return NextResponse.json({ error, steps: [`Bloqueou a requisição: ${error}`] }, { status });
}

/**
 * Recusa requisições de escrita vindas de outro site (CSRF).
 * Navegadores enviam `Sec-Fetch-Site` e `Origin`; clientes sem navegador (curl, scripts) não
 * enviam, e não representam risco de CSRF.
 */
export function rejectCrossSite(req: NextRequest): NextResponse | null {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return forbidden("requisição de outro site não permitida");

  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      return forbidden("origem inválida");
    }
    if (!host || originHost !== host) return forbidden("origem não permitida");
  }
  return null;
}

/** Lê o corpo como bytes, abortando ao passar de `maxBytes`. */
async function readBody(req: NextRequest, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBytes) return null;
  if (!req.body) return new Uint8Array();

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

export type BodyResult<T> = { ok: true; value: T } | { ok: false; response: NextResponse };

/** Exige `Content-Type: application/json` e corpo até `maxBytes`. */
export async function readJson(req: NextRequest, maxBytes = 64 * KB): Promise<BodyResult<unknown>> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return { ok: false, response: forbidden("envie Content-Type: application/json", 415) };
  }
  const bytes = await readBody(req, maxBytes);
  if (!bytes) return { ok: false, response: forbidden(`corpo maior que ${Math.round(maxBytes / KB)} KB`, 413) };
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false, response: forbidden("JSON inválido", 400) };
  }
}

/** Lê `multipart/form-data` com limite de tamanho aplicado antes do parse. */
export async function readForm(req: NextRequest, maxBytes: number): Promise<BodyResult<FormData>> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return { ok: false, response: forbidden("envie multipart/form-data", 415) };
  }
  const bytes = await readBody(req, maxBytes);
  if (!bytes) return { ok: false, response: forbidden(`arquivo maior que ${Math.round(maxBytes / MB)} MB`, 413) };
  try {
    return { ok: true, value: await new Response(bytes, { headers: { "content-type": contentType } }).formData() };
  } catch {
    return { ok: false, response: forbidden("formulário inválido", 400) };
  }
}
