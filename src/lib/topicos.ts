import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";

/**
 * Os arquivos `conteudo/<slug>.md` são a FONTE DE VERDADE dos tópicos.
 * A tabela `topics` no banco guarda só metadados, e é preenchida a partir
 * daqui. Adicionar um tópico = criar um .md. Não precisa mexer em SQL.
 *
 * Cada arquivo começa com um front-matter:
 *
 *   ---
 *   nome: Sujeito e Predicado
 *   ordem: 1
 *   resumo: De quem a frase fala e o que ela diz sobre isso.
 *   ---
 */

export type Topico = {
  slug: string;
  nome: string;
  ordem: number;
  resumo: string;
};

export type TopicoComConteudo = Topico & { conteudo: string };

const PASTA = path.join(process.cwd(), "conteudo");

/**
 * Front-matter mínimo: `chave: valor` por linha, entre duas linhas de `---`.
 * Deliberadamente sem dependência de YAML — não precisamos de listas nem
 * aninhamento, e uma lib a menos é uma lib a menos pra manter.
 */
function separarFrontMatter(bruto: string): { meta: Record<string, string>; corpo: string } {
  const texto = bruto.replace(/^﻿/, ""); // BOM, se o arquivo veio do Windows
  const match = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, corpo: texto };

  const meta: Record<string, string> = {};
  for (const linha of match[1].split(/\r?\n/)) {
    const sep = linha.indexOf(":");
    if (sep === -1) continue;
    const chave = linha.slice(0, sep).trim();
    if (chave) meta[chave] = linha.slice(sep + 1).trim();
  }
  return { meta, corpo: texto.slice(match[0].length) };
}

function humanizar(slug: string): string {
  const s = slug.replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export async function carregarTopico(slug: string): Promise<TopicoComConteudo | null> {
  // Barreira contra path traversal: o slug vem da URL.
  if (!/^[a-z0-9-]+$/.test(slug)) return null;

  let bruto: string;
  try {
    bruto = await readFile(path.join(PASTA, `${slug}.md`), "utf-8");
  } catch {
    return null;
  }

  const { meta, corpo } = separarFrontMatter(bruto);
  return {
    slug,
    nome: meta.nome || humanizar(slug),
    ordem: Number(meta.ordem ?? 999),
    resumo: meta.resumo || "",
    conteudo: corpo.trim(),
  };
}

export async function listarTopicos(): Promise<Topico[]> {
  const arquivos = (await readdir(PASTA)).filter((f) => f.endsWith(".md"));
  const carregados = await Promise.all(
    arquivos.map((f) => carregarTopico(f.replace(/\.md$/, ""))),
  );
  return carregados
    .filter((t): t is TopicoComConteudo => t !== null)
    .map(({ conteudo: _conteudo, ...meta }) => meta)
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
}

/**
 * O id do tópico na tabela `topics`, se já estiver lá. NÃO escreve nada.
 *
 * Para quem só precisa ler (a página `/estudar/[slug]`, que busca a sessão
 * aberta do aluno). Se o tópico ainda não foi registrado, não existe sessão
 * dele também — null é a resposta certa, não um caso de erro.
 */
export async function buscarTopicoNoBanco(slug: string): Promise<number | null> {
  const supabase = db();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("topics")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    console.error("[topicos] falha ao buscar tópico:", error.message);
    return null;
  }
  return data?.id ?? null;
}

/**
 * Garante que o tópico exista na tabela `topics` e devolve o id — é isso que
 * `sessions.topic_id` referencia. Null em modo sem banco.
 */
export async function garantirTopicoNoBanco(topico: Topico): Promise<number | null> {
  const supabase = db();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("topics")
    .upsert(
      { slug: topico.slug, nome: topico.nome, ordem: topico.ordem },
      { onConflict: "slug" },
    )
    .select("id")
    .single();

  if (error) {
    console.error("[topicos] falha ao registrar tópico:", error.message);
    return null;
  }
  return data.id;
}
