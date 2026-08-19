import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * Força a pasta `conteudo/` para dentro do bundle do servidor.
   *
   * Por que é necessário: `src/lib/topicos.ts` faz
   * `readdir(path.join(process.cwd(), "conteudo"))` em tempo de execução. O
   * rastreamento de arquivos do Next é estático — ele segue `import`, não
   * chamada de `fs` com caminho montado em variável. Sem esta declaração a
   * pasta simplesmente não é copiada para o servidor no build, e em produção
   * `listarTopicos()` estoura com ENOENT: a lista de tópicos aparece vazia.
   *
   * Em `next dev` nada disso acontece, porque o processo roda na raiz do
   * projeto com os arquivos todos ali. É por isso que o erro só aparece depois
   * do deploy — o pior momento possível pra descobrir.
   *
   * A chave `/*` vale para todas as rotas. É o certo aqui: além de
   * `/topicos`, quem lê os .md é `/estudar/[slug]` e a API `/api/chat`.
   */
  outputFileTracingIncludes: {
    "/*": ["conteudo/**/*"],
  },
};

export default nextConfig;
