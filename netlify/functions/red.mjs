// GET /api/red: equipos Smability de la lista pública y estaciones oficiales, con su índice.
import { smaa, aire, json } from '../lib/apis.mjs';
import { PUBLICOS } from '../lib/registro.mjs';
import { PERDIDO, enLinea, sinDatos, sinSenal } from '../lib/equipos.mjs';
import { estacion } from '../lib/oficiales.mjs';

async function equipos(ahora) {
  const cola = ((await smaa({ action: 'devices' })).devices || []).filter(x => PUBLICOS.includes(x.deviceID)), salida = [];
  let fallas = 0;
  const horas = (id, days) => smaa({ action: 'hourly_history', deviceID: id, days }).then(r => r.data || []);
  await Promise.all([0, 1, 2].map(async () => {
    for (let x; x = cola.shift();) try {
      const id = x.deviceID;
      salida.push(ahora - x.timestamp < PERDIDO ? await enLinea(x, await horas(id, 2), ahora, () => horas(id, 8)) : sinSenal(x, (await smaa({ action: 'latest', deviceID: id })).data));
    } catch (e) { fallas++; console.error(x.deviceID, e.message); salida.push(sinDatos(x, ahora)) }
  }));
  return { fallas, lista: salida.sort((a, b) => a.id.localeCompare(b.id)) };
}
// Los SMAA que también trae esta API se descartan: su posición está vieja y ya vienen de la otra.
const oficiales = async () => ((await aire('current')).stations || []).filter(s => s.device_type === 'reference').map(estacion).filter(Boolean);

export default async () => {
  const ahora = Math.floor(Date.now() / 1000), [s, o] = await Promise.allSettled([equipos(ahora), oficiales()]);
  for (const r of [s, o]) if (r.status === 'rejected') console.error(r.reason?.message);
  const bien = s.status === 'fulfilled' && !s.value.fallas && o.status === 'fulfilled';
  const cuerpo = { ahora, smability: s.value?.lista ?? null, oficial: o.value ?? null, incompleto: !bien };
  if (!cuerpo.smability && !cuerpo.oficial) return json(502, { error: 'Los servicios de datos no respondieron.' });
  return json(200, cuerpo, bien ? 60 : 15);
};
export const config = { path: '/api/red', method: 'GET' };
