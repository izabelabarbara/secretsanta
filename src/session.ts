import { createHash } from "node:crypto";

type Participant = { id: number; username: string };

export async function currentParticipant(
  request: Request,
  db: D1Database,
): Promise<Participant | null> {
  const digest = sessionDigest(request);
  if (!digest) return null;

  return db.prepare(`
    SELECT p.id, p.username
    FROM sessions AS s
    JOIN participants AS p ON p.id = s.participant_id
    WHERE s.token_digest = ? AND s.expires_at > ?
  `).bind(digest, new Date().toISOString()).first<Participant>();
}

export async function me(request: Request, db: D1Database): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
  }

  const participant = await currentParticipant(request, db);
  if (!participant) {
    return Response.json({ message: "Sign in to continue." }, { status: 401, headers });
  }
  return Response.json(participant, { headers });
}

function sessionDigest(request: Request): string | null {
  const cookies = request.headers.get("Cookie") ?? "";
  const token = cookies.match(
      /(?:^|;\s*)__Host-santa_session=([A-Za-z0-9_-]{43})(?=;|$)/,
  )?.[1];

  if (!token) return null;
  return createHash("sha256").update(token).digest("hex");
}

export async function logout(request: Request, db: D1Database): Promise<Response> {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return new Response(null, { status: 403 });
  }

  const digest = sessionDigest(request);
  if (digest) {
    await db.prepare("DELETE FROM sessions WHERE token_digest = ?")
        .bind(digest)
        .run();
  }

  return new Response(null, {
    status: 204,
    headers: {
      "Cache-Control": "no-store",
      "Set-Cookie":
          "__Host-santa_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    },
  });
}