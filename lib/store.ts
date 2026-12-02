import { NextResponse } from "next/server";

export type Tx = { id: string; description: string; amount: number; type: "in" | "out"; category: string; date: string };
export const categories = ["Vendas", "Fornecedores", "Pessoal", "Impostos", "Marketing"];

// Banco em memória (sobrevive ao hot reload via globalThis; zera ao reiniciar o servidor).
const g = globalThis as unknown as { __tx?: Tx[] };
export const db: Tx[] = (g.__tx ??= [
  { id: "t1", description: "Venda de assinatura anual", amount: 4800, type: "in", category: "Vendas", date: "2026-11-27" },
  { id: "t2", description: "Servidor e hospedagem", amount: 620.9, type: "out", category: "Fornecedores", date: "2026-11-28" },
  { id: "t3", description: "Folha de novembro", amount: 3100, type: "out", category: "Pessoal", date: "2026-11-30" },
  { id: "t4", description: "Campanha de anúncios", amount: 450, type: "out", category: "Marketing", date: "2026-12-01" },
]);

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
