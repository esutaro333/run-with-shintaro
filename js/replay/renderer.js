// Draws one replay frame onto a 2D canvas. renderFrame() is a function of (timeline, t)
// plus loaded assets, so the live player and the video exporter produce identical frames.
import { project, fitZoom } from './tilemap.js';
import { bounds, formatDuration, formatPace } from '../geo.js';
import { sampleAt } from './timeline.js';

export const COLORS = {
  paper: '#f4ede0', ink: '#2d2a26', inkSoft: '#6b645a', shu: '#c8553d', ai: '#2f4858', card: 'rgba(251,248,241,0.94)',
};
export const FONTS = {
  title: '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif',
  body: '"Zen Kaku Gothic New", "Hiragino Sans", "Noto Sans JP", sans-serif',
  hand: '"Klee One", "Zen Kaku Gothic New", "Hiragino Sans", sans-serif',
};

const lerp = (a, b, f) => a + (b - a) * f;
const easeOut = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

/** Camera for a state: centre and fractional zoom, blending follow view and overview. */
export function cameraFor(tl, st, W, H) {
  if (!tl._b) tl._b = bounds(tl.pts);
  const b = tl._b;
  const u = Math.min(W, H);
  const maxZ = tl.tilesMax ?? 18;
  const follow = Math.min(maxZ - 0.01, 15.6 + Math.log2(Math.max(320, u) / 600) * 0.6);
  const fz = Math.min(follow, fitZoom(b, W, H, u * 0.12));
  const k = st.overview;
  const cz = lerp(follow, fz, k);
  // blend centres in Mercator space so the glide looks straight
  const z = 20;
  const a = project(st.cam.lat, st.cam.lng, z);
  const c = project((b.n + b.s) / 2, (b.e + b.w) / 2, z);
  const x = lerp(a.x, c.x, k), y = lerp(a.y, c.y, k);
  const s = 256 * 2 ** z;
  const lng = (x / s) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / s;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng, zoom: cz, w: W, h: H };
}

/**
 * @param ctx     CanvasRenderingContext2D
 * @param tl      timeline from buildTimeline()
 * @param t       playback time (s)
 * @param assets  { tiles: TileCache, images: Map(src → drawable), text: {...labels}, attribution }
 */
export function renderFrame(ctx, tl, t, assets) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const u = Math.min(W, H) / 100; // layout unit
  const st = tl.stateAt(t);
  const cam = cameraFor(tl, st, W, H);

  ctx.save();
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, W, H);
  const P = assets.tiles.draw(ctx, cam);

  // warm "paper" wash and vignette: the map reads like a page in a travel journal
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = '#fbf2e2';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  vg.addColorStop(0, 'rgba(60,40,20,0)');
  vg.addColorStop(1, 'rgba(60,40,20,0.16)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  drawRoute(ctx, tl, st, P, u);
  drawPins(ctx, tl, st, P, u, assets);
  drawRunner(ctx, st, P, u, t);

  // HUD
  // the HUD fades out under the title and summary cards (the summary carries the real totals,
  // which can differ from the last visible point when a privacy zone hides the way home)
  const hudAlpha = (1 - st.titleAlpha) * (1 - st.summaryAlpha);
  if (hudAlpha > 0.01) drawHud(ctx, tl, st, W, H, u, assets, hudAlpha);
  if (st.photo) drawPhoto(ctx, st, W, H, u, assets);
  if (st.titleAlpha > 0) drawTitle(ctx, tl, W, H, u, assets, st.titleAlpha);
  if (st.summaryAlpha > 0) drawSummary(ctx, tl, W, H, u, assets, st.summaryAlpha);

  // attribution (required by the tile providers)
  ctx.font = `${Math.max(10, u * 1.6)}px ${FONTS.body}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(45,42,38,0.6)';
  ctx.fillText(assets.attribution || '', W - u * 1.2, H - u * 0.8);
  ctx.restore();
  return st;
}

function drawRoute(ctx, tl, st, P, u) {
  const pts = tl.pts;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // remaining route: faint pencil line
  ctx.setLineDash([u * 0.9, u * 1.1]);
  ctx.strokeStyle = 'rgba(45,42,38,0.38)';
  ctx.lineWidth = Math.max(1.5, u * 0.35);
  pathSegments(ctx, pts, P, 0, pts.length - 1);
  ctx.stroke();
  ctx.setLineDash([]);
  // run so far
  const cur = sampleAt(pts, st.d);
  const end = cur.index;
  ctx.beginPath();
  pathSegments(ctx, pts, P, 0, end, st.gap ? null : cur);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = Math.max(5, u * 1.25);
  ctx.stroke();
  ctx.strokeStyle = COLORS.shu;
  ctx.lineWidth = Math.max(3, u * 0.7);
  ctx.stroke();
}

function pathSegments(ctx, pts, P, i0, i1, tail = null) {
  ctx.beginPath();
  let lastS = null;
  for (let i = i0; i <= i1; i++) {
    const p = P(pts[i].lat, pts[i].lng);
    if (pts[i].s !== lastS) { ctx.moveTo(p.x, p.y); lastS = pts[i].s; } else ctx.lineTo(p.x, p.y);
  }
  if (tail && pts[i1].s === lastS) { const p = P(tail.lat, tail.lng); ctx.lineTo(p.x, p.y); }
}

function drawPins(ctx, tl, st, P, u, assets) {
  for (const ph of tl.photos) {
    const passed = ph.along <= st.d + 0.5;
    const p = P(ph.lat, ph.lng);
    const r = passed ? u * 2.2 : u * 1.1;
    const img = assets.images.get(ph.src);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = u * 0.8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + u * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    if (passed && img) {
      ctx.clip();
      drawCover(ctx, img, p.x - r, p.y - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = passed ? COLORS.shu : COLORS.ai;
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawRunner(ctx, st, P, u, t) {
  if (st.runnerAlpha <= 0.01) return;
  const p = P(st.lat, st.lng);
  ctx.save();
  ctx.globalAlpha = st.runnerAlpha;
  const pulse = (Math.sin(t * 3.2) + 1) / 2;
  ctx.beginPath();
  ctx.arc(p.x, p.y, u * (2.4 + pulse * 1.4), 0, Math.PI * 2);
  ctx.fillStyle = `rgba(200,85,61,${0.28 - pulse * 0.14})`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p.x, p.y, u * 1.25, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p.x, p.y, u * 0.85, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.shu;
  ctx.fill();
  ctx.restore();
}

function drawCover(ctx, img, x, y, w, h, zoom = 1, panX = 0, panY = 0) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * s, dh = ih * s;
  ctx.drawImage(img, x + (w - dw) / 2 + panX * w, y + (h - dh) / 2 + panY * h, dw, dh);
}

function card(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = COLORS.card;
  ctx.shadowColor = 'rgba(40,30,20,0.18)';
  ctx.shadowBlur = r * 2;
  ctx.shadowOffsetY = r * 0.4;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

function drawHud(ctx, tl, st, W, H, u, assets, alpha) {
  const T = assets.text;
  ctx.save();
  ctx.globalAlpha = alpha;
  const pad = u * 2.2;
  const h = u * 13;
  const w = Math.min(W - pad * 2, u * 52);
  const x = pad, y = H - pad - h - u * 1.5;
  card(ctx, x, y, w, h, u * 1.4);
  const col = w / 2;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const label = (s, cx) => { ctx.font = `${u * 2}px ${FONTS.body}`; ctx.fillStyle = COLORS.inkSoft; ctx.fillText(s, cx, y + u * 4.4); };
  const value = (s, cx, unit) => {
    ctx.font = `600 ${u * 5.4}px ${FONTS.title}`; ctx.fillStyle = COLORS.ink; ctx.fillText(s, cx, y + u * 10.6);
    if (unit) { const m = ctx.measureText(s).width; ctx.font = `${u * 2.2}px ${FONTS.body}`; ctx.fillStyle = COLORS.inkSoft; ctx.fillText(unit, cx + m + u * 0.8, y + u * 10.6); }
  };
  label(T.elapsed, x + u * 2.4);
  value(formatDuration((st.e || 0) * 1000), x + u * 2.4);
  label(T.distance, x + col + u * 1.2);
  value((st.distance / 1000).toFixed(2), x + col + u * 1.2, 'km');
  // progress hairline
  ctx.fillStyle = 'rgba(45,42,38,0.12)';
  ctx.fillRect(x + u * 2.4, y + h - u * 1.5, w - u * 4.8, Math.max(1, u * 0.25));
  ctx.fillStyle = COLORS.shu;
  const frac = tl.dEnd > tl.dStart ? (st.d - tl.dStart) / (tl.dEnd - tl.dStart) : 0;
  ctx.fillRect(x + u * 2.4, y + h - u * 1.5, (w - u * 4.8) * Math.max(0, Math.min(1, frac)), Math.max(1, u * 0.25));
  // title, top-left
  const s = tl.share;
  ctx.font = `600 ${u * 2.8}px ${FONTS.title}`;
  ctx.fillStyle = COLORS.ink;
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(255,250,240,0.9)';
  ctx.shadowBlur = u * 1.2;
  ctx.fillText(s.title || T.untitled, pad, pad);
  if (s.date) { ctx.font = `${u * 2}px ${FONTS.body}`; ctx.fillStyle = COLORS.inkSoft; ctx.fillText(T.formatDate(s.date), pad, pad + u * 3.8); }
  ctx.restore();
}

function wrapText(ctx, text, maxW, maxLines) {
  const lines = [];
  // CJK can break anywhere; latin breaks on spaces
  const tokens = text.match(/[\u3000-\u9fff\uff00-\uffef]|[^\s\u3000-\u9fff\uff00-\uffef]+\s*|\s+/g) || [];
  let cur = '';
  for (const tok of tokens) {
    if (tok === '\n') { lines.push(cur); cur = ''; continue; }
    if (ctx.measureText(cur + tok).width > maxW && cur) { lines.push(cur.trimEnd()); cur = tok.trimStart(); }
    else cur += tok;
    if (lines.length >= maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && tokens.join('').length > lines.join('').length + 1) lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/, '…');
  return lines;
}

function drawPhoto(ctx, st, W, H, u, assets) {
  const { photo, p, alpha, local } = st.photo;
  const img = assets.images.get(photo.src);
  const T = assets.text;
  ctx.save();
  // dim the map behind
  ctx.fillStyle = `rgba(30,24,18,${0.38 * alpha})`;
  ctx.fillRect(0, 0, W, H);
  const iw = img?.naturalWidth || img?.width || photo.w || 4, ih = img?.naturalHeight || img?.height || photo.h || 3;
  const aspect = iw / ih;
  const hasText = !!photo.comment;
  const capH = u * (hasText ? 13 : 7.5);
  const maxW = W * 0.82, maxH = H * 0.86 - capH - u * 3;
  let fw = maxW, fh = fw / aspect;
  if (fh > maxH) { fh = maxH; fw = fh * aspect; }
  const border = u * 1.6;
  const cw = fw + border * 2, ch = fh + border + capH;
  const enter = easeOut(local / 0.9);
  const cx = W / 2, cy = H * 0.46 + (1 - enter) * u * 4;
  const rot = ((photo.idx % 2 ? 1 : -1) * 1.4 * Math.PI) / 180;
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(0.94 + 0.06 * enter, 0.94 + 0.06 * enter);
  ctx.translate(-cw / 2, -ch / 2);
  // polaroid card
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = u * 4;
  ctx.shadowOffsetY = u * 1.2;
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, cw, ch);
  ctx.shadowColor = 'transparent';
  // photo with a slow Ken Burns zoom
  ctx.save();
  ctx.beginPath();
  ctx.rect(border, border, fw, fh);
  ctx.clip();
  ctx.fillStyle = '#ddd';
  ctx.fillRect(border, border, fw, fh);
  if (img) drawCover(ctx, img, border, border, fw, fh, 1.02 + 0.1 * p, (photo.idx % 2 ? -1 : 1) * 0.025 * p, -0.015 * p);
  ctx.restore();
  // caption: comment in a handwritten face, then distance / time
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  let ty = border + fh + u * 1.8;
  if (hasText) {
    ctx.font = `${u * 3.1}px ${FONTS.hand}`;
    ctx.fillStyle = COLORS.ink;
    for (const line of wrapText(ctx, photo.comment, fw, 2)) { ctx.fillText(line, border, ty); ty += u * 4.2; }
  }
  ctx.font = `${u * 2.1}px ${FONTS.body}`;
  ctx.fillStyle = COLORS.inkSoft;
  ctx.fillText(`${(photo.along / 1000).toFixed(2)} km  ·  ${formatDuration((photo.e || 0) * 1000)}`, border, ty + u * 0.4);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.shu;
  ctx.fillText(`${T.photo} ${photo.idx + 1}/${T.photoCount}`, cw - border, ty + u * 0.4);
  ctx.restore();
}

function drawTitle(ctx, tl, W, H, u, assets, alpha) {
  const s = tl.share, T = assets.text;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(244,237,224,0.55)';
  ctx.fillRect(0, 0, W, H);
  const w = Math.min(W * 0.86, u * 90), h = u * 34;
  const x = (W - w) / 2, y = (H - h) / 2;
  card(ctx, x, y, w, h, u * 1.6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COLORS.shu;
  ctx.font = `${u * 2.1}px ${FONTS.body}`;
  ctx.fillText(T.brand.toUpperCase().split('').join('\u200a'), W / 2, y + u * 6.5);
  ctx.fillStyle = COLORS.ink;
  ctx.font = `600 ${u * 6}px ${FONTS.title}`;
  const lines = wrapText(ctx, s.title || T.untitled, w - u * 8, 2);
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y + u * (15 + i * 7) - (lines.length - 1) * u * 3));
  ctx.font = `${u * 2.4}px ${FONTS.body}`;
  ctx.fillStyle = COLORS.inkSoft;
  const bits = [s.date && T.formatDate(s.date), `${(s.stats.distance / 1000).toFixed(2)} km`, formatDuration(s.stats.time * 1000)].filter(Boolean);
  ctx.fillText(bits.join('   ·   '), W / 2, y + u * 26);
  ctx.strokeStyle = COLORS.shu;
  ctx.lineWidth = Math.max(1, u * 0.25);
  ctx.beginPath();
  ctx.moveTo(W / 2 - u * 4, y + u * 21); ctx.lineTo(W / 2 + u * 4, y + u * 21);
  ctx.stroke();
  ctx.restore();
}

function drawSummary(ctx, tl, W, H, u, assets, alpha) {
  const s = tl.share, T = assets.text;
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = Math.min(W * 0.9, u * 96), h = u * 40;
  const x = (W - w) / 2, y = (H - h) / 2 - u * 4;
  card(ctx, x, y, w, h, u * 1.6);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.ink;
  ctx.font = `600 ${u * 4.2}px ${FONTS.title}`;
  ctx.fillText(T.thanks, W / 2, y + u * 9);
  const items = [
    [T.distance, (s.stats.distance / 1000).toFixed(2), 'km'],
    [T.time, formatDuration(s.stats.time * 1000), ''],
    [T.pace, formatPace(s.stats.pace), '/km'],
    [T.photos, String(s.photos.length), ''],
  ];
  const cw = (w - u * 6) / items.length;
  items.forEach(([lab, val, unit], i) => {
    const cx = x + u * 3 + cw * (i + 0.5);
    ctx.font = `${u * 2.1}px ${FONTS.body}`;
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(lab, cx, y + u * 20);
    ctx.font = `600 ${u * 5}px ${FONTS.title}`;
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(val, cx, y + u * 28);
    if (unit) { ctx.font = `${u * 2}px ${FONTS.body}`; ctx.fillStyle = COLORS.inkSoft; ctx.fillText(unit, cx, y + u * 32.5); }
  });
  ctx.restore();
}
