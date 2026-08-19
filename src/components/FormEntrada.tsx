"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Modo = "entrar" | "cadastrar";

const CAMPO =
  "rounded-xl border border-stone-300 px-4 py-3 text-base outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200";

export default function FormEntrada({
  series,
  turmas,
}: {
  series: string[];
  turmas: string[];
}) {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>("entrar");
  const [nome, setNome] = useState("");
  const [serie, setSerie] = useState("");
  const [turma, setTurma] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const criando = modo === "cadastrar";
  const completo =
    nome.trim() && serie && turma && senha && (!criando || confirmacao);

  function trocarModo(novo: Modo) {
    setModo(novo);
    setErro(null);
    setConfirmacao("");
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!completo || enviando) return;

    // Confere aqui antes de gastar uma ida ao servidor. O servidor não precisa
    // desta regra: se as duas não batem, o aluno simplesmente não saberia a
    // senha que gravou — o dano é dele, não do sistema.
    if (criando && senha !== confirmacao) {
      setErro("As duas senhas não são iguais.");
      return;
    }

    setEnviando(true);
    setErro(null);
    try {
      const r = await fetch("/api/entrar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modo, nome, serie, turma, senha }),
      });
      if (!r.ok) {
        const dados = await r.json().catch(() => ({}));
        throw new Error(dados.erro ?? "Não deu pra entrar agora.");
      }
      router.push("/topicos");
      router.refresh();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não deu pra entrar agora.");
      setEnviando(false);
    }
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label="Entrar ou criar conta"
        className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1"
      >
        {(["entrar", "cadastrar"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={modo === m}
            onClick={() => trocarModo(m)}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
              modo === m ? "bg-white text-stone-900 shadow-sm" : "text-stone-600"
            }`}
          >
            {m === "entrar" ? "Já tenho conta" : "É minha primeira vez"}
          </button>
        ))}
      </div>

      <form onSubmit={enviar} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-stone-700">Seu nome</span>
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex: Ana Beatriz"
            maxLength={80}
            autoFocus
            autoComplete="name"
            className={CAMPO}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-stone-700">Série</span>
            <select
              value={serie}
              onChange={(e) => setSerie(e.target.value)}
              className={`${CAMPO} bg-white`}
            >
              <option value="">Escolha…</option>
              {series.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-stone-700">Turma</span>
            <select
              value={turma}
              onChange={(e) => setTurma(e.target.value)}
              className={`${CAMPO} bg-white`}
            >
              <option value="">Escolha…</option>
              {turmas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-stone-700">Senha</span>
          <input
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            maxLength={100}
            autoComplete={criando ? "new-password" : "current-password"}
            className={CAMPO}
          />
          {criando && (
            <span className="text-sm text-stone-500">
              Pelo menos 6 caracteres. Escolha uma que você lembre — não tem como
              recuperar sozinho.
            </span>
          )}
        </label>

        {criando && (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-stone-700">Repita a senha</span>
            <input
              type="password"
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.target.value)}
              maxLength={100}
              autoComplete="new-password"
              className={CAMPO}
            />
          </label>
        )}

        {erro && (
          <p role="alert" className="text-sm text-rose-700">
            {erro}
          </p>
        )}

        <button
          type="submit"
          disabled={enviando || !completo}
          className="mt-1 rounded-xl bg-violet-600 px-5 py-3 text-base font-medium text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:bg-stone-300"
        >
          {enviando
            ? criando
              ? "Criando…"
              : "Entrando…"
            : criando
              ? "Criar minha conta"
              : "Entrar"}
        </button>
      </form>
    </div>
  );
}
