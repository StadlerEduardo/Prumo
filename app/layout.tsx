import type { Metadata } from "next";
import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--f-display" });
const body = Instrument_Sans({ subsets: ["latin"], variable: "--f-body" });

export const metadata: Metadata = {
  title: "Prumo: finanças pessoais com previsão do seu saldo",
  description: "Veja quanto pode gastar hoje, simule compras e antecipe o saldo dos próximos 90 dias.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${body.variable}`}>
      <body className="bg-paper font-body text-[17px] leading-relaxed text-ink antialiased">{children}</body>
    </html>
  );
}
