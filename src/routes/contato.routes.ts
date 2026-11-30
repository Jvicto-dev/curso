import type { FastifyInstance } from "fastify"
import { randomUUID } from "node:crypto"
import { connection } from "../config/database.js"
import { verificarToken } from "../middlewares/verificar-token.js"
import { verificarAdmin } from "../middlewares/verificar-admin.js"

// Formulário da página "Contato"

type ContatoBody = {
    nome?: string | undefined
    email?: string | undefined
    tipo?: string | undefined // artista, empresa, poder_publico, outro
    mensagem?: string | undefined
}

type ContatoQuery = {
    lida?: string | undefined // ?lida=false mostra só as não lidas
}

type IdParams = { id: string }

const TIPOS_VALIDOS = ["artista", "empresa", "poder_publico", "outro"]

export async function contatoRoutes(app: FastifyInstance) {
    // POST /contato -> qualquer pessoa envia uma mensagem
    app.post("/", async (request, reply) => {
        const { nome, email, tipo, mensagem } = request.body as ContatoBody

        if (!nome || !email || !mensagem) {
            return reply.status(400).send({ message: "Preencha nome, e-mail e mensagem" })
        }

        const tipoFinal = tipo ?? "outro"
        if (!TIPOS_VALIDOS.includes(tipoFinal)) {
            return reply.status(400).send({ message: "Tipo inválido. Use: " + TIPOS_VALIDOS.join(", ") })
        }

        const contato = { mensagem_id: randomUUID(), nome, email, tipo: tipoFinal, mensagem }
        await connection("contato_mensagem").insert(contato)

        return reply.status(201).send({ message: "Mensagem enviada. Obrigado!", mensagem_id: contato.mensagem_id })
    })

    // GET /contato -> a prefeitura lê as mensagens (mais novas primeiro)
    app.get("/", { onRequest: [verificarToken, verificarAdmin] }, async (request) => {
        const { lida } = request.query as ContatoQuery

        const query = connection("contato_mensagem").select("*").orderBy("criado_em", "desc")
        if (lida === "true" || lida === "false") query.where({ lida: lida === "true" })

        const mensagens = await query
        return mensagens.map((m) => ({ ...m, lida: Boolean(m.lida) }))
    })

    // PATCH /contato/:id/lida -> marca como lida
    app.patch("/:id/lida", { onRequest: [verificarToken, verificarAdmin] }, async (request, reply) => {
        const { id } = request.params as IdParams

        const updated = await connection("contato_mensagem").where({ mensagem_id: id }).update({ lida: true })
        if (updated === 0) {
            return reply.status(404).send({ message: "Mensagem não encontrada" })
        }

        return reply.status(204).send()
    })

    // DELETE /contato/:id -> apaga a mensagem
    app.delete("/:id", { onRequest: [verificarToken, verificarAdmin] }, async (request, reply) => {
        const { id } = request.params as IdParams

        const deleted = await connection("contato_mensagem").where({ mensagem_id: id }).delete()
        if (deleted === 0) {
            return reply.status(404).send({ message: "Mensagem não encontrada" })
        }

        return reply.status(204).send()
    })
}
