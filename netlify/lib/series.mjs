// Forma común del historial de un punto: `fin` es la hora en que cierra la última barra (segundos UTC). Cada serie va de la
// hora más vieja a la más reciente, con null donde falta. Una variable sin un solo dato no se manda.
export function armar(fin, horas, hora) {
  const H = Array.from({ length: horas }, (_, i) => hora(i) || {}), series = {};
  const pon = (k, i, v) => { (series[k] ??= Array(horas).fill(null))[i] = v };
  H.forEach((x, i) => {
    if (x.r) { pon('indice', i, [x.r.n, x.r.color]); for (const q of x.r.valores) pon(q.k, i, [Math.round(q.v * 10) / 10, q.color]) }
    // Lo que no tiene categoría: clima y gases fuera del índice.
    for (const [k, v] of Object.entries(x.simple || {})) if (v != null) pon(k, i, [Math.round(v * 10) / 10]);
  });
  return { fin, horas, series };
}
