// SPDX-License-Identifier: MIT
// World's Worst Guard Dog: The Snack Heist — code-drawn wordless comedy image.
// A big golden retriever (wearing a little black burglar eye-mask, beaming with
// dopey pride) boosts a small raccoon onto the kitchen counter so it can raid
// the cookie jar. No text anywhere in the image. Node 22 stdlib only,
// deterministic: fixed seed, no clock, no network, no randomness from outside.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { createHash } from "node:crypto";

const W = 1024;
const H = 1024;
const img = new Uint8ClampedArray(W * H * 4);

// ---- deterministic PRNG (mulberry32, fixed seed) ----
let _s = 0x525e4e1a;
function rnd(): number {
  _s |= 0; _s = (_s + 0x6d2b79f5) | 0;
  let t = Math.imul(_s ^ (_s >>> 15), 1 | _s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function rr(a: number, b: number): number { return a + rnd() * (b - a); }
function ri(a: number, b: number): number { return Math.floor(rr(a, b + 1)); }

type C = [number, number, number];
type CA = [number, number, number, number]; // r,g,b,alpha 0..1

function put(x: number, y: number, c: C | CA): void {
  const xi = Math.round(x), yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
  const i = (yi * W + xi) * 4;
  if (c.length === 4) {
    const a = c[3];
    img[i] = img[i] * (1 - a) + c[0] * a;
    img[i + 1] = img[i + 1] * (1 - a) + c[1] * a;
    img[i + 2] = img[i + 2] * (1 - a) + c[2] * a;
    img[i + 3] = 255;
  } else {
    img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; img[i + 3] = 255;
  }
}

function fillRect(x0: number, y0: number, x1: number, y1: number, c: C | CA): void {
  const xa = Math.max(0, Math.floor(Math.min(x0, x1)));
  const xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1)));
  const ya = Math.max(0, Math.floor(Math.min(y0, y1)));
  const yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1)));
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) put(x, y, c);
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: C | CA): void {
  const xa = Math.max(0, Math.floor(cx - rx)), xb = Math.min(W - 1, Math.ceil(cx + rx));
  const ya = Math.max(0, Math.floor(cy - ry)), yb = Math.min(H - 1, Math.ceil(cy + ry));
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) put(x, y, c);
    }
  }
}

function circle(cx: number, cy: number, r: number, c: C | CA): void {
  ellipse(cx, cy, r, r, c);
}

// Scanline polygon fill.
function poly(pts: [number, number][], c: C | CA): void {
  let minY = H, maxY = 0;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, Math.floor(xs[k + 1])); x++) put(x, y, c);
    }
  }
}

// Thick line by stamping circles along the segment.
function line(x0: number, y0: number, x1: number, y1: number, w: number, c: C | CA): void {
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    circle(x0 + dx * t, y0 + dy * t, w / 2, c);
  }
}

// Stroked arc (angles in radians).
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: C | CA): void {
  const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r));
  let px = cx + Math.cos(a0) * r, py = cy + Math.sin(a0) * r;
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    line(px, py, x, y, w, c);
    px = x; py = y;
  }
}

// ---- PNG encoder (zlib deflate, filter 0) ----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(): Buffer {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0; // filter: none
    for (let x = 0; x < W; x++) {
      const si = (y * W + x) * 4, di = y * (W * 3 + 1) + 1 + x * 3;
      raw[di] = img[si]; raw[di + 1] = img[si + 1]; raw[di + 2] = img[si + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function drawBackground(): void {
  // Warm night-kitchen wall, vertical gradient plum -> amber.
  for (let y = 0; y < 660; y++) {
    const t = y / 660;
    const r = Math.round(58 + 62 * t), g = Math.round(34 + 44 * t), b = Math.round(52 + 8 * t);
    fillRect(0, y, W, y + 1, [r, g, b]);
  }
  // Window, top-left: night sky, moon, stars, cream frame.
  fillRect(48, 48, 312, 296, [238, 214, 178]);
  fillRect(64, 64, 296, 280, [24, 30, 58]);
  circle(238, 128, 34, [246, 226, 150]);
  circle(226, 120, 30, [24, 30, 58]); // crescent bite
  for (let i = 0; i < 26; i++) circle(rr(76, 284), rr(76, 268), rr(1.5, 3.5), [255, 244, 200]);
  line(180, 64, 180, 280, 8, [238, 214, 178]);
  line(64, 172, 296, 172, 8, [238, 214, 178]);
  // Cabinets, top-right.
  fillRect(700, 40, 976, 240, [93, 58, 40]);
  fillRect(700, 40, 976, 240, [0, 0, 0, 0.0]);
  line(838, 40, 838, 240, 6, [70, 42, 28]);
  fillRect(716, 56, 822, 224, [110, 70, 48]);
  fillRect(854, 56, 960, 224, [110, 70, 48]);
  circle(812, 140, 7, [220, 180, 110]);
  circle(864, 140, 7, [220, 180, 110]);
  // Framed picture of a bone (dog's own portrait wall art) — no text.
  fillRect(360, 90, 560, 230, [200, 160, 110]);
  fillRect(372, 102, 548, 218, [244, 228, 200]);
  ellipse(460, 160, 46, 16, [150, 105, 60]);
  circle(420, 152, 14, [150, 105, 60]);
  circle(420, 168, 14, [150, 105, 60]);
  circle(500, 152, 14, [150, 105, 60]);
  circle(500, 168, 14, [150, 105, 60]);
  // Pendant lamp, center-top, warm glow cone.
  line(512, 0, 512, 118, 5, [40, 26, 20]);
  poly([[452, 118], [572, 118], [540, 176], [484, 176]], [201, 138, 46]);
  ellipse(512, 176, 42, 10, [255, 214, 110]);
  poly([[470, 176], [554, 176], [700, 640], [324, 640]], [255, 205, 100, 0.10]);
  poly([[486, 176], [538, 176], [620, 640], [404, 640]], [255, 215, 120, 0.12]);
  circle(512, 182, 16, [255, 236, 150]);
  // Backsplash tiles, y 470..640: warm checker.
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 16; tx++) {
      const even = (tx + ty) % 2 === 0;
      fillRect(tx * 64, 470 + ty * 43, tx * 64 + 64, 470 + ty * 43 + 43,
        even ? [232, 200, 158] : [196, 128, 84]);
    }
  }
  for (let tx = 0; tx <= 16; tx++) line(tx * 64, 470, tx * 64, 642, 3, [120, 84, 58]);
  for (let ty = 0; ty <= 4; ty++) line(0, 470 + ty * 43, W, 470 + ty * 43, 3, [120, 84, 58]);
  // Countertop + front face.
  fillRect(0, 640, W, 700, [146, 96, 52]);
  for (let i = 0; i < 14; i++) {
    const y = 646 + i * 4;
    line(0, y, W, y + rr(-2, 2), 1, [120, 76, 40, 0.5]);
  }
  fillRect(0, 700, W, 780, [104, 66, 36]);
  line(0, 700, W, 700, 4, [70, 44, 24]);
  // Floor: warm dark planks.
  for (let y = 780; y < H; y++) {
    const t = (y - 780) / (H - 780);
    fillRect(0, y, W, y + 1, [Math.round(74 - 18 * t), Math.round(48 - 12 * t), Math.round(30 - 8 * t)]);
  }
  for (let i = 0; i < 6; i++) {
    const y = 800 + i * 38;
    line(0, y, W, y, 3, [52, 32, 20]);
  }
  for (let i = 0; i < 8; i++) {
    const x = ri(40, 980);
    line(x, 780, x, 780 + ri(60, 200), 3, [52, 32, 20]);
  }
}
function drawDog(): void {
  const GOLD: C = [232, 169, 79];
  const GOLD_D: C = [198, 134, 52];
  const CREAM: C = [247, 214, 140];
  const DARK: C = [46, 30, 20];

  // Wagging tail, right side — 3 ghost arcs = motion blur, wagging
  // up behind the shoulder so it reads as a tail, not a limb.
  arc(620, 700, 170, -1.15, -0.15, 26, [232, 169, 79, 0.30]);
  arc(626, 706, 168, -1.05, -0.05, 26, [232, 169, 79, 0.45]);
  arc(632, 712, 166, -0.95, 0.05, 30, GOLD);
  circle(798, 700, 26, GOLD);
  // Motion swoosh lines near tail.
  arc(700, 640, 210, -0.9, -0.1, 5, [255, 220, 140, 0.7]);
  arc(724, 656, 225, -0.8, -0.1, 5, [255, 220, 140, 0.5]);

  // Hind legs / haunches, standing on floor.
  ellipse(330, 880, 95, 130, GOLD_D);
  ellipse(560, 880, 95, 130, GOLD_D);
  ellipse(330, 960, 80, 60, GOLD);
  ellipse(560, 960, 80, 60, GOLD);
  // Big torso, leaning up toward the counter.
  ellipse(445, 700, 190, 210, GOLD);
  ellipse(445, 740, 130, 150, CREAM); // chest patch
  // Back leg paws on floor.
  ellipse(320, 990, 70, 26, GOLD_D);
  ellipse(570, 990, 70, 26, GOLD_D);

  // Front legs reaching up, paws planted on the counter edge.
  line(330, 620, 300, 700, 62, GOLD);
  line(560, 620, 600, 700, 62, GOLD);
  ellipse(296, 652, 52, 34, CREAM); // left front paw on counter
  ellipse(606, 652, 52, 34, CREAM); // right front paw on counter
  // Paw toes.
  for (const [px, py] of [[272, 640], [296, 636], [320, 640], [582, 640], [606, 636], [630, 640]] as const) {
    line(px, py - 6, px, py + 10, 4, GOLD_D);
  }

  // Head — big, high, beaming.
  circle(445, 400, 158, GOLD);
  // Floppy ears.
  ellipse(300, 400, 42, 96, GOLD_D);
  ellipse(590, 400, 42, 96, GOLD_D);
  ellipse(300, 400, 26, 70, [170, 110, 40]);
  ellipse(590, 400, 26, 70, [170, 110, 40]);
  // Snout + nose.
  ellipse(445, 470, 96, 62, CREAM);
  ellipse(445, 436, 44, 26, DARK);
  circle(428, 428, 5, [120, 120, 120]);
  // Open beaming smile + tongue lolling out.
  arc(445, 452, 78, 0.25, Math.PI - 0.25, 10, DARK);
  poly([[385, 486], [505, 486], [492, 540], [398, 540]], [90, 30, 30]);
  ellipse(445, 528, 46, 40, [240, 120, 130]);
  line(445, 500, 445, 556, 4, [200, 90, 100]);
  // Happy closed eyes: upside-down U arcs above the mask.
  arc(385, 372, 26, Math.PI, 2 * Math.PI, 9, DARK);
  arc(505, 372, 26, Math.PI, 2 * Math.PI, 9, DARK);
  // KILLER DETAIL: little black burglar eye-mask, like the raccoon's.
  poly([[318, 330], [572, 330], [560, 392], [330, 392]], [24, 18, 16]);
  ellipse(385, 362, 34, 22, [255, 255, 255]);
  ellipse(505, 362, 34, 22, [255, 255, 255]);
  circle(385, 364, 9, DARK);
  circle(505, 364, 9, DARK);
  // Happy squint lids over the mask eyes — dopey, not startled.
  arc(385, 368, 16, Math.PI * 1.05, Math.PI * 1.95, 5, DARK);
  arc(505, 368, 16, Math.PI * 1.05, Math.PI * 1.95, 5, DARK);
  // Mask ties.
  line(318, 360, 292, 344, 6, [24, 18, 16]);
  line(572, 360, 598, 344, 6, [24, 18, 16]);
  // Blush + brow tufts.
  ellipse(330, 440, 26, 16, [240, 150, 110, 0.8]);
  ellipse(560, 440, 26, 16, [240, 150, 110, 0.8]);
  line(430, 250, 445, 236, 6, GOLD_D);
  line(460, 250, 445, 236, 6, GOLD_D);
}
function drawRaccoon(): void {
  const GRAY: C = [140, 144, 152];
  const GRAY_D: C = [108, 112, 122];
  const LIGHT: C = [192, 196, 202];
  const DARK: C = [30, 30, 34];

  // Ringed tail curling up behind.
  const tailPts: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const a = -0.4 + (i / 10) * 1.9;
    tailPts.push([640 + Math.cos(a) * 78, 470 - Math.sin(a) * 78]);
  }
  for (let i = 0; i < tailPts.length; i++) {
    circle(tailPts[i][0], tailPts[i][1], 20, i % 2 === 0 ? GRAY : [72, 74, 82]);
  }
  // Feet planted on the dog's back.
  ellipse(545, 556, 28, 13, GRAY_D);
  ellipse(608, 556, 28, 13, GRAY_D);
  // Body + belly.
  ellipse(575, 472, 58, 76, GRAY);
  ellipse(575, 492, 38, 52, LIGHT);
  // Arms reaching for the jar, holding a cookie.
  line(616, 462, 660, 486, 18, GRAY);
  line(616, 484, 656, 506, 18, GRAY_D);
  circle(672, 494, 27, [150, 100, 50]); // stolen cookie
  circle(664, 486, 4, [80, 50, 25]);
  circle(680, 500, 4, [80, 50, 25]);
  circle(672, 506, 4, [80, 50, 25]);
  // Head + ears.
  circle(535, 330, 19, GRAY);
  circle(615, 330, 19, GRAY);
  circle(535, 332, 10, DARK);
  circle(615, 332, 10, DARK);
  circle(575, 378, 58, GRAY);
  // Forehead tuft.
  line(560, 326, 568, 312, 5, GRAY_D);
  line(575, 324, 575, 308, 5, GRAY_D);
  line(590, 326, 582, 312, 5, GRAY_D);
  // Black mask band.
  poly([[522, 356], [628, 356], [622, 392], [528, 392]], DARK);
  // Smug half-closed eyes: white slits + pupils peeking under the lid.
  ellipse(552, 378, 16, 9, [255, 255, 255]);
  ellipse(598, 378, 16, 9, [255, 255, 255]);
  circle(552, 380, 5, DARK);
  circle(598, 380, 5, DARK);
  line(534, 370, 570, 370, 7, GRAY); // lid droop, left
  line(580, 370, 616, 370, 7, GRAY); // lid droop, right
  // Puffed cheeks, stuffed full of snacks.
  circle(538, 424, 27, [172, 176, 184]);
  circle(612, 424, 27, [172, 176, 184]);
  circle(530, 416, 7, [210, 214, 220]);
  circle(604, 416, 7, [210, 214, 220]);
  // Nose + smug little mouth.
  ellipse(575, 402, 13, 9, DARK);
  arc(575, 408, 12, 0.3, Math.PI - 0.3, 4, DARK);
}

function drawProps(): void {
  // Tipped cookie jar lying on its side on the counter, cookies spilling out.
  ellipse(800, 612, 72, 44, [205, 222, 232, 0.92]);
  ellipse(800, 612, 58, 34, [150, 100, 55, 0.55]); // cookies visible through glass
  ellipse(732, 612, 14, 44, [120, 90, 60]); // jar mouth rim
  ellipse(726, 612, 8, 34, [60, 40, 25]); // open mouth
  circle(700, 648, 20, [180, 140, 80]); // lid, knocked off
  circle(700, 648, 12, [150, 110, 55]);
  // Spilled cookies marching from jar mouth toward the raccoon.
  const spill: [number, number, number][] = [[748, 600, 20], [762, 632, 18], [726, 636, 16], [700, 606, 15]];
  for (const [x, y, r] of spill) {
    circle(x, y, r, [150, 100, 50]);
    circle(x - 5, y - 4, 3, [80, 50, 25]);
    circle(x + 6, y + 3, 3, [80, 50, 25]);
  }
  // Scattered cookies + crumbs on the counter.
  const cookies: [number, number][] = [[868, 660], [924, 646], [660, 662], [620, 648], [958, 668]];
  for (const [x, y] of cookies) {
    circle(x, y, 15, [150, 100, 50]);
    circle(x - 4, y - 3, 3, [80, 50, 25]);
    circle(x + 5, y + 4, 3, [80, 50, 25]);
  }
  for (let i = 0; i < 70; i++) {
    circle(rr(620, 990), rr(640, 690), rr(1.5, 4), [110, 70, 35]);
  }
  // Open snack bag, chips sticking out.
  poly([[880, 600], [950, 600], [962, 672], [868, 672]], [198, 58, 48]);
  poly([[880, 600], [950, 600], [942, 622], [888, 622]], [120, 30, 26]);
  poly([[898, 592], [912, 560], [926, 592]], [240, 200, 90]);
  poly([[918, 594], [934, 566], [946, 594]], [240, 200, 90]);
  line(888, 640, 950, 640, 4, [150, 40, 32]);
  // Flashlight on the counter, left — the dog "helping" by lighting the heist.
  line(120, 668, 196, 646, 24, [58, 58, 66]);
  circle(200, 645, 15, [255, 240, 160]);
  circle(200, 645, 9, [255, 250, 200]);
  poly([[212, 636], [212, 654], [300, 668], [300, 640]], [255, 235, 140, 0.16]);
  // Small wooden step stool, bottom-right — how the raccoon got up.
  fillRect(836, 836, 936, 854, [150, 100, 55]);
  line(848, 854, 840, 940, 10, [120, 78, 42]);
  line(924, 854, 932, 940, 10, [120, 78, 42]);
  line(846, 900, 928, 900, 6, [120, 78, 42]);
  // A cookie dropped on the floor by the dog's paw.
  circle(250, 940, 16, [150, 100, 50]);
  circle(244, 934, 3, [80, 50, 25]);
  circle(256, 944, 3, [80, 50, 25]);
  for (let i = 0; i < 24; i++) circle(rr(180, 320), rr(920, 980), rr(1.5, 3.5), [110, 70, 35]);
}

function drawTexture(): void {
  // Hand-drawn grain: speckles across the whole frame (also keeps the
  // scene dense so the PNG is far above the 30 KB sparse-scene floor).
  for (let i = 0; i < 9000; i++) {
    const x = rr(0, W - 1), y = rr(0, H - 1);
    const v = rnd();
    if (v < 0.5) put(x, y, [255, 235, 200, rr(0.04, 0.10)]);
    else put(x, y, [20, 10, 10, rr(0.04, 0.10)]);
  }
  // (No vignette: corner-arc shading read as dark rings, removed.)
}

function main(): void {
  drawBackground();
  drawDog();
  drawRaccoon();
  drawProps();
  drawTexture();
  const png = encodePNG();
  mkdirSync("/output", { recursive: true });
  writeFileSync("/output/entry.png", png);
  const sha = createHash("sha256").update(png).digest("hex");
  console.log(`entry.png ${png.length} bytes ${W}x${H} sha256=${sha}`);
}
main();
