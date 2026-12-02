import { boolean, date, numeric, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// user_id já existe para o login futuro: hoje todos usam "demo".
export const transactions = pgTable("transactions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().default("demo"),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  type: text("type", { enum: ["in", "out"] }).notNull(),
  category: text("category").notNull(),
  date: date("date", { mode: "string" }).notNull(),
  recurring: boolean("recurring").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
