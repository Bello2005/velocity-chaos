// Repeticiones en disco (IndexedDB) y descarga de archivos.
// Si el navegador no deja guardar, todo sigue funcionando en memoria hasta cerrar la página.
let db = null; const mem = new Map(); export const store = { lasting: false };
const wait = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = (t) => new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('sin espacio')); });
const open = () => (db ||= (async () => {
  try { const r = indexedDB.open('velocity-chaos', 1); r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('data'); }; const d = await wait(r); d.onversionchange = () => { d.close(); db = null; }; store.lasting = true; return d; } catch { return null; }
})());
/** Fichas sin los datos pesados, de la más reciente a la más vieja. */
export async function listTapes() { const d = await open(), L = d ? await wait(d.transaction('meta').objectStore('meta').getAll()) : [...mem.values()].map((v) => v.meta); return L.sort((a, b) => b.saved - a.saved); }
export async function putTape(meta, bytes) { const d = await open(); if (!d) { mem.set(meta.id, { meta, bytes: bytes || mem.get(meta.id)?.bytes }); return; } const t = d.transaction(['meta', 'data'], 'readwrite'); t.objectStore('meta').put(meta); if (bytes) t.objectStore('data').put(bytes, meta.id); await done(t); }
export async function getTape(id) { const d = await open(); return d ? wait(d.transaction('data').objectStore('data').get(id)) : mem.get(id)?.bytes; }
export async function delTape(id) { const d = await open(); if (!d) { mem.delete(id); return; } const t = d.transaction(['meta', 'data'], 'readwrite'); t.objectStore('meta').delete(id); t.objectStore('data').delete(id); await done(t); }

// En claude.ai la página vive en un marco que bloquea las descargas normales: ahí se piden por su propio canal
const host = globalThis.claude?.use ? globalThis.claude.use('downloads').catch(() => null) : null;
/** Devuelve '' si salió bien o una frase para mostrar. */
export async function saveFile(name, blob) {
  if (host) {
    const d = await Promise.race([host, new Promise((r) => setTimeout(r, 4000, null))]); if (!d) return 'Aquí no se pueden descargar archivos.';
    try { await d.save({ filename: name, data: blob }); return ''; } catch (e) { return e?.code === 'declined' ? 'Descarga cancelada.' : e?.code === 'rate_limited' ? 'Espera un momento y vuelve a intentar.' : 'No se pudo descargar aquí. Prueba en el navegador de un computador.'; }
  }
  const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); return '';
}
