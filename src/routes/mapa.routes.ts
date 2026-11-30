import type { FastifyInstance } from "fastify"
import { connection } from "../config/database.js"
import { listarArtistas } from "../shared/artistas.js"

type MapaQuery = {
    categoria?: string | undefined // id ou nome (ex.: ?categoria=Música)
}

export async function mapaRoutes(app: FastifyInstance) {
    // GET /mapa -> página "Mapa Cultural": cada bairro com as coordenadas e os artistas aprovados dele
    app.get("/", async (request) => {
        const { categoria } = request.query as MapaQuery

        const bairros = await connection("bairro").select("*").orderBy("nome")
        const artistas = await listarArtistas({ categoria, status: "aprovado" })

        // Junta os artistas no bairro de cada um
        return bairros.map((bairro) => ({
            ...bairro,
            artistas: artistas
                .filter((artista) => artista.bairro_id === bairro.bairro_id)
                .map((artista) => ({
                    artista_id: artista.artista_id,
                    slug: artista.slug,
                    nome_artistico: artista.nome_artistico,
                    foto: artista.foto,
                    categorias: artista.categorias,
                })),
        }))
    })
}
