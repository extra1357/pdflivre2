import { PDFDocument, StandardFonts, rgb, degrees } from './vendor/pdf-lib.mjs';
export const MAX_BYTES = 50 * 1024 * 1024;
export function makeState() { return { pages: {}, undo: {}, redo: {} }; }
export function pageState(state, num) { return state.pages[num] ||= { rotation: 0, annotations: [] }; }
export function checkpoint(state, num) {
  const history = state.undo[num] ||= [];
  history.push(structuredClone(pageState(state, num)));
  if (history.length > 50) history.shift();
  state.redo[num] = [];
}
export function historyStep(state, num, redo = false) {
  const source = (redo ? state.redo : state.undo)[num];
  if (!source?.length) return false;
  const target = (redo ? state.undo : state.redo)[num] ||= [];
  target.push(structuredClone(pageState(state, num)));
  state.pages[num] = source.pop();
  return true;
}
export function bounds(a) {
  if (a.type === 'text') return { x: a.x, y: a.y - (a.text.split('\n').length - 1) * a.size * 1.2, w: a.width, h: a.size * (1 + (a.text.split('\n').length - 1) * 1.2) };
  if (a.type === 'image' || a.type === 'signature') return { x: a.x, y: a.y, w: a.w, h: a.h };
  const points = a.path || [{ x: a.x1, y: a.y1 }, { x: a.x2, y: a.y2 }];
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
export function moveAnnotation(a, dx, dy) {
  if (a.path) a.path = a.path.map(p => ({ x: p.x + dx, y: p.y + dy }));
  else if ('x1' in a) { a.x1 += dx; a.y1 += dy; a.x2 += dx; a.y2 += dy; }
  else { a.x += dx; a.y += dy; }
}
export function arrowSegments(a) {
  const angle = Math.atan2(a.y2 - a.y1, a.x2 - a.x1), len = 10 + a.lineWidth * 2;
  return [[a.x1, a.y1, a.x2, a.y2], ...[-1, 1].map(s => [a.x2, a.y2, a.x2 - len * Math.cos(angle + s * Math.PI / 7), a.y2 - len * Math.sin(angle + s * Math.PI / 7)])];
}
function color(hex) { return rgb(...[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)); }
export async function textMetrics(text, size) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  // Encoding is checked before adding an annotation; unsupported glyphs cannot silently disappear.
  text.split('\n').forEach(line => f.encodeText(line));
  return Math.max(...text.split('\n').map(line => f.widthOfTextAtSize(line, size)), size);
}
export async function buildPDF(original, state) {
  const document = await PDFDocument.load(original.slice());
  const font = await document.embedFont(StandardFonts.Helvetica);
  const cache = new Map();
  for (let i = 0; i < document.getPageCount(); i++) {
    const page = document.getPage(i), model = state.pages[i + 1];
    if (!model) continue;
    page.setRotation(degrees((page.getRotation().angle + model.rotation) % 360));
    for (const a of model.annotations) {
      if (a.type === 'image' || a.type === 'signature') {
        let image = cache.get(a.dataUrl);
        if (!image) { image = await document.embedPng(a.dataUrl); cache.set(a.dataUrl, image); }
        page.drawImage(image, { x: a.x, y: a.y, width: a.w, height: a.h, opacity: a.opacity });
        continue;
      }
      const c = color(a.color), opacity = a.opacity;
      if (a.type === 'text') {
        a.text.split('\n').forEach((line, n) => page.drawText(line, { x: a.x, y: a.y - n * a.size * 1.2, size: a.size, font, color: c, opacity }));
      } else if (a.type === 'pen' || a.type === 'highlight') {
        for (let j = 1; j < a.path.length; j++) page.drawLine({ start: a.path[j - 1], end: a.path[j], thickness: a.lineWidth, color: c, opacity });
      } else if (a.type === 'rect') {
        const b = bounds(a); page.drawRectangle({ x: b.x, y: b.y, width: b.w, height: b.h, borderWidth: a.lineWidth, borderColor: c, borderOpacity: opacity });
      } else if (a.type === 'circle') {
        const b = bounds(a); if (b.w && b.h) page.drawEllipse({ x: b.x + b.w / 2, y: b.y + b.h / 2, xScale: b.w / 2, yScale: b.h / 2, borderWidth: a.lineWidth, borderColor: c, borderOpacity: opacity });
      } else if (a.type === 'arrow') {
        for (const [x1, y1, x2, y2] of arrowSegments(a)) page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: a.lineWidth, color: c, opacity });
      }
    }
  }
  return document.save();
}
export async function mergePDFs(files) {
  const output = await PDFDocument.create();
  for (const file of files) {
    const input = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()));
    for (const page of await output.copyPages(input, input.getPageIndices())) output.addPage(page);
  }
  return output.save();
}
