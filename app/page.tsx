"use client";
import { useCallback, useEffect, useState } from "react";
import type { EnvelopeStatus, GroupStatus, RecurringRadar, Settings } from "@/lib/finance";
import { api, type ForecastData, type SummaryData } from "./components/api";
import DailyAllowanceCard from "./components/DailyAllowanceCard";
import Forecast from "./components/Forecast";
import ImportModal from "./components/ImportModal";
import { usePrivacy } from "./components/PrivacyProvider";
import Simulator from "./components/Simulator";

const container = "mx-auto w-[min(1120px,100%-2.5rem)]";

/* ───────────────────────────── Envelopes ───────────────────────────── */

const PACE = {
  ok: { label: "No ritmo", bar: "bg-brand", text: "text-brand" },
  fast: { label: "Ritmo acelerado", bar: "bg-warn", text: "text-warn" },
  over: { label: "Vai estourar", bar: "bg-out", text: "text-out" },
} as const;

function EnvelopeBar({ e }: { e: EnvelopeStatus }) {
  const { formatMoney } = usePrivacy();
  const pace = PACE[e.pace];
  const spentPct = Math.min(100, e.pctSpent * 100);
  const scheduledPct = e.limit > 0 ? Math.min(100 - spentPct, (e.scheduled / e.limit) * 100) : 0;
  const label = `${e.category}: gastou ${formatMoney(e.spent)} de ${formatMoney(e.limit)} (${Math.round(e.pctSpent * 100)}%), com ${Math.round(e.monthProgress * 100)}% do mês decorrido. ${pace.label}.`;

  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold">{e.category}</span>
        <span className="text-muted">
          {formatMoney(e.spent)} <span className="text-xs">de {formatMoney(e.limit)}</span>
        </span>
      </div>
      <div className="relative mt-1.5 h-2.5" role="img" aria-label={label}>
        <div className="absolute inset-0 overflow-hidden rounded-full bg-line">
          <div className="flex h-full gap-[2px]">
            <div className={`h-full rounded-r ${pace.bar}`} style={{ width: `${spentPct}%` }} />
            {scheduledPct > 0 && <div className={`h-full rounded-r opacity-40 ${pace.bar}`} style={{ width: `${scheduledPct}%` }} />}
          </div>
        </div>
        {/* Marcador "hoje": onde o gasto deveria estar num ritmo linear */}
        <div className="absolute -top-1 h-[18px] w-0.5 rounded bg-ink" style={{ left: `calc(${e.monthProgress * 100}% - 1px)` }} aria-hidden="true" />
      </div>
      <p className={`mt-1 text-xs ${pace.text}`}>
        {pace.label}
        <span className="text-muted">
          {" "}· {Math.round(e.pctSpent * 100)}% usado com {Math.round(e.monthProgress * 100)}% do mês
          {e.scheduled > 0 && ` · ${formatMoney(e.scheduled)} já agendado`}
          {e.pace !== "ok" && ` · projeção ${formatMoney(e.projectedSpend)}`}
        </span>
      </p>
    </li>
  );
}

function EnvelopesPanel({ envelopes, groups, monthlyIncome }: { envelopes: EnvelopeStatus[]; groups: GroupStatus[]; monthlyIncome: number }) {
  const { formatMoney } = usePrivacy();
  const alerts = envelopes.filter((e) => e.pace !== "ok").length;
  return (
    <section aria-labelledby="envelopes-title" className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="envelopes-title" className="font-display text-lg font-bold">Envelopes do mês</h2>
        <span className={`text-sm ${alerts ? "text-warn" : "text-muted"}`}>{alerts ? `${alerts} em alerta` : "Tudo no ritmo"}</span>
      </div>
      <p className="text-xs text-muted">A linha escura marca o dia de hoje: barra passando dela = gasto mais rápido que o mês.</p>
      {envelopes.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Nenhum envelope configurado ainda. Defina limites em <code>PUT /api/settings</code>.</p>
      ) : (
        <ul className="divide-y divide-line">{envelopes.map((e) => <EnvelopeBar key={e.category} e={e} />)}</ul>
      )}

      {monthlyIncome > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <h3 className="text-sm font-semibold">Regra 50-30-20 <span className="font-normal text-muted">· renda média {formatMoney(monthlyIncome)}</span></h3>
          <dl className="mt-2 grid grid-cols-3 gap-3 text-sm">
            {groups.map((g) => {
              const over = g.group !== "savings" && (g.actualPct ?? 0) > g.targetPct;
              return (
                <div key={g.group}>
                  <dt className="text-muted">{g.label} <span className="text-xs">({Math.round(g.targetPct * 100)}%)</span></dt>
                  <dd className={`font-semibold ${over ? "text-out" : ""}`}>{g.actualPct === null ? "—" : `${Math.round(g.actualPct * 100)}%`}</dd>
                  <dd className="text-xs text-muted">{formatMoney(g.spent)} de {formatMoney(g.target)}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </section>
  );
}

/* ───────────────────────────── Radar de assinaturas ───────────────────────────── */

function RadarBanner({ radar }: { radar: RecurringRadar }) {
  const { formatMoney } = usePrivacy();
  if (radar.items.length === 0) return null;
  const subs = radar.items.filter((i) => i.isSubscription);

  return (
    <section aria-labelledby="radar-title" className="rounded-2xl border border-line bg-surface p-5">
      <h2 id="radar-title" className="font-display text-lg font-bold">Radar de recorrências</h2>
      <p className="mt-1 text-sm">
        Suas contas recorrentes somam <strong>{formatMoney(radar.monthlyTotal)}/mês</strong>
        {subs.length > 0 && (
          <>
            {" "}e só as assinaturas custam <strong>{formatMoney(radar.subscriptionsAnnualTotal)} por ano</strong>
          </>
        )}
        .
      </p>

      <ul className="mt-3 space-y-2 text-sm">
        {radar.increases.map((i) => (
          <li key={`inc-${i.key}`} className="flex gap-2">
            <span aria-hidden="true" className="text-out">▲</span>
            <span>
              <strong>{i.label}</strong> subiu {i.priceChange?.pct.toLocaleString("pt-BR")}%: {formatMoney(i.priceChange?.previousAverage ?? 0)} → {formatMoney(i.priceChange?.latest ?? 0)}
              <span className="text-muted"> (média dos últimos 3 meses)</span>
            </span>
          </li>
        ))}
        {radar.personalInflationPct !== null && (
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-warn">%</span>
            <span>Sua inflação pessoal nas contas que mudaram de preço: <strong>+{radar.personalInflationPct.toLocaleString("pt-BR")}%</strong>.</span>
          </li>
        )}
        {radar.ghosts.length > 0 && (
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-muted">👻</span>
            <span>
              Você ainda usa <strong>{radar.ghosts.map((g) => g.label).join(", ")}</strong>? Juntas custam {formatMoney(radar.ghosts.reduce((s, g) => s + g.annualCost, 0))} por ano.
            </span>
          </li>
        )}
      </ul>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted hover:text-ink">Ver as {radar.items.length} recorrências</summary>
        <ul className="mt-2 divide-y divide-line">
          {radar.items.map((i) => (
            <li key={i.key} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate">
                {i.label} <span className="text-xs text-muted">· próxima dia {Number(i.nextExpectedDate.slice(8))}{i.isSubscription && " · assinatura"}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="font-semibold">{formatMoney(i.lastAmount)}</span>
                <span className="block text-xs text-muted">{formatMoney(i.annualCost, { compact: true })}/ano</span>
              </span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/* ───────────────────────────── Página ───────────────────────────── */

export default function Home() {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [forecast, setForecast] = useState<ForecastData | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    const [s, f] = await Promise.all([api<SummaryData>("GET", "/api/summary"), api<ForecastData>("GET", "/api/forecast?months=12")]);
    if (s.ok) {
      setSummary(s.data);
      setSettings(s.data.settings);
    }
    if (f.ok) setForecast(f.data);
    setLoadError(!s.ok ? s.error : !f.ok ? f.error : "");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  function handleImported(inserted: number) {
    setNotice(inserted > 0 ? `${inserted} lançamento(s) importado(s).` : "Nada novo: todos os lançamentos já existiam.");
    setRefreshKey((k) => k + 1);
    load();
  }

  return (
    <>
      <header className={`${container} flex items-center justify-between gap-3 py-5`}>
        <a href="#" className="font-display text-2xl font-extrabold tracking-tight">Prumo</a>
        <nav aria-label="Principal" className="hidden gap-7 text-muted md:flex">
          <a className="hover:text-ink" href="#painel">Painel</a>
          <a className="hover:text-ink" href="#projecao">Projeção</a>
          <a className="hover:text-ink" href="#recursos">Recursos</a>
        </nav>
        <button type="button" onClick={() => setImportOpen(true)} className="rounded-lg border border-line bg-surface px-4 py-2 font-semibold hover:opacity-80">
          Importar extrato
        </button>
      </header>

      <main>
        <section id="painel" className={`${container} py-6 lg:py-10`} aria-label="Painel financeiro">
          <h1 className="max-w-[22ch] font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">Saiba quanto dá para gastar hoje.</h1>
          <p className="mt-3 max-w-[56ch] text-lg text-muted">O Prumo desconta as contas e parcelas que ainda vencem e mostra o seu teto diário, o ritmo de cada envelope e quanto da renda futura já tem dono.</p>
          {loadError && <p role="alert" className="mt-4 text-sm text-out">Não foi possível carregar o painel: {loadError}</p>}

          <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1.05fr_1fr]">
            <div className="space-y-6">
              <DailyAllowanceCard
                allowance={summary?.dailyAllowance ?? null}
                balance={summary?.balance ?? null}
                pending={summary?.pending ?? []}
                referenceDate={summary?.referenceDate ?? null}
              />
              {summary && <RadarBanner radar={summary.radar} />}
              {summary && <EnvelopesPanel envelopes={summary.envelopes} groups={summary.groups} monthlyIncome={summary.monthlyIncome} />}
            </div>
            <Simulator
              settings={settings}
              forecast={forecast}
              refreshKey={refreshKey}
              onChanged={load}
              onSettingsChanged={(s) => {
                setSettings(s);
                load();
              }}
            />
          </div>
        </section>

        <section id="projecao" className={`${container} py-6`}>
          <Forecast data={forecast} />
        </section>

        <section id="recursos" className={`${container} py-16`}>
          <h2 className="max-w-[20ch] font-display text-4xl font-bold tracking-tight">O que o Prumo resolve no dia a dia</h2>
          <div className="mt-10 grid gap-10 md:grid-cols-3">
            <article className="border-t-2 border-brand pt-4">
              <h3 className="font-display text-2xl font-bold">Teto diário que se ajusta</h3>
              <p className="mt-2 text-muted">Cada gasto recalcula quanto sobra por dia até o fim do mês, já descontando contas fixas e faturas.</p>
            </article>
            <article className="border-t-2 border-brand pt-4">
              <h3 className="font-display text-2xl font-bold">Parcelas sem surpresa</h3>
              <p className="mt-2 text-muted">Veja, antes de passar o cartão, como um novo parcelamento pesa nas faturas dos próximos 12 meses.</p>
            </article>
            <article className="border-t-2 border-brand pt-4">
              <h3 className="font-display text-2xl font-bold">Extrato em segundos</h3>
              <p className="mt-2 text-muted">Importe o CSV ou OFX do banco: o Prumo categoriza, ignora repetidos e encontra assinaturas esquecidas.</p>
            </article>
          </div>
        </section>
      </main>

      <footer id="contato" className={`${container} flex flex-wrap justify-between gap-4 border-t border-line pb-12 pt-8 text-sm text-muted`}>
        <span>© 2026 Prumo Finanças</span>
        <nav aria-label="Rodapé" className="flex gap-6"><a href="#">Privacidade</a><a href="#">Termos</a><a href="#">ola@prumo.example</a></nav>
      </footer>

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} onImported={handleImported} />
      {notice && (
        <p role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto w-fit rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-paper shadow-lg">{notice}</p>
      )}
    </>
  );
}
