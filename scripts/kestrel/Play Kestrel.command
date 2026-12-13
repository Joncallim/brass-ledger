#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -x ./runtime/node ]; then
  exec ./runtime/node play.mjs "$@"
fi
if command -v node >/dev/null 2>&1; then
  exec node play.mjs "$@"
fi
printf '%s\n' "No Node runtime was found. Use the download for your operating system, or install Node 22 or newer."
exit 1
