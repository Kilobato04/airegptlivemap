// Equipos Smability: los mismos datos y el mismo cálculo que las tarjetas «Ver todos» del visor fijo.
import IASFIJO from './visor/ias.js';
import AQIEPA from './visor/aqi.js';
import { zonaDe, indiceDe } from './registro.mjs';
import { armar, escalas } from './series.mjs';

const INDICES = { mx: IASFIJO.MX, epa: AQIEPA };
const SIGLA = { mx: 'IAS', epa: 'AQI' };
export const PERDIDO = 3600; // segundos sin datos para darlo por «Sin señal», como en el visor
const num = v => v == null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v);
const real = v => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); // la temperatura sí puede ser negativa
const gps = q => {
  const g = String(q?.fixed_gps || '').split(',').map(Number);
  return g.length === 2 && g.every(Number.isFinite) && (g[0] || g[1]) ? g : null;
};

// Filas de hourly_history -> consulta por hora. Una hora vale con 75 % de sus lecturas.
export function porHora(filas) {
  const m = new Map(); let ult = null;
  for (const f of filas) {
    const h = Number(f.hour_timestamp_utc) / 3600;
    if (!ult || h > ult.h) ult = { h, g: gps(f), t: real(f.temperature_avg), hr: num(f.humidity_avg) };
    if (Number(f.data_completeness) >= 75) m.set(h, f);
  }
  const de = (k, h) => m.has(h) ? (k === 'temperature' ? real : num)(m.get(h)[`${k}_avg`]) : null;
  // Un gas siempre en 0 no tiene sensor o dejó de medir.
  const ks = IASFIJO.VARS.filter(k => k.startsWith('pm') || [...m.keys()].some(h => de(k, h) > 0));
  // H2S, NH3 y CH4 no entran en el índice: van como concentración, si el equipo los mide.
  const otros = ['h2s', 'nh3', 'ch4'].filter(k => [...m.keys()].some(h => de(k, h) > 0));
  return { de, ks, otros, ult };
}

const base = (x, g) => {
  const z = g && zonaDe(...g);
  return {
    id: x.deviceID, nombre: x.deviceID, red: 'smability', lugar: z ? z.nombre : '', lat: g ? g[0] : null, lon: g ? g[1] : null,
    bateria: num(x.battery), ultimo: Number(x.timestamp), indice: SIGLA[indiceDe(z, g?.[0])], ...(z?.tz && { tz: z.tz })
  };
};
// Su consulta falló: se sabe si reporta, pero no dónde está ni qué mide. La página conserva lo último que vio de él.
export const sinDatos = (x, ahora) => ({ ...base(x, null), enLinea: ahora - x.timestamp < PERDIDO, falla: true });
export const sinSenal = (x, q) => ({ ...base(x, gps(q)), enLinea: false });

// `x` viene de action=devices y `filas` de hourly_history. `semana` da 8 días, y solo se pide si un gas sube el índice.
export async function enLinea(x, filas, ahora, semana) {
  const { de, ks, otros, ult } = porHora(filas), o = { ...base(x, ult?.g), enLinea: true }, z = ult?.g && zonaDe(...ult.g);
  const I = INDICES[indiceDe(z, ult?.g?.[0])], cierre = Math.floor(ahora / 3600) - 1;
  const c = ['temperature', 'humidity'].map(k => vario(Array.from({ length: 24 }, (_, i) => de(k, cierre - i)))); if (c.every(x => x != null)) o.vario = c;
  // La última hora puede tardar unos minutos en procesarse; entonces vale la anterior.
  const h = [cierre, cierre - 1].find(h => I.indice(de, ks, h)), r = h && I.indice(de, ks, h);
  if (!r) return o;
  Object.assign(o, { hora: (h + 1) * 3600, n: r.n, nivel: r.nivel, categoria: r.categoria, color: r.color, max: r.max, temperatura: ult.t, humedad: ult.hr });
  o.valores = Object.entries(r.por).map(([k, p]) => ({ k, v: p.v, color: p.color, ventana: p.ventana || I.VENTANA[k] }));
  for (const k of otros) if (de(k, h) != null) o.valores.push({ k, v: de(k, h), ventana: 'Promedio de 1 h', sinCalibrar: true });
  if (r.nivel > 1 && !r.max.startsWith('pm')) try {
    const w = porHora(await semana());
    o.calibrar = IASFIJO.avisos(w.de, w.ks, cierre).map(a => a.k);
  } catch { /* sin la semana completa no se puede recomendar */ }
  return o;
}

// Un equipo en interiores casi no sigue los cambios del día: su temperatura y su humedad varían mucho menos que las de los demás
// equipos de su ciudad. Se compara lo que cambió cada uno en 24 h (18 o más) con la mediana de los otros, si hay al menos dos. Con 30 días
// hasta el 29 de diciembre de 2026, SMAA_010, que sí está en interiores, quedó siempre bajo CERRADO y los demás casi nunca.
const CERRADO = .7;
const vario = v => { const a = v.filter(x => x != null); return a.length < 18 ? null : Math.max(...a) - Math.min(...a) };
const mediana = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 };
export function marcaInteriores(lista) {
  const R = lista.filter(o => o.vario && o.lugar);
  for (const o of R) {
    const L = R.filter(q => q !== o && q.lugar === o.lugar); if (L.length < 2) continue;
    const ref = [0, 1].map(i => mediana(L.map(q => q.vario[i])));
    if (ref.every((r, i) => r > 0 && o.vario[i] / r < CERRADO)) o.interior = { temperatura: o.vario[0], humedad: o.vario[1], otros: ref };
  }
  return lista.map(({ vario, ...o }) => o);
}

// Las últimas 48 horas, cada una con los mismos promedios de la ficha. Las partículas piden 12 h antes de la primera.
export const HORAS = 48;
export function historial(id, filas, ahora) {
  const { de, ks, otros, ult } = porHora(filas), z = ult?.g && zonaDe(...ult.g), I = INDICES[indiceDe(z, ult?.g?.[0])], cierre = Math.floor(ahora / 3600) - 1;
  const h = I.indice(de, ks, cierre) ? cierre : cierre - 1;
  const H = armar((h + 1) * 3600, HORAS, i => {
    const t = h - HORAS + 1 + i, r = I.indice(de, ks, t);
    return { r: r && { n: r.n, color: r.color, valores: Object.entries(r.por).map(([k, p]) => ({ k, v: p.v, color: p.color })) }, simple: { temperatura: de('temperature', t), humedad: de('humidity', t), ...Object.fromEntries(otros.map(k => [k, de(k, t)])) } };
  }, I.decimales);
  return { ...H, escalas: escalas(I, ks.filter(k => H.series[k])) };
}
