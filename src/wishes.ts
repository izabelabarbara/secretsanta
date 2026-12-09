import { currentParticipant } from "./session";

type Wish = {
    id: number;
    description: string;
    link: string | null;
    comment: string | null;
    has_photo: number;
};

const headers = { "Cache-Control": "no-store" };

function error(message: string, status: number): Response {
    return Response.json({ message }, { status, headers });
}

function normalizeLink(value: string): string | null {
    // Accept a shop domain pasted without its scheme.
    const bareDomain = /^[\w-]+(?:\.[\w-]+)+(?=[:/?#]|$)/;
    const candidate = bareDomain.test(value) ? `https://${value}` : value;

    try {
        const url = new URL(candidate);
        if (url.protocol !== "https:" && url.protocol !== "http:") return null;
        if (url.username || url.password) return null;
        return url.href;
    } catch {
        return null;
    }
}

export async function wishes(
    request: Request,
    env: Env,
    wishId?: number,
): Promise<Response> {
    const db = env.DB;
    const isCollection = wishId === undefined;
    const allowed = isCollection ? ["GET", "POST"] : ["PUT", "DELETE"];

    if (!allowed.includes(request.method)) {
        return new Response(null, {
            status: 405,
            headers: { ...headers, Allow: allowed.join(", ") },
        });
    }

    const participant = await currentParticipant(request, db);
    if (!participant) return error("Sign in to continue.", 401);

    if (request.method === "GET") {
        const { results } = await db.prepare(`
            SELECT id, description, link, comment, photo_key IS NOT NULL AS has_photo
            FROM wishes
            WHERE participant_id = ?
            ORDER BY id
        `).bind(participant.id).all<Wish>();

        return Response.json({ wishes: results }, { headers });
    }

    if (request.headers.get("Origin") !== new URL(request.url).origin) {
        return error("Make changes from the Secret Santa site.", 403);
    }

    if (request.method === "DELETE" && wishId !== undefined) {
        const existing = await db.prepare(`
            SELECT photo_key FROM wishes WHERE id = ? AND participant_id = ?
        `).bind(wishId, participant.id).first<{ photo_key: string | null }>();

        if (!existing) return error("Wish not found.", 404);

        if (existing.photo_key) {
            await env.WISH_PHOTOS.delete(existing.photo_key);
        }

        const result = await db.prepare(`
            DELETE FROM wishes
            WHERE id = ? AND participant_id = ? AND photo_key IS ?
        `).bind(wishId, participant.id, existing.photo_key).run();

        if (!result.meta.changes) {
            return error("This wish changed. Refresh your list and try again.", 409);
        }

        return new Response(null, { status: 204, headers });
    }

    const contentType = request.headers.get("Content-Type")?.split(";")[0];
    if (contentType?.trim().toLowerCase() !== "application/json") {
        return error("Send the wish as JSON.", 415);
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return error("The request body must be valid JSON.", 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return error("Send a wish as a JSON object.", 400);
    }

    const { description, link, comment, removePhoto } = body as Record<string, unknown>;

    if (typeof description !== "string" || !description.trim()) {
        return error("Enter a gift idea.", 400);
    }
    if (comment != null && typeof comment !== "string") {
        return error("The comment must be text.", 400);
    }
    if (link != null && typeof link !== "string") {
        return error("The link must be text.", 400);
    }
    if (removePhoto !== undefined && typeof removePhoto !== "boolean") {
        return error("Invalid photo removal option.", 400);
    }

    const rawLink = link?.trim();
    const normalizedLink = rawLink ? normalizeLink(rawLink) : null;
    if (rawLink && !normalizedLink) {
        return error("Enter a web address, for example www.example.com/gift.", 400);
    }

    const values = [description.trim(), normalizedLink, comment?.trim() || null];

    if (wishId === undefined) {
        const wish = await db.prepare(`
            INSERT INTO wishes (participant_id, description, link, comment)
            VALUES (?, ?, ?, ?)
            RETURNING id, description, link, comment, 0 AS has_photo
        `).bind(participant.id, ...values).first<Wish>();

        return Response.json({ wish }, { status: 201, headers });
    }

    if (removePhoto === true) {
        const existing = await db.prepare(`
            SELECT photo_key FROM wishes WHERE id = ? AND participant_id = ?
        `).bind(wishId, participant.id).first<{ photo_key: string | null }>();

        if (!existing) return error("Wish not found.", 404);

        if (existing.photo_key) {
            await env.WISH_PHOTOS.delete(existing.photo_key);
        }

        const wish = await db.prepare(`
            UPDATE wishes
            SET description = ?, link = ?, comment = ?, photo_key = NULL
            WHERE id = ? AND participant_id = ? AND photo_key IS ?
            RETURNING id, description, link, comment, 0 AS has_photo
        `).bind(...values, wishId, participant.id, existing.photo_key).first<Wish>();

        if (!wish) return error("This wish changed. Refresh your list and try again.", 409);
        return Response.json({ wish }, { headers });
    }

    const wish = await db.prepare(`
        UPDATE wishes
        SET description = ?, link = ?, comment = ?
        WHERE id = ? AND participant_id = ?
        RETURNING id, description, link, comment, photo_key IS NOT NULL AS has_photo
    `).bind(...values, wishId, participant.id).first<Wish>();

    if (!wish) return error("Wish not found.", 404);
    return Response.json({ wish }, { headers });
}