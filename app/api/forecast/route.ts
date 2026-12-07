import { NextRequest } from "next/server";
import {
  analyzeRecurring,
  averageMonthlyIncome,
  buildCardSchedule,
  isISODate,
  overlaySimulation,
  projectCashflow,
  projectInstallmentCommitment,
  round2,
  todayISO,
} from "@/lib/finance";
import { fail, getSettings, listTransactions, reply } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Projeção de 6 a 12 meses:
 * - `commitment`: "bola de neve" das parcelas de cartão já assumidas, mês a mês, e o
 *   percentual da renda média que elas comprometem;
 * - `cashflow`: saldo projetado no fim de cada mês (renda média − parcelas − recorrências − agendados).
 * Parâmetros opcionais: `months` (6..12), `date`, e simulação `simAmount` + `simInstallments` (+ `simDate`).
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const steps: string[] = [];
  const months = Math.min(12, Math.max(6, Number(q.get("months") ?? 12) || 12));
  const dateParam = q.get("date");
  const referenceDate = dateParam && isISODate(dateParam) ? dateParam : todayISO();

  const txs = listTransactions();
  const settings = getSettings();
  const referenceIncome = averageMonthlyIncome(txs, referenceDate);
  steps.push(`Drizzle leu ${txs.length} lançamentos; renda média (3 meses) = ${referenceIncome}`);

  let commitment = projectInstallmentCommitment(txs, referenceDate, months, referenceIncome);
  steps.push(`Somou as parcelas de cartão já assumidas nos próximos ${months} meses`);

  if (q.has("simAmount")) {
    const amount = Number(q.get("simAmount"));
    const installments = Number(q.get("simInstallments") ?? 1);
    const simDate = q.get("simDate") ?? referenceDate;
    if (!(amount > 0) || !Number.isInteger(installments) || installments < 1 || installments > 48 || !isISODate(simDate)) {
      return fail("Simulação inválida: informe simAmount > 0 e simInstallments entre 1 e 48", steps);
    }
    const schedule = buildCardSchedule(simDate, amount, installments, settings.cardClosingDay, settings.cardDueDay);
    commitment = overlaySimulation(commitment, schedule, referenceIncome);
    steps.push(`Sobrepôs a simulação de ${installments}x de ${round2(amount / installments)}`);
  }

  const radar = analyzeRecurring(txs, referenceDate);
  const cashflow = projectCashflow(txs, radar, referenceDate, months);
  steps.push("Projetou o saldo de fim de mês com renda média, parcelas, recorrências e agendados");

  const peak = commitment.reduce((best, m) => (m.committed + m.simulated > best.committed + best.simulated ? m : best), commitment[0]);
  const totalCommitted = round2(commitment.reduce((s, m) => s + m.committed, 0));

  return reply(
    {
      referenceDate,
      referenceIncome,
      card: { closingDay: settings.cardClosingDay, dueDay: settings.cardDueDay },
      commitment,
      cashflow,
      totalCommitted,
      peak: { month: peak.month, label: peak.label, amount: round2(peak.committed + peak.simulated) },
      firstNegativeMonth: cashflow.find((m) => m.endingBalance < 0)?.label ?? null,
    },
    steps,
  );
}
