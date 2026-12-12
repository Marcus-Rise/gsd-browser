# GSD Browser native npm plugin experiment

This experimental package embeds official GSD Browser 0.2.2 binaries for Linux and macOS on x64 and arm64. It contains the upstream skill, the dual upstream licenses, a portable plugin manifest, and a standard stdio MCP definition. Chrome or Chromium and Node.js must already be installed on the host.

From the fork checkout, assemble the package with `node codex-npm/pack.mjs <output-directory> [asset-cache]`. The build verifies SHA-256 for every release binary. The optional cache accepts files named as in the upstream release. npm installation and MCP startup use the contents of the resulting archive without a download step.

Run the archive smoke test from the checkout with `GSD_BROWSER_NATIVE_PACK=<archive.tgz> node --test codex-npm/test/archive.test.mjs`.
