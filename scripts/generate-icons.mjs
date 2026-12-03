import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  const crcVal = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderIconPng(size, maskable = false) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const margin = maskable ? size * 0.16 : size * 0.08;
  const radius = maskable ? 0 : size * 0.22;

  const isInsideRoundedRect = (x, y) => {
    if (maskable) return true;
    const min = 0;
    const max = size - 1;
    const r = radius;
    if (x < r && y < r) return (x - r) ** 2 + (y - r) ** 2 <= r ** 2;
    if (x > max - r && y < r) return (x - (max - r)) ** 2 + (y - r) ** 2 <= r ** 2;
    if (x < r && y > max - r) return (x - r) ** 2 + (y - (max - r)) ** 2 <= r ** 2;
    if (x > max - r && y > max - r) return (x - (max - r)) ** 2 + (y - (max - r)) ** 2 <= r ** 2;
    return x >= min && x <= max && y >= min && y <= max;
  };

  const cx = size / 2;
  const cy = size / 2;
  const inner = size - margin * 2;
  const left = margin;
  const top = margin;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      if (!isInsideRoundedRect(x, y)) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Fundo azul-marinho (#0F172A)
      let r = 15;
      let g = 23;
      let b = 42;
      const a = 255;

      const nx = (x - left) / inner;
      const ny = (y - top) / inner;

      // Barra horizontal do T
      const inTopBar = nx >= 0.2 && nx <= 0.8 && ny >= 0.24 && ny <= 0.36;
      // Haste vertical do T
      const inStem = nx >= 0.43 && nx <= 0.57 && ny >= 0.24 && ny <= 0.78;
      // Ponto verde esmeralda (#10B981)
      const dx = (x - (left + inner * 0.71)) / (inner * 0.11);
      const dy = (y - (top + inner * 0.67)) / (inner * 0.11);
      const inDot = dx * dx + dy * dy <= 1;

      // Sutil anel interno
      const rx = Math.abs(x - cx);
      const ry = Math.abs(y - cy);
      const onRing =
        !maskable &&
        Math.max(rx, ry) > size * 0.41 &&
        Math.max(rx, ry) < size * 0.425 &&
        rx + ry < size * 0.78;

      if (inDot) {
        r = 16;
        g = 185;
        b = 129;
      } else if (inTopBar || inStem) {
        r = 248;
        g = 250;
        b = 252;
      } else if (onRing) {
        r = 16;
        g = 185;
        b = 129;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve(process.cwd(), "public/icons");
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, "icon-192.png"), renderIconPng(192, false));
fs.writeFileSync(path.join(outDir, "icon-512.png"), renderIconPng(512, false));
fs.writeFileSync(path.join(outDir, "icon-maskable-512.png"), renderIconPng(512, true));
fs.writeFileSync(path.join(outDir, "apple-touch-icon-180.png"), renderIconPng(180, false));
console.log("Ícones PWA gerados em public/icons/");
