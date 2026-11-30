import type { Knex } from "knex";


export async function up(knex: Knex): Promise<void> {
    await knex.schema.createTable("evento", (table) => {
        table.uuid("evento_id").primary()

        // chaves estrangeiras
        table.uuid("categoria_id") // categoria do evento (vazio = todas)
            .references("categoria_id").inTable("categoria")
            .onDelete("SET NULL")
        table.uuid("criado_por") // usuário da prefeitura que cadastrou
            .references("usuario_id").inTable("usuario")

        // dados do evento
        table.string("slug").notNullable().unique() // ex.: festival-cultural (usado na URL)
        table.string("titulo").notNullable()
        table.string("tipo").notNullable() // ex.: chamamento, contratacao, expositores, curadoria, oficina
        table.text("descricao")
        table.text("requisitos") // um requisito por linha
        table.string("local")
        table.date("data_evento")
        table.string("imagem_url")

        // publicação
        table.string("status").notNullable().defaultTo("rascunho") // rascunho, publicado, encerrado
        table.timestamp("criado_em").notNullable().defaultTo(knex.fn.now())
    })
}


export async function down(knex: Knex): Promise<void> {
    await knex.schema.dropTable("evento")
}
