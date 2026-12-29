// GET /api/historial/CUT o /api/historial/SMAA_004: índice, contaminantes, temperatura y humedad por hora.
import { aire, smaa, chaak, json } from '../lib/apis.mjs';
import { esSmaa, esChaak, visible } from '../lib/registro.mjs';
import * as equipos from '../lib/equipos.mjs';
import * as clima from '../lib/chaak.mjs';
import * as oficiales from '../lib/oficiales.mjs';

export default async req => {
  const id = new URL(req.url).pathname.split('/').pop();
  try {
    if (esSmaa(id)) return json(200, equipos.historial(id, (await smaa({ action: 'hourly_history', deviceID: id, days: 3 })).data || [], Date.now() / 1000), 60);
    if (esChaak(id)) return json(200, await clima.historial(before => chaak({ action: 'history', deviceID: id, hours: 72, limit: 1000, before }), Date.now() / 1000, async () => (await chaak({ action: 'latest', deviceID: id })).data?.fixed_gps), 300);
    if (!/^[A-Z][A-Z0-9]{2}$/.test(id) || !visible(id)) return json(400, { error: 'Estación no válida.' });
    // Contesta 404 si la estación no tuvo ese contaminante en 36 h: eso no es una falla.
    const sinRegistro = e => { if (e.message !== 'Respondió 404') throw e; return { data: [] } };
    // «satation» es así en la API.
    const pide = async (k, v) => [k, (await aire(`satation/${id}/historical/36h?variable=${v}`).catch(sinRegistro)).data];
    // Si falta un contaminante, el índice podría salir más bajo de lo real: mejor no mostrarlo. El clima sí puede faltar.
    const r = await Promise.all([...oficiales.VARIABLES.map(k => pide(k, k)), ...Object.entries(oficiales.CLIMA).map(([k, v]) => pide(k, v).catch(() => [k, null]))]);
    return json(200, oficiales.historial(Object.fromEntries(r), Date.now() / 1000), 300);
  } catch (e) { console.error(id, e.message); return json(502, { error: 'El historial no respondió.' }) }
};
export const config = { path: '/api/historial/:id', method: 'GET' };
