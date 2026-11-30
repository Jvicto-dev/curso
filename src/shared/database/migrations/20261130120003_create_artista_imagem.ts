import type { Knex } from "knex";


export async function up(knex: Knex): Promise<void> {
    await knex.schema.createTable("artista_imagem", (table) => {
        table.uuid("imagem_id").primary()
        table.uuid("artista_id").notNullable()
            .references("artista_id").inTable("artista")
            .onDelete("CASCADE")
        table.string("url").notNullable()       // onde a imagem está guardada
        table.string("legenda")
        table.integer("ordem").notNullable().defaultTo(0) // posição na galeria
        table.timestamp("criado_em").notNullable().defaultTo(knex.fn.now())
    })
}


export async function down(knex: Knex): Promise<void> {
    await knex.schema.dropTable("artista_imagem")
}
