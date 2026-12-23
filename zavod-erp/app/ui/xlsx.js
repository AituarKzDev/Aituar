// Excel без чужих библиотек: читает .xlsx и .csv, пишет .xlsx. Файл .xlsx — это zip с таблицами в XML.
import { S } from './api.js';
import { toast } from './dom.js';
import { esc, today, to1251 } from '../core/util.js';

// ————— сохранить файл —————
export async function download(name, blob) {
  if (S.mode === 'demo') {
    const d = window.claude?.use ? await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 4000))]).catch(() => null) : null;
    if (d) { try { await d.save({ filename: name, data: blob }); toast('Файл сохранён: ' + name); } catch { toast('Файл не сохранён', 'info'); } return; }
    if (window.claude) return toast('В этом окне демо не может сохранять файлы. В рабочей программе файл скачается.', 'info');
  }
  const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); toast('Файл сохранён: ' + name);
}

const enc = new TextEncoder(), dec = new TextDecoder();
let CRC; const crc = b => { CRC ??= Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }); let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const pipe = async (b, S1) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(S1)).arrayBuffer());

async function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const raw = enc.encode(text), nm = enc.encode(name), pack = await pipe(raw, new CompressionStream('deflate-raw')), c = crc(raw), hd = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [8, 8, 2], [10, 0, 2], [12, 0x5a21, 2], [14, c, 4], [18, pack.length, 4], [22, raw.length, 4], [26, nm.length, 2], [28, 0, 2]].forEach(([o, v, n]) => n === 4 ? hd.setUint32(o, v, true) : hd.setUint16(o, v, true));
    const cd = new DataView(new ArrayBuffer(46)); [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [10, 8, 2], [12, 0, 2], [14, 0x5a21, 2], [16, c, 4], [20, pack.length, 4], [24, raw.length, 4], [28, nm.length, 2], [42, at, 4]].forEach(([o, v, n]) => n === 4 ? cd.setUint32(o, v, true) : cd.setUint16(o, v, true));
    parts.push(hd.buffer, nm, pack); dir.push(cd.buffer, nm); at += 30 + nm.length + pack.length;
  }
  const size = dir.reduce((a, b) => a + b.byteLength, 0), end = new DataView(new ArrayBuffer(22)); [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, at, 4]].forEach(([o, v, n]) => n === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true));
  return new Blob([...parts, ...dir, end.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const colName = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const serial = d => { const [y, m, dd] = d.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, dd) / 864e5) + 25569; };

/** sheets: [{name, rows}]. Ячейка: текст, число, {d:'ГГГГ-ММ-ДД'}; {b: значение} — жирным. Первая строка — шапка. */
export async function makeXlsx(sheets) {
  const cell = (v, r, c, head) => {
    let b = head; if (v && typeof v === 'object' && 'b' in v) { v = v.b; b = true; } const ref = colName(c) + (r + 1); if (v == null || v === '') return '';
    if (typeof v === 'object' && v.d !== undefined) return v.d ? `<c r="${ref}" s="2"><v>${serial(v.d)}</v></c>` : '';
    if (typeof v === 'number') return `<c r="${ref}" s="${b ? 4 : Number.isInteger(v) ? 0 : 3}"><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr" s="${b ? 1 : 0}"><is><t xml:space="preserve">${esc(String(v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ''))}</t></is></c>`;
  };
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/', files = [
    ['[Content_Types].xml', X + `<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', X + `<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', X + `<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', X + `<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId99" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', X + `<styleSheet xmlns="${NS}spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
  ];
  sheets.forEach((s, i) => {
    const w = []; for (const r of s.rows.slice(0, 300)) r.forEach((v, c) => { const l = v == null ? 0 : typeof v === 'object' ? 11 : String(v).length; w[c] = Math.min(60, Math.max(w[c] || 8, l + 2)); });
    files.push([`xl/worksheets/sheet${i + 1}.xml`, X + `<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${w.length ? `<cols>${w.map((x, c) => `<col min="${c + 1}" max="${c + 1}" width="${x || 8}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${s.rows.map((r, k) => `<row r="${k + 1}">${r.map((v, c) => cell(v, k, c, k === 0)).join('')}</row>`).join('')}</sheetData></worksheet>`]);
  });
  return zip(files);
}
/** Текстовый файл в кодировке windows-1251 — её ждут банки. */
export async function saveText(name, text) { await download(name, new Blob([to1251(text)], { type: 'text/plain;charset=windows-1251' })); }
export async function saveTable(name, rows) { await download(`${name.replace(/[\\/:*?"<>|]/g, ' ')} ${today()}.xlsx`, await makeXlsx([{ name, rows }])); }

// ————— прочитать файл —————
async function unzip(buf) {
  const v = new DataView(buf), b = new Uint8Array(buf); let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Object.assign(new Error('Это не файл .xlsx'), { user: true });
  const n = v.getUint16(e + 10, true), out = new Map(); let p = v.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) { const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), l = v.getUint16(p + 28, true), x = v.getUint16(p + 30, true), c = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true), name = dec.decode(b.subarray(p + 46, p + 46 + l)), from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true); out.set(name, () => how ? pipe(b.subarray(from, from + size), new DecompressionStream('deflate-raw')) : b.subarray(from, from + size)); p += 46 + l + x + c; }
  return out;
}
/** Файл → строки таблицы (массив массивов), у каждой строки её номер в файле — n. Кодировку CSV определяет сама: UTF-8 или Windows-1251. */
export async function readTable(file) {
  const buf = await file.arrayBuffer(), head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (head[0] === 0xD0 && head[1] === 0xCF) throw Object.assign(new Error('Это старый формат .xls. Откройте файл в Excel и сохраните как .xlsx.'), { user: true });
  if (!(head[0] === 0x50 && head[1] === 0x4B)) return csv(readText(buf));
  const z = await unzip(buf), xml = async n => { const f = z.get(n); return f ? new DOMParser().parseFromString(dec.decode(await f()), 'application/xml') : null; }, tags = (el, t) => [...el.getElementsByTagNameNS('*', t)];
  const wb = await xml('xl/workbook.xml'), rel = await xml('xl/_rels/workbook.xml.rels'), id = tags(wb, 'sheet')[0]?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'), target = tags(rel, 'Relationship').find(r => r.getAttribute('Id') === id)?.getAttribute('Target') || 'worksheets/sheet1.xml';
  const sst = await xml('xl/sharedStrings.xml'), strs = sst ? tags(sst, 'si').map(si => tags(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
  const sheet = await xml(target.startsWith('/') ? target.slice(1) : 'xl/' + target); if (!sheet) throw Object.assign(new Error('В файле не нашёлся лист с таблицей'), { user: true });
  const rows = []; for (const r of tags(sheet, 'row')) {
    const row = []; for (const c of tags(r, 'c')) { const ref = (c.getAttribute('r') || '').replace(/\d/g, ''); let i = 0; for (const ch of ref) i = i * 26 + ch.charCodeAt(0) - 64; const t = c.getAttribute('t'), raw = tags(c, 'v')[0]?.textContent; row[ref ? i - 1 : row.length] = t === 's' ? strs[raw] : t === 'inlineStr' ? tags(c, 't').map(x => x.textContent).join('') : t === 'str' || t === 'e' ? raw : t === 'b' ? (raw === '1' ? 'Да' : 'Нет') : raw == null ? '' : Number(raw); }
    const k = Number(r.getAttribute('r')) - 1; rows[Number.isFinite(k) && k >= 0 ? k : rows.length] = Array.from(row, x => x ?? '');
  }
  return Array.from(rows, (x, i) => Object.assign(x || [], { n: i + 1 })).filter(r => r.some(x => x !== ''));
}
/** Текст файла: UTF-8, если читается без ошибок, иначе Windows-1251. */
export function readText(buf) { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, ''); } catch { return new TextDecoder('windows-1251').decode(buf); } }
export function csv(text) {
  const first = text.slice(0, 2000).split('\n')[0], sep = ['\t', ';', ','].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0], rows = [[]]; let cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"' && !cur) q = true; else if (c === sep) { rows.at(-1).push(cur); cur = ''; } else if (c === '\n') { rows.at(-1).push(cur.replace(/\r$/, '')); cur = ''; rows.push([]); } else cur += c; }
  rows.at(-1).push(cur); return rows.map((r, i) => Object.assign(r.map(x => x.trim()), { n: i + 1 })).filter(r => r.some(Boolean));
}
/** Кнопка выбора файла. */
export function pickFile(accept) { return new Promise(done => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => done(i.files[0] || null); i.oncancel = () => done(null); i.click(); }); }
