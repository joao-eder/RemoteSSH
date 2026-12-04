#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "O build Flatpak deve ser executado no Linux (validação alvo: Ubuntu 24.04+)." >&2
  exit 1
fi
for tool in flatpak flatpak-builder node npm; do
  command -v "$tool" >/dev/null || { echo "Ferramenta ausente: $tool" >&2; exit 1; }
done

export SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-1786329600}"
trap 'echo "::error::flatpak-build falhou na linha $LINENO do script. As annotations seguintes contêm o tail do build.log."' ERR
npm ci
npm ci --prefix frontend
npm run build
npx electron-builder --linux dir --x64 --publish never

BUILD_DIR="$ROOT/build/flatpak"
REPO_DIR="$ROOT/build/flatpak-repo"
VERSION="$(node -p "require('./package.json').version")"
flatpak-builder --force-clean --user --install-deps-from=flathub --arch=x86_64 \
  "$BUILD_DIR" "$ROOT/flatpak/com.remotessh.RemoteSSH.yml"
rm -rf "$REPO_DIR"
flatpak build-export --arch=x86_64 "$REPO_DIR" "$BUILD_DIR" stable
flatpak build-bundle --arch=x86_64 "$REPO_DIR" \
  "$ROOT/release/RemoteSSH-$VERSION-x86_64.flatpak" com.remotessh.RemoteSSH stable

echo "Bundle criado em release/RemoteSSH-$VERSION-x86_64.flatpak"
