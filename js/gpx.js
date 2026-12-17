// GPX import/export. Regex-based so it runs in Node tests too; GPX from watches,
// Strava, Garmin etc. is regular enough for this.

const unesc = (s) => s.replace(/&(lt|gt|amp|quot|apos);/g, (_, e) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[e]);

export function parseGpx(text) {
  const raw = (text.match(/<name>([\s\S]*?)<\/name>/) || [])[1]?.trim();
  const name = raw ? unesc(raw.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')) : null;
  const points = [];
  const segRe = /<trkseg\b[^>]*>([\s\S]*?)<\/trkseg>/g;
  let segs = [...text.matchAll(segRe)].map((m) => m[1]);
  if (!segs.length) segs = [text]; // routes (<rtept>) or loose points
  segs.forEach((body, s) => {
    const ptRe = /<(trkpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g;
    for (const m of body.matchAll(ptRe)) {
      const attrs = m[2];
      const lat = parseFloat((attrs.match(/lat\s*=\s*["']([^"']+)["']/) || [])[1]);
      const lng = parseFloat((attrs.match(/lon\s*=\s*["']([^"']+)["']/) || [])[1]);
      if (!isFinite(lat) || !isFinite(lng)) continue;
      const inner = m[3] || '';
      const time = (inner.match(/<time>([^<]+)<\/time>/) || [])[1];
      const ele = parseFloat((inner.match(/<ele>([^<]+)<\/ele>/) || [])[1]);
      const p = { lat, lng, t: time ? Date.parse(time) : NaN, s };
      if (isFinite(ele)) p.alt = ele;
      points.push(p);
    }
  });
  const hasTime = points.length > 0 && points.every((p) => isFinite(p.t));
  return { name, points, hasTime };
}

const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);

export function toGpx(run) {
  const segs = [];
  for (const p of run.points) {
    const s = p.s ?? 0;
    if (!segs.length || segs.at(-1).s !== s) segs.push({ s, pts: [] });
    segs.at(-1).pts.push(p);
  }
  const body = segs.map((sg) => '    <trkseg>\n' + sg.pts.map((p) =>
    `      <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lng.toFixed(7)}">${p.alt != null ? `<ele>${p.alt.toFixed(1)}</ele>` : ''}<time>${new Date(p.t).toISOString()}</time></trkpt>`
  ).join('\n') + '\n    </trkseg>').join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Run With Shintaro" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${esc(run.title || 'Run')}</name>
${body}
  </trk>
</gpx>
`;
}
