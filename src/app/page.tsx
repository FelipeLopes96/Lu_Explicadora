import { redirect } from "next/navigation";
import FormEntrada from "@/components/FormEntrada";
import { lerAluno, seriesPermitidas, turmasPermitidas } from "@/lib/aluno";
import { bancoConfigurado } from "@/lib/db";
import { segredoConfigurado } from "@/lib/sessao";

export default async function Entrada() {
  if (await lerAluno()) redirect("/topicos");

  const series = seriesPermitidas();
  const turmas = turmasPermitidas();

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-violet-600 text-xl font-bold text-white">
            Lu
          </div>
          <h1 className="text-3xl font-semibold">Oi! Eu sou a Lu</h1>
          <p className="mt-1 text-lg text-stone-600">
            Eu ajudo você a chegar na resposta sozinho.
          </p>
        </div>

        <FormEntrada series={series} turmas={turmas} />

        {!bancoConfigurado && (
          <p className="mt-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Modo sem banco: o app funciona, mas nada está sendo gravado — e
            qualquer senha entra, porque não há onde conferir. Configure o
            Supabase no <code>.env.local</code> pra ativar o login de verdade.
          </p>
        )}

        {!segredoConfigurado && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <code>SESSION_SECRET</code> não configurado: as sessões caem toda vez
            que o servidor reinicia. Gere uma chave antes de levar pra sala.
          </p>
        )}
      </div>
    </main>
  );
}
