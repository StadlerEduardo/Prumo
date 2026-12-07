import { NextRequest } from "next/server";
import { CATEGORIES, round2, todayISO } from "@/lib/finance";
import { decodeStatement, markDuplicates, parseStatement, toInsertRows, type ImportRow } from "@/lib/import";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/schema";
import { isReasonableDate, isValidAmount, MB, readForm, readJson, rejectCrossSite } from "@/lib/security";
import { fail, getSettings, insertTransactions, listExternalIds, listTransactions, reply } from "@/lib/store";

export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;

/**
 * Importação em lote de extratos.
 *
 * 1. Pré-visualização — `multipart/form-data` com `file` (.csv/.ofx). Retorna as linhas com
 *    categoria sugerida e marcação de duplicadas; nada é gravado.
 *    Envie também `commit=true` para gravar direto as linhas novas (sem revisão).
 * 2. Confirmação — `application/json` `{ rows: ImportRow[] }` com as linhas revisadas pelo usuário.
 */
export async function POST(req: NextRequest) {
  const blocked = rejectCrossSite(req);
  if (blocked) return blocked;
  const contentType = req.headers.get("content-type") ?? "";
  return contentType.includes("multipart/form-data") ? handleUpload(req) : handleCommit(req);
}

async function handleUpload(req: NextRequest) {
  const steps = ["Node recebeu o arquivo (multipart/form-data)"];
  // Limite aplicado ANTES do parse: o corpo é lido em partes e abortado se passar do teto.
  const parsedForm = await readForm(req, MAX_BYTES + 64 * 1024);
  if (!parsedForm.ok) return parsedForm.response;
  const form = parsedForm.value;
  const file = form.get("file");
  if (!(file instanceof File)) return fail("Envie o extrato no campo 'file'", steps);
  if (!/\.(csv|ofx)$/i.test(file.name)) return fail("Formato não suportado: use .csv ou .ofx", steps);
  if (file.size > MAX_BYTES) return fail("Arquivo maior que 5 MB", steps);

  const text = decodeStatement(new Uint8Array(await file.arrayBuffer()));
  steps.push(`Decodificou ${file.name} (${Math.round(file.size / 1024)} KB)`);

  const settings = getSettings();
  let parsed;
  try {
    parsed = parseStatement(text, file.name, settings);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Não foi possível ler o extrato", steps, 422);
  }
  if (parsed.rows.length === 0) return fail("Nenhum lançamento encontrado no arquivo", steps, 422);
  if (parsed.rows.length > MAX_ROWS) return fail(`Extrato com mais de ${MAX_ROWS} lançamentos`, steps, 413);
  steps.push(`Reconheceu formato ${parsed.format}${parsed.bank ? ` (${parsed.bank})` : ""}: ${parsed.rows.length} lançamentos`);

  // Linhas do arquivo passam pelos mesmos limites da digitação manual (valor e data plausíveis).
  const plausible = parsed.rows.filter((r) => isValidAmount(r.amount) && isReasonableDate(r.date) && isReasonableDate(r.cashDate));
  if (plausible.length < parsed.rows.length) parsed.warnings.push(`${parsed.rows.length - plausible.length} linha(s) ignorada(s) por valor ou data fora dos limites`);
  if (plausible.length === 0) return fail("Nenhum lançamento válido no arquivo", steps, 422);
  const rows = markDuplicates(plausible, listTransactions(), listExternalIds());
  const duplicates = rows.filter((r) => r.duplicate).length;
  steps.push(`Sugeriu categorias por palavra-chave e marcou ${duplicates} duplicado(s)`);

  if (form.get("commit") === "true") {
    const inserted = insertTransactions(toInsertRows(rows.filter((r) => !r.duplicate && !r.skip)));
    steps.push(`Drizzle gravou ${inserted} linha(s) em lote`);
    return reply({ inserted, duplicates }, steps, 201);
  }

  const totals = rows.reduce(
    (acc, r) => (r.duplicate || r.skip ? acc : r.type === "in" ? { ...acc, income: acc.income + r.amount } : { ...acc, expense: acc.expense + r.amount }),
    { income: 0, expense: 0 },
  );
  return reply(
    {
      format: parsed.format,
      bank: parsed.bank,
      fileName: file.name,
      rows,
      warnings: parsed.warnings.slice(0, 20),
      stats: { total: rows.length, duplicates, new: rows.length - duplicates, income: round2(totals.income), expense: round2(totals.expense) },
    },
    steps,
  );
}

function validateRow(input: unknown): ImportRow | null {
  if (!input || typeof input !== "object") return null;
  const r = input as Record<string, unknown>;
  const amount = round2(Number(r.amount));
  const installments = Number(r.installments ?? 1);
  const installmentNumber = Number(r.installmentNumber ?? 1);
  const paymentMethod = r.paymentMethod as PaymentMethod;
  const ok =
    typeof r.externalId === "string" && r.externalId.length > 0 && r.externalId.length <= 200 &&
    typeof r.description === "string" && r.description.trim().length > 0 &&
    typeof r.date === "string" && isReasonableDate(r.date) &&
    typeof r.cashDate === "string" && isReasonableDate(r.cashDate) &&
    isValidAmount(amount) &&
    (r.type === "in" || r.type === "out") &&
    typeof r.category === "string" && CATEGORIES.includes(r.category) &&
    PAYMENT_METHODS.includes(paymentMethod) &&
    Number.isInteger(installments) && installments >= 1 && installments <= 48 &&
    Number.isInteger(installmentNumber) && installmentNumber >= 1 && installmentNumber <= installments;
  if (!ok) return null;
  return {
    externalId: r.externalId as string,
    date: r.date as string,
    cashDate: r.cashDate as string,
    description: (r.description as string).trim().slice(0, 120),
    amount,
    type: r.type as "in" | "out",
    category: r.category as string,
    paymentMethod,
    installments,
    installmentNumber,
    duplicate: false,
    skip: false,
    note: null,
  };
}

async function handleCommit(req: NextRequest) {
  const steps = ["Node leu as linhas revisadas (JSON)"];
  const parsed = await readJson(req, 4 * MB);
  if (!parsed.ok) return parsed.response;
  const body = parsed.value;
  const list = body && typeof body === "object" && Array.isArray((body as { rows?: unknown }).rows) ? (body as { rows: unknown[] }).rows : null;
  if (!list) return fail("Envie { rows: [...] }", steps);
  if (list.length === 0) return fail("Nenhuma linha selecionada", steps);
  if (list.length > MAX_ROWS) return fail(`Máximo de ${MAX_ROWS} linhas por importação`, steps, 413);

  const rows: ImportRow[] = [];
  for (const [i, item] of list.entries()) {
    const row = validateRow(item);
    if (!row) return fail(`Linha ${i + 1} inválida`, steps, 422);
    rows.push(row);
  }
  steps.push(`Validou ${rows.length} linha(s)`);

  // Revalida duplicidade no servidor: o banco pode ter mudado desde a pré-visualização.
  const fresh = markDuplicates(rows, listTransactions(), listExternalIds()).filter((r) => !r.duplicate);
  const skipped = rows.length - fresh.length;
  const inserted = insertTransactions(toInsertRows(fresh));
  steps.push(`Ignorou ${skipped} duplicado(s)`, `Drizzle gravou ${inserted} linha(s) em lote (inclui parcelas futuras projetadas)`);
  return reply({ inserted, skipped, referenceDate: todayISO() }, steps, 201);
}
