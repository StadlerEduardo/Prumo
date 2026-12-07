"use client";
import type { DailyAllowance, PendingExpense } from "@/lib/finance";
import { PrivacyToggle, usePrivacy } from "./PrivacyProvider";

const STATUS = {
  safe: { label: "No prumo", tone: "text-brand border-brand/40 bg-brand/10", icon: "M5 12.5l4.5 4.5L19 7.5" },
  caution: { label: "Atenção ao ritmo", tone: "text-warn border-warn/40 bg-warn/10", icon: "M12 8v5m0 3.5v.01M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" },
  danger: { label: "Orçamento estourado", tone: "text-out border-out/40 bg-out/10", icon: "M12 7v6m0 3.5v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" },
} as const;

const KIND_LABEL: Record<PendingExpense["kind"], string> = { card: "fatura", scheduled: "agendado", recurring: "recorrente" };

type Props = {
  allowance: DailyAllowance | null;
  balance: number | null;
  pending: PendingExpense[];
  referenceDate: string | null;
};

/** "Seu Prumo Hoje": teto diário seguro até o fim do mês. */
export default function DailyAllowanceCard({ allowance, balance, pending, referenceDate }: Props) {
  const { formatMoney } = usePrivacy();
  const status = allowance ? STATUS[allowance.status] : null;
  const dateLabel = referenceDate
    ? new Date(`${referenceDate}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })
    : "";

  return (
    <section aria-labelledby="prumo-hoje" className="rounded-2xl border border-line bg-surface p-5 shadow-lg sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="prumo-hoje" className="font-display text-lg font-bold">Seu Prumo Hoje</h2>
          <p className="text-sm capitalize text-muted">{dateLabel || "Carregando..."}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {status && (
            <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${status.tone}`}>
              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={status.icon} />
              </svg>
              {status.label}
            </span>
          )}
          <PrivacyToggle />
        </div>
      </div>

      <p className="mt-4 font-display text-4xl font-extrabold tracking-tight sm:text-5xl" aria-live="polite">
        {allowance ? formatMoney(allowance.dailyLimit) : "..."}
        <span className="ml-1 text-xl font-bold text-muted sm:text-2xl">/ dia</span>
      </p>
      <p className="mt-1 max-w-[52ch] text-sm text-muted">
        {allowance
          ? allowance.status === "danger"
            ? "As contas que ainda vencem este mês já passam do seu saldo. Segure gastos não essenciais."
            : `Quanto dá para gastar por dia nos próximos ${allowance.remainingDays} dias (contando hoje) sem faltar para as contas do mês.`
          : "Calculando o seu teto diário..."}
      </p>

      {allowance && (
        <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4 text-sm">
          <div>
            <dt className="text-muted">Saldo hoje</dt>
            <dd className="font-semibold">{balance === null ? "..." : formatMoney(balance)}</dd>
          </div>
          <div>
            <dt className="text-muted">A vencer no mês</dt>
            <dd className="font-semibold text-out">{formatMoney(allowance.pendingTotal)}</dd>
          </div>
          <div>
            <dt className="text-muted">Livre até o fim</dt>
            <dd className={`font-semibold ${allowance.projectedFreeBalance < 0 ? "text-out" : "text-brand"}`}>{formatMoney(allowance.projectedFreeBalance)}</dd>
          </div>
        </dl>
      )}

      {pending.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-muted hover:text-ink">Ver {pending.length} contas que ainda vencem este mês</summary>
          <ul className="mt-2 divide-y divide-line">
            {pending.map((p, i) => (
              <li key={`${p.description}-${p.date}-${i}`} className="flex items-center justify-between gap-3 py-1.5">
                <span className="min-w-0 truncate">
                  {p.description} <span className="text-xs text-muted">· dia {Number(p.date.slice(8))} · {KIND_LABEL[p.kind]}</span>
                </span>
                <span className="shrink-0 font-semibold">{formatMoney(p.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
