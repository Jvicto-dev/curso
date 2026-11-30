import type { FastifyInstance } from "fastify"
import { randomUUID } from "node:crypto"
import { connection } from "../config/database.js"
import { verificarToken } from "../middlewares/verificar-token.js"
import { verificarAdmin } from "../middlewares/verificar-admin.js"

// Tipos de serviço: Shows, Oficinas, Exposições... (filtro "Tipo de serviço" do site)

type ServicoBody = {
    nome: string
}

type ServicoParams = {
    id: string
}

export async function servicoRoutes(app: FastifyInstance) {
    // GET /servico -> lista todos (público: o filtro do site usa)
    app.get("/", async () => {
        return connection("servico").select("*").orderBy("nome")
    })

    // POST /servico -> cria um serviço
    app.post("/", { onRequest: [verificarToken, verificarAdmin] }, async (request, reply) => {
        const { nome } = request.body as ServicoBody

        if (!nome) {
            return reply.status(400).send({ message: "Informe o nome do serviço" })
        }

        const jaExiste = await connection("servico").where({ nome }).first()
        if (jaExiste) {
            return reply.status(409).send({ message: "Já existe um serviço com esse nome" })
        }

        const servico = { servico_id: randomUUID(), nome }
        await connection("servico").insert(servico)

        return reply.status(201).send(servico)
    })

    // PUT /servico/:id -> troca o nome
    app.put("/:id", { onRequest: [verificarToken, verificarAdmin] }, async (request, reply) => {
        const { id } = request.params as ServicoParams
        const { nome } = request.body as ServicoBody

        const jaExiste = await connection("servico").where({ nome }).whereNot({ servico_id: id }).first()
        if (jaExiste) {
            return reply.status(409).send({ message: "Já existe um serviço com esse nome" })
        }

        const updated = await connection("servico").where({ servico_id: id }).update({ nome })
        if (updated === 0) {
            return reply.status(404).send({ message: "Serviço não encontrado" })
        }

        return connection("servico").where({ servico_id: id }).first()
    })

    // DELETE /servico/:id -> remove (e tira dos artistas que tinham esse serviço)
    app.delete("/:id", { onRequest: [verificarToken, verificarAdmin] }, async (request, reply) => {
        const { id } = request.params as ServicoParams

        const deleted = await connection("servico").where({ servico_id: id }).delete()
        if (deleted === 0) {
            return reply.status(404).send({ message: "Serviço não encontrado" })
        }

        return reply.status(204).send()
    })
}
