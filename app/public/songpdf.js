// The sheet of a song as a PDF: title, facts, description, lyrics and score in one file.
// The PDF is written here, with no library: text in the standard fonts (Helvetica) and vector drawings.
// The same file runs in the page and in Node. Characters outside the Western Latin alphabet do not exist
// in the standard PDF fonts: they are written as the nearest letter, or as "?".
import { drawScore } from './sheet.js';
export { solfege } from './sheet.js';

const PAGE = [595.28, 841.89];       // A4, in points
const FONT_IDS = { regular: 'F1', bold: 'F2', italic: 'F3' };
// Widths of characters 32-126, in thousandths of the font size (from Helvetica's public metrics).
const REGULAR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778,
  722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778,
  722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
  278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const CP1252 = {
  '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140,
  'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155,
  'œ': 156, 'ž': 158, 'Ÿ': 159
};
const NEAREST = { '♯': '#', '♭': 'b', '♪': '', '♫': '', '−': '-', '‐': '-', '‑': '-', '′': "'", '″': '"' };

// Text as PDF bytes (WinAnsi encoding).
function bytesOf(text) {
  const out = [];
  for (const char of String(text ?? '')) {
    const code = char.codePointAt(0);
    if ((code >= 32 && code < 127) || (code >= 160 && code <= 255)) out.push(code);
    else if (CP1252[char]) out.push(CP1252[char]);
    else if (code === 9) out.push(32);
    else if (code < 32) continue;
    else if (char in NEAREST) out.push(...bytesOf(NEAREST[char]));
    else {
      const plain = [...char.normalize('NFKD')].filter(part => part.codePointAt(0) >= 32 && part.codePointAt(0) < 127);
      out.push(...(plain.length ? plain.map(part => part.codePointAt(0)) : [63]));
    }
  }
  return out;
}

function byteWidth(byte, table) {
  if (byte >= 32 && byte <= 126) return table[byte - 32];
  if (byte >= 192) {           // an accented letter is as wide as its letter
    const base = String.fromCharCode(byte).normalize('NFD').codePointAt(0);
    if (base >= 32 && base <= 126) return table[base - 32];
  }
  return 556;
}

export function textWidth(text, size = 10, font = 'regular') {
  const table = font === 'bold' ? BOLD : REGULAR;
  return bytesOf(text).reduce((sum, byte) => sum + byteWidth(byte, table), 0) * size / 1000;
}

// A text broken into lines no wider than `width`.
export function wrapText(text, width, size, font = 'regular') {
  const lines = [];
  for (const paragraph of String(text ?? '').replace(/\r/g, '').split('\n')) {
    let line = '';
    for (const word of paragraph.split(/[ \t]+/).filter(Boolean)) {
      const next = line ? line + ' ' + word : word;
      if (line && textWidth(next, size, font) > width) { lines.push(line); line = word; }
      else line = next;
    }
    lines.push(line);
  }
  return lines;
}

// A minimal PDF document. Coordinates start at the top left corner, y pointing down.
export function createPdf({ title = '' } = {}) {
  const pages = [];
  let ops = null;
  const n = value => String(Math.round(value * 100) / 100);
  const y = value => n(PAGE[1] - value);
  const trace = points => points.map(([kind, ...p]) =>
    kind === 'M' ? `${n(p[0])} ${y(p[1])} m` : kind === 'L' ? `${n(p[0])} ${y(p[1])} l`
      : `${n(p[0])} ${y(p[1])} ${n(p[2])} ${y(p[3])} ${n(p[4])} ${y(p[5])} c`).join(' ');
  const pdf = {
    width: PAGE[0], height: PAGE[1], textWidth,
    get pageCount() { return pages.length; },
    addPage() { ops = ['1 J 1 j']; pages.push(ops); return pdf; },
    // to add something to a page already written (the footers, once the number of pages is known)
    onPage(index, draw) { const now = ops; ops = pages[index]; draw(); ops = now; },
    text(x, top, text, { font = 'regular', size = 10, gray = 0 } = {}) {
      const hex = bytesOf(text).map(byte => byte.toString(16).padStart(2, '0')).join('');
      if (hex) ops.push(`BT /${FONT_IDS[font] || 'F1'} ${n(size)} Tf ${n(gray)} g ${n(x)} ${y(top)} Td <${hex}> Tj ET`);
    },
    line(x1, y1, x2, y2, width = 0.6, gray = 0) {
      ops.push(`${n(width)} w ${n(gray)} G ${n(x1)} ${y(y1)} m ${n(x2)} ${y(y2)} l S`);
    },
    rect(x, top, w, h, gray = 0) { ops.push(`${n(gray)} g ${n(x)} ${y(top + h)} ${n(w)} ${n(h)} re f`); },
    // points: ['M', x, y], ['L', x, y], ['C', x1, y1, x2, y2, x, y]
    path(points, { fill = false, width = 0.8, gray = 0, close = false } = {}) {
      ops.push(fill ? `${n(gray)} g ${trace(points)} f` : `${n(width)} w ${n(gray)} G ${trace(points)}${close ? ' h' : ''} S`);
    },
    ellipse(cx, cy, rx, ry, { rotate = 0, fill = true, width = 0.8, gray = 0 } = {}) {
      const k = 0.5523, cos = Math.cos(rotate), sin = Math.sin(rotate);
      const at = (px, py) => [cx + px * cos - py * sin, cy + px * sin + py * cos];
      const curve = (a, b, c) => ['C', ...at(...a), ...at(...b), ...at(...c)];
      pdf.path([
        ['M', ...at(rx, 0)], curve([rx, ry * k], [rx * k, ry], [0, ry]), curve([-rx * k, ry], [-rx, ry * k], [-rx, 0]),
        curve([-rx, -ry * k], [-rx * k, -ry], [0, -ry]), curve([rx * k, -ry], [rx, -ry * k], [rx, 0])
      ], { fill, width, gray, close: true });
    },
    bytes() {
      const objects = [];           // object number i+1
      const kids = pages.map((_, index) => `${7 + index * 2} 0 R`).join(' ');
      objects.push('<< /Type /Catalog /Pages 2 0 R >>');
      objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
      for (const name of ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique']) {
        objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`);
      }
      const utf16 = Array.from({ length: String(title).length }, (_, i) => String(title).charCodeAt(i))
        .map(unit => unit.toString(16).padStart(4, '0')).join('');
      objects.push(`<< /Title <feff${utf16}> /Creator (Frequenza Studio) >>`);
      for (const page of pages) {
        const number = objects.length + 1;
        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(PAGE[0])} ${n(PAGE[1])}] /Contents ${number + 1} 0 R ` +
          '/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> >>');
        const stream = page.join('\n');
        objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      }
      let file = '%PDF-1.4\n';
      const offsets = [];
      objects.forEach((body, index) => { offsets.push(file.length); file += `${index + 1} 0 obj\n${body}\nendobj\n`; });
      const start = file.length;
      file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
        offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
        `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${start}\n%%EOF\n`;
      // the whole file is ASCII (texts are in hexadecimal): one character, one byte
      return Uint8Array.from(file, char => char.charCodeAt(0));
    }
  };
  return pdf;
}

const DEFAULT_LABELS = {
  untitled: 'Untitled', description: 'Description', lyrics: 'Lyrics', score: 'Score', page: 'page',
  made: 'Made with Lucere Frequenza Studio', upper: 'Upper staff: voice', lower: 'Lower staff: instrument',
  voiceOnly: 'Voice', insOnly: 'Instrument', tempo: 'Tempo', instrumental: 'Instrumental, no lyrics.',
  noScore: 'This song has no score.'
};

// song: { title, facts: [[name, value]], caption, lyrics, score (ABC text), noteNames } -> Uint8Array with the PDF
// noteNames: '' (the notes alone), 'solfege' (Do Re Mi under the notes and in the chords) or 'letters' (C D E).
export function songPdf(song, labels = {}) {
  const text = { ...DEFAULT_LABELS, ...labels };
  const title = String(song.title || '').trim() || text.untitled;
  const pdf = createPdf({ title });
  const margin = 48, right = PAGE[0] - margin, width = right - margin, bottom = PAGE[1] - 54;
  let top = 0;
  const newPage = () => { pdf.addPage(); top = margin + 8; };
  const need = height => { if (top + height > bottom) newPage(); };
  const heading = name => {
    need(60);
    top += 10;
    pdf.text(margin, top, name.toUpperCase(), { font: 'bold', size: 9, gray: 0.35 });
    pdf.line(margin, top + 5, right, top + 5, 0.5, 0.75);
    top += 22;
  };

  newPage();
  for (const line of wrapText(title, width, 22, 'bold')) { top += 16; pdf.text(margin, top, line, { font: 'bold', size: 22 }); top += 12; }
  const facts = (song.facts || []).filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
    .map(([name, value]) => name + ' ' + value).join('   ·   ');
  if (facts) for (const line of wrapText(facts, width, 10)) { top += 6; pdf.text(margin, top, line, { size: 10, gray: 0.35 }); top += 8; }
  top += 6;

  const caption = String(song.caption || '').trim();
  if (caption) {
    heading(text.description);
    for (const line of wrapText(caption, width, 10.5)) { need(15); pdf.text(margin, top, line, { size: 10.5 }); top += 15; }
    top += 6;
  }

  heading(text.lyrics);
  const lyrics = String(song.lyrics || '').replace(/\r/g, '').trim();
  if (!lyrics) { pdf.text(margin, top, text.instrumental, { font: 'italic', size: 10.5, gray: 0.35 }); top += 16; }
  else {
    // lines ready to write: sections ([Verse], [Chorus]...) in bold, set apart from what comes before
    const half = (width - 24) / 2;
    const source = lyrics.split('\n').map(line => line.trim());
    const fits = source.every(line => textWidth(line, 10.5, /^\[.*\]$/.test(line) ? 'bold' : 'regular') <= half);
    const columns = fits && source.length > 26 ? 2 : 1;
    const columnWidth = columns === 2 ? half : width;
    const rows = [];
    for (const line of source) {
      const section = /^\[.*\]$/.test(line);
      const parts = line ? wrapText(line, columnWidth, 10.5, section ? 'bold' : 'regular') : [''];
      parts.forEach((part, index) => rows.push({ text: part, bold: section, gap: section && index === 0 && rows.length ? 5 : 0, indent: index ? 10 : 0 }));
    }
    let column = 0, columnTop = top;
    for (const row of rows) {
      if (top + row.gap + 14.5 > bottom) {
        if (column + 1 < columns) { column += 1; top = columnTop; }
        else { newPage(); column = 0; columnTop = top; }
      }
      top += row.gap;
      if (row.text) pdf.text(margin + column * (half + 24) + row.indent, top, row.text, { font: row.bold ? 'bold' : 'regular', size: 10.5 });
      top += 14.5;
    }
    // after two columns the score starts on a new page, with no need to work out which column is longer
    if (columns === 2) top = bottom + 1;
  }

  const score = String(song.score || '').trim();
  if (score) {
    if (top > PAGE[1] * 0.55) newPage();
    heading(text.score);
    const end = drawScore(pdf, score, {
      top, margin, bottom, labels: text, naming: ['solfege', 'letters'].includes(song.noteNames) ? song.noteNames : '',
      newPage: () => { newPage(); return top; }
    });
    top = end ?? top;
  }

  for (let index = 0; index < pdf.pageCount; index++) {
    pdf.onPage(index, () => {
      const note = `${title}  ·  ${text.page} ${index + 1}/${pdf.pageCount}`;
      pdf.text(margin, PAGE[1] - 30, text.made, { size: 8, gray: 0.5 });
      pdf.text(right - textWidth(note, 8), PAGE[1] - 30, note, { size: 8, gray: 0.5 });
    });
  }
  return pdf.bytes();
}
