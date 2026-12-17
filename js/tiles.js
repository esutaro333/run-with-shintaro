// Free map tile sources (no API key). 地理院タイル: https://maps.gsi.go.jp/development/ichiran.html
// OpenStreetMap: https://operations.osmfoundation.org/policies/tiles/ (light personal use).
export const TILES = {
  'gsi-pale': {
    url: 'https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png',
    maxZoom: 18, minZoom: 5,
    attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
    text: '地理院タイル (GSI)',
    label: { ja: '淡色地図（地理院）', en: 'Pale (GSI Japan)' },
  },
  'gsi-std': {
    url: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png',
    maxZoom: 18, minZoom: 5,
    attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
    text: '地理院タイル (GSI)',
    label: { ja: '標準地図（地理院）', en: 'Standard (GSI Japan)' },
  },
  'gsi-photo': {
    url: 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg',
    maxZoom: 18, minZoom: 2,
    attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
    text: '地理院タイル (GSI)',
    label: { ja: '航空写真（地理院）', en: 'Aerial (GSI Japan)' },
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxZoom: 19, minZoom: 0,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    text: '© OpenStreetMap contributors',
    label: { ja: 'OpenStreetMap', en: 'OpenStreetMap' },
  },
};

export function tileSource(key) { return TILES[key] || TILES['gsi-pale']; }

export function tileUrl(src, z, x, y) {
  return src.url.replace('{z}', z).replace('{x}', x).replace('{y}', y);
}
