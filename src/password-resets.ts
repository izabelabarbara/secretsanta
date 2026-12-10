import { createHash, randomBytes } from "node:crypto";
import { hashPassword } from "./register";

const resetPage = "https://santa.void.rodeo/password-reset";
const sender = "welcome@santa.void.rodeo";
const genericMessage = "If you have a registered account, check your email for a reset link.";
const liveToken = "token_digest = ? AND used = 0 AND issued_at > unixepoch() - 1800";

function reply(status: number, message: string, headers: Record<string, string> = {}) {
    return Response.json({ message }, {
        status,
        headers: { "Cache-Control": "no-store", ...headers },
    });
}

function digest(token: string) {
    return createHash("sha256").update(token).digest("hex");
}

async function readForm(request: Request): Promise<Record<string, unknown> | null> {
    const reader = request.body?.getReader();
    if (!reader) return null;
    const bytes = new Uint8Array(4096);
    let size = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value.length > bytes.length - size) {
            await reader.cancel();
            return null;
        }
        bytes.set(value, size);
        size += value.length;
    }
    try {
        const data = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
        return data && typeof data === "object" && !Array.isArray(data) ? data : null;
    } catch {
        return null;
    }
}

async function issueReset(env: Env, identifier: string) {
    const account = await env.DB.prepare(`
    SELECT id, email FROM participants
    WHERE (username = ? OR email = ?) AND password_hash IS NOT NULL
  `).bind(identifier, identifier).first<{ id: number; email: string }>();
    if (!account) return;

    const token = randomBytes(32).toString("base64url");
    // One conditional write reserves both the per-person and site-wide allowance.
    const reservation = await env.DB.prepare(`
    INSERT INTO password_resets (token_digest, participant_id, issued_at)
    SELECT ?, ?, unixepoch()
    WHERE NOT EXISTS (
      SELECT 1 FROM password_resets WHERE participant_id = ? AND issued_at > unixepoch() - 600
    ) AND (SELECT COUNT(*) FROM password_resets WHERE issued_at > unixepoch() - 86400) < 30
  `).bind(digest(token), account.id, account.id).run();
    if (!reservation.meta.changes) return;

    await env.EMAIL.send({
        from: sender,
        to: account.email,
        subject: "Reset your Secret Santa password",
        text: [
            "Someone requested a password reset for your Secret Santa account.",
            "Open this link within 30 minutes to choose a new password.",
            resetPage + "#token=" + token,
            "If you did not request this, you can ignore this email.",
        ].join("\n\n"),
    });
    await env.DB.prepare("DELETE FROM password_resets WHERE issued_at <= unixepoch() - 86400").run();
}

export async function passwordReset(
    request: Request, env: Env, ctx: ExecutionContext,
): Promise<Response> {
    const requestingEmail = new URL(request.url).pathname === "/api/forgot-password";
    const method = request.method;
    if (method !== "POST" && (requestingEmail || method !== "GET")) {
        return reply(405, "Unsupported method.", { Allow: requestingEmail ? "POST" : "GET, POST" });
    }
    if (method === "POST") {
        if (request.headers.get("Origin") !== new URL(request.url).origin) {
            return reply(403, "Use the password reset page on this site.");
        }
        if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
            return reply(415, "Expected JSON.");
        }
    }

    const ip = request.headers.get("CF-Connecting-IP") ?? "local";
    const key = (requestingEmail ? "reset-email:" : "reset-token:") + ip;
    if (!(await env.LOGIN_LIMIT.limit({ key })).success) {
        return reply(429, "Try again in a minute.", { "Retry-After": "60" });
    }

    if (requestingEmail) {
        const data = await readForm(request);
        const identifier = typeof data?.identifier === "string" ? data.identifier.trim() : "";
        if (!identifier || identifier.length > 254) return reply(400, "Enter your username or email.");
        ctx.waitUntil(issueReset(env, identifier).catch((error: unknown) => {
            // Include only a provider error code, never the address, reset URL or form body.
            const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
            console.error("Password-reset email processing failed", code);
        }));
        return reply(202, genericMessage);
    }

    const invalid = () => reply(410, "This reset link has expired or has already been used.");
    const token = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    if (!token) return invalid();
    const tokenDigest = digest(token);
    const owner = `SELECT participant_id FROM password_resets WHERE ${liveToken}`;
    if (!await env.DB.prepare(owner).bind(tokenDigest).first()) return invalid();
    if (method === "GET") return reply(200, "Choose a new password.");

    const data = await readForm(request);
    const password = data?.password;
    if (typeof password !== "string" || [...password].length < 15 || [...password].length > 128) {
        return reply(400, "Use a password of 15–128 characters.");
    }
    const hash = await hashPassword(password);
    // Recheck validity at write time. The migration trigger spends links and revokes sessions
    // in this same statement, including when two submissions started simultaneously.
    const updated = await env.DB.prepare(`
    UPDATE participants SET password_hash = ? WHERE id = (${owner}) RETURNING id
  `).bind(hash, tokenDigest).first<{ id: number }>();
    return updated ? reply(200, "Password changed. You can now log in.") : invalid();
}
