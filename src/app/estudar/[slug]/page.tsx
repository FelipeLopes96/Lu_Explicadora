import { notFound, redirect } from "next/navigation";
import Chat, { type Mensagem } from "@/components/Chat";
import { lerAluno } from "@/lib/aluno";
import { bancoConfigurado } from "@/lib/db";
import { buscarSessaoAberta, carregarHistorico } from "@/lib/sessoes";
import { buscarTopicoNoBanco, carregarTopico } from "@/lib/topicos";

export default async function Estudar({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const aluno = await lerAluno();
  if (!aluno) redirect("/");

  const topico = await carregarTopico(slug);
  if (!topico) notFound();

  // Este render NÃO escreve nada — nem cria sessão, nem registra o tópico.
  //
  // Antes criava, e o `<Link>` do Next pré-renderiza esta página no servidor
  // enquanto o aluno olha a lista de tópicos: cada prefetch abria uma sessão
  // vazia, de tópico que ninguém entrou, e elas iam parar no painel do
  // professor como "aluno travado". Quem cria a sessão agora é `/api/chat`,
  // quando existe uma troca de verdade pra gravar.
  //
  // `sessionId` null aqui só quer dizer "ainda não tem conversa neste tópico" —
  // não quer dizer que não vai ser gravada. Quem responde por isso é `gravando`.
  const gravando = bancoConfigurado && aluno.id !== null;
  let sessionId: number | null = null;
  let historico: Mensagem[] = [];

  if (aluno.id !== null) {
    const topicId = await buscarTopicoNoBanco(topico.slug);
    if (topicId !== null) {
      sessionId = await buscarSessaoAberta(aluno.id, topicId);
    }
  }

  if (sessionId !== null) {
    // Remonta a conversa: cada linha do banco vira até duas bolhas na tela.
    historico = (await carregarHistorico(sessionId)).flatMap((troca, i): Mensagem[] => [
      ...(troca.mensagem_aluno
        ? [{ id: `h${i}u`, role: "user" as const, content: troca.mensagem_aluno }]
        : []),
      {
        id: `h${i}a`,
        role: "assistant" as const,
        content: troca.resposta_ia,
        nivel: troca.nivel_dica,
      },
    ]);
  }

  return (
    <Chat
      topicSlug={topico.slug}
      topicNome={topico.nome}
      sessionId={sessionId}
      gravando={gravando}
      historicoInicial={historico}
    />
  );
}
