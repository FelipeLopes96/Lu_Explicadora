"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Papel = "user" | "assistant";

export type Mensagem = {
  id: string;
  role: Papel;
  content: string;
  /** 0 a 3, preenchido quando a resposta da Lu termina. */
  nivel?: number | null;
  erro?: boolean;
};

const CORES_NIVEL = [
  "bg-emerald-100 text-emerald-800",
  "bg-sky-100 text-sky-800",
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-800",
];

const ROTULOS_NIVEL = [
  "não precisou de dica",
  "dica leve",
  "dica forte",
  "quase deu a resposta",
];

/**
 * Posições das estrelinhas da comemoração, em % da tela.
 *
 * Fixas e não sorteadas de propósito: `Math.random()` aqui só renderiza depois
 * do clique, mas uma lista fixa é reproduzível — se a animação ficar torta, dá
 * pra ajustar olhando o número, não rodando de novo até cair igual.
 */
const ESTRELAS = [
  { x: 12, y: 22, tamanho: 26, atraso: 0 },
  { x: 26, y: 62, tamanho: 18, atraso: 0.18 },
  { x: 38, y: 14, tamanho: 32, atraso: 0.08 },
  { x: 47, y: 76, tamanho: 22, atraso: 0.32 },
  { x: 58, y: 30, tamanho: 28, atraso: 0.12 },
  { x: 68, y: 66, tamanho: 20, atraso: 0.26 },
  { x: 76, y: 20, tamanho: 30, atraso: 0.04 },
  { x: 86, y: 52, tamanho: 24, atraso: 0.22 },
  { x: 18, y: 44, tamanho: 20, atraso: 0.36 },
  { x: 92, y: 34, tamanho: 18, atraso: 0.3 },
  { x: 33, y: 88, tamanho: 24, atraso: 0.16 },
  { x: 63, y: 88, tamanho: 20, atraso: 0.4 },
];

/** Quanto a comemoração fica na tela antes de levar o aluno pros tópicos. */
const DURACAO_COMEMORACAO = 1600;

type Props = {
  topicSlug: string;
  topicNome: string;
  /** Sessão já aberta neste tópico, ou null se a conversa ainda não começou. */
  sessionId: number | null;
  /** Se esta aula vai pro banco. Independente de já existir sessão ou não. */
  gravando: boolean;
  historicoInicial: Mensagem[];
};

export default function Chat({
  topicSlug,
  topicNome,
  sessionId: sessionIdInicial,
  gravando,
  historicoInicial,
}: Props) {
  const router = useRouter();
  const [mensagens, setMensagens] = useState<Mensagem[]>(historicoInicial);
  /**
   * A sessão passou a ser criada pelo servidor na primeira mensagem (o render
   * da página não escreve mais nada — ver o comentário lá). Então numa conversa
   * nova isto começa null e chega junto do evento `fim`.
   */
  const [sessionId, setSessionId] = useState<number | null>(sessionIdInicial);
  const [rascunho, setRascunho] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [modoTeste, setModoTeste] = useState(false);
  const [encerrando, setEncerrando] = useState(false);
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const aberturaPedida = useRef(false);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensagens]);

  // Abertura: só se a conversa está começando do zero. Se o aluno voltou pra
  // uma sessão que já tinha histórico, ele retoma de onde parou.
  useEffect(() => {
    if (aberturaPedida.current || historicoInicial.length > 0) return;
    aberturaPedida.current = true;
    void chamarLu([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function chamarLu(historico: Mensagem[]) {
    const idResposta = crypto.randomUUID();
    setMensagens([...historico, { id: idResposta, role: "assistant", content: "" }]);
    setCarregando(true);

    const atualizar = (patch: Partial<Mensagem>, append?: string) =>
      setMensagens((atuais) =>
        atuais.map((m) =>
          m.id === idResposta
            ? { ...m, ...patch, content: append ? m.content + append : (patch.content ?? m.content) }
            : m,
        ),
      );

    try {
      const resposta = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topicSlug,
          sessionId,
          // O `nivel` volta pro servidor: ele reinjeta o marcador no histórico
          // pra Lu não desaprender o formato ao longo da conversa.
          messages: historico
            .filter((m) => !m.erro)
            .map((m) => ({ role: m.role, content: m.content, nivel: m.nivel })),
        }),
      });

      if (!resposta.ok || !resposta.body) throw new Error(`HTTP ${resposta.status}`);

      const leitor = resposta.body.getReader();
      const decoder = new TextDecoder();
      let sobra = "";

      while (true) {
        const { done, value } = await leitor.read();
        if (done) break;
        sobra += decoder.decode(value, { stream: true });

        // NDJSON: uma linha = um evento. A última pode estar incompleta.
        const linhas = sobra.split("\n");
        sobra = linhas.pop() ?? "";

        for (const linha of linhas) {
          if (!linha.trim()) continue;
          const evento = JSON.parse(linha);
          if (evento.t === "delta") atualizar({}, evento.v);
          else if (evento.t === "nivel") atualizar({ nivel: evento.v });
          else if (evento.t === "fim") {
            atualizar({ nivel: evento.nivel });
            if (typeof evento.sessionId === "number") setSessionId(evento.sessionId);
          } else if (evento.t === "erro") atualizar({ content: evento.v, erro: true });
        }
      }
    } catch (err) {
      console.error(err);
      atualizar({ content: "Não consegui falar com a Lu agora. Tenta de novo?", erro: true });
    } finally {
      setCarregando(false);
      inputRef.current?.focus();
    }
  }

  function enviar() {
    const texto = rascunho.trim();
    if (!texto || carregando) return;
    setRascunho("");
    void chamarLu([...mensagens, { id: crypto.randomUUID(), role: "user", content: texto }]);
  }

  /**
   * Fecha a aula. A próxima visita a este tópico começa do zero.
   *
   * A comemoração aparece ANTES da resposta do servidor, e não depois: o aluno
   * clicou porque entendeu, e essa é a única hora em que o app pode dizer "boa".
   * Fazer ele esperar o POST pra ver isso transformaria a recompensa em latência.
   * Se o POST falhar, ele volta pros tópicos de qualquer forma — perder a
   * marcação de concluída é menos ruim que travar a criança na tela.
   */
  async function encerrar() {
    if (encerrando) return;
    setEncerrando(true);

    const gravou =
      sessionId === null
        ? Promise.resolve()
        : fetch("/api/sessoes/resolver", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId }),
          }).catch((err) => {
            console.error(err);
          });

    // Espera as duas coisas: a animação inteira e a gravação. Na prática o POST
    // termina bem antes dos 1,6s, então quem manda no tempo é a animação.
    await Promise.all([gravou, new Promise((r) => setTimeout(r, DURACAO_COMEMORACAO))]);

    router.push("/topicos");
    router.refresh();
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            href="/topicos"
            aria-label="Voltar para os tópicos"
            className="grid h-9 w-9 place-items-center rounded-full text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
          >
            ←
          </Link>
          <div className="leading-tight">
            <p className="text-base font-semibold">Lu — Português</p>
            <p className="text-sm text-stone-500">{topicNome} · 6º ano</p>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-500">
          <input
            type="checkbox"
            checked={modoTeste}
            onChange={(e) => setModoTeste(e.target.checked)}
            className="accent-violet-600"
          />
          modo teste
        </label>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          {mensagens.map((m) => (
            <Balao key={m.id} mensagem={m} modoTeste={modoTeste} />
          ))}
          {carregando && mensagens[mensagens.length - 1]?.content === "" && (
            <p className="ml-1 text-base text-stone-400">a Lu está pensando…</p>
          )}
          <div ref={fimRef} />
        </div>
      </main>

      <footer className="border-t border-stone-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-2xl items-end gap-2">
          <textarea
            ref={inputRef}
            rows={1}
            value={rascunho}
            onChange={(e) => setRascunho(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                enviar();
              }
            }}
            placeholder="Escreve aqui o que você pensou…"
            className="max-h-40 flex-1 resize-none rounded-2xl border border-stone-300 px-4 py-3 text-base outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200"
          />
          <button
            onClick={enviar}
            disabled={carregando || !rascunho.trim()}
            className="rounded-2xl bg-violet-600 px-5 py-3 text-base font-medium text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:bg-stone-300"
          >
            Enviar
          </button>
        </div>
        {/* O "Entendi" era um link sublinhado de 12px ao lado do campo de texto —
            do tamanho de um rodapé de termos de uso, pra ação mais importante da
            tela. Sem ele o professor nunca sabe se o aluno destravou ou desistiu,
            e a sessão fica aberta pra sempre. Agora é botão, largura toda. */}
        {mensagens.length > 1 && (
          <div className="mx-auto mt-3 max-w-2xl">
            <button
              onClick={encerrar}
              disabled={encerrando}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-4 text-lg font-bold tracking-wide text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              <span aria-hidden>✨</span>
              {encerrando ? "BOA! FECHANDO…" : "ENTENDI! CONCLUIR AULA"}
            </button>
            <p className="mt-1.5 text-center text-sm text-stone-500">
              Só clique quando tiver entendido de verdade — a Lu fecha a aula e
              some com as dicas.
            </p>
          </div>
        )}

        {modoTeste && !gravando && (
          <p className="mx-auto mt-2 max-w-2xl text-sm text-amber-700">
            Esta aula não está sendo gravada (banco não configurado).
          </p>
        )}
      </footer>

      {encerrando && <Comemoracao topico={topicNome} />}
    </div>
  );
}

/**
 * A comemoração do "Entendi".
 *
 * `pointer-events-none` porque ela cobre a tela inteira: sem isso, o clique do
 * aluno durante 1,6s cairia no overlay em vez do que está embaixo. E `aria-live`
 * com o texto de verdade pra que leitor de tela anuncie a conclusão — as
 * estrelinhas são `aria-hidden`, elas não significam nada sozinhas.
 */
function Comemoracao({ topico }: { topico: string }) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-white/70 backdrop-blur-sm"
      role="status"
      aria-live="polite"
    >
      <div aria-hidden className="absolute inset-0 overflow-hidden">
        {ESTRELAS.map((e, i) => (
          <span
            key={i}
            className="lu-estrela absolute select-none"
            style={{
              left: `${e.x}%`,
              top: `${e.y}%`,
              fontSize: `${e.tamanho}px`,
              animationDelay: `${e.atraso}s`,
            }}
          >
            ✨
          </span>
        ))}
      </div>

      <div className="lu-selo relative rounded-3xl bg-white px-8 py-6 text-center shadow-xl ring-1 ring-emerald-200">
        <p className="text-4xl" aria-hidden>
          🌟
        </p>
        <p className="mt-2 text-2xl font-bold text-emerald-700">Boa! Aula concluída</p>
        <p className="mt-1 text-base text-stone-600">{topico}</p>
      </div>
    </div>
  );
}

function Balao({ mensagem, modoTeste }: { mensagem: Mensagem; modoTeste: boolean }) {
  const doAluno = mensagem.role === "user";

  return (
    <div className={doAluno ? "flex justify-end" : "flex justify-start"}>
      <div className={doAluno ? "max-w-[80%]" : "max-w-[85%]"}>
        <div
          className={[
            "whitespace-pre-wrap rounded-2xl px-4 py-3 text-base leading-relaxed",
            doAluno
              ? "bg-violet-600 text-white"
              : mensagem.erro
                ? "bg-rose-50 text-rose-800"
                : "bg-white text-stone-800 shadow-sm ring-1 ring-stone-200",
          ].join(" ")}
        >
          {mensagem.content}
        </div>
        {modoTeste && !doAluno && mensagem.nivel != null && (
          <span
            className={`mt-1 inline-block rounded px-2 py-0.5 text-sm ${CORES_NIVEL[mensagem.nivel]}`}
          >
            {ROTULOS_NIVEL[mensagem.nivel]}
          </span>
        )}
      </div>
    </div>
  );
}
