// Converts the original assignment workbook into public/data/campusfest_2025.json.
// Usage: npm run build:data   (or: node scripts/build-data.mjs <in.xlsx> <out.json>)
import fs from 'node:fs';
import XLSX from 'xlsx';
import { normalizeWorkbook } from './normalize.js';

const [inPath = 'Attendee_Dataset.xlsx', outPath = 'campusfest_2025.json'] = process.argv.slice(2);
const wb = XLSX.read(fs.readFileSync(inPath));
const { dataset, warnings } = normalizeWorkbook(wb, XLSX, 'CampusFest 2025 attendee dataset (original assignment file)');
warnings.forEach((w) => console.warn('warning:', w));
fs.writeFileSync(outPath, JSON.stringify(dataset));
for (const [k, v] of Object.entries(dataset)) if (Array.isArray(v)) console.log(k.padEnd(14), v.length);
console.log('wrote', outPath, (fs.statSync(outPath).size / 1e6).toFixed(2), 'MB');
