#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "Usage: ./install-skill.sh /exact/path/to/skills/cndns-resource-skill" >&2
  exit 2
fi

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/skill/cndns-resource-skill" && pwd)"
TARGET_DIR="$1"

if [ ! -f "$SOURCE_DIR/SKILL.md" ]; then
  echo "Source Skill is incomplete: $SOURCE_DIR" >&2
  exit 1
fi
if [ "$(basename "$TARGET_DIR")" != "cndns-resource-skill" ]; then
  echo "Target must be the exact Skill folder and end with 'cndns-resource-skill': $TARGET_DIR" >&2
  exit 1
fi

mkdir -p "$TARGET_DIR"
TARGET_DIR="$(cd "$TARGET_DIR" && pwd)"
if [ "$TARGET_DIR" = "$SOURCE_DIR" ]; then
  echo "Target is already the source Skill directory." >&2
  exit 1
fi

for item in SKILL.md LICENSE NOTICE agents scripts references; do
  cp -R "$SOURCE_DIR/$item" "$TARGET_DIR/"
done

printf '{\n  "installed": true,\n  "skillName": "cndns-resource-skill",\n  "target": "%s",\n  "entry": "%s/SKILL.md"\n}\n' \
  "$TARGET_DIR" "$TARGET_DIR"
