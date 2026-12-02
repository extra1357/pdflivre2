import * as pdfjs from './vendor/pdf.mjs';
import { makeState, pageState, checkpoint, historyStep, bounds, moveAnnotation, arrowSegments, buildPDF, mergePDFs, textMetrics, MAX_BYTES } from './pdf-core.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', import.meta.url).href;
const $ = id => document.getElementById(id);
const pdfOptions = { isEvalSupported: false, enableXfa: false, cMapUrl: new URL('./vendor/cmaps/', import.meta.url).href, cMapPacked: true, standardFontDataUrl: new URL('./vendor/standard_fonts/', import.meta.url).href, wasmUrl: new URL('./vendor/wasm/', import.meta.url).href };
let state = makeState(), pdfDoc, originalBytes, currentPage = 1, scale = 1, manualScale = null, viewport, tool = 'select';
let selected, gesture, pendingText, previewDoc, previewBytes, previewPage = 1, previewTask, previewVersion = 0;
let renderTask, renderVersion = 0, loadVersion = 0, modified = false, merging = false, mergeFiles = [], signDrawing = false, signHasInk = false;
let toastTimer, resizeTimer, loadingCount = 0;
const pdfTasks = new WeakMap();
function destroyPDF(doc) { const task = doc && pdfTasks.get(doc); if (task) { pdfTasks.delete(doc); return task.destroy().catch(error => console.warn('PDF cleanup:', error)); } }
const imageCache = new Map(), pdfCanvas = $('pdf-canvas'), annCanvas = $('annotation-canvas'), annCtx = annCanvas.getContext('2d');
const model = () => pageState(state, currentPage);
function fail(error, operation) { console.error('PDFlivre:', operation, error); showToast(error.userMessage || 'Não foi possível concluir. Verifique o arquivo e tente novamente.'); }
function userError(message) { return Object.assign(new Error(message), { userMessage: message }); }
function showToast(message) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.add('show'); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 5000); }
function loading(on) { loadingCount = Math.max(0, loadingCount + (on ? 1 : -1)); $('loading').style.display = loadingCount ? 'flex' : 'none'; }
function openModal(id) { $(id).style.display = 'flex'; }
function closeModal(id) { $(id).style.display = 'none'; if (id === 'preview-modal') { previewVersion++; previewTask?.cancel(); previewTask = null; destroyPDF(previewDoc); previewDoc = null; previewBytes = null; } }
function updateUndoButtons() { $('btn-undo').disabled = !state.undo[currentPage]?.length; $('btn-redo').disabled = !state.redo[currentPage]?.length; $('undo-count').textContent = state.undo[currentPage]?.length ? `(${state.undo[currentPage].length})` : ''; }
function changed() { modified = true; updateUndoButtons(); redraw(); }
function addAnnotation(a) { checkpoint(state, currentPage); a.id = crypto.randomUUID(); model().annotations.push(a); selected = a.id; changed(); setTool('select'); }
function baseStyle() { return { color: $('draw-color').value, opacity: Number($('opacity-slider').value) / 100, lineWidth: Number($('stroke-width').value) / scale }; }
async function verifyFile(file) {
  if (!file || !/\.pdf$/i.test(file.name)) throw userError('Selecione um arquivo PDF.');
  if (!file.size || file.size > MAX_BYTES) throw userError('Use um PDF de até 50 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder().decode(bytes.slice(0, 1024)).includes('%PDF-')) throw userError('O arquivo selecionado não contém um PDF válido.');
  return bytes;
}
async function loadPDF(file) {
  if (modified && !confirm('Abrir outro arquivo e descartar as alterações não baixadas?')) return;
  const version = ++loadVersion; loading(true);
  let candidate;
  try {
    const bytes = await verifyFile(file);
    const task = pdfjs.getDocument({ ...pdfOptions, data: bytes.slice() });
    task.onPassword = () => { task.destroy(); };
    candidate = await task.promise; pdfTasks.set(candidate, task);
    if (version !== loadVersion) { await destroyPDF(candidate); return; }
    renderVersion++; renderTask?.cancel(); await renderTask?.promise.catch(() => {});
    const old = pdfDoc; pdfDoc = candidate; originalBytes = bytes; state = makeState(); selected = null; gesture = null; pendingText = null; manualScale = null; currentPage = 1; modified = false; imageCache.clear();
    closeModal('preview-modal'); destroyPDF(old);
    $('landing').style.display = 'none'; $('editor').style.display = 'flex'; $('btn-new-file').style.display = 'flex';
    $('document-name').textContent = file.name; setTool('select'); await renderPage();
    showToast(`PDF aberto: ${pdfDoc.numPages} página(s).`);
  } catch (error) { if (version === loadVersion) fail(Object.assign(error, { userMessage: 'Não foi possível abrir o PDF. Arquivos protegidos por senha não são aceitos.' }), 'load'); }
  finally { loading(false); $('file-input').value = ''; }
}
async function renderPage() {
  if (!pdfDoc) return;
  const version = ++renderVersion, document = pdfDoc, num = currentPage;
  try {
    const page = await document.getPage(num);
    if (version !== renderVersion) return;
    renderTask?.cancel(); await renderTask?.promise.catch(() => {});
    if (version !== renderVersion) return;
    const rotation = (page.rotate + pageState(state, num).rotation) % 360;
    const unit = page.getViewport({ scale: 1, rotation });
    scale = manualScale ?? Math.max(0.15, Math.min(1.8, ($('canvas-area').clientWidth - 48) / unit.width));
    viewport = page.getViewport({ scale, rotation });
    pdfCanvas.width = annCanvas.width = Math.ceil(viewport.width); pdfCanvas.height = annCanvas.height = Math.ceil(viewport.height);
    $('canvas-wrapper').style.width = `${pdfCanvas.width}px`; $('canvas-wrapper').style.height = `${pdfCanvas.height}px`;
    renderTask = page.render({ canvasContext: pdfCanvas.getContext('2d'), viewport });
    await renderTask.promise;
    if (version !== renderVersion) return;
    $('page-info').textContent = `${num} / ${pdfDoc.numPages}`; $('zoom-label').textContent = `${Math.round(scale * 100)}%`; updateUndoButtons(); redraw();
  } catch (error) { if (error.name !== 'RenderingCancelledException' && version === renderVersion) fail(error, 'render'); }
}
function goToPage(num) { if (!pdfDoc || gesture || num < 1 || num > pdfDoc.numPages) return; currentPage = num; selected = null; renderPage(); }
function prevPage() { goToPage(currentPage - 1); } function nextPage() { goToPage(currentPage + 1); }
function redraw() {
  annCtx.setTransform(1, 0, 0, 1, 0, 0); annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
  if (!viewport || !pdfDoc) return;
  const annotations = [...model().annotations]; if (gesture?.draft) annotations.push(gesture.draft);
  annCtx.save(); annCtx.setTransform(...viewport.transform);
  for (const a of annotations) drawAnnotation(a);
  if (selected) {
    const a = model().annotations.find(a => a.id === selected);
    if (a) { const b = bounds(a); annCtx.save(); annCtx.globalAlpha = 1; annCtx.strokeStyle = '#7c3aed'; annCtx.lineWidth = 1 / scale; annCtx.setLineDash([4 / scale, 3 / scale]); annCtx.strokeRect(b.x - 3 / scale, b.y - 3 / scale, b.w + 6 / scale, b.h + 6 / scale); if (a.type === 'image' || a.type === 'signature') { annCtx.fillStyle = '#7c3aed'; annCtx.fillRect(b.x + b.w - 5 / scale, b.y - 5 / scale, 10 / scale, 10 / scale); } annCtx.restore(); }
  }
  annCtx.restore();
}
function drawAnnotation(a) {
  annCtx.save(); annCtx.globalAlpha = a.opacity; annCtx.strokeStyle = a.color || '#000'; annCtx.fillStyle = a.color || '#000'; annCtx.lineWidth = a.lineWidth || 1; annCtx.lineCap = 'round'; annCtx.lineJoin = 'round';
  if (a.type === 'text') {
    annCtx.translate(a.x, a.y); annCtx.scale(1, -1); annCtx.font = `${a.size}px Arial, Helvetica, sans-serif`;
    a.text.split('\n').forEach((line, i) => annCtx.fillText(line, 0, i * a.size * 1.2));
  } else if (a.type === 'image' || a.type === 'signature') {
    const image = imageCache.get(a.dataUrl);
    if (image?.complete) { annCtx.translate(a.x, a.y + a.h); annCtx.scale(1, -1); annCtx.drawImage(image, 0, 0, a.w, a.h); }
  } else if (a.path) {
    annCtx.beginPath(); a.path.forEach((p, i) => i ? annCtx.lineTo(p.x, p.y) : annCtx.moveTo(p.x, p.y)); annCtx.stroke();
  } else if (a.type === 'rect') { const b = bounds(a); annCtx.strokeRect(b.x, b.y, b.w, b.h); }
  else if (a.type === 'circle') { const b = bounds(a); annCtx.beginPath(); annCtx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2); annCtx.stroke(); }
  else if (a.type === 'arrow') { for (const [x1, y1, x2, y2] of arrowSegments(a)) { annCtx.beginPath(); annCtx.moveTo(x1, y1); annCtx.lineTo(x2, y2); annCtx.stroke(); } }
  annCtx.restore();
}
function point(event) { const r = annCanvas.getBoundingClientRect(); const [x, y] = viewport.convertToPdfPoint((event.clientX - r.left) * annCanvas.width / r.width, (event.clientY - r.top) * annCanvas.height / r.height); return { x, y }; }
function hit(p) { return [...model().annotations].reverse().find(a => { const b = bounds(a), margin = 6 / scale; return p.x >= b.x - margin && p.x <= b.x + b.w + margin && p.y >= b.y - margin && p.y <= b.y + b.h + margin; }); }
function setTool(value) { tool = value; selected = null; document.querySelectorAll('.tool-btn[id^="tool-"]').forEach(b => b.classList.toggle('active', b.id === `tool-${tool}`)); annCanvas.style.cursor = tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair'; redraw(); }
annCanvas.addEventListener('pointerdown', event => {
  if (!pdfDoc || !viewport || event.button > 0 || gesture) return;
  event.preventDefault(); const p = point(event);
  if (tool === 'text') { pendingText = { point: p }; openTextModal(true); return; }
  const existing = hit(p);
  if (tool === 'eraser') { if (existing) { checkpoint(state, currentPage); model().annotations = model().annotations.filter(a => a.id !== existing.id); selected = null; changed(); } return; }
  if (tool === 'select') {
    const previous = selected; selected = existing?.id;
    if (existing) { const b = bounds(existing); const resize = previous === selected && ['image', 'signature'].includes(existing.type) && Math.hypot(p.x - b.x - b.w, p.y - b.y) < 12 / scale; gesture = { pointerId: event.pointerId, start: p, original: structuredClone(existing), annotation: existing, resize, saved: false }; }
    redraw();
  } else {
    const style = baseStyle(); if (tool === 'highlight') { style.opacity *= 0.4; style.lineWidth = 14; }
    const draft = { ...style, type: tool, ...(tool === 'pen' || tool === 'highlight' ? { path: [p] } : { x1: p.x, y1: p.y, x2: p.x, y2: p.y }) };
    gesture = { pointerId: event.pointerId, start: p, draft };
  }
  if (gesture) annCanvas.setPointerCapture(event.pointerId);
});
annCanvas.addEventListener('pointermove', event => {
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  const p = point(event), g = gesture;
  if (g.draft) { if (g.draft.path) g.draft.path.push(p); else { g.draft.x2 = p.x; g.draft.y2 = p.y; } }
  else {
    const dx = p.x - g.start.x, dy = p.y - g.start.y;
    if (!g.saved && Math.hypot(dx, dy) > 2 / scale) { checkpoint(state, currentPage); g.saved = true; }
    if (g.saved) { Object.assign(g.annotation, structuredClone(g.original)); if (g.resize) { g.annotation.w = Math.max(10, g.original.w + dx); g.annotation.h = g.annotation.w * g.original.h / g.original.w; g.annotation.y = g.original.y + g.original.h - g.annotation.h; } else moveAnnotation(g.annotation, dx, dy); }
  }
  redraw();
});
function finishGesture(event, cancel = false) {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const g = gesture; gesture = null;
  if (cancel) { if (g.annotation) Object.assign(g.annotation, g.original); if (g.saved) state.undo[currentPage].pop(); redraw(); return; }
  if (g.draft) { const b = bounds(g.draft); if ((g.draft.path?.length > 1) || b.w > 1 || b.h > 1) addAnnotation(g.draft); }
  else if (g.saved) changed();
  redraw();
}
annCanvas.addEventListener('pointerup', event => finishGesture(event)); annCanvas.addEventListener('pointercancel', event => finishGesture(event, true));
annCanvas.addEventListener('dblclick', event => { const a = hit(point(event)); if (a?.type === 'text') { pendingText = { id: a.id, point: { x: a.x, y: a.y } }; $('text-input').value = a.text; $('text-color-input').value = a.color; $('font-size').value = String(a.size); openTextModal(true); } });
function defaultPoint() { const [x, y] = viewport.convertToPdfPoint(50, 70); return { x, y }; }
function openTextModal(keep = false) { if (!pdfDoc) return; if (!keep) { pendingText = { point: defaultPoint() }; $('text-input').value = ''; } openModal('text-modal'); $('text-input').focus(); }
async function addTextOverlay() {
  const text = $('text-input').value.trim(); if (!text || !pdfDoc) return;
  const size = Number($('font-size').value) || 10, page = currentPage, version = loadVersion;
  try { const width = await textMetrics(text, size); if (page !== currentPage || version !== loadVersion) return;
    const a = { type: 'text', text, size, width, color: $('text-color-input').value, opacity: 1, ...(pendingText?.point || defaultPoint()) };
    if (pendingText?.id) { const old = model().annotations.find(a => a.id === pendingText.id); if (old) { checkpoint(state, currentPage); Object.assign(old, a); changed(); } }
    else addAnnotation(a);
    closeModal('text-modal'); pendingText = null; setTool('select');
  } catch (error) { fail(userError('Use texto com caracteres latinos. Emojis e alguns alfabetos ainda não são suportados.'), 'text'); }
}
async function cacheImage(dataUrl) { let image = imageCache.get(dataUrl); if (!image) { image = new Image(); image.src = dataUrl; await image.decode(); imageCache.set(dataUrl, image); } return image; }
function addImageBox() { if (pdfDoc) $('image-input').click(); }
async function handleImageUpload(event) {
  const file = event.target.files[0]; event.target.value = ''; if (!file || !pdfDoc) return;
  const page = currentPage, version = loadVersion; let url;
  try { if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) throw userError('Selecione PNG, JPG ou WEBP de até 10 MB.');
    url = URL.createObjectURL(file); const image = new Image(); image.src = url; await image.decode();
    if (image.width * image.height > 20000000) throw userError('A imagem é grande demais. Reduza suas dimensões.');
    const c = document.createElement('canvas'); c.width = image.naturalWidth; c.height = image.naturalHeight; c.getContext('2d').drawImage(image, 0, 0);
    const dataUrl = c.toDataURL('image/png'); await cacheImage(dataUrl);
    if (page !== currentPage || version !== loadVersion) return;
    const p = defaultPoint(), w = Math.min(180, viewport.width / scale / 2), h = w * image.height / image.width;
    addAnnotation({ type: 'image', dataUrl, x: p.x, y: p.y - h, w, h, opacity: 1 }); showToast('Imagem inserida. Use Mover; arraste o quadrado para redimensionar.');
  } catch (error) { fail(error, 'image'); } finally { if (url) URL.revokeObjectURL(url); }
}
function undoLast() { if (historyStep(state, currentPage)) { selected = null; modified = true; renderPage(); } }
function redoLast() { if (historyStep(state, currentPage, true)) { selected = null; modified = true; renderPage(); } }
function clearAnnotations() { if (pdfDoc && model().annotations.length && confirm('Remover as anotações adicionadas nesta página?')) { checkpoint(state, currentPage); model().annotations = []; selected = null; changed(); } }
function rotatePage() { if (!pdfDoc || gesture) return; checkpoint(state, currentPage); model().rotation = (model().rotation + 90) % 360; modified = true; selected = null; renderPage(); }
function zoomIn() { zoom(1.2); } function zoomOut() { zoom(1 / 1.2); }
function zoom(factor) { if (!pdfDoc || gesture) return; manualScale = Math.max(0.15, Math.min(4, scale * factor)); renderPage(); }
function togglePanel() { $('right-panel').classList.toggle('collapsed'); $('toggle-panel-btn').textContent = $('right-panel').classList.contains('collapsed') ? '▶' : '◀'; setTimeout(() => renderPage(), 230); }
function pickColor(hex) { $('draw-color').value = hex; } function updateOpacity(value) { $('opacity-val').textContent = `${value}%`; }
function resetEditor() {
  if (modified && !confirm('Descartar as alterações não baixadas?')) return;
  loadVersion++; renderVersion++; renderTask?.cancel(); renderTask = null; destroyPDF(pdfDoc); pdfDoc = null; originalBytes = null; state = makeState(); currentPage = 1; selected = null; gesture = null; pendingText = null; viewport = null; manualScale = null; modified = false; imageCache.clear();
  closeModal('preview-modal'); $('editor').style.display = 'none'; $('landing').style.display = 'flex'; $('btn-new-file').style.display = 'none'; $('file-input').value = ''; $('image-input').value = ''; pdfCanvas.width = annCanvas.width = 0; updateUndoButtons();
}
function saveFile(bytes, name) { const blob = new Blob([bytes], { type: 'application/pdf' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
async function downloadPDF() { if (!pdfDoc || gesture) return; loading(true); try { const bytes = await buildPDF(originalBytes, state); saveFile(bytes, 'PDFlivre_editado.pdf'); showToast('PDF preparado para download. Confira o arquivo baixado.'); } catch (error) { fail(error, 'export'); } finally { loading(false); } }
async function previewPDF() {
  if (!pdfDoc || gesture) return; loading(true);
  const version = ++previewVersion;
  try { const bytes = await buildPDF(originalBytes, state); const task = pdfjs.getDocument({ ...pdfOptions, data: bytes.slice() }); const doc = await task.promise; pdfTasks.set(doc, task);
    if (version !== previewVersion) { destroyPDF(doc); return; }
    await destroyPDF(previewDoc); previewDoc = doc; previewBytes = bytes; previewPage = currentPage; openModal('preview-modal'); await renderPreviewPage();
  } catch (error) { fail(error, 'preview'); } finally { loading(false); }
}
async function renderPreviewPage() { if (!previewDoc) return; const version = ++previewVersion, num = previewPage; try { previewTask?.cancel(); await previewTask?.promise.catch(() => {}); const page = await previewDoc.getPage(num); if (version !== previewVersion) return; const v = page.getViewport({ scale: Math.min(1.3, Math.max(0.2, (innerWidth - 100) / page.getViewport({ scale: 1 }).width)) }); const c = $('preview-canvas'); c.width = v.width; c.height = v.height; previewTask = page.render({ canvasContext: c.getContext('2d'), viewport: v }); await previewTask.promise; if (version === previewVersion) $('preview-page-label').textContent = `${num} / ${previewDoc.numPages}`; } catch (error) { if (error.name !== 'RenderingCancelledException') fail(error, 'preview-page'); } }
function previewPrev() { if (previewPage > 1) { previewPage--; renderPreviewPage(); } } function previewNext() { if (previewDoc && previewPage < previewDoc.numPages) { previewPage++; renderPreviewPage(); } }
function downloadFromPreview() { if (previewBytes) saveFile(previewBytes, 'PDFlivre_editado.pdf'); closeModal('preview-modal'); }
function openMergeModal() { mergeFiles = []; renderMergeList(); $('merge-file-input').value = ''; openModal('merge-modal'); }
function addMergeFiles(files) { if (merging) return; for (const file of files) { if (/\.pdf$/i.test(file.name) && file.size > 0 && file.size <= MAX_BYTES) mergeFiles.push(file); else showToast('Somente PDFs de até 50 MB por arquivo.'); } $('merge-file-input').value = ''; renderMergeList(); }
function handleMergeDrop(event) { event.preventDefault(); addMergeFiles(event.dataTransfer.files); }
function renderMergeList() {
  const list = $('merge-list'); list.replaceChildren(); $('btn-do-merge').disabled = mergeFiles.length < 2 || merging;
  mergeFiles.forEach((file, i) => { const row = document.createElement('div'); row.className = 'merge-row'; const name = document.createElement('span'); name.textContent = `${i + 1}. ${file.name}`; row.append(name);
    for (const [text, label, action, disabled] of [['↑', 'Mover para cima', () => reorder(i, -1), i === 0], ['↓', 'Mover para baixo', () => reorder(i, 1), i === mergeFiles.length - 1], ['×', 'Remover arquivo', () => { mergeFiles.splice(i, 1); renderMergeList(); }, false]]) { const b = document.createElement('button'); b.textContent = text; b.title = label; b.setAttribute('aria-label', label); b.disabled = disabled || merging; b.onclick = action; row.append(b); } list.append(row); });
}
function reorder(index, direction) { if (merging) return; const target = index + direction; if (target < 0 || target >= mergeFiles.length) return; [mergeFiles[index], mergeFiles[target]] = [mergeFiles[target], mergeFiles[index]]; renderMergeList(); }
async function executeMerge() { if (merging || mergeFiles.length < 2) return; const files = [...mergeFiles]; if (files.reduce((n, f) => n + f.size, 0) > 100 * 1024 * 1024) { showToast('Use até 100 MB no total para mesclar.'); return; } merging = true; renderMergeList(); loading(true); try { for (const file of files) await verifyFile(file); const bytes = await mergePDFs(files); saveFile(bytes, 'PDFlivre_mesclado.pdf'); closeModal('merge-modal'); showToast(`${files.length} arquivos mesclados.`); } catch (error) { fail(error, 'merge'); } finally { merging = false; loading(false); renderMergeList(); } }
function toggleTheme() { const light = document.body.classList.toggle('light-mode'); $('theme-icon-sun').style.display = light ? 'none' : ''; $('theme-icon-moon').style.display = light ? '' : 'none'; $('theme-label').textContent = light ? 'Escuro' : 'Claro'; try { localStorage.setItem('pdflivre-theme', light ? 'light' : 'dark'); } catch {} }
function openSignModal() { if (!pdfDoc) return; openModal('sign-modal'); const c = $('sign-canvas'); c.width = Math.round(c.getBoundingClientRect().width); c.height = 160; signHasInk = false; signDrawing = false; }
function clearSignature() { const c = $('sign-canvas'); c.getContext('2d').clearRect(0, 0, c.width, c.height); signHasInk = false; }
const sc = $('sign-canvas'); let signPoint;
function signPosition(e) { const r = sc.getBoundingClientRect(); return { x: (e.clientX - r.left) * sc.width / r.width, y: (e.clientY - r.top) * sc.height / r.height }; }
sc.addEventListener('pointerdown', e => { e.preventDefault(); sc.setPointerCapture(e.pointerId); signDrawing = true; signPoint = signPosition(e); });
sc.addEventListener('pointermove', e => { if (!signDrawing) return; const p = signPosition(e), c = sc.getContext('2d'); c.strokeStyle = '#111'; c.lineWidth = 2; c.lineCap = 'round'; c.beginPath(); c.moveTo(signPoint.x, signPoint.y); c.lineTo(p.x, p.y); c.stroke(); signPoint = p; signHasInk = true; });
for (const event of ['pointerup', 'pointercancel']) sc.addEventListener(event, () => { signDrawing = false; });
async function insertSignature() { if (!pdfDoc || !signHasInk) { showToast('Desenhe a assinatura antes de inserir.'); return; } const dataUrl = sc.toDataURL('image/png'), version = loadVersion, page = currentPage; await cacheImage(dataUrl); if (version !== loadVersion || page !== currentPage) return; const p = defaultPoint(), w = 160, h = w * sc.height / sc.width; addAnnotation({ type: 'signature', dataUrl, x: p.x, y: p.y - h, w, h, opacity: 1 }); closeModal('sign-modal'); }
$('file-input').addEventListener('change', e => { const file = e.target.files[0]; if (file) loadPDF(file); });
$('dropzone').addEventListener('dragover', e => { e.preventDefault(); $('dropzone').classList.add('drag-over'); }); $('dropzone').addEventListener('dragleave', () => $('dropzone').classList.remove('drag-over')); $('dropzone').addEventListener('drop', e => { e.preventDefault(); $('dropzone').classList.remove('drag-over'); if (e.dataTransfer.files[0]) loadPDF(e.dataTransfer.files[0]); });
document.addEventListener('keydown', e => { if (e.target.closest('input,textarea,[contenteditable="true"]') || document.querySelector('.modal-overlay[style*="display: flex"]')) return; if (!pdfDoc) return; if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) { e.preventDefault(); if (e.key.toLowerCase() === 'y' || e.shiftKey) redoLast(); else undoLast(); } else if (['Delete', 'Backspace'].includes(e.key) && selected) { e.preventDefault(); checkpoint(state, currentPage); model().annotations = model().annotations.filter(a => a.id !== selected); selected = null; changed(); } else if (e.key === 'ArrowRight') nextPage(); else if (e.key === 'ArrowLeft') prevPage(); });
document.addEventListener('wheel', e => { if (e.ctrlKey && pdfDoc) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 0.9); } }, { passive: false });
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (!gesture) renderPage(); }, 150); });
window.addEventListener('beforeunload', e => { if (modified) { e.preventDefault(); e.returnValue = ''; } });
try { if (localStorage.getItem('pdflivre-theme') === 'light') toggleTheme(); } catch {}
Object.assign(window, { setTool, goToPage, prevPage, nextPage, undoLast, redoLast, clearAnnotations, openTextModal, addTextOverlay, addImageBox, handleImageUpload, openSignModal, clearSignature, insertSignature, rotatePage, pickColor, updateOpacity, downloadPDF, resetEditor, closeModal, zoomIn, zoomOut, openMergeModal, handleMergeDrop, addMergeFiles, executeMerge, toggleTheme, previewPDF, previewPrev, previewNext, downloadFromPreview, togglePanel });
$('app-status').textContent = 'Pronto. PDFs de até 50 MB; processamento no navegador.';
