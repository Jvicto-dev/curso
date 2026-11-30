import type { Knex } from "knex"
import { randomBytes, randomUUID } from "node:crypto"
import bcrypt from "bcryptjs"

// Dados que o site precisa pra funcionar: categorias, serviços, bairros e um usuário admin.
// Rodar: npm run knex -- seed:run
// Pode rodar mais de uma vez: só insere o que ainda não existe.

const CATEGORIAS = ["Música", "Dança", "Teatro", "Artes Visuais", "Fotografia", "Artesanato", "Cultura Popular", "DJ", "Outros"]
const SERVICOS = ["Apresentações", "Eventos", "Festas", "Shows", "Oficinas", "Exposições", "Outros"]
const BAIRROS = ["Centro", "Vila Rezende", "Paulista", "Piracicamirim", "Santa Terezinha", "Nova Piracicaba", "Água Branca", "Santa Rosa"]

export async function seed(knex: Knex): Promise<void> {
    for (const nome of CATEGORIAS) {
        const existe = await knex("categoria").where({ nome }).first()
        if (!existe) await knex("categoria").insert({ categoria_id: randomUUID(), nome })
    }

    for (const nome of SERVICOS) {
        const existe = await knex("servico").where({ nome }).first()
        if (!existe) await knex("servico").insert({ servico_id: randomUUID(), nome })
    }

    // As coordenadas (latitude/longitude) ficam vazias: preencha pelo PUT /bairro/:id
    for (const nome of BAIRROS) {
        const existe = await knex("bairro").where({ nome }).first()
        if (!existe) await knex("bairro").insert({ bairro_id: randomUUID(), nome })
    }

    // Usuário admin pra entrar no painel. E-mail e senha podem vir do .env (ADMIN_EMAIL e ADMIN_SENHA).
    // Sem ADMIN_SENHA, uma senha aleatória é gerada e mostrada UMA vez no terminal.
    const email = process.env.ADMIN_EMAIL || "admin@prefeitura.exemplo"
    const jaExiste = await knex("usuario").where({ email }).first()

    if (!jaExiste) {
        const senha = process.env.ADMIN_SENHA || randomBytes(9).toString("base64url")
        await knex("usuario").insert({
            usuario_id: randomUUID(),
            name: "Administrador",
            email,
            senha_hash: await bcrypt.hash(senha, 8),
            perfil: "admin",
        })
        console.log(`Admin criado: ${email}`)
        if (!process.env.ADMIN_SENHA) console.log(`Senha gerada: ${senha}  (anote: ela não aparece de novo)`)
    }
}
