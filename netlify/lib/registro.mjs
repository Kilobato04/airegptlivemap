// Equipos Smability del mapa. Salen todos los SMAA y CHAAK de sus API, también los nuevos. Para quitar uno, agrega su número a OCULTOS:
// deja de aparecer en el mapa y en su historial.
export const OCULTOS = [];
export const visible = id => !OCULTOS.includes(id);
export const esSmaa = id => /^SMAA_\d+$/.test(id) && visible(id);
export const esChaak = id => /^WS_\d+$/.test(id) && visible(id);

// Igual que ZONAS del visor (smaa-movil, netlify/lib/registro.mjs). `indice` es el que usa el visor en cada ciudad:
// 'mx', IAS de la NOM-172-SEMARNAT-2023; 'epa', AQI de la EPA. `declinacion` (grados, este positivo; WMM, diciembre de 2026) corrige la
// dirección del viento; una ciudad sin ella no muestra la rosa de los vientos.
export const ZONAS = [
  { nombre: 'Ciudad de México', lat: 19.4113, lon: -99.1686, radio: 100, indice: 'mx', declinacion: 3.9 },
  { nombre: 'Guadalajara', lat: 20.6767, lon: -103.3475, radio: 100, indice: 'mx' },
  { nombre: 'Ciudad de Guatemala', lat: 14.6133, lon: -90.5353, radio: 100, indice: 'epa' },
  { nombre: 'Colombia', lat: 2.9534, lon: -76.6964, radio: 100, indice: 'epa', declinacion: -6.8 }
];

// Equipos con un índice propio en el visor (SITIOS de smaa-movil), distinto al de la ciudad donde están: SMAA_017 va a Colombia y
// solo mide partículas, así que abre con AQI de la EPA.
export const INDICE_PROPIO = { SMAA_017: 'epa' };
export const indiceDe = (id, zona) => INDICE_PROPIO[id] || zona?.indice || 'mx';

// Estaciones de clima que aún no se orientan al norte: su dirección del viento lleva el aviso «Sin orientar». Al orientar una, se quita de aquí.
export const SIN_ORIENTAR = ['WS_900'];

const RAD = Math.PI / 180;
export function km(a, b, c, d) {
  const x = Math.sin((c - a) * RAD / 2) ** 2 + Math.cos(a * RAD) * Math.cos(c * RAD) * Math.sin((d - b) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
export const zonaDe = (lat, lon) => ZONAS.find(z => km(lat, lon, z.lat, z.lon) <= z.radio) || null;
