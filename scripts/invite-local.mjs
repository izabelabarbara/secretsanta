import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const email = process.argv[2]?.trim();
if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Usage: node scripts/invite-local.mjs person@example.com");
  process.exit(1);
}

const token = randomBytes(32).toString("base64url");
const digest = createHash("sha256").update(token).digest("hex");
const emailSql = "'" + email.replaceAll("'", "''") + "'";
const sql = `INSERT INTO participants(email, invite_digest, expires_at)
  VALUES (${emailSql}, '${digest}', unixepoch() + 86400)
  ON CONFLICT(email) DO UPDATE SET
    invite_digest = excluded.invite_digest, expires_at = excluded.expires_at
  WHERE participants.username IS NULL
  RETURNING id`;
const root = fileURLToPath(new URL("../", import.meta.url));
const output = execFileSync("node", [
  "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB",
  "--local", "--json", "--command", sql,
], { cwd: root, encoding: "utf8" });
if (!JSON.parse(output)[0]?.results?.length) {
  console.error("This email address is already registered.");
  process.exit(1);
}
console.log("http://localhost:8787/register#invite=" + token);
