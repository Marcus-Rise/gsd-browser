# GSD Browser for Codex

`@marcus-rise/gsd-browser` bundles the GSD Browser CLI, skill, and stdio MCP server. It supports Linux and macOS on x64 and arm64. Node.js 18 or later and Chrome or Chromium must be installed on the host.

## Install from an archive

```sh
npm install --ignore-scripts ./marcus-rise-gsd-browser-0.2.2.tgz
./node_modules/.bin/gsd-browser --version
```

## Codex marketplace

Once the package is published to npm, add this entry to `plugins` in `.agents/plugins/marketplace.json`.

```json
{
  "name": "gsd-browser",
  "source": {
    "source": "npm",
    "package": "@marcus-rise/gsd-browser",
    "version": "0.2.2"
  },
  "policy": {"installation": "INSTALLED_BY_DEFAULT", "authentication": "ON_INSTALL"},
  "category": "Developer Tools"
}
```

## Build from source

```sh
output=$(mktemp -d)
node codex-npm/pack.mjs "$output"
GSD_BROWSER_NATIVE_PACK="$output/marcus-rise-gsd-browser-0.2.2.tgz" node --test codex-npm/test/archive.test.mjs
```

The build checks each official release binary against [its pinned SHA-256](upstream-release.json). Pass a directory of downloaded release assets as the second argument to `pack.mjs` to build offline.
