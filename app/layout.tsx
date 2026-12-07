import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";
import { PrivacyProvider } from "./components/PrivacyProvider";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--f-display" });
const body = Instrument_Sans({ subsets: ["latin"], variable: "--f-body" });

export const metadata: Metadata = {
  title: "Prumo: seu teto diário, suas parcelas e seu fluxo de caixa",
  description: "Quanto dá para gastar hoje, quanto da renda já está comprometida e para onde vai cada real.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f7f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1512" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${body.variable}`}>
      <body className="bg-paper font-body text-[17px] leading-relaxed text-ink antialiased">
        <PrivacyProvider>{children}</PrivacyProvider>
      </body>
    </html>
  );
}
