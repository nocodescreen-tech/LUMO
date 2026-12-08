#!/usr/bin/env bash
# Generates throwaway credentials, solely for the ephemeral CI database.
set -euo pipefail
umask 077
dir="${1:?fixture directory required}"
mkdir -p "$dir"
for ca in trusted unrelated; do
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 \
    -subj "/CN=LUMO disposable fixture $ca" -addext "basicConstraints=critical,CA:TRUE" \
    -keyout "$dir/$ca.key" -out "$dir/$ca.crt" >/dev/null 2>&1
done
openssl req -newkey rsa:2048 -nodes -subj '/CN=localhost' \
  -keyout "$dir/server.key" -out "$dir/server.csr" >/dev/null 2>&1
printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' > "$dir/server.ext"
openssl x509 -req -in "$dir/server.csr" -CA "$dir/trusted.crt" -CAkey "$dir/trusted.key" \
  -CAcreateserial -days 2 -extfile "$dir/server.ext" -out "$dir/server.crt" >/dev/null 2>&1
