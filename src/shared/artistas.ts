import type { Knex } from "knex"
import { randomUUID } from "node:crypto"
import { connection } from "../config/database.js"

// Consultas de artista usadas em mais de um arquivo de rotas
// (busca pública, mapa e painel da prefeitura).

/* ------------------------------------------------------------------
   LISTAGEM (cards da página "Encontrar Artistas")
   ------------------------------------------------------------------ */

export type FiltrosArtista = {
    categoria?: string | undefined // id ou nome da categoria (ex.: "Música")
    bairro?: string | undefined    // id do bairro
    servico?: string | undefined   // id ou nome do serviço (ex.: "Shows")
    busca?: string | undefined     // parte do nome artístico
    status?: string | undefined    // pendente, aprovado, reprovado
    limite?: string | undefined    // quantos no máximo (ex.: ?limite=4 pros "Talentos em destaque")
}

export async function listarArtistas(filtros: FiltrosArtista) {
    const query = connection("artista")
        .leftJoin("bairro", "bairro.bairro_id", "artista.bairro_id")
        .select(
            "artista.artista_id", "artista.slug", "artista.nome_artistico", "artista.tipo_agente",
            "artista.resumo", "artista.foto", "artista.status", "artista.bairro_id", "bairro.nome as bairro_nome",
        )
        .orderBy("artista.nome_artistico")

    if (filtros.status) query.where("artista.status", filtros.status)
    if (filtros.bairro) query.where("artista.bairro_id", filtros.bairro)
    if (filtros.busca) query.whereLike("artista.nome_artistico", `%${filtros.busca}%`)

    // ?limite=4 -> só os 4 primeiros (número inválido é ignorado)
    const limite = Number(filtros.limite)
    if (Number.isInteger(limite) && limite > 0) query.limit(limite)

    // "tem essa categoria?" = o id do artista aparece na tabela de ligação com essa categoria
    const categoria = filtros.categoria
    if (categoria) {
        query.whereIn("artista.artista_id", connection("artista_categoria")
            .join("categoria", "categoria.categoria_id", "artista_categoria.categoria_id")
            .where("categoria.categoria_id", categoria).orWhere("categoria.nome", categoria)
            .select("artista_categoria.artista_id"))
    }

    const servico = filtros.servico
    if (servico) {
        query.whereIn("artista.artista_id", connection("artista_servico")
            .join("servico", "servico.servico_id", "artista_servico.servico_id")
            .where("servico.servico_id", servico).orWhere("servico.nome", servico)
            .select("artista_servico.artista_id"))
    }

    const artistas = await query

    // Busca as categorias de TODOS os artistas da lista numa consulta só
    // (em vez de uma consulta por artista)
    const ids = artistas.map((a) => a.artista_id)
    const categorias = ids.length === 0 ? [] : await connection("artista_categoria")
        .join("categoria", "categoria.categoria_id", "artista_categoria.categoria_id")
        .whereIn("artista_categoria.artista_id", ids)
        .select("artista_categoria.artista_id", "categoria.categoria_id", "categoria.nome")

    return artistas.map((a) => ({
        ...a,
        categorias: categorias
            .filter((c) => c.artista_id === a.artista_id)
            .map((c) => ({ categoria_id: c.categoria_id, nome: c.nome })),
    }))
}

/* ------------------------------------------------------------------
   PERFIL COMPLETO (página do artista)
   ------------------------------------------------------------------ */

// interno = true inclui os dados que só o próprio artista e a prefeitura podem ver
export async function buscarPerfil(onde: { artista_id: string } | { slug: string }, interno = false) {
    const filtro = "slug" in onde ? { "artista.slug": onde.slug } : { "artista.artista_id": onde.artista_id }

    const artista = await connection("artista")
        .leftJoin("bairro", "bairro.bairro_id", "artista.bairro_id")
        .leftJoin("usuario", "usuario.usuario_id", "artista.usuario_id")
        .select("artista.*", "bairro.nome as bairro_nome", "usuario.email")
        .where(filtro)
        .first()

    if (!artista) return null

    const id = artista.artista_id

    // As 5 consultas não dependem uma da outra: rodam ao mesmo tempo
    const [categorias, especialidades, servicos, redes_sociais, imagens] = await Promise.all([
        connection("artista_categoria").join("categoria", "categoria.categoria_id", "artista_categoria.categoria_id")
            .where("artista_categoria.artista_id", id).select("categoria.categoria_id", "categoria.nome"),
        connection("artista_subcategoria").join("subcategoria", "subcategoria.subcategoria_id", "artista_subcategoria.subcategoria_id")
            .where("artista_subcategoria.artista_id", id).select("subcategoria.subcategoria_id", "subcategoria.nome"),
        connection("artista_servico").join("servico", "servico.servico_id", "artista_servico.servico_id")
            .where("artista_servico.artista_id", id).select("servico.servico_id", "servico.nome"),
        connection("rede_social").where({ artista_id: id }).select("rede_social_id", "plataforma", "url"),
        connection("artista_imagem").where({ artista_id: id }).orderBy("ordem").select("imagem_id", "url", "legenda", "ordem"),
    ])

    const perfil = {
        artista_id: id,
        slug: artista.slug,
        status: artista.status,
        nome_artistico: artista.nome_artistico,
        tipo_agente: artista.tipo_agente,
        resumo: artista.resumo,
        foto: artista.foto,
        drt: artista.drt,
        tempo_atuacao_anos: artista.tempo_atuacao_anos,
        atende_publico_infantil: Boolean(artista.atende_publico_infantil), // o SQLite guarda 0 ou 1
        bairro: { bairro_id: artista.bairro_id, nome: artista.bairro_nome },
        categorias,
        especialidades, // = subcategorias
        servicos,
        portfolio_url: artista.portfolio_url,
        video_url: artista.video_url,
        imagens,
        contato: {
            email: artista.email,
            telefone: artista.telefone_publico ? artista.telefone : null, // só aparece se o artista deixou público
            disponibilidade: artista.disponibilidade,
            redes_sociais,
        },
    }

    if (!interno) return perfil

    return {
        ...perfil,
        interno: {
            usuario_id: artista.usuario_id,
            nome_civil: artista.nome_civil,
            cpf_cnpj: artista.cpf_cnpj,
            telefone: artista.telefone,
            telefone_publico: Boolean(artista.telefone_publico),
            credenciado: Boolean(artista.credenciado),
            declaracao_veracidade_em: artista.declaracao_veracidade_em,
            aceite_lgpd_em: artista.aceite_lgpd_em,
            motivo_status: artista.motivo_status,
            aprovado_por: artista.aprovado_por,
        },
    }
}

/* ------------------------------------------------------------------
   VÍNCULOS (categoria, especialidades, serviços, redes, imagens)
   ------------------------------------------------------------------ */

export type VinculosBody = {
    categoria_id?: string | undefined
    subcategoria_ids?: string[] | undefined
    servico_ids?: string[] | undefined
    redes_sociais?: { plataforma: string; url: string }[] | undefined
    imagens?: { url: string; legenda?: string | undefined }[] | undefined
}

// Confere se tudo que o body aponta existe. Devolve a mensagem de erro, ou null se estiver tudo certo.
export async function validarVinculos(body: VinculosBody): Promise<string | null> {
    if (body.categoria_id) {
        const categoria = await connection("categoria").where({ categoria_id: body.categoria_id }).first()
        if (!categoria) return "Categoria não encontrada"
    }

    if (body.subcategoria_ids && body.subcategoria_ids.length > 0) {
        const unicas = [...new Set(body.subcategoria_ids)]
        const achadas = await connection("subcategoria").whereIn("subcategoria_id", unicas)
        if (achadas.length !== unicas.length) return "Alguma subcategoria (especialidade) não existe"
    }

    if (body.servico_ids && body.servico_ids.length > 0) {
        const unicos = [...new Set(body.servico_ids)]
        const achados = await connection("servico").whereIn("servico_id", unicos)
        if (achados.length !== unicos.length) return "Algum serviço não existe"
    }

    if (body.imagens && body.imagens.length > 10) return "São no máximo 10 imagens"

    return null
}

// Salva os vínculos que vieram no body. O que veio SUBSTITUI o que existia;
// o que não veio (undefined) fica como está.
export async function salvarVinculos(trx: Knex.Transaction, artista_id: string, body: VinculosBody) {
    if (body.categoria_id !== undefined) {
        await trx("artista_categoria").where({ artista_id }).delete()
        await trx("artista_categoria").insert({ artista_id, categoria_id: body.categoria_id })
    }

    if (body.subcategoria_ids !== undefined) {
        await trx("artista_subcategoria").where({ artista_id }).delete()
        const unicas = [...new Set(body.subcategoria_ids)]
        if (unicas.length > 0) {
            await trx("artista_subcategoria").insert(unicas.map((subcategoria_id) => ({ artista_id, subcategoria_id })))
        }
    }

    if (body.servico_ids !== undefined) {
        await trx("artista_servico").where({ artista_id }).delete()
        const unicos = [...new Set(body.servico_ids)]
        if (unicos.length > 0) {
            await trx("artista_servico").insert(unicos.map((servico_id) => ({ artista_id, servico_id })))
        }
    }

    if (body.redes_sociais !== undefined) {
        await trx("rede_social").where({ artista_id }).delete()
        if (body.redes_sociais.length > 0) {
            await trx("rede_social").insert(body.redes_sociais.map((rede) => ({
                rede_social_id: randomUUID(), artista_id, plataforma: rede.plataforma, url: rede.url,
            })))
        }
    }

    if (body.imagens !== undefined) {
        await trx("artista_imagem").where({ artista_id }).delete()
        if (body.imagens.length > 0) {
            await trx("artista_imagem").insert(body.imagens.map((imagem, ordem) => ({
                imagem_id: randomUUID(), artista_id, url: imagem.url, legenda: imagem.legenda ?? null, ordem,
            })))
        }
    }
}
