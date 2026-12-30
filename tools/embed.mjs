// Copia cada GLB dentro de un módulo JS (base64) para servidores que no entregan archivos .glb: npm run embed
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../assets/cars/', import.meta.url);
for (const f of readdirSync(dir).filter((f) => f.endsWith('.glb'))) writeFileSync(new URL(f + '.js', dir), `export default '${readFileSync(new URL(f, dir)).toString('base64')}';\n`);
