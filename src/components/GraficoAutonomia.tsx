import {
  AUTONOMIA_CRITICA,
  AUTONOMIA_MAXIMA,
  autonomia,
  corDaAutonomia,
  formatarAutonomia,
} from "@/lib/formato";
import type { LinhaTopico } from "@/lib/relatorios";

/**
 * Autonomia por tópico, em barras horizontais.
 *
 * A ESCALA: 0 a 10, onde 10 = o aluno chegou na resposta sozinho. Ver a regra de
 * fronteira em src/lib/formato.ts — este componente recebe `dicaMedia` (0 a 3,
 * como está no banco) e converte na hora de desenhar. Não converta antes de
 * chegar aqui: a ordenação dos dados depende da escala original.
 *
 * Decisões de forma, e o porquê de cada uma:
 *
 * - HORIZONTAL, não vertical: os nomes dos tópicos são longos ("Texto teatral —
 *   rubricas e pontuação"). Na vertical eles viram rótulo inclinado ou truncado.
 * - BARRA MAIS CURTA NO TOPO, e isso não é engano: a lista se lê de cima pra
 *   baixo como "onde olhar primeiro". Como a escala é de autonomia, pouca
 *   autonomia = barra curta — então o topo tem as barras curtas. Se algum dia
 *   inverterem a escala de volta, inverta a ordenação junto.
 * - UMA cor só na barra: o comprimento já codifica a magnitude. O semáforo mora
 *   no NÚMERO ao lado da barra, que é onde o professor procura o valor exato.
 * - LINHA DE CORTE em 3,3: abaixo dela a Lu estava quase entregando a resposta.
 *   Sem essa referência, uma barra de 3,2 e uma de 3,5 parecem a mesma coisa.
 * - Tópicos com POUCOS DADOS em cinza: com poucas interações a média é ruído, e
 *   uma barra colorida convida o professor a agir sobre n=2.
 *
 * Sem biblioteca de gráfico e sem JavaScript no cliente: são divs posicionadas
 * em porcentagem. Um Server Component que não manda um byte de JS pro navegador.
 * A tabela logo abaixo no painel é a "table view" — os mesmos números, legíveis
 * por leitor de tela e ordenáveis a olho.
 */

const VIOLETA = "#7c3aed";

/** A partir daqui a barra é longa o bastante pra o número caber DENTRO dela.
 *  Sem isso, uma autonomia de 10 empurra o rótulo pra fora da figura. */
const LARGURA_PARA_ROTULO_DENTRO = 84;

export default function GraficoAutonomia({
  topicos,
  titulo = "Autonomia por tópico — quanto os alunos chegaram sozinhos",
}: {
  topicos: LinhaTopico[];
  /** O painel da turma e o de um aluno mostram o mesmo gráfico com sujeitos
   *  diferentes — só o título muda. */
  titulo?: string;
}) {
  const comDados = topicos.filter((t) => t.dicaMedia !== null);
  if (comDados.length === 0) return null;

  // Menor autonomia no topo. Independe da ordem que veio, pra que o gráfico
  // sempre se leia de cima pra baixo como "onde a turma precisou mais da Lu".
  const ordenados = [...comDados].sort(
    (a, b) => autonomia(a.dicaMedia)! - autonomia(b.dicaMedia)!,
  );

  return (
    <figure className="rounded-2xl border border-stone-200 bg-white p-6">
      <figcaption className="mb-1 text-xl font-semibold text-stone-900">{titulo}</figcaption>
      <p className="mb-5 text-base text-stone-600">
        De 0 a 10: <strong className="font-medium">10</strong> = o aluno chegou na
        resposta sozinho, a Lu só perguntou.{" "}
        <strong className="font-medium">0</strong> = a Lu praticamente entregou a
        resposta. Não é nota — mede o quanto a Lu precisou entregar.
      </p>

      <div
        role="img"
        aria-label={`Gráfico de barras da autonomia por tópico, de 0 a 10, do menor pro maior. ${ordenados
          .map((t) => `${t.topico}: ${formatarAutonomia(t.dicaMedia)}`)
          .join(". ")}.`}
        className="flex flex-col gap-3"
      >
        {ordenados.map((t) => {
          const nota = autonomia(t.dicaMedia)!;
          const largura = Math.max((nota / AUTONOMIA_MAXIMA) * 100, 1.5);
          const rotuloDentro = largura >= LARGURA_PARA_ROTULO_DENTRO;

          return (
            <div key={t.topicId} className="grid grid-cols-[minmax(0,14rem)_1fr] items-center gap-4">
              <span
                className={`truncate text-base ${t.confiavel ? "text-stone-700" : "text-stone-400"}`}
                title={t.topico}
              >
                {t.topico}
              </span>

              <div className="relative h-8">
                <Grade />
                <div
                  className="absolute inset-y-1 rounded-r-[4px]"
                  style={{
                    width: `${largura}%`,
                    // Cinza pra amostra pequena: a barra continua ali (some
                    // seria esconder informação), mas para de puxar o olho.
                    backgroundColor: t.confiavel ? VIOLETA : "#d6d3d1",
                  }}
                  title={`${t.topico}: autonomia ${formatarAutonomia(t.dicaMedia, 2)} de ${AUTONOMIA_MAXIMA} · ${t.trocas} interações · ${t.alunos} aluno(s)`}
                />
                <span
                  className={`absolute inset-y-0 flex items-center whitespace-nowrap text-sm font-semibold tabular-nums ${
                    rotuloDentro
                      ? "pr-2 text-white"
                      : `pl-2 ${t.confiavel ? corDaAutonomia(t.dicaMedia) : "text-stone-400"}`
                  }`}
                  style={
                    rotuloDentro
                      ? { left: 0, width: `${largura}%`, justifyContent: "flex-end" }
                      : { left: `${largura}%` }
                  }
                >
                  {formatarAutonomia(t.dicaMedia, 2)}
                  {!t.confiavel && (
                    <span className="ml-1.5 font-normal text-stone-400">poucos dados</span>
                  )}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Eixo */}
      <div className="mt-3 grid grid-cols-[minmax(0,14rem)_1fr] gap-4">
        <span />
        <div className="relative h-5">
          {[0, 2, 4, 6, 8, 10].map((n) => (
            <span
              key={n}
              className="absolute top-0 -translate-x-1/2 text-sm tabular-nums text-stone-500"
              style={{ left: `${(n / AUTONOMIA_MAXIMA) * 100}%` }}
            >
              {n}
            </span>
          ))}
        </div>
      </div>

      <p className="mt-4 flex items-center gap-2 text-sm text-stone-600">
        <span
          aria-hidden
          className="inline-block h-4 w-0 border-l-2 border-dashed border-stone-400"
        />
        À esquerda da linha tracejada ({AUTONOMIA_CRITICA.toFixed(1).replace(".", ",")}), a Lu
        já estava quase dando a resposta.
      </p>
    </figure>
  );
}

/** Linhas de grade recessivas + a linha de corte. */
function Grade() {
  return (
    <div aria-hidden className="absolute inset-0">
      {[2, 4, 6, 8].map((n) => (
        <span
          key={n}
          className="absolute inset-y-0 w-px bg-stone-100"
          style={{ left: `${(n / AUTONOMIA_MAXIMA) * 100}%` }}
        />
      ))}
      <span
        className="absolute inset-y-0 w-px border-l border-dashed border-stone-400"
        style={{ left: `${(AUTONOMIA_CRITICA / AUTONOMIA_MAXIMA) * 100}%` }}
      />
    </div>
  );
}
