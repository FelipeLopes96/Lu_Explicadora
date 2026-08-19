import { redirect } from "next/navigation";
import FormProfessor from "@/components/FormProfessor";
import { bancoConfigurado } from "@/lib/db";
import { codigoConfigurado, ehProfessor, existeAlgumProfessor } from "@/lib/professor";

export const dynamic = "force-dynamic";

export default async function EntrarProfessor() {
  if (await ehProfessor()) redirect("/professor");

  const algumProfessor = await existeAlgumProfessor();

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-2xl font-semibold">Painel do professor</h1>
        <p className="mb-8 text-stone-600">Como está indo a turma com a Lu.</p>

        {!bancoConfigurado ? (
          <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="font-medium">Painel indisponível.</p>
            <p className="mt-1">
              As contas de professor moram no banco. Configure{" "}
              <code>SUPABASE_URL</code> e <code>SUPABASE_SERVICE_ROLE_KEY</code> no{" "}
              <code>.env.local</code> e reinicie o servidor.
            </p>
          </div>
        ) : (
          <>
            <FormProfessor
              cadastroAberto={codigoConfigurado}
              inicial={algumProfessor || !codigoConfigurado ? "entrar" : "cadastrar"}
            />

            {!codigoConfigurado && (
              <div className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <p className="font-medium">Cadastro fechado.</p>
                <p className="mt-1">
                  Defina <code>PROFESSOR_CODIGO</code> no <code>.env.local</code> pra
                  liberar a criação de contas. Sem ele, qualquer pessoa que achasse
                  esta página viraria professor — e o painel mostra conversas de
                  alunos.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
