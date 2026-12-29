// Viento medido: campo interpolado entre estaciones y líneas que lo siguen. Es la animación de map.airegpt.ai (viento-aire.js), llevada a Mapbox GL.
window.CAPAVIENTO = (() => {
'use strict';
// Tonos azules y no los de la calidad del aire, para no confundir. Mismos rangos que la rosa de los vientos, en m/s.
const RANGOS = [['0 a 1', '#7fb2e5', 1], ['1 a 2', '#3b82d6', 2], ['2 a 4', '#1d4ea3', 4], ['4 o más', '#0b1f4d', Infinity]];
const PASO = 16, COLA = 16, TRAMOS = 4, ALCANCE = 13; // a más de 13 km de una estación no se dibuja: ahí nadie midió
const nivel = v => RANGOS.findIndex(r => v < r[2]);

// `puntos`: [{ lat, lon, v, d }]; `d` es de dónde viene. Devuelve f(lat, lon) = { u, v }, u hacia el este y v hacia el norte, o null.
function campo(puntos) {
  const P = puntos.map(p => ({ lat: p.lat, lon: p.lon, s: p.v, x: -Math.sin(p.d * Math.PI / 180), y: -Math.cos(p.d * Math.PI / 180) }));
  return (lat, lon) => {
    const kx = 111.32 * Math.cos(lat * Math.PI / 180); let w = 0, s = 0, x = 0, y = 0, cerca = Infinity;
    for (const p of P) { const d = ((p.lat - lat) * 110.57) ** 2 + ((p.lon - lon) * kx) ** 2, q = 1 / (d + 4) ** 2; cerca = Math.min(cerca, d); w += q; s += q * p.s; x += q * p.s * p.x; y += q * p.s * p.y }
    if (cerca > ALCANCE ** 2) return null;
    const largo = Math.hypot(x, y) || 1, v = s / w; return { u: x / largo * v, v: y / largo * v };
  };
}

class Capa {
  constructor(mapa) {
    this.mapa = mapa; this.lienzo = document.createElement('canvas'); this.lienzo.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
    this.quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.mueve = () => this.sigue(); this.acomoda = () => this.acomodar(); this.cuadro = this.cuadro.bind(this);
  }
  mostrar(puntos) {
    this.f = campo(puntos);
    if (this.activa) { this.calcular(); if (this.quieto) this.fijo(); return }
    this.activa = true; this.lineas = [];
    this.mapa.getCanvas().after(this.lienzo); // debajo de los marcadores
    this.mapa.on('move', this.mueve); this.mapa.on('moveend', this.acomoda); this.mapa.on('resize', this.acomoda);
    this.acomodar(); this.antes = performance.now();
    if (!this.quieto) this.pendiente = requestAnimationFrame(this.cuadro);
  }
  quitar() {
    if (!this.activa) return; this.activa = false; cancelAnimationFrame(this.pendiente);
    this.mapa.off('move', this.mueve); this.mapa.off('moveend', this.acomoda); this.mapa.off('resize', this.acomoda); this.lienzo.remove();
  }
  // Al arrastrar, el lienzo va con el mapa. Al acercar o alejar se oculta, y vuelve al terminar.
  sigue() {
    if (Math.abs(this.mapa.getZoom() - this.zoom) > .002) return this.lienzo.style.visibility = 'hidden';
    const p = this.mapa.project(this.ancla); this.lienzo.style.transform = `translate(${p.x}px,${p.y}px)`;
  }
  acomodar() {
    const c = this.mapa.getContainer(), ancho = c.clientWidth, alto = c.clientHeight, e = Math.min(devicePixelRatio || 1, 2), zoom = this.mapa.getZoom();
    if (this.ancla && Math.abs(zoom - this.zoom) <= .002) { const { x, y } = this.mapa.project(this.ancla); for (const l of this.lineas) { l.x += x; l.y += y; for (let i = 0; i < l.cola.length; i += 2) { l.cola[i] += x; l.cola[i + 1] += y } } }
    else this.lineas = [];
    Object.assign(this, { ancho, alto, zoom, ancla: this.mapa.unproject([0, 0]) });
    this.lienzo.width = ancho * e; this.lienzo.height = alto * e; Object.assign(this.lienzo.style, { width: `${ancho}px`, height: `${alto}px`, transform: '', visibility: '' });
    this.ctx = this.lienzo.getContext('2d'); this.ctx.scale(e, e); this.calcular();
    const n = Math.min(1400, Math.round(ancho * alto / 650)); this.lineas.length = Math.min(this.lineas.length, n);
    while (this.lineas.length < n) { const l = this.nacer({}); l.vida *= Math.random(); this.lineas.push(l) }
    if (this.quieto) this.fijo();
  }
  // El campo se calcula una vez por vista, en una malla de 16 px.
  calcular() {
    const nx = this.nx = Math.ceil(this.ancho / PASO) + 2, ny = Math.ceil(this.alto / PASO) + 2; this.U = new Float32Array(nx * ny).fill(NaN); this.V = new Float32Array(nx * ny).fill(NaN);
    for (let y = 0, k = 0; y < ny; y++) for (let x = 0; x < nx; x++, k++) { const p = this.mapa.unproject([x * PASO, y * PASO]), w = this.f(p.lat, p.lng); if (w) { this.U[k] = w.u; this.V[k] = w.v } }
  }
  nacer(l) { l.x = Math.random() * this.ancho; l.y = Math.random() * this.alto; l.vida = 1.5 + Math.random() * 3; l.cola = []; return l }
  cuadro(t) { if (!this.activa) return; this.pendiente = requestAnimationFrame(this.cuadro); const dt = Math.min(.05, Math.max(0, (t - this.antes) / 1000)); this.antes = t; this.avanza(dt); this.pinta() }
  // Con «reducir movimiento» en el teléfono, las mismas líneas sin animar.
  fijo() { for (let i = 0; i < 24; i++) this.avanza(.05); this.pinta() }
  avanza(dt) {
    const { U, V, nx, ancho, alto } = this;
    for (const l of this.lineas) {
      l.vida -= dt; if (l.vida <= 0 || l.x < 0 || l.y < 0 || l.x >= ancho || l.y >= alto) { this.nacer(l); continue }
      const k = Math.floor(l.y / PASO) * nx + Math.floor(l.x / PASO), a = l.x / PASO % 1, b = l.y / PASO % 1, entre = m => (m[k] * (1 - a) + m[k + 1] * a) * (1 - b) + (m[k + nx] * (1 - a) + m[k + nx + 1] * a) * b;
      const u = entre(U), v = entre(V), s = Math.hypot(u, v); if (!Number.isFinite(s)) { this.nacer(l); continue }
      l.s = s; l.cola.push(l.x, l.y); if (l.cola.length > COLA * 2) l.cola.splice(0, 2);
      const x = s ? (12 + 9.4 * s) / s * dt : 0; l.x += u * x; l.y -= v * x;
    }
  }
  pinta() {
    const { ctx } = this, T = RANGOS.map(() => Array.from({ length: TRAMOS }, () => new Path2D()));
    for (const l of this.lineas) {
      const n = l.cola.length / 2; if (n < 2) continue; const trazo = T[nivel(l.s)];
      for (let t = 0; t < TRAMOS; t++) { const de = Math.floor(n * t / TRAMOS), a = Math.min(n - 1, Math.floor(n * (t + 1) / TRAMOS)); if (a <= de) continue; trazo[t].moveTo(l.cola[de * 2], l.cola[de * 2 + 1]); for (let i = de + 1; i <= a; i++) trazo[t].lineTo(l.cola[i * 2], l.cola[i * 2 + 1]) }
    }
    ctx.clearRect(0, 0, this.ancho, this.alto); ctx.lineCap = 'round';
    T.forEach((ts, c) => ts.forEach((p, t) => { ctx.strokeStyle = RANGOS[c][1]; ctx.globalAlpha = (t + 1) / TRAMOS; ctx.lineWidth = 1 + .25 * t; ctx.stroke(p) })); // la cola se desvanece
  }
}
// `d` puede faltar (calma o rumbo muy cambiante): entonces va un aro en vez de la flecha.
// `sinOrientar`: la flecha va en blanco, con el aviso.
// Una flecha por estación, sin estimar nada entre ellas: la misma flecha de map.airegpt.ai, con su velocidad. La punta señala hacia
// dónde va el viento. Sale del borde del marcador, para no taparlo.
class Flechas {
  constructor(mapa) { this.mapa = mapa; this.marcas = [] }
  mostrar(puntos) {
    this.quitar();
    this.marcas = puntos.map(p => {
      const a = p.d == null ? 90 : (p.d + 180) % 360, r = a * Math.PI / 180, e = document.createElement('div'), n = p.d == null ? 38 : 48; e.className = 'flecha'; e.setAttribute('aria-hidden', 'true');
      const fig = p.d == null ? '<circle cx="12" cy="12" r="4" fill="none" class="aro"/>' : `<path d="M12 2l7 19-7-4-7 4z" ${p.sinOrientar ? 'class="pro"' : `fill="${RANGOS[nivel(p.v)][1]}"`}/>`;
      e.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24" style="transform:translate(-50%,-50%) rotate(${Math.round(a)}deg) translateY(${p.d == null ? -21 : -27}px)">${fig}</svg><b style="transform:translate(-50%,-50%) translate(${(Math.sin(r) * n).toFixed(1)}px,${(-Math.cos(r) * n).toFixed(1)}px)">${p.v.toFixed(1)}${p.sinOrientar && p.d != null ? '<small>Sin orientar</small>' : ''}</b>`;
      return Object.assign(new mapboxgl.Marker({ element: e }).setLngLat([p.lon, p.lat]).addTo(this.mapa), { estacion: p.id });
    });
  }
  quitar() { for (const m of this.marcas) m.remove(); this.marcas = [] }
}
return { RANGOS, campo, Capa, Flechas };
})();
