import { db } from "./db";

export type TrocaGravada = {
  mensagem_aluno: string | null;
  resposta_ia: string;
  nivel_dica: number | null;
};

/**
 * Reaproveita a sessão aberta do aluno naquele tópico, ou cria uma nova.
 *
 * Reaproveitar é o que permite o aluno fechar a aba (ou o notebook descarregar)
 * e voltar de onde parou. O índice único parcial em `sessions` garante que só
 * exista uma sessão não-resolvida por aluno+tópico.
 */
export async function obterOuCriarSessao(
  studentId: number,
  topicId: number,
): Promise<number | null> {
  const supabase = db();
  if (!supabase) return null;

  const { data: aberta } = await supabase
    .from("sessions")
    .select("id")
    .eq("student_id", studentId)
    .eq("topic_id", topicId)
    .eq("resolved", false)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (aberta) return aberta.id;

  const { data, error } = await supabase
    .from("sessions")
    .insert({ student_id: studentId, topic_id: topicId })
    .select("id")
    .single();

  if (error) {
    console.error("[sessoes] falha ao criar sessão:", error.message);
    return null;
  }
  return data.id;
}

/** Histórico da sessão, pra remontar a conversa quando o aluno volta. */
export async function carregarHistorico(sessionId: number): Promise<TrocaGravada[]> {
  const supabase = db();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("interactions")
    .select("mensagem_aluno, resposta_ia, nivel_dica")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[sessoes] falha ao carregar histórico:", error.message);
    return [];
  }
  return data ?? [];
}

/**
 * Grava uma troca. Chamado depois que o stream termina, então nunca segura a
 * resposta do aluno. Falha de gravação é logada e engolida de propósito: perder
 * uma linha de telemetria é melhor que quebrar a aula.
 */
export async function gravarTroca(sessionId: number, troca: TrocaGravada): Promise<void> {
  const supabase = db();
  if (!supabase) return;

  const { error } = await supabase.from("interactions").insert({
    session_id: sessionId,
    mensagem_aluno: troca.mensagem_aluno,
    resposta_ia: troca.resposta_ia,
    nivel_dica: troca.nivel_dica,
  });

  if (error) console.error("[sessoes] falha ao gravar troca:", error.message);
}

/** Aluno declarou que entendeu. Fecha a sessão e libera uma nova no futuro. */
export async function marcarResolvida(sessionId: number): Promise<void> {
  const supabase = db();
  if (!supabase) return;

  const { error } = await supabase
    .from("sessions")
    .update({ resolved: true })
    .eq("id", sessionId);

  if (error) console.error("[sessoes] falha ao resolver sessão:", error.message);
}
