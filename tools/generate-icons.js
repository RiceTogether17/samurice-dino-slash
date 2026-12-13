// Generate launcher icons from the approved title sprite, not a separate
// procedural Riku design. Run: node tools/generate-icons.js
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const icons = [
  ['riku-icon-192.png', 192, .88],
  ['riku-icon-512.png', 512, .88],
  ['riku-maskable-512.png', 512, .82, true],
  ['riku-touch-180.png', 180, .87],
  ['riku-favicon-32.png', 32, .93],
];

async function main() {
  const source = path.join(root, 'assets/sprites/riku-title.webp');
  const { data, info: { width, height } } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  const alpha = (x, y) => data[(y * width + x) * 4 + 3];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (alpha(x,y) <= 16) continue;
    x0 = Math.min(x0,x); y0 = Math.min(y0,y); x1 = Math.max(x1,x); y1 = Math.max(y1,y);
  }
  if (x1 < 0) throw new Error('The title sprite is empty.');
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let radius = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (alpha(x,y) > 16) radius = Math.max(radius, Math.hypot(x-cx,y-cy));
  }
  const sprite = await sharp(source).extract({ left:x0, top:y0, width:w, height:h }).png().toBuffer();
  const dir = path.join(root, 'assets/icons');
  fs.mkdirSync(dir, { recursive: true });
  for (const [file,size,fill,maskable] of icons) {
    // Android can apply a circle, squircle or another mask. Keep every
    // opaque part of the mascot inside the central 40%-radius safe circle.
    const scale = Math.min(fill * size / Math.max(w,h), maskable ? (size*.39-2)/radius : Infinity);
    const iw = Math.round(w*scale), ih = Math.round(h*scale);
    const art = await sharp(sprite).resize(iw,ih,{fit:'fill'}).toBuffer();
    await sharp({create:{width:size,height:size,channels:3,background:'#E0541A'}})
      .composite([{input:art,left:Math.floor((size-iw)/2),top:Math.floor((size-ih)/2)}])
      .removeAlpha().png({palette:true,quality:88,compressionLevel:9})
      .toFile(path.join(dir,file));
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
