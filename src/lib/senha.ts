import { type ScryptOptions, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Hash de senha com scrypt (node:crypto). SOMENTE SERVIDOR.
 *
 * Por que scrypt e não bcrypt/argon2: vem no Node, sem dependência nativa pra
 * compilar. Por que não SHA-256 puro (como a versão anterior do painel fazia):
 * SHA-256 é rápido de propósito, e velocidade é exatamente o que você NÃO quer
 * aqui — uma GPU testa bilhões por segundo. scrypt é lento e usa memória de
 * propósito, o que encarece o ataque em ordens de grandeza.
 *
 * Formato guardado no banco: `scrypt$<N>$<salt hex>$<hash hex>`
 * O N fica embutido pra que subir o custo no futuro não invalide os hashes
 * antigos — cada linha carrega o parâmetro com que foi gerada.
 */

/** Custo de CPU/memória. 2^15 ≈ 100ms por hash num servidor modesto. */
const N = 32768;
const TAMANHO_CHAVE = 64;
const SALT_BYTES = 16;

/**
 * scrypt precisa de memória proporcional a N. O default do Node (32MB) estoura
 * com N=32768 e derruba o processo — precisa ser pelo menos 128 * N * r.
 */
const OPCOES: ScryptOptions = { N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

/** `promisify(scrypt)` perde a sobrecarga que aceita opções — daí o wrapper. */
function derivar(
  senha: string,
  salt: Buffer,
  tamanho: number,
  opcoes: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(senha, salt, tamanho, opcoes, (erro, chave) =>
      erro ? reject(erro) : resolve(chave),
    );
  });
}

export async function gerarHash(senha: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const derivada = await derivar(senha, salt, TAMANHO_CHAVE, OPCOES);
  return `scrypt$${N}$${salt.toString("hex")}$${derivada.toString("hex")}`;
}

/**
 * Confere a senha contra o hash guardado.
 *
 * Nunca lança: hash malformado, vazio ou nulo devolvem false. Isso importa
 * porque `senha_hash` pode ser null nas linhas do piloto antigo — e a resposta
 * certa nesse caso é "não confere", não uma exceção 500.
 */
export async function conferirHash(senha: string, guardado: string | null): Promise<boolean> {
  if (!guardado) return false;

  const partes = guardado.split("$");
  if (partes.length !== 4 || partes[0] !== "scrypt") return false;

  const custo = Number(partes[1]);
  if (!Number.isInteger(custo) || custo < 1024) return false;

  let salt: Buffer;
  let esperado: Buffer;
  try {
    salt = Buffer.from(partes[2], "hex");
    esperado = Buffer.from(partes[3], "hex");
  } catch {
    return false;
  }
  if (salt.length === 0 || esperado.length === 0) return false;

  try {
    const derivada = await derivar(senha, salt, esperado.length, { ...OPCOES, N: custo });
    // Tempo constante: comparar com === vaza quantos bytes bateram.
    return timingSafeEqual(derivada, esperado);
  } catch {
    return false;
  }
}

/**
 * Regras de senha. Deliberadamente frouxas para o aluno: exigir maiúscula,
 * número e símbolo de uma criança de 11 anos produz senha esquecida e anotada
 * no caderno, o que é pior. O comprimento mínimo é o que realmente protege.
 */
export const SENHA_MINIMA = 6;
export const SENHA_MAXIMA = 100;

export function senhaFraca(senha: string): string | null {
  if (senha.length < SENHA_MINIMA) {
    return `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
  }
  if (senha.length > SENHA_MAXIMA) {
    return "Essa senha é longa demais.";
  }
  return null;
}
