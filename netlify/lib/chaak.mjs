// CHAAK, la estación meteorológica: clima sin índice, y la rosa de los vientos con la misma corrección que el visor.
import { zonaDe } from './registro.mjs';
import { PERDIDO, HORAS } from './equipos.mjs';
import { armar } from './series.mjs';

const CAMPOS = { temperatura: 'temperature', humedad: 'humidity', viento: 'wind_speed', lluvia: 'precip_intensity', presion: 'pressure', radiacion: 'solar_radiation' };
const num = v => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);

// `compass` es hacia dónde apunta el equipo, en grados desde el norte magnético: orientado al norte marca cerca de 0. El aviso
// «Sin orientar» sale o se quita solo con ese dato; si no llega, sale. Los 10° cubren alinear con el norte magnético o con el verdadero.
export const TOLERANCIA = 10;
export const orientada = (brujula, declinacion = 0) => brujula != null && Math.abs(((brujula + declinacion + 180) % 360 + 360) % 360 - 180) <= TOLERANCIA;

export function chaak(id, q, ahora) {
  const g = String(q?.fixed_gps || '').split(',').map(Number), hay = g.length === 2 && g.every(Number.isFinite) && (g[0] || g[1]), z = hay && zonaDe(...g);
  const o = { id, nombre: id, red: 'smability', tipo: 'clima', lugar: z ? z.nombre : '', ...(z?.tz && { tz: z.tz }), lat: hay ? g[0] : null, lon: hay ? g[1] : null, bateria: num(q?.battery), ultimo: Number(q?.timestamp) || 0 };
  o.enLinea = ahora - o.ultimo < PERDIDO;
  if (o.enLinea) { o.brujula = num(q.compass); o.sinOrientar = !orientada(o.brujula, z?.declinacion) }
  if (o.enLinea) o.clima = Object.fromEntries(Object.entries(CAMPOS).map(([k, c]) => [k, num(q[c])]).filter(([, v]) => v != null));
  return o;
}

// Rosa de los vientos de las últimas 24 h, como la del visor (visor-fijo/index.html, renderWind y windNow): de dónde viene el viento,
// en 16 rumbos y por velocidad. Dirección real = medida + brújula del equipo + declinación del lugar. Bajo 0.5 m/s es calma.
export const RANGOS = [1, 2, 4, Infinity], CALMA = .5, HORAS_ROSA = 24;
export function rosa(filas, ahora, declinacion) {
  if (declinacion == null) return null;
  const F = filas.filter(f => f.timestamp >= ahora - HORAS_ROSA * 3600 && num(f.wind_speed) != null && num(f.wind_direction) != null).map(f => ({ t: Number(f.timestamp), v: Number(f.wind_speed), d: ((Number(f.wind_direction) + (num(f.compass) || 0) + declinacion) % 360 + 360) % 360 }));
  if (!F.length) return null;
  const rumbos = Array.from({ length: 16 }, () => RANGOS.map(() => 0)), M = F.filter(f => f.v >= CALMA), media = a => a.reduce((x, y) => x + y, 0) / a.length;
  for (const f of M) rumbos[Math.round(f.d / 22.5) % 16][RANGOS.findIndex(r => f.v < r)]++;
  const o = { horas: HORAS_ROSA, lecturas: F.length, medibles: M.length, rumbos, media: media(F.map(f => f.v)), maxima: Math.max(...F.map(f => f.v)) };
  // Viento reciente: promedio vectorial de 30 min. Si la dirección cambió mucho, no hay una que señalar.
  const fin = Math.max(...F.map(f => f.t));
  if (ahora - fin <= 3600) {
    const R = F.filter(f => f.t > fin - 1800), m = R.filter(f => f.v >= CALMA), v = media(R.map(f => f.v)); o.reciente = { v };
    if (v < CALMA || m.length < 3) o.reciente.calma = true;
    else {
      const r = m.map(f => [f.v, f.d * Math.PI / 180]), suma = k => r.reduce((a, x) => a + k(x), 0);
      const L = Math.hypot(suma(x => Math.sin(x[1])), suma(x => Math.cos(x[1]))) / r.length, desv = Math.sqrt(-2 * Math.log(Math.max(L, 1e-6))) * 180 / Math.PI;
      if (desv > 60) o.reciente.variable = true; else o.reciente.d = (Math.atan2(suma(x => x[0] * Math.sin(x[1])), suma(x => x[0] * Math.cos(x[1]))) * 180 / Math.PI + 360) % 360;
    }
  }
  return o;
}

// Viento de los últimos 30 minutos para la flecha del mapa: el mismo que va al centro de la rosa. Sin rumbo si hubo calma o cambió mucho.
export function conViento(o, filas, ahora) {
  const r = o.lat != null && rosa(filas, ahora, zonaDe(o.lat, o.lon)?.declinacion)?.reciente;
  return r ? { ...o, vientoReciente: r } : o;
}

// El servicio da lecturas de un minuto, de 1,000 en 1,000: `pide(antes)` trae una página y aquí se promedian por hora.
// `lugar` da el GPS del equipo, que no viene en las lecturas: sin él no se puede corregir el viento, pero el historial sí sale.
export async function historial(pide, ahora, lugar = async () => null) {
  const gps = lugar().catch(() => null);
  const fin = Math.floor(ahora / 3600), desde = (fin - HORAS) * 3600, m = new Map(), dia = [];
  for (let antes = Math.ceil(ahora), n = 0; antes > desde && n < 6; n++) {
    const a = (await pide(antes)).data || []; if (!a.length) break;
    for (const f of a) { if (f.timestamp >= ahora - HORAS_ROSA * 3600) dia.push(f); const h = Math.floor(f.timestamp / 3600); if (f.timestamp >= desde && h < fin) { if (!m.has(h)) m.set(h, []); m.get(h).push(f) } }
    const t = Math.min(...a.map(f => f.timestamp)); if (t >= antes) break; antes = t;
  }
  const H = armar(fin * 3600, HORAS, i => {
    const f = m.get(fin - HORAS + i); if (!f || f.length < 30) return null; // menos de media hora de lecturas no da un promedio de la hora
    return { simple: Object.fromEntries(Object.entries(CAMPOS).map(([k, c]) => { const v = f.map(x => num(x[c])).filter(x => x != null); return [k, v.length ? v.reduce((a, b) => a + b, 0) / v.length : null] })) };
  }), g = String(await gps || '').split(',').map(Number), r = rosa(dia, ahora, g.length === 2 && g.every(Number.isFinite) ? zonaDe(...g)?.declinacion : null);
  return r ? { ...H, rosa: r } : H;
}
