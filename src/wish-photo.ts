import { currentParticipant } from "./session";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const headers = { "Cache-Control": "no-store" };

function error(message: string, status: number): Response {
    return Response.json({ message }, { status, headers });
}

async function readPhoto(request: Request): Promise<Uint8Array | Response> {
    if (!request.body) return error("Choose a photo to upload.", 400);

    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            size += value.byteLength;
            if (size > MAX_PHOTO_BYTES) {
                await reader.cancel();
                return error("Choose a photo smaller than or equal to 5 MiB.", 413);
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }

    if (size === 0) return error("The selected file is empty.", 400);

    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return bytes;
}

function photoType(bytes: Uint8Array): string | null {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return "image/jpeg";
    }

    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (png.every((byte, index) => bytes[index] === byte)) {
        return "image/png";
    }

    const fourCC = (offset: number) =>
        String.fromCharCode(...bytes.subarray(offset, offset + 4));

    if (fourCC(0) === "RIFF" && fourCC(8) === "WEBP") {
        return "image/webp";
    }

    return null;
}

export async function wishPhoto(
    request: Request,
    env: Env,
    wishId: number,
): Promise<Response> {
    if (request.method !== "GET" && request.method !== "PUT") {
        return new Response(null, {
            status: 405,
            headers: { ...headers, Allow: "GET, PUT" },
        });
    }

    if (
        request.method === "PUT" &&
        request.headers.get("Origin") !== new URL(request.url).origin
    ) {
        return error("Upload the photo from the Secret Santa site.", 403);
    }

    const participant = await currentParticipant(request, env.DB);
    if (!participant) return error("Sign in to continue.", 401);

    const wish = await env.DB.prepare(`
    SELECT photo_key
    FROM wishes
    WHERE id = ? AND participant_id = ?
  `).bind(wishId, participant.id).first<{ photo_key: string | null }>();

    if (!wish) return error("Wish not found.", 404);

    if (request.method === "GET") {
        if (!wish.photo_key) return error("This wish has no photo.", 404);

        const photo = await env.WISH_PHOTOS.get(wish.photo_key);
        if (!photo) return error("Photo not found.", 404);

        return new Response(photo.body, {
            headers: {
                ...headers,
                "Content-Type": photo.httpMetadata?.contentType ?? "application/octet-stream",
                "X-Content-Type-Options": "nosniff",
            },
        });
    }

    const bytes = await readPhoto(request);
    if (bytes instanceof Response) return bytes;

    const contentType = photoType(bytes);
    if (!contentType) return error("Choose a JPEG, PNG, or WebP photo.", 415);

    const newKey = `wishes/${wishId}/${crypto.randomUUID()}`;
    await env.WISH_PHOTOS.put(newKey, bytes, {
        httpMetadata: { contentType },
    });

    const update = await env.DB.prepare(`
    UPDATE wishes
    SET photo_key = ?
    WHERE id = ? AND participant_id = ? AND photo_key IS ?
  `).bind(newKey, wishId, participant.id, wish.photo_key).run();

    if (update.meta.changes === 0) {
        await env.WISH_PHOTOS.delete(newKey);
        return error("This wish changed during the upload. Refresh and try again.", 409);
    }

    if (wish.photo_key !== null) {
        try {
            await env.WISH_PHOTOS.delete(wish.photo_key);
        } catch (cause) {
            // The new photo is already saved and linked to the wish.
            console.error("Could not remove the previous wish photo", wish.photo_key, cause);
        }
    }

    return new Response(null, { status: 204, headers });
}