import { NextRequest } from "next/server";
import {
  analyzeRecurring,
  averageMonthlyIncome,
  buildPendingExpenses,
  calculateDailyAllowance,
  computeEnvelopes,
  computeSummary,
  isISODate,
  todayISO,
} from "@/lib/finance";
import { getSettings, listBudgets, listTransactions, reply } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Painel do dia: saldo (regime de caixa), "Seu Prumo Hoje" (teto diário), envelopes por
 * categoria com regra 50-30-20 e o radar de assinaturas / inflação pessoal.
 * `?date=AAAA-MM-DD` permite simular outra data de referência.
 */
export async function GET(req: NextRequest) {
  const param = req.nextUrl.searchParams.get("date");
  const referenceDate = param && isISODate(param) ? param : todayISO();

  const txs = listTransactions();
  const settings = getSettings();
  const budgets = listBudgets();

  const summary = computeSummary(txs, referenceDate);
  const radar = analyzeRecurring(txs, referenceDate);
  const pending = buildPendingExpenses(txs, radar, referenceDate);
  const dailyAllowance = calculateDailyAllowance(summary.balance, pending, referenceDate, settings.dailyAlertThreshold);
  const monthlyIncome = averageMonthlyIncome(txs, referenceDate);
  const { envelopes, groups } = computeEnvelopes(txs, budgets, referenceDate, monthlyIncome);

  return reply(
    { referenceDate, ...summary, monthlyIncome, dailyAllowance, pending, envelopes, groups, radar, settings },
    [
      `Drizzle leu ${txs.length} lançamentos, ${budgets.length} envelopes e as configurações`,
      `Saldo realizado até ${referenceDate}: entradas − saídas`,
      `Encontrou ${pending.length} despesas pendentes até o fim do mês`,
      `Teto diário: saldo livre ÷ ${dailyAllowance.remainingDays} dias = status ${dailyAllowance.status}`,
      `Radar: ${radar.items.length} recorrências, ${radar.increases.length} com aumento`,
    ],
  );
}
