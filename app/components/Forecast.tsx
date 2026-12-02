"use client";
import { useCallback, useEffect, useState } from "react";
import { compareInstallments, type Point } from "@/lib/finance";

type F = {
  balance: number; projection: Point[]; firstNegative: string | null;
  daily: { perDay: number; days: number; free: number; nextIncome: string | null };
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (s: string) => Number(s.replace(",", "."));
const dataBR = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const field = "w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand";

export default function Forecast() {
  const [f, setF] = useState<F | null>(null);
  const [q, setQ] = useState({ price: "1200", n: "6", discount: "8", yield: "1" });

  const load = useCallback(async () => {
    const r = await fetch("/api/forecast");
    if (r.ok) setF((await r.json()).data);
  }, []);

  // O Simulator avisa quando um lançamento muda, para a previsão recalcular.
  useEffect(() => {
    load();
    window.addEventListener("prumo:changed", load);
    return () => window.removeEventListener("prumo:changed", load);
  }, [load]);

  if (!f) return <p className="text-muted">Calculando a previsão...</p>;

  const vals = f.projection.map((p) => p.balance);
  const min = Math.min(0, ...vals), max = Math.max(0, ...vals), span = max - min || 1;
  const X = (i: number) => (i / (f.projection.length - 1)) * 600;
  const Y = (v: number) => 150 - ((v - min) / span) * 140;
  const line = f.projection.map((p, i) => `${X(i).toFixed(1)},${Y(p.balance).toFixed(1)}`).join(" ");

  const price = num(q.price), n = Math.round(num(q.n));
  const ok = price > 0 && n >= 1 && n <= 48;
  const c = ok ? compareInstallments(f.projection, price, n, num(q.discount) || 0, num(q.yield) || 0) : null;
  const set = (k: keyof typeof q) => (e: React.ChangeEvent<HTMLInputElement>) => setQ({ ...q, [k]: e.target.value });

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-6 lg:col-span-3">
        <div className="rounded-2xl border border-line bg-surface p-6">
          <p className="text-muted">Você pode gastar hoje</p>
          <p className="font-display text-5xl font-extrabold tracking-tight text-brand">{brl(f.daily.perDay)}</p>
          <p className="mt-2 max-w-[52ch] text-sm text-muted">
            Saldo livre de {brl(f.daily.free)} depois das contas previstas, dividido por {f.daily.days} {f.daily.days === 1 ? "dia" : "dias"}
            {f.daily.nextIncome ? ` até a próxima entrada, em ${dataBR(f.daily.nextIncome)}.` : " (nenhuma entrada mensal cadastrada)."}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-6">
          <h3 className="font-display text-xl font-bold">Saldo nos próximos 90 dias</h3>
          <p role="status" className={`mt-1 text-sm ${f.firstNegative ? "font-semibold text-out" : "text-muted"}`}>
            {f.firstNegative ? `Atenção: o saldo fica negativo em ${dataBR(f.firstNegative)}.` : "O saldo se mantém positivo em todo o período."}
          </p>
          <svg viewBox="0 0 600 160" className="mt-3 w-full" role="img" aria-label={`Projeção de saldo: de ${brl(vals[0])} hoje a ${brl(vals[vals.length - 1])} em 90 dias`}>
            <line x1="0" x2="600" y1={Y(0)} y2={Y(0)} stroke="var(--line)" strokeDasharray="4 4" />
            <polyline fill="none" stroke="var(--brand)" strokeWidth="2.5" strokeLinejoin="round" points={line} />
          </svg>
          <div className="flex justify-between text-xs text-muted"><span>Hoje</span><span>30 dias</span><span>60 dias</span><span>90 dias</span></div>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-6 lg:col-span-2">
        <h3 className="font-display text-xl font-bold">Parcelado ou à vista?</h3>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <label className="col-span-2">Valor da compra (R$)<input className={field} inputMode="decimal" value={q.price} onChange={set("price")} /></label>
          <label>Parcelas<input className={field} inputMode="numeric" value={q.n} onChange={set("n")} /></label>
          <label>Desconto à vista (%)<input className={field} inputMode="decimal" value={q.discount} onChange={set("discount")} /></label>
          <label className="col-span-2">Rendimento do dinheiro (% ao mês)<input className={field} inputMode="decimal" value={q.yield} onChange={set("yield")} /></label>
        </div>

        {c ? (
          <div className="mt-5 space-y-2 text-sm" role="status">
            <p className="font-display text-lg font-bold">
              {c.cashWins ? "Vale pagar à vista" : "Vale parcelar"}: economiza {brl(c.difference)} em valor de hoje.
            </p>
            <p className="text-muted">À vista: {brl(c.cash)} hoje. Parcelado: {n}x de {brl(c.parcel)}, que valem {brl(c.pv)} hoje com o rendimento informado.</p>
            <p className={c.lowestCash < 0 ? "font-semibold text-out" : "text-muted"}>Menor saldo em 90 dias pagando à vista: {brl(c.lowestCash)}.</p>
            <p className={c.lowestInstallments < 0 ? "font-semibold text-out" : "text-muted"}>Menor saldo em 90 dias parcelando: {brl(c.lowestInstallments)}.</p>
          </div>
        ) : (
          <p role="alert" className="mt-5 text-sm text-out">Informe um valor maior que zero e de 1 a 48 parcelas.</p>
        )}
      </div>
    </div>
  );
}
