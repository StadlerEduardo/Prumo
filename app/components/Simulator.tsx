"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildCardSchedule,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  overlaySimulation,
  parseMoney,
  toWorkTime,
  type PaymentMethod,
  type Settings,
  type Tx,
  type TxType,
} from "@/lib/finance";
import { api, type ForecastData, type SettingsData, type SummaryData } from "./api";
import { CommitmentBars } from "./Forecast";
import { usePrivacy } from "./PrivacyProvider";

type Entry = { id: number; method: string; url: string; status: number; ms: number; steps: string[] };
type FormState = {
  description: string;
  amount: string;
  type: TxType;
  category: string;
  paymentMethod: PaymentMethod;
  installments: string;
  isRecurring: boolean;
};

type Props = {
  settings: Settings | null;
  forecast: ForecastData | null;
  /** Muda quando outro componente (ex.: importação) altera os dados. */
  refreshKey: number;
  onChanged: () => void;
  onSettingsChanged: (settings: Settings) => void;
};

const field = "w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand";
const INSTALLMENT_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24];
const initialForm: FormState = { description: "", amount: "", type: "out", category: "Alimentação", paymentMethod: "pix_debit", installments: "1", isRecurring: false };

/** Uma linha por compra: parcelas do mesmo cartão viram um item só ("10x de R$ 420"). */
function groupPurchases(txs: readonly Tx[]): (Tx & { total: number })[] {
  const byGroup = new Map<string, Tx & { total: number }>();
  for (const t of txs) {
    const key = t.purchaseGroupId ?? t.id;
    const current = byGroup.get(key);
    if (!current) byGroup.set(key, { ...t, total: t.amount });
    else {
      current.total = Math.round((current.total + t.amount) * 100) / 100;
      if (t.installmentNumber < current.installmentNumber) Object.assign(current, { ...t, total: current.total });
    }
  }
  return [...byGroup.values()].sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
}

export default function Simulator({ settings, forecast, refreshKey, onChanged, onSettingsChanged }: Props) {
  const { formatMoney } = usePrivacy();
  const [txs, setTxs] = useState<Tx[]>([]);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState<FormState>(initialForm);
  const [rateDraft, setRateDraft] = useState("");
  const [editingRate, setEditingRate] = useState(false);

  // Toda chamada ao Node passa por aqui: mede o tempo e guarda os passos que o servidor devolveu.
  const call = useCallback(async <T,>(method: string, url: string, body?: unknown) => {
    const t0 = performance.now();
    const r = await api<T>(method, url, body);
    const entry = { id: Date.now() + Math.random(), method, url, status: r.status, ms: Math.round(performance.now() - t0), steps: r.steps };
    setLog((l) => [entry, ...l].slice(0, 6));
    return r;
  }, []);

  const refresh = useCallback(async () => {
    const [a, b] = await Promise.all([call<Tx[]>("GET", "/api/transactions"), call<SummaryData>("GET", "/api/summary")]);
    if (a.ok) setTxs(a.data);
    if (b.ok) setSummary(b.data);
  }, [call]);

  useEffect(() => {
    refresh();
  }, [refresh, refreshKey]);

  /* ── Simulação ao vivo a partir do que está digitado ── */
  const amount = parseMoney(form.amount);
  const validAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const installments = form.paymentMethod === "credit_card" ? Number(form.installments) : 1;
  const hourlyRate = settings?.hourlyRate ?? null;
  const workTotal = form.type === "out" && hourlyRate ? toWorkTime(validAmount, hourlyRate) : null;
  const workPerInstallment = workTotal && installments > 1 && hourlyRate ? toWorkTime(validAmount / installments, hourlyRate) : null;

  const simulation = useMemo(() => {
    if (!forecast || form.type !== "out" || form.paymentMethod !== "credit_card" || validAmount <= 0) return null;
    const schedule = buildCardSchedule(forecast.referenceDate, validAmount, installments, forecast.card.closingDay, forecast.card.dueDay);
    const months = overlaySimulation(forecast.commitment, schedule, forecast.referenceIncome);
    const peakBefore = Math.max(...forecast.commitment.map((m) => m.incomeShare ?? 0));
    const peakAfter = Math.max(...months.map((m) => m.incomeShare ?? 0));
    return { schedule, months, peakBefore, peakAfter };
  }, [forecast, form.type, form.paymentMethod, validAmount, installments]);

  function setType(type: TxType) {
    setForm((f) => ({
      ...f,
      type,
      category: type === "in" ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[1],
      paymentMethod: type === "in" ? "pix_debit" : f.paymentMethod,
      installments: type === "in" ? "1" : f.installments,
    }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!Number.isFinite(amount)) return setError("Informe um valor válido, ex.: 129,90");
    const r = await call<{ ids: string[] }>("POST", "/api/transactions", {
      description: form.description,
      amount,
      type: form.type,
      category: form.category,
      paymentMethod: form.paymentMethod,
      installments,
      isRecurring: form.isRecurring,
    });
    if (!r.ok) return setError(r.error);
    setForm((f) => ({ ...f, description: "", amount: "", installments: "1", isRecurring: false }));
    await refresh();
    onChanged();
  }

  async function remove(id: string) {
    await call("DELETE", `/api/transactions?id=${id}`);
    await refresh();
    onChanged();
  }

  async function saveRate(e: React.FormEvent) {
    e.preventDefault();
    const value = parseMoney(rateDraft);
    if (!(value > 0)) return setError("Informe o valor da sua hora, ex.: 45,00");
    const r = await call<SettingsData>("PUT", "/api/settings", { hourlyRate: value });
    if (!r.ok) return setError(r.error);
    setError("");
    setEditingRate(false);
    setRateDraft("");
    onSettingsChanged(r.data.settings);
  }

  const purchases = groupPurchases(txs).slice(0, 8);
  const categories: readonly string[] = form.type === "in" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-lg" aria-label="Simulador de lançamentos">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="col-span-2 sm:col-span-1"><p className="text-sm text-muted">Saldo</p><p className="font-display text-2xl font-extrabold tabular-nums">{summary ? formatMoney(summary.balance) : "..."}</p></div>
          <div><p className="text-sm text-muted">Entradas</p><p className="font-display text-xl font-bold tabular-nums text-brand sm:text-2xl">{summary ? formatMoney(summary.income) : "..."}</p></div>
          <div><p className="text-sm text-muted">Saídas</p><p className="font-display text-xl font-bold tabular-nums text-out sm:text-2xl">{summary ? formatMoney(summary.expense) : "..."}</p></div>
        </div>

        <form onSubmit={submit} className="mt-5 grid grid-cols-2 gap-2">
          <div className="col-span-2 grid grid-cols-2 rounded-lg border border-line p-0.5 text-sm" role="radiogroup" aria-label="Tipo">
            {(["out", "in"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={form.type === t}
                onClick={() => setType(t)}
                className={`rounded-md px-3 py-1.5 font-semibold ${form.type === t ? (t === "out" ? "bg-out/15 text-out" : "bg-brand/15 text-brand") : "text-muted hover:text-ink"}`}
              >
                {t === "out" ? "Saída" : "Entrada"}
              </button>
            ))}
          </div>
          <input aria-label="Descrição" className={`${field} col-span-2`} placeholder="Descrição (ex.: Tênis de corrida)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <input aria-label="Valor" className={field} inputMode="decimal" placeholder="Valor (R$)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <select aria-label="Categoria" className={field} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          {form.type === "out" && (
            <>
              <select aria-label="Meio de pagamento" className={field} value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod, installments: "1" })}>
                <option value="pix_debit">Pix / débito</option>
                <option value="credit_card">Cartão de crédito</option>
              </select>
              <select aria-label="Parcelas" className={field} value={form.installments} disabled={form.paymentMethod !== "credit_card"} onChange={(e) => setForm({ ...form, installments: e.target.value })}>
                {INSTALLMENT_OPTIONS.map((n) => <option key={n} value={n}>{n === 1 ? "À vista" : `${n}x`}</option>)}
              </select>
            </>
          )}
          <label className="col-span-2 flex items-center gap-2 text-sm text-muted sm:col-span-1">
            <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={form.isRecurring} onChange={(e) => setForm({ ...form, isRecurring: e.target.checked })} />
            Conta fixa (repete todo mês)
          </label>
          <button className="col-span-2 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-on-brand hover:opacity-90 sm:col-span-1">Adicionar lançamento</button>
        </form>
        {error && <p role="alert" className="mt-2 text-sm text-out">{error}</p>}

        {/* ── Horas de vida ── */}
        {form.type === "out" && (
          <div className="mt-4 rounded-xl border border-line bg-paper p-3 text-sm" aria-live="polite">
            {hourlyRate && !editingRate ? (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p>
                  {workTotal ? (
                    <>
                      Isso custa <strong className="font-display text-lg">{workTotal.label}</strong> da sua vida de trabalho
                      {workPerInstallment && <span className="text-muted"> ({workPerInstallment.label} por parcela)</span>}.
                    </>
                  ) : (
                    <span className="text-muted">Digite um valor para ver quantas horas de trabalho ele custa.</span>
                  )}
                </p>
                <button type="button" onClick={() => setEditingRate(true)} className="text-xs text-muted underline hover:text-ink">
                  Sua hora: {formatMoney(hourlyRate)}
                </button>
              </div>
            ) : (
              <form onSubmit={saveRate} className="flex flex-wrap items-center gap-2">
                <label htmlFor="hourly-rate" className="text-muted">Quanto vale uma hora do seu trabalho?</label>
                <input id="hourly-rate" className={`${field} w-28`} inputMode="decimal" placeholder="R$ 45,00" value={rateDraft} onChange={(e) => setRateDraft(e.target.value)} />
                <button className="rounded-lg border border-line bg-surface px-3 py-2 font-semibold hover:opacity-80">Salvar</button>
                {editingRate && <button type="button" onClick={() => setEditingRate(false)} className="text-muted hover:text-ink">Cancelar</button>}
              </form>
            )}
          </div>
        )}

        {/* ── Efeito bola de neve ── */}
        {simulation && forecast && (
          <div className="mt-4 rounded-xl border border-line p-3">
            <p className="text-sm">
              {installments > 1 ? `${installments}x de ${formatMoney(simulation.schedule[0].amount)}` : "Cobrança única"} a partir da fatura de{" "}
              <strong>{new Date(`${simulation.schedule[0].date}T12:00:00`).toLocaleDateString("pt-BR", { month: "long" })}</strong>.
              {forecast.referenceIncome > 0 && (
                <span className={simulation.peakAfter > 0.3 ? " text-out" : " text-muted"}>
                  {" "}Pico de renda comprometida: {Math.round(simulation.peakBefore * 100)}% → {Math.round(simulation.peakAfter * 100)}%.
                </span>
              )}
            </p>
            <div className="mt-3">
              <CommitmentBars months={simulation.months} referenceIncome={forecast.referenceIncome} height={110} caption="Impacto da compra simulada nas próximas faturas" />
            </div>
          </div>
        )}

        <ul className="mt-4 divide-y divide-line">
          {purchases.map((t) => (
            <li key={t.purchaseGroupId ?? t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{t.description}</span>
                <span className="text-xs text-muted">
                  {t.category} · {t.paymentMethod === "credit_card" ? "cartão" : t.type === "in" ? "entrada" : "Pix/débito"}
                  {t.installments > 1 && ` · ${t.installments}x de ${formatMoney(t.amount)}`}
                  {t.isRecurring && " · fixa"}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-3">
                <span className={t.type === "in" ? "font-semibold text-brand" : "font-semibold text-out"}>{t.type === "in" ? "+" : "-"} {formatMoney(t.total)}</span>
                <button onClick={() => remove(t.id)} aria-label={`Remover ${t.description}`} className="text-muted hover:text-ink">Remover</button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-[#0b1512] p-4 font-mono text-xs text-[#d7e6df]" aria-label="Chamadas ao servidor">
        <h2 className="mb-2 font-sans text-sm font-semibold text-white">O que o servidor Node está fazendo</h2>
        {log.length === 0 && <p>Aguardando a primeira chamada...</p>}
        <ul className="space-y-2">
          {log.map((l) => (
            <li key={l.id}>
              <p><span className="text-[#5fd8ae]">{l.method}</span> {l.url} <span className={l.status > 0 && l.status < 400 ? "text-[#5fd8ae]" : "text-[#ff8a5c]"}>{l.status}</span> <span className="text-[#8fa79e]">{l.ms} ms</span></p>
              {l.steps.map((s, i) => <p key={i} className="pl-3 text-[#8fa79e]">{">"} {s}</p>)}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
