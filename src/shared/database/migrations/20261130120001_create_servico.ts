import type { Knex } from "knex";


export async function up(knex: Knex): Promise<void> {
    await knex.schema.createTable("servico", (table) => {
        table.uuid("servico_id").primary()
        table.string("nome").notNullable().unique() // ex.: Shows, Oficinas, Exposições
    })
}


export async function down(knex: Knex): Promise<void> {
    await knex.schema.dropTable("servico")
}
