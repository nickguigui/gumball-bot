// Figurinhas avulsas (estilo StickerZap): galeria com categorias, curtidas, "em alta", página de cada figurinha,
// "Criar figurinha" sem cadastro (abre o editor no modo público) e "Minhas figurinhas" (códigos deste aparelho).
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const REPO = 'nickguigui/gumball-bot';
const RAW = `https://raw.githubusercontent.com/${REPO}/galeria`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const api = (p, o) => window.gumballApi(p, o);
export const CATS = { engracadas: '😂 Engraçadas', reacoes: '😮 Reações', bomdia: '☀️ Bom dia e boa noite', amor: '❤️ Amor', futebol: '⚽ Futebol', musica: '🎵 Música', animais: '🐶 Animais', outras: '✨ Outras' };
const POR_PAGINA = 24;
let figs = null, stats = {}, mostrando = POR_PAGINA, cat = '', aberta = null;

async function getJson(file) {
  for (const u of [`${RAW}/${file}?t=${Date.now()}`, `https://api.github.com/repos/${REPO}/contents/${file}?ref=galeria`]) {
    const r = await fetch(u, { cache: 'no-store', headers: u.includes('api.github') ? { Accept: 'application/vnd.github.raw+json' } : {} }).catch(() => null);
    if (r?.ok) { const j = await r.json().catch(() => null); if (j) return j; }
  }
  return null;
}
async function carregar(forcar) {
  if (figs && !forcar) return render();
  const idx = await getJson('index.json');
  figs = (idx?.avulsas || []).filter(f => !f.oculto);
  render();
  api('/api/galeria/stats').then(r => { stats = r.stats || {}; render(); }).catch(() => {});
}
const st = id => stats[id] || [0, 0, 0]; // [vistas, curtidas, vistas nas ultimas 48h]
const favs = () => new Set(store.get('gb-favs', []));
const seg = n => `${String(Math.round(n * 10) / 10).replace('.', ',')} s`;
const meta = f => [CATS[f.cat] || CATS.outras, f.som ? 'Com som' : 'Sem som', f.dur ? seg(f.dur) : ''].filter(Boolean).join(' · ');
const card = f => `<a class="fa-card" href="#figurinhas/f-${esc(f.id)}">
    <span class="fa-img"><img loading="lazy" src="${RAW}/f/${esc(f.id)}/fig.webp" alt="">${f.som ? '<span class="fa-som ms" title="Com som">volume_up</span>' : ''}</span>
    <b>${esc(f.nome)}</b><small>${esc(meta(f))}</small>
    <small class="fa-num"><span class="ms">favorite</span>${st(f.id)[1]} <span class="ms">visibility</span>${st(f.id)[0]}</small></a>`;

function lista() {
  const q = norm($('#fa-busca').value), ordem = $('#fa-ordem').value, som = $('#fa-som').checked, fv = favs();
  let l = figs.filter(f => (!cat || f.cat === cat) && (!som || f.som) && (!q || norm(`${f.nome} ${f.autor} ${CATS[f.cat]}`).includes(q)));
  if (ordem === 'favoritos') l = l.filter(f => fv.has(f.id));
  const k = { alta: f => st(f.id)[2] * 3 + st(f.id)[1] * 5, curtidas: f => st(f.id)[1], vistas: f => st(f.id)[0] }[ordem];
  return k ? l.slice().sort((a, b) => k(b) - k(a) || b.em - a.em) : l;
}
function render() {
  if (!figs) return;
  const l = lista();
  $('#fa-grid').innerHTML = l.length ? l.slice(0, mostrando).map(card).join('')
    : `<p class="muted">${figs.length ? ($('#fa-ordem').value === 'favoritos' ? 'Você ainda não curtiu nenhuma figurinha com esse filtro.' : 'Nenhuma figurinha com esse filtro.') : 'Ainda não tem figurinhas. Seja o primeiro: toque em <b>Criar figurinha</b>!'}</p>`;
  $('#fa-mais').hidden = l.length <= mostrando;
}
$('#fa-busca').addEventListener('input', () => { mostrando = POR_PAGINA; render(); });
$('#fa-ordem').addEventListener('change', () => { mostrando = POR_PAGINA; render(); });
$('#fa-som').addEventListener('change', () => { mostrando = POR_PAGINA; render(); });
$('#fa-mais').addEventListener('click', () => { mostrando += POR_PAGINA; render(); });
$('#fa-cats').innerHTML = `<button class="chip on" data-cat="">Todas</button>` + Object.entries(CATS).map(([k, v]) => `<button class="chip" data-cat="${k}">${v}</button>`).join('');
$('#fa-cats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; cat = b.dataset.cat; $$('#fa-cats .chip').forEach(x => x.classList.toggle('on', x === b)); mostrando = POR_PAGINA; render(); });

// ---------- página da figurinha ----------
async function baixar(url, nome) {
  try { const b = await (await fetch(url)).blob(); const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: nome }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
  catch { open(url, '_blank'); }
}
const arq = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'figurinha';
function abrirFig(id) {
  const f = figs?.find(x => x.id === id); const d = $('#fa-dialog');
  if (!f) { d.querySelector('.fa-d-corpo').innerHTML = '<h2>Figurinha não encontrada</h2><p class="muted">Ela pode ter sido apagada.</p>'; d.showModal?.(); return; }
  aberta = f; const base = `${RAW}/f/${f.id}`, fv = favs().has(f.id), [v, c] = st(f.id);
  const rel = figs.filter(x => x.cat === f.cat && x.id !== f.id).slice(0, 6);
  d.querySelector('.fa-d-corpo').innerHTML = `
    <div class="fa-d-midia">${f.mp4 ? `<video src="${base}/video.mp4" controls playsinline loop poster="${base}/fig.webp"></video>` : `<img src="${base}/fig.webp" alt="">`}</div>
    <h2>${esc(f.nome)}</h2>
    <p class="muted">${esc(meta(f))}${f.autor ? ` · por ${esc(f.autor)}` : ''}</p>
    <p class="fa-num"><span class="ms">favorite</span><span id="fa-c">${c}</span> ${c === 1 ? 'curtida' : 'curtidas'} · <span class="ms">visibility</span>${v} ${v === 1 ? 'visualização' : 'visualizações'}</p>
    <div class="fa-d-acoes">
      <button class="btn ${fv ? 'filled' : 'tonal'}" id="fa-curtir"><span class="ms">favorite</span>${fv ? 'Curtida' : 'Curtir'}</button>
      <button class="btn filled" id="fa-zap"><span class="ms">send_to_mobile</span>Receber no WhatsApp</button>
      <button class="btn tonal" id="fa-dl-webp"><span class="ms">download</span>Baixar figurinha</button>
      ${f.mp4 ? `<button class="btn tonal" id="fa-dl-mp4"><span class="ms">movie</span>Baixar MP4${f.som ? ' com som' : ''}</button>` : ''}
      <button class="btn text" id="fa-share"><span class="ms">share</span>Compartilhar</button>
    </div>
    <p class="gal-dica" id="fa-dica" hidden></p>
    <details class="fa-como"><summary>❓ Como colocar no WhatsApp?</summary>
      <p><b>Com som:</b> mande <code>/pegar ${esc(f.id)}</code> num grupo ou conversa que tenha um Gumball. Ele manda a figurinha com som e é só favoritar.</p>
      <p><b>Sem bot:</b> baixe a figurinha e envie o arquivo para alguém. No celular, abra o arquivo no WhatsApp e salve.</p>
    </details>
    ${rel.length ? `<h3 class="fa-rel-t">Mais de ${esc(CATS[f.cat] || '')}</h3><div class="fa-grid fa-rel">${rel.map(card).join('')}</div>` : ''}
    <button class="btn text danger-link" id="fa-denunciar"><span class="ms">flag</span>Denunciar esta figurinha</button>`;
  if (!d.open) d.showModal ? d.showModal() : d.setAttribute('open', '');
  d.scrollTop = 0;
  api('/api/galeria/ver', { method: 'POST', body: { id: f.id } }).then(r => { stats[f.id] = [r.v, r.c, st(f.id)[2]]; }).catch(() => {});
  const dica = h => { $('#fa-dica').hidden = false; $('#fa-dica').innerHTML = h; };
  $('#fa-curtir').onclick = async () => {
    const s = favs(), on = !s.has(f.id); on ? s.add(f.id) : s.delete(f.id); store.set('gb-favs', [...s]);
    const b = $('#fa-curtir'); b.className = `btn ${on ? 'filled' : 'tonal'}`; b.innerHTML = `<span class="ms">favorite</span>${on ? 'Curtida' : 'Curtir'}`;
    try { const r = await api('/api/galeria/curtir', { method: 'POST', body: { id: f.id, on } }); $('#fa-c').textContent = r.c; stats[f.id] = [st(f.id)[0], r.c, st(f.id)[2]]; } catch {}
  };
  $('#fa-zap').onclick = () => {
    const cmd = `/pegar ${f.id}`;
    dica(`Mande <code>${cmd}</code> num grupo ou conversa que tenha um Gumball e ele manda a figurinha${f.som ? ' <b>com som</b>' : ''}. <button class="btn text small" id="fa-copiar"><span class="ms">content_copy</span>Copiar</button>`);
    $('#fa-copiar').onclick = () => navigator.clipboard?.writeText(cmd).then(() => { $('#fa-copiar').innerHTML = '<span class="ms">check</span>Copiado'; });
  };
  $('#fa-dl-webp').onclick = () => baixar(`${base}/fig.webp`, `${arq(f.nome)}.webp`);
  if ($('#fa-dl-mp4')) $('#fa-dl-mp4').onclick = () => baixar(`${base}/video.mp4`, `${arq(f.nome)}.mp4`);
  $('#fa-share').onclick = async () => {
    const url = `${location.origin}${location.pathname}#figurinhas/f-${f.id}`;
    if (navigator.share) navigator.share({ title: f.nome, text: `Figurinha "${f.nome}" no Gumball`, url }).catch(() => {});
    else { await navigator.clipboard?.writeText(url); dica('Link copiado!'); }
  };
  $('#fa-denunciar').onclick = async () => {
    const motivo = prompt('Por que esta figurinha não deveria estar aqui? (ex.: conteúdo sexual, violência, ódio, golpe)'); if (motivo === null) return;
    try { await api('/api/galeria/denunciar', { method: 'POST', body: { id: f.id, motivo } }); dica('Obrigado. A denúncia foi enviada para o dono do Gumball.'); } catch (e) { dica(esc(e.message)); }
  };
}
$('#fa-dialog').addEventListener('close', () => { $('#fa-dialog video')?.pause(); aberta = null; if (/^#figurinhas\/f-/.test(location.hash)) history.replaceState(null, '', '#figurinhas'); });
$('#fa-dialog').addEventListener('click', e => { if (e.target === e.currentTarget || e.target.closest('.fa-d-fechar')) e.currentTarget.close(); });

// ---------- criar e "minhas figurinhas" ----------
async function criar() {
  const b = $('#fa-criar'); b.disabled = true; const t = b.innerHTML; b.innerHTML = '<span class="ms spin">progress_activity</span>Abrindo o criador...';
  try { const r = await api('/api/publico/novo', { method: 'POST', body: {} }); location.href = `editor.html#${r.token}`; }
  catch (e) { alert(e.message); b.disabled = false; b.innerHTML = t; }
}
$('#fa-criar').addEventListener('click', criar);
const STATUS = { pendente: ['schedule', 'Em análise', ''], aprovada: ['check_circle', 'Aprovada', 'ok'], recusada: ['cancel', 'Recusada', 'err'], sumiu: ['help', 'Expirou', 'err'] };
async function minhas() {
  const l = store.get('gb-minhas', []);
  if (!l.length) { $('#fm-lista').innerHTML = '<li class="muted">Nenhuma figurinha criada neste aparelho ainda. Toque em <b>Criar figurinha</b>!</li>'; return; }
  let s = {}; try { s = (await api(`/api/publico/status?c=${l.map(x => x.codigo).join(',')}`)).status; } catch {}
  const base = await window.gumballBase?.().catch(() => '');
  $('#fm-lista').innerHTML = l.map(x => {
    const r = s[x.codigo] || { status: 'pendente' }; const [ic, txt, cls] = STATUS[r.status] || STATUS.pendente;
    const img = r.status === 'aprovada' && r.id ? `${RAW}/f/${r.id}/fig.webp` : r.status === 'pendente' && base ? `${base}/api/publico/arquivo?c=${x.codigo}&f=fig.webp` : 'icons/icon-192.png';
    return `<li><img src="${esc(img)}" alt="" loading="lazy"><div><b>${esc(r.nome || x.nome)}</b><p><span class="selo ${cls}"><span class="ms">${ic}</span>${txt}</span> · código <code>${esc(x.codigo)}</code></p>${r.motivo ? `<p class="muted small">Motivo: ${esc(r.motivo)}</p>` : ''}${r.status === 'pendente' ? '<p class="muted small">O dono do Gumball confere antes de aparecer na galeria.</p>' : ''}</div>${r.status === 'aprovada' && r.id ? `<a class="btn tonal small" href="#figurinhas/f-${esc(r.id)}">Ver</a>` : ''}</li>`;
  }).join('');
}
$('#fm-codigo').addEventListener('submit', e => {
  e.preventDefault(); const c = e.target.codigo.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 8) { e.target.codigo.focus(); return; }
  const l = store.get('gb-minhas', []); if (!l.some(x => x.codigo === c)) l.unshift({ codigo: c, nome: 'Figurinha', em: Date.now() }); store.set('gb-minhas', l.slice(0, 50));
  e.target.reset(); minhas();
});
let timerMinhas = null;

// ---------- rotas: #figurinhas (figurinhas) · /pacotes · /minhas · /f-<id> · /<pacote> ----------
function modo(m) {
  $$('#gal-modo input').forEach(i => { i.checked = i.value === m; });
  $('#fa-sec').hidden = m !== 'figs'; $('#gal-pacotes-lista').hidden = m !== 'pacotes'; $('#fm-sec').hidden = m !== 'minhas';
  clearInterval(timerMinhas); if (m === 'minhas') { minhas(); timerMinhas = setInterval(() => { if (!$('#fm-sec').hidden && !document.hidden) minhas(); }, 30000); }
}
$('#gal-modo').addEventListener('change', e => { location.hash = e.target.value === 'figs' ? 'figurinhas' : `figurinhas/${e.target.value}`; });
$('#fa-minhas').addEventListener('click', () => { location.hash = 'figurinhas/minhas'; });
const rotaPacotes = window.galeriaRota;
window.galeriaRota = sub => {
  if (!/^f-/.test(sub) && $('#fa-dialog').open) $('#fa-dialog').close();
  if (/^f-[a-z0-9]{7}$/.test(sub)) { modo('figs'); rotaPacotes(''); carregar().then(() => abrirFig(sub.slice(2))); return; }
  if (/^[a-z0-9]{6}$/.test(sub) && sub !== 'minhas') { modo('pacotes'); return rotaPacotes(sub); }
  modo(sub === 'pacotes' ? 'pacotes' : sub === 'minhas' ? 'minhas' : 'figs'); rotaPacotes('');
  if (sub !== 'pacotes' && sub !== 'minhas') carregar();
};
const [t, sub] = location.hash.slice(1).split('/'); if (t === 'figurinhas') window.galeriaRota(sub || '');
