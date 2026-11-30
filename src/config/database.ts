import "dotenv/config"
import knex, { type Knex } from "knex"
export const config: Knex.Config = {
  client: "better-sqlite3",
  connection: {
    // o arquivo do banco vem do .env (DB_FILE); sem ele, usa ./db.sqlite
    filename: process.env.DB_FILE || "./db.sqlite"
  },
  useNullAsDefault: true,
  migrations: {
    directory: "./src/shared/database/migrations"
  },
  seeds: {
    directory: "./src/shared/database/seeds"
  },
}
export const connection = knex(config)
