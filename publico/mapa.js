(() => {
'use strict';
const $ = id => document.getElementById(id), REFRESCO = 60000;
const NOMBRE = { pm25: 'PM2.5', pm10: 'PM10', o3: 'O₃', no2: 'NO₂', so2: 'SO₂', co: 'CO' }, unidad = k => k.startsWith('pm') ? 'µg/m³' : 'ppb';
const ESCALA = [['#00E400', 'Buena', '0 a 50'], ['#FFFF00', 'Aceptable', '51 a 100'], ['#FF7E00', 'Mala', '101 a 150'], ['#FF0000', 'Muy mala', '151 a 200'], ['#8F3F97', 'Extremadamente mala', 'más de 200']];
const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, SIN = ic('M4 4l16 16M5 12a10 10 0 0 1 4-2.500M15 9.700a10 10 0 0 1 4 2.300M8.500 15.500a5 5 0 0 1 7 0M12 19v.1');
// Lo que llega de las APIs se escribe como texto, nunca como HTML.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), color = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#64748b';
const miles = v => Math.round(v).toLocaleString('es-MX'), hora = t => new Date(t * 1000).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const hace = s => { s = Math.max(0, s); const f = (n, a, b) => `hace ${n} ${n === 1 ? a : b}`; return s < 90 ? 'hace un momento' : s < 5400 ? `hace ${Math.round(s / 60)} min` : s < 129600 ? `hace ${Math.round(s / 3600)} h` : f(Math.round(s / 86400), 'día', 'días') };
const ahora = () => Date.now() / 1000, conIndice = p => p.enLinea && p.nivel;
const numero = p => p.n == null ? '+200' : p.n;

const est = { puntos: new Map(), marcas: new Map(), ver: { smability: true, oficial: true }, sel: null, hist: new Map() };
let mapa = null;

$('leyenda').innerHTML = `<ul>${ESCALA.map(([c, n, r]) => `<li style="--c:${c}" title="${r}"><i></i>${n.replace('Extremadamente', 'Ext.')}</li>`).join('')}</ul><p>IAS en México. En Guatemala, AQI de la EPA.</p>`;

/* ---------- mapa ---------- */
function iniciaMapa() {
  const token = (window.RED_CONFIG || {}).mapboxToken;
  if (!window.mapboxgl || !token) return avisa(token ? 'No se pudo cargar el mapa. Revisa tu conexión.' : 'Falta configurar el token de Mapbox.');
  mapboxgl.accessToken = token;
  const [lon, lat, zoom] = document.querySelector('#ciudades .on').dataset.c.split(',').map(Number);
  try { mapa = new mapboxgl.Map({ container: 'mapa', style: 'mapbox://styles/mapbox/dark-v11', center: [lon, lat], zoom: innerWidth < 821 ? zoom - .7 : zoom, attributionControl: false, dragRotate: false, pitchWithRotate: false }) }
  catch (e) { return avisa('Este navegador no puede mostrar el mapa. La lista de equipos sí funciona.') }
  mapa.touchZoomRotate.disableRotation();
  mapa.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');
  mapa.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'bottom-right');
  mapa.addControl(new mapboxgl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'bottom-right');
  mapa.on('click', () => { cierraFicha(); abreLista(false) });
}
function avisa(t) { $('aviso').textContent = t || ''; $('aviso').hidden = !t }

function pintaMarcas() {
  if (!mapa) return;
  for (const [id, m] of est.marcas) if (!est.puntos.has(id)) { m.remove(); est.marcas.delete(id) }
  for (const p of est.puntos.values()) {
    if (p.lat == null) continue;
    let m = est.marcas.get(p.id);
    if (!m) {
      const b = document.createElement('button'); b.type = 'button';
      b.onclick = e => { e.stopPropagation(); abreFicha(p.id) };
      m = new mapboxgl.Marker({ element: b }).setLngLat([p.lon, p.lat]).addTo(mapa); est.marcas.set(p.id, m);
    }
    m.setLngLat([p.lon, p.lat]);
    const b = m.getElement(), i = conIndice(p), pon = { mk: 1, s: p.red === 'smability', o: p.red === 'oficial', off: !i, sel: est.sel === p.id };
    for (let n = 1; n < 7; n++) pon['n' + n] = i && p.nivel === n;
    // Mapbox pone sus propias clases en el elemento: solo se tocan las nuestras.
    for (const [c, v] of Object.entries(pon)) b.classList.toggle(c, !!v);
    b.style.setProperty('--c', color(p.color)); b.hidden = !est.ver[p.red];
    b.innerHTML = i ? numero(p) : p.enLinea ? '–' : SIN;
    b.setAttribute('aria-label', `${p.nombre}: ${i ? `${p.indice} ${numero(p)}, ${p.categoria}` : p.enLinea ? 'sin índice' : 'sin señal'}`);
  }
}

/* ---------- lista de equipos ---------- */
function pintaLista() {
  const L = [...est.puntos.values()].filter(p => p.red === 'smability'), on = L.filter(p => p.enLinea), off = L.filter(p => !p.enLinea).sort((a, b) => b.ultimo - a.ultimo);
  $('cuenta').textContent = L.length ? `${on.length} de ${L.length} en línea` : 'Sin datos'; $('bred').querySelector('.pt').classList.toggle('on', on.length > 0);
  const it = p => `<button class="it" data-id="${esc(p.id)}"${p.lat == null ? ' disabled' : ''}>${conIndice(p) ? `<i class="val n${+p.nivel}" style="--c:${color(p.color)};font-style:normal">${numero(p)}</i>` : `<i class="val off" style="font-style:normal">${p.enLinea ? '–' : SIN}</i>`}<span><b>${esc(p.nombre)}</b><small>${esc([p.lugar || (p.falla ? 'No respondió' : p.lat == null ? 'Sin ubicación guardada' : ''), p.enLinea ? p.categoria || (p.falla ? 'se reintenta en un minuto' : 'Sin horas completas') : `último dato ${hace(ahora() - p.ultimo)}`].filter(Boolean).join(' · '))}</small></span></button>`;
  const g = (t, a) => a.length ? `<h2>${t} (${a.length})</h2>${a.map(it).join('')}` : '';
  const foco = document.activeElement?.closest?.('#lista .it')?.dataset.id;
  $('lista').innerHTML = g('En línea', on) + g('Sin señal', off) || '<p class="gris">No se pudo cargar la lista de equipos.</p>';
  if (foco) $('lista').querySelector(`[data-id="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
}
function abreLista(v) { $('lista').hidden = !v; $('bred').setAttribute('aria-expanded', v) }
$('bred').onclick = () => { const v = $('lista').hidden; if (v) cierraFicha(); abreLista(v) };
$('lista').onclick = e => {
  const b = e.target.closest('.it'), p = b && est.puntos.get(b.dataset.id); if (!p || p.lat == null) return;
  if (!est.ver[p.red]) capa(p.red, true);
  mapa?.easeTo({ center: [p.lon, p.lat], zoom: Math.max(mapa.getZoom(), 13), offset: innerWidth < 821 ? [0, -innerHeight * .22] : [0, 0] }); marcaCiudad(null);
  if (innerWidth < 821) abreLista(false);
  abreFicha(p.id);
};

/* ---------- ficha ---------- */
function barras(p) {
  const H = p.red === 'oficial' ? est.hist.get(p.id) : { fin: p.fin, horas: p.horas };
  if (H === 'error') return '<p>No se pudo cargar el historial.</p>';
  if (!H || !H.horas) return '<p>Cargando historial</p>';
  if (!H.horas.some(Boolean)) return '<p>Sin horas completas en las últimas 24 h.</p>';
  const alto = q => q.n ?? 250, top = Math.max(50, Math.ceil(Math.max(...H.horas.filter(Boolean).map(alto)) / 50) * 50), t0 = H.fin - 86400;
  return `<div class="ba" role="img" aria-label="${esc(p.indice)} por hora, máximo ${Math.max(...H.horas.filter(Boolean).map(alto))}">${H.horas.map((q, i) => q ? `<i style="--h:${(alto(q) / top * 100).toFixed(1)};--c:${color(q.color)}" title="${hora(t0 + i * 3600)} a ${hora(t0 + (i + 1) * 3600)}: ${numero(q)}"></i>` : `<i class="no" title="${hora(t0 + i * 3600)}: sin datos"></i>`).join('')}</div><div class="ej"><span>${hora(t0)}</span><span>${hora(t0 + 43200)}</span><span>${hora(H.fin)}</span></div>`;
}
function pintaFicha() {
  const p = est.puntos.get(est.sel); if (!p) return cierraFicha();
  const i = conIndice(p), s = p.red === 'smability', d = ahora() - p.ultimo;
  const ext = [p.temperatura != null && `${Number(p.temperatura).toFixed(1)} °C`, p.humedad != null && `${Math.round(p.humedad)} % de humedad`, s && p.enLinea && p.bateria != null && `Batería ${Math.min(100, Math.round(p.bateria))} %`].filter(Boolean);
  const foco = $('ficha').contains(document.activeElement), arriba = $('ficha').scrollTop;
  $('ficha').innerHTML = `<div class="fh"><div><h2>${s ? 'Equipo Smability' : 'Red oficial'}</h2><h3>${esc(p.nombre)}</h3>${p.lugar ? `<p>${esc(p.lugar)}</p>` : ''}</div><button class="x" aria-label="Cerrar">${ic('M6 6l12 12M18 6L6 18')}</button></div>
  <div class="est"><i class="pt${p.enLinea ? ' on' : ''}"></i>${p.enLinea ? `En línea, dato de ${hace(d)}` : `Sin señal, último dato ${hace(d)}`}</div>
  ${i ? `<div class="ind"><span class="val n${+p.nivel}" style="--c:${color(p.color)}">${numero(p)}</span><div><b>${esc(p.categoria)}</b><small>${esc(p.indice)} por ${NOMBRE[p.max]}, ${hora(p.hora - 3600)} a ${hora(p.hora)}</small></div></div>` : p.enLinea ? '<p class="gris">Aún no hay una hora completa para calcular el índice.</p>' : ''}
  ${p.calibrar?.length ? `<p class="nota">Conviene calibrar ${p.calibrar.map(k => NOMBRE[k]).join(' y ')}: el valor puede salir alto.</p>` : ''}
  ${i ? `<dl>${[...p.valores].sort((a, b) => (b.k === p.max) - (a.k === p.max)).map(q => `<div style="--c:${color(q.color)}"><i></i><dt>${NOMBRE[q.k]}<small>${esc(q.ventana)}</small></dt><dd>${miles(q.v)} <small>${unidad(q.k)}</small></dd></div>`).join('')}</dl>` : ''}
  ${p.enLinea ? `<div class="gr"><h4>${esc(p.indice)} de las últimas 24 horas</h4>${barras(p)}</div>` : ''}
  ${ext.length ? `<p class="ext">${ext.map(x => `<span>${x}</span>`).join('')}</p>` : ''}`;
  $('ficha').scrollTop = arriba; if (foco) $('ficha').querySelector('.x').focus({ preventScroll: true });
}
async function pideHistorial(p) {
  const v = est.hist.get(p.id); if (v && v !== 'error' && v.fin >= p.hora) return;
  let r; try { const q = await fetch(`/api/historial/${encodeURIComponent(p.id)}`); if (!q.ok) throw 0; r = await q.json() } catch { r = v && v !== 'error' ? v : 'error' }
  est.hist.set(p.id, r); if (est.sel === p.id) pintaFicha();
}
function abreFicha(id) {
  const p = est.puntos.get(id); if (!p) return;
  if (innerWidth < 821) abreLista(false);
  est.sel = id; $('ficha').hidden = false; $('ficha').scrollTop = 0; pintaFicha(); pintaMarcas();
  if (p.red === 'oficial' && p.enLinea) pideHistorial(p);
  history.replaceState(null, '', `?estacion=${encodeURIComponent(id)}`);
}
function cierraFicha() { if (!est.sel) return; est.sel = null; $('ficha').hidden = true; pintaMarcas(); history.replaceState(null, '', location.pathname) }
$('ficha').onclick = e => { if (e.target.closest('.x')) cierraFicha() };
addEventListener('keydown', e => { if (e.key === 'Escape') { cierraFicha(); abreLista(false) } });

/* ---------- controles ---------- */
function marcaCiudad(b) { for (const x of $('ciudades').children) x.classList.toggle('on', x === b) }
$('ciudades').onclick = e => { const b = e.target.closest('button'); if (!b) return; const [lon, lat, z] = b.dataset.c.split(',').map(Number); cierraFicha(); marcaCiudad(b); mapa?.flyTo({ center: [lon, lat], zoom: innerWidth < 821 ? z - .7 : z, duration: 1200 }) };
function capa(red, v) { est.ver[red] = v; document.querySelector(`[data-red="${red}"]`).setAttribute('aria-pressed', v); if (!v && est.puntos.get(est.sel)?.red === red) cierraFicha(); pintaMarcas() }
$('capas').onclick = e => { const b = e.target.closest('button'); if (b) capa(b.dataset.red, !est.ver[b.dataset.red]) };

/* ---------- datos ---------- */
let ultima = 0, pidiendo = false;
async function carga() {
  if (pidiendo) return; pidiendo = true;
  try {
    const r = await fetch('/api/red'); if (!r.ok) throw 0; const d = await r.json();
    // Si una de las dos redes no respondió, se queda lo último que se vio de ella.
    for (const red of ['smability', 'oficial']) if (d[red]) {
      const antes = new Map(est.puntos);
      for (const [id, p] of antes) if (p.red === red) est.puntos.delete(id);
      for (const p of d[red]) { const a = p.falla && antes.get(p.id); est.puntos.set(p.id, a ? { ...a, enLinea: p.enLinea, ultimo: p.ultimo, bateria: p.bateria } : p) }
    }
    ultima = Date.now(); if (mapa) avisa(!d.smability ? 'Los equipos Smability no respondieron. Se reintenta en un minuto.' : !d.oficial ? 'La red oficial no respondió. Se reintenta en un minuto.' : '');
  } catch { avisa(est.puntos.size ? 'No se pudo actualizar. Se reintenta en un minuto.' : 'No se pudieron cargar los datos. Se reintenta en un minuto.') }
  pidiendo = false; pintaMarcas(); pintaLista();
  if (est.sel) { pintaFicha(); const p = est.puntos.get(est.sel); if (p?.red === 'oficial' && p.enLinea) pideHistorial(p) }
}
setInterval(() => { if (!document.hidden) carga() }, REFRESCO);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - ultima > REFRESCO) carga() });
iniciaMapa();
const pedida = new URLSearchParams(location.search).get('estacion');
carga().then(() => { const p = est.puntos.get(pedida); if (p) { if (p.lat != null) { mapa?.jumpTo({ center: [p.lon, p.lat], zoom: 13 }); marcaCiudad(null) } abreFicha(p.id) } });
})();
