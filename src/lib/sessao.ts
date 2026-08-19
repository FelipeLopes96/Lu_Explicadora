import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Sessão assinada em cookie. SOMENTE SERVIDOR.
 *
 * O cookie carrega `<payload base64url>.<assinatura HMAC-SHA256>`. O payload é
 * legível (não é segredo — é o nome e a turma do próprio aluno), mas não é
 * FORJÁVEL sem o SESSION_SECRET. É a diferença que importa: antes, o cookie do
 * aluno era JSON puro e qualquer criança que abrisse o DevTools virava outra
 * pessoa, ou inventava um `id` e lia a sessão alheia.
 *
 * Escolhi assinatura própria em vez de JWT/jose porque precisamos de exatamente
 * um algoritmo e nenhuma negociação — e a família de vulnerabilidades mais
 * comum em JWT (`alg: none`, confusão de algoritmo) vem justamente da
 * flexibilidade que não vamos usar.
 *
 * O guia de auth do Next 16 chama isto de "stateless session"; a verificação
 * acontece no Data Access Layer (lerAluno / professorAtual), não no proxy.ts —
 * a própria doc diz que proxy serve pra checagem otimista, não pra autorização.
 */

const SETE_DIAS = 60 * 60 * 24 * 7;
const TRINTA_DIAS = 60 * 60 * 24 * 30;

export const DURACAO_ALUNO = TRINTA_DIAS;
export const DURACAO_PROFESSOR = SETE_DIAS;

/**
 * Sem SESSION_SECRET, geramos uma chave efêmera e avisamos alto.
 *
 * Consequência de rodar assim: toda sessão morre quando o servidor reinicia, e
 * dois processos (ex.: escalado horizontalmente) não reconhecem a sessão um do
 * outro. É aceitável em desenvolvimento — não travar quem só quer subir o app
 * pra mexer no prompt é o mesmo motivo pelo qual existe o "modo sem banco".
 * Em produção, configure. O aviso abaixo é o lembrete.
 */
function segredo(): Buffer {
  const bruto = process.env.SESSION_SECRET?.trim();
  if (bruto && bruto.length >= 16) return Buffer.from(bruto, "utf8");

  if (!efemero) {
    efemero = randomBytes(32);
    console.warn(
      "[sessao] SESSION_SECRET ausente ou curto demais (mínimo 16 caracteres) — " +
        "usando chave efêmera. Toda sessão cai quando o servidor reinicia. " +
        "Gere uma com: openssl rand -base64 32",
    );
  }
  return efemero;
}
let efemero: Buffer | null = null;

export const segredoConfigurado = Boolean(
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16,
);

function base64url(dados: Buffer): string {
  return dados.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function deBase64url(texto: string): Buffer {
  return Buffer.from(texto.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function assinar(payload: string): string {
  return base64url(createHmac("sha256", segredo()).update(payload).digest());
}

function assinaturaConfere(payload: string, assinatura: string): boolean {
  const esperada = Buffer.from(assinar(payload));
  const recebida = Buffer.from(assinatura);
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida);
}

/**
 * Quem pode estar dentro de um cookie. O papel vai DENTRO do payload assinado,
 * e não basta ser o nome do cookie — essa distinção é a diferença entre seguro
 * e não seguro aqui.
 *
 * Sem isso: os dois cookies são assinados com o mesmo segredo, e o payload do
 * aluno ({ id: number, nome: string, … }) satisfaz a checagem de forma do
 * professor. Um aluno copiaria o valor do próprio `lu_aluno` para um cookie
 * chamado `lu_professor` — assinatura válida, formato válido — e passaria a ler
 * as conversas da turma inteira. O papel selado junto fecha isso.
 */
export type Papel = "aluno" | "professor";

/** O que vai dentro do cookie: o papel, os dados e quando expira. */
type Envelope<T> = { p: Papel; d: T; exp: number };

export function selar<T>(papel: Papel, dados: T, duracaoSegundos: number): string {
  const envelope: Envelope<T> = {
    p: papel,
    d: dados,
    exp: Math.floor(Date.now() / 1000) + duracaoSegundos,
  };
  const payload = base64url(Buffer.from(JSON.stringify(envelope), "utf8"));
  return `${payload}.${assinar(payload)}`;
}

export function abrir<T>(papel: Papel, cookie: string | undefined): T | null {
  if (!cookie) return null;

  const corte = cookie.lastIndexOf(".");
  if (corte <= 0) return null;

  const payload = cookie.slice(0, corte);
  const assinatura = cookie.slice(corte + 1);
  if (!assinaturaConfere(payload, assinatura)) return null;

  try {
    const envelope = JSON.parse(deBase64url(payload).toString("utf8")) as Envelope<T>;

    // Um cookie de aluno nunca vale como sessão de professor, mesmo assinado
    // por nós e mesmo colado no cookie de nome certo.
    if (envelope?.p !== papel) return null;

    // A validade vai DENTRO da assinatura, não só no maxAge do cookie: maxAge
    // é uma sugestão que o navegador pode ignorar, e o cookie sobrevive se for
    // copiado pra outro lugar. Aqui o servidor decide.
    if (typeof envelope.exp !== "number" || envelope.exp < Date.now() / 1000) return null;

    return envelope.d ?? null;
  } catch {
    return null;
  }
}

export async function gravarCookie(
  nome: string,
  valor: string,
  duracaoSegundos: number,
): Promise<void> {
  (await cookies()).set(nome, valor, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: duracaoSegundos,
  });
}

export async function lerCookie(nome: string): Promise<string | undefined> {
  return (await cookies()).get(nome)?.value;
}

export async function apagarCookie(nome: string): Promise<void> {
  (await cookies()).delete(nome);
}

/**
 * Atraso fixo nas respostas de credencial inválida, pra encarecer força bruta
 * e nivelar o tempo entre "não existe" e "senha errada" — a diferença de
 * tempo entre os dois casos revela quais contas existem.
 *
 * Não substitui rate limiting de verdade, que fica pro dia em que isto virar
 * produto. É um piso, não uma solução.
 */
export function atrasoDeFalha(): Promise<void> {
  return new Promise((r) => setTimeout(r, 600));
}
