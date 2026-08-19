import { notFound, redirect } from "next/navigation";
import Chat, { type Mensagem } from "@/components/Chat";
import { lerAluno } from "@/lib/aluno";
import { carregarHistorico, obterOuCriarSessao } from "@/lib/sessoes";
import { carregarTopico, garantirTopicoNoBanco } from "@/lib/topicos";

export default async function Estudar({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const aluno = await lerAluno();
  if (!aluno) redirect("/");

  const topico = await carregarTopico(slug);
  if (!topico) notFound();

  // Sessão só existe com banco configurado E aluno gravado. Sem isso o chat
  // roda igual, apenas sem retomar histórico e sem gravar.
  let sessionId: number | null = null;
  let historico: Mensagem[] = [];

  if (aluno.id !== null) {
    const topicId = await garantirTopicoNoBanco(topico);
    if (topicId !== null) {
      sessionId = await obterOuCriarSessao(aluno.id, topicId);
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
      historicoInicial={historico}
    />
  );
}
