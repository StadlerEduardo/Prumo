import { NextRequest } from "next/server";
import { CATEGORIES, todayISO } from "@/lib/finance";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/schema";
import { isReasonableDate, isValidAmount, MAX_AMOUNT, readJson, rejectCrossSite } from "@/lib/security";
import { deleteTransaction, expandPurchase, fail, getSettings, insertTransactions, listTransactions, reply } from "@/lib/store";

export const dynamic = "force-dynamic";

const MAX_INSTALLMENTS = 48;

export async function GET(req: NextRequest) {
  const all = listTransactions();
  const scope = req.nextUrl.searchParams.get("scope"); // "realized" = só o que já aconteceu
  const today = todayISO();
  const list = (scope === "realized" ? all.filter((t) => t.date <= today) : all).reverse();
  return reply(list, [`Drizzle leu ${all.length} lançamentos do SQLite`, scope === "realized" ? "Filtrou só os realizados até hoje" : "Incluiu parcelas e lançamentos futuros", "Ordenou do mais recente ao mais antigo"]);
}

export async function POST(req: NextRequest) {
  const blocked = rejectCrossSite(req);
  if (blocked) return blocked;
  const steps = ["Node recebeu a requisição e leu o corpo JSON"];
  const parsed = await readJson(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.value;
  if (!b || typeof b !== "object" || Array.isArray(b)) return fail("JSON inválido", steps);
  const body = b as Record<string, unknown>;

  const description = typeof body.description === "string" ? body.description.trim() : "";
  const amount = Math.round(Number(body.amount) * 100) / 100;
  const type = body.type;
  const category = typeof body.category === "string" ? body.category : "";
  const paymentMethod: PaymentMethod = PAYMENT_METHODS.includes(body.paymentMethod as PaymentMethod) ? (body.paymentMethod as PaymentMethod) : "pix_debit";
  const installments = body.installments === undefined ? 1 : Number(body.installments);
  const date = typeof body.date === "string" && body.date ? body.date : todayISO();

  if (!description || description.length > 60) return fail("Descreva o lançamento em até 60 caracteres", steps);
  if (!isValidAmount(amount)) return fail(`Informe um valor maior que zero e até ${MAX_AMOUNT.toLocaleString("pt-BR")}`, steps);
  if (type !== "in" && type !== "out") return fail("Tipo deve ser entrada ou saída", steps);
  if (!CATEGORIES.includes(category)) return fail("Categoria desconhecida", steps);
  if (!isReasonableDate(date)) return fail("Data inválida (use AAAA-MM-DD, entre 2000 e 2100)", steps);
  if (!Number.isInteger(installments) || installments < 1 || installments > MAX_INSTALLMENTS) return fail(`Parcelas devem ser de 1 a ${MAX_INSTALLMENTS}`, steps);
  if (installments > 1 && paymentMethod !== "credit_card") return fail("Parcelamento só é possível no cartão de crédito", steps);
  if (type === "in" && paymentMethod === "credit_card") return fail("Entradas não podem ser no cartão de crédito", steps);
  steps.push("Validou descrição, valor, tipo, categoria, data, meio de pagamento e parcelas");

  const settings = getSettings();
  const rows = expandPurchase(
    { description, amount, type, category, date, paymentMethod, installments, isRecurring: body.isRecurring === true },
    settings,
  );
  if (paymentMethod === "credit_card") {
    steps.push(`Cartão (fecha dia ${settings.cardClosingDay}, vence dia ${settings.cardDueDay}): 1ª parcela em ${rows[0].date}`);
  }
  const inserted = insertTransactions(rows);
  steps.push(`Drizzle gravou ${inserted} linha(s) numa transação SQLite`);
  return reply({ ids: rows.map((r) => r.id), installments: rows.length, firstCashDate: rows[0].date }, steps, 201);
}

export async function DELETE(req: NextRequest) {
  const blocked = rejectCrossSite(req);
  if (blocked) return blocked;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const scope = req.nextUrl.searchParams.get("scope") === "single" ? "single" : "group";
  const removed = deleteTransaction(id, scope);
  if (removed.length === 0) return fail("Lançamento não encontrado", [`Procurou o id ${id.slice(0, 40)}`], 404);
  return reply({ ids: removed }, [`Encontrou o id ${id.slice(0, 8)}`, removed.length > 1 ? `Removeu a compra inteira (${removed.length} parcelas)` : "Removeu o lançamento"]);
}
