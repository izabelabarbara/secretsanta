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

export async function wishes(request: Request, db: D1Database): Promise<Response> {
    if (request.method !== "GET" && request.method !== "POST") {
        return new Response(null, {
            status: 405,
            headers: { ...headers, Allow: "GET, POST" },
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
        return error("Please add wishes from the Secret Santa site.", 403);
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

    const { description, link, comment } = body as Record<string, unknown>;
    if (typeof description !== "string" || !description.trim()) {
        return error("Enter a gift idea.", 400);
    }
    if (comment != null && typeof comment !== "string") {
        return error("The comment must be text.", 400);
    }
    if (link != null && typeof link !== "string") {
        return error("The link must be text.", 400);
    }

    const rawLink = link?.trim();
    const normalizedLink = rawLink ? normalizeLink(rawLink) : null;
    if (rawLink && !normalizedLink) {
        return error("Enter a web address, for example www.example.com/gift.", 400);
    }

    const wish = await db.prepare(`
    INSERT INTO wishes (participant_id, description, link, comment, photo_key IS NOT NULL AS has_photo)
    VALUES (?, ?, ?, ?)
    RETURNING id, description, link, comment
  `).bind(
        participant.id,
        description.trim(),
        normalizedLink,
        comment?.trim() || null,
    ).first<Wish>();

    return Response.json({ wish }, { status: 201, headers });
}