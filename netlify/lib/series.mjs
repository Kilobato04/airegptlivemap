// Forma común del historial de un punto: `fin` es la hora en que cierra la última barra (segundos UTC). Cada serie va de la
// hora más vieja a la más reciente, con null donde falta. Una variable sin un solo dato no se manda.
// Los mismos decimales que enseña la página. Se redondea una sola vez: 48.49 no debe pasar por 48.5 y salir 49 en la gráfica y 48 en la ficha.
const DECIMALES = { temperatura: 1, viento: 1, lluvia: 1, nh3: 1, ch4: 2 }, redondea = (k, v) => { const d = 10 ** (DECIMALES[k] || 0); return Math.round(v * d) / d };

export function armar(fin, horas, hora) {
  const H = Array.from({ length: horas }, (_, i) => hora(i) || {}), series = {};
  const pon = (k, i, v) => { (series[k] ??= Array(horas).fill(null))[i] = v };
  H.forEach((x, i) => {
    if (x.r) { pon('indice', i, [x.r.n, x.r.color]); for (const q of x.r.valores) pon(q.k, i, [redondea(q.k, q.v), q.color]) }
    // Lo que no tiene categoría: clima y gases fuera del índice.
    for (const [k, v] of Object.entries(x.simple || {})) if (v != null) pon(k, i, [redondea(k, v)]);
  });
  return { fin, horas, series };
}
