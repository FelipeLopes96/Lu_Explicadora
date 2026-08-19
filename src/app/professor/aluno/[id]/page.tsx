import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import GraficoAutonomia from "@/components/GraficoAutonomia";
import {
  AUTONOMIA_MAXIMA,
  corDaAutonomia,
  formatarAutonomia,
  interacoes,
  quando,
} from "@/lib/formato";
import { ehProfessor } from "@/lib/professor";
import { MINIMO_CONFIAVEL_ALUNO, carregarAluno } from "@/lib/relatorios";

/**
 * O painel de UM aluno.
 *
 * O painel da turma responde "onde a turma travou". Esta tela responde a outra
 * pergunta, que é a que aparece na reunião de pais e no conselho de classe:
 * "e este aluno aqui, com o que ele tem dificuldade?".
 *
 * Vocabulário: ver o comentário em src/app/professor/page.tsx. Aula = sessão,
 * interação = troca de mensagem, autonomia 0 a 10 = nivel_dica invertido.
 *
 * ⚠️ Esta é a tela com mais risco de ser lida como boletim, porque tem o nome de
 * uma criança no topo e um número grande embaixo. O aviso de "não é nota" fica
 * junto do número de propósito, não no pé da página.
 */

export const dynamic = "force-dynamic";

export default async function PainelDoAluno({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ serie?: string; turma?: string }>;
}) {
  if (!(await ehProfessor())) redirect("/professor/entrar");

  const { id } = await params;
  const studentId = Number(id);
  if (!Number.isInteger(studentId)) notFound();

  const aluno = await carregarAluno(studentId);
  if (!aluno) notFound();

  // Volta pro painel com o mesmo filtro de série/turma que trouxe o professor
  // até aqui — sem isso, ele reescolhe a turma a cada aluno que abre.
  const filtros = await searchParams;
  const consulta = new URLSearchParams(
    Object.entries(filtros).filter((e): e is [string, string] => typeof e[1] === "string"),
  ).toString();

  const comDificuldade = aluno.topicos.filter((t) => t.dicaMedia !== null);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <Link
        href={`/professor${consulta ? `?${consulta}` : ""}`}
        className="text-base text-stone-500 underline hover:text-stone-700"
      >
        ← voltar ao painel da turma
      </Link>

      <header className="mb-8 mt-4">
        <h1 className="text-3xl font-semibold">{aluno.aluno}</h1>
        <p className="mt-1 text-lg text-stone-600">
          {aluno.serie} {aluno.turma}
          {aluno.ultimaAtividade && <> · estudou por último em {quando(aluno.ultimaAtividade)}</>}
        </p>
      </header>

      {aluno.sessoes === 0 ? (
        <p className="rounded-xl bg-stone-100 px-4 py-6 text-center text-lg text-stone-600">
          {aluno.aluno} ainda não estudou nenhum tópico com a Lu. Na primeira
          aula, a dificuldade por tópico aparece aqui.
        </p>
      ) : (
        <>
          {/* A resposta direta à pergunta que trouxe o professor até esta tela.
              Fica antes de qualquer número: se ele só ler uma linha, é esta. */}
          {aluno.topicoMaisDificil && (
            <div className="mb-8 rounded-2xl bg-violet-50 px-6 py-5 ring-1 ring-violet-200">
              <p className="text-base font-medium uppercase tracking-wide text-violet-700">
                Maior dificuldade
              </p>
              <p className="mt-1 text-2xl font-semibold text-stone-900">
                {aluno.topicoMaisDificil.topico}
              </p>
              <p className="mt-1 text-base text-stone-700">
                Autonomia de {formatarAutonomia(aluno.topicoMaisDificil.dicaMedia)} em{" "}
                {AUTONOMIA_MAXIMA} aqui — a mais baixa entre os tópicos já estudados.
                É onde a Lu mais precisou entregar caminho.
                {!aluno.topicoMaisDificil.confiavel && (
                  <span className="text-stone-500">
                    {" "}
                    Ainda são poucas interações; trate como indício, não como
                    conclusão.
                  </span>
                )}
              </p>
            </div>
          )}

          <section className="mb-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Numero
              valor={String(aluno.sessoes)}
              rotulo={aluno.sessoes === 1 ? "aula começada" : "aulas começadas"}
            />
            <Numero valor={`${aluno.resolvidas} de ${aluno.sessoes}`} rotulo="concluídas com “Entendi!”" />
            <Numero valor={String(aluno.trocas)} rotulo="interações com a Lu" />
            <Numero
              valor={formatarAutonomia(aluno.dicaMedia)}
              rotulo={`autonomia (0 a ${AUTONOMIA_MAXIMA})`}
              cor={aluno.confiavel ? corDaAutonomia(aluno.dicaMedia) : "text-stone-400"}
            />
          </section>

          <p className="mb-10 rounded-xl bg-stone-100 px-5 py-4 text-base leading-relaxed text-stone-600">
            <strong>Autonomia não é nota.</strong> Ela mede quanto a Lu precisou
            entregar pra {aluno.aluno.split(" ")[0]} chegar na resposta — não o
            quanto {aluno.aluno.split(" ")[0]} sabe de Português. Quem pergunta
            muito e vai fundo aparece com autonomia mais baixa, e isso é sinal de
            estudo, não de desempenho ruim. Não leve este número pro diário de
            classe.
          </p>

          {comDificuldade.length > 0 && (
            <section className="mb-10">
              <GraficoAutonomia
                topicos={aluno.topicos}
                titulo={`Autonomia de ${aluno.aluno.split(" ")[0]}, por tópico`}
              />
            </section>
          )}

          {comDificuldade.length > 0 && (
            <section className="mb-10">
              <h2 className="mb-4 text-2xl font-semibold">Tópico por tópico, em número</h2>
              <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
                <table className="w-full text-base">
                  <thead className="border-b border-stone-200 text-left align-bottom text-stone-600">
                    <tr>
                      <Th>Tópico</Th>
                      <Th sub="começadas">Aulas</Th>
                      <Th sub="no total">Interações</Th>
                      <Th sub={`de 0 a ${AUTONOMIA_MAXIMA}`}>Autonomia</Th>
                      <Th sub="% das interações">Quase deu a resposta</Th>
                      <Th sub="das que começou">Concluídas</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {comDificuldade.map((t) => (
                      <tr key={t.topicId} className={t.confiavel ? "" : "text-stone-400"}>
                        <td className="px-5 py-4 font-medium text-stone-900">
                          {t.topico}
                          {!t.confiavel && (
                            <span
                              className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-sm font-normal text-stone-500"
                              title={`Menos de ${MINIMO_CONFIAVEL_ALUNO} interações classificadas — ainda é cedo pra concluir.`}
                            >
                              poucos dados
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4 tabular-nums">{t.sessoes}</td>
                        <td className="px-5 py-4 tabular-nums">{t.trocas}</td>
                        <td
                          className={`px-5 py-4 font-semibold tabular-nums ${t.confiavel ? corDaAutonomia(t.dicaMedia) : ""}`}
                        >
                          {formatarAutonomia(t.dicaMedia, 2)}
                        </td>
                        <td className="px-5 py-4 tabular-nums">
                          {t.percentualNivel3 !== null ? `${t.percentualNivel3.toFixed(0)}%` : "—"}
                        </td>
                        <td className="px-5 py-4 tabular-nums">
                          {t.resolvidas} de {t.sessoes}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="mt-3 text-base leading-relaxed text-stone-600">
                <strong>Como ler:</strong> autonomia {AUTONOMIA_MAXIMA} é chegar na
                resposta sozinho, com a Lu só perguntando; 0 é a Lu praticamente
                entregando. O tópico de autonomia mais baixa é onde vale conversar.
                Linhas em cinza têm menos de {MINIMO_CONFIAVEL_ALUNO} interações: dá
                pra desconfiar, não pra concluir.
              </p>
            </section>
          )}

          <section>
            <h2 className="mb-1 text-2xl font-semibold">As aulas deste aluno</h2>
            <p className="mb-4 text-base text-stone-600">
              O número diz onde travou. A conversa diz por quê — clique pra ler.
            </p>
            <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white">
              {aluno.conversas.map((c) => (
                <li key={c.sessionId}>
                  <Link
                    href={`/professor/conversa/${c.sessionId}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-stone-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-lg font-medium text-stone-900">{c.topico}</p>
                      <p className="text-base text-stone-600">
                        {interacoes(c.trocas, c.resolvida)}
                      </p>
                      <p className="mt-0.5 text-sm text-stone-500">{quando(c.quando)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {c.chegouNivel3 && (
                        <span className="rounded bg-rose-100 px-2.5 py-1 text-sm text-rose-800">
                          a Lu quase deu a resposta
                        </span>
                      )}
                      {c.resolvida ? (
                        <span className="rounded bg-emerald-100 px-2.5 py-1 text-sm text-emerald-800">
                          concluída
                        </span>
                      ) : (
                        <span className="rounded bg-stone-100 px-2.5 py-1 text-sm text-stone-600">
                          em aberto
                        </span>
                      )}
                      <span
                        className={`text-lg font-semibold tabular-nums ${corDaAutonomia(c.dicaMedia)}`}
                        title={`Autonomia nesta aula, de 0 a ${AUTONOMIA_MAXIMA} — 10 é chegar na resposta sozinho`}
                      >
                        {formatarAutonomia(c.dicaMedia)}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}

function Numero({
  valor,
  rotulo,
  cor = "text-stone-900",
}: {
  valor: string;
  rotulo: string;
  cor?: string;
}) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white px-5 py-4">
      <p className={`text-3xl font-semibold tabular-nums ${cor}`}>{valor}</p>
      <p className="mt-1 text-base leading-snug text-stone-600">{rotulo}</p>
    </div>
  );
}

/** Igual ao do painel da turma: rótulo em cima, unidade embaixo. */
function Th({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <th className="px-5 py-3 font-medium">
      <span className="block text-stone-800">{children}</span>
      {sub && <span className="block text-sm font-normal text-stone-500">{sub}</span>}
    </th>
  );
}
