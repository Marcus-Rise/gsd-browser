import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const recipe = dirname(fileURLToPath(import.meta.url));
const checkout = dirname(recipe);
const [outputArgument, cacheArgument] = process.argv.slice(2);
if (!outputArgument) throw new Error("usage: node codex-npm/pack.mjs OUTPUT_DIRECTORY [VERIFIED_ASSET_CACHE]");
const { sourceCommit, releaseTag, binaries } = JSON.parse(readFileSync(join(recipe, "upstream-release.json"), "utf8"));
const output = resolve(outputArgument);
mkdirSync(output, { recursive: true });
const staging = mkdtempSync(join(tmpdir(), "gsd-browser-codex-pack-"));
const upstreamFiles = ["LICENSE-APACHE", "LICENSE-MIT", "docs/mcp.md", "docs/AGENT-BEST-PRACTICES.md", "scripts/mcp-quickstart.sh"];

function run(command, args, cwd = checkout) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout: 125_000 });
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr?.trim() || result.error || result.status}`);
  return result.stdout.trim();
}

function copy(source, destination) {
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination, { recursive: true });
}

try {
  run("git", ["diff", "--quiet", sourceCommit, "--", ...upstreamFiles, "gsd-browser-skill"]);
  for (const file of ["package.json", "plugin.json", "mcp.json", "upstream-release.json", "bin/gsd-browser", "README.md"]) {
    copy(join(recipe, file), join(staging, "package", file));
  }
  for (const file of upstreamFiles) copy(join(checkout, file), join(staging, "package", file));
  copy(join(checkout, "gsd-browser-skill"), join(staging, "package", "skills", "gsd-browser"));
  chmodSync(join(staging, "package", "bin", "gsd-browser"), 0o755);

  for (const [platform, expectedHash] of Object.entries(binaries)) {
    const name = `gsd-browser-${platform}`;
    const cached = cacheArgument && join(resolve(cacheArgument), name);
    const destination = join(staging, "package", "bin", platform, "gsd-browser");
    mkdirSync(dirname(destination), { recursive: true });
    if (cached && existsSync(cached)) {
      copy(cached, destination);
    } else {
      const url = `https://github.com/open-gsd/gsd-browser/releases/download/${releaseTag}/${name}`;
      run("curl", ["--fail", "--location", "--silent", "--show-error", "--retry", "2", "--max-time", "90", "--output", destination, url]);
    }
    const actualHash = createHash("sha256").update(readFileSync(destination)).digest("hex");
    if (actualHash !== expectedHash) throw new Error(`unexpected SHA-256 for ${name}: ${actualHash}`);
    chmodSync(destination, 0o755);
  }

  const npm = ["pack", "--ignore-scripts", "--json", "--cache", join(staging, "npm-cache"), "--pack-destination", staging];
  const [packed] = JSON.parse(run("npm", npm, join(staging, "package")));
  const tarball = join(staging, packed.filename);
  const bytes = statSync(tarball).size;
  if (bytes >= 50 * 1024 * 1024) throw new Error(`archive is ${bytes} bytes, above the Codex limit`);
  const delivery = join(output, packed.filename);
  copy(tarball, delivery);
  console.log(JSON.stringify({ file: delivery, bytes, integrity: packed.integrity }));
} finally {
  rmSync(staging, { recursive: true, force: true });
}
