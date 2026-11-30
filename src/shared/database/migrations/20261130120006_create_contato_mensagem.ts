import type { Knex } from "knex";


export async function up(knex: Knex): Promise<void> {
    // mensagens enviadas pelo formulário da página Contato
    await knex.schema.createTable("contato_mensagem", (table) => {
        table.uuid("mensagem_id").primary()
        table.string("nome").notNullable()
        table.string("email").notNullable()
        table.string("tipo").notNullable() // artista, empresa, poder_publico, outro
        table.text("mensagem").notNullable()
        table.boolean("lida").notNullable().defaultTo(false)
        table.timestamp("criado_em").notNullable().defaultTo(knex.fn.now())
    })
}


export async function down(knex: Knex): Promise<void> {
    await knex.schema.dropTable("contato_mensagem")
}
