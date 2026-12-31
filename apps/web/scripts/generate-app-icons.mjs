import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(scriptDir, "../public");

function iconMarkup(size) {
  const scale = size / 512;
  const n = (value) => Math.round(value * scale * 100) / 100;

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <rect width="${size}" height="${size}" rx="${n(96)}" fill="#12211f"/>
      <rect x="${n(42)}" y="${n(42)}" width="${n(428)}" height="${n(428)}" rx="${n(66)}"
        fill="none" stroke="#f1e5c8" stroke-width="${n(12)}"/>
      <path d="M ${n(116)} ${n(352)} H ${n(226)} Q ${n(268)} ${n(352)} ${n(268)} ${n(310)}
        V ${n(202)} Q ${n(268)} ${n(160)} ${n(310)} ${n(160)} H ${n(396)}"
        fill="none" stroke="#f1e5c8" stroke-linecap="round" stroke-width="${n(30)}"/>
      <circle cx="${n(116)}" cy="${n(352)}" r="${n(42)}" fill="#e85d4a"
        stroke="#12211f" stroke-width="${n(12)}"/>
      <circle cx="${n(396)}" cy="${n(160)}" r="${n(42)}" fill="#f3c95c"
        stroke="#12211f" stroke-width="${n(12)}"/>
      <path d="M ${n(98)} ${n(352)} H ${n(134)} M ${n(116)} ${n(334)} V ${n(370)}"
        stroke="#fff8e9" stroke-linecap="round" stroke-width="${n(8)}"/>
      <circle cx="${n(396)}" cy="${n(160)}" r="${n(13)}" fill="#12211f"/>
    </svg>
  `;
}

async function writeIcon(size, filename) {
  await sharp(Buffer.from(iconMarkup(size)))
    .png({ compressionLevel: 9, palette: true })
    .toFile(path.join(publicDir, filename));
}

await mkdir(publicDir, { recursive: true });
await Promise.all([
  writeIcon(192, "icon-192.png"),
  writeIcon(512, "icon-512.png"),
  writeIcon(180, "apple-touch-icon.png"),
  writeIcon(64, "favicon.png"),
]);
