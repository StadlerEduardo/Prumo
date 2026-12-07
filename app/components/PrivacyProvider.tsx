"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "prumo:privacy-mode";
const MASK = "R$ •••••";

type FormatOptions = {
  /** Prefixa "+" em valores positivos. */
  signed?: boolean;
  /** Notação compacta ("R$ 1,2 mil"), útil em eixos e rótulos curtos. */
  compact?: boolean;
  /** Ignora o modo privacidade (ex.: valores digitados pelo próprio usuário num campo). */
  reveal?: boolean;
};

type PrivacyContextValue = {
  isPrivate: boolean;
  togglePrivacy: () => void;
  formatMoney: (value: number, options?: FormatOptions) => string;
};

const full = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const compact = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });

export function formatBRL(value: number, options: Omit<FormatOptions, "reveal"> = {}): string {
  const text = (options.compact && Math.abs(value) >= 1000 ? compact : full).format(value);
  return options.signed && value > 0 ? `+${text}` : text;
}

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  // Começa "visível" no servidor e no primeiro render do cliente (evita divergência de hidratação);
  // a preferência salva é aplicada logo após a montagem.
  const [isPrivate, setIsPrivate] = useState(false);

  useEffect(() => {
    setIsPrivate(window.localStorage.getItem(STORAGE_KEY) === "1");
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setIsPrivate(e.newValue === "1");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const togglePrivacy = useCallback(() => {
    setIsPrivate((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // localStorage indisponível (modo anônimo restrito): mantém só em memória.
      }
      return next;
    });
  }, []);

  const formatMoney = useCallback(
    (value: number, options: FormatOptions = {}) => (isPrivate && !options.reveal ? MASK : formatBRL(value, options)),
    [isPrivate],
  );

  const value = useMemo(() => ({ isPrivate, togglePrivacy, formatMoney }), [isPrivate, togglePrivacy, formatMoney]);
  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy(): PrivacyContextValue {
  const ctx = useContext(PrivacyContext);
  if (!ctx) throw new Error("usePrivacy precisa estar dentro de <PrivacyProvider>");
  return ctx;
}

/** Botão de alternância reutilizável (ícone de olho). */
export function PrivacyToggle({ className = "" }: { className?: string }) {
  const { isPrivate, togglePrivacy } = usePrivacy();
  return (
    <button
      type="button"
      onClick={togglePrivacy}
      aria-pressed={isPrivate}
      aria-label={isPrivate ? "Mostrar valores" : "Ocultar valores"}
      title={isPrivate ? "Mostrar valores" : "Ocultar valores"}
      className={`inline-flex size-9 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand ${className}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        {isPrivate && <path d="M3 3l18 18" />}
      </svg>
    </button>
  );
}
