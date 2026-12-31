#!/usr/bin/env bash
# Envia a pasta dist/ para o alojamento (cPanel da WebHS ou IONOS) por FTPS ou SFTP.
# Normalmente corre sozinho no GitHub (ação "Publicar site"). Para correr à mão:
#   FTP_HOST=... FTP_USER=... FTP_PASSWORD=... FTP_DIR=/public_html/novo ./scripts/deploy.sh
# Opcional: FTP_PROTOCOL=sftp (por omissão: ftps), FTP_PORT.
# FTP_HOST deve ser o nome do servidor que consta no certificado (ex.: o "hostname" do cPanel).
# Nunca escrever a palavra-passe neste ficheiro.
set -euo pipefail

: "${FTP_HOST:?Falta FTP_HOST}" "${FTP_USER:?Falta FTP_USER}" "${FTP_PASSWORD:?Falta FTP_PASSWORD}" "${FTP_DIR:?Falta FTP_DIR}"
PROTO="${FTP_PROTOCOL:-ftps}"
[ -f dist/index.html ] || { echo "Falta dist/: corra primeiro npm run build"; exit 1; }
command -v lftp >/dev/null || { echo "Falta o lftp (sudo apt-get install -y lftp)"; exit 1; }

if [ "$PROTO" = "sftp" ]; then
  URL="sftp://${FTP_HOST}:${FTP_PORT:-22}"
  OPTS="set sftp:auto-confirm yes;"
else
  URL="ftp://${FTP_HOST}:${FTP_PORT:-21}"
  OPTS="set ftp:ssl-force true; set ftp:ssl-protect-data true;"
fi

# Ficheiros novos/alterados primeiro; o index.html vai no fim (para não haver páginas partidas);
# depois apagam-se de /assets os ficheiros de versões antigas.
lftp -u "$FTP_USER","$FTP_PASSWORD" "$URL" <<LFTP
$OPTS
set net:max-retries 3; set net:timeout 30;
mkdir -p -f "$FTP_DIR"
cd "$FTP_DIR"
mirror --reverse --only-newer --parallel=4 --exclude-glob index.html --verbose dist/ ./
put dist/index.html -o index.html
mirror --reverse --delete --only-newer --verbose dist/assets/ ./assets/
bye
LFTP
echo "Site publicado em $FTP_DIR"
