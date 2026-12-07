/**
 * Parse de extratos bancários brasileiros (.csv e .ofx) para o formato de importação do Prumo.
 *
 * Formatos reconhecidos:
 * - Nubank cartão (CSV): `date,title,amount` ou `date,category,title,amount` — valor positivo = compra.
 * - Nubank conta (CSV): `Data,Valor,Identificador,Descrição` — valor com sinal.
 * - Inter conta (CSV `;`): cabeçalho informativo + `Data Lançamento;Histórico;Descrição;Valor;Saldo`.
 * - CSV genérico com colunas de data, valor e descrição (detecção por nome de coluna).
 * - OFX 1.x (SGML) e 2.x (XML), conta corrente (<STMTRS>) e cartão (<CCSTMTRS>).
 */

import {
  addMonths,
  cardDueDateFor,
  isISODate,
  merchantKey,
  normalizeText,
  parseInstallmentMarker,
  parseMoney,
  round2,
  suggestCategory,
  toCents,
  txFingerprint,
  type PaymentMethod,
  type Settings,
  type Tx,
  type TxType,
} from "./finance";
import type { NewTransactionRow } from "./schema";

export type StatementFormat = "ofx" | "csv-nubank-card" | "csv-nubank-account" | "csv-inter" | "csv-generic";

/** Linha pronta para pré-visualização; o cliente devolve as linhas (editadas) para confirmar. */
export type ImportRow = {
  externalId: string;
  /** Data da transação no extrato (compra). */
  date: string;
  /** Data de impacto no caixa (vencimento da fatura, para cartão). */
  cashDate: string;
  description: string;
  amount: number;
  type: TxType;
  category: string;
  paymentMethod: PaymentMethod;
  installments: number;
  installmentNumber: number;
  /** Já existe no Prumo (mesmo id do banco ou mesma data/valor/descrição). */
  duplicate: boolean;
  /** Sugestão de não importar (ex.: pagamento de fatura, que duplicaria as compras do cartão). */
  skip: boolean;
  note: string | null;
};

export type ParseResult = { format: StatementFormat; bank: string | null; rows: ImportRow[]; warnings: string[] };

type RawRow = {
  date: string;
  description: string;
  /** Valor com sinal: negativo = saída. */
  signedAmount: number;
  bankId: string | null;
};

/* ───────────────────────────── Decodificação ───────────────────────────── */

/** OFX brasileiro costuma vir em Windows-1252; CSV pode vir em UTF-8 (com BOM) ou Latin-1. */
export function decodeStatement(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 600)).toUpperCase();
  if (/CHARSET:\s*1252|ENCODING:\s*USASCII|ISO-8859-1/.test(head)) return new TextDecoder("windows-1252").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/* ───────────────────────────── Datas ───────────────────────────── */

function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return isISODate(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const iso = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return isISODate(iso) ? iso : null;
  }
  m = s.match(/^(\d{4})(\d{2})(\d{2})/); // OFX: 20261205120000[-3:BRT]
  if (m) return isISODate(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  return null;
}

/* ───────────────────────────── CSV ───────────────────────────── */

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 15).join("\n");
  const count = (c: string) => sample.split(c).length - 1;
  return count(";") > count(",") ? ";" : count("\t") > count(",") ? "\t" : ",";
}

/** Divide uma linha CSV respeitando aspas ("a;b" e aspas escapadas ""). */
function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      cells.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

const isDateHeader = (h: string) => /^(DATA|DATE)\b/.test(h);
const isAmountHeader = (h: string) => /^(VALOR|AMOUNT|VALUE)\b/.test(h);

function parseCsv(text: string, fileName: string): { format: StatementFormat; bank: string | null; card: boolean; raw: RawRow[]; warnings: string[] } {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const delimiter = detectDelimiter(lines);

  const headerIndex = lines.findIndex((l) => {
    const cells = splitCsvLine(l, delimiter).map(normalizeText);
    return cells.some(isDateHeader) && cells.some(isAmountHeader);
  });
  if (headerIndex < 0) throw new Error("Não encontrei as colunas de data e valor no CSV");

  const header = splitCsvLine(lines[headerIndex], delimiter).map(normalizeText);
  const col = (re: RegExp) => header.findIndex((h) => re.test(h));
  const dateCol = header.findIndex(isDateHeader);
  const amountCol = header.findIndex(isAmountHeader);
  const titleCol = col(/^TITLE$/);
  const histCol = col(/^HISTORICO/);
  const descCol = col(/^(DESCRICAO|DESCRIPTION|ESTABELECIMENTO|LANCAMENTO|MEMO)/);
  const idCol = col(/^(IDENTIFICADOR|ID)$/);

  const preamble = normalizeText(lines.slice(0, headerIndex).join(" "));
  const nameHint = normalizeText(fileName);
  let format: StatementFormat = "csv-generic";
  let bank: string | null = null;
  if (titleCol >= 0) [format, bank] = ["csv-nubank-card", "Nubank"];
  else if (idCol >= 0 && header.includes("DESCRICAO")) [format, bank] = ["csv-nubank-account", "Nubank"];
  else if (histCol >= 0 || /INTER/.test(preamble) || /INTER/.test(nameHint)) [format, bank] = ["csv-inter", "Inter"];
  const card = format === "csv-nubank-card" || /\b(FATURA|CARTAO|CARD|CREDIT)\b/.test(nameHint);

  const raw: RawRow[] = [];
  for (const [i, line] of lines.slice(headerIndex + 1).entries()) {
    const cells = splitCsvLine(line, delimiter);
    if (cells.length < 2) continue;
    const date = parseDate(cells[dateCol] ?? "");
    const value = parseMoney(cells[amountCol] ?? "");
    const parts = [titleCol, histCol, descCol].filter((c) => c >= 0).map((c) => cells[c] ?? "").filter(Boolean);
    const description = [...new Set(parts)].join(" - ").slice(0, 120);
    if (!date || !Number.isFinite(value) || value === 0 || !description) {
      if (cells.some(Boolean)) warnings.push(`Linha ${headerIndex + i + 2} ignorada (data, valor ou descrição inválidos)`);
      continue;
    }
    // Em fatura de cartão o valor positivo é compra (saída).
    raw.push({ date, description, signedAmount: card ? -value : value, bankId: idCol >= 0 ? cells[idCol] || null : null });
  }
  return { format, bank, card, raw, warnings };
}

/* ───────────────────────────── OFX ───────────────────────────── */

function ofxTag(block: string, tag: string): string | null {
  const m = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i"));
  return m ? m[1].trim() : null;
}

function parseOfx(text: string): { bank: string | null; card: boolean; account: string; raw: RawRow[]; warnings: string[] } {
  const warnings: string[] = [];
  const card = /<CCSTMTRS>/i.test(text);
  const bank = ofxTag(text, "ORG");
  const account = ofxTag(text, "ACCTID") ?? "conta";
  const blocks = text.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi) ?? [];
  if (blocks.length === 0) throw new Error("Nenhuma transação <STMTTRN> encontrada no OFX");

  const raw: RawRow[] = [];
  for (const block of blocks) {
    const date = parseDate(ofxTag(block, "DTPOSTED") ?? "");
    const value = parseMoney(ofxTag(block, "TRNAMT") ?? "");
    const description = [ofxTag(block, "NAME"), ofxTag(block, "MEMO")].filter((v): v is string => Boolean(v));
    const text = [...new Set(description)].join(" - ").slice(0, 120);
    if (!date || !Number.isFinite(value) || value === 0 || !text) {
      warnings.push("Uma transação do OFX foi ignorada por dados incompletos");
      continue;
    }
    raw.push({ date, description: text, signedAmount: value, bankId: ofxTag(block, "FITID") });
  }
  return { bank, card, account, raw, warnings };
}

/* ───────────────────────────── Normalização para ImportRow ───────────────────────────── */

const INVOICE_PAYMENT = /\b(PAGAMENTO (DE |DA )?FATURA|PAGAMENTO RECEBIDO|PAGTO FATURA|PGTO FATURA)\b/;

export function parseStatement(content: string, fileName: string, settings: Settings): ParseResult {
  const isOfx = /\.ofx$/i.test(fileName) || /<OFX>/i.test(content);
  let format: StatementFormat;
  let bank: string | null;
  let card: boolean;
  let raw: RawRow[];
  let warnings: string[];
  let idPrefix: string;

  if (isOfx) {
    const r = parseOfx(content);
    [format, bank, card, raw, warnings, idPrefix] = ["ofx", r.bank, r.card, r.raw, r.warnings, `ofx:${r.account}`];
  } else {
    const r = parseCsv(content, fileName);
    [format, bank, card, raw, warnings, idPrefix] = [r.format, r.bank, r.card, r.raw, r.warnings, r.format];
  }

  const seen = new Map<string, number>();
  const rows: ImportRow[] = raw.map((r) => {
    const type: TxType = r.signedAmount < 0 ? "out" : "in";
    const amount = round2(Math.abs(r.signedAmount));
    const paymentMethod: PaymentMethod = card && type === "out" ? "credit_card" : "pix_debit";
    const marker = paymentMethod === "credit_card" ? parseInstallmentMarker(r.description) : null;
    const cashDate = paymentMethod === "credit_card" ? cardDueDateFor(r.date, settings.cardClosingDay, settings.cardDueDay) : r.date;
    const isInvoicePayment = INVOICE_PAYMENT.test(normalizeText(r.description));

    let externalId: string;
    if (marker) {
      // Id determinístico por parcela: a parcela 3/10 importada no mês que vem bate com a projetada hoje.
      externalId = installmentExternalId(r.description, amount, marker.installments, addMonths(cashDate, -(marker.installmentNumber - 1), 1), marker.installmentNumber);
    } else if (r.bankId) {
      externalId = `${idPrefix}:${r.bankId}`;
    } else {
      const fp = txFingerprint({ date: cashDate, amount, type, description: r.description });
      const n = (seen.get(fp) ?? 0) + 1;
      seen.set(fp, n);
      externalId = `${idPrefix}:${fp}#${n}`;
    }

    return {
      externalId,
      date: r.date,
      cashDate,
      description: r.description,
      amount,
      type,
      category: suggestCategory(r.description, type),
      paymentMethod,
      installments: marker?.installments ?? 1,
      installmentNumber: marker?.installmentNumber ?? 1,
      duplicate: false,
      skip: isInvoicePayment,
      note: isInvoicePayment
        ? card
          ? "Pagamento da fatura: não é receita"
          : "Pagamento de fatura: importe a fatura do cartão para não contar em dobro"
        : null,
    };
  });

  return { format, bank, rows, warnings };
}

export function installmentExternalId(description: string, amount: number, installments: number, firstDueDate: string, n: number): string {
  return `inst:${merchantKey(description)}|${toCents(amount)}|${installments}|${firstDueDate.slice(0, 7)}|${n}`;
}

/** Marca como duplicadas as linhas que já existem (por id do banco ou impressão digital). */
export function markDuplicates(rows: readonly ImportRow[], existing: readonly Tx[], existingExternalIds: ReadonlySet<string>): ImportRow[] {
  const fingerprints = new Set(existing.map(txFingerprint));
  return rows.map((r) => ({
    ...r,
    duplicate:
      existingExternalIds.has(r.externalId) ||
      fingerprints.has(txFingerprint({ date: r.cashDate, amount: r.amount, type: r.type, description: r.description })),
  }));
}

/**
 * Converte linhas confirmadas em linhas de banco. Para uma parcela "k/N" do cartão, também
 * projeta as parcelas futuras k+1..N, com ids determinísticos (deduplicadas na próxima importação).
 */
export function toInsertRows(rows: readonly ImportRow[]): NewTransactionRow[] {
  const out: NewTransactionRow[] = [];
  for (const r of rows) {
    const base = {
      description: r.description,
      type: r.type,
      category: r.category,
      purchaseDate: r.date,
      paymentMethod: r.paymentMethod,
      installments: r.installments,
      source: "import" as const,
    };
    if (r.installments <= 1) {
      out.push({ ...base, id: crypto.randomUUID(), amountCents: toCents(r.amount), date: r.cashDate, externalId: r.externalId });
      continue;
    }
    const groupId = `imp:${r.externalId.replace(/\|\d+$/, "")}`;
    const firstDue = addMonths(r.cashDate, -(r.installmentNumber - 1));
    const dueDay = Number(r.cashDate.slice(8, 10));
    for (let k = r.installmentNumber; k <= r.installments; k++) {
      const date = addMonths(firstDue, k - 1, dueDay);
      out.push({
        ...base,
        description: k === r.installmentNumber ? r.description : r.description.replace(/(parc(?:ela)?\.?\s*)\d{1,2}(\s*(?:\/|de)\s*\d{1,2})/i, `$1${k}$2`),
        id: crypto.randomUUID(),
        amountCents: toCents(r.amount),
        date,
        installmentNumber: k,
        purchaseGroupId: groupId,
        externalId: installmentExternalId(r.description, r.amount, r.installments, addMonths(firstDue, 0, 1), k),
      });
    }
  }
  return out;
}
