#!/data/data/com.termux/files/usr/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo 'Нужен Node.js. В Termux выполните pkg install nodejs-lts и повторите запуск.' >&2
  exit 1
fi
if ! node -e "require('node:sqlite')" >/dev/null 2>&1; then
  echo 'Нужен Node.js со встроенным node:sqlite. Обновите пакет nodejs-lts в Termux.' >&2
  exit 1
fi
exec node server.js "$@"
