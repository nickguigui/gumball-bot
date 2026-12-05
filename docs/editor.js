// Editor de figurinhas do Gumball. Abre pelo link do /editarfig (#token).
// Tudo e desenhado aqui num quadro 512x512; no envio o site sobe os arquivos e o bot monta e manda no WhatsApp.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const REPO = 'nickguigui/gumball-bot';
const TOKEN = location.hash.slice(1).replace(/^t=/, '');
const S = 512; // tamanho da figurinha
const fmt = n => n.toFixed(1).replace('.', ',') + ' s';

// ---------- servidor ----------
let API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://127.0.0.1:8787' : '';
async function apiBase(force, fresh) {
  if (API && !force) return API;
  // o raw.githubusercontent guarda o arquivo por ate 5 min; a API do GitHub responde sempre o atual
  const tries = [`https://raw.githubusercontent.com/${REPO}/main/endpoint.json?t=${Date.now()}`, `https://api.github.com/repos/${REPO}/contents/endpoint.json?ref=main`];
  if (fresh) tries.reverse();
  let j = null;
  for (const u of tries) {
    const r = await fetch(u, { cache: 'no-store', headers: u.includes('api.github') ? { Accept: 'application/vnd.github.raw+json' } : {} }).catch(() => null);
    j = r?.ok ? await r.json().catch(() => null) : null;
    if (j?.url) break;
  }
  if (!j?.url) throw new Error(j?.trocando ? 'O bot está reiniciando. Tente de novo em 2 minutos.' : 'O bot está fora do ar agora. Tente de novo em alguns minutos.');
  return (API = j.url);
}
async function api(path, opts = {}) {
  const go = b => fetch(b + path + (path.includes('?') ? '&' : '?') + 't=' + TOKEN, opts);
  let r = await go(await apiBase()).catch(() => null);
  // servidor antigo (trocou de turno) nao conhece o link: busca o endereco atual e tenta de novo
  if (!r || [404, 410, 502, 530].includes(r.status)) { const old = API; const b = await apiBase(true, true).catch(() => null); if (b && b !== old) r = await go(b).catch(() => null) || r; }
  if (!r) throw new Error('Não consegui falar com o bot. Confira sua internet e tente de novo.');
  return r;
}
async function apiJson(path, opts) { const r = await api(path, opts); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`); return j; }
// envio com barra de progresso
function upload(campo, blob, ext, onProgress) {
  return new Promise(async (res, rej) => {
    const base = await apiBase().catch(rej); if (!base) return;
    const x = new XMLHttpRequest();
    x.open('POST', `${base}/api/fig/arquivo?t=${TOKEN}&campo=${campo}&ext=${ext}`);
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = e => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} x.status === 200 ? res(j) : rej(new Error(j.erro || `Erro ${x.status}`)); };
    x.onerror = () => rej(new Error('A conexão caiu no envio. Tente de novo.'));
    x.send(blob);
  });
}

// ---------- estado ----------
const cv = $('#cv'), ctx = cv.getContext('2d');
const paint = Object.assign(document.createElement('canvas'), { width: S, height: S }), pctx = paint.getContext('2d');
const st = {
  kind: null,            // 'image' | 'video' | 'blank'
  img: null, video: null, srcW: 0, srcH: 0,
  videoFile: null, videoFromBase: false, uploadedVideo: null,
  s: 1, x: 0, y: 0, rot: 0, flip: false, formato: 'inteira', ajustando: false, sel: null, // sel = quadrado do recorte (em pixels da midia)
   filt: { bri: 100, con: 100, sat: 100 }, bg: '',
  items: [], sel: -1, tool: 'move',
  brush: { color: '#ffffff', size: 12 }, eraser: 30,
  vStart: 0, vDur: 8,
  som: 'nenhum', audioFile: null, audioName: '', audioDur: 0, sStart: 0, sDur: 10, uploadedAudio: null,
};
let meta = null;
const COLORS = ['#ffffff', '#000000', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#007aff', '#af52de', '#ff2d92', '#8ace00', '#a2845e'];
const FONTS = [['Nunito', 900, 'Gumball'], ['Anton', 400, 'Impacto'], ['Bangers', 400, 'Gibi'], ['Permanent Marker', 400, 'Caneta'], ['Pacifico', 400, 'Letra'], ['Arial Black', 900, 'Clássica']];
const EMOJIS = '😂🤣😭😍🥰😎🤡💀👀🔥✨💖💔👍👎🙏😡🤬😱🤯🥺😴🤔🙄😏🤪🫠🎉👑💯⭐🌈🍕🐱🐶🦆🐸'.match(/\p{Extended_Pictographic}(‍\p{Extended_Pictographic})*/gu);

// ---------- historico (desfazer / refazer) ----------
const hist = [], redoStack = [];
function snapshot() { return { paint: pctx.getImageData(0, 0, S, S), items: JSON.parse(JSON.stringify(st.items)) }; }
function pushHist() { hist.push(snapshot()); if (hist.length > 40) hist.shift(); redoStack.length = 0; syncUndo(); }
function restore(s) { pctx.putImageData(s.paint, 0, 0); st.items = s.items; st.sel = -1; showSel(); }
$('#undo').onclick = () => { if (!hist.length) return; redoStack.push(snapshot()); restore(hist.pop()); syncUndo(); };
$('#redo').onclick = () => { if (!redoStack.length) return; hist.push(snapshot()); restore(redoStack.pop()); syncUndo(); };
const syncUndo = () => { $('#undo').disabled = !hist.length; $('#redo').disabled = !redoStack.length; };

// ---------- desenho do quadro ----------
function baseDims() { const r = st.rot % 180 !== 0; return [r ? st.srcH : st.srcW, r ? st.srcW : st.srcH]; }
function fit(mode) {
  const [w, h] = baseDims(); if (!w) return;
  st.s = mode === 'cover' ? Math.max(S / w, S / h) : Math.min(S / w, S / h);
  st.x = (S - w * st.s) / 2; st.y = (S - h * st.s) / 2; syncZoom();
}
function drawBase(c, forExport) {
  if (st.bg) { c.fillStyle = st.bg; c.fillRect(0, 0, S, S); }
  const src = st.kind === 'image' ? st.img : st.kind === 'video' ? st.video : null;
  if (!src || !st.srcW) return;
  if (st.kind === 'video' && forExport) return; // no envio o video vai separado; o bot monta igual
  const [w, h] = baseDims();
  c.save();
  if (st.kind === 'image') c.filter = `brightness(${st.filt.bri}%) contrast(${st.filt.con}%) saturate(${st.filt.sat}%)`;
  if (st.formato === 'esticar') { // a midia inteira esticada no quadrado
    c.translate(S / 2, S / 2); c.rotate(st.rot * Math.PI / 180); if (st.flip) c.scale(-1, 1);
    c.drawImage(src, -S / 2, -S / 2, S, S); c.restore(); return;
  }
  c.translate(st.x + w * st.s / 2, st.y + h * st.s / 2);
  c.rotate(st.rot * Math.PI / 180); if (st.flip) c.scale(-1, 1);
  c.drawImage(src, -st.srcW * st.s / 2, -st.srcH * st.s / 2, st.srcW * st.s, st.srcH * st.s);
  c.restore();
}
// ---------- recortar: a midia inteira na tela e um quadrado para escolher o pedaco ----------
function vistaRecorte() { const [w, h] = baseDims(); const k = Math.min(S / w, S / h); return { k, ox: (S - w * k) / 2, oy: (S - h * k) / 2, w, h }; }
function selPadrao() { const [w, h] = baseDims(); const t = Math.min(w, h); return { x: (w - t) / 2, y: (h - t) / 2, t }; }
function aplicarRecorte() { // o quadrado escolhido vira o enquadramento da figurinha
  const q = st.sel || selPadrao(); st.s = S / q.t; st.x = -q.x * st.s; st.y = -q.y * st.s; syncZoom();
}
function desenhaRecorte() {
  const src = st.kind === 'image' ? st.img : st.video; if (!src) return;
  const v = vistaRecorte(), q = st.sel || (st.sel = selPadrao());
  ctx.save(); if (st.kind === 'image') ctx.filter = `brightness(${st.filt.bri}%) contrast(${st.filt.con}%) saturate(${st.filt.sat}%)`;
  ctx.translate(v.ox + v.w * v.k / 2, v.oy + v.h * v.k / 2); ctx.rotate(st.rot * Math.PI / 180); if (st.flip) ctx.scale(-1, 1);
  ctx.drawImage(src, -st.srcW * v.k / 2, -st.srcH * v.k / 2, st.srcW * v.k, st.srcH * v.k); ctx.restore();
  const X = v.ox + q.x * v.k, Y = v.oy + q.y * v.k, T = q.t * v.k;
  ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.rect(0, 0, S, S); ctx.rect(X, Y, T, T); ctx.fill('evenodd');
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(X, Y, T, T);
  ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1; ctx.beginPath(); // linhas dos tercos
  for (const f of [1 / 3, 2 / 3]) { ctx.moveTo(X + T * f, Y); ctx.lineTo(X + T * f, Y + T); ctx.moveTo(X, Y + T * f); ctx.lineTo(X + T, Y + T * f); }
  ctx.stroke(); ctx.fillStyle = '#fff';
  for (const [cx, cy] of [[X, Y], [X + T, Y], [X, Y + T], [X + T, Y + T]]) { ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function recortePointer(tipo, p) {
  const v = vistaRecorte(); const q = st.sel || (st.sel = selPadrao());
  const toSrc = (x, y) => ({ x: (x - v.ox) / v.k, y: (y - v.oy) / v.k }); const m = toSrc(p.x, p.y);
  const clamp = () => { q.t = Math.max(Math.min(v.w, v.h) * 0.08, Math.min(q.t, v.w, v.h)); q.x = Math.max(0, Math.min(v.w - q.t, q.x)); q.y = Math.max(0, Math.min(v.h - q.t, q.y)); };
  if (tipo === 'down') {
    const cantos = [[q.x, q.y, q.x + q.t, q.y + q.t], [q.x + q.t, q.y, q.x, q.y + q.t], [q.x, q.y + q.t, q.x + q.t, q.y], [q.x + q.t, q.y + q.t, q.x, q.y]];
    const perto = cantos.find(([cx, cy]) => Math.hypot((cx - m.x) * v.k, (cy - m.y) * v.k) < 30);
    if (perto) return { canto: true, ax: perto[2], ay: perto[3] }; // arrasta o canto; o canto oposto fica parado
    if (m.x >= q.x && m.x <= q.x + q.t && m.y >= q.y && m.y <= q.y + q.t) return { mover: true, dx: m.x - q.x, dy: m.y - q.y };
    q.x = m.x - q.t / 2; q.y = m.y - q.t / 2; clamp(); return { mover: true, dx: q.t / 2, dy: q.t / 2 }; // toque fora: leva o quadrado ate la
  }
  const d = recorteDrag; if (!d) return;
  if (d.mover) { q.x = m.x - d.dx; q.y = m.y - d.dy; clamp(); return; }
  const t = Math.max(Math.abs(m.x - d.ax), Math.abs(m.y - d.ay));
  q.t = t; q.x = m.x < d.ax ? d.ax - t : d.ax; q.y = m.y < d.ay ? d.ay - t : d.ay; clamp();
}
let recorteDrag = null;
const DICAS_FORMATO = {
  recortar: 'Arraste o quadrado até o pedaço que você quer; puxe um canto para aumentar ou diminuir.',
  esticar: 'A foto ou o vídeo inteiro esticado até virar quadrado.',
  inteira: 'Do jeito que está, com bordas transparentes. Arraste para mover e use o zoom.',
};
function setFormato(f) {
  st.formato = f; st.ajustando = f === 'recortar';
  $$('#formato button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.f === f)));
  $('#formato-dica').textContent = DICAS_FORMATO[f]; $('#recorte-ok').hidden = f !== 'recortar';
  $('#hint').textContent = f === 'recortar' ? DICAS_FORMATO.recortar : f === 'esticar' ? 'A figurinha usa a foto ou o vídeo inteiro, esticado.' : HINTS.move;
  $('#ajuste-livre').hidden = f !== 'inteira';
  if (f === 'inteira') fit('contain');
  if (f === 'recortar') { st.sel = st.sel || selPadrao(); aplicarRecorte(); }
}
function fimRecorte() { if (!st.ajustando) return; aplicarRecorte(); st.ajustando = false; $('#recorte-ok').hidden = true; $('#formato-dica').textContent = 'Recorte escolhido. Toque em "Recortar" de novo para mudar.'; }
function textLines(it) { return String(it.text || '').split('\n'); }
function itemFont(it) { const f = FONTS.find(f => f[0] === it.font) || FONTS[0]; return `${f[1]} ${it.size}px "${f[0]}", "Nunito", sans-serif`; }
function measure(c, it) {
  c.font = itemFont(it); const lines = textLines(it);
  const w = Math.max(...lines.map(l => c.measureText(l).width), 10), h = lines.length * it.size * 1.12;
  return { w, h };
}
function drawItems(c) {
  for (const it of st.items) {
    c.save(); c.font = itemFont(it); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const lines = textLines(it), lh = it.size * 1.12, top = it.y - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => {
      if (it.strokeOn && !it.emoji) { c.lineWidth = Math.max(3, it.size / 7); c.strokeStyle = it.strokeColor; c.strokeText(l, it.x, top + i * lh); }
      c.fillStyle = it.color; c.fillText(l, it.x, top + i * lh);
    });
    c.restore();
  }
}
function render() {
  ctx.clearRect(0, 0, S, S);
  if (st.ajustando && st.tool === 'move' && st.srcW) { desenhaRecorte(); if (st.kind === 'video' && st.video && !st.video.paused && st.video.currentTime >= st.vStart + st.vDur) st.video.currentTime = st.vStart; requestAnimationFrame(render); return; }
  drawBase(ctx, false);
  ctx.drawImage(paint, 0, 0);
  drawItems(ctx);
  const it = st.items[st.sel];
  if (it) { const { w, h } = measure(ctx, it); ctx.save(); ctx.setLineDash([8, 6]); ctx.lineWidth = 2; ctx.strokeStyle = '#7bdb9b'; ctx.strokeRect(it.x - w / 2 - 8, it.y - h / 2 - 6, w + 16, h + 12); ctx.restore(); }
  if (st.kind === 'video' && st.video && !st.video.paused && st.video.currentTime >= st.vStart + st.vDur) st.video.currentTime = st.vStart;
  if (st.kind === 'video' && st.video) $('#v-time').textContent = fmt(Math.max(0, st.video.currentTime - st.vStart));
  requestAnimationFrame(render);
}

// ---------- ponteiro: mover, zoom com dois dedos, pintar, arrastar textos ----------
const pts = new Map(); let drag = null, pinch = null, last = null;
const toCanvas = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * S / r.width, y: (e.clientY - r.top) * S / r.height }; };
function hitItem(p) {
  for (let i = st.items.length - 1; i >= 0; i--) { const it = st.items[i]; const { w, h } = measure(ctx, it); if (Math.abs(p.x - it.x) <= w / 2 + 12 && Math.abs(p.y - it.y) <= h / 2 + 10) return i; }
  return -1;
}
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, toCanvas(e));
  const p = toCanvas(e);
  if (st.ajustando && st.tool === 'move') { recorteDrag = recortePointer('down', p); return; }
  if (pts.size === 2 && st.tool === 'move') { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: st.s, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, x: st.x, y: st.y }; drag = null; return; }
  if (st.tool === 'brush' || st.tool === 'eraser') { pushHist(); last = p; stroke(p, p); return; }
  const hit = hitItem(p);
  if (hit >= 0) { st.sel = hit; showSel(); pushHist(); drag = { item: hit, dx: p.x - st.items[hit].x, dy: p.y - st.items[hit].y }; return; }
  if (st.tool === 'text') { addText(p); return; }
  if (st.sel >= 0) { st.sel = -1; showSel(); }
  if ((st.kind === 'image' || st.kind === 'video') && st.formato === 'inteira') drag = { base: true, sx: p.x - st.x, sy: p.y - st.y };
});
cv.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, toCanvas(e)); const p = toCanvas(e);
  if (st.ajustando && st.tool === 'move') { recortePointer('move', p); return; }
  if (pinch && pts.size === 2) {
    const [a, b] = [...pts.values()]; const k = Math.hypot(a.x - b.x, a.y - b.y) / pinch.d;
    zoomAround(pinch.s * k, pinch.cx, pinch.cy, pinch); return;
  }
  if (last) { stroke(last, p); last = p; return; }
  if (drag?.base) { st.x = p.x - drag.sx; st.y = p.y - drag.sy; return; }
  if (drag) { const it = st.items[drag.item]; it.x = p.x - drag.dx; it.y = p.y - drag.dy; }
});
const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) { drag = null; last = null; recorteDrag = null; } };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { if (st.tool !== 'move' || !st.srcW || st.formato !== 'inteira') return; e.preventDefault(); const p = toCanvas(e); zoomAround(st.s * (e.deltaY < 0 ? 1.08 : 1 / 1.08), p.x, p.y); }, { passive: false });
function zoomAround(ns, cx, cy, from = null) {
  ns = Math.min(Math.max(ns, 0.02), 40); const o = from || { s: st.s, x: st.x, y: st.y };
  st.x = cx - (cx - o.x) * ns / o.s; st.y = cy - (cy - o.y) * ns / o.s; st.s = ns; syncZoom();
}
function stroke(a, b) {
  pctx.save(); pctx.lineCap = pctx.lineJoin = 'round';
  if (st.tool === 'eraser') { pctx.globalCompositeOperation = 'destination-out'; pctx.lineWidth = st.eraser; pctx.strokeStyle = '#000'; }
  else { pctx.lineWidth = st.brush.size; pctx.strokeStyle = st.brush.color; }
  pctx.beginPath(); pctx.moveTo(a.x, a.y); pctx.lineTo(b.x + 0.01, b.y); pctx.stroke(); pctx.restore();
}

// ---------- ferramentas ----------
const HINTS = { move: 'Arraste para mover. Use dois dedos (ou a rodinha do mouse) para dar zoom.', brush: 'Desenhe com o dedo ou o mouse.', eraser: 'Passe por cima do desenho para apagar.', text: 'Toque na figurinha para colocar um texto; toque num texto para editar ou arrastar.', emoji: 'Escolha um emoji; depois arraste ele na figurinha.' };
function setTool(t) {
  if (t !== 'move') fimRecorte();
  st.tool = t; $$('.tool[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $('#stage').classList.toggle('draw', t === 'brush' || t === 'eraser');
  for (const p of ['brush', 'eraser', 'text', 'emoji']) $('#p-' + p).hidden = p !== t;
  $('#p-move').hidden = t !== 'move' || st.kind === 'blank';
  $('#hint').textContent = t === 'move' && st.ajustando ? DICAS_FORMATO.recortar : HINTS[t];
}
$$('.tool[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
function swatches(el, get, set) {
  el.innerHTML = COLORS.map(c => `<button style="background:${c}" data-c="${c}" aria-label="Cor ${c}"></button>`).join('') + '<label aria-label="Outra cor"><input type="color"></label>';
  const sync = () => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === get())));
  el.onclick = e => { const b = e.target.closest('button'); if (b) { set(b.dataset.c); sync(); } };
  el.querySelector('input').oninput = e => { set(e.target.value); sync(); };
  sync(); return sync;
}
swatches($('#sw-brush'), () => st.brush.color, c => { st.brush.color = c; });
const bindRange = (id, fn, out = v => v) => { const i = $(id); const o = i.parentElement.querySelector('output'); const go = () => { fn(+i.value); o.textContent = out(+i.value); }; i.oninput = go; return i; };
bindRange('#brush-size', v => { st.brush.size = v; });
bindRange('#eraser-size', v => { st.eraser = v; });
$('#clear-paint').onclick = () => { pushHist(); pctx.clearRect(0, 0, S, S); };

// textos e emojis
function addText(p) {
  pushHist();
  st.items.push({ text: 'Texto', x: p?.x ?? S / 2, y: p?.y ?? S * 0.82, size: 64, font: 'Nunito', color: '#ffffff', strokeOn: true, strokeColor: '#000000' });
  st.sel = st.items.length - 1; setTool('text'); showSel(); $('#t-val').select();
}
$('#add-text').onclick = () => addText();
function addEmoji(e) { pushHist(); st.items.push({ text: e, emoji: true, x: S / 2, y: S / 2, size: 120, font: 'Nunito', color: '#000', strokeOn: false, strokeColor: '#000' }); st.sel = st.items.length - 1; showSel(); }
$('#emojis').innerHTML = EMOJIS.map(e => `<button aria-label="${e}">${e}</button>`).join('');
$('#emojis').onclick = e => { const b = e.target.closest('button'); if (b) addEmoji(b.textContent); };
$('#emoji-any').onkeydown = e => { if (e.key === 'Enter' && e.target.value.trim()) { addEmoji(e.target.value.trim()); e.target.value = ''; } };
$('#t-fonts').innerHTML = FONTS.map(([f, w, n]) => `<button data-f="${f}" style="font-family:'${f}';font-weight:${w}">${n}</button>`).join('');
const syncTextColor = swatches($('#sw-text'), () => st.items[st.sel]?.color, c => { const it = st.items[st.sel]; if (it) it.color = c; });
const syncStrokeColor = swatches($('#sw-stroke'), () => st.items[st.sel]?.strokeColor, c => { const it = st.items[st.sel]; if (it) it.strokeColor = c; });
function showSel() {
  const it = st.items[st.sel];
  $('#text-edit').hidden = !it; $('#text-tip').hidden = !!it;
  if (!it) return;
  if (st.tool !== 'text') setTool('text');
  $('#t-val').value = it.text; $('#t-size').value = it.size; $('#t-size-o').textContent = it.size; $('#t-stroke').checked = it.strokeOn;
  $('#t-val').closest('label').hidden = !!it.emoji; $('#t-fonts').hidden = $('#sw-text').hidden = $('#sw-stroke').hidden = !!it.emoji;
  $('#t-stroke').closest('.row-sw').hidden = !!it.emoji;
  $$('#t-fonts button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === it.font)));
  syncTextColor(); syncStrokeColor();
}
$('#t-val').oninput = e => { const it = st.items[st.sel]; if (it) it.text = e.target.value; };
$('#t-fonts').onclick = e => { const b = e.target.closest('button'); const it = st.items[st.sel]; if (b && it) { it.font = b.dataset.f; showSel(); document.fonts?.load(`40px "${b.dataset.f}"`); } };
bindRange('#t-size', v => { const it = st.items[st.sel]; if (it) it.size = v; });
$('#t-stroke').onchange = e => { const it = st.items[st.sel]; if (it) it.strokeOn = e.target.checked; };
$('#t-del').onclick = () => { if (st.sel < 0) return; pushHist(); st.items.splice(st.sel, 1); st.sel = -1; showSel(); };
addEventListener('keydown', e => {
  if (e.target.matches('input,textarea')) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && st.sel >= 0) { pushHist(); st.items.splice(st.sel, 1); st.sel = -1; showSel(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? $('#redo') : $('#undo')).click(); }
});

// enquadrar / ajustes
function syncZoom() { const [w, h] = baseDims(); const base = w ? Math.min(S / w, S / h) : 1; const pct = Math.round(st.s / base * 100); $('#zoom').value = Math.min(400, Math.max(10, pct)); $('#zoom-o').textContent = pct + '%'; }
$('#zoom').oninput = e => { const [w, h] = baseDims(); if (!w) return; zoomAround(Math.min(S / w, S / h) * e.target.value / 100, S / 2, S / 2); };

$('#rotate').onclick = () => { st.rot = (st.rot + 90) % 360; st.sel = null; if (st.formato === 'recortar') { st.ajustando = true; setFormato('recortar'); } else fit('contain'); };
$('#flip').onclick = () => { st.flip = !st.flip; };
for (const [id, k] of [['#f-bri', 'bri'], ['#f-con', 'con'], ['#f-sat', 'sat']]) bindRange(id, v => { st.filt[k] = v; });
$('#bgs').onchange = () => { const v = $('input[name=bg]:checked').value; st.bg = v === 'custom' ? $('#bg-custom').value : v; };
$('#bg-custom').oninput = e => { $('input[name=bg][value=custom]').checked = true; st.bg = e.target.value; };

// ---------- carregar a midia ----------
function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Não consegui abrir essa imagem.')); i.src = src; });
}
function loadVideo(src) {
  return new Promise((res, rej) => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.loop = false; v.preload = 'auto'; v.crossOrigin = 'anonymous';
    v.onended = () => { v.currentTime = st.vStart; v.play().catch(() => {}); }; // volta para o comeco do trecho
    v.onloadeddata = () => res(v); v.onerror = () => rej(new Error('Não consegui abrir esse vídeo. Tente MP4.')); v.src = src;
  });
}
async function start(kind, { file, base } = {}) {
  showMsg('Abrindo…', true);
  try {
    st.kind = kind; st.img = st.video = null; st.srcW = st.srcH = 0; st.rot = 0; st.flip = false; st.videoFile = null; st.videoFromBase = false; st.uploadedVideo = null;
    if (kind === 'image') {
      const src = base ? URL.createObjectURL(await (await api('/api/fig/midia')).blob()) : URL.createObjectURL(file);
      st.img = await loadImage(src); st.srcW = st.img.naturalWidth; st.srcH = st.img.naturalHeight; fit('contain');
    } else if (kind === 'video') {
      if (file && file.size > 60 * 1024 * 1024) throw new Error('Esse vídeo passa de 60 MB. Escolha um menor ou corte antes.');
      const src = base ? URL.createObjectURL(await (await api('/api/fig/midia')).blob()) : URL.createObjectURL(file);
      st.video = await loadVideo(src); st.srcW = st.video.videoWidth; st.srcH = st.video.videoHeight; st.videoFile = file || null; st.videoFromBase = !!base;
      const dur = isFinite(st.video.duration) ? st.video.duration : 8;
      $('#v-start').max = Math.max(0, dur - 0.5).toFixed(1); $('#v-dur').max = Math.min(8, dur).toFixed(1); $('#v-dur').value = Math.min(8, dur).toFixed(1);
      st.vStart = 0; st.vDur = +$('#v-dur').value; $('#v-start').value = 0; $('#v-start-o').textContent = fmt(0); $('#v-dur-o').textContent = fmt(st.vDur);
      fit('contain'); st.video.play().catch(() => {});
    }
    st.sel = null; st.formato = 'inteira'; st.ajustando = false; if (kind !== 'blank') setFormato('inteira');
    $$('.img-only').forEach(e => { e.hidden = kind !== 'image'; }); $('#snd-len').hidden = kind === 'video' || !['mp3', 'outro', 'gravar'].includes(st.som);
    $$('.vid-only').forEach(e => { e.hidden = kind !== 'video'; });
    $('#p-video').hidden = kind !== 'video';
    $('#move-title').textContent = kind === 'video' ? 'Enquadrar o vídeo' : 'Enquadrar a foto';
    if (kind === 'blank') { st.bg = ''; }
    if (st.som === 'video' && kind !== 'video') { $('input[name=som][value=nenhum]').checked = true; setSom('nenhum'); }
    $('#ed-start').hidden = true; $('#ed-msg').hidden = true; $('#ed-main').hidden = false;
    setTool(kind === 'blank' ? 'brush' : 'move'); syncUndo();
  } catch (e) { showMsg(e.message, false, true); }
}
$$('[data-pick]').forEach(b => b.onclick = () => {
  const k = b.dataset.pick; if (k === 'blank') return start('blank');
  const inp = k === 'image' ? $('#file-image') : $('#file-video'); inp.value = ''; inp.click();
});
$('#file-image').onchange = e => e.target.files[0] && start('image', { file: e.target.files[0] });
$('#file-video').onchange = e => { const f = e.target.files[0]; if (!f) return; start(f.type === 'image/gif' ? 'video' : 'video', { file: f }); };
$('#pk-base').onclick = () => start(meta.base, { base: true });
$('#restart').onclick = () => {
  if ((hist.length || st.items.length) && !confirm('Começar outra figurinha? O que você fez nesta vai sumir.')) return;
  pctx.clearRect(0, 0, S, S); st.items = []; st.sel = -1; hist.length = 0; redoStack.length = 0; st.video?.pause();
  $('#ed-main').hidden = true; $('#ed-start').hidden = false; $('#send-msg').textContent = ''; scrollTo(0, 0);
};

// trecho do video
bindRange('#v-start', v => { st.vStart = v; if (st.video) st.video.currentTime = v; }, fmt);
bindRange('#v-dur', v => { st.vDur = v; }, fmt);
$('#v-play').onclick = () => { const v = st.video; if (!v) return; if (v.paused) { v.play(); $('#v-play .ms').textContent = 'pause'; } else { v.pause(); $('#v-play .ms').textContent = 'play_arrow'; } };

// ---------- som ----------
const aud = $('#aud');
function setSom(v) {
  st.som = v;
  const needFile = v === 'mp3' || v === 'outro';
  $('#snd-file').hidden = !(needFile && st.audioFile && st.audioKind === v);
  $('#snd-rec').hidden = v !== 'gravar';
  $('#snd-len').hidden = st.kind === 'video' || !['mp3', 'outro', 'gravar', 'original'].includes(v);
  $('#snd-play').hidden = v === 'nenhum' || ((needFile || v === 'gravar') && !(st.audioFile && st.audioKind === v));
  if (v === 'original' && st.origSound) { aud.src = st.origSound; const sec = meta?.figurinha?.somSeg || 10; $('#snd-dur').max = Math.min(30, Math.max(1, sec)); st.sDur = Math.min(30, Math.max(1, sec)); $('#snd-dur').value = st.sDur; $('#snd-dur-o').textContent = st.sDur + ' s'; st.sStart = 0; }
  else if (st.audioFile && (needFile || v === 'gravar') && st.audioKind === v) aud.src = URL.createObjectURL(st.audioFile);
  if (st.video) st.video.muted = v !== 'video';
  if (needFile && !(st.audioFile && st.audioKind === v)) { const inp = v === 'mp3' ? $('#file-mp3') : $('#file-outro'); inp.value = ''; inp.click(); }
}
$('#snd').onchange = e => { if (e.target.name === 'som') setSom(e.target.value); };
async function useAudio(blob, name, kind) {
  st.audioFile = blob; st.audioName = name; st.audioKind = kind; st.uploadedAudio = null;
  aud.src = URL.createObjectURL(blob);
  await new Promise(r => { aud.onloadedmetadata = r; aud.onerror = r; setTimeout(r, 4000); });
  st.audioDur = isFinite(aud.duration) ? aud.duration : 30;
  $('#snd-name').textContent = name; $('#snd-start').max = Math.max(0, st.audioDur - 0.5).toFixed(1); $('#snd-start').value = 0; st.sStart = 0; $('#snd-start-o').textContent = fmt(0);
  $('#snd-dur').max = Math.min(30, Math.max(1, st.audioDur)).toFixed(1); st.sDur = Math.min(+$('#snd-dur').value, +$('#snd-dur').max); $('#snd-dur').value = st.sDur; $('#snd-dur-o').textContent = st.sDur + ' s';
  setSom(kind);
}
$('#file-mp3').onchange = e => e.target.files[0] && useAudio(e.target.files[0], e.target.files[0].name, 'mp3');
$('#file-outro').onchange = e => e.target.files[0] && useAudio(e.target.files[0], e.target.files[0].name, 'outro');
$('#snd-change').onclick = () => { const inp = st.som === 'outro' ? $('#file-outro') : $('#file-mp3'); inp.value = ''; inp.click(); };
bindRange('#snd-start', v => { st.sStart = v; }, fmt);
bindRange('#snd-dur', v => { st.sDur = v; }, v => v + ' s');
let playT = null;
$('#snd-play').onclick = () => {
  clearTimeout(playT);
  if (st.som === 'video' && st.video) { st.video.currentTime = st.vStart; st.video.muted = false; st.video.play(); return; }
  const len = st.kind === 'video' ? st.vDur : st.sDur;
  aud.currentTime = st.som === 'gravar' || st.som === 'original' ? 0 : st.sStart; aud.play();
  if (st.kind === 'video' && st.video) { st.video.currentTime = st.vStart; st.video.play(); }
  playT = setTimeout(() => aud.pause(), len * 1000);
};
// gravar na hora
let rec = null, recT0 = 0, recTimer = null;
$('#rec-btn').onclick = async () => {
  if (rec) { rec.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
    const chunks = []; rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop()); clearInterval(recTimer);
      $('#rec-btn').classList.remove('on'); $('#rec-btn').innerHTML = '<span class="ms">mic</span>Gravar de novo';
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' }); rec = null;
      const secs = (Date.now() - recT0) / 1000;
      await useAudio(blob, `Gravação de ${fmt(secs)}`, 'gravar');
      st.audioDur = secs; $('#snd-dur').max = Math.min(30, Math.max(1, secs)).toFixed(1); st.sDur = Math.min(30, Math.max(1, +secs.toFixed(1))); $('#snd-dur').value = st.sDur; $('#snd-dur-o').textContent = st.sDur + ' s';
      $('#rec-tip').textContent = 'Pronto! Toque em "Ouvir o trecho" para conferir.';
    };
    rec.start(250); recT0 = Date.now();
    $('#rec-btn').classList.add('on'); $('#rec-btn').innerHTML = '<span class="ms">stop</span>Parar';
    const max = st.kind === 'video' ? st.vDur : 30;
    recTimer = setInterval(() => { const s = (Date.now() - recT0) / 1000; $('#rec-time').textContent = fmt(s); if (s >= max) rec?.stop(); }, 100);
    if (st.kind === 'video' && st.video) { st.video.currentTime = st.vStart; st.video.play(); } // grava vendo o video
  } catch { $('#rec-tip').textContent = 'Não consegui usar o microfone. Libere o microfone para este site nas configurações do navegador.'; }
};
const extOf = (name, type) => { const m = /\.([a-z0-9]{2,4})$/i.exec(name || ''); if (m) return m[1].toLowerCase(); return /ogg/.test(type) ? 'ogg' : /mp4|m4a|aac/.test(type) ? 'm4a' : /mpeg|mp3/.test(type) ? 'mp3' : 'webm'; };

// ---------- enviar ----------
function exportCanvas(withBase) {
  const c = Object.assign(document.createElement('canvas'), { width: S, height: S }), x = c.getContext('2d');
  if (withBase) drawBase(x, true); else if (st.kind === 'blank' && st.bg) { x.fillStyle = st.bg; x.fillRect(0, 0, S, S); }
  x.drawImage(paint, 0, 0); drawItems(x);
  return new Promise(r => c.toBlob(r, 'image/png'));
}
const say = (t, cls = '') => { const m = $('#send-msg'); m.textContent = t; m.className = 'send-msg ' + cls; };
$('#send').onclick = async () => {
  const btn = $('#send'); btn.disabled = true;
  try {
    if (['mp3', 'outro', 'gravar'].includes(st.som) && !st.audioFile) throw new Error('Escolha ou grave o áudio primeiro (ou marque "Sem som").');
    const opts = { tipo: st.kind === 'video' ? 'video' : 'image', som: ['video', 'nenhum', 'original'].includes(st.som) ? st.som : 'arquivo', pacote: $('#pack').value.trim(), autor: $('#author').value.trim(), noPacote: !$('#no-pacote').hidden && $('#no-pacote-cb').checked };
    if (st.kind === 'video') {
      say('Preparando o desenho…');
      await upload('overlay', await exportCanvas(false), 'png');
      if (st.videoFile && st.uploadedVideo !== st.videoFile) {
        await upload('video', st.videoFile, extOf(st.videoFile.name, st.videoFile.type), p => say(`Enviando o vídeo… ${Math.round(p * 100)}%`));
        st.uploadedVideo = st.videoFile;
      }
      if (st.ajustando) fimRecorte();
      Object.assign(opts, { inicio: st.vStart, duracao: st.vDur, escala: st.s, largura: st.srcW, altura: st.srcH, x: st.x, y: st.y, fundo: st.bg },
        st.formato === 'esticar' ? { escalaX: S / st.srcW, escalaY: S / st.srcH, x: 0, y: 0 } : {});
    } else {
      if (st.ajustando) fimRecorte();
      say('Preparando a imagem…');
      // com fundo transparente e "so desenho", o fundo fica vazio mesmo
      await upload('final', await exportCanvas(true), 'png');
    }
    if (opts.som === 'original') Object.assign(opts, { somInicio: 0, somDuracao: st.sDur });
    if (opts.som === 'arquivo') {
      if (st.uploadedAudio !== st.audioFile) { await upload('audio', st.audioFile, extOf(st.audioName, st.audioFile.type), p => say(`Enviando o áudio… ${Math.round(p * 100)}%`)); st.uploadedAudio = st.audioFile; }
      Object.assign(opts, { somInicio: st.som === 'gravar' ? 0 : st.sStart, somDuracao: st.sDur });
    }
    say(st.kind === 'video' ? 'Montando a figurinha animada… (uns 10 segundos)' : 'Montando a figurinha…');
    const r = await apiJson('/api/fig/criar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opts) });
    if (r.publico) { await mostrarPublico(r); say(`✓ Pronto! Sua figurinha${r.comSom ? ' com som' : ''} está logo abaixo.`, 'ok'); btn.disabled = false; return; }
    const pk = r.pacote ? (r.pacote.erro ? ` Não entrou no pacote: ${r.pacote.erro}` : ` E entrou no pacote "${r.pacote.nome}" (${r.pacote.n}/30).`) : '';
    say(`✓ Pronto! A figurinha${r.comSom ? ' com som' : ''} chegou ${meta.chat && meta.chat !== 'conversa privada' ? `no grupo "${meta.chat}"` : 'no WhatsApp'}.${pk}`, 'ok');
  } catch (e) { say(e.message || 'Deu erro. Tente de novo.', 'err'); }
  btn.disabled = false;
};

// ---------- modo publico ("Criar figurinha" do site, sem WhatsApp) ----------
let pubBlobs = {};
async function mostrarPublico(r) {
  pubBlobs = {}; for (const f of r.arquivos) pubBlobs[f] = await blobOf(f).catch(() => null);
  $('#pub-out').hidden = false; $('#pub-img').src = URL.createObjectURL(pubBlobs['saida.webp']);
  const v = pubBlobs['saida.mp4']; $('#pub-vid').hidden = !v || !r.comSom; $('#pub-mp4').hidden = !v; if (v) $('#pub-vid').src = URL.createObjectURL(v);
  $('#pub-form').hidden = !!meta.publicada; $('#pub-out').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
$('#pub-webp').onclick = () => baixar(pubBlobs['saida.webp'], 'figurinha.webp');
$('#pub-mp4').onclick = () => baixar(pubBlobs['saida.mp4'], 'figurinha.mp4');
$('#pub-form').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector('button'), m = $('#pub-msg'); b.disabled = true; m.textContent = 'Enviando para a galeria…'; m.className = 'send-msg';
  try {
    const r = await apiJson('/api/publico/publicar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: f.nome.value, autor: f.autor.value, cat: f.cat.value }) });
    let l = []; try { l = JSON.parse(localStorage.getItem('gb-minhas')) || []; } catch {}
    if (!l.some(x => x.codigo === r.codigo)) l.unshift({ codigo: r.codigo, nome: f.nome.value, em: Date.now() });
    try { localStorage.setItem('gb-minhas', JSON.stringify(l.slice(0, 50))); } catch {}
    meta.publicada = r.codigo;
    m.className = 'send-msg ok'; m.innerHTML = `✓ Enviada! Código de acompanhamento: <b>${r.codigo}</b>. <a href="index.html#figurinhas/minhas">Ver em Minhas figurinhas</a>`;
  } catch (err) { m.className = 'send-msg err'; m.textContent = err.message; b.disabled = false; }
});

// ---------- figurinha pronta desmontada (/abrirfig) ----------
async function blobOf(arquivo) { const r = await api('/api/fig/midia' + (arquivo ? `?arquivo=${arquivo}` : '')); if (!r.ok) throw new Error('Não consegui baixar esse arquivo.'); return r.blob(); }
function baixar(blob, nome) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nome });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.parentNode?.removeChild(a); }, 2000);
}
async function showPecas() {
  const f = meta.figurinha; $('#pecas').hidden = false; $('#pick-title').hidden = false;
  $('#ed-start h1').textContent = 'Peças da figurinha';
  $('#pc-img').src = URL.createObjectURL(await blobOf('original.webp'));
  const chips = [f.animada ? '🎞️ Animada' : '🖼️ Estática', f.comSom ? `🔊 Com som (${f.somSeg || '?'} s)` : '🔇 Sem som', f.avatar && '🧑 Avatar', f.ia && '✨ Feita com IA'].filter(Boolean);
  $('#pc-chips').innerHTML = chips.map(c => `<span class="chip">${c}</span>`).join('');
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const dados = [['Pacote', f.pacote || '—'], ['Autor', f.autor || '—'], ['Emojis', f.emojis || '—'], ['Tamanho', `${f.kb} KB · ${f.largura}×${f.altura}`], f.animada && ['Animação', `${f.quadros} quadros · ${String(f.duracao).replace('.', ',')} s`]].filter(Boolean);
  $('#pc-dados').innerHTML = dados.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  if (f.comSom) {
    st.origSound = URL.createObjectURL(await blobOf(meta.arquivos.includes('som.mp3') ? 'som.mp3' : 'som.ogg'));
    $('#pc-audio').src = st.origSound; $('#pc-som').hidden = false; $('#pc-mudo').hidden = false;
    $$('.orig-only').forEach(e => { e.hidden = false; });
  }
  const nome = (f.pacote || 'figurinha').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40) || 'figurinha';
  const itens = [['original.webp', 'Figurinha (.webp)', 'sticky_note_2'], [null, f.animada ? 'Animação (.mp4)' : 'Imagem (.png)', f.animada ? 'movie' : 'image'], ['som.mp3', 'Som (.mp3)', 'music_note'], ['som.ogg', 'Som (.ogg)', 'graphic_eq']]
    .filter(([a]) => a === null || meta.arquivos.includes(a));
  $('#pc-baixar').innerHTML = itens.map(([a, label, icon], i) => `<button class="btn outlined small" data-i="${i}"><span class="ms">${icon}</span>${label}</button>`).join('');
  $('#pc-baixar').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return; const [a] = itens[b.dataset.i];
    b.disabled = true;
    try { baixar(await blobOf(a), a ? `${nome}.${a.split('.').pop()}` : `${nome}.${f.animada ? 'mp4' : 'png'}`); } catch (err) { alert(err.message); }
    b.disabled = false;
  };
  const abrir = async som => { await start(meta.base, { base: true }); const r = $(`input[name=som][value=${som}]`); if (r) { r.checked = true; setSom(som); } };
  $('#pc-editar').onclick = () => abrir(f.comSom ? 'original' : 'nenhum');
  $('#pc-trocar').onclick = () => abrir('mp3');
  $('#pc-mudo').onclick = async () => { await abrir('nenhum'); say('Sem som. Toque em "Mandar no WhatsApp" para receber a figurinha muda.'); };
}

// ---------- formato (recortar / esticar / inteira) ----------
$('#formato').addEventListener('click', e => { const b = e.target.closest('button[data-f]'); if (b) { setTool('move'); setFormato(b.dataset.f); } });
$('#recorte-ok').addEventListener('click', fimRecorte);

// ---------- abrir ----------
function showMsg(text, loading, error) {
  $('#ed-msg').hidden = false; $('#ed-msg').innerHTML = `<span class="ms ${loading ? 'spin' : ''}">${loading ? 'progress_activity' : error ? 'link_off' : 'info'}</span><p>${text}</p>`;
}
(async () => {
  setTool('move');
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(TOKEN)) return showMsg('Abra este editor pelo link que o bot manda quando você usa <b>/editarfig</b> no WhatsApp.', false, true);
  try {
    meta = await apiJson('/api/fig');
    $('#ed-chat').textContent = meta.publico ? 'Criar figurinha: grátis e sem cadastro. No fim você baixa e pode publicar na galeria.' : meta.chat ? `A figurinha vai para: ${meta.chat === 'conversa privada' ? 'a conversa onde você pediu' : `"${meta.chat}"`}` : '';
    if (meta.publico) { $('#send').lastChild.textContent = 'Criar figurinha'; $('#send .ms').textContent = 'auto_awesome'; }
    if (meta.pacote) $('#pack').value = meta.pacote; if (meta.autor) $('#author').value = meta.autor;
    if (meta.pacoteAberto) { $('#no-pacote').hidden = false; $('#no-pacote-txt').textContent = `Também colocar no pacote "${meta.pacoteAberto.nome}" (${meta.pacoteAberto.qtd}/30)`; }
    if (meta.figurinha) await showPecas(); else $('#pick-title').hidden = true;
    if (meta.modo === 'recorte' && meta.base) {
      requestAnimationFrame(render);
      await start(meta.base, { base: true });
      setTool('move'); setFormato('recortar');
      if (meta.base === 'video' && !meta.mudo) { const r = $('input[name=som][value=video]'); r.checked = true; setSom('video'); }
      $('#ed-msg').hidden = true; return;
    }
    if (meta.base && !meta.figurinha) { $('#pk-base').hidden = false; $('#pk-base-sub').textContent = meta.base === 'video' ? 'Vídeo ou figurinha animada' : 'Imagem'; }
    $('#ed-msg').hidden = true; $('#ed-start').hidden = false;
    requestAnimationFrame(render);
    // ja carrega as fontes do texto
    for (const [f] of FONTS) document.fonts?.load(`40px "${f}"`).catch(() => {});
  } catch (e) { showMsg(e.message, false, true); }
})();
