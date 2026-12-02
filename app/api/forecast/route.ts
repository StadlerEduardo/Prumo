import { listTx, reply, safe, today } from "@/lib/store";
import { forecast } from "@/lib/finance";

export async function GET() {
  return safe([], async () => {
    const txs = await listTx();
    const f = forecast(txs, today(), 90);
    return reply(f, [
      `Node leu ${txs.length} lançamentos e partiu do saldo de hoje`,
      "Repetiu os lançamentos mensais pelos próximos 90 dias",
      f.firstNegative ? `Saldo fica negativo em ${f.firstNegative}` : "Saldo não fica negativo no período",
      `Dividiu o saldo livre por ${f.daily.days} dias`,
    ]);
  });
}
