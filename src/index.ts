import {register, RegistrationEnv} from "./register";

export default {
    async fetch(request: Request, env: RegistrationEnv): Promise<Response> {
        const { pathname } = new URL(request.url);

        if (pathname === "/api/register") return register(request, env);

        if (request.method === "GET" && pathname === "/api/health") {
            return Response.json({ ok: true });
        }

        return new Response("Not found", { status: 404 });
    },
};
