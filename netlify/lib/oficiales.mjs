// Estaciones de la red oficial del Valle de México. La API ya da los promedios que pide la norma, pero su índice evalúa el
// PM10 con los límites de PM2.5 y sale más alto; aquí se calcula con la misma tabla que el visor.
import N from './smaa-ias.js';
import IASFIJO from './visor/ias.js';
import { zonaDe } from './registro.mjs';
import { armar } from './series.mjs';

const VENTANA = { ...IASFIJO.VENTANA, so2: 'Promedio de 1 h' };
const PROMEDIO = { pm25: 'avg_12h', pm10: 'avg_12h', o3: 'avg_1h', no2: 'avg_1h', so2: 'avg_1h', co: 'avg_8h' };
export const VARIABLES = Object.keys(PROMEDIO);
// El CO llega en ppm, aunque la API lo rotula ppb. Se pasa a ppb, la unidad del visor.
const valor = (k, v) => v == null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v) * (k === 'co' ? 1000 : 1);

// `v`: concentración por contaminante. Gana el valor más alto; sin número (Extremadamente mala) va primero.
export function indice(v) {
  const por = VARIABLES.filter(k => v[k] != null).map(k => {
    const p = N.iasFor(k, N.toNomUnit(k, v[k]));
    return { k, v: v[k], n: IASFIJO.numero(p), nivel: p.level, categoria: p.category, color: p.color, ventana: VENTANA[k] };
  });
  if (!por.length) return null;
  const m = por.reduce((a, b) => (b.n ?? 999) > (a.n ?? 999) ? b : a);
  return { n: m.n, nivel: m.nivel, categoria: m.categoria, color: m.color, max: m.k, valores: por.map(({ k, v, color, ventana }) => ({ k, v, color, ventana })) };
}

export const epoca = t => /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(t || '') ? Date.parse(`${t.slice(0, 10)}T${t.slice(11, 16)}:00-06:00`) / 1000 : null;

export function estacion(s) {
  const lat = Number(s.latitude), lon = Number(s.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !lat || !lon) return null;
  const m = k => { const v = s.meteorological?.[k]?.avg_1h?.value; return v == null || !Number.isFinite(Number(v)) ? null : Number(v) }, vv = m('wind_speed'), vd = m('wind_direction');
  const hora = epoca(s.reading_time_UTC6), r = s.reading_status === 'current' ? indice(Object.fromEntries(VARIABLES.map(k => [k, valor(k, s.pollutants?.[k]?.[PROMEDIO[k]]?.value)]))) : null;
  return {
    id: s.station_id, nombre: s.station_name, red: 'oficial', lugar: 'Valle de México', lat, lon,
    enLinea: !!r, ultimo: epoca(s.last_reading_time_UTC6) ?? hora, indice: 'IAS', ...(r && { ...r, hora }),
    temperatura: s.meteorological?.temperature?.avg_1h?.value ?? null, humedad: s.meteorological?.relative_humidity?.avg_1h?.value ?? null,
    // `d` es de dónde viene, en grados. Solo si es de la hora actual.
    ...(s.reading_status === 'current' && vv >= 0 && vv != null && vd != null && { viento: { v: vv, d: vd, hora } })
  };
}

// Equipos Smability de la plataforma anterior, que se están pasando a la API de equipos. Solo salen mientras reportan aquí.
export function legacy(s) {
  const p = estacion(s);
  return p?.enLinea ? { ...p, red: 'smability', legacy: true, lugar: zonaDe(p.lat, p.lon)?.nombre || s.city || '' } : null;
}

// `respuestas`: { variable: [{ timestamp, value }] }. El servicio entrega 36 horas como máximo, y sus valores ya son los
// promedios de la norma: 12 h ponderadas en partículas y 8 h en CO.
export const HORAS = 36, CLIMA = { temperatura: 'temperature', humedad: 'relative_humidity' };
export function historial(respuestas) {
  const m = new Map();
  for (const k of [...VARIABLES, ...Object.keys(CLIMA)]) for (const x of respuestas[k] || []) {
    const t = epoca(x.timestamp), v = k === 'temperatura' ? x.value : valor(k, x.value); if (t == null || v == null) continue;
    if (!m.has(t)) m.set(t, {}); m.get(t)[k] = v;
  }
  if (!m.size) return { fin: null, horas: HORAS, series: {} };
  const fin = Math.max(...m.keys());
  return armar(fin, HORAS, i => { const q = m.get(fin - (HORAS - 1 - i) * 3600); return q && { r: indice(q), simple: { temperatura: q.temperatura, humedad: q.humedad } } });
}
