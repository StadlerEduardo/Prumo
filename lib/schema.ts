import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Modelo de dados do Prumo.
 *
 * Convenções:
 * - Valores monetários são guardados em CENTAVOS (inteiros) para evitar erro de ponto flutuante.
 * - Datas são strings ISO `YYYY-MM-DD` (ordenáveis lexicograficamente).
 * - `date` é a data em que o dinheiro sai/entra do caixa (regime de caixa). Numa compra no
 *   cartão, é o vencimento da fatura em que a parcela cai. `purchaseDate` é a data da compra
 *   (regime de competência).
 */

export const TX_TYPES = ["in", "out"] as const;
export const PAYMENT_METHODS = ["pix_debit", "credit_card"] as const;
export const BUDGET_GROUPS = ["needs", "wants", "savings"] as const;

export type TxType = (typeof TX_TYPES)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type BudgetGroup = (typeof BUDGET_GROUPS)[number];

export const transactions = sqliteTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    type: text("type", { enum: TX_TYPES }).notNull(),
    category: text("category").notNull(),
    /** Data de impacto no caixa (vencimento da fatura, no caso do cartão). */
    date: text("date").notNull(),
    /** Data da compra (competência). Igual a `date` para Pix/débito. */
    purchaseDate: text("purchase_date").notNull(),
    paymentMethod: text("payment_method", { enum: PAYMENT_METHODS }).notNull().default("pix_debit"),
    /** Número total de parcelas da compra (1 = à vista). */
    installments: integer("installments").notNull().default(1),
    /** Qual parcela esta linha representa (1..installments). */
    installmentNumber: integer("installment_number").notNull().default(1),
    /** Agrupa as N parcelas de uma mesma compra. */
    purchaseGroupId: text("purchase_group_id"),
    /** Conta fixa marcada pelo usuário (aluguel, internet...). Entra no "pendente" do mês. */
    isRecurring: integer("is_recurring", { mode: "boolean" }).notNull().default(false),
    /** Identificador vindo do banco (FITID do OFX, "Identificador" do CSV Nubank) ou hash de importação. */
    externalId: text("external_id"),
    source: text("source", { enum: ["manual", "import"] }).notNull().default("manual"),
    createdAt: text("created_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  },
  (t) => [
    index("transactions_date_idx").on(t.date),
    index("transactions_group_idx").on(t.purchaseGroupId),
    uniqueIndex("transactions_external_id_uq").on(t.externalId),
    check("transactions_amount_positive", sql`${t.amountCents} > 0`),
    check("transactions_installment_range", sql`${t.installmentNumber} >= 1 AND ${t.installmentNumber} <= ${t.installments}`),
  ],
);

/** Envelopes: limite mensal por categoria, agrupados pela regra 50-30-20. */
export const budgets = sqliteTable(
  "budgets",
  {
    id: text("id").primaryKey(),
    category: text("category").notNull(),
    monthlyLimitCents: integer("monthly_limit_cents").notNull(),
    group: text("group", { enum: BUDGET_GROUPS }).notNull().default("needs"),
  },
  (t) => [uniqueIndex("budgets_category_uq").on(t.category), check("budgets_limit_positive", sql`${t.monthlyLimitCents} > 0`)],
);

/** Configurações do usuário (linha única, id = 1). */
export const userSettings = sqliteTable("user_settings", {
  id: integer("id").primaryKey(),
  /** Valor da hora trabalhada, em centavos. Nulo = ainda não informado. */
  hourlyRateCents: integer("hourly_rate_cents"),
  /** Abaixo deste teto diário (centavos) o status passa de "safe" para "caution". */
  dailyAlertThresholdCents: integer("daily_alert_threshold_cents").notNull().default(5000),
  /** Dia de fechamento da fatura do cartão. */
  cardClosingDay: integer("card_closing_day").notNull().default(3),
  /** Dia de vencimento da fatura do cartão. */
  cardDueDay: integer("card_due_day").notNull().default(10),
});

export type TransactionRow = typeof transactions.$inferSelect;
export type NewTransactionRow = typeof transactions.$inferInsert;
export type BudgetRow = typeof budgets.$inferSelect;
export type UserSettingsRow = typeof userSettings.$inferSelect;
