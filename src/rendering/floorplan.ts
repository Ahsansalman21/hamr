/** Draws the static architecture of one floor. The result is cached as a bitmap. */
import {
  FURNITURE, OPENINGS, PLAN, RAILS, ROOMS, STAIRCASES, WALLS,
  type FloorId, type Furniture, type Opening, type Rect, type Room, type Side, type Tone,
} from '../world/building';

type Ctx = CanvasRenderingContext2D;

export const BLEED = 1;
const RESOLUTION = 84;

const WOOD: Record<Tone, string> = {
  oak: '#b79a74', walnut: '#8a6f55', sage: '#8e9a85', stone: '#a3a19b', sand: '#c2ad8e', white: '#e9e7e1',
};
const FABRIC: Record<Tone, { base: string; light: string; dark: string }> = {
  sage: { base: '#9aa48f', light: '#abb4a1', dark: '#7f8a75' },
  stone: { base: '#a9a8a4', light: '#bbbab6', dark: '#8b8a86' },
  sand: { base: '#c4b59c', light: '#d3c7b2', dark: '#a6977d' },
  walnut: { base: '#94806a', light: '#a6937e', dark: '#786652' },
  oak: { base: '#bba685', light: '#cbb899', dark: '#9c8867' },
  white: { base: '#e8e5de', light: '#f5f3ee', dark: '#cbc7be' },
};

/** Small seeded generator so floor grain looks natural yet never changes between runs. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}
function box(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string, width = 0.018) {
  rr(c, x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}
function disc(c: Ctx, x: number, y: number, r: number, fill: string, stroke?: string, width = 0.018) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}
function line(c: Ctx, x1: number, y1: number, x2: number, y2: number, stroke: string, width = 0.018) {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.stroke();
}
function softShadow(c: Ctx, on: boolean, blur = 0.14, offset = 0.05, alpha = 0.34) {
  c.shadowColor = on ? `rgba(46,36,24,${alpha})` : 'transparent';
  c.shadowBlur = on ? blur * RESOLUTION : 0;
  c.shadowOffsetX = on ? offset * RESOLUTION : 0;
  c.shadowOffsetY = on ? offset * RESOLUTION * 1.3 : 0;
}

/* ---------------------------------------------------------------- floors */

function planks(c: Ctx, r: Rect, seed: number) {
  const rand = seeded(seed);
  c.fillStyle = '#D8C3A5';
  c.fillRect(r.x, r.y, r.w, r.h);
  const width = 0.24;
  for (let y = r.y; y < r.y + r.h; y += width) {
    let x = r.x - rand() * 1.8;
    while (x < r.x + r.w) {
      const len = 1.3 + rand() * 1.1;
      const shade = rand();
      c.fillStyle = shade > 0.5 ? `rgba(255,248,234,${(shade - 0.5) * 0.42})` : `rgba(128,96,60,${(0.5 - shade) * 0.3})`;
      c.fillRect(x, y, len, width);
      for (let g = 0; g < 4; g++) {
        const gy = y + 0.03 + rand() * (width - 0.06);
        const gx = x + rand() * len * 0.4;
        c.beginPath();
        c.moveTo(gx, gy);
        c.bezierCurveTo(gx + len * 0.2, gy - 0.012, gx + len * 0.35, gy + 0.014, gx + len * (0.4 + rand() * 0.3), gy);
        c.strokeStyle = `rgba(122,90,54,${0.1 + rand() * 0.12})`;
        c.lineWidth = 0.009;
        c.stroke();
      }
      line(c, x, y, x, y + width, 'rgba(96,70,42,0.3)', 0.011);
      x += len;
    }
    line(c, r.x, y, r.x + r.w, y, 'rgba(96,70,42,0.24)', 0.011);
  }
}

function tiles(c: Ctx, r: Rect, size: number, base: string, joint: string, seed: number) {
  const rand = seeded(seed);
  c.fillStyle = base;
  c.fillRect(r.x, r.y, r.w, r.h);
  for (let x = r.x; x < r.x + r.w; x += size) {
    for (let y = r.y; y < r.y + r.h; y += size) {
      c.fillStyle = `rgba(90,84,74,${rand() * 0.06})`;
      c.fillRect(x, y, size, size);
    }
  }
  for (let x = r.x + size; x < r.x + r.w; x += size) line(c, x, r.y, x, r.y + r.h, joint, 0.014);
  for (let y = r.y + size; y < r.y + r.h; y += size) line(c, r.x, y, r.x + r.w, y, joint, 0.014);
}

function floorFinish(c: Ctx, room: Room, seed: number) {
  const r = room.rect;
  c.save();
  c.beginPath();
  c.rect(r.x, r.y, r.w, r.h);
  c.clip();
  if (room.kind === 'bathroom') tiles(c, r, 0.45, '#d5d4cf', 'rgba(110,108,102,0.35)', seed);
  else if (room.kind === 'kitchen') tiles(c, r, 0.62, '#dcd6ca', 'rgba(120,110,95,0.3)', seed);
  else if (room.kind === 'corridor' || room.kind === 'lobby' || room.kind === 'stairs') {
    tiles(c, r, 0.8, '#c9c5bc', 'rgba(105,100,90,0.32)', seed);
  } else if (room.kind !== 'outdoor') planks(c, r, seed);
  c.restore();
}

function assemblyArea(c: Ctx, room: Room) {
  const r = room.rect;
  const pad = 0.28;
  c.save();
  box(c, r.x + pad, r.y + pad, r.w - pad * 2, r.h - pad * 2, 0.12, '#2b3036', '#3a4149', 0.03);
  c.beginPath();
  c.rect(r.x + pad, r.y + pad, r.w - pad * 2, r.h - pad * 2);
  c.clip();
  for (let y = r.y; y < r.y + r.h; y += 0.55) {
    for (let x = r.x - 0.5, k = Math.round(y / 0.55) % 2; x < r.x + r.w; x += 1.1) {
      line(c, x + k * 0.55, y, x + k * 0.55, y + 0.55, 'rgba(255,255,255,0.045)', 0.015);
    }
    line(c, r.x, y, r.x + r.w, y, 'rgba(255,255,255,0.045)', 0.015);
  }
  c.restore();
}

/* ------------------------------------------------------------- furniture */

function chair(c: Ctx, w: number, h: number, t: Tone) {
  const f = FABRIC[t];
  box(c, 0.03, 0.06, w - 0.06, h - 0.08, 0.08, f.base, f.dark);
  box(c, 0, 0, w, 0.11, 0.05, WOOD.oak, 'rgba(70,52,32,0.5)', 0.012);
}

function plant(c: Ctx, w: number) {
  const r = w / 2;
  disc(c, r, r, r * 0.55, '#cfc9bd', '#9d968a');
  softShadow(c, false);
  const leaves = 11;
  for (let ring = 0; ring < 2; ring++) {
    for (let i = 0; i < leaves; i++) {
      const a = (i / leaves) * Math.PI * 2 + ring * 0.3;
      const len = r * (ring ? 0.66 : 1);
      c.save();
      c.translate(r, r);
      c.rotate(a);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(len * 0.5, -r * 0.27, len, 0);
      c.quadraticCurveTo(len * 0.5, r * 0.27, 0, 0);
      c.fillStyle = ring ? '#8b9a7c' : i % 2 ? '#74846a' : '#7e8e72';
      c.fill();
      line(c, 0, 0, len * 0.85, 0, 'rgba(235,240,225,0.28)', 0.012);
      c.restore();
    }
  }
}

function woodTop(c: Ctx, w: number, h: number, t: Tone, r = 0.04) {
  box(c, 0, 0, w, h, r, WOOD[t], 'rgba(66,48,28,0.55)');
  softShadow(c, false);
  c.save();
  rr(c, 0, 0, w, h, r);
  c.clip();
  const along = w >= h;
  const n = Math.max(3, Math.round((along ? h : w) / 0.09));
  for (let i = 1; i < n; i++) {
    const v = ((along ? h : w) * i) / n;
    if (along) line(c, 0, v, w, v + (i % 2 ? 0.015 : -0.01), 'rgba(70,48,26,0.13)', 0.011);
    else line(c, v, 0, v + (i % 2 ? 0.015 : -0.01), h, 'rgba(70,48,26,0.13)', 0.011);
  }
  line(c, 0, 0.012, w, 0.012, 'rgba(255,255,255,0.28)', 0.02);
  c.restore();
}

/** Items are drawn as if facing 0: their back edge is at the top. */
function drawItem(c: Ctx, item: Furniture, w: number, h: number) {
  const t = item.tone;
  const f = FABRIC[t];
  const outline = 'rgba(60,54,46,0.5)';
  switch (item.kind) {
    case 'rug':
      box(c, 0, 0, w, h, 0.04, f.light, f.dark, 0.02);
      softShadow(c, false);
      box(c, 0.1, 0.1, w - 0.2, h - 0.2, 0.02, f.base, 'rgba(255,255,255,0.35)', 0.02);
      for (let y = 0.2; y < h - 0.15; y += 0.13) line(c, 0.16, y, w - 0.16, y, 'rgba(255,255,255,0.13)', 0.03);
      break;
    case 'bed': {
      box(c, -0.04, 0, w + 0.08, 0.13, 0.03, WOOD.walnut, outline);
      box(c, 0, 0.08, w, h - 0.08, 0.07, '#efece5', '#b8b2a6');
      softShadow(c, false);
      const pw = w / 2 - 0.17;
      for (const x of [0.11, w / 2 + 0.06]) {
        box(c, x, 0.2, pw, 0.42, 0.11, '#fbfaf7', '#c9c4b9');
        line(c, x + 0.09, 0.41, x + pw - 0.09, 0.41, 'rgba(150,143,130,0.28)', 0.014);
      }
      // Folded duvet with a coloured throw across the foot.
      box(c, 0.02, 0.74, w - 0.04, h - 0.77, 0.07, '#e4e0d7', '#c4beb2');
      box(c, 0.02, 0.74, w - 0.04, 0.17, 0.05, '#f6f4ef', '#cfcabf', 0.012);
      box(c, 0, h - 0.68, w, 0.44, 0.03, f.base, f.dark, 0.014);
      for (let x = 0.12; x < w; x += 0.13) line(c, x, h - 0.66, x, h - 0.26, 'rgba(255,255,255,0.14)', 0.025);
      line(c, w * 0.33, 1, w * 0.3, h - 0.72, 'rgba(150,143,130,0.25)', 0.02);
      line(c, w * 0.7, 1.05, w * 0.73, h - 0.72, 'rgba(150,143,130,0.25)', 0.02);
      break;
    }
    case 'sideTable':
      woodTop(c, w, h, t);
      disc(c, w / 2, h / 2, w * 0.27, '#f3eee2', '#c2b89f');
      disc(c, w / 2, h / 2, w * 0.09, '#d8cba9');
      break;
    case 'wardrobe':
      woodTop(c, w, h, t);
      line(c, 0.04, h * 0.5, w - 0.04, h * 0.5, 'rgba(50,36,20,0.35)', 0.012);
      for (let x = w / 4; x < w - 0.1; x += w / 4) line(c, x, 0.03, x, h - 0.03, 'rgba(50,36,20,0.55)', 0.016);
      for (let x = 0.12; x < w; x += 0.12) line(c, x, h * 0.2, x + 0.02, h * 0.42, 'rgba(240,232,216,0.35)', 0.03);
      break;
    case 'desk':
      woodTop(c, w, h, t);
      box(c, w / 2 - 0.27, h * 0.16, 0.54, 0.08, 0.02, '#4a4a4b');
      box(c, w / 2 - 0.22, h * 0.5, 0.44, 0.15, 0.02, '#d9d7d1', '#9f9c94', 0.01);
      box(c, w * 0.08, h * 0.25, 0.24, 0.32, 0.01, '#f1eee6', '#b8b2a4', 0.01);
      disc(c, w - 0.22, h * 0.4, 0.09, '#e8e4da', '#a49d8f', 0.012);
      break;
    case 'chair': chair(c, w, h, t); break;
    case 'sofa': {
      box(c, 0, 0, w, h, 0.13, f.dark, outline);
      softShadow(c, false);
      const n = Math.max(2, Math.round(w / 0.95));
      const seat = (w - 0.4) / n;
      for (let i = 0; i < n; i++) {
        box(c, 0.2 + i * seat, 0.3, seat - 0.02, h - 0.35, 0.08, f.base, 'rgba(60,54,46,0.28)', 0.012);
        box(c, 0.22 + i * seat, 0.08, seat - 0.06, 0.27, 0.08, f.light, 'rgba(60,54,46,0.28)', 0.012);
      }
      box(c, 0.02, 0.06, 0.18, h - 0.1, 0.08, f.light, 'rgba(60,54,46,0.28)', 0.012);
      box(c, w - 0.2, 0.06, 0.18, h - 0.1, 0.08, f.light, 'rgba(60,54,46,0.28)', 0.012);
      c.save();
      c.translate(0.42, 0.42);
      c.rotate(-0.25);
      box(c, -0.18, -0.15, 0.36, 0.32, 0.07, '#ebe6db', '#c0b8a8', 0.012);
      c.restore();
      break;
    }
    case 'armchair':
      box(c, 0, 0, w, h, 0.16, f.dark, outline);
      softShadow(c, false);
      box(c, 0.17, 0.22, w - 0.34, h - 0.26, 0.09, f.base, 'rgba(60,54,46,0.28)', 0.012);
      box(c, 0.14, 0.05, w - 0.28, 0.24, 0.09, f.light, 'rgba(60,54,46,0.28)', 0.012);
      box(c, 0.02, 0.12, 0.16, h - 0.18, 0.07, f.light);
      box(c, w - 0.18, 0.12, 0.16, h - 0.18, 0.07, f.light);
      break;
    case 'coffeeTable':
      woodTop(c, w, h, t, 0.06);
      box(c, w * 0.22, h * 0.2, w * 0.36, h * 0.2, 0.01, '#e9e4d8', '#aaa291', 0.01);
      disc(c, w * 0.66, h * 0.66, 0.1, '#c9c4b8', '#8f897c', 0.012);
      disc(c, w * 0.66, h * 0.66, 0.05, '#8b9a7c');
      break;
    case 'tv':
      woodTop(c, w, h, t);
      box(c, w * 0.12, h * 0.42, w * 0.76, 0.1, 0.02, '#2e2f31', '#1e1f21', 0.01);
      box(c, w * 0.42, h * 0.62, w * 0.16, 0.08, 0.02, '#56575a');
      break;
    case 'bookshelf': {
      woodTop(c, w, h, t);
      const books = ['#a89f90', '#8e9a85', '#c9bfac', '#7f7466', '#b8a78c', '#9b9a96'];
      let x = 0.06;
      for (let i = 0; x < w - 0.1; i++) {
        const bw = 0.05 + ((i * 7) % 4) * 0.014;
        if (i % 9 !== 7) box(c, x, 0.07, bw, h * (0.5 + ((i * 5) % 3) * 0.1), 0.005, books[i % books.length]);
        x += bw + 0.012;
      }
      break;
    }
    case 'plant': plant(c, w); break;
    case 'diningTable':
      woodTop(c, w, h, t, 0.05);
      for (const [x, y] of [[0.27, 0.24], [0.77, 0.24], [0.27, 0.76], [0.77, 0.76]]) {
        disc(c, w * x, h * y, 0.13, '#f2efe8', '#b9b3a6', 0.012);
        disc(c, w * x, h * y, 0.08, '#e6e2d8');
      }
      disc(c, w / 2, h / 2, 0.1, '#8b9a7c', '#6d7b61', 0.012);
      break;
    case 'roundTable':
      disc(c, w / 2, h / 2, w / 2, WOOD[t], outline);
      softShadow(c, false);
      for (let k = 1; k < 5; k++) {
        c.beginPath();
        c.arc(w / 2, h / 2, (w / 2) * (k / 5), 0, Math.PI * 2);
        c.strokeStyle = 'rgba(70,48,26,0.1)';
        c.lineWidth = 0.012;
        c.stroke();
      }
      disc(c, w / 2, h * 0.24, 0.12, '#f2efe8', '#b9b3a6', 0.012);
      disc(c, w / 2, h * 0.76, 0.12, '#f2efe8', '#b9b3a6', 0.012);
      disc(c, w / 2, h / 2, 0.09, '#8b9a7c', '#6d7b61', 0.012);
      break;
    case 'counter':
      box(c, 0, 0, w, h, 0.02, '#ebe8e1', outline);
      softShadow(c, false);
      box(c, 0, h - 0.07, w, 0.07, 0.01, WOOD[t]);
      for (let x = 0.62; x < w - 0.1; x += 0.62) line(c, x, h - 0.07, x, h, 'rgba(50,40,28,0.45)', 0.012);
      line(c, 0, 0.03, w, 0.03, 'rgba(120,112,100,0.35)', 0.02);
      break;
    case 'sink':
      box(c, 0, 0, w, h, 0.05, '#cfd0cf', '#8c8e8d');
      softShadow(c, false);
      box(c, 0.05, 0.12, w * 0.5, h - 0.17, 0.05, '#aeb1b1', '#868989', 0.012);
      disc(c, 0.05 + w * 0.25, h * 0.58, 0.028, '#6f7272');
      line(c, w * 0.3, 0.05, w * 0.3, h * 0.42, '#7e8181', 0.035);
      for (let x = w * 0.66; x < w - 0.04; x += 0.055) line(c, x, 0.12, x, h - 0.08, 'rgba(110,114,114,0.55)', 0.012);
      break;
    case 'hob':
      box(c, 0, 0, w, h, 0.03, '#3c3d3f', '#242527');
      softShadow(c, false);
      for (const [x, y, r] of [[0.28, 0.3, 0.1], [0.72, 0.3, 0.08], [0.28, 0.72, 0.08], [0.72, 0.72, 0.1]]) {
        disc(c, w * x, h * y, r, '#2a2b2d', '#85878a', 0.016);
        disc(c, w * x, h * y, r * 0.4, '#3c3d3f', '#6b6d70', 0.01);
      }
      break;
    case 'fridge':
      box(c, 0, 0, w, h, 0.04, '#dcdcd9', '#92928e');
      softShadow(c, false);
      line(c, 0.03, h - 0.1, w - 0.03, h - 0.1, '#a5a5a1', 0.018);
      line(c, w * 0.18, h - 0.04, w * 0.46, h - 0.04, '#77777a', 0.03);
      break;
    case 'cabinet':
      woodTop(c, w, h, t);
      line(c, w / 2, h * 0.7, w / 2, h, 'rgba(50,36,20,0.5)', 0.014);
      disc(c, w * 0.25, h * 0.4, Math.min(0.1, h * 0.25), '#e4dfd3', '#aaa292', 0.012);
      break;
    case 'bench':
      box(c, 0, 0, w, h, 0.07, f.base, f.dark);
      softShadow(c, false);
      for (let x = w / 3; x < w - 0.1; x += w / 3) line(c, x, 0.04, x, h - 0.04, f.dark, 0.014);
      break;
    case 'tub':
      box(c, 0, 0, w, h, 0.1, '#f2f1ed', '#a9a8a2');
      softShadow(c, false);
      box(c, 0.1, 0.1, w - 0.2, h - 0.2, 0.3, '#dfe2e1', '#bcbfbd', 0.018);
      disc(c, w / 2, h - 0.38, 0.04, '#9ea2a1');
      line(c, w / 2 - 0.12, h - 0.1, w / 2 + 0.12, h - 0.1, '#8d9190', 0.045);
      break;
    case 'shower':
      box(c, 0, 0, w, h, 0.03, '#e7e8e5', '#a9a8a2');
      softShadow(c, false);
      line(c, 0, 0, w, h, 'rgba(140,145,143,0.35)', 0.014);
      line(c, w, 0, 0, h, 'rgba(140,145,143,0.35)', 0.014);
      disc(c, w / 2, h / 2, 0.06, '#a7abaa', '#7f8382', 0.012);
      disc(c, w / 2, 0.18, 0.12, '#cfd2d1', '#8d9190', 0.014);
      line(c, 0, h, w, h, '#8fa0a3', 0.04);
      break;
    case 'toilet':
      box(c, 0.03, 0, w - 0.06, 0.22, 0.05, '#f3f2ee', '#a9a8a2');
      c.beginPath();
      c.ellipse(w / 2, h * 0.6, w * 0.4, h * 0.36, 0, 0, Math.PI * 2);
      c.fillStyle = '#f7f6f3';
      c.fill();
      c.strokeStyle = '#a9a8a2';
      c.lineWidth = 0.018;
      c.stroke();
      softShadow(c, false);
      c.beginPath();
      c.ellipse(w / 2, h * 0.62, w * 0.25, h * 0.24, 0, 0, Math.PI * 2);
      c.fillStyle = '#d6dad9';
      c.fill();
      break;
    case 'basin':
      box(c, 0, 0, w, h, 0.03, WOOD.oak, outline);
      softShadow(c, false);
      box(c, 0.05, 0.04, w - 0.1, h - 0.1, 0.04, '#eceae4', '#b9b7b0', 0.012);
      c.beginPath();
      c.ellipse(w / 2, h * 0.55, w * 0.22, h * 0.27, 0, 0, Math.PI * 2);
      c.fillStyle = '#fbfaf8';
      c.fill();
      c.strokeStyle = '#a9a8a2';
      c.lineWidth = 0.016;
      c.stroke();
      line(c, w / 2, 0.06, w / 2, h * 0.4, '#8d9190', 0.035);
      break;
    case 'washer':
      box(c, 0, 0, w, h, 0.05, '#eeedea', '#9f9e99');
      softShadow(c, false);
      disc(c, w / 2, h * 0.55, w * 0.29, '#c5cacb', '#8d9293', 0.025);
      box(c, 0.05, 0.05, w - 0.1, 0.08, 0.02, '#cfcecb');
      break;
  }
}

function furniture(c: Ctx, item: Furniture) {
  const { rect: r, facing } = item;
  const quarter = facing === 90 || facing === 270;
  const w = quarter ? r.h : r.w;
  const h = quarter ? r.w : r.h;
  c.save();
  c.translate(r.x + r.w / 2, r.y + r.h / 2);
  c.rotate((facing * Math.PI) / 180);
  c.translate(-w / 2, -h / 2);
  const flat = item.kind === 'rug' || item.kind === 'sink' || item.kind === 'hob';
  softShadow(c, !flat);
  drawItem(c, item, w, h);
  c.restore();
}

/* ---------------------------------------------------------------- shell */

function stairs(c: Ctx, side: Side, floor: FloorId) {
  const s = STAIRCASES[side].rect;
  c.save();
  if (side === 'B') {
    c.translate(PLAN.width, PLAN.height);
    c.rotate(Math.PI);
  }
  const { x, y, w, h } = side === 'A' ? s : { x: 0.15, y: 5.15, w: s.w, h: s.h };
  c.fillStyle = '#b8b3a8';
  c.fillRect(x, y, w, h);
  const landing = 1.15;
  const steps = 9;
  const depth = (h - landing) / steps;
  for (let i = 0; i < steps; i++) {
    const sy = y + landing + i * depth;
    // Lower treads are darker, which reads as depth. The right flight is the upper one.
    c.fillStyle = `rgba(60,54,44,${0.04 + (i / steps) * 0.1 + (floor === 2 ? 0.05 : 0)})`;
    c.fillRect(x, sy, w / 2, depth);
    c.fillStyle = `rgba(255,252,244,${0.06 + (i / steps) * 0.18})`;
    c.fillRect(x + w / 2, sy, w / 2, depth);
    line(c, x, sy, x + w, sy, 'rgba(62,55,44,0.62)', 0.022);
    line(c, x, sy + 0.028, x + w, sy + 0.028, 'rgba(255,255,255,0.3)', 0.014);
  }
  line(c, x, y + h, x + w, y + h, 'rgba(62,55,44,0.62)', 0.022);
  // Direction of travel, following the drafting convention of an arrow down the flight.
  c.strokeStyle = 'rgba(58,51,41,0.6)';
  c.lineWidth = 0.03;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(x + w * 0.74, y + h - 0.18);
  c.lineTo(x + w * 0.74, y + 0.58);
  c.lineTo(x + w * 0.26, y + 0.58);
  c.lineTo(x + w * 0.26, y + h - 0.24);
  c.stroke();
  c.beginPath();
  c.moveTo(x + w * 0.26 - 0.12, y + h - 0.42);
  c.lineTo(x + w * 0.26, y + h - 0.2);
  c.lineTo(x + w * 0.26 + 0.12, y + h - 0.42);
  c.stroke();
  c.restore();
}

function opening(c: Ctx, o: Opening) {
  c.save();
  c.translate(o.x, o.y);
  if (o.axis === 'v') c.rotate(Math.PI / 2);
  const w = o.width;
  const t = o.thickness;
  if (o.kind === 'window') {
    c.fillStyle = '#c3cbcd';
    c.fillRect(-w / 2, -t / 2, w, t);
    c.fillStyle = '#e4ebec';
    c.fillRect(-w / 2, -t * 0.16, w, t * 0.32);
    for (const y of [-t / 2, t / 2]) line(c, -w / 2, y, w / 2, y, '#6e6a62', 0.025);
    for (const x of [-w / 2, 0, w / 2]) line(c, x, -t / 2, x, t / 2, '#6e6a62', 0.03);
  } else {
    c.fillStyle = o.kind === 'exit' ? '#8f9189' : '#bda888';
    c.fillRect(-w / 2, -t / 2, w, t);
    for (const x of [-w / 2, w / 2]) line(c, x, -t / 2 - 0.02, x, t / 2 + 0.02, '#5f584c', 0.05);
    if (o.kind === 'door') {
      // Vertical walls are drawn rotated, which mirrors the swing direction.
      const swing = o.axis === 'v' ? -o.swing : o.swing;
      const hx = (o.hinge * w) / 2;
      c.save();
      c.translate(hx, (swing * t) / 2);
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, w, swing > 0 ? Math.PI / 2 : -Math.PI / 2, o.hinge > 0 ? Math.PI : 0, (swing > 0) !== (o.hinge > 0));
      c.closePath();
      c.fillStyle = 'rgba(255,252,244,0.2)';
      c.fill();
      c.strokeStyle = 'rgba(84,72,54,0.45)';
      c.lineWidth = 0.016;
      c.setLineDash([0.07, 0.05]);
      c.stroke();
      c.setLineDash([]);
      box(c, -0.03, swing > 0 ? 0 : -w, 0.06, w, 0.01, '#f4f0e6', '#7a705f', 0.014);
      c.restore();
    }
  }
  c.restore();
}

function walls(c: Ctx, floor: FloorId) {
  const own = WALLS.filter((w) => w.floor === floor);
  softShadow(c, true, 0.26, 0.07, 0.42);
  c.fillStyle = '#EEE9DF';
  for (const w of own) c.fillRect(w.rect.x, w.rect.y, w.rect.w, w.rect.h);
  softShadow(c, false);
  // Outline first, then refill, so touching walls merge into one clean silhouette.
  c.strokeStyle = '#6f675a';
  c.lineWidth = 0.06;
  for (const w of own) c.strokeRect(w.rect.x, w.rect.y, w.rect.w, w.rect.h);
  c.fillStyle = '#EEE9DF';
  for (const w of own) c.fillRect(w.rect.x, w.rect.y, w.rect.w, w.rect.h);
  // Structural columns at the main corners.
  for (const x of [4, 22]) {
    for (const y of [0, 8.6, 11, 19.6]) box(c, x - 0.2, y - 0.2, 0.4, 0.4, 0.01, '#77736b', '#55514a', 0.02);
  }
}

const LABEL_AT: Partial<Record<Room['kind'], [number, number]>> = {
  // Offsets from the room corner for side A, chosen to fall on open floor.
  living: [4.6, 5.9], kitchen: [1.9, 4.75], bedroom: [1.72, 2.95], hall: [5, 2.12], bathroom: [2.15, 1.35],
};

function labels(c: Ctx, floor: FloorId) {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = 'rgba(70,58,42,0.78)';
  c.font = '600 0.27px "Inter Variable", Inter, system-ui, sans-serif';
  c.letterSpacing = '0.035px';
  for (const room of ROOMS) {
    if (room.floor !== floor || !room.apartment) continue;
    const at = LABEL_AT[room.kind];
    if (!at) continue;
    const r = room.rect;
    const x = room.apartment === 'A' ? r.x + at[0] : r.x + r.w - at[0];
    const y = room.apartment === 'A' ? r.y + at[1] : r.y + r.h - at[1];
    c.fillText(room.kind === 'living' ? 'LIVING' : room.kind.toUpperCase(), x, y);
  }
  c.fillStyle = 'rgba(66,60,50,0.72)';
  for (const side of ['A', 'B'] as Side[]) {
    const s = side === 'A' ? 1 : -1;
    const cx = side === 'A' ? 2 : PLAN.width - 2;
    const at = (y: number) => (side === 'A' ? y : PLAN.height - y);
    c.fillText(floor === 1 ? `EXIT LOBBY ${side}` : `LANDING ${side}`, cx, at(12.6));
    c.save();
    c.translate(cx + s * 0, at(5.42));
    c.fillText(`STAIRCASE ${side}`, 0, 0);
    c.restore();
  }
  c.letterSpacing = '0px';
}

export function paintFloor(floor: FloorId): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((PLAN.width + BLEED * 2) * RESOLUTION);
  canvas.height = Math.round((PLAN.height + BLEED * 2) * RESOLUTION);
  const c = canvas.getContext('2d')!;
  c.scale(RESOLUTION, RESOLUTION);
  c.translate(BLEED, BLEED);

  const rooms = ROOMS.filter((r) => r.floor === floor);
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.55)';
  c.shadowBlur = 0.5 * RESOLUTION;
  c.fillStyle = '#55514a';
  c.fillRect(4, 0, 18, PLAN.height);
  c.fillRect(0, 5, PLAN.width, 9.6);
  c.restore();
  rooms.forEach((r, i) => floorFinish(c, r, floor * 1000 + i * 37));
  rooms.filter((r) => r.kind === 'outdoor').forEach((r) => assemblyArea(c, r));
  // Runner along the shared corridor.
  box(c, 4.7, 9.25, 16.6, 1.1, 0.03, 'rgba(120,122,112,0.26)', 'rgba(90,90,80,0.3)', 0.02);
  for (const side of ['A', 'B'] as Side[]) stairs(c, side, floor);

  const items = FURNITURE.filter((f) => f.floor === floor);
  const layer = (f: Furniture) => (f.kind === 'rug' ? 0 : f.kind === 'chair' ? 1 : f.solid ? 2 : 3);
  [...items].sort((a, b) => layer(a) - layer(b)).forEach((f) => furniture(c, f));

  walls(c, floor);
  for (const o of OPENINGS) if (o.floor === floor) opening(c, o);
  for (const r of RAILS) if (r.floor === floor) box(c, r.rect.x, r.rect.y, r.rect.w, r.rect.h, 0.03, '#5d5a54', '#3f3d39', 0.015);
  labels(c, floor);
  return canvas;
}
