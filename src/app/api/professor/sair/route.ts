import { redirect } from "next/navigation";
import { fecharSessaoProfessor } from "@/lib/professor";

export const runtime = "nodejs";

export async function POST() {
  await fecharSessaoProfessor();
  redirect("/professor/entrar");
}
