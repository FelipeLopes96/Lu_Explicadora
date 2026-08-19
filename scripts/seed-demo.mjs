/**
 * Popula o banco com uma turma fictícia, pra avaliar o painel do professor sem
 * gastar chamada de API nem esperar aluno de verdade aparecer.
 *
 *   npm run seed            → cria
 *   npm run seed -- --limpar → apaga exatamente o que criou
 *
 * As conversas são escritas à mão, não geradas: o painel promete que "o número
 * diz onde travou, a conversa diz por quê", e isso só dá pra julgar lendo um
 * diálogo que parece um diálogo. Todas seguem a regra da Lu — ela nunca entrega
 * a resposta.
 *
 * Nada aqui é aleatório entre execuções: o PRNG tem semente fixa, então rodar
 * de novo produz o mesmo painel e a gente consegue conversar sobre os mesmos
 * números.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

/* ------------------------------------------------------------------ *
 * Ambiente
 * ------------------------------------------------------------------ */

const RAIZ = path.resolve(import.meta.dirname, "..");
for (const linha of fs.readFileSync(path.join(RAIZ, ".env.local"), "utf-8").split(/\r?\n/)) {
  const m = linha.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const url = process.env.SUPABASE_URL?.replace(/\/+(rest\/v1)?\/*$/, "");
if (!url || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Faltam SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY no .env.local.");
  process.exit(1);
}
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

/* ------------------------------------------------------------------ *
 * Alunos fictícios
 * ------------------------------------------------------------------ */

/**
 * A lista É o identificador. `--limpar` apaga casando (nome, série, turma)
 * exatamente contra estas linhas — nada de prefixo "SEED" no nome, que
 * atrapalharia justamente a avaliação da tela, nem coluna extra no schema só
 * pra marcar dado de demonstração.
 */
const ALUNOS = [
  { nome: "Ana Clara Ribeiro", serie: "6º ano", turma: "A" },
  { nome: "Bruno Tavares", serie: "6º ano", turma: "A" },
  { nome: "Caio Mendonça", serie: "6º ano", turma: "A" },
  { nome: "Daniela Prado", serie: "6º ano", turma: "A" },
  { nome: "Eduardo Salles", serie: "6º ano", turma: "A" },
  { nome: "Fernanda Lopes", serie: "6º ano", turma: "B" },
  { nome: "Gustavo Nunes", serie: "6º ano", turma: "B" },
  { nome: "Helena Ferraz", serie: "6º ano", turma: "B" },
  { nome: "Igor Bastos", serie: "6º ano", turma: "B" },
  { nome: "Júlia Antunes", serie: "7º ano", turma: "A" },
  { nome: "Kauã Moreira", serie: "7º ano", turma: "A" },
  { nome: "Larissa Chaves", serie: "7º ano", turma: "A" },
  { nome: "Miguel Andrade", serie: "7º ano", turma: "B" },
  { nome: "Natália Vieira", serie: "7º ano", turma: "B" },
  { nome: "Otávio Rangel", serie: "8º ano", turma: "A" },
];

/* ------------------------------------------------------------------ *
 * Diálogos
 * ------------------------------------------------------------------ */

/**
 * Cada item: [mensagem do aluno (null só na abertura), resposta da Lu, nível].
 *
 * Cada tópico tem duas trilhas, e a diferença entre elas é o que faz o painel
 * ter o que mostrar:
 *
 * - `fluido`  — o aluno vai entendendo. A Lu pergunta e cutuca; os níveis ficam
 *               em 0 e 1.
 * - `travado` — o aluno não destrava. A Lu escala pra pista concreta (2) e
 *               reexplicação por analogia (3). É esta trilha que produz as
 *               linhas de "quem está travado agora".
 *
 * Sem a segunda trilha, todo tópico converge pra dica média perto de 1 e o
 * painel fica liso — foi exatamente o que aconteceu na primeira versão deste
 * script, e por isso ela existe. Quem não tem `travado` cai no `fluido`.
 */
const DIALOGOS = {};

const FLUIDO = {
  "figuras-de-linguagem": [
    [null, "Oi! Hoje a gente vai mexer com figuras de linguagem. Antes de qualquer definição: quando alguém diz que está \"morrendo de fome\", essa pessoa está mesmo morrendo?", 0],
    ["não né kkkk", "Isso! E por que a gente entende na hora o que ela quis dizer, mesmo sabendo que não é literal?", 0],
    ["pq é exagero", "Exatamente. Esse exagero de propósito tem nome. Olha estas duas: \"chorei um rio de lágrimas\" e \"esperei uma eternidade\". O que elas têm em comum com a sua fome?", 1],
    ["sao tudo exagero tbm", "São. Esse recurso se chama hipérbole. Agora muda a chave: \"A Lua é um guerreiro prateado\". Aqui tem exagero?", 1],
    ["acho que sim", "Vamos testar. Exagero é aumentar uma quantidade. Nessa frase, o que está sendo aumentado?", 1],
    ["sei la, o tamanho da lua?", "A frase não fala de tamanho. Ela diz que a Lua *é* outra coisa. Que coisa?", 2],
    ["um guerreiro", "Isso. Então em vez de exagerar, a frase está trocando uma coisa por outra. Compara com \"o veado corria «como» uma flecha\" — o que muda entre as duas?", 2],
    ["na da lua nao tem o como", "Achou a diferença que importa. Com \"como\", é comparação. Sem o \"como\", afirmando direto que uma coisa é a outra, é metáfora. Testa: \"meu irmão é um leão\" — qual das duas?", 2],
    ["metafora", "Isso mesmo! E \"meu irmão é corajoso como um leão\"?", 1],
    ["comparação", "Fechou. Explica com suas palavras pra eu ver se pegou: como você faz pra saber se é metáfora ou comparação?", 1],
  ],
  "coesao-textual": [
    [null, "Oi! Vamos falar de coesão. Lê isto e me diz o que te incomoda: \"Naiá amava a Lua. Naiá passava as noites acordada. Naiá correu para o lago. Naiá caiu no lago.\"", 0],
    ["ta repetindo naia toda hora", "Achou de primeira. E o que você faria pra melhorar, sem perder a informação?", 0],
    ["tirava alguns naia", "Se você simplesmente apagar, a frase fica \"amava a Lua. passava as noites\" — some o sujeito. Então não é apagar, é *trocar por outra coisa*. Que palavra pode ocupar o lugar de \"Naiá\"?", 1],
    ["ela", "Isso! \"Ela\" retoma \"Naiá\" sem repetir. Como se chama essa classe de palavra?", 1],
    ["pronome", "Pronome pessoal, isso. Agora olha esta reescrita: \"...mas «a jovem» não as ouviu\". Aqui não foi pronome. O que foi?", 1],
    ["outro nome pra ela", "Exato — um sinônimo, ou uma expressão equivalente. E tem uma vantagem sobre o \"ela\": além de não repetir, ela acrescenta uma informação. Qual?", 2],
    ["que ela é jovem", "Isso. Última: na frase \"as anciãs avisaram-«na»\", esse \"na\" está no lugar de quem?", 1],
    ["das anciãs?", "Cuidado. Quem avisou foram as anciãs. O \"na\" está no lugar de quem *recebeu* o aviso. Quem recebeu?", 2],
    ["a naia", "Isso! Agora me explica: por que trocar palavras repetidas por pronomes deixa o texto melhor?", 1],
  ],
  "substantivos-e-adjetivos-na-oracao": [
    [null, "Oi! Vamos destrinchar uma frase: \"O jabuti astuto venceu o veado orgulhoso\". Pra começar, qual é o verbo?", 0],
    ["venceu", "Isso! Agora pergunta pro verbo: quem venceu?", 0],
    ["o jabuti astuto", "Esse é o sujeito. Dentro dele tem duas palavras que fazem trabalhos diferentes. Qual das duas você não poderia tirar sem a frase perder o sentido?", 1],
    ["jabuti", "Isso — \"jabuti\" é o núcleo. E \"astuto\", o que ele faz ali?", 1],
    ["fala como o jabuti é", "Exatamente, caracteriza. Isso é adjetivo. Agora testa em outra: \"As lendas antigas contavam histórias\". Qual o núcleo do sujeito?", 1],
    ["lendas", "Isso! E se eu trocar \"lendas\" por \"contos\", o que mais precisa mudar na frase?", 1],
    ["nada?", "Tenta escrever a frase inteira com \"contos\" e lê em voz alta: \"Os contos antigas contavam...\". Soa certo?", 2],
    ["ah tem que ser antigos", "Isso! O adjetivo acompanha o substantivo em gênero e número. Como se chama essa regra?", 1],
    ["concordancia", "Concordância nominal. Explica pra mim com suas palavras por que ela existe.", 1],
  ],
  "leitura-de-contos-e-lendas": [
    [null, "Oi! Antes de ler a lenda da Vitória-Régia, uma pergunta: quando uma história começa com \"Há muito tempo\", isso te diz o ano exato em que ela aconteceu?", 0],
    ["não", "E por que você acha que quem conta escolhe uma abertura assim, em vez de dar a data?", 0],
    ["pq ninguem sabe quando foi", "Boa parte disso. E tem outro motivo: assim a história serve pra qualquer época. Agora, lendo a lenda: o que ela está tentando explicar?", 1],
    ["como surgiu a vitoria regia", "Isso! E repara: ela explica isso do jeito de um cientista ou de outro jeito?", 1],
    ["de outro jeito, com historia", "Exatamente. Que tipo de coisa aparece nela que não apareceria num texto de ciências?", 1],
    ["a lua virando guerreiro", "Isso. Como se chama esse recurso de dar sentimento e vontade a uma coisa da natureza?", 2],
  ],
  "recursos-sonoros-e-ritmo": [
    [null, "Oi! Lê este verso em voz alta: \"O vento veloz volta a ventar\". Que som se repete?", 0],
    ["o v", "Isso! E por que você acha que o poeta escolheu justo o \"v\" pra falar de vento?", 0],
    ["pq parece o barulho do vento", "Exatamente — o som imita a coisa. Isso se chama aliteração. Agora este: \"A água clara rola na areia\". Também é aliteração?", 1],
    ["acho que sim", "Compara: no primeiro se repetia uma consoante. Aqui, o que se repete?", 1],
    ["o a", "E o \"a\" é consoante ou vogal?", 1],
    ["vogal", "Então é o outro recurso: assonância. Guarda assim — consoante é aliteração, vogal é assonância. Testa: \"tempestade racha a rocha\". Qual dos dois?", 1],
    ["aliteração do r", "Isso! Achou sozinho.", 0],
  ],
  "variacao-linguistica": [
    [null, "Oi! Lê esta frase: \"Os homem antigo contava uns causo assustador\". O que você acha dela?", 0],
    ["ta toda errada", "Entendo por que você disse isso. Deixa eu perguntar de outro jeito: você conseguiu entender o que ela quis dizer?", 1],
    ["consegui", "Então ela cumpriu o trabalho de comunicar. Se comunicou, \"errada\" é a melhor palavra pra descrever ela?", 1],
    ["sei la, mas na escola nao pode escrever assim", "Aí você tocou no ponto certo. Numa redação escolar, não. Mas e num causo contado pelo avô na roça — soaria estranho ele falar de outro jeito?", 1],
    ["nao, ia ficar esquisito", "Isso. Então o que muda não é certo e errado, é o quê?", 2],
    ["a situação", "Exatamente — a situação. Como você chamaria a variedade que a escola pede nas redações?", 2],
  ],
  "texto-teatral-rubricas-e-pontuacao": [
    [null, "Oi! Numa peça de teatro, olha este trecho: NAIÁ — (fala baixinho, com voz trêmula) — Guerreiro da Lua... Onde você se esconde?... O que está entre parênteses o ator fala em voz alta?", 0],
    ["não", "Isso! Então pra que serve aquilo ali?", 0],
    ["pra dizer como ele tem que falar", "Exatamente. Isso se chama rubrica. E as reticências no fim da fala — o que elas pedem do ator?", 1],
    ["que ele fale devagar", "Perto. Além da velocidade, elas passam um sentimento. Lê a fala em voz alta com as reticências e depois sem. Que diferença você sente?", 1],
    ["com elas parece mais triste", "Isso! Reticências dão hesitação, dúvida, tristeza. E se fosse \"Naiá! Pare!\" com exclamação, que sentimento seria?", 1],
    ["desespero", "Isso mesmo.", 0],
  ],
  "poesia-visual-e-multimodal": [
    [null, "Oi! Imagina um poema sobre o tempo em que as palavras são escritas formando o desenho de uma ampulheta. Por que o poeta faria isso?", 0],
    ["pra ficar bonito", "Pode ser parte. Mas tem um motivo mais forte: ampulheta serve pra quê?", 1],
    ["marcar o tempo", "Isso! E o poema fala de quê?", 1],
    ["do tempo tbm", "Então o desenho e as palavras estão dizendo a mesma coisa, cada um do seu jeito. Nesse poema, as palavras vão diminuindo e clareando conforme descem. Que sensação isso passa?", 1],
    ["que ta sumindo", "Isso — como o tempo que passa e some.", 0],
  ],
  "oficina-de-criacao-poetica": [
    [null, "Oi! Vamos escrever uma quadra. Primeiro passo: escolhe um elemento da natureza — vento, chuva, lua ou mar.", 0],
    ["chuva", "Boa. Agora me dá três substantivos ligados à chuva.", 0],
    ["gota, poça, trovão", "Ótimos. Agora quatro adjetivos que combinem com eles — mas foge de \"bonito\" e \"legal\", que não constroem imagem.", 1],
    ["fria, escura, alta, molhada", "\"Molhada\" pra chuva é meio óbvio, né? A chuva já é molhada. Troca esse por um que surpreenda.", 1],
    ["teimosa", "Essa é boa! Chuva teimosa dá imagem. Agora tenta o primeiro verso usando uma dessas palavras.", 1],
  ],
  "da-escrita-a-performance": [
    [null, "Oi! Você vai declamar um poema pra turma. Antes de pensar na voz: se a personagem está com medo, seu corpo fica como?", 0],
    ["encolhido", "Isso! E a voz — alta e firme, ou de outro jeito?", 0],
    ["baixinha e tremendo", "Exatamente. Agora o contrário: o veado orgulhoso do conto, como ele ficaria de pé?", 1],
    ["todo empinado", "Isso mesmo. Última: por que uma pausa no meio da fala pode dizer mais que uma palavra?", 1],
  ],
};

/** O aluno que não destrava. Níveis altos, e a sessão fica aberta. */
const TRAVADO = {
  "figuras-de-linguagem": [
    [null, "Oi! Hoje é figuras de linguagem. Pra começar: quando alguém diz \"estou morrendo de fome\", essa pessoa está morrendo mesmo?", 0],
    ["nao sei", "Pensa numa vez que você falou isso. Você foi pro hospital depois?", 1],
    ["nao", "Então a frase não é pra ser lida ao pé da letra. Ela aumenta o tamanho da fome pra mostrar que era muita. Isso tem nome: hipérbole. Agora olha \"A Lua é um guerreiro prateado\" — aqui também tem exagero?", 2],
    ["acho que sim", "Vamos testar com cuidado. Exagero aumenta uma quantidade — muita fome, muito tempo, muita lágrima. Nessa frase da Lua, que quantidade está sendo aumentada?", 2],
    ["nao entendi", "Deixa eu trocar o exemplo. \"Comi um caminhão de arroz\" — o que foi exagerado ali?", 3],
    ["a quantidade de arroz", "Isso! Agora volta: \"A Lua é um guerreiro\". Que quantidade foi exagerada?", 2],
    ["nenhuma?", "Isso mesmo — nenhuma. Então não é hipérbole. A frase está fazendo outra coisa: dizendo que uma coisa É outra. Compara com \"o veado corria como uma flecha\". O que existe numa e não existe na outra?", 2],
    ["sao parecidas", "São mesmo, e é aí que quase todo mundo tropeça. Olha só as palavras, uma por uma. Na do veado tem uma palavrinha que não tem na da Lua. Qual?", 2],
    ["nao acho", "É a palavra \"como\". \"O veado corria «como» uma flecha\" / \"A Lua «é» um guerreiro\". Com \"como\" a gente chama de comparação; sem ele, afirmando direto, é metáfora. Testa: \"meu irmão é um leão\".", 3],
    ["comparação", "Quase — mas procura o \"como\" nessa frase. Ele está lá?", 2],
    ["nao", "Então, pela regra que a gente acabou de montar, é qual das duas?", 2],
    ["metafora?", "Isso! Agora me diz com suas palavras: qual é o teste pra saber se é uma ou outra?", 2],
  ],
  "coesao-textual": [
    [null, "Oi! Lê isto: \"Naiá amava a Lua. Naiá passava as noites acordada. Naiá correu para o lago. Naiá caiu no lago.\" O que te incomoda aí?", 0],
    ["nada", "Lê em voz alta, devagar. Quantas vezes você falou a palavra \"Naiá\"?", 1],
    ["4", "E soou bem ouvir o mesmo nome quatro vezes seguidas?", 1],
    ["nao muito", "Pois é. O problema é a repetição. Como você resolveria?", 1],
    ["tirando os naia", "Testa: apaga e lê o que sobra — \"amava a Lua. passava as noites acordada.\" Ficou faltando alguma coisa?", 2],
    ["ficou estranho", "Sumiu quem fazia a ação. Então não é apagar, é *substituir*. Que palavrinha pode ficar no lugar de \"Naiá\" sem repetir o nome?", 2],
    ["nao sei", "Pensa em como você fala de uma amiga sua sem repetir o nome dela toda hora. \"A Júlia chegou. ___ sentou do meu lado.\" O que entra no espaço?", 3],
    ["ela", "Isso! E na frase da Naiá, funciona igual?", 2],
    ["acho que sim", "Escreve pra mim a segunda frase usando \"ela\".", 2],
    ["ela passava as noites acordada", "Isso! Essa é a ideia toda. Esse tipo de palavra que substitui o nome se chama pronome. Agora a parte difícil: \"as anciãs avisaram-«na»\". Esse \"na\" está no lugar de quem?", 2],
    ["das anciãs", "Cuidado com a armadilha. Quem *avisou* foram as anciãs. O \"na\" é quem *foi avisada*. Reescreve a frase inteira sem abreviação: as anciãs avisaram quem?", 3],
    ["a naia", "Isso! Então \"na\" está no lugar de Naiá. Consegue me dizer por que a gente usa isso em vez de repetir o nome?", 2],
    ["pra nao repetir", "Isso. E além de não repetir, o texto fica mais leve de ler.", 1],
  ],
  "variacao-linguistica": [
    [null, "Oi! Lê esta frase: \"Os homem antigo contava uns causo assustador\". O que você acha dela?", 0],
    ["ta errada", "Deixa eu perguntar diferente: você entendeu o que ela quis dizer?", 1],
    ["entendi mas ta errada", "Entendeu, então ela comunicou. Agora pensa: qual é o trabalho principal de uma frase?", 1],
    ["falar certo", "Hmm. O trabalho principal é fazer a outra pessoa entender. Se ela te fez entender, ela cumpriu o trabalho — mesmo sem seguir a regra da escola. Faz sentido?", 2],
    ["mais ou menos", "Vou por outro caminho. Você fala com seus amigos do mesmo jeito que fala com a diretora?", 3],
    ["nao", "E quando você fala com seus amigos, você está falando errado?", 2],
    ["nao, é so mais solto", "Exatamente! É a mesma coisa aqui. Aquela frase é de um senhor da roça contando causo — o jeito dele é solto, como o seu com os amigos. Não é erro, é o quê?", 2],
    ["um jeito diferente", "Isso! Um jeito diferente conforme a situação e o lugar. Agora: numa redação da escola, qual jeito você usaria?", 2],
    ["o certo", "Quase. Não é \"o certo\" — é o adequado *àquela* situação. Ele tem nome: norma-padrão. Por que a escola pede ela nas redações?", 2],
  ],
};

for (const slug of Object.keys(FLUIDO)) {
  DIALOGOS[slug] = { fluido: FLUIDO[slug], travado: TRAVADO[slug] ?? FLUIDO[slug] };
}

/* ------------------------------------------------------------------ *
 * O roteiro: quem estudou o quê, e como foi
 * ------------------------------------------------------------------ */

/**
 * [índice do aluno, slug, trilha, quantas trocas, resolvida, dias atrás]
 *
 * Desenhado pra que o painel conte uma história em vez de mostrar ruído:
 * - "figuras-de-linguagem" é o tópico mais difícil (4 sessões travadas)
 * - "coesao-textual" vem em seguida
 * - "recursos-sonoros-e-ritmo" é o fácil, quase tudo nível 0-1
 * - quem trava NÃO conclui, e por isso aparece em "quem está travado agora"
 * - "da-escrita-a-performance" fica com 4 trocas → etiqueta "poucos dados"
 */
const ROTEIRO = [
  // 6º A — a turma que mais usou
  [0, "figuras-de-linguagem", "fluido", 10, true, 9],
  [0, "coesao-textual", "fluido", 6, true, 5],
  [0, "recursos-sonoros-e-ritmo", "fluido", 5, true, 2],
  [1, "figuras-de-linguagem", "travado", 12, false, 3], // trava
  [1, "substantivos-e-adjetivos-na-oracao", "fluido", 9, true, 8],
  [2, "figuras-de-linguagem", "travado", 9, false, 2], // trava
  [2, "leitura-de-contos-e-lendas", "fluido", 6, true, 11],
  [3, "coesao-textual", "travado", 13, false, 1], // trava (volume)
  [3, "recursos-sonoros-e-ritmo", "fluido", 4, true, 7],
  [4, "substantivos-e-adjetivos-na-oracao", "fluido", 5, true, 6],
  [4, "figuras-de-linguagem", "fluido", 6, true, 4],

  // 6º B
  [5, "figuras-de-linguagem", "travado", 10, false, 2], // trava
  [5, "coesao-textual", "fluido", 7, true, 6],
  [6, "leitura-de-contos-e-lendas", "fluido", 5, true, 10],
  [6, "recursos-sonoros-e-ritmo", "fluido", 7, true, 3],
  [7, "substantivos-e-adjetivos-na-oracao", "fluido", 8, true, 5],
  [7, "variacao-linguistica", "fluido", 6, true, 2],
  [8, "coesao-textual", "travado", 11, false, 1], // trava
  [8, "poesia-visual-e-multimodal", "fluido", 5, true, 8],

  // 7º A
  [9, "variacao-linguistica", "fluido", 6, true, 4],
  [9, "texto-teatral-rubricas-e-pontuacao", "fluido", 6, true, 2],
  [10, "figuras-de-linguagem", "travado", 8, true, 7], // penou, mas concluiu
  [10, "oficina-de-criacao-poetica", "fluido", 5, true, 3],
  [11, "coesao-textual", "fluido", 6, true, 5],
  [11, "recursos-sonoros-e-ritmo", "fluido", 6, true, 1],

  // 7º B
  [12, "texto-teatral-rubricas-e-pontuacao", "fluido", 5, true, 6],
  [12, "leitura-de-contos-e-lendas", "fluido", 6, true, 2],
  [13, "poesia-visual-e-multimodal", "fluido", 5, true, 4],
  [13, "variacao-linguistica", "travado", 9, false, 1], // trava

  // 8º A — usou pouco
  [14, "oficina-de-criacao-poetica", "fluido", 5, true, 3],
  [14, "da-escrita-a-performance", "fluido", 4, true, 2],
];

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

function lerTopicos() {
  const pasta = path.join(RAIZ, "conteudo");
  return fs
    .readdirSync(pasta)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const txt = fs.readFileSync(path.join(pasta, f), "utf-8");
      const bloco = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const meta = Object.fromEntries(
        bloco[1]
          .split(/\r?\n/)
          .filter((l) => l.includes(":"))
          .map((l) => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim()]),
      );
      return { slug: f.replace(/\.md$/, ""), nome: meta.nome, ordem: Number(meta.ordem) };
    });
}

async function limpar() {
  // Casa (nome, série, turma) contra a lista — não toca em nenhum aluno real.
  let apagados = 0;
  for (const a of ALUNOS) {
    const { data } = await db
      .from("students")
      .select("id")
      .eq("nome", a.nome)
      .eq("serie", a.serie)
      .eq("turma", a.turma);
    for (const linha of data ?? []) {
      await db.from("students").delete().eq("id", linha.id); // cascade leva sessões e trocas
      apagados++;
    }
  }
  console.log(`Removidos ${apagados} alunos fictícios (sessões e conversas junto).`);
}

async function semear() {
  const topicos = lerTopicos();
  const { data: tRows, error: tErro } = await db
    .from("topics")
    .upsert(topicos, { onConflict: "slug" })
    .select("id, slug");
  if (tErro) throw new Error("falha ao gravar tópicos: " + tErro.message);
  const idDoTopico = Object.fromEntries(tRows.map((t) => [t.slug, t.id]));

  await limpar(); // idempotente: rodar duas vezes não duplica

  const { data: aRows, error: aErro } = await db
    .from("students")
    .insert(ALUNOS.map((a) => ({ ...a, senha_hash: null })))
    .select("id, nome");
  if (aErro) throw new Error("falha ao gravar alunos: " + aErro.message);

  const agora = Date.now();
  let sessoes = 0;
  let trocas = 0;

  for (const [iAluno, slug, trilha, quantas, resolvida, diasAtras] of ROTEIRO) {
    const dialogo = DIALOGOS[slug]?.[trilha];
    if (!dialogo) throw new Error(`sem diálogo "${trilha}" escrito pro tópico "${slug}"`);
    if (quantas > dialogo.length) {
      throw new Error(
        `roteiro pede ${quantas} trocas de "${slug}/${trilha}", que só tem ${dialogo.length}`,
      );
    }

    const inicio = agora - diasAtras * 86400000 - 3600000;
    const { data: s, error: sErro } = await db
      .from("sessions")
      .insert({
        student_id: aRows[iAluno].id,
        topic_id: idDoTopico[slug],
        resolved: resolvida,
        started_at: new Date(inicio).toISOString(),
      })
      .select("id")
      .single();
    if (sErro) throw new Error("falha ao gravar sessão: " + sErro.message);

    const recorte = dialogo.slice(0, Math.min(quantas, dialogo.length));
    const { error: iErro } = await db.from("interactions").insert(
      recorte.map(([aluno, lu, nivel], i) => ({
        session_id: s.id,
        mensagem_aluno: aluno,
        resposta_ia: lu,
        nivel_dica: nivel,
        // ~90s entre trocas, pra conversa ficar em ordem legível no painel
        created_at: new Date(inicio + i * 90000).toISOString(),
      })),
    );
    if (iErro) throw new Error("falha ao gravar trocas: " + iErro.message);

    sessoes++;
    trocas += recorte.length;
  }

  console.log(`Criados ${aRows.length} alunos, ${sessoes} sessões e ${trocas} trocas.`);
  console.log("Abra /professor pra ver o painel.");
  console.log("Pra desfazer:  npm run seed -- --limpar");
}

const alvo = process.argv.includes("--limpar") ? limpar : semear;
alvo().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
