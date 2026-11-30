import type { FastifyInstance } from "fastify"
import { randomUUID } from "node:crypto"
import { connection } from "../config/database.js"
import { verificarToken } from "../middlewares/verificar-token.js"
import { verificarPerfil } from "../middlewares/verificar-perfil.js"
import { buscarPerfil, listarArtistas, type FiltrosArtista } from "../shared/artistas.js"

// Painel da prefeitura (/admin)

type IdParams = { id: string }

type StatusBody = {
    status?: string | undefined // aprovado, reprovado, pendente
    motivo?: string | undefined // obrigatório pra reprovar
}

// O que vai escrito no histórico pra cada status novo
const ACOES: Record<string, string> = {
    aprovado: "aprovou",
    reprovado: "reprovou",
    pendente: "voltou para pendente",
}

// Quantos artistas APROVADOS cada categoria tem (usado no dashboard e na tela de categorias)
async function artistasPorCategoria() {
    const linhas = await connection("categoria")
        .leftJoin("artista_categoria", "artista_categoria.categoria_id", "categoria.categoria_id")
        .leftJoin("artista", (join) => {
            join.on("artista.artista_id", "=", "artista_categoria.artista_id")
                .andOnVal("artista.status", "=", "aprovado")
        })
        .groupBy("categoria.categoria_id", "categoria.nome")
        .orderBy("categoria.nome")
        .select("categoria.categoria_id", "categoria.nome")
        .count({ total_artistas: "artista.artista_id" })

    return linhas.map((linha) => ({ ...linha, total_artistas: Number(linha.total_artistas) }))
}

// Conta as linhas de uma tabela (com um filtro opcional)
async function contar(tabela: string, filtro: Record<string, string> = {}) {
    const linha = await connection(tabela).where(filtro).count({ total: "*" }).first()
    return Number(linha?.total ?? 0)
}

export async function adminRoutes(app: FastifyInstance) {
    // Todas as rotas deste arquivo exigem token + perfil admin/analista.
    // addHook vale pro plugin inteiro: não precisa repetir em cada rota.
    app.addHook("onRequest", verificarToken)
    app.addHook("onRequest", verificarPerfil("admin", "analista"))

    // GET /admin/dashboard -> números e gráficos da tela inicial do painel
    app.get("/dashboard", async () => {
        const [cadastrados, aprovados, pendentes, reprovados, categorias, eventosPublicados, porCategoria] = await Promise.all([
            contar("artista"),
            contar("artista", { status: "aprovado" }),
            contar("artista", { status: "pendente" }),
            contar("artista", { status: "reprovado" }),
            contar("categoria"),
            contar("evento", { status: "publicado" }),
            artistasPorCategoria(),
        ])

        return {
            artistas_cadastrados: cadastrados,
            artistas_aprovados: aprovados,
            cadastros_pendentes: pendentes,
            categorias_cadastradas: categorias,
            eventos_publicados: eventosPublicados,
            artistas_por_categoria: porCategoria,
            status_dos_cadastros: { aprovado: aprovados, pendente: pendentes, reprovado: reprovados },
        }
    })

    // GET /admin/artistas -> todos os artistas, de qualquer status
    // Filtros: ?status=pendente (tela "Cadastros pendentes"), ?categoria=, ?bairro=, ?busca=
    app.get("/artistas", async (request) => {
        return listarArtistas(request.query as FiltrosArtista)
    })

    // GET /admin/artistas/:id -> "Visualizar perfil": tudo, inclusive dados internos e histórico
    app.get("/artistas/:id", async (request, reply) => {
        const { id } = request.params as IdParams

        const perfil = await buscarPerfil({ artista_id: id }, true)
        if (!perfil) {
            return reply.status(404).send({ message: "Artista não encontrado" })
        }

        const historico = await connection("historico_analise")
            .leftJoin("usuario", "usuario.usuario_id", "historico_analise.usuario_id")
            .where("historico_analise.artista_id", id)
            .select("historico_analise.acao", "historico_analise.motivo", "historico_analise.criado_em", "usuario.email as feito_por")
            .orderBy("historico_analise.criado_em", "desc")

        return { ...perfil, historico }
    })

    // PATCH /admin/artistas/:id/status -> botões "Aprovar" e "Recusar"
    app.patch("/artistas/:id/status", async (request, reply) => {
        const { id } = request.params as IdParams
        const { status, motivo } = request.body as StatusBody

        const acao = status ? ACOES[status] : undefined
        if (!status || !acao) {
            return reply.status(400).send({ message: "Status inválido. Use: aprovado, reprovado ou pendente" })
        }

        if (status === "reprovado" && !motivo) {
            return reply.status(400).send({ message: "Informe o motivo da reprovação" })
        }

        const artista = await connection("artista").where({ artista_id: id }).first()
        if (!artista) {
            return reply.status(404).send({ message: "Artista não encontrado" })
        }

        // Atualiza o artista e grava no histórico juntos (transação)
        await connection.transaction(async (trx) => {
            await trx("artista").where({ artista_id: id }).update({
                status,
                motivo_status: motivo ?? null,
                aprovado_por: status === "aprovado" ? request.user.sub : null,
            })

            await trx("historico_analise").insert({
                historico_id: randomUUID(),
                artista_id: id,
                usuario_id: request.user.sub,
                acao,
                motivo: motivo ?? null,
            })
        })

        return buscarPerfil({ artista_id: id }, true)
    })

    // GET /admin/categorias -> tela "Categorias": cada uma com o total de artistas
    app.get("/categorias", async () => {
        return artistasPorCategoria()
    })

    // GET /admin/eventos -> tela "Eventos": todos (rascunho, publicado, encerrado) com o total de interessados
    app.get("/eventos", async () => {
        const eventos = await connection("evento")
            .leftJoin("categoria", "categoria.categoria_id", "evento.categoria_id")
            .leftJoin("interesse_evento", "interesse_evento.evento_id", "evento.evento_id")
            .groupBy("evento.evento_id")
            .select("evento.evento_id", "evento.slug", "evento.titulo", "evento.tipo", "evento.data_evento",
                "evento.local", "evento.status", "categoria.nome as categoria_nome")
            .count({ total_interessados: "interesse_evento.artista_id" })
            .orderBy("evento.data_evento")

        return eventos.map((e) => ({ ...e, total_interessados: Number(e.total_interessados) }))
    })
}
