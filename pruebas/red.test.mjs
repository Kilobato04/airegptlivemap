// node --test pruebas/red.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { indice, estacion, legacy, historial, epoca } from '../netlify/lib/oficiales.mjs';
import { enLinea, sinSenal, historial as historialEquipo } from '../netlify/lib/equipos.mjs';
import { historial as historialChaak } from '../netlify/lib/chaak.mjs';
import { zonaDe } from '../netlify/lib/registro.mjs';

test('PM10 usa sus propios límites, no los de PM2.5', () => {
  assert.equal(indice({ pm10: 40 }).categoria, 'Buena');
  const r = indice({ pm10: 86.555, o3: 54 });
  assert.equal(r.categoria, 'Mala'); assert.equal(r.max, 'pm10'); assert.equal(r.n, 123);
});
test('sobre 200 no hay número y gana a los demás', () => {
  const r = indice({ pm25: 140, o3: 170 }); assert.equal(r.n, null); assert.equal(r.nivel, 5); assert.equal(r.max, 'pm25');
});
test('estación oficial: CO de ppm a ppb, hora en UTC-6 y sin índice si no es actual', () => {
  const s = { station_id: 'AAA', station_name: 'A', latitude: '19.4', longitude: '-99.1', reading_time_UTC6: '2026-12-28 13:00', reading_status: 'current', pollutants: { co: { avg_1h: { value: 0.6 }, avg_8h: { value: 0.53 } } } };
  const r = estacion(s);
  assert.equal(r.valores[0].v, 530); assert.equal(r.hora, Date.UTC(2026, 11, 28, 19) / 1000); assert.equal(r.enLinea, true);
  assert.equal(estacion({ ...s, reading_status: 'stale' }).enLinea, false);
  assert.equal(estacion({ ...s, latitude: null }), null);
});
test('un gas que la estación no reporta no sale, aunque la API lo mande vacío', () => {
  const s = { station_id: 'AAA', latitude: '19.4', longitude: '-99.1', reading_time_UTC6: '2026-12-28 13:00', reading_status: 'current', pollutants: { o3: { avg_1h: { value: 40 } }, no2: { avg_1h: { value: null } }, so2: null, co: {}, pm10: { avg_1h: { value: 50 } }, pm25: { avg_12h: { value: '' } } } };
  assert.deepEqual(estacion(s).valores.map(v => v.k), ['o3']);
});
test('historial oficial: 36 horas con huecos, solo lo que la estación reporta y temperatura bajo cero', () => {
  const h = historial({ pm10: [{ timestamp: '2026-12-28 13:00', value: 20 }, { timestamp: '2026-12-28 11:00', value: 90 }], so2: [{ timestamp: '2026-12-28 13:00', value: null }], temperatura: [{ timestamp: '2026-12-28 13:00', value: -2 }] });
  assert.equal(h.fin, epoca('2026-12-28 13:00')); assert.deepEqual(Object.keys(h.series).sort(), ['indice', 'pm10', 'temperatura']);
  assert.equal(h.series.pm10.length, 36); assert.equal(h.series.pm10[34], null); assert.deepEqual(h.series.pm10[33], [90, '#FF7E00']); assert.deepEqual(h.series.temperatura[35], [-2]);
});
const ahora = Date.UTC(2026, 11, 28, 19, 30) / 1000, horas = (g, v) => Array.from({ length: 30 }, (_, i) => ({ hour_timestamp_utc: ahora - 1800 - 3600 * (i + 1), data_completeness: 100, fixed_gps: g, pm25_avg: 8, pm10_avg: 20, o3_avg: 0, co_avg: 0, no2_avg: 0, ...v }));
const x = { deviceID: 'SMAA_001', timestamp: ahora - 20, battery: 99 };
test('equipo en línea: IAS en México, AQI en Guatemala, y un gas siempre en 0 no cuenta', async () => {
  const mx = await enLinea(x, horas('19.41,-99.17'), ahora), gt = await enLinea(x, horas('14.61,-90.55'), ahora);
  assert.equal(mx.indice, 'IAS'); assert.equal(gt.indice, 'AQI'); assert.equal(mx.hora, ahora - 1800);
  assert.deepEqual(mx.valores.map(v => v.k), ['pm25', 'pm10']);
});
test('historial de un equipo: 48 horas y la última igual a la ficha', async () => {
  const f = Array.from({ length: 71 }, (_, i) => ({ ...horas('19.41,-99.17', { o3_avg: 40, temperature_avg: 21.44 })[0], pm10_avg: 20 + i, hour_timestamp_utc: ahora - 1800 - 3600 * (i + 1) }));
  const h = historialEquipo('SMAA_004', f, ahora), r = await enLinea(x, f, ahora);
  assert.equal(h.fin, r.hora); assert.equal(h.series.pm10.length, 48); assert.equal(h.series.pm10.every(Boolean), true); assert.equal(h.series.indice[47][0], r.n);
  assert.equal(h.series.co, undefined); assert.deepEqual(h.series.temperatura[47], [21.4]);
});
test('equipo recién encendido o sin señal: aparece sin índice', async () => {
  const r = await enLinea(x, [], ahora); assert.equal(r.n, undefined); assert.equal(r.lat, null);
  const s = sinSenal(x, { fixed_gps: '20.6,-103.4' }); assert.equal(s.enLinea, false); assert.equal(s.lugar, 'Guadalajara');
});
test('H2S va como concentración sin calibrar y no cambia el índice', async () => {
  const a = await enLinea(x, horas('19.41,-99.17'), ahora), b = await enLinea(x, horas('19.41,-99.17', { h2s_avg: 90 }), ahora);
  assert.equal(a.n, b.n); assert.deepEqual(b.valores.at(-1), { k: 'h2s', v: 90, ventana: 'Promedio de 1 h', sinCalibrar: true }); assert.equal(historialEquipo('SMAA_004', horas('19.41,-99.17', { h2s_avg: 90 }), ahora).series.h2s[47][0], 90);
});
test('CHAAK: promedia por hora entre páginas y no repite lecturas', async () => {
  const cierre = Math.floor(ahora / 3600) * 3600, L = Array.from({ length: 48 * 60 }, (_, i) => ({ timestamp: cierre - 60 * (i + 1), temperature: i < 60 ? 20 : -1, wind_speed: 1 }));
  let n = 0; const h = await historialChaak(async antes => { n++; return { data: L.filter(f => f.timestamp < antes).slice(0, 1000) } }, ahora);
  assert.equal(n, 3); assert.equal(h.series.temperatura.length, 48); assert.equal(h.series.temperatura.every(Boolean), true); assert.deepEqual([h.series.temperatura[47][0], h.series.temperatura[0][0]], [20, -1]); assert.equal(h.series.lluvia, undefined);
});
test('legacy: sale con su etiqueta solo si reporta', () => {
  const s = { station_id: 'CN2', station_name: 'CENTRUS 2', latitude: '19.39', longitude: '-99.17', device_type: 'smability', reading_status: 'current', reading_time_UTC6: '2026-12-28 15:00', pollutants: { o3: { avg_1h: { value: 70 } } } };
  const p = legacy(s); assert.deepEqual([p.red, p.legacy, p.lugar, p.max], ['smability', true, 'Ciudad de México', 'o3']);
  assert.equal(legacy({ ...s, reading_status: 'stale' }), null);
});
test('salen todos los SMAA y CHAAK, también los apagados; lo demás no se consulta', async () => {
  process.env.SMAA_API_URL = 'https://a.prueba'; process.env.AIRE_API_URL = 'https://b.prueba'; process.env.CHAAK_API_URL = 'https://c.prueba';
  const pedidos = [], antes = globalThis.fetch;
  globalThis.fetch = async u => { u = String(u); pedidos.push(u); return new Response(JSON.stringify(u.includes('devices') ? u.includes('c.prueba') ? { devices: [{ deviceID: 'WS_900', timestamp: Date.now() / 1000 }, { deviceID: 'WS_001', timestamp: 1, fixed_gps: '19.37,-99.26' }] } : { devices: [x, { deviceID: 'SMAA_099', timestamp: ahora }, { deviceID: 'PRUEBA', timestamp: ahora }] } : u.includes('b.prueba') ? { stations: [] } : { data: [] })) };
  try {
    const { default: red } = await import('../netlify/functions/red.mjs'), { default: hist } = await import('../netlify/functions/historial.mjs');
    assert.deepEqual((await (await red()).json()).smability.map(e => e.id), ['SMAA_001', 'SMAA_099', 'WS_001', 'WS_900']);
    for (const id of ['PRUEBA', 'WS_9x', '..', 'SMAA_1&x']) assert.equal((await hist(new Request(`https://x/api/historial/${encodeURIComponent(id)}`))).status, 400);
    assert.equal(pedidos.some(u => /PRUEBA|WS_9x/.test(u)), false);
  } finally { globalThis.fetch = antes }
  assert.equal(zonaDe(0, 0), null);
});

test('el índice sale de la ubicación: SMAA_017 lleva IAS en CDMX y AQI en Colombia', async () => {
  const { historial } = await import('../netlify/lib/equipos.mjs'), { indiceDe } = await import('../netlify/lib/registro.mjs');
  const en = g => horas(g, { pm25_avg: 30 }), y = { ...x, deviceID: 'SMAA_017' };
  for (const [g, sigla, nombre, tz] of [['19.41,-99.17', 'IAS', 'Aceptable', undefined], ['2.9534,-76.6964', 'AQI', 'Moderada', 'America/Bogota'], ['4.65,-74.08', 'AQI', 'Moderada', undefined]]) {
    const o = await enLinea(y, en(g), ahora), h = historial('SMAA_017', en(g), ahora);
    assert.deepEqual([o.indice, o.tz, h.escalas.pm25[1][0]], [sigla, tz, nombre]);
  }
  assert.deepEqual([indiceDe(null, null), indiceDe(null, 25.7), indiceDe(null, 14.4)], ['mx', 'mx', 'epa']);
});

test('interiores: se marca solo el equipo que casi no sigue los cambios de su ciudad', async () => {
  const { marcaInteriores } = await import('../netlify/lib/equipos.mjs'), e = (id, lugar, vario) => ({ id, lugar, vario });
  const L = marcaInteriores([e('a', 'X', [20, 42]), e('b', 'X', [23, 40]), e('c', 'X', [8, 12]), e('d', 'X', [8, 41]), e('f', 'Y', [2, 3]), e('g', 'Y', [20, 40]), { id: 'h', lugar: 'X' }]);
  assert.deepEqual(L.filter(o => o.interior).map(o => o.id), ['c']); assert.equal(L.some(o => 'vario' in o), false);
  const f = horas('19.41,-99.17').map((x, i) => ({ ...x, temperature_avg: 10 + i % 12, humidity_avg: 40 + i % 24 })), o = await enLinea(x, f, ahora);
  assert.deepEqual(o.vario, [11, 23]);
});

test('los cortes de la línea coinciden con la categoría de cada valor', async () => {
  const { escalas } = await import('../netlify/lib/series.mjs'), { createRequire } = await import('node:module'), q = createRequire(import.meta.url);
  const MX = q('../netlify/lib/visor/ias.js').MX, EPA = q('../netlify/lib/visor/aqi.js'), N = q('../netlify/lib/smaa-ias.js');
  const cat = (E, v) => E.findIndex(e => e[3] == null || v <= e[3]) + 1;
  for (const [k, paso] of [['pm25', 1], ['pm10', 1], ['o3', 1], ['no2', 1], ['so2', 1], ['co', 10]]) { const E = escalas(MX, [k])[k]; for (let i = 0; i < 2000; i++) assert.equal(cat(E, i * paso), N.iasFor(k, N.toNomUnit(k, i * paso)).level, `${k} ${i * paso}`) }
  for (const [k, paso] of [['pm25', .1], ['pm10', 1], ['o3', 1], ['no2', 1], ['co', 10]]) { const E = escalas(EPA, [k])[k]; for (let i = 0; i < 4000; i++) { const v = Math.round(i * paso * 10) / 10; assert.equal(cat(E, v), EPA.sub(k, v).level, `${k} ${v}`) } }
});

test('la gráfica redondea una sola vez, igual que la ficha', async () => {
  const { armar } = await import('../netlify/lib/series.mjs');
  const s = armar(0, 1, () => ({ r: { n: 76, color: '#FFFF00', valores: [{ k: 'pm10', v: 48.49, color: '#FFFF00' }] }, simple: { ch4: 0.043, temperatura: 21.26 } })).series;
  assert.deepEqual([s.pm10[0][0], s.ch4[0][0], s.temperatura[0][0]], [48, 0.04, 21.3]);
});

test('rosa de los vientos: corrige con brújula y declinación, y la calma no cuenta en los rumbos', async () => {
  const { rosa } = await import('../netlify/lib/chaak.mjs'), t = 1798498800;
  const f = (i, v, d) => ({ timestamp: t - i * 60, wind_speed: v, wind_direction: d, compass: 305 });
  const r = rosa([f(1, 1.5, 100), f(2, 1.5, 101), f(3, 3, 99), f(4, .2, 200), f(2000, 5, 10)], t, 3.9); // 100 + 305 + 3.9 = 48.9, NE
  assert.equal(r.lecturas, 4); assert.equal(r.medibles, 3); assert.deepEqual(r.rumbos[2], [0, 2, 1, 0]);
  assert.ok(Math.abs(r.reciente.d - 48.6) < 1); assert.equal(rosa([f(1, 1, 1)], t, undefined), null);
});

test('viento de CHAAK en el mapa: con rumbo si es claro, sin rumbo en calma', async () => {
  const { conViento } = await import('../netlify/lib/chaak.mjs'), t = 1798498800, o = { lat: 19.41, lon: -99.17 };
  const L = v => [1, 2, 3, 4].map(i => ({ timestamp: t - i * 60, wind_speed: v, wind_direction: 100, compass: 305 }));
  assert.ok(Math.abs(conViento(o, L(1.5), t).vientoReciente.d - 48.9) < .1); assert.equal(conViento(o, L(.2), t).vientoReciente.d, undefined); assert.equal(conViento(o, [], t), o);
  const { chaak } = await import('../netlify/lib/chaak.mjs'); // El aviso «Sin orientar» sigue a la brújula del equipo, y sin ese dato sale.
  const s = compass => chaak('WS_900', { timestamp: t, fixed_gps: '19.41,-99.17', compass }, t).sinOrientar;
  assert.deepEqual([306, undefined, 0, 356, 5, 90, 180].map(s), [true, true, false, false, false, true, true]);
});

test('hasta el minuto 20 la red oficial no da índice con la hora que está llegando, y se usa la anterior', async () => {
  const { deLaHora } = await import('../netlify/lib/oficiales.mjs'), h18 = Date.parse('2026-12-28T18:00:00-06:00') / 1000, h17 = h18 - 3600, x = (h, value) => ({ timestamp: `2026-12-28 ${h}:00`, value });
  const s = { station_id: 'GAM', station_name: 'GAM', latitude: '19.48', longitude: '-99.09', reading_status: 'current', reading_time_UTC6: '2026-12-28 18:00', pollutants: { pm10: { avg_12h: { value: 18.6 } } } }, e = estacion(s, h18 + 19 * 60);
  assert.deepEqual([e.enLinea, e.pendiente, e.n, e.hora], [true, h18, undefined, undefined]); assert.equal(estacion(s, h18 + 20 * 60).hora, h18);
  const L = [['GAM', 'o3', [x('17', 94)]], ['GAM', 'pm10', [x('17', 53.5), x('18', 18.6)]], ['GAM', 'wind_speed', [x('17', 2), x('18', null)]], ['GAM', 'wind_direction', [x('17', 90)]]], g = deLaHora(L, h17).estaciones.GAM;
  assert.deepEqual([g.hora, g.max, g.viento.d], [h17, 'o3', 90]); assert.ok(g.n > 100);
  assert.equal(deLaHora([...L, ['GAM', 'no2', null]], h17).estaciones.GAM.n, undefined); // falló un contaminante: sin índice
  const H = m => historial({ o3: [x('17', 94)], pm10: [x('17', 53.5), x('18', 18.6)] }, h18 + m * 60).fin; assert.deepEqual([H(5), H(25)], [h17, h18]);
});

test('viento: el campo da lo medido en la estación, va hacia el lado contrario de donde viene y no inventa lejos', async () => {
  globalThis.window = {}; await import('../publico/viento.js'); const f = window.CAPAVIENTO.campo([{ lat: 19.4, lon: -99.1, v: 2, d: 90 }, { lat: 19.6, lon: -99.1, v: 3, d: 0 }]);
  const w = f(19.4, -99.1); assert.ok(w.u < -1.9 && Math.abs(w.v) < .2); assert.equal(f(14.6, -90.5), null);
  const e = estacion({ station_id: 'GAM', station_name: 'GAM', latitude: '19.48', longitude: '-99.09', reading_status: 'current', reading_time_UTC6: '2026-12-28 17:00', pollutants: {}, meteorological: { wind_speed: { avg_1h: { value: 2.3 } }, wind_direction: { avg_1h: { value: 0 } } } });
  assert.deepEqual([e.viento.v, e.viento.d], [2.3, 0]);
});
