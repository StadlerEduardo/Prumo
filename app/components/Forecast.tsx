"use client";
import type { CommitmentMonth } from "@/lib/finance";
import type { ForecastData } from "./api";
import { usePrivacy } from "./PrivacyProvider";

/** Faixa de comprometimento considerada saudável para parcelas (30% da renda). */
const HEALTHY_SHARE = 0.3;

const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)}%`);

/**
 * Barras mensais da "bola de neve": parcelas já assumidas (base) + compra simulada (topo).
 * Reutilizado pelo Simulador para mostrar o impacto de um novo parcelamento.
 */
export function CommitmentBars({
  months,
  referenceIncome,
  height = 160,
  caption,
}: {
  months: readonly CommitmentMonth[];
  referenceIncome: number;
  height?: number;
  caption: string;
}) {
  const { formatMoney } = usePrivacy();
  const healthyLine = referenceIncome > 0 ? referenceIncome * HEALTHY_SHARE : 0;
  const maxTotal = Math.max(...months.map((m) => m.committed + m.simulated), 0);
  const scaleMax = Math.max(maxTotal, healthyLine * 0.6, 1) * 1.1;
  const hasSimulation = months.some((m) => m.simulated > 0);
  const peakIndex = months.reduce((best, m, i) => (m.committed + m.simulated > months[best].committed + months[best].simulated ? i : best), 0);
  const px = (v: number) => Math.round((v / scaleMax) * height);

  return (
    <figure className="m-0">
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-1" />Parcelas já assumidas</span>
        {hasSimulation && <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-2" />Compra simulada</span>}
        {healthyLine > 0 && healthyLine < scaleMax && (
          <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-muted" />30% da renda</span>
        )}
      </div>

      <div className="relative" style={{ height: height + 22 }}>
        {healthyLine > 0 && healthyLine < scaleMax && (
          <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted/60" style={{ bottom: 22 + px(healthyLine) }} aria-hidden="true" />
        )}
        <div className="absolute inset-x-0 bottom-[22px] border-t border-line" aria-hidden="true" />
        <ol className="absolute inset-0 grid items-end gap-1 sm:gap-1.5" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
          {months.map((m, i) => {
            const total = m.committed + m.simulated;
            const label = `${m.label}: ${formatMoney(m.committed)} em parcelas${m.simulated > 0 ? ` + ${formatMoney(m.simulated)} da simulação` : ""}, ${pct(m.incomeShare)} da renda`;
            return (
              <li key={m.month} className="group relative flex h-full flex-col items-center justify-end outline-none" tabIndex={0} aria-label={label}>
                {/* Tooltip por barra (hover e foco por teclado) */}
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max max-w-[11rem] rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-lg group-hover:block group-focus:block">
                  <p className="font-semibold">{m.label}</p>
                  <p>Parcelas: {formatMoney(m.committed)}</p>
                  {m.simulated > 0 && <p>Simulação: {formatMoney(m.simulated)}</p>}
                  <p className="text-muted">{pct(m.incomeShare)} da renda · {m.plansActive} compra(s)</p>
                </div>
                {i === peakIndex && total > 0 && (
                  <span className="mb-0.5 hidden whitespace-nowrap text-[10px] font-semibold text-ink sm:block" aria-hidden="true">
                    {formatMoney(total, { compact: true })}
                  </span>
                )}
                <div className="flex w-full max-w-7 flex-col items-stretch gap-[2px]" aria-hidden="true">
                  {m.simulated > 0 && <div className="rounded-t bg-chart-2" style={{ height: Math.max(2, px(m.simulated)) }} />}
                  {m.committed > 0 && <div className={`bg-chart-1 ${m.simulated > 0 ? "" : "rounded-t"}`} style={{ height: Math.max(2, px(m.committed)) }} />}
                </div>
                <span className="mt-1 h-[18px] text-[10px] leading-[18px] text-muted sm:text-[11px]" aria-hidden="true">{m.label.slice(0, 3)}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-muted hover:text-ink">Ver em tabela</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[22rem] text-left">
            <thead className="text-muted">
              <tr><th className="py-1 font-medium">Mês</th><th className="font-medium">Parcelas</th>{hasSimulation && <th className="font-medium">Simulação</th>}<th className="font-medium">% renda</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {months.map((m) => (
                <tr key={m.month}><td className="py-1">{m.label}</td><td>{formatMoney(m.committed)}</td>{hasSimulation && <td>{formatMoney(m.simulated)}</td>}<td>{pct(m.incomeShare)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Projeção: bola de neve de parcelamentos + saldo previsto mês a mês. */
export default function Forecast({ data }: { data: ForecastData | null }) {
  const { formatMoney } = usePrivacy();

  if (!data) {
    return <section className="h-72 animate-pulse rounded-2xl border border-line bg-surface" aria-label="Carregando projeção" />;
  }

  const first = data.commitment[0];
  const freeMonth = data.commitment.find((m) => m.committed === 0);

  return (
    <section aria-labelledby="forecast-title" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="forecast-title" className="font-display text-2xl font-bold">Bola de neve das parcelas</h2>
          <p className="text-sm text-muted">Quanto da sua renda futura já tem dono, mês a mês.</p>
        </div>
        <p className="text-sm text-muted">Fatura fecha dia {data.card.closingDay}, vence dia {data.card.dueDay}</p>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div><dt className="text-sm text-muted">Já comprometido</dt><dd className="font-display text-xl font-bold">{formatMoney(data.totalCommitted)}</dd></div>
        <div><dt className="text-sm text-muted">Este mês</dt><dd className="font-display text-xl font-bold">{formatMoney(first?.committed ?? 0)} <span className="text-sm font-semibold text-muted">{pct(first?.incomeShare ?? null)}</span></dd></div>
        <div><dt className="text-sm text-muted">Mês mais pesado</dt><dd className="font-display text-xl font-bold">{data.peak.amount > 0 ? data.peak.label : "—"}</dd></div>
        <div><dt className="text-sm text-muted">Livre de parcelas em</dt><dd className="font-display text-xl font-bold">{freeMonth ? freeMonth.label : "+12 meses"}</dd></div>
      </dl>

      <div className="mt-6">
        <CommitmentBars months={data.commitment} referenceIncome={data.referenceIncome} caption="Parcelas de cartão a pagar nos próximos meses" />
      </div>

      <div className="mt-8">
        <h3 className="font-display text-lg font-bold">Saldo previsto no fim de cada mês</h3>
        <p className="text-sm text-muted">
          Renda média de {formatMoney(data.referenceIncome)} − parcelas − contas recorrentes − agendados.
          {data.firstNegativeMonth && <strong className="text-out"> O saldo fica negativo em {data.firstNegativeMonth}.</strong>}
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-1.5 font-medium">Mês</th>
                <th className="font-medium">Entradas</th>
                <th className="font-medium">Parcelas</th>
                <th className="font-medium">Recorrentes</th>
                <th className="font-medium">Agendados</th>
                <th className="text-right font-medium">Saldo final</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.cashflow.slice(0, 6).map((m) => (
                <tr key={m.month}>
                  <td className="py-1.5 font-semibold">{m.label}</td>
                  <td className="text-brand">{formatMoney(m.expectedIncome)}</td>
                  <td>{formatMoney(m.cardInstallments)}</td>
                  <td>{formatMoney(m.recurringExpenses)}</td>
                  <td>{formatMoney(m.otherScheduled)}</td>
                  <td className={`text-right font-semibold ${m.endingBalance < 0 ? "text-out" : ""}`}>{formatMoney(m.endingBalance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
