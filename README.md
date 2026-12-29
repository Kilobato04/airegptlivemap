# Red Smability

Mapa público en tiempo real de los equipos Smability (Ciudad de México, Guadalajara y Ciudad de Guatemala) y de la red oficial del Valle de México. Dirección prevista: https://map.smability.io

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `publico/` | Lo que ve el navegador: página, estilos y mapa. Es lo único que se publica. |
| `netlify/functions/red.mjs` | `GET /api/red`: equipos Smability y estaciones oficiales con su índice. Copia de 60 s en Netlify. |
| `netlify/functions/historial.mjs` | `GET /api/historial/CUT` o `/SMAA_004`: índice, contaminantes, temperatura y humedad por hora. 48 horas en Smability y 36 en la red oficial, que es lo que entrega su API. |
| `netlify/lib/registro.mjs` | Equipos y ciudades. **Salen todos los SMAA y CHAAK, también los nuevos;** para quitar uno, agrégalo a `OCULTOS`. |
| `netlify/lib/smaa-ias.js`, `netlify/lib/visor/` | Cálculo del IAS y del AQI. Son copias exactas del visor (`smaa-movil`): se cambian allá y se copian aquí. |
| `pruebas/` | Pruebas y servidor local. |
| `network/`, `assets/`, `docs/`, `mapbackup.html`, `.cpanel.yml` | Versión anterior, en cPanel. Se quita cuando el dominio nuevo esté activo. |

## Cómo se calcula

- **Smability:** promedios por hora del equipo, con el mismo cálculo que el visor. El índice sale de la ubicación actual de cada equipo: IAS (NOM-172-SEMARNAT-2023) en México y AQI de la EPA en Guatemala, Colombia y el resto de Centro y Sudamérica. Sin señal: 1 hora sin datos.
- **Sin coordenadas:** el equipo va en la nota «Por ubicar» de la lista y pasa solo al mapa cuando la API trae su posición.
- **CHAAK:** clima, sin índice.
- **Legacy:** equipos de la plataforma anterior que aún no están en la API de equipos. Salen con esa etiqueta solo mientras la API de aire traiga datos suyos.
- **Red oficial:** los promedios de la API de aire, evaluados con la misma tabla. El índice que trae esa API no se usa, porque evalúa el PM10 con los límites de PM2.5 y sale más alto.
- El número de 0 a 200 del IAS es una conversión que no es parte de la norma; arriba se muestra «+200».

## Publicar en Netlify

1. **Add new project > Import an existing project > GitHub** y elige este repositorio. La configuración ya viene en `netlify.toml`.
2. En **Environment variables** agrega `MAPBOX_TOKEN` (token público de la cuenta dueña del estilo, `ESTILO` en `publico/mapa.js`), `SMAA_API_URL`, `CHAAK_API_URL` y `AIRE_API_URL`. Las direcciones no están en el código porque el repositorio es público. `SMAA_API_KEY` y `CHAAK_API_KEY` son opcionales, para cuando AWS pida llave.
3. En **Domain management** agrega `map.smability.io` y en el DNS crea un CNAME `map` hacia `<nombre>.netlify.app`.
4. Si el token de Mapbox tiene restricción de URL, agrega el dominio nuevo.

## Probar en local

Node 22 o posterior:

```bash
MAPBOX_TOKEN=pk.… SMAA_API_URL=https://… CHAAK_API_URL=https://… AIRE_API_URL=https://… node pruebas/servidor.mjs   # http://localhost:8080
node --test pruebas/red.test.mjs
```
