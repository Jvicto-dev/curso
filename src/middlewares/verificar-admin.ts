import type { FastifyReply, FastifyRequest } from "fastify"

// Middleware: deixa passar só quem tem perfil "admin".
// Use sempre DEPOIS do verificarToken (é ele que preenche o request.user):
//   app.post("/", { onRequest: [verificarToken, verificarAdmin] }, ...)
export async function verificarAdmin(request: FastifyRequest, reply: FastifyReply) {
    if (request.user.perfil !== "admin") {
        // 403 = Forbidden: sei quem você é, mas você não pode fazer isso
        return reply.status(403).send({ message: "Só o administrador pode fazer isso" })
    }
}
