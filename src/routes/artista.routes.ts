import type { FastifyInstance } from "fastify"
import { randomUUID } from "node:crypto"
import { connection } from "../config/database.js"
import { verificarToken } from "../middlewares/verificar-token.js"
import { PERFIS_GESTAO } from "../middlewares/verificar-perfil.js"
import {
    buscarPerfil, listarArtistas, salvarVinculos, validarVinculos,
    type FiltrosArtista, type VinculosBody,
} from "../shared/artistas.js"
import { slugUnico } from "../shared/utils/slug.js"

// Campos do próprio artista (os vínculos ficam no VinculosBody)
type DadosArtista = {
    nome_artistico?: string | undefined
    nome_civil?: string | undefined
    cpf_cnpj?: string | undefined
    tipo_agente?: string | undefined
    bairro_id?: string | undefined
    telefone?: string | undefined
    telefone_publico?: boolean | undefined
    resumo?: string | undefined
    drt?: string | undefined
    foto?: string | undefined
    tempo_atuacao_anos?: number | undefined
    atende_publico_infantil?: boolean | undefined
    disponibilidade?: string | undefined
    portfolio_url?: string | undefined
    video_url?: string | undefined
}

// O cadastro também pede os dois aceites
type CadastroBody = DadosArtista & VinculosBody & {
    aceite_lgpd?: boolean | undefined
    declaracao_veracidade?: boolean | undefined
}

type ArtistaParams = {
    id: string
}

type SlugParams = {
    slug: string
}

const CAMPOS_EDITAVEIS: (keyof DadosArtista)[] = [
    "nome_artistico", "nome_civil", "cpf_cnpj", "tipo_agente", "bairro_id", "telefone", "telefone_publico",
    "resumo", "drt", "foto", "tempo_atuacao_anos", "atende_publico_infantil", "disponibilidade",
    "portfolio_url", "video_url",
]

// Pega do body só os campos que vieram (o que não veio não é alterado)
function pegarCampos(body: DadosArtista) {
    const dados: Record<string, unknown> = {}
    for (const campo of CAMPOS_EDITAVEIS) {
        if (body[campo] !== undefined) dados[campo] = body[campo]
    }
    return dados
}

export async function artistaRoutes(app: FastifyInstance) {
    // GET /artista -> busca pública: só artistas APROVADOS
    // Filtros opcionais: ?categoria=Música&bairro=<id>&servico=Shows&busca=mar
    app.get("/", async (request) => {
        const filtros = request.query as FiltrosArtista
        return listarArtistas({ ...filtros, status: "aprovado" })
    })

    // GET /artista/me -> o cadastro de artista de quem está logado (mesmo se ainda estiver pendente)
    app.get("/me", { onRequest: verificarToken }, async (request, reply) => {
        const artista = await connection("artista").where({ usuario_id: request.user.sub }).first()

        if (!artista) {
            return reply.status(404).send({ message: "Você ainda não tem cadastro de artista" })
        }

        return buscarPerfil({ artista_id: artista.artista_id }, true)
    })

    // GET /artista/:slug -> perfil público (ex.: /artista/marina-sol)
    app.get("/:slug", async (request, reply) => {
        const { slug } = request.params as SlugParams

        const perfil = await buscarPerfil({ slug })

        // Cadastro pendente ou reprovado não aparece pro público
        if (!perfil || perfil.status !== "aprovado") {
            return reply.status(404).send({ message: "Artista não encontrado" })
        }

        return perfil
    })

    // POST /artista -> página "Cadastre-se" (precisa estar logado)
    // O cadastro nasce PENDENTE e só aparece no site depois que a prefeitura aprovar.
    app.post("/", { onRequest: verificarToken }, async (request, reply) => {
        const body = request.body as CadastroBody
        const usuario_id = request.user.sub

        // 1. Cada usuário tem no máximo um cadastro de artista
        const jaTem = await connection("artista").where({ usuario_id }).first()
        if (jaTem) {
            return reply.status(409).send({ message: "Você já tem um cadastro de artista" })
        }

        // 2. Campos obrigatórios
        const obrigatorios = { nome_artistico: body.nome_artistico, nome_civil: body.nome_civil, cpf_cnpj: body.cpf_cnpj, categoria_id: body.categoria_id, bairro_id: body.bairro_id }
        const faltando = Object.entries(obrigatorios).filter(([, valor]) => !valor).map(([campo]) => campo)

        if (faltando.length > 0) {
            // 400 = Bad Request: o pedido veio incompleto
            return reply.status(400).send({ message: "Faltam campos obrigatórios: " + faltando.join(", ") })
        }

        if (!body.aceite_lgpd || !body.declaracao_veracidade) {
            return reply.status(400).send({ message: "É preciso aceitar a LGPD e a declaração de veracidade" })
        }

        // 3. O que o body aponta precisa existir
        const bairro = await connection("bairro").where({ bairro_id: body.bairro_id }).first()
        if (!bairro) {
            return reply.status(400).send({ message: "Bairro não encontrado" })
        }

        const erro = await validarVinculos(body)
        if (erro) {
            return reply.status(400).send({ message: erro })
        }

        // 4. Salva tudo junto: se uma parte falhar, nada é salvo (transação)
        const artista_id = randomUUID()
        const slug = await slugUnico("artista", String(body.nome_artistico))
        const agora = new Date().toISOString()

        await connection.transaction(async (trx) => {
            await trx("artista").insert({
                artista_id, usuario_id, slug,
                ...pegarCampos(body),
                status: "pendente",
                aceite_lgpd_em: agora,
                declaracao_veracidade_em: agora,
            })

            await salvarVinculos(trx, artista_id, body)

            // Primeira linha do histórico: o próprio artista se cadastrou
            await trx("historico_analise").insert({
                historico_id: randomUUID(), artista_id, usuario_id, acao: "cadastrou",
            })
        })

        return reply.status(201).send(await buscarPerfil({ artista_id }, true))
    })

    // PUT /artista/:id -> edita o cadastro (o próprio artista ou a prefeitura)
    // Só muda o que vier no body.
    app.put("/:id", { onRequest: verificarToken }, async (request, reply) => {
        const { id } = request.params as ArtistaParams
        const body = request.body as DadosArtista & VinculosBody

        const artista = await connection("artista").where({ artista_id: id }).first()
        if (!artista) {
            return reply.status(404).send({ message: "Artista não encontrado" })
        }

        const ehDono = artista.usuario_id === request.user.sub
        const ehGestao = PERFIS_GESTAO.includes(request.user.perfil)
        if (!ehDono && !ehGestao) {
            return reply.status(403).send({ message: "Você só pode editar o seu próprio cadastro" })
        }

        if (body.bairro_id) {
            const bairro = await connection("bairro").where({ bairro_id: body.bairro_id }).first()
            if (!bairro) {
                return reply.status(400).send({ message: "Bairro não encontrado" })
            }
        }

        const erro = await validarVinculos(body)
        if (erro) {
            return reply.status(400).send({ message: erro })
        }

        await connection.transaction(async (trx) => {
            const dados = pegarCampos(body)
            if (Object.keys(dados).length > 0) {
                await trx("artista").where({ artista_id: id }).update(dados)
            }
            await salvarVinculos(trx, id, body)
        })

        return buscarPerfil({ artista_id: id }, true)
    })

    // DELETE /artista/:id -> remove o cadastro (o próprio artista ou a prefeitura)
    // Categorias, redes, imagens, serviços, interesses e histórico vão junto (CASCADE).
    app.delete("/:id", { onRequest: verificarToken }, async (request, reply) => {
        const { id } = request.params as ArtistaParams

        const artista = await connection("artista").where({ artista_id: id }).first()
        if (!artista) {
            return reply.status(404).send({ message: "Artista não encontrado" })
        }

        const ehDono = artista.usuario_id === request.user.sub
        const ehGestao = PERFIS_GESTAO.includes(request.user.perfil)
        if (!ehDono && !ehGestao) {
            return reply.status(403).send({ message: "Você só pode excluir o seu próprio cadastro" })
        }

        await connection("artista").where({ artista_id: id }).delete()

        return reply.status(204).send()
    })
}
