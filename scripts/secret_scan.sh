#!/usr/bin/env bash
# Scan tracked files and the full git history for secrets before the repo goes public.
# Exit code 1 if anything is found.
set -u
cd "$(dirname "$0")/.."

PATTERN='AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY|"private_key"|client_secret|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_|xox[bp]-'
# This script's own PATTERN line matches itself; skip that exact line, nothing else.
SELF="PATTERN='$PATTERN'"
found=0

echo "Tracked files:"
if git ls-files -z | xargs -0 grep -nIE "$PATTERN" 2>/dev/null | grep -vF "scripts/secret_scan.sh:7:$SELF"; then found=1; else echo "  clean"; fi

echo "Tracked files that should never be committed:"
if git ls-files | grep -Ei '(^|/)\.env$|\.env\.local$|\.db$|service.?account|adminsdk|\.pem$|\.key$|\.cache/|uploads/'; then found=1; else echo "  none"; fi

echo "Git history (all branches):"
if git log -p --all | grep -vxF -e "+$SELF" -e "-$SELF" -e " $SELF" | grep -nE "$PATTERN"; then found=1; else echo "  clean"; fi

exit $found
