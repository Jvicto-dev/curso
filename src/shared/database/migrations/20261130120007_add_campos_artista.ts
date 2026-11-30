import type { Knex } from "knex";

// Campos que o formulário de cadastro do site pede e o artista ainda não tinha.

export async function up(knex: Knex): Promise<void> {
    await knex.schema.alterTable("artista", (table) => {
        table.string("disponibilidade") // ex.: "finais de semana, noites"
        table.string("portfolio_url")
        table.string("video_url")
    })
}


export async function down(knex: Knex): Promise<void> {
    await knex.schema.alterTable("artista", (table) => {
        table.dropColumn("disponibilidade")
        table.dropColumn("portfolio_url")
        table.dropColumn("video_url")
    })
}
