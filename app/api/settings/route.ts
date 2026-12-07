import { NextRequest } from "next/server";
import { CATEGORIES, type Settings } from "@/lib/finance";
import { BUDGET_GROUPS, type BudgetGroup } from "@/lib/schema";
import { isValidAmount, MAX_AMOUNT, readJson, rejectCrossSite } from "@/lib/security";
import { deleteBudget, fail, getSettings, listBudgets, reply, updateSettings, upsertBudget } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return reply({ settings: getSettings(), budgets: listBudgets() }, ["Drizzle leu configurações e envelopes"]);
}

/**
 * Atualiza configurações e/ou envelopes.
 * Corpo: `{ hourlyRate?, dailyAlertThreshold?, cardClosingDay?, cardDueDay?, budgets?: [{ category, monthlyLimit, group? }] }`
 */
export async function PUT(req: NextRequest) {
  const blocked = rejectCrossSite(req);
  if (blocked) return blocked;
  const steps = ["Node leu o corpo JSON"];
  const parsed = await readJson(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.value;
  if (!b || typeof b !== "object" || Array.isArray(b)) return fail("JSON inválido", steps);
  const body = b as Record<string, unknown>;
  const patch: Partial<Settings> = {};

  if ("hourlyRate" in body) {
    if (body.hourlyRate === null || body.hourlyRate === "") patch.hourlyRate = null;
    else {
      const v = Number(body.hourlyRate);
      if (!Number.isFinite(v) || v <= 0 || v > 100_000) return fail("Valor da hora deve ser maior que zero", steps);
      patch.hourlyRate = Math.round(v * 100) / 100;
    }
  }
  if ("dailyAlertThreshold" in body) {
    const v = Number(body.dailyAlertThreshold);
    if (!Number.isFinite(v) || v < 0 || v > MAX_AMOUNT) return fail("Limiar de alerta inválido", steps);
    patch.dailyAlertThreshold = Math.round(v * 100) / 100;
  }
  for (const key of ["cardClosingDay", "cardDueDay"] as const) {
    if (key in body) {
      const v = Number(body[key]);
      if (!Number.isInteger(v) || v < 1 || v > 28) return fail("Dias de fechamento e vencimento devem estar entre 1 e 28", steps);
      patch[key] = v;
    }
  }
  steps.push(`Validou ${Object.keys(patch).length} configuração(ões)`);
  const settings = updateSettings(patch);

  if (Array.isArray(body.budgets)) {
    if (body.budgets.length > 50) return fail("Máximo de 50 envelopes por requisição", steps);
    for (const item of body.budgets as unknown[]) {
      const it = (item ?? {}) as Record<string, unknown>;
      const category = String(it.category ?? "");
      const limit = Number(it.monthlyLimit);
      const group = BUDGET_GROUPS.includes(it.group as BudgetGroup) ? (it.group as BudgetGroup) : undefined;
      if (!CATEGORIES.includes(category)) return fail(`Categoria desconhecida: ${category}`, steps);
      if (!isValidAmount(limit)) return fail(`Limite inválido para ${category} (até ${MAX_AMOUNT.toLocaleString("pt-BR")})`, steps);
      upsertBudget(category, Math.round(limit * 100) / 100, group);
    }
    steps.push(`Gravou ${body.budgets.length} envelope(s)`);
  }
  return reply({ settings, budgets: listBudgets() }, steps);
}

export async function DELETE(req: NextRequest) {
  const blocked = rejectCrossSite(req);
  if (blocked) return blocked;
  const category = req.nextUrl.searchParams.get("category") ?? "";
  if (!CATEGORIES.includes(category)) return fail("Categoria desconhecida", [`Procurou o envelope ${category.slice(0, 40)}`], 404);
  return reply({ budgets: deleteBudget(category) }, [`Removeu o envelope ${category}`]);
}
