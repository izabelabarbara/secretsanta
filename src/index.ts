import { register } from "./register";
import { login } from "./login";
import { logout, me } from "./session";

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const { pathname } = new URL(request.url);

        if (pathname === "/api/register") return register(request, env);
        if (pathname === "/api/login") return login(request, env);
        if (pathname === "/api/me") return me(request, env.DB);
        if (pathname === "/api/logout") return logout(request, env.DB);

        if (request.method === "GET" && pathname === "/api/health") {
            return Response.json({ ok: true });
        }

        return new Response("Not found", { status: 404 });
    },
};
