#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="${1:-${XDG_DATA_HOME:-$HOME/.local/share}/cndns-resource-mcp}"
CLIENT_CONFIG="${2:-}"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18 or newer is required." >&2
  exit 1
fi

NODE_PATH="$(command -v node)"
NODE_VERSION="$(node -p 'process.versions.node')"
NODE_MAJOR="${NODE_VERSION%%.*}"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "Node.js 18 or newer is required. Found $NODE_VERSION." >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR"
INSTALL_DIR="$(cd "$INSTALL_DIR" && pwd)"

if [ "$INSTALL_DIR" != "$SOURCE_DIR" ]; then
  for item in bin src data scripts examples test package.json README.md LICENSE NOTICE mcp-config.example.json install.ps1 install.sh; do
    if [ -e "$SOURCE_DIR/$item" ]; then
      cp -R "$SOURCE_DIR/$item" "$INSTALL_DIR/"
    fi
  done
fi

ENTRY_PATH="$INSTALL_DIR/bin/cndns-resource-mcp.mjs"
if [ ! -f "$ENTRY_PATH" ]; then
  echo "Installed entry point was not found: $ENTRY_PATH" >&2
  exit 1
fi

"$NODE_PATH" --check "$ENTRY_PATH"
"$NODE_PATH" - "$NODE_PATH" "$ENTRY_PATH" "$INSTALL_DIR/cndns-resource-mcp.generated.json" <<'NODE'
const fs = require('node:fs');
const [nodePath, entryPath, outputPath] = process.argv.slice(2);
const config = {
  mcpServers: {
    'cndns-resource-mcp': {
      command: nodePath,
      args: [entryPath],
      env: {},
    },
  },
};
fs.writeFileSync(outputPath, JSON.stringify(config, null, 2) + '\n');
NODE

if [ -n "$CLIENT_CONFIG" ]; then
  "$NODE_PATH" - "$CLIENT_CONFIG" "$NODE_PATH" "$ENTRY_PATH" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const [configPath, nodePath, entryPath] = process.argv.slice(2);
let config = {};
if (fs.existsSync(configPath)) {
  const raw = fs.readFileSync(configPath, 'utf8');
  if (raw.trim()) {
    try {
      config = JSON.parse(raw);
    } catch {
      console.error(`Client config is not valid JSON: ${configPath}. No changes were made.`);
      process.exit(1);
    }
  }
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  fs.copyFileSync(configPath, `${configPath}.bak.${stamp}`);
} else {
  fs.mkdirSync(path.dirname(path.resolve(configPath)), { recursive: true });
}
if (!config || typeof config !== 'object' || Array.isArray(config)) {
  console.error('Client config root must be a JSON object. No changes were made.');
  process.exit(1);
}
if (!config.mcpServers || typeof config.mcpServers !== 'object' || Array.isArray(config.mcpServers)) {
  config.mcpServers = {};
}
config.mcpServers['cndns-resource-mcp'] = { command: nodePath, args: [entryPath], env: {} };
fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
NODE
fi

cat <<EOF
{
  "installed": $([ "$INSTALL_DIR" != "$SOURCE_DIR" ] && echo true || echo false),
  "installDir": "$INSTALL_DIR",
  "entryPoint": "$ENTRY_PATH",
  "node": "$NODE_PATH",
  "nodeVersion": "$NODE_VERSION",
  "generatedConfig": "$INSTALL_DIR/cndns-resource-mcp.generated.json",
  "updatedClientConfig": ${CLIENT_CONFIG:+"$CLIENT_CONFIG"}$([ -n "$CLIENT_CONFIG" ] || echo null),
  "credentials": "Not stored. Configure via environment variables or let the server/client ask at runtime."
}
EOF
