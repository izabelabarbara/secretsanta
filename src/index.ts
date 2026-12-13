import { register } from "./register";
import { login } from "./login";
import { logout, me, updateWishlistNote } from "./session";
import { wishes } from "./wishes";
import { wishPhoto } from "./wish-photo";
import { familyWishlists } from "./family-wishlists";
import { passwordReset } from "./password-resets";

export default {
    async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
        const { pathname } = new URL(request.url);
        if (pathname === "/api/register") return register(request, env);
        if (pathname === "/api/forgot-password" || pathname === "/api/reset-password") {
            return passwordReset(request, env, ctx);
        }
        if (pathname === "/api/login") return login(request, env);
        if (pathname === "/api/me") return me(request, env.DB);
        if (pathname === "/api/me/wishlist-note") {
            return updateWishlistNote(request, env.DB);
        }
        if (pathname === "/api/logout") return logout(request, env.DB);
        if (pathname === "/api/me/wishes") return wishes(request, env);

        const wishRoute = /^\/api\/me\/wishes\/([1-9]\d*)$/.exec(pathname);
        if (wishRoute) {
            const wishId = Number(wishRoute[1]);
            if (!Number.isSafeInteger(wishId)) {
                return Response.json({ message: "Invalid wish ID." }, { status: 400 });
            }
            return wishes(request, env, wishId);
        }

        const photoRoute = /^\/api\/me\/wishes\/([1-9]\d*)\/photo$/.exec(pathname);
        if (photoRoute) {
            const wishId = Number(photoRoute[1]);
            if (!Number.isSafeInteger(wishId)) {
                return Response.json({ message: "Invalid wish ID." }, { status: 400 });
            }
            return wishPhoto(request, env, wishId);
        }

        if (pathname === "/api/participants") {
            return familyWishlists(request, env);
        }

        const familyRoute =
            /^\/api\/participants\/([1-9]\d*)\/wishes(?:\/([1-9]\d*)\/photo)?$/.exec(pathname);

        if (familyRoute) {
            const participantId = Number(familyRoute[1]);
            const wishId = familyRoute[2] === undefined ? undefined : Number(familyRoute[2]);

            if (
                !Number.isSafeInteger(participantId) ||
                (wishId !== undefined && !Number.isSafeInteger(wishId))
            ) {
                return Response.json({ message: "Invalid ID." }, { status: 400 });
            }

            return familyWishlists(request, env, participantId, wishId);
        }

        if (request.method === "GET" && pathname === "/api/health") {
            return Response.json({ ok: true });
        }

        return new Response("Not found", { status: 404 });
    },
};
