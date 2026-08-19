import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { conferirHash, gerarHash } from "./senha";
import { DURACAO_PROFESSOR, abrir, apagarCookie, gravarCookie, lerCookie, selar } from "./sessao";

/**
 * Conta individual de professor: nome + e-mail + senha.
 *
 * O que mudou em relação à Fase 1: era uma senha única compartilhada por toda
 * a escola, guardada em PROFESSOR_SENHA. Isso significava que não dava pra
 * saber quem tinha lido a conversa de qual criança, nem revogar o acesso de
 * uma pessoa sem trocar a senha de todo mundo. Agora cada professor tem conta
 * própria, e a sessão carrega o id de quem está olhando.
 *
 * ⚠️ O QUE AINDA FALTA, e importa porque aqui tem dado de menor de idade:
 * - Não há trilha de auditoria. Sabemos quem ENTROU, não registramos quem
 *   ABRIU qual conversa. Pra valer como auditoria, cada leitura de
 *   /professor/conversa/[id] precisaria virar uma linha numa tabela de acesso.
 * - Não há papéis: todo professor vê todas as turmas, não só as suas.
 * - Não há recuperação de senha nem expiração de conta.
 */

const COOKIE = "lu_professor";

/* ------------------------------------------------------------------ *
 * Código de convite
 * ------------------------------------------------------------------ */

/**
 * O portão do cadastro. Sem ele, /professor/cadastro seria uma porta aberta:
 * qualquer aluno criaria uma conta de professor e leria as conversas da turma
 * inteira. O código não fica no banco — fica no .env.local do servidor, e a
 * coordenação entrega pra quem é professor de verdade.
 */
export const codigoConfigurado = Boolean(process.env.PROFESSOR_CODIGO?.trim());

export function conferirCodigo(tentativa: string): boolean {
  const esperado = process.env.PROFESSOR_CODIGO?.trim();
  if (!esperado) return false;
  const a = Buffer.from(tentativa);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ------------------------------------------------------------------ *
 * Sessão
 * ------------------------------------------------------------------ */

export type Professor = { id: number; nome: string; email: string };

/**
 * Quem está olhando o painel, ou null. É o Data Access Layer: todas as telas
 * de /professor chamam isto e redirecionam se vier null. Falha fechado por
 * construção — sem cookie válido, não há professor.
 */
export async function professorAtual(): Promise<Professor | null> {
  const dados = abrir<Professor>("professor", await lerCookie(COOKIE));
  if (!dados || typeof dados.id !== "number" || typeof dados.nome !== "string") return null;
  return { id: dados.id, nome: dados.nome, email: String(dados.email ?? "") };
}

export async function ehProfessor(): Promise<boolean> {
  return (await professorAtual()) !== null;
}

export async function abrirSessaoProfessor(professor: Professor): Promise<void> {
  await gravarCookie(COOKIE, selar("professor", professor, DURACAO_PROFESSOR), DURACAO_PROFESSOR);
}

export async function fecharSessaoProfessor(): Promise<void> {
  await apagarCookie(COOKIE);
}

/* ------------------------------------------------------------------ *
 * Cadastro e login
 * ------------------------------------------------------------------ */

export function normalizarEmail(valor: string): string {
  return valor.trim().toLowerCase();
}

export function emailValido(valor: string): boolean {
  // Deliberadamente frouxo: validar e-mail por regex estrita rejeita endereços
  // legítimos. Aqui o e-mail é só um identificador único de login, não um
  // canal — nada é enviado pra ele.
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor) && valor.length <= 160;
}

type LinhaProfessor = { id: number; nome: string; email: string; senha_hash: string };

export type ResultadoProfessor =
  | { ok: true; professor: Professor }
  | { ok: false; erro: string; status: number };

/** Sem banco não há onde guardar conta de professor — e o painel não teria o
 *  que mostrar de qualquer forma. Falha explícita em vez de degradar. */
const SEM_BANCO: ResultadoProfessor = {
  ok: false,
  erro: "O banco não está configurado no servidor. O painel precisa dele.",
  status: 503,
};

export async function cadastrarProfessor(
  nome: string,
  email: string,
  senha: string,
): Promise<ResultadoProfessor> {
  const supabase = db();
  if (!supabase) return SEM_BANCO;

  const { data: existente } = await supabase
    .from("teachers")
    .select("id")
    .ilike("email", email)
    .maybeSingle();

  if (existente) {
    return { ok: false, erro: "Já existe uma conta com esse e-mail.", status: 409 };
  }

  const { data, error } = await supabase
    .from("teachers")
    .insert({ nome, email, senha_hash: await gerarHash(senha) })
    .select("id")
    .single();

  if (error) {
    // Corrida no índice único de e-mail.
    console.error("[professor] falha ao cadastrar:", error.message);
    return { ok: false, erro: "Não deu pra criar a conta agora.", status: 500 };
  }

  return { ok: true, professor: { id: data.id, nome, email } };
}

export async function autenticarProfessor(
  email: string,
  senha: string,
): Promise<ResultadoProfessor> {
  const supabase = db();
  if (!supabase) return SEM_BANCO;

  const { data } = await supabase
    .from("teachers")
    .select("id, nome, email, senha_hash")
    .ilike("email", email)
    .maybeSingle();

  const linha = data as LinhaProfessor | null;

  // Mesma mensagem para e-mail inexistente e senha errada — distinguir os dois
  // entrega a lista de quem tem conta a quem estiver testando.
  const recusa: ResultadoProfessor = {
    ok: false,
    erro: "E-mail ou senha não conferem.",
    status: 401,
  };

  if (!linha) return recusa;
  if (!(await conferirHash(senha, linha.senha_hash))) return recusa;

  return { ok: true, professor: { id: linha.id, nome: linha.nome, email: linha.email } };
}

/**
 * Existe algum professor cadastrado? A tela de login usa isso pra sugerir o
 * cadastro na primeira vez, em vez de mostrar um formulário de entrar que
 * ninguém consegue usar ainda.
 */
export async function existeAlgumProfessor(): Promise<boolean> {
  const supabase = db();
  if (!supabase) return false;
  const { count } = await supabase
    .from("teachers")
    .select("id", { count: "exact", head: true });
  return (count ?? 0) > 0;
}
