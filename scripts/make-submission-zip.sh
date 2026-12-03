#!/usr/bin/env bash
# make-submission-zip.sh — builds a sanitized zip archive of entregalocal
# from git HEAD (including LICENSE) for clean distribution / evaluation.
#
# Usage:
#   scripts/make-submission-zip.sh [-o OUTPUT.zip]   build zip from HEAD
#   scripts/make-submission-zip.sh --check [FILE.zip]
#                                                    validate an existing zip
#                                                    (default: /tmp/entregalocal-upload.zip)
#
# Included:  git HEAD snapshot (git archive), including LICENSE, README.md,
#            .gitignore, and .env.example files.
# Excluded:  .git/, AGENTS.md, scripts/make-submission-zip.sh, node_modules/,
#            dist/, .env, local DB/OSRM data, and local GPS tracks.
#
# Exit codes: 0 ok · 2 invalid usage · 3 missing prerequisite · 4 validation failed
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEFAULT_OUT="/tmp/entregalocal-upload.zip"
OUT="$DEFAULT_OUT"
MODE="build"

while [[ $# -gt 0 ]]; do
  case "$1" in
    -o)
      [[ $# -ge 2 ]] || { echo "invalid usage: -o requires a path" >&2; exit 2; }
      OUT="$2"
      shift 2
      ;;
    --check)
      MODE="check"
      shift
      ;;
    -h|--help)
      sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      if [[ "$MODE" == "check" && "$1" != -* ]]; then
        OUT="$1"
        shift
      else
        echo "invalid usage: $1" >&2
        exit 2
      fi
      ;;
  esac
done

log() { echo "[$1/$2] $3"; }

# python3 zipfile is used as the packager so zip(1) is not required
require() {
  command -v "$1" >/dev/null 2>&1 || { echo "missing prerequisite: $1" >&2; exit 3; }
}
require git
require tar
require python3

# ---- zip validation (used by --check and at the end of build) ---------------
validate_zip() {
  local zip="$1"
  [[ -f "$zip" ]] || { echo "zip not found: $zip" >&2; exit 4; }

  python3 - "$zip" <<'PYEOF'
import os
import re
import sys
import zipfile

z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
fail = []

# 1. No .git/, AGENTS.md, or the submission packager script itself
bad_meta = [
    n for n in names
    if n.startswith(".git/") or "/.git/" in n
    or n.endswith("AGENTS.md") or "/AGENTS.md" in n
    or n.endswith("scripts/make-submission-zip.sh")
]
if bad_meta:
    fail.append(f"forbidden metadata in zip: {bad_meta[:5]}")

# 2. No build artifacts, local env files, DB volumes, or personal GPS tracks
bad_artifacts = [
    n for n in names
    if "node_modules/" in n
    or n.endswith("/.env")
    or "/dist/" in n
    or "/pgdata/" in n
    or "infra/osrm/data/" in n
    or "routes/tracks/" in n
    or "__pycache__/" in n
]
if bad_artifacts:
    fail.append(f"build artifact or local data in zip: {bad_artifacts[:5]}")

# 3. Essential files must be present (including LICENSE)
essentials = (
    "entregalocal/LICENSE",
    "entregalocal/README.md",
    "entregalocal/package.json",
    "entregalocal/pnpm-lock.yaml",
    "entregalocal/.gitignore",
    "entregalocal/apps/api/package.json",
    "entregalocal/apps/api/.env.example",
    "entregalocal/apps/web/package.json",
    "entregalocal/apps/web/.env.example",
    "entregalocal/apps/mobile/shared/src/commonMain/kotlin/br/com/entregalocal/shared/TrackingPolicy.kt",
)
for want in essentials:
    if want not in names:
        fail.append(f"missing essential file: {want}")

# 4. Secret & personal path scan across text files
secret_pat = re.compile(
    rb"(sk-[A-Za-z0-9]{20,}|api[_-]?key\s*[:=]\s*['\"][A-Za-z0-9]{16,}|tskey-[A-Za-z0-9-]+)"
)
extra_terms = [t.strip() for t in os.environ.get("EXTRA_FORBIDDEN_TERMS", "").split(",") if t.strip()]
extra_re = ("|" + "|".join(re.escape(t) for t in extra_terms)) if extra_terms else ""
personal_pat = re.compile(
    (r"(/home/[A-Za-z0-9._-]+/|/Users/[A-Za-z0-9._-]+/" + extra_re + r")").encode(),
    re.IGNORECASE,
)
text_exts = (
    ".ts", ".tsx", ".js", ".mjs", ".py", ".kt", ".kts", ".swift",
    ".md", ".yml", ".yaml", ".sh", ".example", ".properties", ".toml", ".html",
)
for n in names:
    if n.endswith(text_exts):
        data = z.read(n)
        if secret_pat.search(data):
            fail.append(f"possible secret in {n}")
        if personal_pat.search(data):
            fail.append(f"possible personal path or internal host in {n}")

if fail:
    print("VALIDATION FAILED:")
    for f in fail:
        print(f"  - {f}")
    sys.exit(4)

print(f"VALIDATION OK — {len(names)} files, sanitized and complete (LICENSE included)")
PYEOF
}

# ---- --check mode: read-only validation -------------------------------------
if [[ "$MODE" == "check" ]]; then
  validate_zip "$OUT"
  exit 0
fi

# ---- build mode -------------------------------------------------------------
if [[ $(git -C "$REPO_ROOT" status --porcelain | wc -l) -ne 0 ]]; then
  echo "WARNING: working tree is dirty — the zip reflects committed HEAD, not uncommitted edits" >&2
fi

HEAD_SHA="$(git -C "$REPO_ROOT" rev-parse --short HEAD)"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "PLAN:"
echo "  1. git archive HEAD ($HEAD_SHA) into $STAGE"
echo "  2. remove AGENTS.md and scripts/make-submission-zip.sh"
echo "  3. package into $OUT (with LICENSE and all tracked project files)"
echo "  4. validate zip (forbidden files, essentials incl. LICENSE, secret & personal-path scan)"

log 1 4 "extracting HEAD ($HEAD_SHA)"
git -C "$REPO_ROOT" archive HEAD --prefix=entregalocal/ | tar -x -C "$STAGE"

log 2 4 "sanitizing"
rm -rf "$STAGE/entregalocal/AGENTS.md" "$STAGE/entregalocal/scripts/make-submission-zip.sh"
rmdir "$STAGE/entregalocal/scripts" 2>/dev/null || true

log 3 4 "packaging"
rm -f "$OUT"
python3 - "$STAGE" "$OUT" <<'PYEOF'
import os, sys, zipfile

stage_dir, out_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
    for root, dirs, files in os.walk(stage_dir):
        dirs.sort()
        files.sort()
        for fname in files:
            full = os.path.join(root, fname)
            rel = os.path.relpath(full, stage_dir)
            zf.write(full, rel)
PYEOF

log 4 4 "validating"
validate_zip "$OUT"
echo "READY: $OUT (HEAD $HEAD_SHA)"
