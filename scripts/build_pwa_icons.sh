#!/usr/bin/env bash
# Derive app assets from the unmodified club logo. Requires ImageMagick.
set -euo pipefail
icon_repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
icon_assets="$icon_repo_root/site/assets"
icon_source="$icon_assets/sbc-logo.png"
if command -v magick >/dev/null 2>&1; then
  icon_renderer=magick
else
  icon_renderer=convert
fi
# Square platforms: small outer margin, retaining the complete original badge.
"$icon_renderer" "$icon_source" -trim +repage -resize 482x482 \
  -background '#0d1c2f' -alpha remove -alpha off -gravity center -extent 512x512 \
  "PNG24:$icon_assets/sbc-app-v2-512.png"
"$icon_renderer" "$icon_assets/sbc-app-v2-512.png" -resize 192x192 \
  "PNG24:$icon_assets/sbc-app-v2-192.png"
# Android adaptive icons: opaque full-bleed background and all badge pixels
# inside the central 40%-radius safe circle, including the two banners.
"$icon_renderer" "$icon_source" -trim +repage -resize 350x350 \
  -background '#0d1c2f' -alpha remove -alpha off -gravity center -extent 512x512 \
  "PNG24:$icon_assets/sbc-app-v2-maskable-512.png"
