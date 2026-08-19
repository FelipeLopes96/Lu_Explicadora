import Link from "next/link";
import { redirect } from "next/navigation";
import { lerAluno } from "@/lib/aluno";
import { listarTopicos } from "@/lib/topicos";

export default async function Topicos() {
  const aluno = await lerAluno();
  if (!aluno) redirect("/");

  const topicos = await listarTopicos();

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <header className="mb-8">
        <p className="text-base text-stone-500">
          Oi, {aluno.nome} · {[aluno.serie, aluno.turma].filter(Boolean).join(" ")}
        </p>
        <h1 className="mt-1 text-3xl font-semibold">O que você quer estudar hoje?</h1>
      </header>

      <ul className="flex flex-col gap-3">
        {topicos.map((t) => (
          <li key={t.slug}>
            <Link
              href={`/estudar/${t.slug}`}
              className="block rounded-2xl border border-stone-200 bg-white px-5 py-4 transition hover:border-violet-400 hover:shadow-sm"
            >
              <p className="text-lg font-medium text-stone-900">{t.nome}</p>
              {t.resumo && <p className="mt-0.5 text-base text-stone-600">{t.resumo}</p>}
            </Link>
          </li>
        ))}
      </ul>

      {topicos.length === 0 && (
        <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-600">
          Nenhum tópico encontrado. Adicione um arquivo <code>.md</code> na pasta{" "}
          <code>conteudo/</code>.
        </p>
      )}

      <form action="/api/sair" method="post" className="mt-10">
        <button type="submit" className="text-base text-stone-500 underline hover:text-stone-700">
          Não sou {aluno.nome}
        </button>
      </form>
    </main>
  );
}
