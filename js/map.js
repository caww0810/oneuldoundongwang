// 지도 (D15): Leaflet(vendor/leaflet, BSD-2) + OpenStreetMap 타일. 처음 쓸 때만 불러온다.
let loading;
export function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!loading) loading = new Promise((ok, fail) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/leaflet/leaflet.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'vendor/leaflet/leaflet.js';
    s.onload = () => ok(window.L); s.onerror = () => { loading = null; fail(new Error('leaflet')); };
    document.head.appendChild(s);
  });
  return loading;
}

// el 안에 지도를 만들고 경로를 그린다. 돌려주는 객체로 점을 더할 수 있다.
export async function drawMap(el, pts = [], { follow = false } = {}) {
  const L = await loadLeaflet();
  const map = L.map(el, { zoomControl: true, attributionControl: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  const ll = pts.map((p) => [p[0], p[1]]);
  const line = L.polyline(ll, { color: '#2F5BD3', weight: 5, opacity: 0.9 }).addTo(map);
  const start = ll.length ? L.circleMarker(ll[0], { radius: 7, color: '#fff', weight: 2, fillColor: '#1E9E5A', fillOpacity: 1 }).addTo(map) : null;
  const end = L.circleMarker(ll[ll.length - 1] || [37.5665, 126.978], { radius: 7, color: '#fff', weight: 2, fillColor: '#D33F2F', fillOpacity: 1 });
  if (ll.length > 1) { end.addTo(map); map.fitBounds(line.getBounds(), { padding: [24, 24] }); }
  else map.setView(ll[0] || [37.5665, 126.978], ll.length ? 16 : 12);
  setTimeout(() => map.invalidateSize(), 50);
  return {
    map,
    add(p) {
      line.addLatLng([p[0], p[1]]);
      if (!map.hasLayer(end)) end.addTo(map);
      end.setLatLng([p[0], p[1]]);
      if (follow) map.setView([p[0], p[1]], Math.max(map.getZoom(), 16));
    },
    remove() { map.remove(); }
  };
}
