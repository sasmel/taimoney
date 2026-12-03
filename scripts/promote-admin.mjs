import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith("--"));
const isRemote = args.includes("--remote");

if (!email || !email.includes("@")) {
  console.error("Uso: node scripts/promote-admin.mjs <email> [--remote]");
  process.exit(1);
}

const normalized = email.trim().toLowerCase().replace(/'/g, "''");
const sql = `UPDATE user SET platform_role = 'ADMIN', is_disabled = 0 WHERE lower(email) = '${normalized}';`;

const wranglerArgs = [
  "wrangler",
  "d1",
  "execute",
  "taimoney-db",
  isRemote ? "--remote" : "--local",
  "--command",
  sql,
];

console.log(`Promovendo ${normalized} a ADMIN (${isRemote ? "remoto" : "local"})...`);
execFileSync("npx", wranglerArgs, { stdio: "inherit" });
