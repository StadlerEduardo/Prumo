import Database from "better-sqlite3";
import { asc, eq, inArray } from "drizzle-orm";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { NextResponse } from "next/server";
import { mkdirSync } from "node:fs";
import path from "node:path";
import {
  addMonths,
  buildCardSchedule,
  DEFAULT_GROUP,
  fromCents,
  toCents,
  todayISO,
  type Budget,
  type BudgetGroup,
  type PaymentMethod,
  type Settings,
  type Tx,
  type TxType,
} from "./finance";
import * as schema from "./schema";
import { budgets, transactions, userSettings, type NewTransactionRow, type TransactionRow } from "./schema";

/* ───────────────────────────── Conexão ───────────────────────────── */

type DB = BetterSQLite3Database<typeof schema>;

const DB_PATH = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "prumo.db");
const MIGRATIONS = path.join(process.cwd(), "drizzle");
const INSERT_CHUNK = 500;

function connect(): DB {
  if (DB_PATH !== ":memory:") mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const sqlite = new Database(DB_PATH);
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS });
  seedIfEmpty(db);
  return db;
}

// Conexão preguiçosa: abre (e migra) só na primeira consulta, nunca no import do módulo — assim o
// `next build` não toca no banco. Sobrevive ao hot reload do Next via globalThis.
const g = globalThis as unknown as { __prumoDb?: DB };
export function getDb(): DB {
  return (g.__prumoDb ??= connect());
}

/* ───────────────────────────── Mapeamento linha ↔ domínio ───────────────────────────── */

export function toTx(r: TransactionRow): Tx {
  return {
    id: r.id,
    description: r.description,
    amount: fromCents(r.amountCents),
    type: r.type,
    category: r.category,
    date: r.date,
    purchaseDate: r.purchaseDate,
    paymentMethod: r.paymentMethod,
    installments: r.installments,
    installmentNumber: r.installmentNumber,
    purchaseGroupId: r.purchaseGroupId,
    isRecurring: r.isRecurring,
    source: r.source,
  };
}

/* ───────────────────────────── Transações ───────────────────────────── */

export function listTransactions(): Tx[] {
  return getDb().select().from(transactions).orderBy(asc(transactions.date), asc(transactions.createdAt)).all().map(toTx);
}

export function listExternalIds(): Set<string> {
  const rows = getDb().select({ externalId: transactions.externalId }).from(transactions).all();
  return new Set(rows.map((r) => r.externalId).filter((v): v is string => v !== null));
}

/** Insere em lote, em uma transação, ignorando `externalId` já existente. Retorna quantas entraram. */
export function insertTransactions(rows: readonly NewTransactionRow[]): number {
  if (rows.length === 0) return 0;
  return getDb().transaction((tx) => {
    let inserted = 0;
    for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
      const result = tx.insert(transactions).values(rows.slice(i, i + INSERT_CHUNK)).onConflictDoNothing().run();
      inserted += result.changes;
    }
    return inserted;
  });
}

/** Remove um lançamento; se ele pertence a uma compra parcelada, remove todas as parcelas (scope = "group"). */
export function deleteTransaction(id: string, scope: "single" | "group" = "group"): string[] {
  const row = getDb().select().from(transactions).where(eq(transactions.id, id)).get();
  if (!row) return [];
  if (scope === "group" && row.purchaseGroupId) {
    const ids = getDb()
      .select({ id: transactions.id })
      .from(transactions)
      .where(eq(transactions.purchaseGroupId, row.purchaseGroupId))
      .all()
      .map((r) => r.id);
    getDb().delete(transactions).where(inArray(transactions.id, ids)).run();
    return ids;
  }
  getDb().delete(transactions).where(eq(transactions.id, id)).run();
  return [id];
}

export type PurchaseInput = {
  description: string;
  amount: number;
  type: TxType;
  category: string;
  date: string;
  paymentMethod: PaymentMethod;
  installments: number;
  isRecurring?: boolean;
  source?: "manual" | "import";
  externalId?: string | null;
};

/**
 * Expande uma compra em linhas de banco.
 * - Pix/débito: 1 linha, impacto no caixa na própria data.
 * - Cartão: N linhas, cada parcela no vencimento da fatura correspondente (regime de caixa),
 *   todas com `purchaseDate` = data da compra (competência).
 */
export function expandPurchase(input: PurchaseInput, settings: Settings): NewTransactionRow[] {
  const base = {
    description: input.description,
    type: input.type,
    category: input.category,
    purchaseDate: input.date,
    paymentMethod: input.paymentMethod,
    isRecurring: input.isRecurring ?? false,
    source: input.source ?? "manual",
  } as const;

  if (input.paymentMethod !== "credit_card" || input.type === "in") {
    return [{ ...base, id: crypto.randomUUID(), amountCents: toCents(input.amount), date: input.date, externalId: input.externalId ?? null }];
  }

  const groupId = input.installments > 1 ? crypto.randomUUID() : null;
  return buildCardSchedule(input.date, input.amount, input.installments, settings.cardClosingDay, settings.cardDueDay).map((p) => ({
    ...base,
    id: crypto.randomUUID(),
    amountCents: toCents(p.amount),
    date: p.date,
    installments: input.installments,
    installmentNumber: p.installmentNumber,
    purchaseGroupId: groupId,
    externalId: input.externalId ? `${input.externalId}#${p.installmentNumber}` : null,
  }));
}

/* ───────────────────────────── Configurações ───────────────────────────── */

export function getSettings(): Settings {
  const row = getDb().select().from(userSettings).where(eq(userSettings.id, 1)).get();
  if (!row) {
    getDb().insert(userSettings).values({ id: 1 }).onConflictDoNothing().run();
    return getSettings();
  }
  return {
    hourlyRate: row.hourlyRateCents === null ? null : fromCents(row.hourlyRateCents),
    dailyAlertThreshold: fromCents(row.dailyAlertThresholdCents),
    cardClosingDay: row.cardClosingDay,
    cardDueDay: row.cardDueDay,
  };
}

export function updateSettings(patch: Partial<Settings>): Settings {
  getSettings(); // garante a linha
  const values: Partial<typeof userSettings.$inferInsert> = {};
  if (patch.hourlyRate !== undefined) values.hourlyRateCents = patch.hourlyRate === null ? null : toCents(patch.hourlyRate);
  if (patch.dailyAlertThreshold !== undefined) values.dailyAlertThresholdCents = toCents(patch.dailyAlertThreshold);
  if (patch.cardClosingDay !== undefined) values.cardClosingDay = patch.cardClosingDay;
  if (patch.cardDueDay !== undefined) values.cardDueDay = patch.cardDueDay;
  if (Object.keys(values).length) getDb().update(userSettings).set(values).where(eq(userSettings.id, 1)).run();
  return getSettings();
}

/* ───────────────────────────── Orçamentos ───────────────────────────── */

export function listBudgets(): Budget[] {
  return getDb()
    .select()
    .from(budgets)
    .orderBy(asc(budgets.category))
    .all()
    .map((b) => ({ id: b.id, category: b.category, monthlyLimit: fromCents(b.monthlyLimitCents), group: b.group }));
}

export function upsertBudget(category: string, monthlyLimit: number, group?: BudgetGroup): Budget[] {
  const g = group ?? DEFAULT_GROUP[category] ?? "wants";
  getDb().insert(budgets)
    .values({ id: crypto.randomUUID(), category, monthlyLimitCents: toCents(monthlyLimit), group: g })
    .onConflictDoUpdate({ target: budgets.category, set: { monthlyLimitCents: toCents(monthlyLimit), group: g } })
    .run();
  return listBudgets();
}

export function deleteBudget(category: string): Budget[] {
  getDb().delete(budgets).where(eq(budgets.category, category)).run();
  return listBudgets();
}

/* ───────────────────────────── Seed de demonstração ───────────────────────────── */

/**
 * Popula um banco vazio com ~4 meses de histórico relativo à data de hoje, para o dashboard
 * nascer com dados: salário, contas fixas, assinaturas (uma com reajuste), gastos variáveis e
 * uma compra parcelada no cartão.
 */
function seedIfEmpty(db: DB): void {
  if (db.select({ id: transactions.id }).from(transactions).limit(1).get()) return;

  const today = todayISO();
  const settings: Settings = { hourlyRate: 45, dailyAlertThreshold: 50, cardClosingDay: 3, cardDueDay: 10 };
  db.insert(userSettings)
    .values({ id: 1, hourlyRateCents: 4500, dailyAlertThresholdCents: 5000, cardClosingDay: 3, cardDueDay: 10 })
    .onConflictDoNothing()
    .run();

  const rows: NewTransactionRow[] = [];
  const push = (p: PurchaseInput) => rows.push(...expandPurchase(p, settings));
  const pix = (description: string, amount: number, category: string, date: string, extra: Partial<PurchaseInput> = {}) =>
    push({ description, amount, type: "out", category, date, paymentMethod: "pix_debit", installments: 1, ...extra });

  for (let i = 3; i >= 0; i--) {
    const at = (day: number) => addMonths(today, -i, day);
    const happened = (day: number) => at(day) <= today;
    if (happened(5)) push({ description: "Salário", amount: 6200, type: "in", category: "Salário", date: at(5), paymentMethod: "pix_debit", installments: 1, isRecurring: true });
    if (happened(6)) pix("Aluguel apartamento", 1850, "Moradia", at(6), { isRecurring: true });
    if (happened(12)) pix("Enel energia", 180 + (3 - i) * 7, "Moradia", at(12));
    if (happened(15)) pix("Vivo Fibra internet", 119.9, "Moradia", at(15));
    if (happened(8)) pix("Netflix.com", i >= 2 ? 44.9 : 59.9, "Assinaturas", at(8));
    if (happened(9)) pix("Spotify", 21.9, "Assinaturas", at(9));
    if (happened(14)) pix("Google One", 9.99, "Assinaturas", at(14));
    if (happened(2)) pix("Smart Fit mensalidade", 129.9, "Saúde", at(2));
    if (happened(10)) pix("Supermercado Assaí", 520 + i * 15, "Alimentação", at(10));
    if (happened(24)) pix("Supermercado Assaí", 310 + i * 10, "Alimentação", at(24));
    for (const day of [3, 11, 19, 27]) if (happened(day)) pix("iFood", 48 + ((day + i) % 4) * 9.5, "Alimentação", at(day));
    for (const day of [4, 13, 22]) if (happened(day)) pix("Uber trip", 23 + ((day * 3 + i) % 5) * 4.2, "Transporte", at(day));
    if (happened(18)) pix("Pix enviado - Cinema", 64, "Lazer", at(18));
  }

  push({ description: "Notebook Dell", amount: 4200, type: "out", category: "Compras", date: addMonths(today, -2, 20), paymentMethod: "credit_card", installments: 10 });
  push({ description: "Geladeira Brastemp", amount: 2899.9, type: "out", category: "Moradia", date: addMonths(today, -1, 7), paymentMethod: "credit_card", installments: 6 });

  db.insert(budgets)
    .values([
      { id: crypto.randomUUID(), category: "Moradia", monthlyLimitCents: 230000, group: "needs" },
      { id: crypto.randomUUID(), category: "Alimentação", monthlyLimitCents: 140000, group: "needs" },
      { id: crypto.randomUUID(), category: "Transporte", monthlyLimitCents: 35000, group: "needs" },
      { id: crypto.randomUUID(), category: "Lazer", monthlyLimitCents: 40000, group: "wants" },
      { id: crypto.randomUUID(), category: "Assinaturas", monthlyLimitCents: 12000, group: "wants" },
    ])
    .onConflictDoNothing()
    .run();

  db.transaction((tx) => {
    for (let i = 0; i < rows.length; i += INSERT_CHUNK) tx.insert(transactions).values(rows.slice(i, i + INSERT_CHUNK)).run();
  });
}

/* ───────────────────────────── Respostas HTTP ───────────────────────────── */

function log(steps: string[]) {
  console.log("[api]", steps.join(" → "));
}
export function reply(data: unknown, steps: string[], status = 200) {
  log(steps);
  return NextResponse.json({ data, steps }, { status });
}
export function fail(error: string, steps: string[], status = 400) {
  log([...steps, `erro: ${error}`]);
  return NextResponse.json({ error, steps }, { status });
}
