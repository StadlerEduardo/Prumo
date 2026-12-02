import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { and, count, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { transactions } from "./schema";

export type Tx = { id: string; description: string; amount: number; type: "in" | "out"; category: string; date: string; recurring?: boolean };

const USER = "demo"; // troque pelo id do usuário logado quando houver autenticação
export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

let _db: ReturnType<typeof drizzle> | undefined;
function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não configurada. Copie .env.example para .env.local");
  return (_db ??= drizzle(neon(url)));
}

const seed: Tx[] = [
  { id: "seed-1", description: "Salário", amount: 5200, type: "in", category: "Renda", date: "2026-11-05", recurring: true },
  { id: "seed-2", description: "Aluguel", amount: 1500, type: "out", category: "Moradia", date: "2026-11-10", recurring: true },
  { id: "seed-3", description: "Streaming", amount: 55.9, type: "out", category: "Assinaturas", date: "2026-11-15", recurring: true },
  { id: "seed-4", description: "Mercado do mês", amount: 380, type: "out", category: "Alimentação", date: "2026-11-28" },
  { id: "seed-5", description: "Uber", amount: 42.5, type: "out", category: "Transporte", date: "2026-12-01" },
];

const toTx = (r: typeof transactions.$inferSelect): Tx => ({
  id: r.id, description: r.description, amount: Number(r.amount), type: r.type, category: r.category, date: r.date, recurring: r.recurring,
});

export async function listTx(): Promise<Tx[]> {
  const where = eq(transactions.userId, USER);
  const [{ n }] = await db().select({ n: count() }).from(transactions).where(where);
  if (n === 0) await db().insert(transactions).values(seed.map((t) => ({ ...t, userId: USER, amount: String(t.amount), recurring: !!t.recurring }))).onConflictDoNothing();
  const rows = await db().select().from(transactions).where(where).orderBy(desc(transactions.date), desc(transactions.createdAt));
  return rows.map(toTx);
}

export async function addTx(t: Tx) {
  await db().insert(transactions).values({ ...t, userId: USER, amount: String(t.amount), recurring: !!t.recurring });
}

export async function removeTx(id: string) {
  const r = await db().delete(transactions).where(and(eq(transactions.id, id), eq(transactions.userId, USER))).returning({ id: transactions.id });
  return r.length > 0;
}

function log(steps: string[]) { console.log("[api]", steps.join(" → ")); }
export function reply(data: unknown, steps: string[], status = 200) { log(steps); return NextResponse.json({ data, steps }, { status }); }
export function fail(error: string, steps: string[], status = 400) { log([...steps, `erro: ${error}`]); return NextResponse.json({ error, steps }, { status }); }

// Evita que uma falha do banco devolva HTML em vez de JSON.
export async function safe(steps: string[], fn: () => Promise<Response>) {
  try { return await fn(); } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause.message : "";
    const msg = e instanceof Error ? e.message : "Erro inesperado";
    return fail(cause || msg, steps, 500);
  }
}
