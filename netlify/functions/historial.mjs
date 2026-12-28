// GET /api/historial/CUT: índice de las últimas 24 horas de una estación oficial.
import { aire, json } from '../lib/apis.mjs';
import { VARIABLES, historial } from '../lib/oficiales.mjs';

export default async req => {
  const id = new URL(req.url).pathname.split('/').pop();
  if (!/^[A-Z]{3}$/.test(id)) return json(400, { error: 'Estación no válida.' });
  // «satation» es así en la API.
  const r = await Promise.allSettled(VARIABLES.map(async k => [k, (await aire(`satation/${id}/historical/36h?variable=${k}`)).data]));
  const bien = r.filter(x => x.status === 'fulfilled');
  // Si falta un contaminante, el índice podría salir más bajo de lo real: mejor no mostrarlo.
  if (bien.length < VARIABLES.length) return json(502, { error: 'El historial no respondió.' });
  return json(200, historial(Object.fromEntries(bien.map(x => x.value))), 300);
};
export const config = { path: '/api/historial/:id', method: 'GET' };
