#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Kailangan muna ng Node.js. I-download ang LTS sa https://nodejs.org, tapos buksan ulit ito."
  exit 1
fi
exec node office.js "$@"
