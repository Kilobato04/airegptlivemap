// GET /api/red: todos los equipos Smability y estaciones oficiales, con su índice.
import { smaa, chaak, aire, json } from '../lib/apis.mjs';
import { esSmaa, esChaak, visible } from '../lib/registro.mjs';
import { PERDIDO, enLinea, sinDatos, sinSenal, marcaInteriores } from '../lib/equipos.mjs';
import * as clima from '../lib/chaak.mjs';
import { estacion, legacy } from '../lib/oficiales.mjs';

async function equipos(ahora) {
  const cola = ((await smaa({ action: 'devices' })).devices || []).filter(x => esSmaa(x.deviceID)), salida = [];
  let fallas = 0;
  const horas = (id, days) => smaa({ action: 'hourly_history', deviceID: id, days }).then(r => r.data || []);
  await Promise.all([0, 1, 2].map(async () => {
    for (let x; x = cola.shift();) try {
      const id = x.deviceID;
      salida.push(ahora - x.timestamp < PERDIDO ? await enLinea(x, await horas(id, 2), ahora, () => horas(id, 8)) : sinSenal(x, (await smaa({ action: 'latest', deviceID: id })).data));
    } catch (e) { fallas++; console.error(x.deviceID, e.message); salida.push(sinDatos(x, ahora)) }
  }));
  salida.sort((a, b) => a.id.localeCompare(b.id));
  return { fallas, lista: marcaInteriores(salida) };
}
async function estacionesClima(ahora) {
  const L = ((await chaak({ action: 'devices' })).devices || []).filter(x => esChaak(x.deviceID)).sort((a, b) => a.deviceID.localeCompare(b.deviceID));
  let fallas = 0;
  const lista = await Promise.all(L.map(async x => {
    if (ahora - x.timestamp >= PERDIDO) return clima.chaak(x.deviceID, x, ahora);
    try {
      // El viento reciente es un adorno: si su consulta falla, la estación sale igual.
      const [q, h] = await Promise.all([chaak({ action: 'latest', deviceID: x.deviceID }), chaak({ action: 'history', deviceID: x.deviceID, hours: 1, limit: 100 }).catch(() => ({}))]);
      return clima.conViento(clima.chaak(x.deviceID, q.data, ahora), h.data || [], ahora);
    }
    catch (e) { fallas++; console.error(x.deviceID, e.message); return { ...clima.chaak(x.deviceID, x, ahora), clima: undefined, falla: true } }
  }));
  return { fallas, lista };
}
// Los SMAA que también trae esta API se descartan: su posición está vieja y ya vienen de la otra. Los demás equipos propios son legacy.
async function redAire(ahora) {
  const L = (await aire('current')).stations || [], propio = s => s.device_type !== 'reference';
  return { oficial: L.filter(s => !propio(s)).map(s => estacion(s, ahora)).filter(Boolean), legacy: L.filter(s => propio(s) && !/^(SMAA|WS)_/.test(s.station_id) && visible(s.station_id)).map(legacy).filter(Boolean) };
}

export default async () => {
  const ahora = Math.floor(Date.now() / 1000), [s, c, o] = await Promise.allSettled([equipos(ahora), estacionesClima(ahora), redAire(ahora)]);
  for (const r of [s, c, o]) if (r.status === 'rejected') console.error(r.reason?.message);
  const bien = s.status === 'fulfilled' && !s.value.fallas && c.status === 'fulfilled' && !c.value.fallas && o.status === 'fulfilled';
  const cuerpo = { ahora, smability: s.value ? [...s.value.lista, ...c.value?.lista ?? [], ...o.value?.legacy ?? []] : null, oficial: o.value?.oficial ?? null, incompleto: !bien };
  if (!cuerpo.smability && !cuerpo.oficial) return json(502, { error: 'Los servicios de datos no respondieron.' });
  return json(200, cuerpo, bien ? 60 : 15);
};
export const config = { path: '/api/red', method: 'GET' };
