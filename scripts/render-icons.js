// Gantt AI — regenerate icon PNGs (transparent background) + Windows ICO + macOS ICNS
// from appIcon.svg. Usage: node scripts/render-icons.js
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const iconsDir = path.join(__dirname, '..', 'resources', 'icons');
const svg = fs.readFileSync(path.join(iconsDir, 'appIcon.svg'));
const sizes = [16, 32, 48, 64, 128, 256, 512, 1024];
const icoSizes = [16, 32, 48, 64, 128, 256]; // Windows ICO doesn't need 512/1024

(async () => {
  for (const s of sizes) {
    await sharp(svg, { density: 300 })
      .resize(s, s)
      .png()
      .toFile(path.join(iconsDir, `appIcon-${s}.png`));
    console.log(`appIcon-${s}.png`);
  }
  fs.copyFileSync(path.join(iconsDir, 'appIcon-256.png'), path.join(iconsDir, 'appIcon.png'));

  // ICO container embedding the PNGs (valid since Windows Vista)
  const pngs = icoSizes.map(s => fs.readFileSync(path.join(iconsDir, `appIcon-${s}.png`)));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(icoSizes.length, 4);
  let offset = 6 + 16 * icoSizes.length;
  const entries = [], datas = [];
  icoSizes.forEach((s, i) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(s === 256 ? 0 : s, 0);
    e.writeUInt8(s === 256 ? 0 : s, 1);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(pngs[i].length, 8);
    e.writeUInt32LE(offset, 12);
    offset += pngs[i].length;
    entries.push(e); datas.push(pngs[i]);
  });
  fs.writeFileSync(path.join(iconsDir, 'appIcon.ico'), Buffer.concat([header, ...entries, ...datas]));
  console.log('appIcon.ico');

  // macOS ICNS via iconutil (macOS-only tool — skip gracefully elsewhere, build-package.sh
  // on macOS is the only place appIcon.icns actually gets used).
  if (process.platform === 'darwin') {
    const iconset = fs.mkdtempSync(path.join(os.tmpdir(), 'ganttai-iconset-')) + '/appIcon.iconset';
    fs.mkdirSync(iconset);
    const map = {
      'icon_16x16.png': 16, 'icon_16x16@2x.png': 32,
      'icon_32x32.png': 32, 'icon_32x32@2x.png': 64,
      'icon_128x128.png': 128, 'icon_128x128@2x.png': 256,
      'icon_256x256.png': 256, 'icon_256x256@2x.png': 512,
      'icon_512x512.png': 512, 'icon_512x512@2x.png': 1024
    };
    for (const [name, size] of Object.entries(map)) {
      fs.copyFileSync(path.join(iconsDir, `appIcon-${size}.png`), path.join(iconset, name));
    }
    execFileSync('iconutil', ['-c', 'icns', iconset, '-o', path.join(iconsDir, 'appIcon.icns')]);
    fs.rmSync(path.dirname(iconset), { recursive: true, force: true });
    console.log('appIcon.icns');
  } else {
    console.log('(skipped appIcon.icns — iconutil is macOS-only)');
  }
})();
