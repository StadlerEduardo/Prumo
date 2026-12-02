import { listTx, reply, safe } from "@/lib/store";

export async function GET() {
  return safe([], async () => {
    const db = await listTx();
    const income = db.filter((t) => t.type === "in").reduce((s, t) => s + t.amount, 0);
    const expense = db.filter((t) => t.type === "out").reduce((s, t) => s + t.amount, 0);
    return reply({ income, expense, balance: income - expense }, [`Somou ${db.length} lançamentos`, "Calculou entradas, saídas e saldo"]);
  });
}
