import type { Tx } from "./store";

// Funções puras: rodam no servidor (/api/forecast) e no navegador (comparador).
const DAY = 86400000;
const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
export const addDays = (s: string, n: number) => new Date(toDate(s).getTime() + n * DAY).toISOString().slice(0, 10);
const signed = (t: Tx) => (t.type === "in" ? t.amount : -t.amount);

export const categories = ["Renda", "Moradia", "Alimentação", "Transporte", "Lazer", "Saúde", "Assinaturas", "Outros"];

export type Point = { date: string; balance: number };

// Valor líquido que cai em `day`: lançamentos futuros e recorrências mensais (mesmo dia do mês).
function flowOn(txs: Tx[], day: string) {
  const dom = day.slice(8);
  let sum = 0;
  for (const t of txs) {
    if (t.recurring) {
      if (day > t.date && t.date.slice(8) === dom) sum += signed(t);
    } else if (t.date === day) sum += signed(t);
  }
  return sum;
}

export function forecast(txs: Tx[], today: string, horizon = 90) {
  let balance = txs.filter((t) => t.date <= today).reduce((s, t) => s + signed(t), 0);
  const projection: Point[] = [{ date: today, balance }];
  let incomeIdx: number | null = null;
  let firstNegative: string | null = balance < 0 ? today : null;

  for (let i = 1; i <= horizon; i++) {
    const day = addDays(today, i);
    const f = flowOn(txs, day);
    if (incomeIdx === null && f > 0) incomeIdx = i;
    balance += f;
    if (balance < 0 && !firstNegative) firstNegative = day;
    projection.push({ date: day, balance });
  }

  // Saldo livre diário: o que sobra depois das contas até a próxima entrada (ou 30 dias), por dia.
  const days = incomeIdx ?? Math.min(30, horizon);
  const free = projection[incomeIdx ? incomeIdx - 1 : days].balance;
  return {
    today,
    balance: projection[0].balance,
    projection,
    firstNegative,
    daily: { perDay: Math.max(0, free) / days, days, free, nextIncome: incomeIdx ? projection[incomeIdx].date : null },
  };
}

// Compra: à vista com desconto hoje vs parcelas mensais iguais (sem entrada, a primeira em 30 dias).
export function compareInstallments(proj: Point[], price: number, n: number, discountPct: number, yieldPct: number) {
  const cash = price * (1 - discountPct / 100);
  const parcel = price / n;
  const y = yieldPct / 100;
  // Valor presente das parcelas: quanto precisaria estar aplicado hoje para pagá-las.
  let pv = 0;
  for (let k = 1; k <= n; k++) pv += parcel / (1 + y) ** k;
  const lowest = (paid: (i: number) => number) => Math.min(...proj.map((p, i) => p.balance - paid(i)));
  return {
    cash, parcel, pv,
    cashWins: cash <= pv,
    difference: Math.abs(pv - cash),
    lowestCash: lowest(() => cash),
    lowestInstallments: lowest((i) => parcel * Math.min(n, Math.floor(i / 30))),
  };
}
