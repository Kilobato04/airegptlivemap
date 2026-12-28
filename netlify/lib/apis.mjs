// Las direcciones van en variables de entorno de Netlify, porque este repositorio es público.
const pide = async (url, headers = {}) => {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Respondió ${r.status}`);
  return r.json();
};
const base = n => { const u = process.env[n]; if (!u) throw new Error(`Falta la variable ${n}`); return u.replace(/\/+$/, '') };
export async function smaa(params) {
  const h = process.env.SMAA_API_KEY ? { 'x-api-key': process.env.SMAA_API_KEY } : {}, u = `${base('SMAA_API_URL')}?${new URLSearchParams(params)}`;
  // Con muchas consultas juntas da algún 500: se insiste dos veces, con pausa.
  for (let i = 0; ; i++) try { return await pide(u, h) } catch (e) {
    if (i > 1 || !/^Respondió 5/.test(e.message)) throw e;
    await new Promise(r => setTimeout(r, 300 * (i + 1) + Math.random() * 200));
  }
}
export const aire = ruta => pide(`${base('AIRE_API_URL')}/${ruta}`);

// Netlify guarda la respuesta: al visitante le llega al instante y la copia se renueva aparte.
export const json = (estado, cuerpo, segundos = 0) => new Response(JSON.stringify(cuerpo), {
  status: estado,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', 'Netlify-CDN-Cache-Control': segundos ? `public, durable, max-age=${segundos}, stale-while-revalidate=600` : 'no-store' }
});
