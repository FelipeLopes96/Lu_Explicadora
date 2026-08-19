-- ============================================================
-- Lu Explicadora — schema (Fase 1 + login)
-- Cole isto inteiro no SQL Editor do Supabase e rode.
-- É idempotente: pode rodar de novo sem quebrar nada.
--
-- Se você já rodou a versão anterior deste arquivo, rode esta por cima:
-- as colunas novas (serie, senha_hash) e a tabela teachers são adicionadas
-- sem destruir o que existe, e há um bloco de migração mais abaixo.
-- ============================================================

-- ------------------------------------------------------------
-- Alunos
-- ------------------------------------------------------------
create table if not exists students (
  id          bigserial primary key,
  nome        text not null,
  turma       text not null,
  created_at  timestamptz not null default now()
);

-- Colunas do login. Adicionadas separadas do create pra que quem já rodou a
-- versão anterior receba as duas sem perder dados.
alter table students add column if not exists serie      text;
alter table students add column if not exists senha_hash text;

-- ------------------------------------------------------------
-- Migração: "turma" era um campo só ("6º A"). Agora são dois.
-- ------------------------------------------------------------

-- O índice antigo SAI ANTES do update, e a ordem aqui não é estética.
--
-- Ele é sobre (lower(nome), lower(turma)). O update abaixo reescreve `turma`
-- para a letra da turma, então duas linhas do mesmo aluno que antes eram
-- distintas por turma ("6º ano" e "6º ani", digitados por um typo) passam a ter
-- turma='A' as duas — e colidem no índice velho no meio da transação. O erro é
-- `duplicate key value violates unique constraint "students_nome_turma_uniq"`.
-- Derrubar o índice primeiro evita validar o dado novo com a regra antiga.
drop index if exists students_nome_turma_uniq;

-- Separa "6º ano A" em serie="6º ano" + turma="A". O que não casar com esse
-- formato (ex.: "6º ano", sem letra de turma) vira serie=<valor antigo> e
-- turma='A' — um chute, pra não perder o registro. Confira essas linhas no
-- painel depois de migrar.
-- Guardado por `where serie is null`: rodar de novo não mexe em nada.
update students s
   set serie = coalesce(x.partes[1], s.turma),
       turma = coalesce(x.partes[2], 'A')
  from (
    select id,
           regexp_match(turma, '^\s*(.+?)\s+([A-Za-z])\s*$') as partes
      from students
     where serie is null
  ) x
 where s.id = x.id;

-- Rede de segurança pra qualquer linha que o passo acima não tenha alcançado.
update students set serie = 'não informada' where serie is null;

alter table students alter column serie set not null;

-- O aluno agora é o trio (nome, série, turma). O índice antigo era só
-- (nome, turma) e passa a ser insuficiente: "Ana" do 6º A e "Ana" do 7º A
-- colidiriam quando a turma virou só a letra.
--
-- Se ESTE create falhar por duplicidade, você tem dois registros que são a
-- mesma pessoa na mesma turma. Ache-os com:
--
--   select lower(nome), lower(serie), lower(turma), count(*), array_agg(id)
--     from students
--    group by 1,2,3 having count(*) > 1;
--
-- e decida qual fica. Apagar leva junto as sessões e conversas daquele id.
create unique index if not exists students_nome_serie_turma_uniq
  on students (lower(nome), lower(serie), lower(turma));

-- ⚠️ senha_hash fica NULLABLE de propósito, por causa das linhas do piloto,
-- criadas quando não havia senha. O app trata assim: um aluno cujo registro
-- não tem senha pode DEFINIR uma no primeiro cadastro, adotando o histórico.
-- Isso preserva as conversas do piloto — e é também uma brecha: quem souber o
-- nome de um colega do piloto pode reivindicar a conta dele antes do dono.
--
-- Se você não precisa do histórico do piloto, feche a brecha agora:
--
--   delete from students where senha_hash is null;
--
-- (As sessões e conversas desses alunos somem junto, por causa do cascade.)

-- ------------------------------------------------------------
-- Professores
-- ------------------------------------------------------------
-- Substitui a senha única compartilhada por conta individual. Isso é o que
-- torna possível saber QUEM leu a conversa de um aluno, e revogar uma pessoa
-- sem trocar a senha da escola inteira.
--
-- Criar conta exige o código de convite (PROFESSOR_CODIGO no .env.local), que
-- não fica aqui no banco — é o que impede um aluno de se autopromover.
create table if not exists teachers (
  id          bigserial primary key,
  nome        text not null,
  email       text not null,
  senha_hash  text not null,
  created_at  timestamptz not null default now()
);

create unique index if not exists teachers_email_uniq on teachers (lower(email));

-- ------------------------------------------------------------
-- Tópicos
-- ------------------------------------------------------------
-- ATENÇÃO: o conteúdo NÃO vive aqui. A fonte de verdade são os arquivos
-- conteudo/<slug>.md no repositório. Esta tabela guarda só os metadados,
-- pra que `sessions.topic_id` tenha o que referenciar. As linhas são criadas
-- automaticamente pelo app a partir dos arquivos .md — você não insere à mão.
create table if not exists topics (
  id          bigserial primary key,
  slug        text not null unique,
  nome        text not null,
  ordem       int  not null default 0,
  created_at  timestamptz not null default now()
);

-- ------------------------------------------------------------
-- Sessões e trocas
-- ------------------------------------------------------------
-- Uma sessão = um aluno estudando um tópico.
create table if not exists sessions (
  id          bigserial primary key,
  student_id  bigint not null references students(id) on delete cascade,
  topic_id    bigint not null references topics(id)   on delete cascade,
  started_at  timestamptz not null default now(),
  resolved    boolean not null default false
);

-- Só uma sessão aberta por aluno+tópico. É isso que permite o aluno fechar a
-- aba e voltar de onde parou, em vez de criar sessão nova a cada refresh.
create unique index if not exists sessions_abertas_uniq
  on sessions (student_id, topic_id) where not resolved;

create index if not exists sessions_student_idx on sessions (student_id);
create index if not exists sessions_topic_idx   on sessions (topic_id);

-- Cada troca de mensagem. `mensagem_aluno` é null na abertura da conversa
-- (a Lu fala primeiro, o aluno ainda não escreveu nada).
create table if not exists interactions (
  id              bigserial primary key,
  session_id      bigint not null references sessions(id) on delete cascade,
  mensagem_aluno  text,
  resposta_ia     text not null,
  -- 0 = sem dica | 1 = pergunta que direciona | 2 = pista concreta
  -- 3 = exemplo análogo ou reexplicação | null = a Lu não classificou
  nivel_dica      int check (nivel_dica between 0 and 3),
  created_at      timestamptz not null default now()
);

create index if not exists interactions_session_idx
  on interactions (session_id, created_at);

-- ============================================================
-- Segurança
-- ============================================================
-- Todo acesso ao banco acontece no servidor (API Routes do Next), usando a
-- SERVICE_ROLE key — que ignora RLS. O navegador do aluno nunca fala com o
-- Supabase direto.
--
-- Por isso: RLS ligado e NENHUMA policy. Resultado: se a anon key vazar,
-- ela não lê nem escreve nada. É o padrão mais seguro pra este desenho.
--
-- Os hashes de senha moram em students.senha_hash e teachers.senha_hash. São
-- scrypt com salt por linha (ver src/lib/senha.ts) — quem obtiver um dump não
-- consegue reverter, mas isso não é licença pra deixar o dump circular.
alter table students     enable row level security;
alter table teachers     enable row level security;
alter table topics       enable row level security;
alter table sessions     enable row level security;
alter table interactions enable row level security;

-- ============================================================
-- Consultas úteis (o que o painel calcula, em SQL)
-- ============================================================

-- Dificuldade por tópico: quanto a Lu precisou ajudar, em média.
--
-- select t.nome,
--        count(*)                                    as trocas,
--        round(avg(i.nivel_dica)::numeric, 2)        as dica_media,
--        count(*) filter (where i.nivel_dica = 3)    as vezes_no_nivel_3
--   from interactions i
--   join sessions s on s.id = i.session_id
--   join topics   t on t.id = s.topic_id
--  where i.nivel_dica is not null
--  group by t.nome
--  order by dica_media desc nulls last;

-- Alunos travados: dica média alta e sessão ainda aberta.
--
-- select st.nome, st.serie, st.turma, t.nome as topico,
--        count(*)                             as trocas,
--        round(avg(i.nivel_dica)::numeric, 2) as dica_media
--   from interactions i
--   join sessions s  on s.id = i.session_id
--   join students st on st.id = s.student_id
--   join topics   t  on t.id = s.topic_id
--  where i.nivel_dica is not null and not s.resolved
--  group by st.id, st.nome, st.serie, st.turma, t.nome
-- having avg(i.nivel_dica) >= 2 and count(*) >= 4
--  order by dica_media desc;

-- Dificuldade por série/turma e tópico: onde a turma inteira travou.
--
-- select st.serie, st.turma, t.nome,
--        round(avg(i.nivel_dica)::numeric, 2) as dica_media,
--        count(distinct st.id)                as alunos
--   from interactions i
--   join sessions s  on s.id = i.session_id
--   join students st on st.id = s.student_id
--   join topics   t  on t.id = s.topic_id
--  where i.nivel_dica is not null
--  group by st.serie, st.turma, t.nome
--  order by dica_media desc nulls last;
