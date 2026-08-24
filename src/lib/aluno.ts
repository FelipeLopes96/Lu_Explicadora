import { db } from "./db";
import { conferirHash, gerarHash } from "./senha";
import { DURACAO_ALUNO, abrir, apagarCookie, gravarCookie, lerCookie, selar } from "./sessao";

/**
 * Identificação do aluno: nome + série + turma + senha.
 *
 * O que mudou em relação à Fase 1, e por quê: antes era nome + turma, sem
 * senha, e o cookie era JSON puro. Qualquer aluno que soubesse o nome de um
 * colega entrava como ele; qualquer um que abrisse o DevTools trocava o `id`
 * no cookie e lia a conversa alheia. Agora a senha prova quem é, e a sessão é
 * assinada (ver src/lib/sessao.ts) — o cookie deixou de ser forjável.
 *
 * O que isto AINDA não é: não há e-mail, então não há recuperação de senha.
 * Aluno que esquecer a senha depende do professor redefinir no banco. Para uma
 * turma piloto isso é aceitável; para a escola inteira, não é.
 */

const COOKIE = "lu_aluno";

/* ------------------------------------------------------------------ *
 * Série e turma
 * ------------------------------------------------------------------ */

/**
 * Séries e turmas válidas, de SERIES e TURMAS no .env.local.
 *
 * Por que lista fechada e não campo livre: em teste real, um typo de uma letra
 * criou um aluno duplicado e partiu os dados do painel em duas turmas. Com
 * criança de 11 anos digitando, "6B", "6 B", "6º B" e "6b" viram quatro turmas
 * diferentes — e o painel do professor vira lixo.
 *
 * Os defaults abaixo cobrem o fundamental 2 padrão. Ajuste no .env.local pra
 * refletir a escola de verdade; o app não inventa série que não esteja na lista.
 */
const SERIES_PADRAO = ["6º ano", "7º ano", "8º ano", "9º ano"];
const TURMAS_PADRAO = ["A", "B", "C"];

function listaDoAmbiente(bruto: string | undefined, padrao: string[]): string[] {
  const itens = (bruto ?? "")
    .split(",")
    .map((t) => normalizar(t))
    .filter(Boolean);
  return itens.length > 0 ? itens : padrao;
}

export function seriesPermitidas(): string[] {
  return listaDoAmbiente(process.env.SERIES, SERIES_PADRAO);
}

export function turmasPermitidas(): string[] {
  return listaDoAmbiente(process.env.TURMAS, TURMAS_PADRAO);
}

/** Apara pontas e colapsa espaços internos. Não conserta typo, mas evita
 *  que "Ana  Beatriz " e "Ana Beatriz" virem dois alunos. */
export function normalizar(valor: string): string {
  return valor.trim().replace(/\s+/g, " ");
}

/** Valida contra as listas. Devolve a mensagem de erro, ou null se está ok. */
export function validarSerieTurma(serie: string, turma: string): string | null {
  if (!seriesPermitidas().includes(serie)) return "Escolha uma série da lista.";
  if (!turmasPermitidas().includes(turma)) return "Escolha uma turma da lista.";
  return null;
}

/* ------------------------------------------------------------------ *
 * Sessão
 * ------------------------------------------------------------------ */

export type Aluno = { id: number | null; nome: string; serie: string; turma: string };

/**
 * Lê a sessão do aluno. É o Data Access Layer do guia de auth do Next: toda
 * página que mostra dado de aluno chama isto, e a verificação acontece aqui —
 * não num proxy.ts, que a própria doc desaconselha para autorização.
 */
export async function lerAluno(): Promise<Aluno | null> {
  const dados = abrir<Aluno>("aluno", await lerCookie(COOKIE));
  if (!dados) return null;
  if (typeof dados.nome !== "string" || typeof dados.turma !== "string") return null;
  return {
    id: typeof dados.id === "number" ? dados.id : null,
    nome: dados.nome,
    serie: typeof dados.serie === "string" ? dados.serie : "",
    turma: dados.turma,
  };
}

export async function abrirSessaoAluno(aluno: Aluno): Promise<void> {
  await gravarCookie(COOKIE, selar("aluno", aluno, DURACAO_ALUNO), DURACAO_ALUNO);
}

export async function esquecerAluno(): Promise<void> {
  await apagarCookie(COOKIE);
}

/* ------------------------------------------------------------------ *
 * Cadastro e login
 * ------------------------------------------------------------------ */

/**
 * `ilike` trata `%` e `_` como curingas. Sem escapar, um aluno chamado "Ana_B"
 * casaria com "AnaXB" e os dois virariam a mesma pessoa no banco.
 */
function escaparLike(valor: string): string {
  return valor.replace(/[\\%_]/g, (c) => `\\${c}`);
}

type LinhaAluno = { id: number; nome: string; serie: string; turma: string; senha_hash: string | null };

async function buscarAluno(
  nome: string,
  serie: string,
  turma: string,
): Promise<LinhaAluno | null> {
  const supabase = db();
  if (!supabase) return null;

  // O índice único é sobre lower(nome), lower(serie), lower(turma) — o ilike
  // busca sem diferenciar maiúsculas, pra achar "ana" quando cadastrou "Ana".
  const { data } = await supabase
    .from("students")
    .select("id, nome, serie, turma, senha_hash")
    .ilike("nome", escaparLike(nome))
    .ilike("serie", escaparLike(serie))
    .ilike("turma", escaparLike(turma))
    .maybeSingle();

  return (data as LinhaAluno | null) ?? null;
}

/**
 * Todas as linhas com este nome, em QUALQUER série/turma.
 *
 * Existe por causa de um incidente real: uma aluna voltou ao app, escolheu a
 * série errada no select (9º em vez de 6º), levou "não confere" no login, foi
 * pra aba "É minha primeira vez" — e o app criou uma segunda conta em silêncio.
 * As 38 trocas dela ficaram presas na conta antiga. Do ponto de vista dela, a
 * Lu tinha apagado as aulas.
 *
 * A série faz parte da chave de identidade (students_nome_serie_turma_uniq), e
 * é um select que começa vazio: errar é um clique. Então antes de criar conta
 * nova, olhamos o nome inteiro, não só o trio exato.
 */
async function buscarHomonimos(nome: string): Promise<LinhaAluno[]> {
  const supabase = db();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("students")
    .select("id, nome, serie, turma, senha_hash")
    .ilike("nome", escaparLike(nome));

  if (error) {
    console.error("[aluno] falha ao buscar homônimos:", error.message);
    return [];
  }
  return (data as LinhaAluno[] | null) ?? [];
}

function mesmaTurma(linha: LinhaAluno, serie: string, turma: string): boolean {
  return (
    linha.serie.toLowerCase() === serie.toLowerCase() &&
    linha.turma.toLowerCase() === turma.toLowerCase()
  );
}

/** "6º ano A" — ou "6º ano A ou no 7º ano B" quando há mais de um. */
function ondeEstao(linhas: LinhaAluno[]): string {
  const lugares = [...new Set(linhas.map((l) => `${l.serie} ${l.turma}`))];
  if (lugares.length === 1) return lugares[0];
  return `${lugares.slice(0, -1).join(", ")} ou no ${lugares[lugares.length - 1]}`;
}

export type ResultadoAuth =
  | { ok: true; aluno: Aluno }
  /**
   * `homonimo` presente = existe conta com este nome em outra série/turma e o
   * aluno ainda não confirmou que é outra pessoa. A tela oferece a confirmação;
   * sem ela, o cadastro não passa.
   */
  | { ok: false; erro: string; status: number; homonimo?: string[] };

/**
 * Cria a conta do aluno.
 *
 * Caso especial que importa: se já existe uma linha com este nome/série/turma
 * SEM senha, ela veio do piloto (quando não havia login). Em vez de recusar
 * com "já existe" — o que deixaria o aluno sem conseguir entrar e órfão do
 * próprio histórico —, adotamos o registro e definimos a senha nele.
 * A brecha que isso abre está documentada no supabase/schema.sql.
 *
 * `confirmouHomonimo` é o consentimento explícito de "eu sou outra pessoa que
 * por acaso tem o mesmo nome". Sem ele, cadastro com nome já existente em
 * outra turma é RECUSADO — ver `buscarHomonimos`. Duas crianças com o mesmo
 * nome em turmas diferentes é plausível numa escola de verdade, então isso não
 * pode ser um bloqueio duro; mas tem que ser uma decisão consciente, não o
 * resultado silencioso de errar o select da série.
 */
export async function cadastrarAluno(
  nome: string,
  serie: string,
  turma: string,
  senha: string,
  confirmouHomonimo = false,
): Promise<ResultadoAuth> {
  const supabase = db();

  // Modo sem banco: o aluno entra, nada é gravado. Mesma degradação que o
  // resto do app — o objetivo é poder ajustar o prompt sem subir o Supabase.
  if (!supabase) return { ok: true, aluno: { id: null, nome, serie, turma } };

  const homonimos = await buscarHomonimos(nome);
  const existente = homonimos.find((l) => mesmaTurma(l, serie, turma)) ?? null;

  if (existente?.senha_hash) {
    return {
      ok: false,
      erro: "Já existe uma conta com esse nome nessa turma. Tente entrar.",
      status: 409,
    };
  }

  // O nome já é usado em outra série/turma e não é a linha do piloto que vamos
  // adotar. Pode ser homônimo de verdade — ou pode ser o aluno errando a série
  // e prestes a perder o próprio histórico. Só ele sabe: perguntamos.
  const noutraTurma = homonimos.filter((l) => l !== existente && l.senha_hash);
  if (!existente && noutraTurma.length > 0 && !confirmouHomonimo) {
    return {
      ok: false,
      status: 409,
      erro:
        `Já existe uma conta com o nome "${nome}" no ${ondeEstao(noutraTurma)}. ` +
        `Se essa conta é sua, volte em "Já tenho conta" e escolha essa série e ` +
        `turma — é lá que estão as suas aulas.`,
      homonimo: [...new Set(noutraTurma.map((l) => `${l.serie} ${l.turma}`))],
    };
  }

  const hash = await gerarHash(senha);

  if (existente) {
    // Linha do piloto: adota e define a senha.
    const { error } = await supabase
      .from("students")
      .update({ senha_hash: hash })
      .eq("id", existente.id)
      .is("senha_hash", null); // corrida: só grava se ninguém reivindicou antes

    if (error) {
      console.error("[aluno] falha ao adotar registro do piloto:", error.message);
      return { ok: false, erro: "Não deu pra criar a conta agora.", status: 500 };
    }
    return { ok: true, aluno: { id: existente.id, nome: existente.nome, serie, turma } };
  }

  const { data, error } = await supabase
    .from("students")
    .insert({ nome, serie, turma, senha_hash: hash })
    .select("id")
    .single();

  if (error) {
    // Corrida: outro request criou o mesmo aluno entre o select e o insert.
    const agora = await buscarAluno(nome, serie, turma);
    if (agora) {
      return {
        ok: false,
        erro: "Já existe uma conta com esse nome nessa turma. Tente entrar.",
        status: 409,
      };
    }
    console.error("[aluno] falha ao cadastrar:", error.message);
    return { ok: false, erro: "Não deu pra criar a conta agora.", status: 500 };
  }

  return { ok: true, aluno: { id: data.id, nome, serie, turma } };
}

/**
 * Confere as credenciais do aluno.
 *
 * Sobre as mensagens de erro: a versão anterior devolvia "Nome, turma ou senha
 * não conferem" para TODAS as falhas, pra não entregar a um colega curioso
 * quem tem conta. Trocamos essa proteção por mensagens específicas, de caso
 * pensado:
 *
 * A mensagem genérica não diz ao aluno o que consertar. Uma criança que errou
 * a série lê "não confere", conclui que não tem conta, vai em "É minha primeira
 * vez" e cria uma segunda — perdendo o histórico. Foi exatamente o que
 * aconteceu (ver `buscarHomonimos`). O dano de perder as aulas é concreto e
 * recorrente; o de um colega descobrir que Fulano estuda no 6º B é pequeno numa
 * escola, onde isso já é público. Trocamos o sigilo pela recuperabilidade.
 *
 * O que continua protegido: com o trio certo, "senha não confere" NÃO revela
 * nada que o atacante já não soubesse ao acertar nome, série e turma.
 */
export async function autenticarAluno(
  nome: string,
  serie: string,
  turma: string,
  senha: string,
): Promise<ResultadoAuth> {
  const supabase = db();
  if (!supabase) return { ok: true, aluno: { id: null, nome, serie, turma } };

  const homonimos = await buscarHomonimos(nome);
  const linha = homonimos.find((l) => mesmaTurma(l, serie, turma)) ?? null;

  if (!linha) {
    // O ponto do conserto: em vez de mandar o aluno pro cadastro, apontamos
    // onde a conta dele está de fato.
    const noutraTurma = homonimos.filter((l) => l.senha_hash);
    if (noutraTurma.length > 0) {
      return {
        ok: false,
        status: 401,
        erro:
          `Não achei "${nome}" no ${serie} ${turma} — mas achei no ` +
          `${ondeEstao(noutraTurma)}. É essa a sua turma? Corrija acima e ` +
          `entre por lá: é onde estão as suas aulas.`,
      };
    }
    return {
      ok: false,
      status: 401,
      erro:
        "Não encontrei essa conta. Confira o nome, a série e a turma — se " +
        'for mesmo a sua primeira vez, use a aba "É minha primeira vez".',
    };
  }

  if (!(await conferirHash(senha, linha.senha_hash))) {
    return { ok: false, status: 401, erro: "Senha não confere. Tente de novo." };
  }

  // Devolve o nome como está gravado ("Ana Beatriz"), não como foi digitado
  // ("ana beatriz") — é o que o professor vê no painel.
  return {
    ok: true,
    aluno: { id: linha.id, nome: linha.nome, serie: linha.serie, turma: linha.turma },
  };
}
