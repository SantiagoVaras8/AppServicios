#!/usr/bin/env sh
# Batería de ataques contra el backend local (ver docs/03-seguridad.md).
# Empaqueta el backend real con esbuild, reemplazando solo el almacenamiento y la criptografía
# nativos por equivalentes de Node, y lo ataca como lo haría un cliente modificado.
set -e
cd "$(dirname "$0")"
npx -y -p node@22 -p esbuild@0.25 esbuild attack.ts --bundle --platform=node --format=esm \
  --outfile=.out/attack.mjs --tsconfig=../../tsconfig.json --define:__DEV__=true \
  --alias:@react-native-async-storage/async-storage=./stubs/async-storage.js \
  --alias:react-native=./stubs/react-native.js \
  --alias:expo-crypto=./stubs/expo-crypto.js --log-level=warning
npx -y -p node@22 node .out/attack.mjs
