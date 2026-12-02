import { NextRequest } from "next/server";
import { categories } from "@/lib/finance";
import { addTx, fail, listTx, removeTx, reply, safe, today, type Tx } from "@/lib/store";

export async function GET() {
  return safe([], async () => {
    const rows = await listTx();
    return reply(rows, [`Node leu ${rows.length} lançamentos no PostgreSQL`, "Ordenou do mais recente ao mais antigo"]);
  });
}

export async function POST(req: NextRequest) {
  const steps = ["Node recebeu a requisição e leu o corpo JSON"];
  const b = await req.json().catch(() => null);
  if (!b) return fail("JSON inválido", steps);

  const description = typeof b.description === "string" ? b.description.trim() : "";
  const amount = Math.round(Number(b.amount) * 100) / 100;
  if (!description || description.length > 60) return fail("Descreva o lançamento em até 60 caracteres", steps);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 9999999999) return fail("Informe um valor maior que zero", steps);
  if (b.type !== "in" && b.type !== "out") return fail("Tipo deve ser entrada ou saída", steps);
  if (!categories.includes(b.category)) return fail("Categoria desconhecida", steps);
  steps.push("Validou descrição, valor, tipo e categoria");

  return safe(steps, async () => {
    const tx: Tx = { id: crypto.randomUUID(), description, amount, type: b.type, category: b.category, date: today(), recurring: b.recurring === true };
    await addTx(tx);
    return reply(tx, [...steps, `Gerou o id ${tx.id.slice(0, 8)} e gravou no banco`], 201);
  });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  return safe([`Procurou o id ${id}`], async () => {
    if (!(await removeTx(id))) return fail("Lançamento não encontrado", [`Procurou o id ${id}`], 404);
    return reply({ id }, [`Encontrou o id ${id}`, "Removeu do banco"]);
  });
}
