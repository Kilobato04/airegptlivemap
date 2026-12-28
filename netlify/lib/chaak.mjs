// CHAAK, la estación meteorológica: clima sin índice. La dirección del viento no se muestra, porque depende de cómo quedó
// orientado el equipo; el visor la corrige con la brújula y la declinación del lugar.
import { zonaDe } from './registro.mjs';
import { PERDIDO, HORAS } from './equipos.mjs';
import { armar } from './series.mjs';

const CAMPOS = { temperatura: 'temperature', humedad: 'humidity', viento: 'wind_speed', lluvia: 'precip_intensity', presion: 'pressure', radiacion: 'solar_radiation' };
const num = v => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);

export function chaak(id, q, ahora) {
  const g = String(q?.fixed_gps || '').split(',').map(Number), hay = g.length === 2 && g.every(Number.isFinite) && (g[0] || g[1]), z = hay && zonaDe(...g);
  const o = { id, nombre: id, red: 'smability', tipo: 'clima', lugar: z ? z.nombre : '', lat: hay ? g[0] : null, lon: hay ? g[1] : null, bateria: num(q?.battery), ultimo: Number(q?.timestamp) || 0 };
  o.enLinea = ahora - o.ultimo < PERDIDO;
  if (o.enLinea) o.clima = Object.fromEntries(Object.entries(CAMPOS).map(([k, c]) => [k, num(q[c])]).filter(([, v]) => v != null));
  return o;
}

// El servicio da lecturas de un minuto, de 1,000 en 1,000: `pide(antes)` trae una página y aquí se promedian por hora.
export async function historial(pide, ahora) {
  const fin = Math.floor(ahora / 3600), desde = (fin - HORAS) * 3600, m = new Map();
  for (let antes = fin * 3600, n = 0; antes > desde && n < 5; n++) {
    const a = (await pide(antes)).data || []; if (!a.length) break;
    for (const f of a) { const h = Math.floor(f.timestamp / 3600); if (f.timestamp >= desde && h < fin) { if (!m.has(h)) m.set(h, []); m.get(h).push(f) } }
    const t = Math.min(...a.map(f => f.timestamp)); if (t >= antes) break; antes = t;
  }
  return armar(fin * 3600, HORAS, i => {
    const f = m.get(fin - HORAS + i); if (!f || f.length < 30) return null; // menos de media hora de lecturas no da un promedio de la hora
    return { simple: Object.fromEntries(Object.entries(CAMPOS).map(([k, c]) => { const v = f.map(x => num(x[c])).filter(x => x != null); return [k, v.length ? v.reduce((a, b) => a + b, 0) / v.length : null] })) };
  });
}
