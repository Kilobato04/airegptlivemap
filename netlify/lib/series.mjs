// Forma común del historial de un punto: `fin` es la hora en que cierra la última barra (segundos UTC). Cada serie va de la
// hora más vieja a la más reciente, con null donde falta. Una variable sin un solo dato no se manda.
// Los mismos decimales que enseña la página. Se redondea una sola vez: 48.49 no debe pasar por 48.5 y salir 49 en la gráfica y 48 en la ficha.
const DECIMALES = { temperatura: 1, viento: 1, lluvia: 1, nh3: 1, ch4: 2 }, redondea = (k, v, n = DECIMALES[k] || 0) => { const d = 10 ** n; return Math.round(v * d) / d };

// Categorías de cada contaminante para pintar su línea: [nombre, color, límite superior, corte]. El corte va entre el límite y el
// siguiente valor posible, para que un valor igual al límite quede en su categoría. El CO del AQI se trunca de 100 en 100 ppb,
// y su O3 de 8 h no llega a la sexta categoría.
export const escalas = (I, ks) => Object.fromEntries(ks.map(k => {
  const q = I.quiebres(k).slice(0, I.id === 'epa' && k === 'o3' ? 4 : 5), m = k === 'co' ? I.id === 'epa' ? 99.5 : 5 : I.decimales[k] ? .05 : .5;
  return [k, I.LEY.slice(0, q.length + 1).map((c, i) => [c.label, c.color, q[i] ?? null, q[i] == null ? null : q[i] + m])];
}));

// `mas`: decimales propios del índice; el AQI usa uno en PM2.5.
export function armar(fin, horas, hora, mas = {}) {
  const H = Array.from({ length: horas }, (_, i) => hora(i) || {}), series = {};
  const pon = (k, i, v) => { (series[k] ??= Array(horas).fill(null))[i] = v };
  H.forEach((x, i) => {
    if (x.r) { pon('indice', i, [x.r.n, x.r.color]); for (const q of x.r.valores) pon(q.k, i, [redondea(q.k, q.v, mas[q.k]), q.color]) }
    // Lo que no tiene categoría: clima y gases fuera del índice.
    for (const [k, v] of Object.entries(x.simple || {})) if (v != null) pon(k, i, [redondea(k, v)]);
  });
  return { fin, horas, series };
}
