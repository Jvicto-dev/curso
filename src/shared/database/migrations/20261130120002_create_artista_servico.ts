import type { Knex } from "knex";


export async function up(knex: Knex): Promise<void> {
    await knex.schema.createTable("artista_servico", (table) => {
        table.uuid("artista_id").notNullable()
            .references("artista_id").inTable("artista")
            .onDelete("CASCADE")
        table.uuid("servico_id").notNullable()
            .references("servico_id").inTable("servico")
            .onDelete("CASCADE")

        // chave primária composta: o mesmo par não pode se repetir
        table.primary(["artista_id", "servico_id"])
    })
}


export async function down(knex: Knex): Promise<void> {
    await knex.schema.dropTable("artista_servico")
}
