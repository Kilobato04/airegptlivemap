// AQI de la EPA para un equipo fijo, con la misma forma que IASFIJO.MX de ias.js para poder intercambiarlos. Sin DOM.
// Fuente: 40 CFR 58, apéndice G, y «Technical Assistance Document for the Reporting of Daily Air Quality» (EPA, mayo de 2026).
//   PM2.5 y PM10: NowCast de 12 h, con datos en 2 de las 3 horas más recientes. O3: promedio de 8 h; el de 1 h solo cuenta
//   desde 0.125 ppm y si da un valor mayor. CO: promedio de 8 h. NO2: promedio de 1 h. Los de 8 h piden 6 horas o más.
// La EPA usa para el O3 de cada hora un NowCast estadístico aparte; aquí se usa el promedio de 8 h, que es el del AQI diario.
((raiz, crea) => {
  if (typeof module === 'object' && module.exports) module.exports = crea();
  else raiz.AQIEPA = crea();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const LEY = [['Buena', '#00E400', '0 a 50'], ['Moderada', '#FFFF00', '51 a 100'], ['Dañina para grupos sensibles', '#FF7E00', '101 a 150'],
    ['Dañina', '#FF0000', '151 a 200'], ['Muy dañina', '#8F3F97', '201 a 300'], ['Peligrosa', '#7E0023', '301 o más']]
    .map(([label, color, rango], i) => ({ level: i + 1, label, color, rango }));
  const INDICE = [[0, 50], [51, 100], [101, 150], [151, 200], [201, 300], [301, 500]];
  // Límite superior de cada categoría y paso con el que se trunca, en las unidades del equipo (gases en ppb). El O3 de 8 h
  // no define valores de 301 o más, y el de 1 h no define valores menores a 101.
  const T = {
    pm25: { paso: .1, sup: [9, 35.4, 55.4, 125.4, 225.4, 325.4] },
    pm10: { paso: 1, sup: [54, 154, 254, 354, 424, 604] },
    o3: { paso: 1, sup: [54, 70, 85, 105, 200] },
    o3h: { paso: 1, sup: [null, 124, 164, 204, 404, 604] },
    no2: { paso: 1, sup: [53, 100, 360, 649, 1249, 2049] },
    co: { paso: 100, sup: [4400, 9400, 12400, 15400, 30400, 50400] }
  };
  const VENTANA = { pm25: 'NowCast de 12 h', pm10: 'NowCast de 12 h', o3: 'Promedio de 8 h', no2: 'Promedio de 1 h', co: 'Promedio de 8 h' };
  const media = a => a.reduce((x, y) => x + y, 0) / a.length;

  // Subíndice de una concentración en las unidades del equipo, o null si la tabla no la define.
  function sub(t, v) {
    const { paso, sup } = T[t], c = Math.floor(v / paso + 1e-6) * paso;
    let i = sup.findIndex(s => s != null && c <= s + 1e-6);
    if (t === 'o3h' && i === 1) return null;
    if (i < 0) { if (t === 'o3') return { c, n: 300, level: 5 }; i = 5 } // sobre 500 sigue la misma recta de 301 a 500
    const a = i ? sup[i - 1] + paso : 0, [n0, n1] = INDICE[i];
    return { c, n: Math.round(n0 + (n1 - n0) * (c - a) / (sup[i] - a) + 1e-9), level: i + 1 };
  }
  // `c`: 12 promedios horarios, del más reciente al más antiguo; null donde faltan.
  function nowcast(c) {
    if (c.slice(0, 3).filter(v => v != null).length < 2) return null;
    const v = c.filter(x => x != null), mx = Math.max(...v), w = mx ? Math.max(.5, Math.min(...v) / mx) : 1;
    let a = 0, b = 0;
    c.forEach((x, i) => { if (x != null) { a += x * w ** i; b += w ** i } });
    return a / b;
  }
  const ult = (de, k, h, n) => Array.from({ length: n }, (_, i) => de(k, h - i) ?? null);
  function base(de, k, h) {
    if (k === 'pm25' || k === 'pm10') return nowcast(ult(de, k, h, 12));
    if (k === 'no2') return de(k, h) ?? null;
    const v = ult(de, k, h, 8).filter(x => x != null);
    return v.length >= 6 ? media(v) : null;
  }
  // `v` es la concentración que se compara con la tabla, ya truncada; en CO se deja en ppb enteros, porque su paso es de 100 ppb. `hora` es el O3 de 1 h.
  function peor(valores, hora, extra) {
    const por = {}; // en las filas, la tercera categoría va abreviada para que quepa en un celular
    valores.forEach(([k, v]) => {
      let s = v == null ? null : sub(k, v), ventana;
      if (k === 'o3' && hora != null) { const u = sub('o3h', hora); if (u && (!s || u.n > s.n)) { s = u; ventana = 'Promedio de 1 h' } }
      if (s) por[k] = { v: k === 'co' ? Math.floor(v + 1e-6) : s.c, n: s.n, level: s.level, category: s.level === 3 ? 'Grupos sensibles' : LEY[s.level - 1].label, color: LEY[s.level - 1].color, ventana };
    });
    const ks = Object.keys(por); if (!ks.length) return null;
    const max = ks.reduce((a, b) => por[b].n > por[a].n ? b : a), p = por[max];
    return { ...extra, n: p.n, max, nivel: p.level, categoria: LEY[p.level - 1].label, color: p.color, resp: ks.filter(k => por[k].n === p.n), por };
  }
  const indice = (de, ks, h) => peor(ks.map(k => [k, base(de, k, h)]), ks.includes('o3') ? de('o3', h) : null, { h });

  // Exposición en un recorrido: los promedios del recorrido, o de un tramo, van directo a la tabla.
  const expo = v => peor(Object.keys(VENTANA).map(k => [k, v[k] ?? null]), v.o3 ?? null, {});

  // Reporte del día que empieza en la hora `h0`: PM, promedio de 24 h; NO2, hora más alta; O3, máximo de los promedios de 8 h que
  // empiezan entre las 7:00 y las 23:00; CO, máximo de los que terminan en el día. Pide 18 horas.
  function diario(de, ks, h0) {
    const H = Array.from({ length: 24 }, (_, i) => h0 + i), max = a => { const v = a.filter(x => x != null); return v.length ? Math.max(...v) : null };
    const hs = k => H.map(h => de(k, h) ?? null), hay = k => hs(k).filter(x => x != null).length >= 18;
    return peor(ks.map(k => [k, !hay(k) ? null : k === 'pm25' || k === 'pm10' ? media(hs(k).filter(x => x != null)) : k === 'no2' ? max(hs(k))
      : max((k === 'o3' ? H.slice(7).map(h => h + 7) : H).map(h => base(de, k, h)))]), ks.includes('o3') && hay('o3') ? max(hs('o3')) : null, { h: h0 });
  }
  const GS = 'Con enfermedades del corazón o los pulmones, personas mayores, niñas, niños, adolescentes y gestantes', T0 = 'Todas las personas', D = 'Las demás personas';
  // Resumen de los avisos de la EPA por categoría: [a quién, mensaje].
  const MENSAJES = [
    [[T0, 'Es buen momento para estar al aire libre.']],
    [['Personas inusualmente sensibles', 'Considera actividades más cortas y menos intensas al aire libre. Atiende síntomas como tos o falta de aire.'], [D, 'Es buen momento para estar al aire libre.']],
    [[GS, 'Haz actividades más cortas y menos intensas al aire libre, con más descansos. Con asma, sigue tu plan de tratamiento. Si tienes palpitaciones, falta de aire o cansancio inusual, consulta a tu médico.'], [D, 'Puedes realizar actividades al aire libre.']],
    [[GS, 'Evita las actividades largas o intensas al aire libre. Hazlas en interiores o en otro momento.'], [D, 'Reduce las actividades largas o intensas al aire libre y toma más descansos.']],
    [[GS, 'Evita toda actividad física al aire libre. Hazla en interiores o en otro momento.'], [D, 'Evita las actividades largas o intensas al aire libre. De preferencia, hazlas en interiores.']],
    [[GS, 'Permanece en interiores y con poca actividad.'], [D, 'Evita toda actividad física al aire libre.']]
  ];
  const quiebres = k => T[k].sup.slice(0, 5);
  // Lugar en una barra de seis tramos iguales, de 0 a 100.
  const lugar = p => { const [a, b] = INDICE[p.level - 1]; return (p.level - 1 + Math.min(1, (p.n - a) / (b - a))) / 6 * 100 };
  return { id: 'epa', sigla: 'AQI', LEY, VENTANA, MENSAJES, decimales: { pm25: 1 }, base, sub, nowcast, expo, indice, diario, quiebres, lugar };
});
