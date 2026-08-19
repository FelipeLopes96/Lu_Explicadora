import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ehProfessor } from "@/lib/professor";
import { carregarConversa } from "@/lib/relatorios";

export const dynamic = "force-dynamic";

const CORES_NIVEL = [
  "bg-emerald-100 text-emerald-800",
  "bg-sky-100 text-sky-800",
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-800",
];

/**
 * O rótulo de cada resposta, em palavras e sem número.
 *
 * Aqui `nivel_dica` é o valor de UMA resposta, não uma média — é uma categoria,
 * das quatro que a Lu sabe atribuir. Escrever "3 de 3" ou converter pra
 * autonomia 0-10 colocaria uma segunda escala na tela, competindo com a do
 * painel, pra dizer o que a palavra já diz melhor.
 */
const ROTULOS_NIVEL = [
  "não precisou de dica",
  "dica leve",
  "dica forte",
  "quase deu a resposta",
];

export default async function VerConversa({ params }: { params: Promise<{ id: string }> }) {
  if (!(await ehProfessor())) redirect("/professor/entrar");

  const { id } = await params;
  const sessionId = Number(id);
  if (!Number.isInteger(sessionId)) notFound();

  const conversa = await carregarConversa(sessionId);
  if (!conversa) notFound();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Link href="/professor" className="text-base text-stone-500 underline hover:text-stone-700">
        ← voltar ao painel
      </Link>

      <header className="mb-6 mt-4">
        <h1 className="text-3xl font-semibold">{conversa.aluno}</h1>
        <p className="mt-1 text-lg text-stone-600">
          {conversa.turma} · {conversa.topico} ·{" "}
          {new Date(conversa.quando).toLocaleString("pt-BR")}
        </p>
        <p className="mt-2 text-base">
          {conversa.resolvida ? (
            <span className="rounded bg-emerald-100 px-2.5 py-1 text-emerald-800">
              O aluno concluiu esta aula
            </span>
          ) : (
            <span className="rounded bg-stone-100 px-2.5 py-1 text-stone-600">
              Aula em aberto — o aluno não clicou em concluir
            </span>
          )}
        </p>
      </header>

      <div className="flex flex-col gap-4">
        {conversa.trocas.map((troca, i) => (
          <div key={i} className="flex flex-col gap-3">
            {troca.mensagem_aluno && (
              <div className="flex justify-end">
                <p className="max-w-[80%] whitespace-pre-wrap rounded-2xl bg-violet-600 px-4 py-3 text-base leading-relaxed text-white">
                  {troca.mensagem_aluno}
                </p>
              </div>
            )}
            <div className="flex flex-col items-start">
              <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-white px-4 py-3 text-base leading-relaxed text-stone-800 shadow-sm ring-1 ring-stone-200">
                {troca.resposta_ia}
              </p>
              {troca.nivel_dica != null && (
                <span
                  className={`mt-1 rounded px-2.5 py-1 text-sm ${CORES_NIVEL[troca.nivel_dica]}`}
                >
                  {ROTULOS_NIVEL[troca.nivel_dica]}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {conversa.trocas.length === 0 && (
        <p className="rounded-xl bg-stone-100 px-4 py-6 text-center text-lg text-stone-600">
          Esta aula foi aberta, mas nenhuma mensagem foi trocada.
        </p>
      )}
    </main>
  );
}
