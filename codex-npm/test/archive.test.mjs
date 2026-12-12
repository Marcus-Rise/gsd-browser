import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import test from "node:test";

const archive = resolve(process.env.GSD_BROWSER_NATIVE_PACK ?? "");
const expectedPlatforms = ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64"];

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout: 15_000 });
  assert.equal(result.status, 0, `${command}: ${result.stderr || result.error}`);
  return result.stdout.trim();
}

function json(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

test("one npm archive installs offline and starts its bundled CLI and MCP", { timeout: 25_000 }, async (context) => {
  assert.ok(statSync(archive).isFile(), "set GSD_BROWSER_NATIVE_PACK to an npm tarball");
  assert.ok(statSync(archive).size < 50 * 1024 * 1024, "Codex compressed archive limit");
  const directory = mkdtempSync(join(tmpdir(), "gsd-browser-native-smoke-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  run("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "--cache", join(directory, "cache"), archive], directory);

  const dependencies = json(join(directory, "package.json")).dependencies;
  const [name] = Object.keys(dependencies);
  assert.equal(name, "@marcus-rise/gsd-browser", "installed package identity");
  const root = join(directory, "node_modules", name);
  const manifestPath = join(root, "plugin.json");
  assert.ok(statSync(manifestPath, { throwIfNoEntry: false })?.isFile(), "archive has a portable plugin manifest");
  const plugin = json(manifestPath);
  const packageJson = json(join(root, "package.json"));
  assert.equal(plugin.name, "gsd-browser", "Codex plugin identity");
  assert.equal(packageJson.version, "0.2.2", "npm release version");
  assert.equal(plugin.version, packageJson.version, "Codex and npm use the same release version");
  assert.equal(packageJson.scripts, undefined, "no installation lifecycle scripts");
  assert.equal(packageJson.dependencies, undefined, "archive owns all runtime dependencies");
  assert.equal(packageJson.optionalDependencies, undefined, "Codex unpacks only this archive");
  assert.match(readFileSync(join(root, "skills", "gsd-browser", "SKILL.md"), "utf8"), /^---\nname: gsd-browser\n/);
  for (const platform of expectedPlatforms) {
    const binary = join(root, "bin", platform, "gsd-browser");
    assert.ok(statSync(binary).mode & 0o111, `${platform} binary is executable`);
  }
  assert.equal(run(join(directory, "node_modules", ".bin", "gsd-browser"), ["--version"], directory), "gsd-browser 0.2.2");

  const config = json(join(root, "mcp.json")).mcpServers["gsd-browser"];
  assert.equal(config.type, "stdio");
  assert.equal(config.command, "node", "MCP starts from any project directory");
  assert.deepEqual(config.args, ["${PLUGIN_ROOT}/bin/gsd-browser", "mcp"]);
  assert.equal(config.extensions["com.openai"].required, true);
  const args = config.args.map(arg => arg.replaceAll("${PLUGIN_ROOT}", root));
  // Use an unrelated cwd, as the real Codex thread may run in another project.
  const process = spawn(config.command, args, { cwd: directory, stdio: ["pipe", "pipe", "ignore"] });
  context.after(() => process.kill());
  const lines = createInterface({ input: process.stdout })[Symbol.asyncIterator]();
  function send(method, params, id) {
    process.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params, id }) + "\n");
  }
  async function response(id) {
    for (let next = await lines.next(); !next.done; next = await lines.next()) {
      const line = next.value;
      const message = JSON.parse(line);
      if (message.id === id) return message;
    }
    assert.fail(`MCP closed before responding to ${id}`);
  }
  send("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "archive-smoke", version: "1" } }, 1);
  assert.equal((await response(1)).result.serverInfo.version, "0.2.2");
  send("notifications/initialized", {});
  send("tools/list", {}, 2);
  const tools = (await response(2)).result.tools.map(tool => tool.name);
  assert.ok(tools.includes("browser_navigate"));
  assert.ok(tools.includes("browser_snapshot"));
  process.stdin.end();
});
