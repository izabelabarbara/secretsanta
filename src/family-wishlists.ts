import { currentParticipant } from "./session";

const headers = { "Cache-Control": "no-store" };

type Participant = {
    id: number;
    username: string;
};

type FamilyWish = {
    id: number;
    description: string;
    link: string | null;
    comment: string | null;
    has_photo: number;
};

export async function familyWishlists(
    request: Request,
    env: Env,
    participantId?: number,
    wishId?: number,
): Promise<Response> {
    if (request.method !== "GET") {
        return new Response(null, {
            status: 405,
            headers: { ...headers, Allow: "GET" },
        });
    }

    const viewer = await currentParticipant(request, env.DB);
    if (!viewer) {
        return Response.json(
            { message: "Sign in to continue." },
            { status: 401, headers },
        );
    }

    if (participantId === undefined) {
        const { results } = await env.DB.prepare(`
      SELECT id, username, wishlist_note
      FROM participants
      WHERE username IS NOT NULL AND id <> ?
      ORDER BY username COLLATE NOCASE, id
    `).bind(viewer.id).all<Participant>();

        return Response.json({ participants: results }, { headers });
    }

    if (wishId !== undefined) {
        const wish = await env.DB.prepare(`
      SELECT w.photo_key
      FROM wishes AS w
      JOIN participants AS p ON p.id = w.participant_id
      WHERE p.id = ? AND p.username IS NOT NULL AND w.id = ?
    `).bind(participantId, wishId).first<{ photo_key: string | null }>();

        if (!wish?.photo_key) {
            return Response.json({ message: "Photo not found." }, { status: 404, headers });
        }

        const photo = await env.WISH_PHOTOS.get(wish.photo_key);
        if (!photo) {
            return Response.json({ message: "Photo not found." }, { status: 404, headers });
        }

        return new Response(photo.body, {
            headers: {
                ...headers,
                "Content-Type": photo.httpMetadata?.contentType ?? "application/octet-stream",
                "X-Content-Type-Options": "nosniff",
            },
        });
    }

    const participant = await env.DB.prepare(`
    SELECT id, username
    FROM participants
    WHERE id = ? AND username IS NOT NULL
  `).bind(participantId).first<Participant>();

    if (!participant) {
        return Response.json(
            { message: "Participant not found." },
            { status: 404, headers },
        );
    }

    const { results } = await env.DB.prepare(`
    SELECT id, description, link, comment, photo_key IS NOT NULL AS has_photo
    FROM wishes
    WHERE participant_id = ?
    ORDER BY id
  `).bind(participantId).all<FamilyWish>();

    return Response.json({ participant, wishes: results }, { headers });
}