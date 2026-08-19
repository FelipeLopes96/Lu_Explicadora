import {
  abrirSessaoProfessor,
  autenticarProfessor,
  cadastrarProfessor,
  codigoConfigurado,
  conferirCodigo,
  emailValido,
  normalizarEmail,
} from "@/lib/professor";
import { senhaFraca } from "@/lib/senha";
import { atrasoDeFalha } from "@/lib/sessao";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let nome: string;
  let email: string;
  let senha: string;
  let codigo: string;
  let modo: string;

  try {
    const body = await req.json();
    nome = String(body.nome ?? "").trim().replace(/\s+/g, " ");
    email = normalizarEmail(String(body.email ?? ""));
    senha = String(body.senha ?? "");
    codigo = String(body.codigo ?? "");
    modo = String(body.modo ?? "entrar");
  } catch {
    return Response.json({ erro: "body inválido" }, { status: 400 });
  }

  if (!email || !senha) {
    return Response.json({ erro: "Preencha o e-mail e a senha." }, { status: 400 });
  }
  if (!emailValido(email)) {
    return Response.json({ erro: "Esse e-mail não parece válido." }, { status: 400 });
  }

  if (modo === "cadastrar") {
    // O código de convite é o que separa "professor" de "qualquer pessoa que
    // achou a URL". Sem ele configurado, o cadastro fica fechado — falhar
    // fechado é o comportamento certo pra uma porta que dá em dado de menor.
    if (!codigoConfigurado) {
      return Response.json(
        { erro: "O cadastro de professores está fechado. Falta PROFESSOR_CODIGO no servidor." },
        { status: 503 },
      );
    }
    if (!conferirCodigo(codigo)) {
      await atrasoDeFalha();
      return Response.json({ erro: "Código da escola incorreto." }, { status: 403 });
    }
    if (!nome) {
      return Response.json({ erro: "Preencha o seu nome." }, { status: 400 });
    }
    if (nome.length > 120) {
      return Response.json({ erro: "Esse nome é longo demais." }, { status: 400 });
    }

    const fraca = senhaFraca(senha);
    if (fraca) return Response.json({ erro: fraca }, { status: 400 });

    const r = await cadastrarProfessor(nome, email, senha);
    if (!r.ok) return Response.json({ erro: r.erro }, { status: r.status });

    await abrirSessaoProfessor(r.professor);
    return Response.json({ ok: true });
  }

  const r = await autenticarProfessor(email, senha);
  if (!r.ok) {
    await atrasoDeFalha();
    return Response.json({ erro: r.erro }, { status: r.status });
  }

  await abrirSessaoProfessor(r.professor);
  return Response.json({ ok: true });
}
