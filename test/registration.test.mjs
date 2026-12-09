import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import test from "node:test";

const origin = "http://127.0.0.1:8787";
const suffix = randomBytes(8).toString("hex");
const password = "a local test passphrase " + suffix;

function issue(label) {
  const email = label + "-" + suffix + "@example.test";
  const link = execFileSync(process.execPath, ["scripts/invite-local.mjs", email], {
    encoding: "utf8",
  }).trim();
  return { email, token: new URLSearchParams(new URL(link).hash.slice(1)).get("invite") };
}

function localSql(sql) {
  const raw = execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--local",
    "--json", "--command", sql,
  ], { encoding: "utf8" });
  return JSON.parse(raw)[0].results;
}

async function redeem(token, username, chosenPassword = password) {
  const response = await fetch(origin + "/api/register", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ username, password: chosenPassword }),
  });
  return response.status;
}

// Run against a local wrangler dev server on port 8787 after applying migrations.
test("one winner under concurrent redemption; no replay", async () => {
  const { email, token } = issue("race");
  const statuses = await Promise.all([
    redeem(token, "first_" + suffix),
    redeem(token, "second_" + suffix),
  ]);
  assert.deepEqual(statuses.sort(), [201, 410]);
  assert.equal(await redeem(token, "third_" + suffix), 410);
  const rows = localSql(`SELECT username, invite_digest, password_hash FROM participants WHERE email = '${email}'`);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].invite_digest, null);
  assert.match(rows[0].password_hash, /^scrypt\$/);
  assert.ok(["first_" + suffix, "second_" + suffix].includes(rows[0].username));
});

test("expiry is enforced by the database", async () => {
  const { email, token } = issue("expired");
  localSql(`UPDATE participants SET expires_at = unixepoch() - 1 WHERE email = '${email}'`);
  assert.equal(await redeem(token, "expired_" + suffix), 410);
  assert.equal(localSql(`SELECT username FROM participants WHERE email = '${email}'`)[0].username, null);
});

test("validation and a case-insensitive name collision leave the invite usable", async () => {
  const alpha = issue("alpha");
  const beta = issue("beta");
  assert.equal(await redeem(alpha.token, "member_" + suffix, "short"), 400);
  assert.equal(await redeem(alpha.token, "member_" + suffix), 201);
  assert.equal(await redeem(beta.token, "MEMBER_" + suffix), 409);
  assert.equal(await redeem(beta.token, "other_" + suffix), 201);
});
