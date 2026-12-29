// GET /api/previa?h=: la red oficial en la última hora completa, para los primeros 20 minutos de cada hora (ver ESPERA en oficiales.mjs).
// `h` es la hora que está llegando: hace que la copia que guarda Netlify sea de esa hora.
import { aire, json } from '../lib/apis.mjs';
import { VARIABLES, CLIMA_OFICIAL, deLaHora } from '../lib/oficiales.mjs';

export default async () => {
  try {
    const ids = ((await aire('current')).stations || []).filter(s => s.device_type === 'reference' && s.reading_status === 'current').map(s => s.station_id);
    const cola = ids.flatMap(id => [...VARIABLES, ...Object.keys(CLIMA_OFICIAL).filter(k => CLIMA_OFICIAL[k].split(' ').includes(id))].map(k => [id, k])), lecturas = [];
    await Promise.all(Array.from({ length: 16 }, async () => {
      // 404 es que la estación no tuvo esa variable en 36 h. Cualquier otra falla deja `null`: sin ese dato el índice podría salir bajo.
      for (let x; x = cola.shift();) lecturas.push([...x, await aire(`satation/${x[0]}/historical/36h?variable=${x[1]}`).then(r => r.data || [], e => { if (e.message === 'Respondió 404') return []; console.error(x.join(' '), e.message); return null })]);
    }));
    return json(200, deLaHora(lecturas, (Math.floor(Date.now() / 3.6e6) - 1) * 3600), lecturas.some(x => !x[2]) ? 60 : 3000);
  } catch (e) { console.error(e.message); return json(502, { error: 'La red oficial no respondió.' }) }
};
export const config = { path: '/api/previa', method: 'GET' };
