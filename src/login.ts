import { Buffer } from "node:buffer";
import {createHash, randomBytes, scrypt, timingSafeEqual} from "node:crypto";

const SESSION_SECONDS = 14 * 24 * 60 * 60;
const DUMMY_HASH = [
    "scrypt", "16384", "8", "5",
    Buffer.alloc(16).toString("base64"), Buffer.alloc(32).toString("base64"),
].join("$");

function reply(status: number, message: string, headers: Record<string, string> = {}) {
    return Response.json({ message }, {
        status, headers: {"Cache-Control": "no-store", ...headers },
    });
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
    const [algorithm, n, r, p, salt64, key64, extra] = stored.split("$");
    if (algorithm !== "scrypt" || n !== "16384" || r !== "8" || p !== "5" || !salt64 || !key64 || extra !== undefined) return false;

    const salt = Buffer.from(salt64, "base64");
    const expected = Buffer.from(key64, "base64");
    if (salt.length !== 16 || expected.length !== 32) return false;

    const actual = await new Promise<Buffer>((resolve, reject) => {
        scrypt(password, salt, 32, {N: 16384, r:8, p: 5}, (error, key) => {
            if (error) reject(error);
            else resolve(key);
        });
    });
    return timingSafeEqual(actual, expected);
}

async function readCredentials(request: Request) {
  // Bound memory even if the request has no Content-Length header.
  const reader = request.body?.getReader();
  if (!reader) return null;
  const buffer = new Uint8Array(4096);
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.length > buffer.length - length) {
      await reader.cancel();
      return null;
    }
    buffer.set(value, length);
    length += value.length;
  }

  try {
    const form = JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
    if (typeof form?.identifier !== "string" || typeof form.password !== "string") return null;
    const identifier = form.identifier.trim();
    if (!identifier || identifier.length > 254 || !form.password || [...form.password].length > 128) return null;
    return { identifier, password: form.password as string };
  } catch {
    return null;
  }
}

export async function login(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return reply(405, "Use POST.", { Allow: "POST" });
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return reply(403, "Use the login page on this site.");
  }
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
    return reply(415, "Expected JSON.");
  }

  const limited = () => reply(429, "Try again in a minute.", { "Retry-After": "60" });
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!(await env.LOGIN_LIMIT.limit({ key: "ip:" + ip })).success) return limited();

  const form = await readCredentials(request);
  if (!form) return reply(400, "Enter a username or email and a password.");
  const identifierKey = createHash("sha256").update(form.identifier.toLowerCase()).digest("hex");
  if (!(await env.LOGIN_LIMIT.limit({ key: "identifier:" + identifierKey })).success) return limited();

  const account = await env.DB.prepare(`
    SELECT id, password_hash FROM participants
    WHERE (username = ? OR email = ?) AND password_hash IS NOT NULL
  `).bind(form.identifier, form.identifier).first<{ id: number; password_hash: string }>();

  // Run scrypt even on a lookup miss to avoid a fast "unknown account" response.
  const matches = await passwordMatches(form.password, account?.password_hash ?? DUMMY_HASH);
  if (!account || !matches) return reply(401, "Incorrect username, email, or password.");

  const token = randomBytes(32).toString("base64url");
  const digest = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
    const session = await env.DB.prepare(`
      INSERT INTO sessions (token_digest, participant_id, expires_at)
      SELECT ?, id, ?
      FROM participants
      WHERE id = ? AND password_hash = ?
    `).bind(digest, expiresAt, account.id, account.password_hash).run();

    if (session.meta.changes !== 1) {
        return reply(401, "Incorrect username, email, or password.");
    }
  return reply(200, "Signed in.", {
    "Set-Cookie": `__Host-santa_session=${token}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Lax`,
  });
}

