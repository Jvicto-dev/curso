import type { FastifyInstance } from "fastify"
import { randomUUID } from "node:crypto"
import { connection } from "../config/database.js"
import { verificarToken } from "../middlewares/verificar-token.js"
import { verificarAdmin } from "../middlewares/verificar-admin.js"
import { slugUnico } from "../shared/utils/slug.js"

// Eventos e oportunidades (chamamentos, contratações, feiras...)

type EventoBody = {
    titulo?: string | undefined
    tipo?: string | undefined                 // chamamento, contratacao, expositores, curadoria, oficina
    categoria_id?: string | null | undefined  // null = vale pra todas as categorias
    descricao?: string | undefined
    requisitos?: string[] | undefined         // ex.: ["Ter perfil aprovado na plataforma", "Residir em Piracicaba"]
    local?: string | undefined
    data_evento?: string | undefined          // "2026-11-15"
    imagem_url?: string | undefined
    status?: string | undefined               // rascunho, publicado, encerrado
}

type EventoQuery = {
    categoria?: string | undefined // id ou nome
    tipo?: string | undefined
}

type InteresseBody = {
    mensagem?: string | undefined
}

type IdParams = { id: string }
type SlugParams = { slug: string }

const STATUS_VALIDOS = ["rascunho", "publicado", "encerrado"]

// No banco os requisitos ficam num texto só (um por linha); na API viram uma lista
function montarEvento(evento: Record<string, any>) {
    return { ...evento, requisitos: evento.requisitos ? String(evento.requisitos).split("\n").filter(Boolean) : [] }
}

// Campos que podem ser gravados, já no formato do banco
function camposDoEvento(body: EventoBody) {
    const dados: Record<string, unknown> = {}
    const campos = ["titulo", "tipo", "categoria_id", "descricao", "local", "data_evento", "imagem_url", "status"] as const
    for (const campo of campos) {
        if (body[campo] !== undefined) dados[campo] = body[campo]
    }
    if (body.requisitos !== undefined) dados.requisitos = body.requisitos.join("\n")
    return dados
}

// Confere o que o body aponta. Devolve a mensagem de erro, ou null.
async function validarEvento(body: EventoBody) {
    if (body.status !== undefined && !STATUS_VALIDOS.includes(body.status)) {
        return "Status inválido. Use: " + STATUS_VALIDOS.join(", ")
    }
    if (body.categoria_id) {
        const categoria = await connection("categoria").where({ categoria_id: body.categoria_id }).first()
        if (!categoria) return "Categoria não encontrada"
    }
    return null
}

// O artista do usuário logado (ou undefined se ele não tiver cadastro de artista)
function artistaDoUsuario(usuario_id: string) {
    return connection("artista").where({ usuario_id }).first()
}

export async function eventoRoutes(app: FastifyInstance) {
    // GET /evento -> página "Eventos": só os PUBLICADOS. Filtros: ?categoria=Música&tipo=chamamento
    app.get("/", async (request) => {
        const { categoria, tipo } = request.query as EventoQuery

        const query = connection("evento")
            .leftJoin("categoria", "categoria.categoria_id", "evento.categoria_id")
            .select("evento.*", "categoria.nome as categoria_nome")
            .where("evento.status", "publicado")
            .orderBy("evento.data_evento")

        if (categoria) query.where((q) => q.where("categoria.categoria_id", categoria).orWhere("categoria.nome", categoria))
        if (tipo) query.where("evento.tipo", tipo)

        const eventos = await query
        return eventos.map(montarEvento)
    })

    // GET /evento/:slug -> detalhe (ex.: /evento/festival-cultural)
    app.get("/:slug", async (request, reply) => {
        const { slug } = request.params as SlugParams

        const evento = await connection("evento")
            .leftJoin("categoria", "categoria.categoria_id", "evento.categoria_id")
            .select("evento.*", "categoria.nome as categoria_nome")
            .where({ "evento.slug": slug, "evento.status": "publicado" })
            .first()

        if (!evento) {
            return reply.status(404).send({ message: "Evento não encontrado" })
        }

        return montarEvento(evento)
    })

    // POST /evento/:id/interesse -> botão "Tenho interesse" (artista logado e APROVADO)
    app.post("/:id/interesse", { onRequest: verificarToken }, async (request, reply) => {
        const { id } = request.params as IdParams
        const { mensagem } = (request.body ?? {}) as InteresseBody

        const evento = await connection("evento").where({ evento_id: id, status: "publicado" }).first()
        if (!evento) {
            return reply.status(404).send({ message: "Evento não encontrado" })
        }

        const artista = await artistaDoUsuario(request.user.sub)
        if (!artista) {
            return reply.status(403).send({ message: "Só artistas cadastrados podem demonstrar interesse" })
        }
        if (artista.status !== "aprovado") {
            return reply.status(403).send({ message: "Seu cadastro precisa estar aprovado para participar" })
        }

        const jaTem = await connection("interesse_evento").where({ evento_id: id, artista_id: artista.artista_id }).first()
        if (jaTem) {
            return reply.status(409).send({ message: "Você já demonstrou interesse nesse evento" })
        }

        const interesse = { evento_id: id, artista_id: artista.artista_id, mensagem: mensagem ?? null }
        await connection("interesse_evento").insert(interesse)

        return reply.status(201).send(interesse)
    })

    // DELETE /evento/:id/interesse -> o artista desiste
    app.delete("/:id/interesse", { onRequest: verificarToken }, async (request, reply) => {
        const { id } = request.params as IdParams

        const artista = await artistaDoUsuario(request.user.sub)
        const deleted = artista
            ? await connection("interesse_evento").where({ evento_id: id, artista_id: artista.artista_id }).delete()
            : 0

        if (deleted === 0) {
            return reply.status(404).send({ message: "Você não tinha demonstrado interesse nesse evento" })
        }

        return reply.status(204).send()
    })

    /* ---------------- daqui pra baixo: só a prefeitura ---------------- */

    // POST /evento -> cria um evento (nasce como rascunho se não mandar o status)
    app.post("/", { onRequest: [verificarToken, verificarAdmin] }, async (request, reply) => {
        const body = request.body as EventoBody

        if (!body.titulo || !body.tipo) {
            return reply.status(400).send({ message: "Informe pelo menos o título e o tipo do evento" })
        }

        const erro = await validarEvento(body)
        if (erro) {
            return reply.status(400).send({ message: erro })
        }

        const evento_id = randomUUID()
        await connection("evento").insert({
            evento_id,
            slug: await slugUnico("evento", body.titulo),
            criado_por: request.user.sub,
            ...camposDoEvento(body),
        })

        const evento = await connection("evento").where({ evento_id }).first()
        return reply.status(201).send(montarEvento(evento))
    })

    // PUT /evento/:id -> edita (só o que vier no body). Pra publicar: { "status": "publicado" }
    app.put("/:id", { onRequest: [verificarToken, verificarAdmin] }, async (request, reply) => {
        const { id } = request.params as IdParams
        const body = request.body as EventoBody

        const erro = await validarEvento(body)
        if (erro) {
            return reply.status(400).send({ message: erro })
        }

        const dados = camposDoEvento(body)
        const existe = await connection("evento").where({ evento_id: id }).first()
        if (!existe) {
            return reply.status(404).send({ message: "Evento não encontrado" })
        }

        if (Object.keys(dados).length > 0) {
            await connection("evento").where({ evento_id: id }).update(dados)
        }

        const evento = await connection("evento").where({ evento_id: id }).first()
        return montarEvento(evento)
    })

    // DELETE /evento/:id -> remove (os interesses vão junto)
    app.delete("/:id", { onRequest: [verificarToken, verificarAdmin] }, async (request, reply) => {
        const { id } = request.params as IdParams

        const deleted = await connection("evento").where({ evento_id: id }).delete()
        if (deleted === 0) {
            return reply.status(404).send({ message: "Evento não encontrado" })
        }

        return reply.status(204).send()
    })

    // GET /evento/:id/interesses -> quem demonstrou interesse (com contato)
    app.get("/:id/interesses", { onRequest: [verificarToken, verificarAdmin] }, async (request) => {
        const { id } = request.params as IdParams

        return connection("interesse_evento")
            .join("artista", "artista.artista_id", "interesse_evento.artista_id")
            .join("usuario", "usuario.usuario_id", "artista.usuario_id")
            .where("interesse_evento.evento_id", id)
            .select(
                "artista.artista_id", "artista.slug", "artista.nome_artistico", "artista.telefone",
                "usuario.email", "interesse_evento.mensagem", "interesse_evento.criado_em",
            )
            .orderBy("interesse_evento.criado_em")
    })
}
