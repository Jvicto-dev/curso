import type { Knex } from "knex";


export async function up(knex: Knex): Promise<void> {
    // botão "Tenho interesse" da página do evento
    await knex.schema.createTable("interesse_evento", (table) => {
        table.uuid("evento_id").notNullable()
            .references("evento_id").inTable("evento")
            .onDelete("CASCADE")
        table.uuid("artista_id").notNullable()
            .references("artista_id").inTable("artista")
            .onDelete("CASCADE")
        table.text("mensagem") // recado opcional do artista
        table.timestamp("criado_em").notNullable().defaultTo(knex.fn.now())

        // chave primária composta: o artista demonstra interesse uma vez por evento
        table.primary(["evento_id", "artista_id"])
    })
}


export async function down(knex: Knex): Promise<void> {
    await knex.schema.dropTable("interesse_evento")
}
