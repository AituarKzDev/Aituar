#!/bin/sh
# Запуск на Linux и macOS. Нужен Node.js 22.13 или новее: https://nodejs.org
cd "$(dirname "$0")" || exit 1
NODE=runtime/node; [ -x "$NODE" ] || NODE=$(command -v node) || { echo "Установите Node.js 24 с сайта nodejs.org и запустите снова."; exit 1; }
exec "$NODE" server.js "$@"
