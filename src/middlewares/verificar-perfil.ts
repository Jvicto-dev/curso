import type { FastifyReply, FastifyRequest } from "fastify"

// Perfis que podem usar o painel da prefeitura
export const PERFIS_GESTAO = ["admin", "analista"]

// Middleware que confere o PERFIL de quem está logado.
// Ele é uma função que CRIA o middleware: assim dá pra escolher os perfis em cada rota.
// Sempre use DEPOIS do verificarToken (é ele que preenche o request.user):
//   { onRequest: [verificarToken, verificarPerfil("admin", "analista")] }
export function verificarPerfil(...perfisPermitidos: string[]) {
    return async function (request: FastifyRequest, reply: FastifyReply) {
        if (!perfisPermitidos.includes(request.user.perfil)) {
            // 403 = Forbidden: sei quem você é, mas você não pode fazer isso
            return reply.status(403).send({ message: "Você não tem permissão para isso" })
        }
    }
}
