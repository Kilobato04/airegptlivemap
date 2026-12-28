// Equipos Smability: los mismos datos y el mismo cálculo que las tarjetas «Ver todos» del visor fijo.
import IASFIJO from './visor/ias.js';
import AQIEPA from './visor/aqi.js';
import { zonaDe } from './registro.mjs';

const INDICES = { mx: IASFIJO.MX, epa: AQIEPA };
const SIGLA = { mx: 'IAS', epa: 'AQI' };
export const PERDIDO = 3600; // segundos sin datos para darlo por «Sin señal», como en el visor
const num = v => v == null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v);
const gps = q => {
  const g = String(q?.fixed_gps || '').split(',').map(Number);
  return g.length === 2 && g.every(Number.isFinite) && (g[0] || g[1]) ? g : null;
};

// Filas de hourly_history -> consulta por hora. Una hora vale con 75 % de sus lecturas.
export function porHora(filas) {
  const m = new Map(); let ult = null;
  for (const f of filas) {
    const h = Number(f.hour_timestamp_utc) / 3600;
    if (!ult || h > ult.h) ult = { h, g: gps(f), t: num(f.temperature_avg), hr: num(f.humidity_avg) };
    if (Number(f.data_completeness) >= 75) m.set(h, f);
  }
  const de = (k, h) => m.has(h) ? num(m.get(h)[`${k}_avg`]) : null;
  // Un gas siempre en 0 no tiene sensor o dejó de medir.
  const ks = IASFIJO.VARS.filter(k => k.startsWith('pm') || [...m.keys()].some(h => de(k, h) > 0));
  return { de, ks, ult };
}

const base = (x, g) => {
  const z = g && zonaDe(...g);
  return {
    id: x.deviceID, nombre: x.deviceID, red: 'smability', lugar: z ? z.nombre : '', lat: g ? g[0] : null, lon: g ? g[1] : null,
    bateria: num(x.battery), ultimo: Number(x.timestamp), indice: z ? SIGLA[z.indice] : 'IAS'
  };
};
// Su consulta falló: se sabe si reporta, pero no dónde está ni qué mide. La página conserva lo último que vio de él.
export const sinDatos = (x, ahora) => ({ ...base(x, null), enLinea: ahora - x.timestamp < PERDIDO, falla: true });
export const sinSenal = (x, q) => ({ ...base(x, gps(q)), enLinea: false });

// `x` viene de action=devices y `filas` de hourly_history. `semana` da 8 días, y solo se pide si un gas sube el índice.
export async function enLinea(x, filas, ahora, semana) {
  const { de, ks, ult } = porHora(filas), o = { ...base(x, ult?.g), enLinea: true }, z = ult?.g && zonaDe(...ult.g);
  const I = INDICES[z ? z.indice : 'mx'], cierre = Math.floor(ahora / 3600) - 1;
  const V = Array.from({ length: 24 }, (_, i) => I.indice(de, ks, cierre - 23 + i));
  // La última hora puede tardar unos minutos en procesarse; entonces vale la anterior.
  const i = V[23] ? 23 : V[22] ? 22 : -1, r = V[i];
  o.fin = (cierre + 1) * 3600;
  o.horas = V.map(v => v && { n: v.n, color: v.color });
  if (!r) return o;
  Object.assign(o, { hora: (cierre - 22 + i) * 3600, n: r.n, nivel: r.nivel, categoria: r.categoria, color: r.color, max: r.max, temperatura: ult.t, humedad: ult.hr });
  o.valores = Object.entries(r.por).map(([k, p]) => ({ k, v: p.v, color: p.color, ventana: p.ventana || I.VENTANA[k] }));
  if (r.nivel > 1 && !r.max.startsWith('pm')) try {
    const w = porHora(await semana());
    o.calibrar = IASFIJO.avisos(w.de, w.ks, cierre).map(a => a.k);
  } catch { /* sin la semana completa no se puede recomendar */ }
  return o;
}
