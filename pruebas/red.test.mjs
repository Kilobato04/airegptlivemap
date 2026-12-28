// node --test pruebas/red.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { indice, estacion, historial, epoca } from '../netlify/lib/oficiales.mjs';
import { enLinea, sinSenal } from '../netlify/lib/equipos.mjs';
import { PUBLICOS, zonaDe } from '../netlify/lib/registro.mjs';

test('PM10 usa sus propios límites, no los de PM2.5', () => {
  assert.equal(indice({ pm10: 40 }).categoria, 'Buena');
  const r = indice({ pm10: 86.555, o3: 54 });
  assert.equal(r.categoria, 'Mala'); assert.equal(r.max, 'pm10'); assert.equal(r.n, 123);
});
test('sobre 200 no hay número y gana a los demás', () => {
  const r = indice({ pm25: 140, o3: 170 }); assert.equal(r.n, null); assert.equal(r.nivel, 5); assert.equal(r.max, 'pm25');
});
test('estación oficial: CO de ppm a ppb, hora en UTC-6 y sin índice si no es actual', () => {
  const s = { station_id: 'AAA', station_name: 'A', latitude: '19.4', longitude: '-99.1', reading_time_UTC6: '2026-12-28 13:00', reading_status: 'current', pollutants: { co: { avg_8h: { value: 0.53 } } } };
  const r = estacion(s);
  assert.equal(r.valores[0].v, 530); assert.equal(r.hora, Date.UTC(2026, 11, 28, 19) / 1000); assert.equal(r.enLinea, true);
  assert.equal(estacion({ ...s, reading_status: 'stale' }).enLinea, false);
  assert.equal(estacion({ ...s, latitude: null }), null);
});
test('un gas que la estación no reporta no sale, aunque la API lo mande vacío', () => {
  const s = { station_id: 'AAA', latitude: '19.4', longitude: '-99.1', reading_time_UTC6: '2026-12-28 13:00', reading_status: 'current', pollutants: { o3: { avg_1h: { value: 40 } }, no2: { avg_1h: { value: null } }, so2: null, co: {}, pm10: { avg_1h: { value: 50 } }, pm25: { avg_12h: { value: '' } } } };
  assert.deepEqual(estacion(s).valores.map(v => v.k), ['o3']);
});
test('historial: 24 horas con huecos', () => {
  const h = historial({ pm10: [{ timestamp: '2026-12-28 13:00', value: 20 }, { timestamp: '2026-12-28 11:00', value: 90 }] });
  assert.equal(h.fin, epoca('2026-12-28 13:00')); assert.equal(h.horas.length, 24); assert.equal(h.horas[22], null); assert.equal(h.horas[21].color, '#FF7E00');
});
const ahora = Date.UTC(2026, 11, 28, 19, 30) / 1000, horas = (g, v) => Array.from({ length: 30 }, (_, i) => ({ hour_timestamp_utc: ahora - 1800 - 3600 * (i + 1), data_completeness: 100, fixed_gps: g, pm25_avg: 8, pm10_avg: 20, o3_avg: 0, co_avg: 0, no2_avg: 0, ...v }));
const x = { deviceID: 'SMAA_001', timestamp: ahora - 20, battery: 99 };
test('equipo en línea: IAS en México, AQI en Guatemala, y un gas siempre en 0 no cuenta', async () => {
  const mx = await enLinea(x, horas('19.41,-99.17'), ahora), gt = await enLinea(x, horas('14.61,-90.55'), ahora);
  assert.equal(mx.indice, 'IAS'); assert.equal(gt.indice, 'AQI'); assert.equal(mx.hora, ahora - 1800);
  assert.deepEqual(mx.valores.map(v => v.k), ['pm25', 'pm10']); assert.equal(mx.horas.filter(Boolean).length > 12, true);
});
test('equipo recién encendido o sin señal: aparece sin índice', async () => {
  const r = await enLinea(x, [], ahora); assert.equal(r.n, undefined); assert.equal(r.lat, null);
  const s = sinSenal(x, { fixed_gps: '20.6,-103.4' }); assert.equal(s.enLinea, false); assert.equal(s.lugar, 'Guadalajara');
});
test('solo salen los equipos de la lista pública', async () => {
  process.env.SMAA_API_URL = 'https://a.prueba'; process.env.AIRE_API_URL = 'https://b.prueba';
  const pedidos = [], antes = globalThis.fetch;
  globalThis.fetch = async u => { u = String(u); pedidos.push(u); return new Response(JSON.stringify(u.includes('devices') ? { devices: [x, { deviceID: 'SMAA_017', timestamp: ahora }, { deviceID: 'SMAA_099', timestamp: ahora }] } : u.includes('b.prueba') ? { stations: [] } : { data: [] })) };
  try {
    const { default: red } = await import('../netlify/functions/red.mjs'), d = await (await red()).json();
    assert.deepEqual(d.smability.map(e => e.id), ['SMAA_001']); assert.equal(pedidos.some(u => /SMAA_(017|099)/.test(u)), false);
  } finally { globalThis.fetch = antes }
  assert.equal(PUBLICOS.length, 16); assert.equal(zonaDe(0, 0), null);
});
