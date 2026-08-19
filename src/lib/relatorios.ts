import { db } from "./db";

/**
 * Agregações do painel do professor.
 *
 * Por que agregar em JS e não em SQL: nesta fase o volume é uma turma
 * (30 alunos × ~4 tópicos × ~20 trocas ≈ 2.400 linhas). Puxar tudo e somar
 * em memória é instantâneo, e evita obrigar você a rodar uma segunda migration
 * — que é justamente o passo que a gente esquece.
 *
 * Quando isso virar várias escolas, mova pra uma VIEW no Postgres. O sinal de
 * que chegou a hora: o painel demorar mais de 1s pra abrir.
 */

/** Abaixo disso, uma média é ruído. O painel marca essas linhas. */
export const MINIMO_CONFIAVEL = 8;

/**
 * O mesmo corte, para o painel de UM aluno.
 *
 * Por que é menor: 8 trocas é o limiar certo pra média de uma turma inteira num
 * tópico. Um aluno sozinho raramente passa disso em um tópico só — com o corte
 * de 8, a página dele ficaria toda cinza e não diria nada. 4 é o mínimo pra
 * distinguir "penou" de "perguntou uma vez e seguiu".
 */
export const MINIMO_CONFIAVEL_ALUNO = 4;

export type LinhaTopico = {
  topicId: number;
  topico: string;
  turmas: string[];
  alunos: number;
  sessoes: number;
  trocas: number;
  /** Média do nivel_dica. Mais alto = a Lu precisou ajudar mais. */
  dicaMedia: number | null;
  /** % de trocas em que a Lu chegou no nível 3. É o sinal mais forte. */
  percentualNivel3: number | null;
  /** Trocas por sessão — quanto tempo o aluno levou pra destravar. */
  trocasPorSessao: number | null;
  resolvidas: number;
  confiavel: boolean;
};

export type LinhaSessao = {
  sessionId: number;
  aluno: string;
  turma: string;
  topico: string;
  trocas: number;
  dicaMedia: number | null;
  chegouNivel3: boolean;
  resolvida: boolean;
  quando: string;
};

type LinhaBruta = {
  id: number;
  resolved: boolean;
  started_at: string;
  students: { id: number; nome: string; serie: string; turma: string } | null;
  topics: { id: number; nome: string } | null;
  interactions: { nivel_dica: number | null }[];
};

/** Filtro do painel. Série e turma são independentes e combinam com E. */
export type Filtro = { serie?: string; turma?: string; alunoId?: number };

async function puxarSessoes(filtro: Filtro = {}): Promise<LinhaBruta[]> {
  const supabase = db();
  if (!supabase) return [];

  let consulta = supabase
    .from("sessions")
    .select(
      "id, resolved, started_at, students!inner(id, nome, serie, turma), topics!inner(id, nome), interactions(nivel_dica)",
    )
    .order("started_at", { ascending: false });

  // Série e turma continuam filtradas em JS (moram na tabela vizinha), mas
  // student_id é coluna daqui. Filtrar no banco evita puxar as sessões da
  // escola inteira só pra montar a página de UM aluno.
  if (filtro.alunoId !== undefined) {
    consulta = consulta.eq("student_id", filtro.alunoId);
  }

  const { data, error } = await consulta;

  if (error) {
    console.error("[relatorios] falha ao consultar:", error.message);
    return [];
  }

  return ((data ?? []) as unknown as LinhaBruta[]).filter((l) => {
    if (filtro.serie && l.students?.serie !== filtro.serie) return false;
    if (filtro.turma && l.students?.turma !== filtro.turma) return false;
    return true;
  });
}

function media(valores: number[]): number | null {
  return valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
}

/** Séries e turmas que existem de fato no banco — não as configuradas no .env.
 *  O filtro só oferece o que tem dado por trás. */
export async function listarSeriesETurmas(): Promise<{ series: string[]; turmas: string[] }> {
  const supabase = db();
  if (!supabase) return { series: [], turmas: [] };

  const { data } = await supabase.from("students").select("serie, turma");
  const linhas = (data ?? []) as { serie: string | null; turma: string }[];

  const ordenar = (v: string[]) => [...new Set(v)].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return {
    series: ordenar(linhas.map((r) => r.serie).filter((s): s is string => Boolean(s))),
    turmas: ordenar(linhas.map((r) => r.turma).filter(Boolean)),
  };
}

/**
 * Agrupa sessões por tópico e calcula as métricas de dificuldade.
 *
 * `minimo` é o corte de confiabilidade, e ele varia com o recorte: a turma
 * inteira usa MINIMO_CONFIAVEL, um aluno sozinho usa MINIMO_CONFIAVEL_ALUNO.
 * Mesma conta, régua diferente — ver o comentário nas constantes.
 */
function agregarPorTopico(sessoes: LinhaBruta[], minimo: number): LinhaTopico[] {
  const porTopico = new Map<number, LinhaBruta[]>();
  for (const s of sessoes) {
    if (!s.topics) continue;
    const lista = porTopico.get(s.topics.id) ?? [];
    lista.push(s);
    porTopico.set(s.topics.id, lista);
  }

  const linhas: LinhaTopico[] = [];
  for (const [topicId, doTopico] of porTopico) {
    const niveis = doTopico
      .flatMap((s) => s.interactions.map((i) => i.nivel_dica))
      .filter((n): n is number => n !== null);

    const trocas = doTopico.reduce((soma, s) => soma + s.interactions.length, 0);

    linhas.push({
      topicId,
      topico: doTopico[0].topics!.nome,
      turmas: [
        ...new Set(
          doTopico
            .map((s) => (s.students ? `${s.students.serie} ${s.students.turma}`.trim() : null))
            .filter(Boolean),
        ),
      ] as string[],
      alunos: new Set(doTopico.map((s) => s.students?.id).filter(Boolean)).size,
      sessoes: doTopico.length,
      trocas,
      dicaMedia: media(niveis),
      percentualNivel3: niveis.length
        ? (niveis.filter((n) => n === 3).length / niveis.length) * 100
        : null,
      trocasPorSessao: doTopico.length ? trocas / doTopico.length : null,
      resolvidas: doTopico.filter((s) => s.resolved).length,
      confiavel: niveis.length >= minimo,
    });
  }

  // Mais difícil primeiro. Tópicos sem dado suficiente vão pro fim, pra não
  // ocupar o topo da tela com ruído.
  return linhas.sort((a, b) => {
    if (a.confiavel !== b.confiavel) return a.confiavel ? -1 : 1;
    return (b.dicaMedia ?? -1) - (a.dicaMedia ?? -1);
  });
}

export async function dificuldadePorTopico(filtro: Filtro = {}): Promise<LinhaTopico[]> {
  return agregarPorTopico(await puxarSessoes(filtro), MINIMO_CONFIAVEL);
}

function paraLinhaSessao(s: LinhaBruta): LinhaSessao {
  const niveis = s.interactions.map((i) => i.nivel_dica).filter((n): n is number => n !== null);
  return {
    sessionId: s.id,
    aluno: s.students?.nome ?? "—",
    turma: s.students ? `${s.students.serie} ${s.students.turma}`.trim() : "—",
    topico: s.topics?.nome ?? "—",
    trocas: s.interactions.length,
    dicaMedia: media(niveis),
    chegouNivel3: niveis.includes(3),
    resolvida: s.resolved,
    quando: s.started_at,
  };
}

export async function sessoesRecentes(filtro: Filtro = {}, limite = 40): Promise<LinhaSessao[]> {
  const sessoes = await puxarSessoes(filtro);
  return sessoes.slice(0, limite).map(paraLinhaSessao);
}

/* ------------------------------------------------------------------ *
 * Quem está travado agora
 * ------------------------------------------------------------------ */

export type AlunoTravado = {
  sessionId: number;
  aluno: string;
  turma: string;
  topico: string;
  trocas: number;
  dicaMedia: number;
  vezesNivel3: number;
  quando: string;
  /** Por que esta linha apareceu — o painel mostra isto pro professor. */
  motivo: string;
  gravidade: number;
};

/** Trocas mínimas antes de chamar alguém de travado. Abaixo disso é só o
 *  começo normal de uma conversa, não travamento. */
const TROCAS_MINIMAS_TRAVADO = 4;

/**
 * Sessões ABERTAS em que o aluno parece travado.
 *
 * Só sessões não resolvidas de propósito: uma sessão que o aluno fechou com
 * "Entendi!" pode ter tido dica média alta no meio do caminho e ainda assim
 * ter terminado bem — mostrar isso mandaria o professor atrás de um problema
 * que já se resolveu sozinho. O que interessa aqui é quem continua parado.
 *
 * Dois sinais, e a razão de serem dois: dica média alta sozinha engana (um
 * aluno que pergunta uma vez e leva nível 3 não está pior que um que precisou
 * de 20 trocas), e volume de trocas sozinho também (aluno tagarela). Cada
 * linha diz qual dos dois disparou.
 */
export async function alunosTravados(filtro: Filtro = {}, limite = 12): Promise<AlunoTravado[]> {
  const sessoes = await puxarSessoes(filtro);

  const travados: AlunoTravado[] = [];

  for (const s of sessoes) {
    if (s.resolved || !s.students || !s.topics) continue;

    const niveis = s.interactions
      .map((i) => i.nivel_dica)
      .filter((n): n is number => n !== null);

    if (niveis.length < TROCAS_MINIMAS_TRAVADO) continue;

    const dica = media(niveis)!;
    const vezesNivel3 = niveis.filter((n) => n === 3).length;

    // Escrito pra ser lido de bate-pronto, sem legenda: quem abre o painel pela
    // primeira vez não sabe o que é "nível 3".
    const motivos: string[] = [];
    if (dica >= 2) motivos.push("a Lu precisou ajudar muito");
    if (vezesNivel3 >= 2) motivos.push(`a Lu quase deu a resposta ${vezesNivel3}×`);
    if (niveis.length >= 12) motivos.push(`${niveis.length} interações sem concluir`);

    if (motivos.length === 0) continue;

    travados.push({
      sessionId: s.id,
      aluno: s.students.nome,
      turma: `${s.students.serie} ${s.students.turma}`.trim(),
      topico: s.topics.nome,
      trocas: s.interactions.length,
      dicaMedia: dica,
      vezesNivel3,
      quando: s.started_at,
      motivo: motivos.join(" · "),
      // Combina os dois sinais num número só, pra ordenar. A dica média pesa
      // mais que o volume: ajudar muito é o sintoma mais direto de travamento.
      gravidade: dica * 2 + vezesNivel3 + niveis.length / 10,
    });
  }

  return travados.sort((a, b) => b.gravidade - a.gravidade).slice(0, limite);
}

/* ------------------------------------------------------------------ *
 * Aluno por aluno
 * ------------------------------------------------------------------ */

/**
 * Uma linha da lista de alunos.
 *
 * Por que existe, tendo já "quem está travado": aquela lista é um alarme —
 * mostra só sessões ABERTAS que bateram um critério, e some quando o aluno
 * fecha a conversa. Esta é o histórico: todo aluno aparece, inclusive quem
 * fechou tudo com "Entendi!" depois de penar, e inclusive quem nunca abriu o
 * app. É a diferença entre "em quem olhar agora" e "como cada um está indo".
 */
export type LinhaAluno = {
  studentId: number;
  aluno: string;
  serie: string;
  turma: string;
  sessoes: number;
  /** Sessões ainda não resolvidas — conversas que o aluno deixou em aberto. */
  abertas: number;
  trocas: number;
  dicaMedia: number | null;
  percentualNivel3: number | null;
  resolvidas: number;
  /** Onde ESTE aluno penou mais. É a resposta pra "com o que ele teve mais dificuldade". */
  topicoMaisDificil: { topico: string; dicaMedia: number; confiavel: boolean } | null;
  ultimaAtividade: string | null;
  confiavel: boolean;
};

type LinhaAlunoBruta = { id: number; nome: string; serie: string | null; turma: string };

/** Todos os alunos do recorte, inclusive quem nunca estudou. Vem da tabela
 *  `students`, não das sessões — é isso que faz "ainda não estudou" aparecer. */
async function puxarAlunos(filtro: Filtro = {}): Promise<LinhaAlunoBruta[]> {
  const supabase = db();
  if (!supabase) return [];

  let consulta = supabase.from("students").select("id, nome, serie, turma");
  if (filtro.serie) consulta = consulta.eq("serie", filtro.serie);
  if (filtro.turma) consulta = consulta.eq("turma", filtro.turma);
  if (filtro.alunoId !== undefined) consulta = consulta.eq("id", filtro.alunoId);

  const { data, error } = await consulta;
  if (error) {
    console.error("[relatorios] falha ao listar alunos:", error.message);
    return [];
  }
  return (data ?? []) as LinhaAlunoBruta[];
}

/** As métricas que tanto a lista quanto a página de um aluno mostram. */
function resumir(sessoes: LinhaBruta[]) {
  const niveis = sessoes
    .flatMap((s) => s.interactions.map((i) => i.nivel_dica))
    .filter((n): n is number => n !== null);

  return {
    sessoes: sessoes.length,
    abertas: sessoes.filter((s) => !s.resolved).length,
    trocas: sessoes.reduce((soma, s) => soma + s.interactions.length, 0),
    dicaMedia: media(niveis),
    percentualNivel3: niveis.length
      ? (niveis.filter((n) => n === 3).length / niveis.length) * 100
      : null,
    resolvidas: sessoes.filter((s) => s.resolved).length,
    // puxarSessoes já vem ordenado por started_at desc, então a primeira é a
    // mais recente.
    ultimaAtividade: sessoes[0]?.started_at ?? null,
    confiavel: niveis.length >= MINIMO_CONFIAVEL_ALUNO,
  };
}

export async function listarAlunos(filtro: Filtro = {}): Promise<LinhaAluno[]> {
  const [alunos, sessoes] = await Promise.all([puxarAlunos(filtro), puxarSessoes(filtro)]);

  const porAluno = new Map<number, LinhaBruta[]>();
  for (const s of sessoes) {
    if (!s.students) continue;
    const lista = porAluno.get(s.students.id) ?? [];
    lista.push(s);
    porAluno.set(s.students.id, lista);
  }

  const linhas: LinhaAluno[] = alunos.map((a) => {
    const doAluno = porAluno.get(a.id) ?? [];
    const topicos = agregarPorTopico(doAluno, MINIMO_CONFIAVEL_ALUNO);

    // agregarPorTopico já ordena por dificuldade com os confiáveis na frente,
    // então o primeiro com média é o tópico mais difícil deste aluno.
    const pior = topicos.find((t) => t.dicaMedia !== null);

    return {
      studentId: a.id,
      aluno: a.nome,
      serie: a.serie ?? "—",
      turma: a.turma,
      ...resumir(doAluno),
      topicoMaisDificil: pior
        ? { topico: pior.topico, dicaMedia: pior.dicaMedia!, confiavel: pior.confiavel }
        : null,
    };
  });

  // Quem penou mais primeiro; médias pouco confiáveis depois; quem nunca
  // estudou no fim, em ordem alfabética. Sem isso, um aluno com uma única
  // troca de nível 3 apareceria acima de quem penou 20 trocas.
  const posicao = (l: LinhaAluno) => (l.sessoes === 0 ? 2 : l.confiavel ? 0 : 1);

  return linhas.sort((a, b) => {
    const pa = posicao(a);
    const pb = posicao(b);
    if (pa !== pb) return pa - pb;
    if (pa === 2) return a.aluno.localeCompare(b.aluno, "pt-BR");
    return (b.dicaMedia ?? -1) - (a.dicaMedia ?? -1);
  });
}

export type PainelAluno = LinhaAluno & {
  /** Dificuldade tópico a tópico, do mais difícil pro mais fácil. */
  topicos: LinhaTopico[];
  conversas: LinhaSessao[];
};

/** O painel de um aluno só. Devolve null se o id não existe. */
export async function carregarAluno(studentId: number): Promise<PainelAluno | null> {
  const filtro: Filtro = { alunoId: studentId };
  const [alunos, sessoes] = await Promise.all([puxarAlunos(filtro), puxarSessoes(filtro)]);

  const aluno = alunos[0];
  if (!aluno) return null;

  const topicos = agregarPorTopico(sessoes, MINIMO_CONFIAVEL_ALUNO);
  const pior = topicos.find((t) => t.dicaMedia !== null);

  return {
    studentId: aluno.id,
    aluno: aluno.nome,
    serie: aluno.serie ?? "—",
    turma: aluno.turma,
    ...resumir(sessoes),
    topicoMaisDificil: pior
      ? { topico: pior.topico, dicaMedia: pior.dicaMedia!, confiavel: pior.confiavel }
      : null,
    topicos,
    conversas: sessoes.map(paraLinhaSessao),
  };
}

export type Conversa = {
  aluno: string;
  turma: string;
  topico: string;
  resolvida: boolean;
  quando: string;
  trocas: { mensagem_aluno: string | null; resposta_ia: string; nivel_dica: number | null }[];
};

export async function carregarConversa(sessionId: number): Promise<Conversa | null> {
  const supabase = db();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("sessions")
    .select(
      "resolved, started_at, students!inner(nome, serie, turma), topics!inner(nome), interactions(mensagem_aluno, resposta_ia, nivel_dica, created_at)",
    )
    .eq("id", sessionId)
    .maybeSingle();

  if (error || !data) {
    if (error) console.error("[relatorios] falha ao carregar conversa:", error.message);
    return null;
  }

  const linha = data as unknown as {
    resolved: boolean;
    started_at: string;
    students: { nome: string; serie: string; turma: string };
    topics: { nome: string };
    interactions: {
      mensagem_aluno: string | null;
      resposta_ia: string;
      nivel_dica: number | null;
      created_at: string;
    }[];
  };

  return {
    aluno: linha.students.nome,
    turma: `${linha.students.serie} ${linha.students.turma}`.trim(),
    topico: linha.topics.nome,
    resolvida: linha.resolved,
    quando: linha.started_at,
    trocas: [...linha.interactions].sort((a, b) => a.created_at.localeCompare(b.created_at)),
  };
}
