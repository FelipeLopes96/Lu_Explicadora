import Anthropic from "@anthropic-ai/sdk";
import { GATILHO_ABERTURA, montarSystemPrompt } from "@/lib/prompt";
import { lerAluno } from "@/lib/aluno";
import { carregarTopico, garantirTopicoNoBanco } from "@/lib/topicos";
import { gravarTroca, obterOuCriarSessao, sessaoDoAluno } from "@/lib/sessoes";

// Precisa de Node (lemos o markdown do tópico do disco), não Edge.
export const runtime = "nodejs";
export const maxDuration = 60;

const client = new Anthropic();

type MensagemCliente = { role: "user" | "assistant"; content: string; nivel?: number | null };

/**
 * A Lu emite `[NIVEL:n]` na PRIMEIRA linha da resposta (prefixo é bem mais
 * confiável que sufixo — o sufixo compete com "terminar numa pergunta").
 * Seguramos o stream até fechar essa primeira linha, tiramos o marcador, e daí
 * pra frente repassamos os deltas direto. Se a primeira linha não for um
 * marcador, ela é conteúdo normal e o nível fica null.
 */
const MARCADOR_NIVEL = /^\s*\[\s*NIVEL\s*:\s*([0-3])\s*\]\s*$/i;

/** Vai pro banco quando a troca não produziu resposta. O professor precisa ver
 *  que o aluno escreveu e ficou sem retorno — some do registro é pior. */
const SEM_RESPOSTA = "⚠️ A Lu não conseguiu responder a esta mensagem.";

/**
 * Qual sessão grava esta troca. Null = não grava (sem banco, ou aluno sem id).
 *
 * O `sessionId` mandado pelo cliente é tratado como palpite: só é aceito se for
 * mesmo do aluno logado e ainda estiver aberta. Isso poupa uma ida ao banco no
 * caminho comum sem confiar no cliente.
 */
async function resolverSessao(
  studentId: number | null,
  topico: { slug: string; nome: string; ordem: number; resumo: string },
  palpite: number | null,
): Promise<number | null> {
  if (studentId === null) return null;

  if (palpite !== null && (await sessaoDoAluno(palpite, studentId))) return palpite;

  const topicId = await garantirTopicoNoBanco(topico);
  if (topicId === null) return null;

  return obterOuCriarSessao(studentId, topicId);
}

export async function POST(req: Request) {
  let messages: MensagemCliente[];
  let topicSlug: string;
  let sessionIdCliente: number | null;

  try {
    const body = await req.json();
    messages = body.messages;
    topicSlug = body.topicSlug;
    sessionIdCliente = typeof body.sessionId === "number" ? body.sessionId : null;
    if (!Array.isArray(messages) || typeof topicSlug !== "string") {
      return Response.json({ erro: "body inválido" }, { status: 400 });
    }
  } catch {
    return Response.json({ erro: "body inválido" }, { status: 400 });
  }

  const topico = await carregarTopico(topicSlug);
  if (!topico) return Response.json({ erro: "tópico não encontrado" }, { status: 404 });

  // A sessão é resolvida AQUI, não no render da página. Duas razões:
  //
  // 1. O `<Link>` do Next pré-renderiza `/estudar/[slug]` no servidor. Criar
  //    sessão durante o render fazia o prefetch abrir sessões vazias.
  // 2. O `sessionId` vinha do cliente e era usado sem conferir o dono — dava
  //    pra injetar troca na conversa de um colega chutando o número. Agora ele
  //    é só uma dica: vale se for do aluno logado e ainda estiver aberta.
  const aluno = await lerAluno();
  const sessionId = await resolverSessao(aluno?.id ?? null, topico, sessionIdCliente);

  const system = montarSystemPrompt(topico.nome, topico.conteudo);

  // A última fala do aluno é o que vamos gravar junto da resposta. Null na
  // abertura, quando a Lu fala primeiro.
  const ultima = messages[messages.length - 1];
  const mensagemAluno = ultima?.role === "user" ? ultima.content : null;

  // A API exige que o primeiro turno seja do usuário. Reinjetamos o gatilho de
  // abertura no servidor a cada requisição, então: (a) o cliente nunca precisa
  // conhecê-lo, (b) o prefixo da conversa fica byte-a-byte idêntico entre
  // requisições, o que preserva o cache. Lista vazia = pedido de abertura.
  //
  // Também reinjetamos o `[NIVEL:n]` nas falas passadas da Lu. Sem isso ela relê
  // o próprio histórico já limpo, conclui que o marcador é opcional, e para de
  // emitir depois de alguns turnos — foi exatamente o que aconteceu em teste.
  const turnos = [
    { role: "user" as const, content: GATILHO_ABERTURA },
    ...messages.map((m) => ({
      role: m.role,
      content:
        m.role === "assistant" && m.nivel != null
          ? `[NIVEL:${m.nivel}]\n\n${m.content}`
          : m.content,
    })),
  ];

  const encoder = new TextEncoder();

  const body = new ReadableStream({
    async start(controller) {
      let fechado = false;

      /**
       * Emitir NUNCA derruba a requisição. Se o aluno fechou a aba no meio da
       * resposta, o `enqueue` estoura — e antes isso caía no catch e a troca
       * inteira era descartada. Agora só paramos de emitir; o que já foi gerado
       * ainda é gravado.
       */
      const enviar = (obj: unknown) => {
        if (fechado) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
        } catch {
          fechado = true;
        }
      };

      const fechar = () => {
        if (fechado) return;
        fechado = true;
        try {
          controller.close();
        } catch {
          /* já fechado do outro lado */
        }
      };

      let nivel: number | null = null;
      // Texto limpo acumulado — é o que vai pro banco.
      let respostaLimpa = "";
      let gravado = false;

      /**
       * Grava a troca. Idempotente e chamada em TODOS os caminhos de saída —
       * sucesso, recusa, erro da API e aluno que fechou a aba. O caminho de
       * erro não gravava nada antes, então a mensagem que a criança escreveu
       * sumia junto com a resposta que não veio.
       */
      const persistir = async (): Promise<void> => {
        if (gravado || sessionId === null) return;
        gravado = true;

        const texto = respostaLimpa.trim();
        // Abertura que não produziu nada: não houve troca pra registrar.
        if (!texto && mensagemAluno === null) return;

        await gravarTroca(sessionId, {
          mensagem_aluno: mensagemAluno,
          resposta_ia: texto || SEM_RESPOSTA,
          nivel_dica: nivel,
        });
      };

      try {
        const stream = client.messages.stream({
          model: "claude-opus-5",
          max_tokens: 8000,
          // O prompt pedagógico + o conteúdo do tópico são idênticos a cada
          // requisição — cachear derruba muito o custo por mensagem.
          system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
          thinking: { type: "adaptive" },
          // Knob principal de latência x qualidade. Suba pra "high" se a Lu
          // estiver entregando resposta sem perceber; desça pra "low" se a
          // espera estiver longa demais pro aluno.
          output_config: { effort: "medium" },
          messages: turnos,
        });

        let cabecalhoResolvido = false;
        // Enquanto o cabeçalho não fecha, `pendente` segura o texto sem enviar.
        let pendente = "";

        const emitir = (texto: string) => {
          if (!texto) return;
          respostaLimpa += texto;
          enviar({ t: "delta", v: texto });
        };

        /** Tenta fechar a primeira linha. Retorna o texto liberado pro aluno. */
        const resolverCabecalho = (fimDoStream: boolean): string | null => {
          const quebra = pendente.indexOf("\n");
          if (quebra === -1 && !fimDoStream) return null; // ainda buffering

          const primeiraLinha = quebra === -1 ? pendente : pendente.slice(0, quebra);
          const match = primeiraLinha.match(MARCADOR_NIVEL);
          cabecalhoResolvido = true;

          if (!match) return pendente; // não era marcador: é conteúdo mesmo

          nivel = Number(match[1]);
          enviar({ t: "nivel", v: nivel });
          return quebra === -1 ? "" : pendente.slice(quebra + 1).replace(/^\n+/, "");
        };

        for await (const event of stream) {
          if (event.type !== "content_block_delta" || event.delta.type !== "text_delta") continue;

          if (cabecalhoResolvido) {
            emitir(event.delta.text);
            continue;
          }

          pendente += event.delta.text;
          const liberado = resolverCabecalho(false);
          if (liberado !== null) {
            pendente = "";
            emitir(liberado);
          }
        }

        // Resposta de uma linha só: o cabeçalho nunca fechou por quebra de linha.
        if (!cabecalhoResolvido) emitir(resolverCabecalho(true) ?? "");

        const final = await stream.finalMessage();

        if (final.stop_reason === "refusal") {
          await persistir();
          enviar({ t: "erro", v: "A Lu não pôde responder a essa mensagem. Tenta reformular?" });
          fechar();
          return;
        }

        // Grava ANTES de fechar. O stream já entregou o texto todo, então o
        // aluno não espera pra LER nada — espera só o campo destravar. Ver a
        // justificativa completa em `gravarTroca`.
        await persistir();

        // O `sessionId` volta pro cliente: na primeira mensagem a sessão ainda
        // não existia quando a página renderizou, e é este id que o botão
        // "Entendi" usa pra fechar a aula.
        enviar({
          t: "fim",
          nivel,
          truncado: final.stop_reason === "max_tokens",
          sessionId,
        });
        fechar();
      } catch (err) {
        console.error("[chat] erro na chamada à Anthropic:", err);
        // Grava o que deu tempo de gerar. Se não deu nada, fica registrada a
        // mensagem do aluno com o aviso de que ficou sem resposta.
        await persistir();
        enviar({ t: "erro", v: "Deu um problema na conexão com a Lu. Tenta de novo em instantes." });
        fechar();
      }
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
