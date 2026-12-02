import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts, degrees } from '../vendor/pdf-lib.mjs';
import { makeState, pageState, checkpoint, historyStep, buildPDF, mergePDFs, textMetrics, moveAnnotation } from '../pdf-core.mjs';
async function fixture() { const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica); d.addPage([400, 600]).drawText('ORIGINAL', { x: 20, y: 550, size: 12, font: f }); const p = d.addPage([600, 400]); p.setRotation(degrees(90)); return d.save(); }
test('export keeps original dimensions, rotation, page annotations and original bytes', async () => {
  const bytes = await fixture(), copy = bytes.slice(), state = makeState();
  pageState(state, 1).annotations.push({ id: 'text', type: 'text', text: 'Olá\nSegunda linha', size: 12, width: 100, x: 40, y: 500, color: '#000000', opacity: 1 });
  pageState(state, 2).rotation = 90;
  const output = await buildPDF(bytes, state), d = await PDFDocument.load(output);
  assert.deepEqual(bytes, copy); assert.deepEqual(d.getPage(0).getSize(), { width: 400, height: 600 }); assert.deepEqual(d.getPage(1).getSize(), { width: 600, height: 400 }); assert.equal(d.getPage(1).getRotation().angle, 180);
  assert.ok(d.getPage(0).node.Contents().size() >= 2); // Existing content plus overlay stream, not a rasterized replacement.
});
test('undo/redo includes text, image and rotation and has no state shared by documents', () => {
  const state = makeState(); checkpoint(state, 1); pageState(state, 1).annotations.push({ type: 'text', text: 'persistent' }); checkpoint(state, 1); pageState(state, 1).rotation = 90;
  assert.equal(historyStep(state, 1), true); assert.equal(pageState(state, 1).rotation, 0); assert.equal(pageState(state, 1).annotations[0].text, 'persistent'); assert.equal(historyStep(state, 1, true), true); assert.equal(pageState(state, 1).rotation, 90);
  const next = makeState(); assert.equal(historyStep(next, 1), false); assert.deepEqual(pageState(next, 1).annotations, []);
});
test('removing an annotation persists and can be undone', () => { const s = makeState(); pageState(s, 1).annotations.push({ id: 'a', type: 'image' }); checkpoint(s, 1); pageState(s, 1).annotations = []; assert.equal(pageState(s, 1).annotations.length, 0); historyStep(s, 1); assert.equal(pageState(s, 1).annotations[0].id, 'a'); });
test('PDF coordinates do not depend on display scale; movement applies to all points', () => { const a = { type: 'pen', path: [{ x: 10, y: 20 }, { x: 30, y: 40 }] }; moveAnnotation(a, 5, -10); assert.deepEqual(a.path, [{ x: 15, y: 10 }, { x: 35, y: 30 }]); });
test('text metrics accepts Portuguese and multiple lines, and rejects unsupported glyphs before export', async () => { assert.ok(await textMetrics('ação\nOlá', 12) > 0); await assert.rejects(textMetrics('😀', 12)); });
test('merging actual PDF files preserves page order and original rotations', async () => { const bytes = await fixture(); const file = { arrayBuffer: async () => bytes.slice().buffer }; const d = await PDFDocument.load(await mergePDFs([file, file])); assert.equal(d.getPageCount(), 4); assert.equal(d.getPage(1).getRotation().angle, 90); assert.deepEqual(d.getPage(2).getSize(), { width: 400, height: 600 }); });
test('invalid PDF is rejected instead of emitting an empty success', async () => { await assert.rejects(buildPDF(new Uint8Array([1, 2, 3]), makeState())); });
