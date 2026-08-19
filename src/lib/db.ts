import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente Supabase — SOMENTE SERVIDOR.
 *
 * Usa a service_role key, que ignora RLS. Ela nunca pode chegar no navegador:
 * por isso não tem prefixo NEXT_PUBLIC_ e este módulo só é importado por
 * Server Components e API Routes.
 *
 * Se as variáveis não estiverem configuradas, `db()` devolve null e o app roda
 * em MODO SEM BANCO: tudo funciona, nada é gravado. Isso existe pra você poder
 * ajustar o prompt sem depender de ter criado o projeto no Supabase ainda.
 */

/**
 * O painel do Supabase mostra a URL em mais de um lugar, e é fácil copiar a
 * versão com `/rest/v1/` no fim. O cliente já acrescenta esse caminho sozinho —
 * com o sufixo duplicado toda query vira 404. Normalizamos aqui.
 */
function normalizarUrl(bruta: string | undefined): string | undefined {
  return bruta?.trim().replace(/\/+(rest\/v1)?\/*$/, "") || undefined;
}

const url = normalizarUrl(process.env.SUPABASE_URL);
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

let cliente: SupabaseClient | null = null;
let avisado = false;

export function db(): SupabaseClient | null {
  if (!url || !serviceKey) {
    if (!avisado) {
      avisado = true;
      console.warn(
        "[db] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY ausentes — " +
          "rodando em modo sem banco. Nada será gravado.",
      );
    }
    return null;
  }
  cliente ??= createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cliente;
}

export const bancoConfigurado = Boolean(url && serviceKey);
