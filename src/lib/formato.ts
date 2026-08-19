/**
 * Formatação compartilhada pelas telas do professor.
 *
 * Estava duplicado entre /professor e /professor/conversa/[id]. Virou módulo
 * quando entrou a terceira tela (/professor/aluno/[id]): três cópias da mesma
 * escala de cor é a garantia de que uma delas vai divergir das outras.
 */

/* ------------------------------------------------------------------ *
 * Autonomia — a escala que o professor vê
 * ------------------------------------------------------------------ */

/**
 * REGRA DE FRONTEIRA: o banco fala 0 a 3, a tela fala 0 a 10.
 *
 * `interactions.nivel_dica` guarda 0, 1, 2 ou 3 — e é isso que ele é, um código
 * de categoria, não uma escala pensada pra leitura. "1,62 de 3" não diz nada pra
 * quem abre o painel: ninguém tem intuição de terços.
 *
 * Na tela isso vira AUTONOMIA de 0 a 10, e INVERTIDA de propósito:
 *
 *     10 = o aluno chegou na resposta sozinho, a Lu só perguntou
 *      0 = a Lu praticamente entregou a resposta
 *
 * Por que inverter, e não só reescalar: 0 a 10 em escola brasileira significa
 * "mais alto = melhor", automaticamente. Uma escala 0-10 em que 10 é ruim seria
 * pior que a de 0 a 3, porque parece familiar e engana. Invertida, ela casa com
 * o instinto de quem lê — e com o propósito da Lu, que é justamente autonomia.
 *
 * ⚠️ NÃO CHAME ISTO DE "NOTA", nem aqui nem na interface. Não é avaliação do
 * aluno: mede quanto a Lu entregou. Um aluno que pergunta muito e se envolve
 * fundo "pontua baixo"; um que mal interagiu "pontua alto". Virar nota de diário
 * de classe premiaria exatamente o comportamento que o app quer evitar.
 *
 * A conversão acontece SÓ aqui. As agregações em relatorios.ts continuam em
 * nivel_dica, porque é assim que o dado está gravado e é assim que as ordenações
 * e o score de gravidade fazem sentido.
 */

/** Máximo de `interactions.nivel_dica`. */
const MAXIMO_DICA = 3;

/** Máximo da escala de autonomia mostrada na tela. */
export const AUTONOMIA_MAXIMA = 10;

/**
 * Abaixo disto, a Lu estava quase entregando a resposta.
 * É o antigo corte de 2,0 de 3 — mesmo limiar, outra régua.
 */
export const AUTONOMIA_CRITICA = AUTONOMIA_MAXIMA - (2 / MAXIMO_DICA) * AUTONOMIA_MAXIMA;

export function autonomia(dicaMedia: number | null): number | null {
  if (dicaMedia === null) return null;
  return AUTONOMIA_MAXIMA - (dicaMedia / MAXIMO_DICA) * AUTONOMIA_MAXIMA;
}

/** "5,4" — com vírgula, que é como se escreve número aqui. "—" se não há dado. */
export function formatarAutonomia(dicaMedia: number | null, casas = 1): string {
  const nota = autonomia(dicaMedia);
  return nota === null ? "—" : nota.toFixed(casas).replace(".", ",");
}

/** Metade da escala. Abaixo daqui a Lu deu mais caminho do que o aluno andou. */
const AUTONOMIA_MEIO = AUTONOMIA_MAXIMA / 2;

/**
 * Cor de uma autonomia média.
 *
 * Os cortes são ancorados na PRÓPRIA escala de 0 a 10, não convertidos dos
 * antigos (1,4 e 2,2 de 3). Convertê-los dava 5,33 e 2,67 — números que não
 * significam nada pra quem olha a tela, e cuja fronteira caía no meio de valores
 * vizinhos (5,40 âmbar ao lado de 5,58 verde parece erro, não critério).
 *
 *   vermelho  abaixo de 3,3 — a Lu estava quase entregando a resposta
 *   âmbar     abaixo de 5   — ela deu mais caminho do que o aluno andou
 *   verde     5 ou mais     — o aluno andou a maior parte sozinho
 *
 * Cada corte é uma frase que o professor consegue repetir. É esse o teste.
 */
export function corDaAutonomia(dicaMedia: number | null): string {
  const nota = autonomia(dicaMedia);
  if (nota === null) return "text-stone-400";
  if (nota < AUTONOMIA_CRITICA) return "text-rose-700";
  if (nota < AUTONOMIA_MEIO) return "text-amber-700";
  return "text-emerald-700";
}

/* ------------------------------------------------------------------ *
 * Texto
 * ------------------------------------------------------------------ */

/**
 * "12 interações até chegar na resposta" / "12 interações, ainda sem concluir".
 *
 * O painel dizia só "12 trocas". Número sem unidade de sentido: 12 é muito ou
 * pouco? A frase resolve isso dizendo o que aconteceu no fim — e é justamente a
 * diferença que importa pro professor, porque 12 interações que terminaram em
 * "Entendi" e 12 que pararam no meio são situações opostas.
 */
export function interacoes(quantidade: number, resolvida: boolean): string {
  const n = `${quantidade} ${quantidade === 1 ? "interação" : "interações"}`;
  return resolvida ? `${n} até chegar na resposta` : `${n}, ainda sem concluir`;
}

/** Data curta, pra listas: 03/09 14:22. */
export function quando(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
