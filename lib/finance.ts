/**
 * Motor financeiro do Prumo.
 *
 * Este módulo é PURO: não acessa banco, rede nem relógio implícito (toda função recebe a
 * data de referência). Por isso pode ser importado tanto nas rotas de API quanto em
 * componentes de cliente (o Simulador reaproveita o cálculo de parcelas no navegador).
 *
 * Valores monetários de entrada/saída estão em REAIS; somas são feitas em centavos.
 */

import type { BudgetGroup, PaymentMethod, TxType } from "./schema";

/* ───────────────────────────── Tipos de domínio ───────────────────────────── */

export type Tx = {
  id: string;
  description: string;
  amount: number;
  type: TxType;
  category: string;
  /** Data de impacto no caixa (YYYY-MM-DD). */
  date: string;
  /** Data da compra / competência (YYYY-MM-DD). */
  purchaseDate: string;
  paymentMethod: PaymentMethod;
  installments: number;
  installmentNumber: number;
  purchaseGroupId: string | null;
  isRecurring: boolean;
  source: "manual" | "import";
};

export type Budget = { id: string; category: string; monthlyLimit: number; group: BudgetGroup };

export type Settings = {
  hourlyRate: number | null;
  dailyAlertThreshold: number;
  cardClosingDay: number;
  cardDueDay: number;
};

export type { BudgetGroup, PaymentMethod, TxType };

/* ───────────────────────────── Categorias ───────────────────────────── */

export const INCOME_CATEGORIES = ["Salário", "Vendas", "Renda extra"] as const;
export const EXPENSE_CATEGORIES = [
  "Moradia",
  "Alimentação",
  "Transporte",
  "Saúde",
  "Educação",
  "Lazer",
  "Assinaturas",
  "Compras",
  "Transferências",
  "Impostos",
  "Investimentos",
  "Outros",
] as const;
export const CATEGORIES: readonly string[] = [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES];

/** Classificação padrão de cada categoria na regra 50-30-20. */
export const DEFAULT_GROUP: Record<string, BudgetGroup> = {
  Moradia: "needs",
  Alimentação: "needs",
  Transporte: "needs",
  Saúde: "needs",
  Educação: "needs",
  Impostos: "needs",
  Lazer: "wants",
  Assinaturas: "wants",
  Compras: "wants",
  Transferências: "wants",
  Outros: "wants",
  Investimentos: "savings",
};

export const GROUP_TARGET: Record<BudgetGroup, number> = { needs: 0.5, wants: 0.3, savings: 0.2 };
export const GROUP_LABEL: Record<BudgetGroup, string> = { needs: "Necessidades", wants: "Desejos", savings: "Futuro" };

/* ───────────────────────────── Dinheiro ───────────────────────────── */

export const toCents = (reais: number): number => Math.round(reais * 100);
export const fromCents = (cents: number): number => cents / 100;
export const round2 = (n: number): number => Math.round(n * 100) / 100;
const sum = (values: readonly number[]): number => fromCents(values.reduce((s, v) => s + toCents(v), 0));

/** Aceita "1.234,56", "1234.56", "R$ -45,90", "-1,234.56". Retorna NaN se não for número. */
export function parseMoney(raw: string): number {
  let s = raw.replace(/[R$\s ]/g, "");
  const negative = /^-|^\(.*\)$|-$/.test(s);
  s = s.replace(/[()+-]/g, "");
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN;
  const n = Number(s);
  return negative ? -n : n;
}

/* ───────────────────────────── Datas (strings ISO, sem fuso) ───────────────────────────── */

const pad = (n: number): string => String(n).padStart(2, "0");

export function isISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

/** "Hoje" no fuso de São Paulo, independente do fuso do servidor. */
export function todayISO(now: Date = new Date(), timeZone = "America/Sao_Paulo"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

export const monthKey = (iso: string): string => iso.slice(0, 7);

export function endOfMonth(iso: string): string {
  const { y, m } = parts(iso);
  return `${y}-${pad(m)}-${pad(daysInMonth(y, m))}`;
}

/** Soma meses mantendo o dia (limitado ao último dia do mês de destino). */
export function addMonths(iso: string, n: number, day?: number): string {
  const { y, m, d } = parts(iso);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(day ?? d, daysInMonth(ny, nm)))}`;
}

const MONTHS_PT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return `${MONTHS_PT[m - 1]}/${String(y).slice(2)}`;
}

function daysBetween(a: string, b: string): number {
  const pa = parts(a);
  const pb = parts(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000);
}

/* ───────────────────────────── Texto ───────────────────────────── */

export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

/** Chave estável de um estabelecimento: remove números, datas e marcadores de parcela. */
export function merchantKey(description: string): string {
  const tokens = normalizeText(description)
    .split(" ")
    .filter((t) => t && !/^\d+$/.test(t) && !/^(PARCELA|PARC|DE|DA|DO|COM|BR|LTDA|SA|ME|EIRELI)$/.test(t));
  return tokens.slice(0, 4).join(" ") || normalizeText(description);
}

/** Impressão digital para deduplicação de lançamentos. */
export function txFingerprint(t: Pick<Tx, "date" | "amount" | "type" | "description">): string {
  return `${t.date}|${toCents(t.amount)}|${t.type}|${normalizeText(t.description)}`;
}

/** Lê "Parcela 2/10" / "Parc 02/10" da descrição do banco. */
export function parseInstallmentMarker(description: string): { installmentNumber: number; installments: number } | null {
  const m = normalizeText(description).match(/\bPARC(?:ELA)?\s+(\d{1,2})\s+(?:DE\s+)?(\d{1,2})\b/);
  if (!m) return null;
  const installmentNumber = Number(m[1]);
  const installments = Number(m[2]);
  if (installments < 2 || installments > 48 || installmentNumber < 1 || installmentNumber > installments) return null;
  return { installmentNumber, installments };
}

/* ───────────────────────────── Sugestão de categoria ───────────────────────────── */

type Rule = { category: string; pattern: RegExp; type?: TxType };

/** Ordem importa: regras mais específicas primeiro (ex.: AMAZON PRIME antes de AMAZON). */
const CATEGORY_RULES: Rule[] = [
  { category: "Salário", type: "in", pattern: /\b(SALARIO|PROVENTOS|FOLHA|PAGAMENTO DE SALARIO|ADIANTAMENTO SALARIAL)\b/ },
  { category: "Renda extra", type: "in", pattern: /\b(PIX RECEBIDO|TRANSFERENCIA RECEBIDA|TED RECEBIDA|RENDIMENTO|CASHBACK|ESTORNO|REEMBOLSO)\b/ },
  { category: "Assinaturas", pattern: /\b(SPOTIFY|NETFLIX|AMAZON PRIME|PRIME VIDEO|PRIMEVIDEO|DISNEY|HBO|MAX COM|YOUTUBE|DEEZER|APPLE COM BILL|ICLOUD|GOOGLE ONE|GOOGLE STORAGE|GLOBOPLAY|PARAMOUNT|CRUNCHYROLL|CHATGPT|OPENAI|ANTHROPIC|CLAUDE AI|MICROSOFT|XBOX GAME PASS|PLAYSTATION PLUS|ADOBE|CANVA|DROPBOX|NOTION|DUOLINGO|TINDER|LINKEDIN)\b/ },
  { category: "Compras", pattern: /\b(MERCADO ?LIVRE|MERCADOLIVRE|MERCADOPAGO|AMAZON|SHOPEE|SHEIN|MAGALU|MAGAZINE LUIZA|ALIEXPRESS|AMERICANAS|CASAS BAHIA|RENNER|RIACHUELO|ZARA|CENTAURO|NETSHOES|KABUM)\b/ },
  { category: "Alimentação", pattern: /\b(IFOOD|IFD|RAPPI|ZE DELIVERY|RESTAURANTE|PADARIA|LANCHONETE|SUPERMERCADO|MERCADO|HORTIFRUTI|ACOUGUE|CARREFOUR|ASSAI|ATACADAO|PAO DE ACUCAR|BURGER|MC ?DONALDS|BK|SUBWAY|PIZZA|PIZZARIA|STARBUCKS|CAFE|OUTBACK|SUSHI)\b/ },
  { category: "Transporte", pattern: /\b(UBER|99 ?APP|99 ?POP|99|CABIFY|INDRIVE|POSTO|SHELL|IPIRANGA|PETROBRAS|BR MANIA|ESTACIONAMENTO|ESTAPAR|SEM PARAR|CONECTCAR|VELOE|METRO|BILHETE UNICO|CPTM|PEDAGIO|LATAM|GOL|AZUL)\b/ },
  { category: "Moradia", pattern: /\b(ALUGUEL|CONDOMINIO|IPTU|ENEL|LIGHT|CEMIG|COPEL|CELESC|COELBA|SABESP|SANEPAR|CEDAE|COMGAS|NATURGY|VIVO|CLARO|TIM|OI|INTERNET|ENERGIA|AGUA)\b/ },
  { category: "Saúde", pattern: /\b(FARMACIA|DROGASIL|DROGA RAIA|RAIA|PAGUE MENOS|PANVEL|DROGARIA|UNIMED|AMIL|HAPVIDA|SULAMERICA|BRADESCO SAUDE|HOSPITAL|CLINICA|LABORATORIO|ODONTO|SMART ?FIT|ACADEMIA|GYMPASS|WELLHUB)\b/ },
  { category: "Educação", pattern: /\b(UDEMY|ALURA|COURSERA|ROCKETSEAT|CURSO|ESCOLA|COLEGIO|FACULDADE|UNIVERSIDADE|MENSALIDADE|LIVRARIA|SARAIVA)\b/ },
  { category: "Lazer", pattern: /\b(CINEMA|CINEMARK|KINOPLEX|INGRESSO|SYMPLA|EVENTIM|TICKET|BAR|BOTECO|CERVEJARIA|STEAM|NINTENDO|PLAYSTATION|SHOW|TEATRO|HOTEL|AIRBNB|BOOKING)\b/ },
  { category: "Impostos", pattern: /\b(DARF|IPVA|DAS SIMPLES|SIMPLES NACIONAL|INSS|IOF|RECEITA FEDERAL|DETRAN|MULTA)\b/ },
  { category: "Investimentos", pattern: /\b(APLICACAO|CDB|LCI|LCA|TESOURO|CORRETORA|XP INVEST|BTG|NUINVEST|CAIXINHA|POUPANCA)\b/ },
  { category: "Transferências", type: "out", pattern: /\b(PIX|TED|DOC|TRANSFERENCIA|TRANSF)\b/ },
];

export function suggestCategory(description: string, type: TxType): string {
  const text = normalizeText(description);
  for (const rule of CATEGORY_RULES) {
    if (rule.type && rule.type !== type) continue;
    if (type === "in" && !rule.type) continue; // regras de despesa não classificam entradas
    if (rule.pattern.test(text)) return rule.category;
  }
  return type === "in" ? "Renda extra" : "Outros";
}

/* ───────────────────────────── Cartão de crédito ───────────────────────────── */

export type ScheduleEntry = { installmentNumber: number; date: string; amount: number };

/**
 * Vencimento da fatura em que uma compra cai.
 * Compras feitas a partir do dia de fechamento vão para a fatura seguinte.
 */
export function cardDueDateFor(purchaseDate: string, closingDay: number, dueDay: number): string {
  const { d } = parts(purchaseDate);
  const closing = d >= closingDay ? addMonths(purchaseDate, 1, closingDay) : addMonths(purchaseDate, 0, closingDay);
  // O vencimento é a primeira data com dia = dueDay depois do fechamento.
  return dueDay > closingDay ? addMonths(closing, 0, dueDay) : addMonths(closing, 1, dueDay);
}

/** Divide uma compra em N parcelas mensais, cada uma no vencimento da fatura correspondente. */
export function buildCardSchedule(
  purchaseDate: string,
  total: number,
  installments: number,
  closingDay: number,
  dueDay: number,
): ScheduleEntry[] {
  const n = Math.max(1, Math.floor(installments));
  const totalCents = toCents(total);
  const base = Math.floor(totalCents / n);
  const remainder = totalCents - base * n;
  const firstDue = cardDueDateFor(purchaseDate, closingDay, dueDay);
  return Array.from({ length: n }, (_, i) => ({
    installmentNumber: i + 1,
    date: addMonths(firstDue, i, dueDay),
    amount: fromCents(base + (i === 0 ? remainder : 0)),
  }));
}

/* ───────────────────────────── Saldo e resumo ───────────────────────────── */

export type Summary = {
  income: number;
  expense: number;
  balance: number;
  /** Saídas já agendadas (parcelas e lançamentos futuros), qualquer mês. */
  scheduledExpense: number;
  /** Parcelas futuras de cartão ainda a pagar. */
  futureCardInstallments: number;
};

/** Regime de caixa: só conta o que já aconteceu até a data de referência. */
export function computeSummary(txs: readonly Tx[], referenceDate: string): Summary {
  const realized = txs.filter((t) => t.date <= referenceDate);
  const future = txs.filter((t) => t.date > referenceDate && t.type === "out");
  const income = sum(realized.filter((t) => t.type === "in").map((t) => t.amount));
  const expense = sum(realized.filter((t) => t.type === "out").map((t) => t.amount));
  return {
    income,
    expense,
    balance: round2(income - expense),
    scheduledExpense: sum(future.map((t) => t.amount)),
    futureCardInstallments: sum(future.filter((t) => t.paymentMethod === "credit_card").map((t) => t.amount)),
  };
}

/** Média mensal de entradas nos últimos `months` meses completos. */
export function averageMonthlyIncome(txs: readonly Tx[], referenceDate: string, months = 3): number {
  const keys = Array.from({ length: months }, (_, i) => monthKey(addMonths(referenceDate, -(i + 1), 1)));
  const total = sum(txs.filter((t) => t.type === "in" && keys.includes(monthKey(t.date))).map((t) => t.amount));
  return round2(total / months);
}

/* ───────────────────────────── Radar de recorrências ───────────────────────────── */

export type RecurringItem = {
  key: string;
  label: string;
  category: string;
  lastAmount: number;
  lastDate: string;
  /** Média mensal dos últimos 3 meses observados. */
  averageAmount: number;
  monthsSeen: number;
  annualCost: number;
  expectedDay: number;
  nextExpectedDate: string;
  isSubscription: boolean;
  /** Assinatura pequena e antiga: o tipo de cobrança que a gente esquece que existe. */
  ghost: boolean;
  /** Marcada manualmente como conta fixa. */
  flagged: boolean;
  priceChange: { previousAverage: number; latest: number; pct: number } | null;
};

export type RecurringRadar = {
  items: RecurringItem[];
  monthlyTotal: number;
  annualTotal: number;
  subscriptionsAnnualTotal: number;
  increases: RecurringItem[];
  ghosts: RecurringItem[];
  /** Variação ponderada do custo das recorrências que mudaram de preço (inflação pessoal). */
  personalInflationPct: number | null;
};

const SUBSCRIPTION_HINT = /\b(ASSINATURA|SUBSCRIPTION|MENSALIDADE|PREMIUM|PLUS|PRO)\b/;

/**
 * Identifica cobranças mensais recorrentes no histórico.
 * Critérios: mesma "chave" de estabelecimento em ≥ 2 meses distintos, no máximo ~1 cobrança
 * por mês, valores estáveis (coeficiente de variação ≤ 35%) e cobrança recente (≤ 45 dias).
 * Lançamentos marcados como conta fixa sempre entram.
 */
export function analyzeRecurring(
  txs: readonly Tx[],
  referenceDate: string,
  options: { increaseTolerance?: number; ghostMaxAmount?: number } = {},
): RecurringRadar {
  const tolerance = options.increaseTolerance ?? 0.02;
  const ghostMax = options.ghostMaxAmount ?? 60;
  const since = addMonths(referenceDate, -12);

  const groups = new Map<string, Tx[]>();
  for (const t of txs) {
    if (t.type !== "out" || t.installments > 1 || t.date > referenceDate || t.date < since) continue;
    const key = merchantKey(t.description);
    const list = groups.get(key);
    if (list) list.push(t);
    else groups.set(key, [t]);
  }

  const items: RecurringItem[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const byMonth = new Map<string, number>();
    for (const t of list) byMonth.set(monthKey(t.date), (byMonth.get(monthKey(t.date)) ?? 0) + toCents(t.amount));
    const monthly = [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, cents]) => fromCents(cents));
    const flagged = list.some((t) => t.isRecurring);
    const last = list[list.length - 1];

    const mean = monthly.reduce((s, v) => s + v, 0) / monthly.length;
    const sd = Math.sqrt(monthly.reduce((s, v) => s + (v - mean) ** 2, 0) / monthly.length);
    const stable = mean > 0 && sd / mean <= 0.35;
    const perMonth = list.length / monthly.length;
    const recent = daysBetween(last.date, referenceDate) <= 45;
    if (!flagged && !(monthly.length >= 2 && perMonth <= 1.5 && stable && recent)) continue;

    const latest = monthly[monthly.length - 1];
    const previous = monthly.slice(-4, -1);
    const previousAverage = previous.length ? round2(previous.reduce((s, v) => s + v, 0) / previous.length) : 0;
    const priceChange =
      previous.length > 0 && latest > previousAverage * (1 + tolerance)
        ? { previousAverage, latest, pct: round2(((latest - previousAverage) / previousAverage) * 100) }
        : null;

    const isSubscription = last.category === "Assinaturas" || SUBSCRIPTION_HINT.test(normalizeText(last.description));
    const expectedDay = parts(last.date).d;
    let next = addMonths(last.date, 1, expectedDay);
    while (next < referenceDate) next = addMonths(next, 1, expectedDay);

    const window = monthly.slice(-3);
    items.push({
      key,
      label: last.description,
      category: last.category,
      lastAmount: last.amount,
      lastDate: last.date,
      averageAmount: round2(window.reduce((s, v) => s + v, 0) / window.length),
      monthsSeen: monthly.length,
      annualCost: round2(latest * 12),
      expectedDay,
      nextExpectedDate: next,
      isSubscription,
      ghost: isSubscription && latest <= ghostMax && monthly.length >= 3,
      flagged,
      priceChange,
    });
  }

  items.sort((a, b) => b.annualCost - a.annualCost);
  const increases = items.filter((i) => i.priceChange);
  const prevSum = increases.reduce((s, i) => s + (i.priceChange?.previousAverage ?? 0), 0);
  const latestSum = increases.reduce((s, i) => s + (i.priceChange?.latest ?? 0), 0);
  const monthlyTotal = sum(items.map((i) => i.lastAmount));

  return {
    items,
    monthlyTotal,
    annualTotal: round2(monthlyTotal * 12),
    subscriptionsAnnualTotal: sum(items.filter((i) => i.isSubscription).map((i) => i.annualCost)),
    increases,
    ghosts: items.filter((i) => i.ghost),
    personalInflationPct: prevSum > 0 ? round2(((latestSum - prevSum) / prevSum) * 100) : null,
  };
}

/* ───────────────────────────── Teto diário ───────────────────────────── */

export type PendingExpense = { description: string; amount: number; date: string; kind: "scheduled" | "card" | "recurring" };

export type DailyAllowance = {
  dailyLimit: number;
  remainingDays: number;
  projectedFreeBalance: number;
  pendingTotal: number;
  status: "safe" | "caution" | "danger";
};

/**
 * Despesas que ainda vão sair do caixa até o fim do mês da data de referência:
 * lançamentos agendados (inclui faturas/parcelas de cartão) + contas recorrentes que ainda
 * não apareceram neste mês.
 */
export function buildPendingExpenses(txs: readonly Tx[], radar: RecurringRadar, referenceDate: string): PendingExpense[] {
  const eom = endOfMonth(referenceDate);
  const month = monthKey(referenceDate);
  const pending: PendingExpense[] = txs
    .filter((t) => t.type === "out" && t.date > referenceDate && t.date <= eom)
    .map((t) => ({
      description: t.description,
      amount: t.amount,
      date: t.date,
      kind: t.paymentMethod === "credit_card" ? ("card" as const) : ("scheduled" as const),
    }));

  const keysThisMonth = new Set(txs.filter((t) => t.type === "out" && monthKey(t.date) === month).map((t) => merchantKey(t.description)));
  for (const item of radar.items) {
    if (keysThisMonth.has(item.key)) continue;
    const expected = addMonths(referenceDate, 0, item.expectedDay);
    if (expected >= referenceDate && expected <= eom) {
      pending.push({ description: item.label, amount: item.lastAmount, date: expected, kind: "recurring" });
    }
  }
  return pending.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * "Seu Prumo Hoje": quanto dá para gastar por dia até o fim do mês sem faltar para as contas.
 * Saldo livre projetado = saldo atual − despesas pendentes do mês; dividido pelos dias
 * restantes, contando hoje.
 */
export function calculateDailyAllowance(
  currentBalance: number,
  pendingExpenses: readonly Pick<PendingExpense, "amount" | "date">[] | number,
  referenceDate: string,
  alertThreshold = 50,
): DailyAllowance {
  const { y, m, d } = parts(referenceDate);
  const remainingDays = daysInMonth(y, m) - d + 1;
  const eom = endOfMonth(referenceDate);
  const pendingTotal =
    typeof pendingExpenses === "number"
      ? round2(pendingExpenses)
      : sum(pendingExpenses.filter((p) => p.date >= referenceDate && p.date <= eom).map((p) => p.amount));
  const projectedFreeBalance = round2(currentBalance - pendingTotal);
  const dailyLimit = projectedFreeBalance > 0 ? Math.floor(toCents(projectedFreeBalance) / remainingDays) / 100 : 0;
  const status = projectedFreeBalance <= 0 ? "danger" : dailyLimit < alertThreshold ? "caution" : "safe";
  return { dailyLimit, remainingDays, projectedFreeBalance, pendingTotal, status };
}

/* ───────────────────────────── Bola de neve de parcelamentos ───────────────────────────── */

export type CommitmentMonth = {
  month: string;
  label: string;
  /** Parcelas de cartão já assumidas que vencem no mês. */
  committed: number;
  /** Parcelas de uma compra simulada (0 quando não há simulação). */
  simulated: number;
  plansActive: number;
  plansEnding: number;
  /** (committed + simulated) / renda média mensal; null sem renda de referência. */
  incomeShare: number | null;
};

export function projectInstallmentCommitment(
  txs: readonly Tx[],
  referenceDate: string,
  months = 12,
  referenceIncome: number = averageMonthlyIncome(txs, referenceDate),
): CommitmentMonth[] {
  const card = txs.filter((t) => t.type === "out" && t.paymentMethod === "credit_card" && t.installments > 1 && t.date >= referenceDate);
  return Array.from({ length: months }, (_, i) => {
    const month = monthKey(addMonths(referenceDate, i, 1));
    const due = card.filter((t) => monthKey(t.date) === month);
    const committed = sum(due.map((t) => t.amount));
    return {
      month,
      label: monthLabel(month),
      committed,
      simulated: 0,
      plansActive: new Set(due.map((t) => t.purchaseGroupId ?? t.id)).size,
      plansEnding: due.filter((t) => t.installmentNumber === t.installments).length,
      incomeShare: referenceIncome > 0 ? round2(committed / referenceIncome) : null,
    };
  });
}

/** Sobrepõe o cronograma de uma compra simulada à linha do tempo de comprometimento. */
export function overlaySimulation(
  timeline: readonly CommitmentMonth[],
  schedule: readonly ScheduleEntry[],
  referenceIncome: number | null,
): CommitmentMonth[] {
  return timeline.map((m) => {
    const simulated = sum(schedule.filter((s) => monthKey(s.date) === m.month).map((s) => s.amount));
    return {
      ...m,
      simulated,
      incomeShare: referenceIncome && referenceIncome > 0 ? round2((m.committed + simulated) / referenceIncome) : m.incomeShare,
    };
  });
}

/* ───────────────────────────── Fluxo de caixa projetado ───────────────────────────── */

export type CashflowMonth = {
  month: string;
  label: string;
  expectedIncome: number;
  cardInstallments: number;
  recurringExpenses: number;
  otherScheduled: number;
  endingBalance: number;
};

export function projectCashflow(
  txs: readonly Tx[],
  radar: RecurringRadar,
  referenceDate: string,
  months = 12,
): CashflowMonth[] {
  const avgIncome = averageMonthlyIncome(txs, referenceDate);
  const currentMonth = monthKey(referenceDate);
  const receivedThisMonth = sum(
    txs.filter((t) => t.type === "in" && monthKey(t.date) === currentMonth && t.date <= referenceDate).map((t) => t.amount),
  );
  let balance = computeSummary(txs, referenceDate).balance;

  return Array.from({ length: months }, (_, i) => {
    const month = monthKey(addMonths(referenceDate, i, 1));
    const future = txs.filter((t) => monthKey(t.date) === month && t.date > referenceDate);
    const scheduledIncome = sum(future.filter((t) => t.type === "in").map((t) => t.amount));
    const out = future.filter((t) => t.type === "out");
    const cardInstallments = sum(out.filter((t) => t.paymentMethod === "credit_card").map((t) => t.amount));
    const otherScheduled = sum(out.filter((t) => t.paymentMethod !== "credit_card").map((t) => t.amount));

    // Recorrências entram quando ainda não estão agendadas/lançadas naquele mês.
    const keysInMonth = new Set(txs.filter((t) => t.type === "out" && monthKey(t.date) === month).map((t) => merchantKey(t.description)));
    const recurringExpenses = sum(
      radar.items
        .filter((r) => !keysInMonth.has(r.key))
        .filter((r) => i > 0 || addMonths(referenceDate, 0, r.expectedDay) >= referenceDate)
        .map((r) => r.lastAmount),
    );

    const expectedIncome = i === 0 ? round2(Math.max(0, avgIncome - receivedThisMonth) + scheduledIncome) : Math.max(avgIncome, scheduledIncome);
    balance = round2(balance + expectedIncome - cardInstallments - recurringExpenses - otherScheduled);
    return { month, label: monthLabel(month), expectedIncome, cardInstallments, recurringExpenses, otherScheduled, endingBalance: balance };
  });
}

/* ───────────────────────────── Envelopes (orçamento por categoria) ───────────────────────────── */

export type EnvelopeStatus = {
  category: string;
  group: BudgetGroup;
  limit: number;
  spent: number;
  /** Já agendado para o restante do mês (parcelas, contas futuras). */
  scheduled: number;
  pctSpent: number;
  /** Fração do mês já decorrida (dia atual / dias do mês). */
  monthProgress: number;
  projectedSpend: number;
  pace: "ok" | "fast" | "over";
};

export type GroupStatus = { group: BudgetGroup; label: string; targetPct: number; target: number; spent: number; actualPct: number | null };

export function computeEnvelopes(
  txs: readonly Tx[],
  budgets: readonly Budget[],
  referenceDate: string,
  monthlyIncome: number,
): { envelopes: EnvelopeStatus[]; groups: GroupStatus[] } {
  const { y, m, d } = parts(referenceDate);
  const dim = daysInMonth(y, m);
  const month = monthKey(referenceDate);
  const monthProgress = round2(d / dim);
  const outThisMonth = txs.filter((t) => t.type === "out" && monthKey(t.date) === month);

  const envelopes = budgets.map<EnvelopeStatus>((b) => {
    const mine = outThisMonth.filter((t) => t.category === b.category);
    const spent = sum(mine.filter((t) => t.date <= referenceDate).map((t) => t.amount));
    const scheduled = sum(mine.filter((t) => t.date > referenceDate).map((t) => t.amount));
    const pctSpent = b.monthlyLimit > 0 ? round2(spent / b.monthlyLimit) : 0;
    // Só o gasto variável é extrapolado pelo ritmo diário; contas fixas e parcelas já são valores fechados.
    const variableSpent = sum(mine.filter((t) => t.date <= referenceDate && !t.isRecurring && t.installments === 1).map((t) => t.amount));
    const projectedSpend = round2(spent + scheduled + (variableSpent / d) * (dim - d));
    const pace = spent + scheduled > b.monthlyLimit ? "over" : pctSpent > monthProgress + 0.1 ? "fast" : "ok";
    return { category: b.category, group: b.group, limit: b.monthlyLimit, spent, scheduled, pctSpent, monthProgress, projectedSpend, pace };
  });

  const groupOf = (category: string): BudgetGroup | undefined =>
    budgets.find((b) => b.category === category)?.group ?? DEFAULT_GROUP[category];
  const groups = (Object.keys(GROUP_TARGET) as BudgetGroup[]).map<GroupStatus>((group) => {
    const spent = sum(outThisMonth.filter((t) => t.date <= referenceDate && groupOf(t.category) === group).map((t) => t.amount));
    return {
      group,
      label: GROUP_LABEL[group],
      targetPct: GROUP_TARGET[group],
      target: round2(monthlyIncome * GROUP_TARGET[group]),
      spent,
      actualPct: monthlyIncome > 0 ? round2(spent / monthlyIncome) : null,
    };
  });

  return { envelopes, groups };
}

/* ───────────────────────────── Horas de vida ───────────────────────────── */

export type WorkTime = { totalMinutes: number; hours: number; minutes: number; label: string };

export function toWorkTime(amount: number, hourlyRate: number): WorkTime | null {
  if (!(hourlyRate > 0) || !(amount > 0)) return null;
  const totalMinutes = Math.round((amount / hourlyRate) * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const label = hours === 0 ? `${minutes} min` : minutes === 0 ? `${hours}h` : `${hours}h ${pad(minutes)}min`;
  return { totalMinutes, hours, minutes, label };
}
