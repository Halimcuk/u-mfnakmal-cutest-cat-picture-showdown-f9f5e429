// Cutest Cat Picture Showdown — deterministic code-drawn picture.
// A tiny orange kitten yawning inside a cardboard box, warm afternoon light.
// Node 22, standard library only, no network, no external assets.
// Writes exactly one PNG to /output/entry.png (1024x1024, < 1 MiB).
// Cute idea in one frame: sleepy kitten, big yawn, cardboard box, warm light.
import { mkdirSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const buf = new Uint8Array(W * H * 3);

type RGB = [number, number, number];
const clamp = (v: number, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, Math.round(v)));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function setPx(x: number, y: number, c: RGB): void {
  const xi = Math.round(x), yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
  const i = (yi * W + xi) * 3;
  buf[i] = clamp(c[0]); buf[i + 1] = clamp(c[1]); buf[i + 2] = clamp(c[2]);
}
function blendPx(x: number, y: number, c: RGB, a: number): void {
  const xi = Math.round(x), yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H || a <= 0) return;
  if (a >= 1) return setPx(xi, yi, c);
  const i = (yi * W + xi) * 3;
  buf[i] = clamp(lerp(buf[i], c[0], a));
  buf[i + 1] = clamp(lerp(buf[i + 1], c[1], a));
  buf[i + 2] = clamp(lerp(buf[i + 2], c[2], a));
}
function fillRect(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++) setPx(x, y, c);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, alpha = 1): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) alpha >= 1 ? setPx(x, y, c) : blendPx(x, y, c, alpha);
    }
}
function circle(cx: number, cy: number, r: number, c: RGB, alpha = 1): void { ellipse(cx, cy, r, r, c, alpha); }
function disc(cx: number, cy: number, r: number, c: RGB): void { circle(cx, cy, r, c); }
function line(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB): void {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.ceil(d));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    disc(lerp(x0, x1, t), lerp(y0, y1, t), w / 2, c);
  }
}
function tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  const minX = Math.floor(Math.min(x0, x1, x2)), maxX = Math.ceil(Math.max(x0, x1, x2));
  const minY = Math.floor(Math.min(y0, y1, y2)), maxY = Math.ceil(Math.max(y0, y1, y2));
  const d = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
  if (Math.abs(d) < 1e-6) return;
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const a = ((x1 - x) * (y2 - y) - (y1 - y) * (x2 - x)) / d;
    const b = ((x2 - x) * (y0 - y) - (y2 - y) * (x0 - x)) / d;
    const cc = 1 - a - b;
    if (a >= 0 && b >= 0 && cc >= 0) setPx(x, y, c);
  }
}
function rrect(x0: number, y0: number, x1: number, y1: number, r: number, c: RGB): void {
  fillRect(x0 + r, y0, x1 - r, y1, c);
  fillRect(x0, y0 + r, x1, y1 - r, c);
  disc(x0 + r, y0 + r, r, c); disc(x1 - r, y0 + r, r, c);
  disc(x0 + r, y1 - r, r, c); disc(x1 - r, y1 - r, r, c);
}
function rrectOutline(x0: number, y0: number, x1: number, y1: number, r: number, w: number, c: RGB): void {
  line(x0 + r, y0, x1 - r, y0, w, c); line(x0 + r, y1, x1 - r, y1, w, c);
  line(x0, y0 + r, x0, y1 - r, w, c); line(x1, y0 + r, x1, y1 - r, w, c);
  // corners approximated by small arcs
  for (let a = 0; a <= 20; a++) {
    const t = (a / 20) * Math.PI / 2;
    disc(x0 + r - Math.cos(t) * r, y0 + r - Math.sin(t) * r, w / 2, c);
    disc(x1 - r + Math.cos(t) * r, y0 + r - Math.sin(t) * r, w / 2, c);
    disc(x0 + r - Math.cos(t) * r, y1 - r + Math.sin(t) * r, w / 2, c);
    disc(x1 - r + Math.cos(t) * r, y1 - r + Math.sin(t) * r, w / 2, c);
  }
}

// ---- 5x7 bitmap font (uppercase) ----
const FONT: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e], D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f], F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f], H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e], J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11], N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d], R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e], T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0a], X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04], Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  " ": [0, 0, 0, 0, 0, 0, 0], ".": [0, 0, 0, 0, 0, 0x0c, 0x0c],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04], ",": [0, 0, 0, 0, 0x04, 0x04, 0x08],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
};
function drawText(text: string, cx: number, y: number, scale: number, c: RGB): void {
  const s = text.toUpperCase();
  const cw = 6 * scale, ch = 7 * scale;
  const total = s.length * cw - scale;
  let x = cx - total / 2;
  for (const ch of s) {
    const glyph = FONT[ch] ?? FONT[" "]!;
    for (let r = 0; r < 7; r++) for (let col = 0; col < 5; col++) {
      if ((glyph[r]! >> (4 - col)) & 1) fillRect(x + col * scale, y + r * scale, x + (col + 1) * scale, y + (r + 1) * scale, c);
    }
    x += cw;
  }
  void ch;
}

// ---- palette ----
const CREAM: RGB = [255, 244, 224];
const WARM_TOP: RGB = [255, 226, 178];
const WARM_MID: RGB = [255, 205, 140];
const FLOOR: RGB = [214, 154, 91];
const FLOOR_DARK: RGB = [190, 132, 72];
const BOX: RGB = [198, 141, 82];
const BOX_DARK: RGB = [172, 114, 58];
const BOX_LIGHT: RGB = [222, 168, 108];
const ORANGE: RGB = [245, 158, 66];
const ORANGE_DARK: RGB = [224, 122, 32];
const ORANGE_LIGHT: RGB = [255, 190, 110];
const PINK: RGB = [255, 170, 178];
const PINK_DARK: RGB = [232, 120, 135];
const BROWN: RGB = [96, 58, 32];
const MOUTH: RGB = [122, 42, 52];
const TONGUE: RGB = [255, 130, 140];

// ---- background: warm afternoon gradient + sun glow ----
for (let y = 0; y < H; y++) {
  const t = y / H;
  const c = t < 0.72 ? mix(WARM_TOP, WARM_MID, t / 0.72) : mix(WARM_MID, [255, 190, 120], (t - 0.72) / 0.28);
  for (let x = 0; x < W; x++) setPx(x, y, c);
}
// sun glow top-right
for (let y = 0; y < 520; y++) for (let x = 560; x < W; x++) {
  const d = Math.hypot(x - 860, y - 130) / 420;
  if (d < 1) blendPx(x, y, [255, 250, 210], (1 - d) * 0.55);
}
disc(860, 130, 62, [255, 248, 205]);
disc(860, 130, 46, [255, 252, 225]);
// soft light beams
for (let i = 0; i < 3; i++) {
  const x0 = 700 + i * 90;
  for (let y = 0; y < 700; y++) for (let x = x0; x < x0 + 34; x++) blendPx(x, y + (x - x0) * 0.4, [255, 244, 200], 0.10);
}
// floor
fillRect(0, 770, W, H, FLOOR);
for (let y = 800; y < H; y += 62) line(0, y, W, y, 3, FLOOR_DARK);
line(300, 770, 300, H, 3, FLOOR_DARK); line(700, 770, 700, H, 3, FLOOR_DARK);
// rug under the box
ellipse(512, 880, 360, 92, [255, 236, 205]);
ellipse(512, 880, 320, 74, [255, 226, 185]);

// ---- floating hearts ----
function heart(cx: number, cy: number, s: number, c: RGB): void {
  disc(cx - s * 0.45, cy - s * 0.15, s * 0.5, c);
  disc(cx + s * 0.45, cy - s * 0.15, s * 0.5, c);
  tri(cx - s * 0.95, cy - s * 0.05, cx + s * 0.95, cy - s * 0.05, cx, cy + s * 0.95, c);
}
heart(180, 260, 26, PINK); heart(852, 330, 20, PINK); heart(140, 470, 16, [255, 190, 195]);
// dust motes / sparkles
for (const [x, y, r] of [[250, 200, 5], [780, 210, 4], [330, 300, 4], [700, 380, 5], [210, 620, 4], [830, 560, 4]] as const)
  disc(x, y, r, [255, 252, 230]);

// ---- yarn ball, left of box ----
disc(218, 872, 62, [255, 150, 170]);
for (let i = 0; i < 4; i++) line(168 + i * 8, 830 + i * 6, 268 - i * 6, 912 - i * 4, 4, PINK_DARK);
line(268, 860, 360, 830, 5, PINK_DARK);

// ---- cardboard box (back) ----
fillRect(238, 560, 786, 900, BOX_DARK);
rrect(238, 560, 786, 900, 18, BOX_DARK);
// open flaps
tri(238, 560, 330, 470, 238, 470, BOX_LIGHT);
tri(786, 560, 694, 470, 786, 470, BOX_LIGHT);
tri(330, 560, 512, 500, 694, 560, BOX_LIGHT);

// ---- tail curling out of the box, right side ----
for (let i = 0; i <= 24; i++) {
  const t = i / 24;
  const x = lerp(760, 880, t) + Math.sin(t * 2.2) * 18;
  const y = lerp(700, 800, t) - Math.sin(t * Math.PI) * 70;
  disc(x, y, 26 - t * 6, ORANGE);
}
for (const [x, y] of [[800, 690], [835, 720], [862, 760]] as const) line(x - 14, y, x + 14, y + 6, 8, ORANGE_DARK);

// ---- kitten body inside box ----
ellipse(512, 640, 190, 150, ORANGE);
ellipse(512, 700, 150, 110, ORANGE_LIGHT);
// chest fluff
ellipse(512, 690, 90, 70, [255, 214, 150]);

// ---- ears (outer then inner pink) ----
tri(322, 448, 392, 296, 462, 430, ORANGE);
tri(562, 430, 632, 296, 702, 448, ORANGE);
tri(362, 420, 398, 332, 438, 408, PINK);
tri(586, 408, 626, 332, 662, 420, PINK);
// forehead stripes: three short vertical marks, evenly spaced
line(472, 392, 472, 344, 12, ORANGE_DARK);
line(512, 388, 512, 338, 12, ORANGE_DARK);
line(552, 392, 552, 344, 12, ORANGE_DARK);

// ---- head ----
ellipse(512, 540, 205, 175, ORANGE);
ellipse(512, 600, 130, 95, ORANGE_LIGHT); // muzzle area
// cheek stripes
line(340, 520, 380, 530, 9, ORANGE_DARK);
line(344, 556, 382, 562, 9, ORANGE_DARK);
line(684, 520, 644, 530, 9, ORANGE_DARK);
line(680, 556, 642, 562, 9, ORANGE_DARK);
// blush
ellipse(392, 590, 34, 20, PINK, 0.75);
ellipse(632, 590, 34, 20, PINK, 0.75);

// ---- closed happy eyes (sleepy yawn) ----
line(398, 512, 470, 500, 10, BROWN);
line(398, 512, 428, 486, 10, BROWN); line(470, 500, 444, 480, 10, BROWN);
line(554, 500, 626, 512, 10, BROWN);
line(554, 500, 580, 480, 10, BROWN); line(626, 512, 596, 486, 10, BROWN);
// happy closed-eye arcs: draw as thick curved strokes via discs
for (let a = 0; a <= 12; a++) {
  const t = (a / 12) * Math.PI;
  disc(434 + Math.cos(t) * 34, 508 - Math.sin(t) * 16, 6, BROWN);
  disc(590 + Math.cos(t) * 34, 508 - Math.sin(t) * 16, 6, BROWN);
}

// ---- nose + big yawning mouth ----
tri(492, 556, 532, 556, 512, 578, PINK_DARK);
ellipse(512, 648, 62, 52, MOUTH);           // wide open yawn
ellipse(512, 668, 40, 26, TONGUE);          // tongue
ellipse(512, 612, 34, 12, [255, 255, 255]); // top teeth hint
// whiskers
line(380, 590, 300, 570, 5, BROWN); line(382, 612, 304, 612, 5, BROWN); line(384, 632, 310, 652, 5, BROWN);
line(644, 590, 724, 570, 5, BROWN); line(642, 612, 720, 612, 5, BROWN); line(640, 632, 714, 652, 5, BROWN);

// ---- paws draped over the box front edge ----
ellipse(392, 782, 62, 42, ORANGE);
ellipse(632, 782, 62, 42, ORANGE);
ellipse(392, 782, 46, 28, ORANGE_LIGHT);
ellipse(632, 782, 46, 28, ORANGE_LIGHT);
for (const px of [372, 392, 412]) line(px, 770, px, 796, 4, ORANGE_DARK);
for (const px of [612, 632, 652]) line(px, 770, px, 796, 4, ORANGE_DARK);

// ---- box front panel (over body bottom, under paws) ----
fillRect(238, 760, 786, 900, BOX);
rrect(238, 760, 786, 900, 14, BOX);
line(238, 760, 786, 760, 6, BOX_DARK);
line(300, 790, 724, 790, 4, BOX_DARK);
// tape strip + label
fillRect(492, 760, 532, 900, BOX_LIGHT);
rrect(340, 820, 460, 872, 8, CREAM);
drawText("MEOW", 400, 834, 2, BROWN);
// paws redrawn on top of front edge so they drape over it
ellipse(392, 772, 62, 40, ORANGE);
ellipse(632, 772, 62, 40, ORANGE);
ellipse(392, 772, 46, 26, ORANGE_LIGHT);
ellipse(632, 772, 46, 26, ORANGE_LIGHT);

// ---- caption banner on top ----
rrect(172, 42, 852, 138, 28, [255, 250, 235]);
rrectOutline(172, 42, 852, 138, 28, 5, BROWN);
drawText("SO SLEEPY, SO CUTE!", 512, 66, 5, BROWN);
// tiny heart in banner
heart(212, 90, 14, PINK_DARK); heart(812, 90, 14, PINK_DARK);

// ---- PNG encoder (deterministic) ----
function crc32(data: Uint8Array): number {
  let table = (crc32 as unknown as { t?: Int32Array }).t;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    (crc32 as unknown as { t: Int32Array }).t = table;
  }
  let c = 0xffffffff;
  for (const b of data) c = table[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
function encodePNG(): Uint8Array {
  const raw = new Uint8Array(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(buf.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W); dv.setUint32(4, H);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const parts: Uint8Array[] = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const outDir = "/output";
mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) rmSync(`${outDir}/${f}`, { force: true, recursive: true });
writeFileSync(`${outDir}/entry.png`, encodePNG());
console.log(`wrote /output/entry.png ${W}x${H}`);
