import { db } from "./db";

export type TrocaGravada = {
  mensagem_aluno: string | null;
  resposta_ia: string;
  nivel_dica: number | null;
};

/**
 * A sessão aberta do aluno naquele tópico, se existir. NÃO cria nada.
 *
 * Separada de `obterOuCriarSessao` de propósito: a página `/estudar/[slug]`
 * precisa só ler. Ela criava a sessão durante o render, e o `<Link>` do Next
 * pré-renderiza essa página no servidor quando o aluno está na lista de
 * tópicos — o que enchia o painel do professor de sessões abertas com zero
 * trocas, de tópicos que ninguém abriu. Render agora não escreve nada; quem
 * cria é `/api/chat`, quando existe mensagem de verdade pra gravar.
 */
export async function buscarSessaoAberta(
  studentId: number,
  topicId: number,
): Promise<number | null> {
  const supabase = db();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("sessions")
    .select("id")
    .eq("student_id", studentId)
    .eq("topic_id", topicId)
    .eq("resolved", false)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // O erro era descartado aqui. Falha de rede virava "não tem sessão aberta",
  // e o aluno começava a conversa do zero sem ninguém ficar sabendo.
  if (error) {
    console.error("[sessoes] falha ao buscar sessão aberta:", error.message);
    return null;
  }
  return data?.id ?? null;
}

/** Confere que a sessão é deste aluno e ainda está aberta. */
export async function sessaoDoAluno(sessionId: number, studentId: number): Promise<boolean> {
  const supabase = db();
  if (!supabase) return false;

  const { data } = await supabase
    .from("sessions")
    .select("id")
    .eq("id", sessionId)
    .eq("student_id", studentId)
    .eq("resolved", false)
    .maybeSingle();

  return data !== null;
}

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

  const aberta = await buscarSessaoAberta(studentId, topicId);
  if (aberta !== null) return aberta;

  const { data, error } = await supabase
    .from("sessions")
    .insert({ student_id: studentId, topic_id: topicId })
    .select("id")
    .single();

  if (error) {
    // Corrida: outra requisição do mesmo aluno criou a sessão entre o SELECT
    // acima e este INSERT, e o índice `sessions_abertas_uniq` barrou a segunda.
    // Isso não é falha — é o índice fazendo o trabalho dele. Reaproveita a que
    // ganhou, em vez de devolver null e deixar a troca sem onde ser gravada.
    const daCorrida = await buscarSessaoAberta(studentId, topicId);
    if (daCorrida !== null) return daCorrida;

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
 * Grava uma troca. Devolve true se gravou.
 *
 * Chamado ANTES de fechar o stream — e isso é uma reversão consciente. A versão
 * anterior gravava depois do `controller.close()`, com o comentário "telemetria
 * nunca atrasa a aula". O efeito real foi perder trocas: promessa solta depois
 * que a resposta HTTP acabou não tem quem a espere, e num serverless o processo
 * pode ser congelado antes do insert chegar ao banco. Uma sessão do piloto ficou
 * sem a fala de abertura por causa disso.
 *
 * O custo da inversão é o aluno esperar o insert (~100ms) antes do campo de
 * texto destravar, depois de já ter lido a resposta inteira. É barato perto de
 * perder a aula dele.
 *
 * Uma tentativa de repetição porque a falha típica aqui é blip de rede, e a
 * segunda quase sempre passa. Falha nas duas é logada e engolida: sem banco a
 * aula continua, que é a mesma degradação do resto do app.
 */
export async function gravarTroca(sessionId: number, troca: TrocaGravada): Promise<boolean> {
  const supabase = db();
  if (!supabase) return false;

  const linha = {
    session_id: sessionId,
    mensagem_aluno: troca.mensagem_aluno,
    resposta_ia: troca.resposta_ia,
    nivel_dica: troca.nivel_dica,
  };

  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    const { error } = await supabase.from("interactions").insert(linha);
    if (!error) return true;

    console.error(
      `[sessoes] falha ao gravar troca (tentativa ${tentativa}/2):`,
      error.message,
    );
  }
  return false;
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
