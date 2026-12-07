"use client";
import { useEffect, useRef, useState } from "react";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "@/lib/finance";
import { api, type ImportPreview, type ImportRow } from "./api";
import { usePrivacy } from "./PrivacyProvider";

type Props = { open: boolean; onClose: () => void; onImported: (inserted: number) => void };
type Phase = "pick" | "loading" | "preview" | "saving";

const FORMAT_LABEL: Record<ImportPreview["format"], string> = {
  ofx: "OFX",
  "csv-nubank-card": "CSV fatura Nubank",
  "csv-nubank-account": "CSV conta Nubank",
  "csv-inter": "CSV Inter",
  "csv-generic": "CSV",
};

const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Upload de extrato (.csv/.ofx) com pré-visualização antes de gravar. */
export default function ImportModal({ open, onClose, onImported }: Props) {
  const { formatMoney } = usePrivacy();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("pick");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function reset() {
    setPhase("pick");
    setPreview(null);
    setRows([]);
    setSelected(new Set());
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  function close() {
    reset();
    onClose();
  }

  async function upload(file: File) {
    setError("");
    if (!/\.(csv|ofx)$/i.test(file.name)) return setError("Use um arquivo .csv ou .ofx exportado do seu banco.");
    setPhase("loading");
    const body = new FormData();
    body.append("file", file);
    const r = await api<ImportPreview>("POST", "/api/transactions/import", body);
    if (!r.ok) {
      setPhase("pick");
      return setError(r.error);
    }
    setPreview(r.data);
    setRows(r.data.rows);
    setSelected(new Set(r.data.rows.filter((x) => !x.duplicate && !x.skip).map((x) => x.externalId)));
    setPhase("preview");
  }

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function setCategory(id: string, category: string) {
    setRows((list) => list.map((r) => (r.externalId === id ? { ...r, category } : r)));
  }

  async function confirm() {
    const chosen = rows.filter((r) => selected.has(r.externalId));
    if (chosen.length === 0) return setError("Selecione ao menos um lançamento.");
    setPhase("saving");
    const r = await api<{ inserted: number; skipped: number }>("POST", "/api/transactions/import", { rows: chosen });
    if (!r.ok) {
      setPhase("preview");
      return setError(r.error);
    }
    onImported(r.data.inserted);
    close();
  }

  const selectable = rows.filter((r) => !r.duplicate);
  const allSelected = selectable.length > 0 && selectable.every((r) => selected.has(r.externalId));
  const chosen = rows.filter((r) => selected.has(r.externalId));
  const chosenOut = chosen.filter((r) => r.type === "out").reduce((s, r) => s + r.amount, 0);
  const chosenIn = chosen.filter((r) => r.type === "in").reduce((s, r) => s + r.amount, 0);

  return (
    <dialog
      ref={dialogRef}
      onClose={close}
      aria-labelledby="import-title"
      className="m-auto max-h-[92dvh] w-[min(56rem,100%-1rem)] overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/50"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex items-start justify-between gap-3 border-b border-line p-4 sm:p-5">
          <div>
            <h2 id="import-title" className="font-display text-xl font-bold">Importar extrato</h2>
            <p className="text-sm text-muted">
              {preview
                ? `${preview.fileName} · ${FORMAT_LABEL[preview.format]}${preview.bank ? ` · ${preview.bank}` : ""}`
                : "Arquivos .csv ou .ofx do Nubank, Inter e outros bancos."}
            </p>
          </div>
          <button type="button" onClick={close} aria-label="Fechar" className="rounded-lg px-2 py-1 text-2xl leading-none text-muted hover:text-ink">×</button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {(phase === "pick" || phase === "loading") && (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files[0];
                if (file) upload(file);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-10 text-center ${dragging ? "border-brand bg-brand/5" : "border-line"}`}
            >
              <svg viewBox="0 0 24 24" className="size-8 text-muted" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
              </svg>
              <span className="font-semibold">{phase === "loading" ? "Lendo o extrato..." : "Arraste o arquivo aqui ou toque para escolher"}</span>
              <span className="text-sm text-muted">Nada é salvo antes da sua confirmação. Lançamentos repetidos são detectados.</span>
              <input
                ref={inputRef}
                type="file"
                accept=".csv,.ofx,text/csv,application/x-ofx"
                className="sr-only"
                disabled={phase === "loading"}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) upload(file);
                }}
              />
            </label>
          )}

          {preview && (phase === "preview" || phase === "saving") && (
            <>
              <dl className="mb-3 grid grid-cols-3 gap-3 text-sm">
                <div><dt className="text-muted">No arquivo</dt><dd className="font-semibold">{preview.stats.total}</dd></div>
                <div><dt className="text-muted">Já existiam</dt><dd className="font-semibold">{preview.stats.duplicates}</dd></div>
                <div><dt className="text-muted">Selecionados</dt><dd className="font-semibold">{chosen.length}</dd></div>
              </dl>
              {preview.warnings.length > 0 && (
                <details className="mb-3 text-sm text-warn">
                  <summary className="cursor-pointer">{preview.warnings.length} aviso(s) de leitura</summary>
                  <ul className="mt-1 list-disc pl-5">{preview.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
                </details>
              )}

              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="bg-paper text-muted">
                    <tr>
                      <th className="w-10 p-2">
                        <input
                          type="checkbox"
                          aria-label="Selecionar todos"
                          className="size-4 accent-[var(--brand)]"
                          checked={allSelected}
                          onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((r) => r.externalId)))}
                        />
                      </th>
                      <th className="p-2 font-medium">Data</th>
                      <th className="p-2 font-medium">Descrição</th>
                      <th className="p-2 font-medium">Categoria</th>
                      <th className="p-2 text-right font-medium">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r) => {
                      const categories: readonly string[] = r.type === "in" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
                      return (
                        <tr key={r.externalId} className={r.duplicate ? "opacity-50" : ""}>
                          <td className="p-2">
                            <input
                              type="checkbox"
                              aria-label={`Importar ${r.description}`}
                              className="size-4 accent-[var(--brand)]"
                              disabled={r.duplicate}
                              checked={selected.has(r.externalId)}
                              onChange={() => toggle(r.externalId)}
                            />
                          </td>
                          <td className="whitespace-nowrap p-2">{shortDate(r.date)}</td>
                          <td className="max-w-[18rem] p-2">
                            <span className="block truncate">{r.description}</span>
                            <span className="text-xs text-muted">
                              {r.paymentMethod === "credit_card" ? `cartão · fatura ${shortDate(r.cashDate)}` : "conta"}
                              {r.installments > 1 && ` · parcela ${r.installmentNumber}/${r.installments}`}
                              {r.duplicate && " · já importado"}
                              {r.note && <span className="text-warn"> · {r.note}</span>}
                            </span>
                          </td>
                          <td className="p-2">
                            <select
                              aria-label={`Categoria de ${r.description}`}
                              className="rounded-md border border-line bg-paper px-2 py-1 text-sm"
                              value={r.category}
                              disabled={r.duplicate}
                              onChange={(e) => setCategory(r.externalId, e.target.value)}
                            >
                              {categories.map((c) => <option key={c}>{c}</option>)}
                            </select>
                          </td>
                          <td className={`whitespace-nowrap p-2 text-right font-semibold ${r.type === "in" ? "text-brand" : "text-out"}`}>
                            {r.type === "in" ? "+" : "-"} {formatMoney(r.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {rows.some((r) => r.installments > 1) && (
                <p className="mt-2 text-xs text-muted">Compras parceladas também lançam as parcelas restantes na projeção. Na próxima importação, elas não serão duplicadas.</p>
              )}
            </>
          )}
          {error && <p role="alert" className="mt-3 text-sm text-out">{error}</p>}
        </div>

        {preview && (phase === "preview" || phase === "saving") && (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4 sm:p-5">
            <p className="text-sm text-muted">
              <span className="text-brand">+ {formatMoney(chosenIn)}</span> · <span className="text-out">- {formatMoney(chosenOut)}</span>
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={reset} className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold hover:opacity-80">Trocar arquivo</button>
              <button
                type="button"
                onClick={confirm}
                disabled={phase === "saving" || chosen.length === 0}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
              >
                {phase === "saving" ? "Importando..." : `Importar ${chosen.length} lançamento(s)`}
              </button>
            </div>
          </footer>
        )}
      </div>
    </dialog>
  );
}
