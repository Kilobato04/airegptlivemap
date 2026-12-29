(() => {
'use strict';
const $ = id => document.getElementById(id), REFRESCO = 60000;
const NOMBRE = { pm25: 'PM2.5', pm10: 'PM10', o3: 'O₃', no2: 'NO₂', so2: 'SO₂', co: 'CO', h2s: 'H₂S', nh3: 'NH₃', ch4: 'CH₄' }, unidad = k => k.startsWith('pm') ? 'µg/m³' : { nh3: 'ppm', ch4: '%' }[k] || 'ppb';
const ESCALA = [['#00E400', 'Buena', '0 a 50'], ['#FFFF00', 'Aceptable', '51 a 100'], ['#FF7E00', 'Mala', '101 a 150'], ['#FF0000', 'Muy mala', '151 a 200'], ['#8F3F97', 'Extremadamente mala', 'más de 200']];
const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, SIN = ic('M4 4l16 16M5 12a10 10 0 0 1 4-2.500M15 9.700a10 10 0 0 1 4 2.300M8.500 15.500a5 5 0 0 1 7 0M12 19v.1');
// Lo que llega de las APIs se escribe como texto, nunca como HTML.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), color = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#64748b';
const miles = v => Math.round(v).toLocaleString('es-MX'), CENTRO = 'America/Mexico_City', hora = (t, tz = CENTRO) => new Date(t * 1000).toLocaleTimeString('es-MX', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const hace = s => { s = Math.max(0, s); const f = (n, a, b) => `hace ${n} ${n === 1 ? a : b}`; return s < 90 ? 'hace un momento' : s < 5400 ? `hace ${Math.round(s / 60)} min` : s < 129600 ? `hace ${Math.round(s / 3600)} h` : f(Math.round(s / 86400), 'día', 'días') };
const ahora = () => Date.now() / 1000, conIndice = p => p.enLinea && p.nivel;
const CLIMA = { temperatura: ['Temperatura', '°C'], humedad: ['Humedad', '%'], viento: ['Viento', 'm/s'], lluvia: ['Lluvia', 'mm/h'], presion: ['Presión', 'hPa'], radiacion: ['Radiación solar', 'W/m²'] }, DECIMALES = { temperatura: 1, viento: 1, lluvia: 1, nh3: 1, ch4: 2 };
const conDecimales = (k, v) => DECIMALES[k] ? v.toFixed(DECIMALES[k]) : miles(v), grados = p => p.clima?.temperatura != null ? `${Math.round(p.clima.temperatura)}°` : '–';
// El AQI toma el PM2.5 con un decimal.
const cantidad = (p, k, v) => p?.indice === 'AQI' && k === 'pm25' ? v.toFixed(1) : conDecimales(k, v);
const numero = p => p.n == null ? '+200' : p.n;

const est = { puntos: new Map(), marcas: new Map(), ver: { smability: true, oficial: true }, soloOn: false, sitio: 'todos', cat: new Set(), lista: 'smability', busca: '', comp: null, sel: null, serie: 'indice', sobre: null, hist: new Map() };
let mapa = null;

// La misma barra de AireGPT.
$('leyenda').innerHTML = `<h2>Índice de calidad del aire</h2><ul>${ESCALA.map(([c, n, r], i) => `<li style="--c:${c}"><button data-cat="${i + 1}" aria-pressed="false" title="Ver solo ${n}, ${r}">${n.replace('Extremadamente mala', 'Extrema')}</button></li>`).join('')}</ul><div class="cor"><span>0</span><span>50</span><span>100</span><span>150</span><span>200</span><span>+</span></div><p id="pie"></p>`;
// El AQI tiene una categoría más (Peligrosa): en la barra va junto con la más alta.
const categoria = p => conIndice(p) ? Math.min(5, p.nivel) : 0;
// Lo que dejan ver los filtros. El seleccionado siempre se ve.
const enSitio = p => est.sitio === 'todos' || (est.sitio === 'interiores') === !!p.interior;
const pasa = p => (!est.soloOn || p.enLinea) && enSitio(p) && (!est.cat.size || est.cat.has(categoria(p)));
const visible = p => p.lat != null && (est.sel === p.id || est.ver[p.red] && pasa(p));
// Dónde se usa cada índice, según los equipos que lo reportan ahora. Uno fuera de las ciudades conocidas va con su nombre.
const lugares = x => [...new Set([...est.puntos.values()].filter(p => conIndice(p) && p.lat != null && p.indice === x).map(p => x === 'IAS' && p.lugar ? 'México' : esc(p.lugar.replace('Ciudad de ', '') || p.nombre)))].join(' y ');
function pintaEscala() {
  for (const b of $('leyenda').querySelectorAll('[data-cat]')) b.setAttribute('aria-pressed', est.cat.has(+b.dataset.cat));
  $('leyenda').classList.toggle('filtra', est.cat.size > 0);
  const n = [...est.puntos.values()].filter(p => p.lat != null && est.ver[p.red] && pasa(p)).length;
  const t = est.cat.size ? `${n} ${n === 1 ? 'estación' : 'estaciones'} en ${ESCALA.filter((_, i) => est.cat.has(i + 1)).map(e => e[1].replace('Extremadamente mala', 'Extrema')).join(' y ')} <button data-todas>Ver todas</button>` 
    : ['IAS', 'AQI'].map(x => [x, lugares(x)]).filter(([, l]) => l).map(([x, l]) => `${x} en ${l}`).join(', ');
  if ($('pie').innerHTML !== t) $('pie').innerHTML = t;
}
$('leyenda').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.cat) { const c = +b.dataset.cat; est.cat.has(c) ? est.cat.delete(c) : est.cat.add(c) } else est.cat.clear();
  if (est.cat.size === ESCALA.length) est.cat.clear();
  filtra();
};
function filtra() { pintaMarcas(); pintaLista(); pintaEscala() }

// Íconos de las fichas de AireGPT.
const GAS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="14" r="4.5"/><circle cx="17" cy="8" r="3"/><path d="M12 11.5l2.4-1.7"/></svg>', PARTICULAS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="8" r="2"/><circle cx="16" cy="6" r="1.3"/><circle cx="15" cy="14" r="2.6"/><circle cx="7" cy="17" r="1.3"/></svg>';
const TEMPERATURA = ic('M14 14.8V4.5a2.5 2.5 0 0 0-5 0v10.3a4.5 4.5 0 1 0 5 0z'), GOTA = ic('M12 3l5.7 5.7a8 8 0 1 1-11.4 0z'), PILA = ic('M4 8h13v8H4zM20 11v2'), TELEGRAM = ic('M21 4L2.5 11.3l6 2.2L18 7l-7.2 8 6.7 5zM8.500 13.500V20l3-3.600'), VIENTO = ic('M9.6 4.6A2 2 0 1 1 11 8H2m10.6 11.4A2 2 0 1 0 14 16H2m15.7-8.3A2.5 2.5 0 1 1 19.5 12H2'), LLUVIA = ic('M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9M16 14v6M8 14v6M12 16v6'), PRESION = ic('M4 17a9 9 0 1 1 16 0M12 14l4-5'), SOL = ic('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5');
const VENTANA = v => (/(\d+) h/.exec(v || '') || [])[0] || '';

// El arco del visor: un tramo por categoría, una marca en cada quiebre y el punto en el valor.
const ESC_AQI = [['#00E400', 0, 50], ['#FFFF00', 51, 100], ['#FF7E00', 101, 150], ['#FF0000', 151, 200], ['#8F3F97', 201, 300], ['#7E0023', 301, 500]];
function arco(p) {
  const E = p.indice === 'AQI' ? ESC_AQI : ESC_AQI.slice(0, 5), n = E.length, i = p.nivel - 1, r = 57;
  const xy = (f, q = r) => { const a = (135 + 270 * f) * Math.PI / 180; return `${(66 + q * Math.cos(a)).toFixed(2)} ${(66 + q * Math.sin(a)).toFixed(2)}` };
  const f = (i + (p.n == null ? .5 : Math.min(1, Math.max(0, (p.n - E[i][1]) / (E[i][2] - E[i][1]))))) / n, h = .043;
  const tramo = (a, b, c) => b - a > .002 ? `<path d="M${xy(a)}A${r} ${r} 0 0 1 ${xy(b)}" stroke="${c}"/>` : '';
  const t = E.map(([c], k) => tramo(k / n, Math.min((k + 1) / n, f - h), c) + tramo(Math.max(k / n, f + h), (k + 1) / n, c)).join('');
  const [x, y] = xy(f).split(' ');
  return `<svg class="arc" viewBox="0 0 132 132" role="img" aria-label="${esc(p.indice)} ${numero(p)}"><g stroke-width="5" stroke-linecap="butt">${t}</g><g stroke="#94a3b8" stroke-width="1.5">${E.slice(1).map((_, k) => `<path d="M${xy((k + 1) / n, r - 5)}L${xy((k + 1) / n, r - 9)}"/>`).join('')}</g><circle cx="${x}" cy="${y}" r="6.5" fill="${color(p.color)}" stroke="#fff" stroke-width="2.5"/><text class="n" x="66" y="75" text-anchor="middle">${numero(p)}</text><text class="s" x="66" y="94" text-anchor="middle">${esc(p.indice)}</text></svg>`;
}

/* ---------- mapa ---------- */
// El mismo estilo que map.airegpt.ai (rainappcdmx, public/js/app.js). Es de la cuenta kilobato: el token debe ser de esa cuenta.
const ESTILO = 'mapbox://styles/kilobato/cmkm0j41j009001rz6opkd82a', RESERVA = 'mapbox://styles/mapbox/dark-v11';
// Fondos del selector. «Sencillo» usa OpenFreeMap: mapa libre de OpenStreetMap, sin llave ni costo por uso.
const FONDOS = { detallado: ['Detallado', ESTILO], sencillo: ['Sencillo', 'fondo-sencillo.json'] };
let fondo = 'detallado', abierto = false, conMosaicos = false;
try { if (FONDOS[localStorage.getItem('fondo')]) fondo = localStorage.getItem('fondo') } catch { }
function ponFondo(k, guarda = true) {
  if (k === fondo) return;
  fondo = k; abierto = conMosaicos = false; mapa.setStyle(FONDOS[k][1], { diff: false }); pintaFondos();
  if (guarda) try { localStorage.setItem('fondo', k) } catch { }
}
function pintaFondos() { for (const b of document.querySelectorAll('[data-fondo]')) b.setAttribute('aria-checked', b.dataset.fondo === fondo) }
function abreFondos(v) { const m = $('fondos'); if (!m) return; m.hidden = !v; $('bfondo').setAttribute('aria-expanded', v) }
// Lo que muestran los marcadores: el índice o el clima medido en cada punto. Mismos colores que map.airegpt.ai (getTempColor y getHumidityColor).
const DATOS = {
  indice: { t: 'Índice del aire' },
  temperatura: { t: 'Temperatura', u: '°', tit: 'Temperatura, °C', m: [5, 10, 15, 20, 25, 30, 35], c: ['#1e3a8a', '#3b82f6', '#2dd4bf', '#facc15', '#f97316', '#ef4444', '#7f1d1d'], nota: 2 },
  humedad: { t: 'Humedad', u: '%', tit: 'Humedad relativa, %', m: [20, 40, 60, 80, 100], c: ['#fef08a', '#bae6fd', '#38bdf8', '#2563eb', '#1e3a8a'], nota: 10 }
};
let dato = 'indice';
// Diferencia de un equipo Smability con las estaciones oficiales más cercanas (hasta 3, a menos de 20 km) en la misma hora. Solo
// si pasa de `nota`: 2 °C o 10 puntos de humedad.
function difiere(p, k) {
  if (p.red !== 'smability' || !p.enLinea || !p.hora || p[k] == null || p.lat == null) return null;
  const L = [...est.puntos.values()].filter(q => q.red === 'oficial' && q.enLinea && q.hora === p.hora && q[k] != null).map(q => ({ v: Number(q[k]), d: km(p, q) })).filter(q => q.d < 20).sort((a, b) => a.d - b.d).slice(0, 3);
  if (!L.length) return null;
  const ref = L.reduce((a, q) => a + q.v, 0) / L.length, d = Number(p[k]) - ref; return Math.abs(d) >= DATOS[k].nota ? { d, ref, n: L.length } : null;
}
const textoDif = (k, x) => `${k === 'temperatura' ? `${Math.abs(x.d).toFixed(1)} °C` : `${Math.round(Math.abs(x.d))} puntos`} ${x.d > 0 ? 'más' : 'menos'}`;
function notaDif(p) {
  const T = ['temperatura', 'humedad'].map(k => [k, difiere(p, k)]).filter(([, x]) => x); if (!T.length && !p.interior) return '';
  const n = Math.max(...T.map(([, x]) => x.n));
  // Lo dicen sus datos (marcaInteriores, en equipos.mjs): si el equipo se muda, la nota cambia sola.
  if (p.interior) { const I = p.interior; return `<p class="nota"><b>En interiores.</b> Su aire casi no sigue los cambios de la calle: en 24 h varió ${I.temperatura.toFixed(0)} °C y ${I.humedad.toFixed(0)} puntos de humedad; los otros equipos de ${esc(p.lugar)}, ${I.otros[0].toFixed(0)} °C y ${I.otros[1].toFixed(0)} puntos.${T.length ? ` Ahora marca ${T.map(([k, x]) => `${textoDif(k, x)} de ${k}`).join(' y ')} que la red oficial cercana.` : ''}</p>` }
  return `<p class="nota">Marca ${T.map(([k, x]) => `${textoDif(k, x)} de ${k}`).join(' y ')} que ${n === 1 ? 'la estación oficial más cercana' : `el promedio de las ${n} estaciones oficiales más cercanas`} en la misma hora. Puede no ser la del aire exterior.</p>`;
}
const valorDe = p => { const v = p.enLinea && dato !== 'indice' ? p.clima ? p.clima[dato] : p[dato] : null; return v == null ? null : Number(v) };
function tono(v) {
  const { m, c } = DATOS[dato], x = Math.max(m[0], Math.min(m.at(-1), v)), i = Math.min(m.length - 2, Math.max(0, m.findLastIndex(q => q <= x))), f = (x - m[i]) / (m[i + 1] - m[i]);
  const k = [1, 3, 5].map(j => { const [a, b] = [c[i], c[i + 1]].map(h => parseInt(h.slice(j, j + 2), 16)); return Math.round(a + (b - a) * f) });
  return { fondo: `rgb(${k})`, claro: k[0] * .299 + k[1] * .587 + k[2] * .114 > 140 };
}
function ponDato(k) {
  dato = k; est.cat.clear(); for (const b of document.querySelectorAll('[data-dato]')) b.setAttribute('aria-checked', b.dataset.dato === k);
  filtra(); pintaClima();
}
function pintaClima() {
  const D = DATOS[dato], e = $('leyclima'); $('leyenda').hidden = !!D.m; e.hidden = !D.m; if (!D.m) return;
  const L = [...est.puntos.values()].filter(p => p.lat != null && est.ver[p.red] && valorDe(p) != null), n = L.length, dif = L.some(p => difiere(p, dato));
  e.innerHTML = `<h2>${D.tit}</h2><div class="esc" style="background:linear-gradient(90deg,${D.c})"></div><div class="cor">${D.m.map(m => `<span>${m}</span>`).join('')}</div><p>${n ? `${n} ${n === 1 ? 'estación' : 'estaciones'}${dif ? ' · <i class="avi"></i>Difiere de la red oficial cercana' : ''}` : 'Sin lecturas por ahora'}</p>`;
}
// Capa de viento: la miden las estaciones oficiales. Su código se baja la primera vez que se enciende.
// «Animado» estima el viento entre estaciones; «Flechas» muestra solo el de cada una.
let vientoOn = false, capaViento = null, flechas = null, vista = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'flechas' : 'animado';
const conViento = () => { const L = [...est.puntos.values()].filter(p => p.red === 'oficial' && p.viento && p.lat != null), h = Math.max(...L.map(p => p.viento.hora)); return L.filter(p => p.viento.hora === h && ahora() - h < 3 * 3600) };
// WS_900 mide el viento entre edificios: va en las flechas, donde nada se estima, pero no en el campo animado.
const vientoPropio = () => [...est.puntos.values()].filter(p => p.vientoReciente && p.enLinea && p.lat != null);
// Cada flecha sigue a su marcador, que puede estar recorrido, y se oculta con él.
function acomodaFlechas() { for (const m of flechas?.marcas || []) { const p = est.puntos.get(m.estacion), k = est.marcas.get(m.estacion); if (k) m.setOffset(k.getOffset()); m.getElement().hidden = !p || !visible(p) } }
function ponViento(v) {
  vientoOn = v; document.querySelector('[data-viento]')?.setAttribute('aria-pressed', v);
  if (v && !window.CAPAVIENTO) { const s = document.createElement('script'); s.src = 'viento.js'; s.onload = pintaViento; s.onerror = () => { s.remove(); ponViento(false); avisa('No se pudo cargar la capa de viento.'); setTimeout(() => avisa(''), 4000) }; document.head.append(s) }
  pintaViento();
}
function pintaViento() {
  const L = vientoOn && window.CAPAVIENTO ? conViento() : [], e = $('leyviento'); document.body.classList.toggle('viento', vientoOn && !!window.CAPAVIENTO); e.hidden = !vientoOn || !window.CAPAVIENTO;
  if (!L.length) { capaViento?.quitar(); flechas?.quitar(); if (!e.hidden) { e.dataset.t = ''; e.textContent = 'Sin lecturas de viento por ahora' } return }
  capaViento ??= new CAPAVIENTO.Capa(mapa); flechas ??= new CAPAVIENTO.Flechas(mapa);
  const [pon, saca] = vista === 'flechas' ? [flechas, capaViento] : [capaViento, flechas]; saca.quitar();
  const propias = vista === 'flechas' ? vientoPropio() : [];
  pon.mostrar([...L.map(p => ({ id: p.id, lat: p.lat, lon: p.lon, ...p.viento })), ...propias.map(p => ({ id: p.id, lat: p.lat, lon: p.lon, v: p.vientoReciente.v, d: p.vientoReciente.d, sinOrientar: p.sinOrientar }))]); acomodaFlechas();
  const h = L[0].viento.hora, t = `<div class="vis"><small>${hora(h - 3600)} a ${hora(h)}<br>${L.length} ${propias.length ? `oficiales y ${propias.map(p => esc(p.nombre)).join(', ')}` : 'estaciones'}</small><span role="group" aria-label="Forma de ver el viento">${[['animado', 'Animado'], ['flechas', 'Flechas']].map(([k, n]) => `<button type="button" data-vista="${k}" aria-pressed="${k === vista}">${n}</button>`).join('')}</span></div><ul><li>Viento</li>${CAPAVIENTO.RANGOS.map(([t, c]) => `<li><i style="--c:${c}"></i>${t}</li>`).join('')}<li>m/s</li></ul>`;
  if (e.dataset.t !== t) { const f = document.activeElement?.dataset?.vista; e.innerHTML = e.dataset.t = t; if (f) e.querySelector(`[data-vista=${f}]`).focus() }
}
$('leyviento').onclick = e => { const b = e.target.closest('[data-vista]'); if (b && b.dataset.vista !== vista) { vista = b.dataset.vista; pintaViento() } };
// Relieve: sombras de las montañas, con la elevación de Mapbox. Va debajo de las calles y se vuelve a poner al cambiar de fondo.
let relieveOn = false;
const RELIEVE = { type: 'raster-dem', url: 'mapbox://mapbox.mapbox-terrain-dem-v1', tileSize: 512, maxzoom: 14 };
function ponRelieve(v) { relieveOn = v; document.querySelector('[data-relieve]')?.setAttribute('aria-pressed', v); pintaRelieve() }
function pintaRelieve() {
  if (!mapa || !abierto) return; // si el fondo aún carga, lo pone style.load
  if (!relieveOn) { if (mapa.getLayer('relieve')) mapa.setLayoutProperty('relieve', 'visibility', 'none'); return }
  if (mapa.getLayer('relieve')) return mapa.setLayoutProperty('relieve', 'visibility', 'visible');
  if (!mapa.getSource('elevacion')) mapa.addSource('elevacion', RELIEVE);
  const E = mapa.getStyle(), L = E.layers || [], calle = L.find(l => l.type === 'line' && /road|street|tunnel|bridge|highway|transport|calle|via/i.test(`${l.id} ${l['source-layer'] || ''}`)) || L.find(l => l.type === 'symbol');
  mapa.addLayer({ id: 'relieve', type: 'hillshade', source: 'elevacion', ...(E.imports?.length && !calle && { slot: 'bottom' }), paint: { 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 9, .55, 14, .3], 'hillshade-shadow-color': '#5b5348', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#7a6f60' } }, calle?.id);
}
const selectorFondo = {
  onAdd() {
    const d = document.createElement('div'); d.className = 'mapboxgl-ctrl mapboxgl-ctrl-group fon';
    d.innerHTML = `<button id="bfondo" type="button" title="Fondo y capas" aria-label="Fondo y capas" aria-expanded="false" aria-controls="fondos">${ic('M12 3l9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5')}</button><div id="fondos" hidden><div><small>Fondo</small><div role="radiogroup" aria-label="Fondo del mapa">${Object.entries(FONDOS).map(([k, [n]]) => `<button type="button" role="radio" data-fondo="${k}"><i></i>${n}</button>`).join('')}</div></div><div class="es"><small>Estaciones</small><div role="radiogroup" aria-label="Dato de las estaciones">${Object.entries(DATOS).map(([k, d]) => `<button type="button" role="radio" data-dato="${k}" aria-checked="${k === dato}"><i></i>${d.t}</button>`).join('')}</div></div><div><small>Capas</small><button type="button" data-viento aria-pressed="false"><i></i>Viento</button><button type="button" data-relieve aria-pressed="false"><i></i>Relieve</button></div><div class="red"><small>Redes</small><button type="button" data-red="smability" aria-pressed="true"><i></i>Smability</button><button type="button" data-red="oficial" aria-pressed="true"><i></i>Red oficial</button><button type="button" data-linea aria-pressed="false"><i></i>Solo en línea</button></div><div class="sitio"><small>Dónde están</small><div role="radiogroup" aria-label="Dónde están los equipos">${['todos', 'exteriores', 'interiores'].map(k => `<button type="button" role="radio" data-sitio="${k}" aria-checked="${k === est.sitio}"><i></i>${k[0].toUpperCase()}${k.slice(1)}</button>`).join('')}</div></div></div>`;
    d.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.red || 'linea' in b.dataset) filtro(b); else if (b.dataset.sitio) { est.sitio = b.dataset.sitio; for (const x of document.querySelectorAll('[data-sitio]')) x.setAttribute('aria-checked', x === b); marcaFiltro(); filtra() } else if ('relieve' in b.dataset) { ponRelieve(!relieveOn); abreFondos(false) } else if ('viento' in b.dataset) { ponViento(!vientoOn); abreFondos(false) } else if (b.dataset.dato) { ponDato(b.dataset.dato); abreFondos(false) } else if (b.dataset.fondo) { ponFondo(b.dataset.fondo); abreFondos(false) } else abreFondos($('fondos').hidden) };
    return this.d = d;
  }, onRemove() { this.d.remove() }
};
function iniciaMapa() {
  const token = (window.RED_CONFIG || {}).mapboxToken;
  if (!window.mapboxgl || !token) return avisa(token ? 'No se pudo cargar el mapa. Revisa tu conexión.' : 'Falta configurar el token de Mapbox.');
  mapboxgl.accessToken = token;
  const [lon, lat, zoom] = document.querySelector('#ciudades .on').dataset.c.split(',').map(Number);
  try { mapa = new mapboxgl.Map({ container: 'mapa', style: FONDOS[fondo][1], center: [lon, lat], zoom: innerWidth < 821 ? zoom - .7 : zoom, attributionControl: false, dragRotate: false, pitchWithRotate: false }) }
  catch (e) { return avisa('Este navegador no puede mostrar el mapa. La lista de equipos sí funciona.') }
  // Si el token no puede leer el estilo propio, entra el oscuro de Mapbox en vez de quedar vacío.
  mapa.on('style.load', () => { abierto = true; if (relieveOn) pintaRelieve() });
  mapa.on('data', e => { if (e.sourceId === 'ofm' && e.tile?.state === 'loaded') conMosaicos = true });
  mapa.on('error', e => {
    if (fondo === 'sencillo') { if (!conMosaicos && (e.sourceId === 'ofm' || !abierto)) { ponFondo('detallado', false); avisa('El fondo sencillo no respondió. Se puso el detallado.'); setTimeout(() => avisa(''), 5000) } }
    else if (!abierto && [401, 403, 404].includes(e.error?.status)) { abierto = true; console.warn('Estilo propio no disponible', e.error.status); mapa.setStyle(RESERVA) }
  });
  mapa.touchZoomRotate.disableRotation();
  mapa.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');
  mapa.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'bottom-right');
  mapa.addControl(new mapboxgl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'bottom-right');
  mapa.addControl(selectorFondo, 'bottom-right'); pintaFondos();
  mapa.on('movestart', () => pista(null)); mapa.on('zoomend', separa); mapa.on('resize', separa);
  mapa.on('click', () => { abreFondos(false); cierraFicha(); abreLista(false) });
}
function avisa(t) { $('aviso').textContent = t || ''; $('aviso').hidden = !t }

function pintaMarcas() {
  if (!mapa) return;
  for (const [id, m] of est.marcas) if (est.puntos.get(id)?.lat == null) { m.remove(); est.marcas.delete(id) }
  for (const p of est.puntos.values()) {
    if (p.lat == null) continue;
    let m = est.marcas.get(p.id);
    if (!m) {
      const b = document.createElement('button'); b.type = 'button';
      b.onclick = e => { e.stopPropagation(); pista(null); abreFicha(p.id) };
      b.onpointerenter = e => { if (e.pointerType === 'mouse') pista(p.id) }; b.onpointerleave = () => pista(null);
      m = new mapboxgl.Marker({ element: b }).setLngLat([p.lon, p.lat]).addTo(mapa); est.marcas.set(p.id, m);
    }
    m.setLngLat([p.lon, p.lat]);
    const b = m.getElement(), v = valorDe(p), i = dato === 'indice' && conIndice(p), clima = dato === 'indice' && p.clima, pon = { mk: 1, s: p.red === 'smability', o: p.red === 'oficial', off: !i && !clima && v == null, cl: !!clima, dat: v != null, dif: v != null && !!difiere(p, dato), osc: v != null && !tono(v).claro, sel: est.sel === p.id };
    for (let n = 1; n < 7; n++) pon['n' + n] = i && p.nivel === n;
    // Mapbox pone sus propias clases en el elemento: solo se tocan las nuestras.
    for (const [c, v] of Object.entries(pon)) b.classList.toggle(c, !!v);
    b.style.setProperty('--c', v != null ? tono(v).fondo : color(p.color)); b.hidden = !visible(p);
    b.innerHTML = v != null ? Math.round(v) + DATOS[dato].u : i ? numero(p) : clima ? grados(p) : p.enLinea ? '–' : SIN;
    b.setAttribute('aria-label', `${p.nombre}: ${v != null ? `${DATOS[dato].t} ${Math.round(v)}${DATOS[dato].u}` : dato !== 'indice' && p.enLinea ? `sin ${DATOS[dato].t.toLowerCase()}` : i ? `${p.indice} ${numero(p)}, ${p.categoria}` : p.clima ? `clima, ${grados(p)}` : p.enLinea ? 'sin índice' : 'sin señal'}`);
  }
  separa();
}
// Equipos muy juntos se taparían: cada uno se dibuja en el hueco libre más cercano a su lugar. Al acercar el mapa regresa a su posición exacta.
// Los que están en línea se acomodan primero y solo entre ellos; los apagados tampoco quedan debajo de la red oficial.
// Acercamiento desde el que los puntos muestran su número; antes son solo color. El seleccionado siempre lo muestra.
const NUMERO = 11;
function separa() {
  if (!mapa) return;
  const z = mapa.getZoom();
  document.body.classList.toggle('lejos', z < 9.6 && dato !== 'indice'); // de lejos, los números del viento taparían los del clima
  for (const p of est.puntos.values()) est.marcas.get(p.id)?.getElement().classList.toggle('pto', z < NUMERO && est.sel !== p.id && valorDe(p) == null);
  const L = [...est.puntos.values()].filter(p => est.marcas.has(p.id) && visible(p)), puestos = [];
  const lugar = p => { const q = mapa.project([p.lon, p.lat]); return { x: q.x, y: q.y, r: est.marcas.get(p.id).getElement().offsetWidth / 2 + (p.red === 'oficial' ? 0 : 2) } };
  const pon = (p, otros) => {
    const q = lugar(p), libre = (x, y) => otros.every(o => Math.hypot(o.x - x, o.y - y) >= o.r + q.r + 1);
    let d = [0, 0];
    busca: for (let r = 0; r <= 96; r += 6) for (let a = 0; a < (r ? 16 : 1); a++) { const x = r * Math.cos(a * Math.PI / 8), y = r * Math.sin(a * Math.PI / 8); if (libre(q.x + x, q.y + y)) { d = [x, y]; break busca } }
    puestos.push({ x: q.x + d[0], y: q.y + d[1], r: q.r }); est.marcas.get(p.id).setOffset(d);
  };
  const propios = L.filter(p => p.red === 'smability').sort((a, b) => a.id.localeCompare(b.id));
  const O = L.filter(p => p.red === 'oficial'), oficiales = O.map(lugar), conDato = O.filter(p => valorDe(p) != null).map(lugar);
  // Con temperatura o humedad todos llevan número: los propios tampoco tapan a los oficiales que traen dato.
  for (const p of propios.filter(p => p.enLinea)) pon(p, [...puestos, ...conDato]);
  for (const p of propios.filter(p => !p.enLinea)) pon(p, [...puestos, ...oficiales]);
  acomodaFlechas();
}

// Resumen al pasar el ratón. En pantallas táctiles no aparece: tocar abre la ficha.
function pista(id) {
  const p = id && est.puntos.get(id), e = $('pista'); if (!p) { e.hidden = true; return }
  const v = valorDe(p), i = conIndice(p), t = v != null ? [`<b class="pv" style="--c:${tono(v).fondo}"></b>${DATOS[dato].t} ${v.toFixed(dato === 'temperatura' ? 1 : 0)} ${CLIMA[dato][1]}`, p.clima ? hace(ahora() - p.ultimo).replace('hace', 'Dato de hace') : `${hora(p.hora - 3600, p.tz)} a ${hora(p.hora, p.tz)}${difiere(p, dato) ? `<br>${textoDif(dato, difiere(p, dato))} que la red oficial cercana` : ''}`] : dato !== 'indice' && p.enLinea ? [`No reporta ${DATOS[dato].t.toLowerCase()}`, ''] : i ? [`<b class="pv" style="--c:${color(p.color)}"></b>${esc(p.indice)} ${numero(p)}, ${esc(p.categoria)}`, `${hora(p.hora - 3600, p.tz)} a ${hora(p.hora, p.tz)}`]
    : p.clima ? [`${grados(p)}C, clima`, hace(ahora() - p.ultimo).replace('hace', 'Dato de hace')] : p.enLinea ? ['En línea', 'Sin horas completas'] : ['Sin señal', `Último dato ${hace(ahora() - p.ultimo)}`];
  e.innerHTML = `<strong>${esc(p.nombre)}</strong><span>${t[0]}</span><small>${t[1]}</small>`; e.hidden = false;
  const q = est.marcas.get(id).getElement().getBoundingClientRect(), w = e.offsetWidth, h = e.offsetHeight, x = Math.max(8, Math.min(innerWidth - w - 8, q.x + q.width / 2 - w / 2)), arriba = q.y - h - 10;
  e.style.transform = `translate(${Math.round(x)}px,${Math.round(arriba > 64 ? arriba : q.bottom + 10)}px)`;
}

/* ---------- lista de equipos ---------- */
const RECIENTE = 86400; // un equipo que se apagó en las últimas 24 h va primero, como aviso
const cayo = p => !p.enLinea && !p.falla && p.lat != null && ahora() - p.ultimo < RECIENTE;
const plano = t => String(t || '').normalize('NFD').replace(/[\p{M}\s_-]+/gu, '').toLowerCase();
function pintaLista() {
  // Sin coordenadas en la API no hay dónde dibujarlo: va en la nota, y pasa solo al mapa y a la lista en cuanto la API las traiga.
  const de = red => [...est.puntos.values()].filter(p => p.red === red), T = de('smability'), L = T.filter(p => p.lat != null), sin = T.filter(p => p.lat == null), on = L.filter(p => p.enLinea), off = L.filter(p => !p.enLinea).sort((a, b) => b.ultimo - a.ultimo);
  const it = p => `<button class="it" data-id="${esc(p.id)}">${conIndice(p) ? `<i class="val n${+p.nivel}" style="--c:${color(p.color)};font-style:normal">${numero(p)}</i>` : `<i class="val ${p.clima ? 'cl' : 'off'}" style="font-style:normal">${p.clima ? grados(p) : p.enLinea ? '–' : SIN}</i>`}<span><b>${esc(p.nombre)}${p.legacy ? '<em class="lg">Legacy</em>' : ''}${p.interior ? '<em class="lg">Interiores</em>' : ''}</b><small>${esc([p.red === 'oficial' ? '' : p.lugar || (p.falla ? 'No respondió' : ''), p.enLinea ? p.categoria && p.red === 'oficial' ? `${p.categoria} · Por ${NOMBRE[p.max]}` : p.categoria || (p.clima ? 'Clima' : p.falla ? 'se reintenta en un minuto' : 'Sin horas completas') : `último dato ${cayo(p) ? `a las ${hora(p.ultimo, p.tz)}, ` : ''}${hace(ahora() - p.ultimo)}`].filter(Boolean).join(' · '))}</small></span></button>`;
  // Red oficial: primero la que marca el índice más alto; sin número es Extremadamente mala.
  const O = de('oficial'), oOn = O.filter(p => p.enLinea).sort((a, b) => (b.n ?? 999) - (a.n ?? 999) || a.nombre.localeCompare(b.nombre)), oOff = O.filter(p => !p.enLinea).sort((a, b) => b.ultimo - a.ultimo);
  // El resumen suma las dos redes; cada pestaña lleva su propia cuenta.
  const nuevos = [...off, ...oOff].filter(cayo).length;
  $('cuenta').innerHTML = L.length + O.length ? `<i class="pt on"></i><span>${on.length + oOn.length}<span class="pal"> en línea</span></span><i class="pt${nuevos ? ' av' : ''}"></i><span>${off.length + oOff.length}<span class="pal"> sin señal</span></span>` : 'Sin datos';
  $('bred').setAttribute('aria-label', `${on.length + oOn.length} en línea, ${off.length + oOff.length} sin señal. Ver la lista`);
  $('bred').title = nuevos ? `${nuevos} ${nuevos === 1 ? 'se apagó' : 'se apagaron'} en las últimas 24 h` : '';
  for (const [red, t, n] of [['smability', 'Smability', T.length], ['oficial', 'Red oficial', O.length]]) { const b = $('lista').querySelector(`[data-lista=${red}]`); b.innerHTML = `${t}<small>${n}</small>`; b.setAttribute('aria-pressed', !est.busca && est.lista === red) }
  const g = (t, a) => a.length ? `<h2>${t} (${a.length})</h2>${a.map(it).join('')}` : '', foco = document.activeElement?.closest?.('#filas .it')?.dataset.id;
  const caidos = a => { const c = a.filter(p => cayo(p) && enSitio(p)); return c.length ? `<div class="caidos"><h2>Se apagaron en las últimas 24 h (${c.length})</h2>${c.map(it).join('')}</div>` : '' };
  const ubicar = a => a.length ? `<div class="ubicar"><h2>Por ubicar (${a.length})</h2><ul>${a.map(p => `<li><i class="pt${p.enLinea ? ' on' : ''}"></i><b>${esc(p.nombre)}</b><span>${p.enLinea ? 'en línea' : p.falla ? 'no respondió' : `último dato ${hace(ahora() - p.ultimo)}`}</span></li>`).join('')}</ul><p>Aparecerán en el mapa en cuanto la API traiga sus coordenadas.</p></div>` : '';
  const red = (on, off, sin) => caidos(off) + g('En línea', on.filter(pasa)) + g('Sin señal', off.filter(p => pasa(p) && !cayo(p))) + (est.soloOn || est.cat.size || est.sitio !== 'todos' ? '' : ubicar(sin));
  let h;
  if (est.busca) { // busca en las dos redes, sin importar los filtros
    const q = plano(est.busca), a = [...on, ...oOn, ...off, ...oOff, ...sin].filter(p => [p.nombre, p.id, p.lugar].some(t => plano(t).includes(q)));
    h = g('Resultados', a.filter(p => p.lat != null)) + ubicar(a.filter(p => p.lat == null)) || '<p class="gris">Ninguna estación coincide con la búsqueda.</p>';
  } else {
    const of = est.lista === 'oficial';
    h = (of ? red(oOn, oOff, []) : red(on, off, sin)) || `<p class="gris">${(of ? O : T).length ? 'Ninguna estación con este filtro.' : of ? 'No se pudo cargar la red oficial.' : 'No se pudo cargar la lista de equipos.'}</p>`;
  }
  $('filas').innerHTML = h;
  if (foco) $('filas').querySelector(`[data-id="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
}
$('busca').oninput = e => { est.busca = plano(e.target.value) && e.target.value; pintaLista(); $('lista').scrollTop = 0 };
function abreLista(v) { $('lista').hidden = !v; $('bred').setAttribute('aria-expanded', v) }
$('bred').onclick = () => { const v = $('lista').hidden; if (v) cierraFicha(); abreLista(v) };
$('lista').onclick = e => {
  const t = e.target.closest('[data-lista]'); if (t) { est.lista = t.dataset.lista; est.busca = $('busca').value = ''; pintaLista(); $('lista').scrollTop = 0; return }
  const b = e.target.closest('.it'), p = b && est.puntos.get(b.dataset.id); if (!p || p.lat == null) return;
  if (!est.ver[p.red]) capa(p.red, true);
  mapa?.easeTo({ center: [p.lon, p.lat], zoom: Math.max(mapa.getZoom(), 13), offset: innerWidth < 821 ? [0, -innerHeight * .22] : [0, 0] }); marcaCiudad(null);
  if (innerWidth < 821) abreLista(false);
  abreFicha(p.id);
};

/* ---------- rosa de los vientos ---------- */
const RUMBO = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'], VIENTOS = [['0.5 a 1', '#7c3f06'], ['1 a 2', '#b45f06'], ['2 a 4', '#ee9b3a'], ['más de 4', '#fde0b0']];
function rosa(p) {
  const r = est.hist.get(p.id)?.rosa; if (!r) return '';
  const R0 = 30, R1 = 118, T = r.rumbos.map(a => a.reduce((x, y) => x + y, 0)), mx = Math.max(1, ...T), pc = n => Math.round(n / (r.medibles || 1) * 100), i0 = T.indexOf(mx), w = r.reciente, u = v => v.toFixed(1);
  const P = (x, g) => { const a = g * Math.PI / 180; return `${(150 + x * Math.sin(a)).toFixed(1)} ${(150 - x * Math.cos(a)).toFixed(1)}` };
  let s = [.5, 1].map(f => `<circle cx="150" cy="150" r="${R0 + f * (R1 - R0)}" class="aro"/>`).join('');
  r.rumbos.forEach((a, i) => { let c = 0, g = i * 22.5; a.forEach((n, j) => { if (!n) return; const x = R0 + c / mx * (R1 - R0), y = R0 + (c += n) / mx * (R1 - R0); s += `<path d="M${P(x, g - 9.6)}L${P(y, g - 9.6)}A${y} ${y} 0 0 1 ${P(y, g + 9.6)}L${P(x, g + 9.6)}A${x} ${x} 0 0 0 ${P(x, g - 9.6)}Z" fill="${VIENTOS[j][1]}"><title>Del ${RUMBO[i]}: ${pc(T[i])} % del tiempo con viento</title></path>` }) });
  s += [['N', 0], ['E', 90], ['S', 180], ['O', 270]].map(([t, g]) => { const [x, y] = P(134, g).split(' '); return `<text x="${x}" y="${+y + 5}">${t}</text>` }).join('');
  if (r.medibles) s += `<text class="pc" x="${P(R1, 45).split(' ')[0]}" y="${+P(R1, 45).split(' ')[1] - 6}">${pc(mx)} %</text>`;
  if (w?.d != null) s += `<path class="fle" transform="translate(150 150) rotate(${(w.d + 180).toFixed(0)})" d="M0 -30V-70M-9 -60L0 -71L9 -60"/>`;
  s += `<circle cx="150" cy="150" r="25" class="cen"/><text class="v" x="150" y="${!w || w.calma ? 155 : 151}">${!w ? '–' : w.calma ? 'Calma' : u(w.v)}</text>${w && !w.calma ? '<text class="ms" x="150" y="164">m/s</text>' : ''}`;
  const dom = r.medibles ? `Vino más seguido del ${RUMBO[i0]} (${pc(mx)} % del viento medible)` : 'No hubo viento medible';
  return `<div class="rosa"><h4>Rosa de los vientos, últimas ${r.horas} horas</h4><svg viewBox="0 0 300 300" role="img" aria-label="${dom}">${s}</svg><ul>${VIENTOS.map(([t, c]) => `<li><i style="--c:${c}"></i>${t}</li>`).join('')}<li>m/s</li></ul>
  ${p.sinOrientar ? `<p class="nota">Sin orientar al norte${p.brujula != null ? `: la brújula del equipo marca ${Math.round(p.brujula)}° y debería marcar cerca de 0°` : ''}. Estos rumbos son provisionales; la velocidad sí es la medida.</p>` : ''}<p>${dom}. En calma, menos de 0.5 m/s, el ${100 - Math.round(r.medibles / r.lecturas * 100)} % del tiempo. Promedio ${u(r.media)} m/s, máxima ${u(r.maxima)} m/s.</p><p class="vent">Cada pétalo apunta hacia el lado de donde viene el viento.${w ? ' Al centro, la velocidad promedio de los últimos 30 minutos.' : ''}${w?.d != null ? ' La flecha indica hacia dónde sopló en ese lapso.' : w?.variable ? ' En ese lapso la dirección cambió mucho.' : ''}</p></div>`;
}

/* ---------- ficha ---------- */
// Historial por hora: una serie a la vez, con su valor al tocar o recorrer las barras.
const SERIES = { indice: '', pm25: 'PM2.5', pm10: 'PM10', o3: 'O₃', no2: 'NO₂', so2: 'SO₂', co: 'CO', h2s: 'H₂S', nh3: 'NH₃', ch4: 'CH₄', temperatura: 'Temp.', humedad: 'Humedad', viento: 'Viento', lluvia: 'Lluvia', presion: 'Presión', radiacion: 'Radiación' };
const uni = k => k === 'indice' ? '' : CLIMA[k]?.[1] || unidad(k);
const cifra = (k, q) => k === 'indice' ? numero({ n: q[0] }) : cantidad(est.puntos.get(est.sel), k, q[0]);
const dia = (t, tz = CENTRO) => new Date(t * 1000).toLocaleDateString('es-MX', { timeZone: tz, weekday: 'short', day: 'numeric' });
function serieActual() { const H = est.hist.get(est.sel), S = H && H.series; return S && { H, k: S[est.serie] ? est.serie : S.indice ? 'indice' : Object.keys(SERIES).find(x => S[x]), S } }
// Comparación: la misma variable de otra estación en línea, hora por hora, sobre la misma gráfica.
const km = (a, b) => { const R = Math.PI / 180, x = Math.sin((b.lat - a.lat) * R / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin((b.lon - a.lon) * R / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)) };
const comparables = p => p.lat == null ? [] : [...est.puntos.values()].filter(q => q.id !== p.id && q.enLinea && q.lat != null && (p.clima || q.clima || q.indice === p.indice)).map(q => ({ q, d: km(p, q) })).filter(x => x.d <= 100).sort((a, b) => a.d - b.d);
function comparada(H, k, n) { // sus valores en las mismas horas que las barras
  const C = est.comp && est.hist.get(est.comp), W = C?.series?.[k]; if (!W) return null;
  const v = Array.from({ length: n }, (_, i) => W[W.length - 1 - (C.fin - (H.fin - (n - 1 - i) * 3600)) / 3600] || null);
  return v.some(Boolean) ? v : null;
}
function selector(p) {
  const L = comparables(p); if (!L.length) return '';
  const g = (t, red) => { const a = L.filter(x => x.q.red === red); return a.length ? `<optgroup label="${t}">${a.map(({ q, d }) => `<option value="${esc(q.id)}"${q.id === est.comp ? ' selected' : ''}>${esc(q.nombre)}, a ${d < 10 ? d.toFixed(1) : Math.round(d)} km</option>`).join('')}</optgroup>` : '' };
  const O = g('Red oficial', 'oficial'), S = g('Smability', 'smability');
  return `<label class="cmp${est.comp ? ' on' : ''}">${ic('M4 17l5-6 4 3 7-8M4 21h16')}<select id="comp" aria-label="Comparar con otra estación"><option value="">${est.comp ? 'Quitar comparación' : 'Comparar con otra estación'}</option>${p.red === 'smability' ? O + S : S + O}</select></label>`;
}
function topeDe(v) { // siguiente número redondo para el eje
  const m = Math.max(...v, 1), e = 10 ** Math.floor(Math.log10(m)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map(x => x * e).find(x => x >= m);
}
function lectura() {
  const a = serieActual(); if (!a) return; const { H, k, S } = a, V = S[k], ult = V ? V.findLastIndex(Boolean) : -1; if (!V) return;
  const i = est.sobre != null && est.sobre < V.length ? est.sobre : ult, q = V[i], t = H.fin - (V.length - 1 - i) * 3600, z = est.puntos.get(est.sel).tz;
  if (V) $('lec').innerHTML = `<b>${q ? `${cifra(k, q)} <small>${uni(k) || esc(est.puntos.get(est.sel).indice)}</small>` : 'Sin dato'}</b><span>${dia(t - 3600, z)}, ${hora(t - 3600, z)} a ${hora(t, z)}</span>`;
  const W = comparada(H, k, V.length), e = $('cmpl');
  if (e && W) {
    const p = est.puntos.get(est.sel), c = est.puntos.get(est.comp), w = W[i], j = V.map((a, x) => a && W[x] && a[0] != null && W[x][0] != null ? a[0] - W[x][0] : null).filter(x => x != null), m = j.reduce((a, b) => a + b, 0) / j.length, u = uni(k) || p.indice, du = uni(k) || 'puntos', f = conDecimales(k, Math.abs(m));
    e.innerHTML = `<b><i></i>${esc(c?.nombre || est.comp)}: ${w ? `${cifra(k, w)} ${esc(u)}` : 'sin dato'}</b>${j.length ? `<span>En ${j.length} ${j.length === 1 ? 'hora' : 'horas'} en común, ${esc(p.nombre)} marca ${Number(f.replace(/,/g, '')) ? `en promedio ${f} ${esc(du)} ${m > 0 ? 'más' : 'menos'}` : 'lo mismo en promedio'}.</span>` : ''}`;
  }
  [...$('ficha').querySelectorAll('.ba i')].forEach((e, j) => e.classList.toggle('sob', j === i));
}
const categoriaDe = (E, v) => E.find(e => e[3] == null || v <= e[3]);
const cantidadLimite = v => v % 1 ? v.toFixed(1) : miles(v);
// Una línea que cambia de color justo donde cruza el límite de cada categoría, con un relleno suave debajo. Donde falta una hora se
// corta, sin inventar el tramo; una hora aislada queda como un punto. Las horas seguidas de un mismo color van en un solo trazo.
function tramos(V, E, y) {
  const C = (E || []).map(e => e[3]).filter(c => c != null), T = [], tono = v => E ? color(categoriaDe(E, v)[1]) : 'var(--acc)';
  V.forEach((q, i) => {
    if (!q) return; const b = q[0], a = V[i - 1]?.[0], P = (x, v) => `${x.toFixed(2)} ${y(v).toFixed(1)}`;
    if (a == null) { T.push({ c: null }); if (!V[i + 1]) T.push({ c: tono(b), p: [P(i + .5, b), P(i + .51, b)], x: [i + .5, i + .51] }); return }
    const p = [a, ...C.filter(c => (a - c) * (b - c) < 0).sort((m, n) => (m - n) * (b - a)), b];
    for (let j = 1; j < p.length; j++) {
      const c = tono((p[j - 1] + p[j]) / 2), x = n => n === 0 ? i - .5 : n === p.length - 1 ? i + .5 : i - .5 + (p[n] - a) / (b - a);
      let t = T.at(-1); if (t.c !== c) T.push(t = { c, p: [P(x(j - 1), p[j - 1])], x: [x(j - 1)] });
      t.p.push(P(x(j), p[j])); t.x[1] = x(j);
    }
  });
  const L = T.filter(t => t.c);
  return L.map(t => `<path class="re" style="fill:${t.c}" d="M${t.x[0].toFixed(2)} 100L${t.p.join('L')}L${t.x[1].toFixed(2)} 100Z"/>`).join('') + L.map(t => `<path style="stroke:${t.c}" d="M${t.p.join('L')}"/>`).join('');
}
function barras(p) {
  const H = est.hist.get(p.id), a = H && H.series ? serieActual() : null;
  if (H === 'error') return '<p class="esp">No se pudo cargar el historial. Se reintenta en un minuto.</p>';
  if (!a) return '<p class="esp">Cargando historial</p>';
  const { k, S } = a, V = S[k]; if (!V) return '<p class="esp">Sin horas completas en este periodo.</p>';
  // La presión cambia muy poco y la temperatura puede bajar de 0: su eje no empieza en 0.
  const W = comparada(H, k, V.length), alto = q => q[0] ?? 250, vs = [...V, ...W || []].filter(Boolean).map(alto), libre = k === 'presion' ? 5 : k === 'temperatura' ? 0 : null, piso = libre != null ? Math.floor(Math.min(...vs) / 5) * 5 - libre : 0, top = libre != null ? Math.max(piso + 5, Math.ceil(Math.max(...vs) / 5) * 5 + libre) : k === 'indice' ? Math.max(50, Math.ceil(Math.max(...vs) / 50) * 50) : topeDe(vs), t0 = H.fin - V.length * 3600;
  const v = (p.valores || []).find(q => q.k === k), nota = v ? v.ventana + ', por hora' : k === 'indice' ? 'Índice por hora' : 'Promedio por hora';
  // Donde falta una hora la línea se corta; una hora aislada queda como un punto.
  const y = q => (100 - Math.max(0, (alto(q) - piso) / (top - piso) * 100)).toFixed(1), linea = W && W.map((q, i) => q ? `${W[i - 1] ? 'L' : 'M'}${i + .5} ${y(q)}${!W[i - 1] && !W[i + 1] ? 'h.01' : ''}` : '').join('');
  // Barras solo para el índice; lo demás va en línea, con el color de la categoría en cada tramo.
  const enLinea = k !== 'indice', E = H.escalas?.[k], Y = v => (v - piso) / (top - piso) * 100;
  const limites = E ? E.slice(0, E.findLastIndex(e => vs.some(v => e === categoriaDe(E, v))) + 1) : [];
  const trazo = enLinea ? `${(E || []).filter(e => e[3] < top && e[2] != null).map(e => `<path class="li" style="stroke:${color(E[E.indexOf(e) + 1][1])}" d="M0 ${(100 - Y(e[2])).toFixed(1)}H${V.length}"/>`).join('')}${tramos(V, E, v => 100 - Y(v))}` : '';
  const corto = n => ({ 'Extremadamente mala': 'Extrema', 'Dañina para grupos sensibles': 'Grupos sensibles' })[n] || n;
  const cats = E && enLinea ? `<ul class="cats" aria-label="Categorías de este periodo, en ${unidad(k)}">${limites.filter(e => vs.some(v => e === categoriaDe(E, v))).map(e => `<li><i style="--c:${color(e[1])}"></i>${esc(corto(e[0]))} ${e[2] != null ? `≤${cantidadLimite(e[2])}` : `>${cantidadLimite(E[E.length - 2][2])}`}</li>`).join('')}</ul>` : '';
  const C = est.comp && est.hist.get(est.comp), cn = est.comp && esc(est.puntos.get(est.comp)?.nombre || est.comp);
  const cmpl = !est.comp ? '' : W ? '<p id="cmpl"></p>' : `<p class="vent">${!C ? `Cargando ${cn}` : C === 'error' ? `No se pudo cargar ${cn}. Se reintenta en un minuto.` : `${cn} no tiene ${k === 'indice' ? 'índice' : SERIES[k]} en estas horas.`}</p>`;
  return `<div class="chips" role="group" aria-label="Variable">${Object.keys(SERIES).filter(x => S[x]).map(x => `<button data-serie="${x}" aria-pressed="${x === k}">${SERIES[x] || esc(p.indice)}</button>`).join('')}</div>
  <div id="lec" aria-live="polite"></div>
  <div class="gf"><div class="eje"><span>${miles(top)}</span><span>${(top + piso) / 2 % 1 ? (top + piso) / 2 : miles((top + piso) / 2)}</span><span>${piso}</span></div><div class="ba${enLinea ? ' lin' : ''}" role="img" aria-label="${SERIES[k] || esc(p.indice)}, ${V.length} horas, de ${Math.min(...vs)} a ${Math.max(...vs)}">${linea || trazo ? `<svg viewBox="0 0 ${V.length} 100" preserveAspectRatio="none" aria-hidden="true">${linea ? `<path class="bo" d="${linea}"/><path class="ot" d="${linea}"/>` : ''}${trazo}</svg>` : ''}${V.map(q => q ? `<i style="--h:${Math.max(0, (alto(q) - piso) / (top - piso) * 100).toFixed(1)};--c:${q[1] ? color(q[1]) : 'var(--acc)'}"></i>` : '<i class="no"></i>').join('')}</div></div>
  <div class="ej">${[0, 1 / 3, 2 / 3].map(f => { const t = t0 + V.length * f * 3600; return `<span>${dia(t, p.tz)}<br>${hora(t, p.tz)}</span>` }).join('')}<span>${dia(H.fin, p.tz)}<br>${hora(H.fin, p.tz)}</span></div>${cats}${cmpl}<p class="vent">${esc(nota)}</p>${selector(p)}`;
}
function pintaFicha() {
  const p = est.puntos.get(est.sel); if (!p) return cierraFicha();
  const i = conIndice(p), s = p.red === 'smability', d = ahora() - p.ultimo;
  const ext = [p.temperatura != null && `${TEMPERATURA}${Number(p.temperatura).toFixed(1)} °C`, p.humedad != null && `${GOTA}${Math.round(p.humedad)} %`, p.viento && p.enLinea && `${VIENTO}${p.viento.v.toFixed(1)} m/s del ${RUMBO[Math.round(p.viento.d / 22.5) % 16]}`, s && p.enLinea && p.bateria != null && `${PILA}Batería ${Math.min(100, Math.round(p.bateria))} %`].filter(Boolean);
  const act = $('ficha').contains(document.activeElement) && document.activeElement, arriba = $('ficha').scrollTop, corre = $('ficha').querySelector('.chips')?.scrollLeft || 0;
  const foco = act && (act.dataset.serie ? `.chips [data-serie=${act.dataset.serie}]` : act.dataset.fila ? `[data-fila=${act.dataset.fila}]` : act.classList.contains('co') ? '.co' : '.ce');
  $('ficha').innerHTML = `<div class="fh"><div><h2>${p.tipo === 'clima' ? 'Estación meteorológica CHAAK' : s ? 'Equipo Smability' : 'Red oficial'}</h2><h3>${esc(p.nombre)}${p.legacy ? '<em class="lg">Legacy</em>' : ''}${p.interior ? '<em class="lg">Interiores</em>' : ''}</h3>${p.lugar ? `<p>${esc(p.lugar)}</p>` : ''}</div><button class="x co" aria-label="Compartir">${ic('M12 15V3M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7')}</button><button class="x ce" aria-label="Cerrar">${ic('M6 6l12 12M18 6L6 18')}</button></div>
  <div class="est"><i class="pt${p.enLinea ? ' on' : ''}"></i>${p.enLinea ? `En línea, dato de ${hace(d)}` : `Sin señal, último dato ${hace(d)}`}</div>
  ${i ? `<div class="ind"><div><small class="mo">${hora(p.hora - 3600, p.tz)} a ${hora(p.hora, p.tz)}${p.tz ? ', hora local' : ''}</small><b${p.categoria.length > 12 ? ' class="lar"' : ''}>${esc(p.categoria)}</b><small>Por <strong>${NOMBRE[p.max]}</strong>, ${cantidad(p, p.max, p.valores.find(q => q.k === p.max).v)} ${unidad(p.max)}</small></div>${arco(p)}</div>` : p.clima ? `<dl class="clm">${Object.entries(p.clima).filter(([k]) => CLIMA[k]).map(([k, v]) => `<div data-serie="${k}">${{ temperatura: TEMPERATURA, humedad: GOTA, viento: VIENTO, lluvia: LLUVIA, presion: PRESION, radiacion: SOL }[k]}<dt><button data-serie="${k}" data-fila="${k}" aria-label="Ver historial de ${CLIMA[k][0]}">${CLIMA[k][0]}</button></dt><dd>${conDecimales(k, v)} <small>${CLIMA[k][1]}</small></dd></div>`).join('')}</dl>` : p.enLinea ? '<p class="gris">Aún no hay una hora completa para calcular el índice.</p>' : ''}
  ${p.calibrar?.length ? `<p class="nota">Conviene calibrar ${p.calibrar.map(k => NOMBRE[k]).join(' y ')}: el valor puede salir alto.</p>` : ''}
  ${i ? `<dl>${[...p.valores].sort((a, b) => (b.k === p.max) - (a.k === p.max)).map(q => `<div${q.k === p.max ? ' class="dom"' : ''} data-serie="${q.k}" style="--c:${color(q.color)}">${q.k.startsWith('pm') ? PARTICULAS : GAS}<dt><button data-serie="${q.k}" data-fila="${q.k}" aria-label="Ver historial de ${NOMBRE[q.k]}">${NOMBRE[q.k]}</button> <small title="${esc(q.ventana)}">${VENTANA(q.ventana)}</small>${q.k === p.max ? '<em>domina</em>' : ''}${q.sinCalibrar ? '<em class="sc">Sin calibrar</em>' : ''}</dt><dd>${cantidad(p, q.k, q.v)} <small>${unidad(q.k)}</small></dd>${q.color ? '<i></i>' : ''}</div>`).join('')}</dl>` : ''}
  ${p.clima ? rosa(p) : ''}
  ${p.enLinea ? `<div class="gr"><h4>Últimas ${est.hist.get(p.id)?.horas || (s && !p.legacy ? 48 : 36)} horas</h4>${barras(p)}</div>` : ''}
  ${ext.length ? `<p class="ext">${ext.map(x => `<span>${x}</span>`).join('')}</p>` : ''}${notaDif(p)}
  <div class="enl"><a href="https://t.me/airegptcdmx_bot" target="_blank" rel="noopener">${TELEGRAM}Pregúntale a AIreGPT</a><a href="https://airegpt.ai/" target="_blank" rel="noopener">Sitio de AIreGPT</a></div>`;
  $('ficha').scrollTop = arriba; const c = $('ficha').querySelector('.chips'); if (c) c.scrollLeft = corre;
  lectura(); if (foco) $('ficha').querySelector(foco)?.focus({ preventScroll: true });
}
// Con el menú de comparar abierto no se redibuja: en el iPhone se cerraría.
const repinta = () => { if (est.sel && document.activeElement?.id !== 'comp') pintaFicha() };
$('ficha').addEventListener('change', e => {
  if (e.target.id !== 'comp') return;
  est.comp = e.target.value || null; e.target.blur(); pintaFicha();
  const c = est.puntos.get(est.comp); if (c) pideHistorial(c);
});
async function pideHistorial(p) {
  const v = est.hist.get(p.id); if (v && v !== 'error' && v.fin >= (p.hora || Math.floor(ahora() / 3600) * 3600)) return;
  let r; try { const q = await fetch(`/api/historial/${encodeURIComponent(p.id)}`); if (!q.ok) throw 0; r = await q.json() } catch { r = v || 'error' }
  est.hist.set(p.id, r); if (est.sel === p.id || est.comp === p.id) repinta();
}
function abreFicha(id) {
  const p = est.puntos.get(id); if (!p) return;
  if (innerWidth < 821) abreLista(false);
  if (est.sel !== id) est.comp = null; est.sel = id; est.sobre = null; $('ficha').hidden = false; $('ficha').scrollTop = 0; pintaFicha(); pintaMarcas();
  // En celular la ficha sube desde abajo: si tapa el punto, el mapa se recorre.
  if (mapa && p.lat != null && innerWidth < 821 && !mapa.isMoving()) { const y = mapa.project([p.lon, p.lat]).y; if (y > innerHeight * .38 || y < 200) mapa.easeTo({ center: [p.lon, p.lat], offset: [0, -innerHeight * .22] }) }
  if (p.enLinea) pideHistorial(p);
  history.replaceState(null, '', `?estacion=${encodeURIComponent(id)}`);
}
// En el celular abre el menú de compartir del sistema (WhatsApp, Telegram, etc.); donde no lo hay, copia el enlace.
async function comparte(p) {
  const url = `${location.origin}/?estacion=${encodeURIComponent(p.id)}`, text = conIndice(p) ? `Calidad del aire en ${p.nombre}: ${p.indice} ${numero(p)}, ${p.categoria}` : `${p.nombre} en la Red Smability`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ title: 'Red Smability', text, url }).catch(() => {});
  let t = 'Enlace copiado'; try { await navigator.clipboard.writeText(`${text}\n${url}`) } catch { t = url }
  avisa(t); setTimeout(() => { if ($('aviso').textContent === t) avisa('') }, 4000);
}
function cierraFicha() { if (!est.sel) return; est.sel = est.comp = null; $('ficha').hidden = true; pintaMarcas(); history.replaceState(null, '', location.pathname) }
$('ficha').onclick = e => {
  if (e.target.closest('.co')) return comparte(est.puntos.get(est.sel));
  if (e.target.closest('.ce')) return cierraFicha();
  const b = e.target.closest('[data-serie]'); if (!b) return;
  est.serie = b.dataset.serie; pintaFicha();
  const c = $('ficha').querySelector('.chips'), m = c?.querySelector('[aria-pressed=true]');
  if (m) c.scrollLeft = m.offsetLeft - c.offsetLeft - (c.clientWidth - m.offsetWidth) / 2;
  // Desde una fila de arriba, la gráfica puede quedar fuera de la vista.
  if (b.closest('dl')) $('ficha').querySelector('.gr').scrollIntoView({ block: 'end', behavior: 'smooth' });
};
// Recorrer la gráfica con el dedo o el ratón. Al soltar el ratón fuera vuelve a la última hora.
const recorre = e => { const g = e.target.closest('.ba'), c = g.getBoundingClientRect(), n = g.querySelectorAll('i').length; est.sobre = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - c.left) / c.width * n))); lectura() };
$('ficha').addEventListener('pointerdown', e => { if (e.target.closest('.ba')) recorre(e) });
$('ficha').addEventListener('pointermove', e => { if (e.target.closest?.('.ba')) recorre(e) });
$('ficha').addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && e.target.closest('.ba') && !e.relatedTarget?.closest?.('.ba')) { est.sobre = null; lectura() } });
addEventListener('keydown', e => { if (e.key === 'Escape') { abreFondos(false); cierraFicha(); abreLista(false) } });

/* ---------- controles ---------- */
// En el celular las ciudades van en una lista dentro del encabezado, y los filtros de redes en el menú de capas.
const CIUDADES = [...$('ciudades').children];
for (const [i, b] of CIUDADES.entries()) $('ciudad').add(new Option(b.textContent, i));
function marcaCiudad(b) { for (const x of CIUDADES) x.classList.toggle('on', x === b); $('ciudad').value = b ? CIUDADES.indexOf(b) : '' }
marcaCiudad(CIUDADES[0]);
function vaCiudad(b) { const [lon, lat, z] = b.dataset.c.split(',').map(Number); cierraFicha(); marcaCiudad(b); mapa?.flyTo({ center: [lon, lat], zoom: innerWidth < 821 ? z - .7 : z, duration: 1200 }) }
$('ciudades').onclick = e => { const b = e.target.closest('button'); if (b) vaCiudad(b) };
$('ciudad').onchange = e => { abreLista(false); vaCiudad(CIUDADES[e.target.value]) };
function capa(red, v) { est.ver[red] = v; pintaEscala(); pintaClima(); for (const x of document.querySelectorAll(`[data-red="${red}"]`)) x.setAttribute('aria-pressed', v); marcaFiltro(); if (!v && est.puntos.get(est.sel)?.red === red) cierraFicha(); pintaMarcas() }
// Los mismos botones, en la barra o en el menú. Con un filtro puesto, el botón de capas lleva un punto.
function filtro(b) {
  if (b.dataset.red) return capa(b.dataset.red, !est.ver[b.dataset.red]);
  est.soloOn = !est.soloOn; for (const x of document.querySelectorAll('[data-linea]')) x.setAttribute('aria-pressed', est.soloOn); marcaFiltro(); filtra();
}
function marcaFiltro() { $('bfondo')?.classList.toggle('sit', est.sitio !== 'todos'); $('bfondo')?.classList.toggle('act', est.sitio !== 'todos' || est.soloOn || !est.ver.smability || !est.ver.oficial) }
$('capas').onclick = e => { const b = e.target.closest('button'); if (b) filtro(b) };

/* ---------- datos ---------- */
let ultima = 0, pidiendo = false;
// Hasta el minuto 20 de cada hora la red oficial aún está llegando: se muestra su última hora completa, con una nota y la cuenta regresiva.
const ESPERA = 20 * 60;
async function completa() {
  const h = [...est.puntos.values()].find(p => p.pendiente && !p.hora)?.pendiente; if (!h) return;
  try {
    const r = await fetch(`/api/previa?h=${h}`); if (!r.ok) return; const { estaciones } = await r.json();
    for (const p of est.puntos.values()) if (p.pendiente && !p.hora && estaciones[p.id]) Object.assign(p, estaciones[p.id]);
    pinta();
  } catch { /* se reintenta con la siguiente carga */ }
}
let intento = 0;
function cuentaAtras() {
  const t = Math.floor(ahora()), s = ESPERA - t % 3600, O = [...est.puntos.values()].filter(p => p.red === 'oficial' && p.enLinea), h = O.find(p => p.hora)?.hora ?? t - t % 3600 - 3600, e = $('espera');
  const tarde = s <= 0 && O.some(p => p.pendiente); // llegó el minuto 20: se piden los datos nuevos hasta que entren
  e.hidden = !O.length || s <= 0 && !tarde; if (e.hidden) return;
  e.innerHTML = tarde ? 'Actualizando la red oficial' : `Red oficial: ${hora(h - 3600)} a ${hora(h)}. <b>Nueva hora en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b>`;
  if (tarde && !document.hidden && Date.now() - intento > 10000) { intento = Date.now(); carga() }
}
setInterval(cuentaAtras, 1000);
function pinta() { filtra(); pintaClima(); if (vientoOn) pintaViento(); repinta(); cuentaAtras() }
async function carga() {
  if (pidiendo) return; pidiendo = true;
  try {
    const r = await fetch('/api/red'); if (!r.ok) throw 0; const d = await r.json();
    // Si una de las dos redes no respondió, se queda lo último que se vio de ella.
    for (const red of ['smability', 'oficial']) if (d[red]) {
      const antes = new Map(est.puntos);
      for (const [id, p] of antes) if (p.red === red && !(d.incompleto && (p.tipo === 'clima' || p.legacy))) est.puntos.delete(id);
      for (const p of d[red]) { const v = antes.get(p.id), a = p.falla && v; if (p.pendiente && v?.hora === p.pendiente - 3600) { est.puntos.set(p.id, { ...v, pendiente: p.pendiente }); continue } est.puntos.set(p.id, a ? { ...a, enLinea: p.enLinea, ultimo: p.ultimo, bateria: p.bateria } : p) }
    }
    ultima = Date.now(); if (mapa) avisa(!d.smability ? 'Los equipos Smability no respondieron. Se reintenta en un minuto.' : !d.oficial ? 'La red oficial no respondió. Se reintenta en un minuto.' : '');
  } catch { avisa(est.puntos.size ? 'No se pudo actualizar. Se reintenta en un minuto.' : 'No se pudieron cargar los datos. Se reintenta en un minuto.') }
  pidiendo = false; pista(null); filtra(); pintaClima(); if (vientoOn) pintaViento();
  cuentaAtras(); completa();
  if (est.comp && !est.puntos.get(est.comp)?.enLinea) est.comp = null;
  repinta(); for (const id of [est.sel, est.comp]) { const p = est.puntos.get(id); if (p?.enLinea) pideHistorial(p) }
}
setInterval(() => { if (!document.hidden) carga() }, REFRESCO);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - ultima > REFRESCO) carga() });
iniciaMapa();
// ?station= es la forma de los enlaces compartidos desde la versión anterior: traen el nombre, sin acentos.
const Q = new URLSearchParams(location.search), pedida = Q.get('estacion') || Q.get('station'), liso = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
carga().then(() => { const p = pedida && (est.puntos.get(pedida) || [...est.puntos.values()].find(p => liso(p.nombre) === liso(pedida))); if (p) { if (p.lat != null) { mapa?.jumpTo({ center: [p.lon, p.lat], zoom: 13 }); marcaCiudad(null) } abreFicha(p.id) } });
})();
