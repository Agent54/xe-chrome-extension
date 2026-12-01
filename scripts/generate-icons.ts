import { deflateSync } from 'node:zlib';

const SIZES = [16, 32, 48, 96, 128];

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(4 + 4 + data.length + 4);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter: none
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), rowStart + 1);
  }

  const idat = deflateSync(raw, { level: 9 });
  const chunks = [
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', new Uint8Array(idat)),
    makeChunk('IEND', new Uint8Array(0)),
  ];

  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function renderIcon(size: number): Uint8Array {
  const rgba = new Uint8Array(size * size * 4);
  const radius = size * 0.22;
  const pad = size * 0.06;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = x + 0.5;
      const ny = y + 0.5;

      // Signed distance to rounded outer square
      const cx = Math.max(pad + radius, Math.min(size - pad - radius, nx));
      const cy = Math.max(pad + radius, Math.min(size - pad - radius, ny));
      const dist = Math.hypot(nx - cx, ny - cy) - radius;

      if (dist > 0.5) {
        rgba[idx + 3] = 0;
        continue;
      }

      const alpha = dist < -0.5 ? 255 : Math.round((0.5 - dist) * 255);

      // Minimalist white window frame + tabs motif inside crisp dark slate tile
      const u = nx / size;
      const v = ny / size;

      const inFrame =
        u >= 0.2 &&
        u <= 0.8 &&
        v >= 0.24 &&
        v <= 0.76 &&
        (u <= 0.27 || u >= 0.73 || v <= 0.36 || v >= 0.69);

      const inTabDivider = u >= 0.48 && u <= 0.54 && v >= 0.24 && v <= 0.36;
      const isForeground = inFrame && !inTabDivider;

      if (isForeground) {
        rgba[idx] = 255;
        rgba[idx + 1] = 255;
        rgba[idx + 2] = 255;
      } else {
        rgba[idx] = 17;
        rgba[idx + 1] = 24;
        rgba[idx + 2] = 39;
      }
      rgba[idx + 3] = alpha;
    }
  }

  return encodePng(size, size, rgba);
}

await Deno.mkdir('public/icon', { recursive: true });
for (const size of SIZES) {
  const png = renderIcon(size);
  const path = `public/icon/${size}.png`;
  await Deno.writeFile(path, png);
  console.log(`Generated ${path} (${png.length} bytes)`);
}
