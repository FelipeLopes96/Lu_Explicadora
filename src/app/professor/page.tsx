import Link from "next/link";
import { redirect } from "next/navigation";
import GraficoAutonomia from "@/components/GraficoAutonomia";
import { bancoConfigurado } from "@/lib/db";
import {
  AUTONOMIA_MAXIMA,
  corDaAutonomia,
  formatarAutonomia,
  interacoes,
  quando,
} from "@/lib/formato";
import { professorAtual } from "@/lib/professor";
import {
  type Filtro,
  MINIMO_CONFIAVEL,
  alunosTravados,
  dificuldadePorTopico,
  listarAlunos,
  listarSeriesETurmas,
  sessoesRecentes,
} from "@/lib/relatorios";

/**
 * VOCABULÁRIO DESTE PAINEL — vale pra todas as telas de /professor.
 *
 * O painel é aberto por professor de Português, não por analista de dados, e às
 * vezes uma vez por mês. Cada termo abaixo substitui um que vinha do banco e só
 * fazia sentido pra quem escreveu o schema:
 *
 *   aula                    uma sessão: um aluno estudando um tópico
 *   interação               uma troca de mensagem (era "troca")
 *   autonomia (0 a 10)      quanto o aluno chegou sozinho (era "nivel_dica", 0 a 3)
 *   "quase deu a resposta"  nível 3 (era "% nível 3")
 *
 * A autonomia é INVERTIDA em relação ao que está no banco e não se chama "nota"
 * — as duas coisas são deliberadas, e o motivo está em src/lib/formato.ts. Leia
 * antes de mexer nela.
 *
 * Se você for adicionar uma métrica aqui, escreva o rótulo como você diria em
 * voz alta na sala dos professores. "% nível 3" não passa nesse teste.
 */

export const dynamic = "force-dynamic";

export default async function Painel({
  searchParams,
}: {
  searchParams: Promise<{ serie?: string; turma?: string }>;
}) {
  const professor = await professorAtual();
  if (!professor) redirect("/professor/entrar");

  const params = await searchParams;
  const filtro: Filtro = {
    serie: params.serie && params.serie !== "todas" ? params.serie : undefined,
    turma: params.turma && params.turma !== "todas" ? params.turma : undefined,
  };

  const [{ series, turmas }, topicos, travados, alunos, sessoes] = await Promise.all([
    listarSeriesETurmas(),
    dificuldadePorTopico(filtro),
    alunosTravados(filtro),
    listarAlunos(filtro),
    sessoesRecentes(filtro),
  ]);

  const semDados = topicos.length === 0;
  const consulta = new URLSearchParams(
    Object.entries(filtro).filter((e): e is [string, string] => typeof e[1] === "string"),
  ).toString();

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Painel do professor</h1>
          <p className="mt-1 text-lg text-stone-600">
            Onde a turma travou — e em quem olhar primeiro.
          </p>
        </div>
        <div className="flex items-center gap-4 text-base">
          <span className="text-stone-500">{professor.nome}</span>
          <form action="/api/professor/sair" method="post">
            <button className="text-stone-500 underline hover:text-stone-700">Sair</button>
          </form>
        </div>
      </header>

      {!bancoConfigurado && (
        <p className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900">
          Banco não configurado — não há o que mostrar. Preencha as variáveis do
          Supabase no <code>.env.local</code>.
        </p>
      )}

      {(series.length > 0 || turmas.length > 0) && (
        <div className="mb-8 flex flex-col gap-3">
          {series.length > 0 && (
            <Filtros
              rotulo="Série"
              chave="serie"
              opcoes={series}
              atual={filtro.serie}
              outro={filtro.turma ? { chave: "turma", valor: filtro.turma } : undefined}
            />
          )}
          {turmas.length > 0 && (
            <Filtros
              rotulo="Turma"
              chave="turma"
              opcoes={turmas}
              atual={filtro.turma}
              outro={filtro.serie ? { chave: "serie", valor: filtro.serie } : undefined}
            />
          )}
        </div>
      )}

      {semDados ? (
        <p className="rounded-xl bg-stone-100 px-4 py-6 text-center text-lg text-stone-600">
          Nenhuma aula registrada ainda
          {filtro.serie || filtro.turma ? " com esse filtro" : ""}. Assim que um
          aluno estudar com a Lu, os números aparecem aqui.
        </p>
      ) : (
        <>
          <section className="mb-12">
            <GraficoAutonomia topicos={topicos} />
          </section>

          <section className="mb-12">
            <h2 className="mb-1 text-2xl font-semibold">Quem está travado agora</h2>
            <p className="mb-4 text-base text-stone-600">
              Só aulas que continuam abertas. Quem clicou em &ldquo;Entendi! Concluir
              aula&rdquo; sai daqui, mesmo que tenha penado no meio do caminho.
            </p>

            {travados.length === 0 ? (
              <p className="rounded-xl bg-emerald-50 px-4 py-4 text-base text-emerald-900">
                Ninguém travado no momento — nenhuma aula aberta teve ajuda demais
                da Lu nem ficou longa sem concluir.
              </p>
            ) : (
              <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white">
                {travados.map((t) => (
                  <li key={t.sessionId}>
                    <Link
                      href={`/professor/conversa/${t.sessionId}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-stone-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-lg font-medium text-stone-900">
                          {t.aluno} <span className="font-normal text-stone-500">· {t.turma}</span>
                        </p>
                        <p className="text-base text-stone-600">{t.topico}</p>
                        <p className="mt-0.5 text-base text-rose-700">{t.motivo}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-5 text-base">
                        {/* Só o número, sem "ainda sem concluir": a seção inteira
                            é de aulas abertas, e o motivo ao lado já repete isso
                            quando a contagem é o que disparou a linha. */}
                        <span className="text-stone-500">{t.trocas} interações</span>
                        <span className="text-right">
                          <span
                            className={`block text-xl font-semibold tabular-nums ${corDaAutonomia(t.dicaMedia)}`}
                          >
                            {formatarAutonomia(t.dicaMedia)}
                          </span>
                          <span className="block text-sm text-stone-500">
                            autonomia (0 a {AUTONOMIA_MAXIMA})
                          </span>
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Aluno por aluno. A lista acima é o alarme do momento; esta é o
              histórico — todo aluno aparece, inclusive quem concluiu depois de
              penar e quem nunca abriu o app. */}
          <section className="mb-12">
            <h2 className="mb-1 text-2xl font-semibold">Aluno por aluno</h2>
            {/* Sem "dele"/"dela": a lista tem a turma inteira e o painel não tem
                como saber o gênero de ninguém — só o nome, que não serve pra
                isso. Escrito sem pronome, acerta com todo mundo. */}
            <p className="mb-4 text-base text-stone-600">
              Cada aluno com o tópico em que mais penou. Clique no nome pra abrir
              o painel individual, tópico por tópico.
            </p>

            <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white">
              {alunos.map((a) => (
                <li key={a.studentId}>
                  <Link
                    href={`/professor/aluno/${a.studentId}${consulta ? `?${consulta}` : ""}`}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition hover:bg-stone-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-lg font-medium text-stone-900">
                        {a.aluno}{" "}
                        <span className="font-normal text-stone-500">
                          · {a.serie} {a.turma}
                        </span>
                      </p>

                      {a.sessoes === 0 ? (
                        <p className="text-base text-stone-500">
                          Ainda não estudou com a Lu.
                        </p>
                      ) : (
                        <>
                          <p className="text-base text-stone-600">
                            Onde penou mais:{" "}
                            <strong className="font-medium text-stone-900">
                              {a.topicoMaisDificil?.topico ?? "—"}
                            </strong>
                            {a.topicoMaisDificil && !a.topicoMaisDificil.confiavel && (
                              <span className="text-stone-500"> (poucas aulas ainda)</span>
                            )}
                          </p>
                          <p className="mt-0.5 text-base text-stone-500">
                            {a.sessoes} {a.sessoes === 1 ? "aula" : "aulas"} ·{" "}
                            {a.resolvidas} concluída{a.resolvidas === 1 ? "" : "s"}
                            {a.abertas > 0 && (
                              <span className="text-amber-700">
                                {" "}
                                · {a.abertas} em aberto
                              </span>
                            )}
                          </p>
                        </>
                      )}
                    </div>

                    {a.sessoes > 0 && (
                      <div className="shrink-0 text-right">
                        <span
                          className={`block text-2xl font-semibold tabular-nums ${
                            a.confiavel ? corDaAutonomia(a.dicaMedia) : "text-stone-400"
                          }`}
                        >
                          {formatarAutonomia(a.dicaMedia)}
                        </span>
                        <span className="block text-sm text-stone-500">
                          autonomia (0 a {AUTONOMIA_MAXIMA})
                        </span>
                      </div>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="mb-12">
            <h2 className="mb-4 text-2xl font-semibold">Tópico por tópico, em número</h2>
            <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
              <table className="w-full text-base">
                <thead className="border-b border-stone-200 text-left align-bottom text-stone-600">
                  <tr>
                    <Th>Tópico</Th>
                    <Th sub="que estudaram">Alunos</Th>
                    <Th sub="no total">Interações</Th>
                    <Th sub={`de 0 a ${AUTONOMIA_MAXIMA} — 10 é chegar sozinho`}>Autonomia</Th>
                    <Th sub="% das interações">Quase deu a resposta</Th>
                    <Th sub="quanto tempo até destravar">Interações por aula</Th>
                    <Th sub="das que começaram">Aulas concluídas</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {topicos.map((t) => (
                    <tr key={t.topicId} className={t.confiavel ? "" : "text-stone-400"}>
                      <td className="px-5 py-4 font-medium text-stone-900">
                        {t.topico}
                        {!t.confiavel && (
                          <span
                            className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-sm font-normal text-stone-500"
                            title={`Menos de ${MINIMO_CONFIAVEL} interações classificadas — a média ainda é ruído.`}
                          >
                            poucos dados
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 tabular-nums">{t.alunos}</td>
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
                        {t.trocasPorSessao?.toFixed(1) ?? "—"}
                      </td>
                      <td className="px-5 py-4 tabular-nums">
                        {t.resolvidas} de {t.sessoes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="mt-3 max-w-3xl text-base leading-relaxed text-stone-600">
              <strong>Como ler:</strong> a autonomia vai de 0 a {AUTONOMIA_MAXIMA}.
              10 é o aluno chegando na resposta sozinho, com a Lu só perguntando;
              0 é a Lu praticamente entregando. Autonomia baixa e muitos
              &ldquo;quase deu a resposta&rdquo; no mesmo tópico = a turma travou de
              verdade ali. Linhas em cinza têm menos de {MINIMO_CONFIAVEL} interações
              — a média ainda é ruído, não conclua nada delas.
            </p>
            {/* Este aviso não é decorativo. O número parece nota e vai ser lido
                como nota se ninguém disser o contrário — e aí premia quem
                interage menos, que é o oposto do que a Lu existe pra fazer. */}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-stone-500">
              <strong>Não é nota do aluno.</strong> Mede quanto a Lu precisou
              entregar, não o quanto o aluno sabe. Quem pergunta muito e se envolve
              fundo aparece com autonomia mais baixa — e isso é bom sinal de estudo,
              não de desempenho ruim.
            </p>
          </section>

          <section>
            <h2 className="mb-1 text-2xl font-semibold">Aulas recentes</h2>
            <p className="mb-4 text-base text-stone-600">
              O número diz onde travou. A conversa diz por quê — clique pra ler.
            </p>
            <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white">
              {sessoes.map((s) => (
                <li key={s.sessionId}>
                  <Link
                    href={`/professor/conversa/${s.sessionId}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-stone-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-lg font-medium text-stone-900">
                        {s.aluno} <span className="font-normal text-stone-500">· {s.turma}</span>
                      </p>
                      <p className="text-base text-stone-600">
                        {s.topico} · {interacoes(s.trocas, s.resolvida)}
                      </p>
                      <p className="mt-0.5 text-sm text-stone-500">{quando(s.quando)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {s.chegouNivel3 && (
                        <span className="rounded bg-rose-100 px-2.5 py-1 text-sm text-rose-800">
                          a Lu quase deu a resposta
                        </span>
                      )}
                      {s.resolvida ? (
                        <span className="rounded bg-emerald-100 px-2.5 py-1 text-sm text-emerald-800">
                          concluída
                        </span>
                      ) : (
                        <span className="rounded bg-stone-100 px-2.5 py-1 text-sm text-stone-600">
                          em aberto
                        </span>
                      )}
                      <span
                        className={`text-lg font-semibold tabular-nums ${corDaAutonomia(s.dicaMedia)}`}
                        title={`Autonomia nesta aula, de 0 a ${AUTONOMIA_MAXIMA} — 10 é chegar na resposta sozinho`}
                      >
                        {formatarAutonomia(s.dicaMedia)}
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

/** Cabeçalho de coluna com uma segunda linha explicando a unidade. O rótulo
 *  sozinho ("Interações") não diz "no total" nem "por aula" — a subida vem daí. */
function Th({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <th className="px-5 py-3 font-medium">
      <span className="block text-stone-800">{children}</span>
      {sub && <span className="block text-sm font-normal text-stone-500">{sub}</span>}
    </th>
  );
}

/** Uma linha de filtro. `outro` preserva a outra dimensão ao trocar esta —
 *  sem isso, escolher a turma limparia a série já selecionada. */
function Filtros({
  rotulo,
  chave,
  opcoes,
  atual,
  outro,
}: {
  rotulo: string;
  chave: "serie" | "turma";
  opcoes: string[];
  atual: string | undefined;
  outro?: { chave: string; valor: string };
}) {
  function href(valor?: string): string {
    const p = new URLSearchParams();
    if (outro) p.set(outro.chave, outro.valor);
    if (valor) p.set(chave, valor);
    const q = p.toString();
    return q ? `/professor?${q}` : "/professor";
  }

  return (
    <nav className="flex flex-wrap items-center gap-2">
      <span className="w-16 shrink-0 text-base text-stone-500">{rotulo}</span>
      <Chip href={href()} ativo={!atual}>
        Todas
      </Chip>
      {opcoes.map((o) => (
        <Chip key={o} href={href(o)} ativo={atual === o}>
          {o}
        </Chip>
      ))}
    </nav>
  );
}

function Chip({
  href,
  ativo,
  children,
}: {
  href: string;
  ativo: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`rounded-full px-4 py-2 text-base transition ${
        ativo
          ? "bg-stone-800 text-white"
          : "border border-stone-300 text-stone-700 hover:border-stone-500"
      }`}
    >
      {children}
    </Link>
  );
}
