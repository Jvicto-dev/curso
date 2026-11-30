import { connection } from "../../config/database.js"

// "Cia. Teatro do Engenho" -> "cia-teatro-do-engenho"
export function gerarSlug(texto: string) {
    return texto
        .normalize("NFD").replace(/[̀-ͯ]/g, "") // tira os acentos
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")                      // o que não é letra ou número vira "-"
        .replace(/^-+|-+$/g, "")                          // tira "-" do começo e do fim
        || "item"
}

// Gera um slug que ainda não existe na tabela: marina-sol, marina-sol-2, marina-sol-3...
export async function slugUnico(tabela: string, texto: string) {
    const base = gerarSlug(texto)
    let slug = base
    let numero = 2

    while (await connection(tabela).where({ slug }).first()) {
        slug = `${base}-${numero}`
        numero++
    }

    return slug
}
