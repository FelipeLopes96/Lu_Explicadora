import { lerAluno } from "@/lib/aluno";
import { db } from "@/lib/db";
import { marcarResolvida } from "@/lib/sessoes";

export const runtime = "nodejs";

/**
 * Aluno declarou que entendeu o tópico. Fecha a sessão — a próxima visita ao
 * mesmo tópico começa uma conversa nova.
 */
export async function POST(req: Request) {
  const aluno = await lerAluno();
  if (!aluno?.id) return Response.json({ erro: "não autenticado" }, { status: 401 });

  let sessionId: number;
  try {
    sessionId = Number((await req.json()).sessionId);
    if (!Number.isInteger(sessionId)) throw new Error();
  } catch {
    return Response.json({ erro: "sessionId inválido" }, { status: 400 });
  }

  // Sem esta checagem, qualquer aluno fecharia a sessão de um colega chutando
  // ids. O cookie é fraco (ver src/lib/aluno.ts), mas a checagem de dono é o
  // mínimo pra não deixar o buraco escancarado.
  const supabase = db();
  if (!supabase) return Response.json({ ok: true, gravado: false });

  const { data: sessao } = await supabase
    .from("sessions")
    .select("id")
    .eq("id", sessionId)
    .eq("student_id", aluno.id)
    .maybeSingle();

  if (!sessao) return Response.json({ erro: "sessão não encontrada" }, { status: 404 });

  await marcarResolvida(sessionId);
  return Response.json({ ok: true, gravado: true });
}
