import { NextRequest } from "next/server";
import { categories, db, fail, reply, type Tx } from "@/lib/store";

export async function GET() {
  return reply([...db].reverse(), [`Node leu ${db.length} lançamentos da memória`, "Ordenou do mais recente ao mais antigo"]);
}

export async function POST(req: NextRequest) {
  const steps = ["Node recebeu a requisição e leu o corpo JSON"];
  const b = await req.json().catch(() => null);
  if (!b) return fail("JSON inválido", steps);

  const description = typeof b.description === "string" ? b.description.trim() : "";
  const amount = Math.round(Number(b.amount) * 100) / 100;
  if (!description || description.length > 60) return fail("Descreva o lançamento em até 60 caracteres", steps);
  if (!Number.isFinite(amount) || amount <= 0) return fail("Informe um valor maior que zero", steps);
  if (b.type !== "in" && b.type !== "out") return fail("Tipo deve ser entrada ou saída", steps);
  if (!categories.includes(b.category)) return fail("Categoria desconhecida", steps);
  steps.push("Validou descrição, valor, tipo e categoria");

  const tx: Tx = { id: crypto.randomUUID(), description, amount, type: b.type, category: b.category, date: new Date().toISOString().slice(0, 10) };
  db.push(tx);
  steps.push(`Gerou o id ${tx.id.slice(0, 8)} e salvou (${db.length} lançamentos)`);
  return reply(tx, steps, 201);
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  const i = db.findIndex((t) => t.id === id);
  if (i < 0) return fail("Lançamento não encontrado", [`Procurou o id ${id}`], 404);
  db.splice(i, 1);
  return reply({ id }, [`Encontrou o id ${id}`, `Removeu (restam ${db.length})`]);
}
