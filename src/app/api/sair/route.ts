import { redirect } from "next/navigation";
import { esquecerAluno } from "@/lib/aluno";

export const runtime = "nodejs";

export async function POST() {
  await esquecerAluno();
  redirect("/");
}
