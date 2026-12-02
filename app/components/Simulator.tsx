"use client";
import { useCallback, useEffect, useState } from "react";
import { categories } from "@/lib/finance";

type Tx = { id: string; description: string; amount: number; type: "in" | "out"; category: string; date: string; recurring?: boolean };
type Summary = { balance: number; income: number; expense: number };
type Entry = { id: number; method: string; url: string; status: number; ms: number; steps: string[] };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const field = "rounded-lg border border-line bg-paper px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand";

export default function Simulator() {
  const [txs, setTxs] = useState<Tx[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ description: "", amount: "", type: "out", category: "Alimentação", recurring: false });

  // Toda chamada ao Node passa por aqui: mede o tempo e guarda os passos que o servidor devolveu.
  const call = useCallback(async (method: string, url: string, body?: unknown) => {
    const t0 = performance.now();
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json();
    const entry = { id: Date.now() + Math.random(), method, url, status: res.status, ms: Math.round(performance.now() - t0), steps: json.steps ?? [] };
    setLog((l) => [entry, ...l].slice(0, 6));
    return { ok: res.ok, data: json.data, error: json.error as string | undefined };
  }, []);

  const refresh = useCallback(async () => {
    const [a, b] = await Promise.all([call("GET", "/api/transactions"), call("GET", "/api/summary")]);
    if (a.ok) setTxs(a.data);
    if (b.ok) setSummary(b.data);
    window.dispatchEvent(new Event("prumo:changed"));
  }, [call]);

  useEffect(() => { refresh(); }, [refresh]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const r = await call("POST", "/api/transactions", { ...form, amount: Number(form.amount.replace(",", ".")) });
    if (!r.ok) return setError(r.error ?? "Não foi possível salvar");
    setForm({ ...form, description: "", amount: "" });
    refresh();
  }

  async function remove(id: string) {
    await call("DELETE", `/api/transactions?id=${id}`);
    refresh();
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-lg" aria-label="Demonstração do Prumo">
        <div className="grid grid-cols-3 gap-3">
          <div><p className="text-sm text-muted">Saldo</p><p className="font-display text-xl font-extrabold sm:text-2xl">{summary ? brl(summary.balance) : "..."}</p></div>
          <div><p className="text-sm text-muted">Entradas</p><p className="font-display text-xl font-bold text-brand sm:text-2xl">{summary ? brl(summary.income) : "..."}</p></div>
          <div><p className="text-sm text-muted">Saídas</p><p className="font-display text-xl font-bold text-out sm:text-2xl">{summary ? brl(summary.expense) : "..."}</p></div>
        </div>

        <form onSubmit={submit} className="mt-5 grid grid-cols-2 gap-2">
          <input aria-label="Descrição" className={`${field} col-span-2`} placeholder="Descrição do lançamento" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <input aria-label="Valor" className={field} inputMode="decimal" placeholder="Valor (R$)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <select aria-label="Tipo" className={field} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="out">Saída</option><option value="in">Entrada</option>
          </select>
          <select aria-label="Categoria" className={field} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.recurring} onChange={(e) => setForm({ ...form, recurring: e.target.checked })} />Repete todo mês</label>
          <button className="col-span-2 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-on-brand hover:opacity-90">Adicionar lançamento</button>
        </form>
        {error && <p role="alert" className="mt-2 text-sm text-out">{error}</p>}

        <ul className="mt-4 divide-y divide-line">
          {txs.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0"><span className="block truncate">{t.description}</span><span className="text-xs text-muted">{t.category}{t.recurring ? " (todo mês)" : ""}</span></span>
              <span className="flex shrink-0 items-center gap-3">
                <span className={t.type === "in" ? "font-semibold text-brand" : "font-semibold text-out"}>{t.type === "in" ? "+" : "-"} {brl(t.amount)}</span>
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
              <p><span className="text-[#5fd8ae]">{l.method}</span> {l.url} <span className={l.status < 400 ? "text-[#5fd8ae]" : "text-[#ff8a5c]"}>{l.status}</span> <span className="text-[#8fa79e]">{l.ms} ms</span></p>
              {l.steps.map((s, i) => <p key={i} className="pl-3 text-[#8fa79e]">{">"} {s}</p>)}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
