import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lu — sua explicadora de Português",
  description: "A Lu te ajuda a chegar na resposta sozinho.",
};

// Sem maximumScale: travar o zoom em 1 impedia quem acha a fonte pequena de
// dar pinça pra aumentar — exatamente a saída que a pessoa tem quando o nosso
// tamanho ainda não serve pra ela.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      {/* suppressHydrationWarning: extensões de navegador injetam atributos no
          <body> antes do React hidratar, o que gera um falso positivo. */}
      <body className="bg-stone-50 text-stone-900 antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
