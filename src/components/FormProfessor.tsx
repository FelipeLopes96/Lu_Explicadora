"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Modo = "entrar" | "cadastrar";

const CAMPO =
  "rounded-xl border border-stone-300 px-4 py-3 text-base outline-none focus:border-stone-700 focus:ring-2 focus:ring-stone-200";

export default function FormProfessor({
  cadastroAberto,
  inicial,
}: {
  cadastroAberto: boolean;
  /** "cadastrar" quando ainda não há nenhum professor — evita mostrar um
   *  formulário de entrar que nenhuma conta ainda consegue usar. */
  inicial: Modo;
}) {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>(inicial);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const criando = modo === "cadastrar";
  const completo = email.trim() && senha && (!criando || (nome.trim() && codigo.trim()));

  function trocarModo(novo: Modo) {
    setModo(novo);
    setErro(null);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!completo || enviando) return;

    setEnviando(true);
    setErro(null);
    try {
      const r = await fetch("/api/professor/entrar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modo, nome, email, senha, codigo }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.erro ?? "Não deu pra entrar.");
      }
      router.push("/professor");
      router.refresh();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não deu pra entrar.");
      setEnviando(false);
    }
  }

  return (
    <div>
      {cadastroAberto && (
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
              {m === "entrar" ? "Entrar" : "Criar conta"}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={enviar} className="flex flex-col gap-4">
        {criando && (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-stone-700">Seu nome</span>
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex: Luciana Alves"
              maxLength={120}
              autoComplete="name"
              className={CAMPO}
            />
          </label>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-stone-700">E-mail</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={160}
            autoFocus={!criando}
            autoComplete="email"
            className={CAMPO}
          />
        </label>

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
            <span className="text-sm text-stone-500">Pelo menos 6 caracteres.</span>
          )}
        </label>

        {criando && (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-stone-700">Código da escola</span>
            <input
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              maxLength={200}
              autoComplete="off"
              className={CAMPO}
            />
            <span className="text-sm text-stone-500">
              Peça à coordenação. É o que impede um aluno de criar conta de
              professor e ler as conversas da turma.
            </span>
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
          className="rounded-xl bg-stone-800 px-5 py-3 text-base font-medium text-white transition hover:bg-stone-900 disabled:cursor-not-allowed disabled:bg-stone-300"
        >
          {enviando ? "Enviando…" : criando ? "Criar conta" : "Entrar"}
        </button>
      </form>
    </div>
  );
}
