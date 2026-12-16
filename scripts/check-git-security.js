// Repository secret check. Run before every push and before deploying:  npm run check:git
// Looks at files Git would commit (git ls-files when available, otherwise every file outside node_modules/build).
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const root = path.resolve(process.argv[2] || "."); // defaults to the current folder
const SKIP_DIR = new Set(["node_modules", "build", ".git", "coverage"]);
const SECRET_PATTERNS = [
  ["MongoDB URI with credentials", /mongodb(\+srv)?:\/\/[^\s:@/]+:[^\s@/]+@/i],
  ["JWT_SECRET with a real-looking value", /JWT_SECRET\s*=\s*(?!change-me|dev-only|your|<|$)\S{32,}/i],
  ["Private key", /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["AWS access key", /AKIA[0-9A-Z]{16}/],
  ["Hard-coded Bearer token", /Bearer\s+eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/],
];
const TEXT_EXT = new Set([".js", ".jsx", ".json", ".md", ".env", ".yml", ".yaml", ".html", ".css", ".txt", ""]);
const IGNORE_FILES = new Set(["package-lock.json"]);

function listFiles() {
  try {
    const out = execSync("git ls-files --cached --others --exclude-standard", { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    if (out) return { files: out.split("\n"), mode: "git" };
  } catch { /* not a git repository */ }
  const files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) walk(path.join(dir, e.name)); }
      else files.push(path.relative(root, path.join(dir, e.name)));
    }
  })(root);
  return { files, mode: "folder scan (not a git repository, so .gitignore is evaluated by name only)" };
}

// Minimal .gitignore matcher (names and * wildcards, ! exceptions), enough for .env rules.
const gitignoreLines = (fs.existsSync(path.join(root, ".gitignore")) ? fs.readFileSync(path.join(root, ".gitignore"), "utf8") : "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
function isIgnored(name) {
  let ignored = false;
  for (const line of gitignoreLines) {
    const neg = line.startsWith("!"), pat = line.replace(/^!/, "");
    const re = new RegExp("^" + pat.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") + "$");
    if (re.test(name)) ignored = !neg;
  }
  return ignored;
}

const { files, mode } = listFiles();
const problems = [];
const gi = fs.existsSync(path.join(root, ".gitignore")) ? fs.readFileSync(path.join(root, ".gitignore"), "utf8") : "";
for (const need of ["node_modules", ".env"]) if (!gi.split(/\r?\n/).some((l) => l.trim() === need || l.trim().startsWith(need))) problems.push(`.gitignore does not contain "${need}"`);

for (const f of files) {
  const base = path.basename(f);
  const isEnv = /^\.env(\..+)?$/.test(base) && !/\.example$|\.sample$/.test(base);
  if (isEnv && !isIgnored(base)) {
    // A committed env file is acceptable only if it holds no secret-looking keys (e.g. .env.production with GENERATE_SOURCEMAP=false).
    let body = ""; try { body = fs.readFileSync(path.join(root, f), "utf8"); } catch {}
    const risky = body.split(/\r?\n/).filter((l) => /^\s*[A-Z0-9_]*(SECRET|PASSWORD|TOKEN|KEY|URI|URL)[A-Z0-9_]*\s*=\s*\S+/i.test(l) && !l.trim().startsWith("#"));
    if (risky.length) problems.push(`${f}: environment file is NOT ignored by .gitignore and holds ${risky.length} secret-looking setting(s)`);
    continue;
  }
  if (isEnv && isIgnored(base)) continue; // local, ignored: never leaves the machine
  if (IGNORE_FILES.has(base) || !TEXT_EXT.has(path.extname(base))) continue;
  let text; try { text = fs.readFileSync(path.join(root, f), "utf8"); } catch { continue; }
  if (/\.env\.example$/.test(base)) continue; // placeholders only
  for (const [name, re] of SECRET_PATTERNS) if (re.test(text)) problems.push(`${f}: ${name}`);
}

console.log(`Scanned ${files.length} files (${mode}).`);
if (problems.length) { console.log("PROBLEMS:\n - " + problems.join("\n - ")); process.exit(1); }
console.log("OK: no secrets found, .env files are ignored.");
