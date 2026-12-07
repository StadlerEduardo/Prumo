import type {
  Budget,
  CashflowMonth,
  CommitmentMonth,
  DailyAllowance,
  EnvelopeStatus,
  GroupStatus,
  PendingExpense,
  RecurringRadar,
  Settings,
  Summary,
  Tx,
} from "@/lib/finance";
import type { ImportRow, StatementFormat } from "@/lib/import";

/** Formatos de resposta das rotas de API (espelham o que cada route.ts devolve em `data`). */
export type SummaryData = Summary & {
  referenceDate: string;
  monthlyIncome: number;
  dailyAllowance: DailyAllowance;
  pending: PendingExpense[];
  envelopes: EnvelopeStatus[];
  groups: GroupStatus[];
  radar: RecurringRadar;
  settings: Settings;
};

export type ForecastData = {
  referenceDate: string;
  referenceIncome: number;
  card: { closingDay: number; dueDay: number };
  commitment: CommitmentMonth[];
  cashflow: CashflowMonth[];
  totalCommitted: number;
  peak: { month: string; label: string; amount: number };
  firstNegativeMonth: string | null;
};

export type SettingsData = { settings: Settings; budgets: Budget[] };

export type ImportPreview = {
  format: StatementFormat;
  bank: string | null;
  fileName: string;
  rows: ImportRow[];
  warnings: string[];
  stats: { total: number; duplicates: number; new: number; income: number; expense: number };
};

export type { ImportRow, Tx };

export type ApiResult<T> = { ok: true; data: T; steps: string[]; status: number } | { ok: false; error: string; steps: string[]; status: number };

/** Chamada tipada às rotas internas. Aceita JSON (objeto) ou FormData no corpo. */
export async function api<T>(method: string, url: string, body?: unknown): Promise<ApiResult<T>> {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  try {
    const res = await fetch(url, {
      method,
      headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as { data?: T; error?: string; steps?: string[] };
    if (res.ok && json.data !== undefined) return { ok: true, data: json.data, steps: json.steps ?? [], status: res.status };
    return { ok: false, error: json.error ?? `Erro ${res.status}`, steps: json.steps ?? [], status: res.status };
  } catch {
    return { ok: false, error: "Sem conexão com o servidor", steps: [], status: 0 };
  }
}
