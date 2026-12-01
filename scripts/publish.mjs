import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'dist', 'index.html');
const destination = path.join(root, 'index.html');

if (!fs.existsSync(source)) {
  console.error('Build output not found. Run vite build first.');
  process.exit(1);
}

fs.copyFileSync(source, destination);
const size = fs.statSync(destination).size;
console.log(`Published ${path.relative(root, destination)} (${(size / 1024).toFixed(1)} KB)`);
