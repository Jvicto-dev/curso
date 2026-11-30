import "@fastify/jwt"

// Diz pro TypeScript o que vai dentro do token.
// Assim, request.user.sub e request.user.perfil funcionam com autocomplete em qualquer rota.
declare module "@fastify/jwt" {
    interface FastifyJWT {
        payload: { sub: string; perfil: string }
        user: { sub: string; perfil: string; iat: number; exp: number }
    }
}
