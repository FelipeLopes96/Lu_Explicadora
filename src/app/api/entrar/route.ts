import {
  abrirSessaoAluno,
  autenticarAluno,
  cadastrarAluno,
  normalizar,
  validarSerieTurma,
} from "@/lib/aluno";
import { senhaFraca } from "@/lib/senha";
import { atrasoDeFalha } from "@/lib/sessao";

export const runtime = "nodejs";

/**
 * Entrada do aluno. `modo` decide: "entrar" confere a senha, "cadastrar" cria
 * a conta. Uma rota só porque os dois caminhos compartilham toda a validação
 * de nome/série/turma — separá-los duplicaria as regras, e regra duplicada é
 * regra que sai de sincronia.
 */
export async function POST(req: Request) {
  let nome: string;
  let serie: string;
  let turma: string;
  let senha: string;
  let modo: string;
  let confirmarHomonimo: boolean;

  try {
    const body = await req.json();
    nome = normalizar(String(body.nome ?? ""));
    serie = normalizar(String(body.serie ?? ""));
    turma = normalizar(String(body.turma ?? ""));
    senha = String(body.senha ?? "");
    modo = String(body.modo ?? "entrar");
    confirmarHomonimo = body.confirmarHomonimo === true;
  } catch {
    return Response.json({ erro: "body inválido" }, { status: 400 });
  }

  if (!nome || !serie || !turma || !senha) {
    return Response.json({ erro: "Preencha todos os campos." }, { status: 400 });
  }
  if (nome.length > 80) {
    return Response.json({ erro: "Esse nome é longo demais." }, { status: 400 });
  }

  // A lista de séries/turmas é a única fonte válida. Sem esta checagem no
  // servidor, um cliente adulterado reintroduz exatamente o typo que a lista
  // existe pra evitar.
  const invalido = validarSerieTurma(serie, turma);
  if (invalido) return Response.json({ erro: invalido }, { status: 400 });

  if (modo === "cadastrar") {
    const fraca = senhaFraca(senha);
    if (fraca) return Response.json({ erro: fraca }, { status: 400 });

    const r = await cadastrarAluno(nome, serie, turma, senha, confirmarHomonimo);
    // `homonimo` vai junto do erro: é ele que faz a tela oferecer o "sou outra
    // pessoa com o mesmo nome" em vez de só mostrar a recusa e travar o aluno.
    if (!r.ok) {
      return Response.json({ erro: r.erro, homonimo: r.homonimo }, { status: r.status });
    }

    await abrirSessaoAluno(r.aluno);
    return Response.json({ ok: true });
  }

  const r = await autenticarAluno(nome, serie, turma, senha);
  if (!r.ok) {
    await atrasoDeFalha();
    return Response.json({ erro: r.erro }, { status: r.status });
  }

  await abrirSessaoAluno(r.aluno);
  return Response.json({ ok: true });
}
