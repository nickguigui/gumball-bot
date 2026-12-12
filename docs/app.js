// Gumball Bot site: abas, demo, comandos e gerador de canal (100% no navegador, gratis).
// A previa usa fatos reais da Wikipedia (sem IA, que bloqueia chamadas do navegador);
// no canal de verdade o bot usa IA no servidor para escrever cada post.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wa = s => esc(s).replace(/~([^~\n]+)~/g, '<s>$1</s>').replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>').replace(/^&gt; (.*)$/gm, '<span style="border-left:3px solid #8886;padding-left:8px;display:block">$1</span>');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const REPO = 'nickguigui/gumball-bot';
const pick = a => a[Math.floor(Math.random() * a.length)];

// ---------- navegacao ----------
// Indicador elastico das abas: desliza ate a aba ativa, passa do ponto e volta
const indicator = document.createElement('span'); indicator.className = 'indicator'; $('nav').prepend(indicator);
function moveIndicator(animate = true) {
  const on = $('nav a.on'); if (!on) return;
  if (!animate) indicator.style.transition = 'none';
  indicator.style.left = on.offsetLeft + 'px'; indicator.style.width = on.offsetWidth + 'px';
  if (animate) { indicator.classList.add('squish'); setTimeout(() => indicator.classList.remove('squish'), 160); }
  else { void indicator.offsetWidth; indicator.style.transition = ''; } // aplica a posicao sem animar e religa a transicao
  on.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: animate ? 'smooth' : 'auto' });
}
addEventListener('resize', () => moveIndicator(false));
document.fonts?.ready.then(() => moveIndicator(false));
function show(tab, animate = true) {
  $$('.tab').forEach(t => { t.hidden = t.id !== 'tab-' + tab; });
  $$('nav a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  moveIndicator(animate);
  window.scrollTo({ top: 0 });
}
document.addEventListener('click', e => { const a = e.target.closest('[data-tab]'); if (a) { e.preventDefault(); history.replaceState(null, '', '#' + a.dataset.tab); route(true); } });
const TABS = ['inicio', 'figurinhas', 'comandos', 'canal', 'conectar'];
// #figurinhas/abc123 abre direto um pacote da galeria
function route(animate) {
  const [t, sub] = location.hash.slice(1).split('/');
  show(TABS.includes(t) ? t : 'inicio', animate);
  if (t === 'figurinhas') window.galeriaRota?.(sub || '');
}
route(false);
// link direto (#canal) e botao voltar do navegador tambem trocam de aba
addEventListener('hashchange', () => route(true));
addEventListener('scroll', () => $('#top').classList.toggle('scrolled', scrollY > 4), { passive: true });

// ---------- playground: cada categoria mostra uma conversa de verdade ----------
// ['out', texto] = voce manda; ['in', texto, reacao?] = o bot responde; ['sticker', emoji]
const DEMOS = {
  figurinhas: [['out', '📷 foto do Lucas dormindo na aula\n/fig'], ['sticker', '😴'], ['out', '/brat hoje não'], ['sticker', '💚'], ['out', '/emojimix 😂+🔥'], ['sticker', '🥵']],
  musica: [['out', '/play coldplay yellow'], ['in', '🚀 *Pega a pipoca!* Já tô preparando seu som na qualidade máxima!', '🎵'], ['in', '🎧 _yellow.mp3_  4:26', '✅'], ['out', '/lyrics Queen - Bohemian Rhapsody'], ['in', '🎵 *Bohemian Rhapsody*\n👤 *Artista:* Queen\n\n📝 *Letra:*\n_(a letra completa vem aqui)_', '✅']],
  jogos: [['out', '/anagrama'], ['in', '🔤 *NOVO ANAGRAMA INICIADO!*\n\n👉 *SMONCAROID*\n💡 *Dica:* Aparelho para esquentar refeições\n⏳ 10 minutos', '🔤'], ['out', '/anagrama geladeira'], ['in', '❌ *Resposta Incorreta!* Tente novamente!'], ['out', '/anagrama microondas'], ['in', '🎉 *PARABÉNS! VOCÊ ACERTOU!*\n💰 *Prêmio:* +R$ 98,00\n⭐ *XP:* +14']],
  economia: [['out', '/daily'], ['in', '💰 *DAILY COLETADO*\n💵 *Recompensa:* +R$ 165,00\n✨ +24 XP\n💳 *Saldo:* R$ 340,00', '💰'], ['out', '/minerar'], ['in', '⛏️ *MINERAÇÃO*\n🎁 *Encontrou:* 💎 Diamante\n💵 +R$ 250,00', '⛏️'], ['out', '/roubar @Ana'], ['in', '🛡️ @Ana tinha um *Escudo Anti-Roubo*! O roubo falhou.']],
  zoeira: [['out', '/gado @Lucas'], ['in', '🐂 *GADÔMETRO*\n👤 @Lucas\n📊 _87%_  [▰▰▰▰▰▰▰▰▰▱]\n🌾 *Nível:* _PASTADOR PROFISSIONAL_', '🐂'], ['out', '/ship @Ana @Bia'], ['in', '💘 *SHIP*\n@Ana ❤️ @Bia\n❤️❤️❤️❤️❤️❤️❤️🤍🤍🤍 *73%*\n_Tem química aí! 🔥_', '💘']],
  moderacao: [['out', 'entra no meu grupo chat.whatsapp.com/xyz'], ['in', '⚠️ @Pedro, *link* não é permitido aqui! Advertência 1/3.'], ['out', '/fechargp 22:00'], ['in', '⏰ O grupo vai *fechar* todo dia às *22:00*.', '🔒'], ['out', '/msgbv'], ['in', '👋 Mensagem de boas-vindas *ativada*!']],
  utilidades: [['out', '/lembrete amanhã às 7h acordar'], ['in', '⏰ *LEMBRETE AGENDADO!*\n📅 *Disparo:* amanhã às 07:00\n💡 O bot te marca aqui na hora!', '⏰'], ['out', '/clima Brasília'], ['in', '🌍 *BRASÍLIA*\n• *Condição:* Parcialmente nublado ⛅\n• *Temperatura:* 24°C\n• 🌧️ *Chuva hoje:* 70%', '🌍']],
  canal: [['in', '💜 *_🧠 CURIOSIDADE DO DIA_*\n\nVocê sabia? Em 2025, ela foi nomeada uma das Mulheres do Ano da revista Time.\n\n💜- _Nick_'], ['in', '💜 *_🎮 JOGO DA NOITE: VERDADE OU MENTIRA?_*\n\n_"O primeiro EP saiu em 2023."_\n\n🤫 _A resposta tá escondida no Ler mais_ 👇'], ['in', '💜 *_CANAL OFF‼️_*\n\nBoa noite! Amanhã tem mais 💤']],
};
let demoRun = 0;
async function playDemo(key) {
  const run = ++demoRun, box = $('#demo-chat'), typing = $('#demo-typing');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, reduce ? 0 : ms));
  $$('.topics button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.demo === key)));
  box.innerHTML = '';
  for (const [kind, text, react] of DEMOS[key]) {
    if (run !== demoRun) return;
    if (kind === 'out') { typing.textContent = text.split('\n').pop(); await wait(700); typing.textContent = 'Mensagem'; }
    else await wait(900);
    if (run !== demoRun) return;
    const d = document.createElement('div');
    d.className = 'msg ' + (kind === 'out' ? 'out' : kind === 'sticker' ? 'in sticker' : 'in');
    d.innerHTML = kind === 'sticker' ? esc(text) : (kind === 'in' && key !== 'canal' ? '<span class="who">Gumball</span>' : '') + wa(text) + (react ? `<br><span class="react">${esc(react)}</span>` : '');
    box.append(d); while (box.children.length > 6) box.firstChild.remove();
  }
}
$$('.topics button').forEach(b => b.addEventListener('click', () => playDemo(b.dataset.demo)));
if ($('#demo-chat')) playDemo('figurinhas');

// ---------- comandos ----------
fetch('commands.json').then(r => r.json()).then(data => {
  $('#stat-cmds').textContent = `${data.total}`;
  const render = q => {
    q = (q || '').toLowerCase().replace(/^\//, '');
    $('#cmd-list').innerHTML = data.categories.map(c => {
      const cmds = c.cmds.filter(x => !q || x.includes(q)); if (!cmds.length) return '';
      return `<div class="cmd-cat"><h3>${esc(c.cat)}</h3>${cmds.map(x => `<button class="cmd-chip">/${esc(x)}</button>`).join('')}</div>`;
    }).join('') || '<p class="muted">Nenhum comando encontrado.</p>';
  };
  render(); $('#cmd-search').addEventListener('input', e => render(e.target.value));
  $('#cmd-list').addEventListener('click', e => { const b = e.target.closest('.cmd-chip'); if (b) { navigator.clipboard?.writeText(b.textContent); const t = b.textContent; b.textContent = 'copiado'; setTimeout(() => { b.textContent = t; }, 800); } });
}).catch(() => {});

// ---------- conectar + painel (igual ZueiraBot: sem GitHub, sem conta) ----------
// O servidor roda num tunel cujo endereco muda a cada turno: ele publica o atual em endpoint.json
let API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://127.0.0.1:8787' : '';
async function apiBase(force) {
  if (API && !force) return API;
  // raw.githubusercontent nao tem limite por IP (a API do GitHub tem 60/hora, pouco para quem usa 4G); a API fica de reserva
  const tries = [`https://raw.githubusercontent.com/${REPO}/main/endpoint.json?t=${Date.now()}`, `https://api.github.com/repos/${REPO}/contents/endpoint.json?ref=main`];
  // endereco antigo parou de responder: o raw pode estar em cache (ate 5 min), entao pergunta primeiro a API do GitHub
  if (force) tries.reverse();
  let j = null;
  for (const u of tries) {
    const r = await fetch(u, { headers: u.includes('api.github') ? { Accept: 'application/vnd.github.raw+json' } : {}, cache: 'no-store' }).catch(() => null);
    j = r?.ok ? await r.json().catch(() => null) : null;
    if (j?.url) break;
  }
  if (!j?.url) throw new Error(j?.trocando ? 'O servidor está trocando de turno. Tente de novo em 2 minutos.' : 'O servidor está fora do ar agora. Tente de novo em alguns minutos.');
  return (API = j.url);
}
let session = store.get('gb-sessao') || '';
async function api(path, opts = {}) {
  let base = await apiBase();
  // se o endereco antigo parou de responder, busca o novo uma vez
  const go = b => fetch(b + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  let r = await go(base).catch(() => null);
  if (!r || [502, 530].includes(r.status)) { const old = base; base = await apiBase(true); if (base !== old || !r) r = await go(base).catch(() => null); }
  if (!r) throw new Error('Não consegui falar com o servidor. Confira sua internet e tente de novo.');
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path === '/api/painel') { session = ''; store.set('gb-sessao', ''); }
  if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`);
  return j;
}
window.gumballApi = (...a) => api(...a);
window.gumballBase = () => apiBase(); // usado pela galeria (denuncias)
const view = id => ['cx-numero', 'cx-parear', 'cx-entrar', 'painel', 'pn-grupo', 'pn-promos'].forEach(v => { $('#' + v).hidden = v !== id; });
window.gumballView = view; // usado pela tela de promocoes
const showErr = (el, msg) => { $(el).textContent = msg; $(el).hidden = !msg; };
let ticket = '', pollTimer = null;
$('#cx-form').addEventListener('submit', async e => {
  e.preventDefault(); showErr('#cx-erro', '');
  const btn = e.target.querySelector('button'); btn.disabled = true;
  try {
    const r = await api('/api/entrar', { method: 'POST', body: { telefone: e.target.telefone.value } });
    ticket = r.ticket; $$('.cx-num').forEach(el => { el.textContent = r.numero; });
    if (r.passo === 'parear') { $('#cx-code').textContent = r.codigo || 'gerando...'; view('cx-parear'); pollPair(); }
    else { view('cx-entrar'); $('#cx-login').codigo.focus(); }
  } catch (err) { showErr('#cx-erro', err.message); } finally { btn.disabled = false; }
});
function pollPair() {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const r = await api('/api/pareamento?ticket=' + ticket);
      if (r.codigo && r.codigo !== $('#cx-code').textContent) $('#cx-code').textContent = r.codigo; // codigo novo quando o anterior expira
      if (r.estado === 'conectado') { clearInterval(pollTimer); session = r.token; store.set('gb-sessao', session); openPanel(); }
      if (r.estado === 'expirado' || r.estado === 'erro') { clearInterval(pollTimer); view('cx-numero'); showErr('#cx-erro', r.estado === 'erro' ? 'O WhatsApp recusou o código. Tente de novo.' : 'O tempo acabou. Toque em Continuar para gerar outro código.'); }
    } catch {}
  }, 3000);
}
$('#cx-code').addEventListener('click', () => navigator.clipboard?.writeText($('#cx-code').textContent.replace('-', '')));
$('#cx-login').addEventListener('submit', async e => {
  e.preventDefault(); showErr('#cx-erro2', '');
  try { const r = await api('/api/login', { method: 'POST', body: { ticket, codigo: e.target.codigo.value } }); session = r.token; store.set('gb-sessao', session); openPanel(); }
  catch (err) { showErr('#cx-erro2', err.message); }
});
$$('.cx-voltar').forEach(b => b.addEventListener('click', () => { clearInterval(pollTimer); view('cx-numero'); }));

const ESTADOS = { connected: ['Online', 'on'], reconnecting: ['Reconectando', ''], starting: ['Ligando', ''], offline: ['Desligado', 'off'], 'logged-out': ['Desconectado no celular', 'off'] };
let grupos = [], atual = null, cmdCats = null, canaisPainel = [];
// painel em abas (lembra a ultima aberta neste aparelho)
const ABAS = ['grupos', 'privado', 'promos', 'canais', 'conta'];
function abaPainel(nome) {
  if (!ABAS.includes(nome)) nome = 'grupos';
  document.querySelectorAll('#pn-abas input').forEach(i => { i.checked = i.value === nome; });
  document.querySelectorAll('#painel .pn-aba').forEach(s => { s.hidden = s.dataset.aba !== nome; });
  try { localStorage.setItem('gb-aba-painel', nome); } catch {}
}
$('#pn-abas').addEventListener('change', e => abaPainel(e.target.value));
abaPainel((() => { try { return localStorage.getItem('gb-aba-painel'); } catch { return null; } })());
async function openPanel(aba) {
  if (aba) abaPainel(aba);
  try {
    const p = await api('/api/painel'); view('painel');
    $('#pn-num').textContent = p.nome ? `${p.nome} (${p.numero})` : p.numero;
    const [txt, cls] = ESTADOS[p.estado] || [p.estado, '']; $('#pn-estado').textContent = txt; $('#pn-estado').className = 'estado ' + cls;
    $('#pn-privado').checked = !!p.config.privateChats;
    canaisPainel = p.canais;
    $('#pn-canais').innerHTML = p.canais.length ? p.canais.map(c => `<li><div><b>${esc(c.emoji || '📰')} ${esc(c.name || c.topic)}</b><p>${esc(c.topic)}${c.grupo ? ` · no grupo ${esc(c.grupoNome || '')}` : c.invite ? ' · no canal' : '. Falta o link do canal.'}</p></div><button class="btn tonal small" data-post="${esc(c.id)}"><span class="ms">edit</span>Escrever post</button><button class="btn text" data-del="${esc(c.id)}">Remover</button></li>`).join('') : '<li><div><p>Nenhum canal ainda. Crie um sobre o assunto que quiser.</p></div></li>';
    loadGroups(); carregarBackups();
  } catch (err) {
    // servidor trocando de turno/reiniciando: a sessao continua valida, entao espera e tenta de novo
    // (so volta para a tela de entrar se o servidor recusar a sessao, que o api() limpa no 401)
    if (session) {
      view('painel');
      $('#pn-estado').textContent = 'Servidor reiniciando… tentando de novo'; $('#pn-estado').className = 'estado';
      $('#pn-grupos').innerHTML = `<li class="muted" style="padding:12px 6px">${esc(err.message || 'Sem conexão com o servidor.')} Tentando de novo sozinho em 10 segundos…</li>`;
      clearTimeout(openPanel.t); openPanel.t = setTimeout(openPanel, 10000);
      return;
    }
    view('cx-numero');
  }
}
async function loadGroups() {
  $('#pn-grupos').innerHTML = '<li class="muted" style="padding:12px 6px">Carregando seus grupos...</li>';
  try {
    // com nome primeiro, em ordem alfabetica; "sem admin" e so informacao (fica no subtitulo, nao e erro)
    grupos = (await api('/api/grupos')).grupos.map(g => ({ ...g, nome: g.nome || '' })).sort((a, b) => (!a.nome.trim() - !b.nome.trim()) || a.nome.localeCompare(b.nome, 'pt', { sensitivity: 'base' }));
    renderGrupos();
  } catch (err) { $('#pn-grupos').innerHTML = `<li class="muted" style="padding:12px 6px">${esc(err.message)}</li>`; $('#pn-gmais').hidden = true; $('#pn-gtotal').textContent = ''; }
}
// mostra 10 por vez; "Mostrar mais" soma 10, "Mostrar todos" abre a lista inteira
let gLimite = 10;
function renderGrupos() {
  const vis = grupos.slice(0, gLimite);
  $('#pn-grupos').innerHTML = grupos.length ? vis.map((g, i) => {
    const selo = !g.bot ? '<span class="selo off">Desligado</span>' : '<span class="selo">Ligado</span>';
    return `<li><button data-g="${i}"><span class="av">${esc([...g.nome.trim()][0] || 'G')}</span><span class="g-txt"><b>${esc(g.nome || 'Grupo sem nome')}</b><small>${g.membros} ${g.membros === 1 ? 'pessoa' : 'pessoas'}${g.admin ? '' : ' · o bot não é admin'}</small></span>${selo}</button></li>`;
  }).join('') : '<li class="muted" style="padding:12px 6px">Seu número ainda não está em nenhum grupo.</li>';
  const falta = grupos.length - vis.length;
  $('#pn-gtotal').textContent = grupos.length > 10 ? `(${vis.length} de ${grupos.length})` : '';
  $('#pn-gmais').hidden = falta <= 0;
  $('#pn-gmais10').lastChild.textContent = `Mostrar mais ${Math.min(10, falta)}`;
  $('#pn-gtodos').textContent = `Mostrar todos (${grupos.length})`;
}
$('#pn-gmais10').addEventListener('click', () => { gLimite += 10; renderGrupos(); });
$('#pn-gtodos').addEventListener('click', () => { gLimite = Infinity; renderGrupos(); });
$('#pn-grupos').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) openGroup(grupos[+b.dataset.g]); });
$('#pn-atualizar').addEventListener('click', loadGroups);
$('#g-voltar').addEventListener('click', () => { view('painel'); loadGroups(); });
$('#g-cancelar').addEventListener('click', () => openGroup(atual));

const TIPOS = { contato: 'contato', documento: 'documento', canal: 'encaminhar de canal', enquete: 'enquete', evento: 'evento', figurinha: 'figurinha', imagem: 'imagem', localizacao: 'localização', trava: 'mensagem gigante/trava', produto: 'produto/catálogo', unica: 'visualização única', video: 'vídeo', audio: 'áudio' };
$('#g-tipos').innerHTML = Object.entries(TIPOS).map(([k, l]) => `<label><input type="checkbox" value="${k}">${l}</label>`).join('');
const list = v => (v || '').split(',').map(x => x.trim()).filter(Boolean);
let respostas = {}, agendas = [];

async function openGroup(g) {
  atual = g; view('pn-grupo'); window.scrollTo({ top: 0 });
  const c = g.cfg || {}, f = $('#g-form');
  $('#g-av').textContent = [...g.nome.trim()][0] || 'G'; $('#g-nome').textContent = g.nome || 'Grupo sem nome';
  $('#g-info').textContent = `Grupo · ${g.membros} ${g.membros === 1 ? 'pessoa' : 'pessoas'} · ${g.admin ? 'o bot é admin' : 'o bot não é admin (moderação não funciona)'}`;
  f.bot.checked = g.bot; f.fun.checked = !c.noFun; f.welcome.checked = !!c.welcome; f.welcomeText.value = c.welcomeText || '';
  const lm = c.linkMode || (c.antilink ? 'todos' : 'off'); f.querySelector(`[name=linkMode][value=${lm}]`).checked = true;
  for (const k of ['soadm', 'antiapagar', 'antieditar', 'autosticker', 'bye', 'captcha', 'antifake', 'banLinks', 'antipalavra', 'antiflood']) f[k].checked = !!c[k];
  f.querySelector(`[name=viewOnceMode][value=${c.viewOnceMode || 'optin'}]`).checked = true;
  f.tempocmd.value = c.tempocmd || 0; f.byeText.value = c.byeText || ''; f.allowDDI.value = (c.allowDDI || []).join(', '); f.rules.value = c.rules || '';
  f.allowLinks.value = (c.allowLinks || []).join(', '); f.badwords.value = (c.badwords || []).join(', '); f.maxadv.value = c.maxadv || 3;
  $$('#g-tipos input').forEach(i => { i.checked = (c.antiTypes || []).includes(i.value); });
  f.autoOpen.value = c.autoOpen || ''; f.autoClose.value = c.autoClose || ''; f.stickerPack.value = c.stickerPack || ''; f.stickerAuthor.value = c.stickerAuthor || '';
  respostas = { ...(c.autoreplies || {}) }; agendas = [...(c.agendas || [])]; drawRespostas(); drawAgendas();
  if (!cmdCats) cmdCats = (await fetch('commands.json').then(r => r.json()).catch(() => ({ categories: [] }))).categories.filter(x => !/admin/.test(x.cat));
  const blocked = c.blockedCmds || [];
  $('#g-cmds').innerHTML = cmdCats.map(cat => `<div class="cmd-sec"><b>${esc(cat.cat)}</b><div class="chips">${cat.cmds.map(n => `<label><input type="checkbox" value="${esc(n)}" ${blocked.includes(n) ? '' : 'checked'}>/${esc(n)}</label>`).join('')}</div></div>`).join('');
  previewBV(); $('#g-status').textContent = ''; carregarSaves();
}
// ---------- saves de configuracao por grupo ----------
let savesGrupo = [];
const dataBR = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
function drawSaves() {
  $('#g-saves').innerHTML = savesGrupo.map(s => `<li><div><b>${esc(s.nome)}</b><p>Guardado em ${dataBR(s.em)}${s.bot ? '' : ' · bot desligado'}</p></div><button type="button" class="btn tonal small" data-carregar="${esc(s.id)}"><span class="ms">restore</span>Carregar</button><button type="button" class="btn text" data-apagar-save="${esc(s.id)}">Apagar</button></li>`).join('') || '<li><div><p>Nenhum save ainda.</p></div></li>';
}
async function carregarSaves() {
  const jid = atual?.jid; savesGrupo = []; $('#g-save-status').textContent = ''; $('#g-saves').innerHTML = '<li><div><p>Carregando…</p></div></li>';
  try { const r = await api('/api/grupo/saves?jid=' + encodeURIComponent(jid)); if (atual?.jid === jid) { savesGrupo = r.saves; drawSaves(); } }
  catch (err) { $('#g-saves').innerHTML = `<li><div><p>${esc(err.message)}</p></div></li>`; }
}
$('#g-save-add').addEventListener('click', async () => {
  const st = $('#g-save-status'); st.textContent = 'Guardando…';
  try {
    const r = await api('/api/grupo/saves', { method: 'POST', body: { jid: atual.jid, nome: $('#g-save-nome').value, bot: $('#g-form').bot.checked, cfg: cfgDoForm() } });
    savesGrupo = r.saves; drawSaves(); $('#g-save-nome').value = ''; st.textContent = 'Save guardado ✓';
  } catch (err) { st.textContent = err.message; }
});
$('#g-saves').addEventListener('click', async e => {
  const c = e.target.closest('[data-carregar]'), a = e.target.closest('[data-apagar-save]'); const st = $('#g-save-status');
  if (a) {
    const s = savesGrupo.find(x => x.id === a.dataset.apagarSave); if (!s || !confirm(`Apagar o save "${s.nome}"?`)) return;
    try { savesGrupo = (await api('/api/grupo/saves', { method: 'POST', body: { jid: atual.jid, apagar: s.id } })).saves; drawSaves(); } catch (err) { st.textContent = err.message; }
  }
  if (c) {
    const s = savesGrupo.find(x => x.id === c.dataset.carregar); if (!s || !confirm(`Carregar o save "${s.nome}"? A configuração atual deste grupo será trocada por ele.`)) return;
    st.textContent = 'Carregando save…';
    try {
      const r = await api('/api/grupo', { method: 'POST', body: { jid: atual.jid, bot: s.bot, cfg: s.cfg } });
      atual.bot = r.bot; atual.cfg = r.cfg; await openGroup(atual); $('#g-save-status').textContent = `Save "${s.nome}" carregado ✓`;
    } catch (err) { st.textContent = err.message; }
  }
});
function previewBV() {
  const t = ($('#g-form').welcomeText.value || '👋 Bem-vindo(a) ao {grupo}, {membro}! Manda um /menu para ver o que eu sei fazer.').replace(/\{grupo\}/g, atual?.nome || 'grupo').replace(/\{membro\}/g, '@Ana');
  $('#g-prev-bv').innerHTML = `<span>${esc(t)}</span>`;
}
$('#g-form').welcomeText.addEventListener('input', previewBV);
$$('.chipbtn[data-ins]').forEach(b => b.addEventListener('click', () => { const ta = $('#g-form')[b.dataset.ins]; ta.setRangeText(b.dataset.v, ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); previewBV(); }));
function drawRespostas() {
  $('#g-respostas').innerHTML = Object.entries(respostas).map(([k, v]) => `<li><div><b>${esc(k)}</b><p>${esc(v)}</p></div><button type="button" class="btn text" data-resp="${esc(k)}">Remover</button></li>`).join('') || '<li><div><p>Nenhuma resposta automática.</p></div></li>';
}
$('#g-respostas').addEventListener('click', e => { const k = e.target.dataset.resp; if (k) { delete respostas[k]; drawRespostas(); } });
$('#g-resp-add').addEventListener('click', () => { const k = $('#g-resp-palavra').value.trim().toLowerCase(), v = $('#g-resp-texto').value.trim(); if (!k || !v) return; respostas[k] = v; $('#g-resp-palavra').value = $('#g-resp-texto').value = ''; drawRespostas(); });
function drawAgendas() {
  $('#g-agendas').innerHTML = agendas.map((a, i) => `<li><div><b>${esc(a.time)}</b><p>${esc(a.text)}</p></div><button type="button" class="btn text" data-ag="${i}">Remover</button></li>`).join('') || '<li><div><p>Nada agendado.</p></div></li>';
}
function cfgDoForm(extra) {
  const f = $('#g-form');
  return {
    noFun: !f.fun.checked, welcome: f.welcome.checked, welcomeText: f.welcomeText.value.trim(), linkMode: f.querySelector('[name=linkMode]:checked').value,
    soadm: f.soadm.checked, antiapagar: f.antiapagar.checked, antieditar: f.antieditar.checked, autosticker: f.autosticker.checked, viewOnceMode: f.querySelector('[name=viewOnceMode]:checked').value,
    tempocmd: Math.max(0, +f.tempocmd.value || 0), bye: f.bye.checked, byeText: f.byeText.value.trim(), captcha: f.captcha.checked, antifake: f.antifake.checked,
    allowDDI: list(f.allowDDI.value).map(x => x.replace(/\D/g, '')).filter(Boolean), rules: f.rules.value.trim(), banLinks: f.banLinks.checked,
    allowLinks: list(f.allowLinks.value.toLowerCase()), antipalavra: f.antipalavra.checked, badwords: list(f.badwords.value.toLowerCase()), antiflood: f.antiflood.checked,
    maxadv: Math.min(10, Math.max(1, +f.maxadv.value || 3)), antiTypes: $$('#g-tipos input:checked').map(i => i.value),
    autoOpen: f.autoOpen.value, autoClose: f.autoClose.value, stickerPack: f.stickerPack.value.trim(), stickerAuthor: f.stickerAuthor.value.trim(),
    autoreplies: respostas, agendas, blockedCmds: $$('#g-cmds input:not(:checked)').map(i => i.value), ...extra,
  };
}
async function saveGroup(extra) {
  const f = $('#g-form'); const st = $('#g-status'); st.textContent = 'Salvando...';
  const cfg = cfgDoForm(extra);
  try {
    const r = await api('/api/grupo', { method: 'POST', body: { jid: atual.jid, bot: f.bot.checked, cfg } });
    atual.bot = r.bot; atual.cfg = r.cfg; st.textContent = 'Salvo ✓';
  } catch (err) { st.textContent = err.message; }
}
$('#g-form').addEventListener('submit', e => { e.preventDefault(); saveGroup(); });

// ---------- aba Conta: backups e comecar do zero ----------
const TIPO_BK = { noite: 'Backup da noite', 'antes-de-resetar': 'Antes de começar do zero', 'antes-de-restaurar': 'Antes de restaurar' };
const contaMsg = t => { const m = $('#pn-conta-msg'); m.textContent = t; m.hidden = !t; };
async function carregarBackups() {
  try {
    const { backups } = await api('/api/backups');
    $('#pn-backups').innerHTML = backups.map(b => `<li><div><b>${esc(TIPO_BK[b.tipo] || b.tipo)}</b><p>${dataBR(b.em)}</p></div><button class="btn tonal small" data-restaurar="${esc(b.id)}"><span class="ms">settings_backup_restore</span>Restaurar</button></li>`).join('')
      || '<li><div><p>Nenhum backup ainda. O primeiro é feito hoje à noite (3h).</p></div></li>';
  } catch (err) { $('#pn-backups').innerHTML = `<li><div><p>${esc(err.message)}</p></div></li>`; }
}
$('#pn-backups').addEventListener('click', async e => {
  const b = e.target.closest('[data-restaurar]'); if (!b) return;
  if (!confirm('Restaurar este backup? Tudo volta a ser como estava nesse dia. Antes, uma cópia de agora é guardada, então dá para desfazer.')) return;
  b.disabled = true; contaMsg('Restaurando… o bot reinicia e volta em alguns segundos.');
  try { await api('/api/backups/restaurar', { method: 'POST', body: { id: b.dataset.restaurar } }); contaMsg('Backup restaurado ✓'); carregarBackups(); }
  catch (err) { contaMsg(err.message); b.disabled = false; }
});
$('#pn-resetar').addEventListener('click', async () => {
  const t = prompt('Isso volta TUDO para o padrão: grupos, promoções, canais e economia. Os saves de grupo continuam guardados e um backup é feito antes.\n\nPara confirmar, digite: COMEÇAR DO ZERO');
  if (t == null) return;
  if (t.trim().toUpperCase() !== 'COMEÇAR DO ZERO') return contaMsg('Não resetei: o texto digitado não confere.');
  contaMsg('Começando do zero… o bot reinicia e volta em alguns segundos.');
  try { await api('/api/resetar', { method: 'POST', body: { confirmar: 'COMEÇAR DO ZERO' } }); contaMsg('Pronto: tudo voltou ao padrão ✓ Se mudar de ideia, restaure o backup "Antes de começar do zero".'); openPanel('conta'); }
  catch (err) { contaMsg(err.message); }
});
$('#g-agendas').addEventListener('click', e => { const i = e.target.dataset.ag; if (i !== undefined) { agendas.splice(+i, 1); drawAgendas(); saveGroup(); } });
$('#g-ag-add').addEventListener('click', () => { const t = $('#g-ag-hora').value, m = $('#g-ag-msg').value.trim(); if (!t || !m) return; agendas.push({ id: Date.now().toString(36), time: t, text: m }); $('#g-ag-msg').value = ''; drawAgendas(); saveGroup(); });

$('#pn-privado').addEventListener('change', async e => {
  try { await api('/api/config', { method: 'POST', body: { privateChats: e.target.checked } }); } catch (err) { e.target.checked = !e.target.checked; alert(err.message); }
});
$('#pn-canais').addEventListener('click', async e => { const pb = e.target.closest('[data-post]'); if (pb) return abrirPost(pb.dataset.post); const id = e.target.dataset.del; if (id) { await api('/api/canais', { method: 'POST', body: { remover: id } }).catch(err => alert(err.message)); openPanel(); } });
$('#pn-sair').addEventListener('click', async () => { await api('/api/sair', { method: 'POST' }).catch(() => {}); session = ''; store.set('gb-sessao', ''); view('cx-numero'); });
$('#pn-desconectar').addEventListener('click', async () => {
  if (!confirm('Desconectar o bot do seu número e apagar seus dados do servidor? Não dá para desfazer.')) return;
  await api('/api/desconectar', { method: 'POST' }).catch(err => alert(err.message)); session = ''; store.set('gb-sessao', ''); view('cx-numero');
});
if (session) openPanel(); else view('cx-numero');


// ---------- gerador de canal ----------
const SLOTS = [
  ['on', '06:00', 'CANAL ON‼️', 'Abre o dia com o card do canal'],
  ['curiosidade', '08:00', '🧠 Curiosidade do dia', 'Fato real do assunto'],
  ['data', '09:00', '🎂 Datas especiais', 'Só posta quando tem data cadastrada'],
  ['musica', '10:00', '🎧 Música do dia', 'Capa + prévia oficial de 30 s'],
  ['icon', '12:00', '🖼️ Icon liberado', 'Imagem de licença livre'],
  ['isso', '14:00', '🤔 Isso ou aquilo', 'Enquete'],
  ['enquete', '15:00', '🗳️ Enquete do dia', 'Enquete'],
  ['figurinhas', '16:00', '🎨 Hora das figurinhas', '5 figurinhas do assunto'],
  ['quiz', '17:00', '🧠 Quiz', 'Enquete valendo'],
  ['resposta', '19:00', '✅ Resposta do quiz', 'Com explicação'],
  ['mecore', '20:00', '🖤 Me core', 'Melancólico + alívio cômico'],
  ['jogo', '21:30', '🎮 Jogo da noite', 'Resposta escondida no "Ler mais"'],
  ['off', '23:30', 'CANAL OFF‼️', 'Fecha o dia'],
  ['jogos', '09:30', '⚽ Jogos do dia', 'Só com liga de futebol escolhida'],
  ['tabela', '22:30', '📊 Tabela do campeonato', 'Top 10 e zona de rebaixamento'],
  ['news', 'o dia todo', '📰 Notícias', 'Até 8 por dia'],
  ['videos', 'o dia todo', '🎬 Vídeos', 'Até 3 por dia'],
];
const ctx = {};
const timeout = (p, ms = 25000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('demorou demais')), ms))]);
function step(text) { const li = document.createElement('li'); li.className = 'run'; li.innerHTML = `<span class="ms">progress_activity</span><span>${esc(text)}</span>`; $('#canal-progress').append(li); return li; }
function done(li, ok, text) { li.className = ok ? 'ok' : 'err'; li.innerHTML = `<span class="ms">${ok ? 'check_circle' : 'error'}</span><span>${esc(text)}</span>`; }

async function wiki(topic) {
  for (const lang of ['pt', 'en']) {
    try {
      const s = await (await fetch(`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(topic)}&srlimit=1&format=json&origin=*`)).json();
      const title = s.query?.search?.[0]?.title; if (!title) continue;
      const p = await (await fetch(`https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages&explaintext=1&piprop=original&titles=${encodeURIComponent(title)}&format=json&origin=*`)).json();
      const page = Object.values(p.query.pages)[0];
      if ((page.extract || '').length > 600) return { title, text: page.extract, image: page.original?.source, lang };
    } catch {}
  }
  return { title: topic, text: '' };
}
function sentences(text) {
  // corta secoes que sao listas (discografia, turnes, links, referencias)
  const cut = text.search(/\n==+\s*(Discografia|Turnês|Turnês?|Filmografia|Prêmios e indicações|Referências|Ligações externas|Bibliografia|Notas|Discography|Tours|References|External links|See also|Ver também)\s*==+/i);
  const body = cut > 0 ? text.slice(0, cut) : text;
  return body.split('\n').filter(l => l.length > 80 && /[.!?]$/.test(l.trim()) && !/^=+/.test(l)) // so paragrafos de verdade
    .join(' ').split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ"“])/)
    .map(s => s.replace(/\s*\([^)]*(:|\[|pinyin|IPA)[^)]*\)/g, '').replace(/\s{2,}/g, ' ').trim())
    .filter(s => s.length > 60 && s.length < 240 && !/[{}|[\]]|\bISBN\b|\(\s*\)|;.*;/.test(s))
    // frases que dependem da anterior ("Já os...", "Posteriormente...", "Ele...") ficam sem sentido sozinhas
    .filter(s => !/^(Já|Mas|Porém|Contudo|Entretanto|No entanto|Também|Além disso|Assim|Então|Posteriormente|Depois|Ainda|Isso|Isto|Esse|Essa|Este|Esta|Ele|Ela|Eles|Elas|Seu|Sua|Seus|Suas|Nele|Nela|Lá|Aqui|Todavia|Portanto|Logo|Desde então|However|But|Also|This|These|He|She|They|It|His|Her|Their|Later|Afterwards)\b/.test(s));
}
function jsonp(url) {
  return new Promise((res, rej) => {
    const cb = 'dz' + Math.random().toString(36).slice(2), s = document.createElement('script');
    window[cb] = d => { res(d); delete window[cb]; s.remove(); };
    s.onerror = () => { rej(new Error('Deezer indisponível')); s.remove(); };
    s.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`; document.head.append(s);
    setTimeout(() => rej(new Error('Deezer demorou')), 15000);
  });
}
async function images(n = 8) {
  const j = await (await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(ctx.topic)}&page_size=${n}&mature=false`)).json();
  return (j.results || []).map(r => ({ url: r.thumbnail || r.url, credit: `${r.creator || 'autor'} (${(r.license || '').toUpperCase()})` }));
}
const E = () => ctx.emoji || '📰';
const sign = () => (ctx.signature ? `\n\n${E()}- _${ctx.signature}_` : '');
const bubble = html => `<div class="msg in">${html}</div>`;
const poll = (q, opts) => `<div class="poll"><b>${esc(q)}</b>${opts.map(o => `<div>${esc(o)}</div>`).join('')}</div>`;
const card = (title, sub) => `<div style="background:var(--primary-container);color:var(--on-primary-container);border-radius:6px;padding:28px 12px;text-align:center;margin-bottom:4px"><div style="font-size:24px;font-weight:500">${esc(title)}</div><div style="font-size:13px;opacity:.8">${esc(sub)}</div></div>`;
const hiddenAnswer = ans => `${wa('🤫 _Pensou? Não vale trapacear! A resposta tá escondida aqui embaixo_ 👇')}<br><span class="readmore" onclick="this.nextElementSibling.classList.add('show');this.remove()">Ler mais</span><div class="hidden-answer">${wa('\n> ✔️ ' + ans)}</div>`;

function makeQuiz() {
  // frase curta com um ano so (pergunta legivel na enquete, que corta em 255 caracteres)
  const withYear = ctx.sents.filter(s => s.length < 170 && (s.match(/\b(19|20)\d{2}\b/g) || []).length === 1);
  const s = withYear.length ? pick(withYear) : null; if (!s) return null;
  const year = +s.match(/\b(19|20)\d{2}\b/)[0];
  const maxY = new Date().getFullYear(); const opts = new Set([year]);
  for (let i = 0; opts.size < 4 && i < 50; i++) { const y = year + pick([-4, -3, -2, -1, 1, 2, 3]); if (y <= maxY) opts.add(y); }
  const options = [...opts].sort(() => Math.random() - 0.5).map(String);
  return { pergunta: `Complete: "${s.replace(String(year), '____')}"`, opcoes: options, correta: options.indexOf(String(year)), explicacao: s };
}
const LIGAS = { brasileirao: ['bra.1', 'Brasileirão'], serieb: ['bra.2', 'Série B'], libertadores: ['conmebol.libertadores', 'Libertadores'], sulamericana: ['conmebol.sudamericana', 'Sul-Americana'], copadobrasil: ['bra.copa_do_brazil', 'Copa do Brasil'], champions: ['uefa.champions', 'Champions League'], premier: ['eng.1', 'Premier League'], laliga: ['esp.1', 'La Liga'], seriea: ['ita.1', 'Serie A (Itália)'], bundesliga: ['ger.1', 'Bundesliga'], ligue1: ['fra.1', 'Ligue 1'] };
const liga = () => { const l = LIGAS[ctx.liga]; if (!l) throw new Error('escolha uma liga de futebol para ligar este post'); return l; };
const BUILD = {
  jogos: async () => {
    const [cod, nome] = liga(); const { events = [] } = await (await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${cod}/scoreboard`)).json();
    const hora = d => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const lista = events.slice(0, 10).map(e => { const t = e.competitions?.[0]?.competitors || []; const casa = t.find(x => x.homeAway === 'home'), fora = t.find(x => x.homeAway === 'away'); return `⚽ *${casa?.team?.shortDisplayName}* x *${fora?.team?.shortDisplayName}* — ${hora(e.date)}`; });
    if (!lista.length) throw new Error('sem jogos hoje; no dia sem jogo o bot não posta');
    return bubble(wa(`${E()} *_🗓️ JOGOS DE HOJE: ${nome.toUpperCase()}_*\n\n${lista.join('\n')}\n\n_Quem leva? Reage aí!_${sign()}`));
  },
  tabela: async () => {
    const [cod, nome] = liga(); const d = await (await fetch(`https://site.api.espn.com/apis/v2/sports/soccer/${cod}/standings`)).json();
    const en = (d.children?.[0]?.standings?.entries || []).map(x => ({ t: x.team.shortDisplayName || x.team.displayName, st: Object.fromEntries(x.stats.map(s => [s.name, s.displayValue])) })).sort((a, b) => +a.st.rank - +b.st.rank);
    if (!en.length) throw new Error('tabela indisponível agora');
    const med = i => ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;
    const z4 = en.length > 14 ? `\n\n🔻 *Zona de rebaixamento:* ${en.slice(-4).map(e => e.t).join(', ')}` : '';
    return bubble(wa(`${E()} *_📊 TABELA: ${nome.toUpperCase()}_*\n\n${en.slice(0, 10).map((e, i) => `${med(i)} *${e.t}* — ${e.st.points} pts _(${e.st.gamesPlayed} j)_`).join('\n')}${z4}${sign()}`));
  },
  on: async () => bubble(card('CANAL ON‼️', ctx.name) + wa(`${E()} *_CANAL ON‼️_*\n\nBom dia! Bora acompanhar tudo sobre *${ctx.topic}* hoje ✨${sign()}`)),
  off: async () => bubble(card('CANAL OFF‼️', ctx.name) + wa(`${E()} *_CANAL OFF‼️_*\n\nBoa noite! Amanhã tem mais 💤${sign()}`)),
  curiosidade: async () => { const s = pick(ctx.sents.filter(x => /\d/.test(x)).concat(ctx.sents)); if (!s) throw new Error('sem fatos na Wikipédia'); return bubble(wa(`${E()} *_🧠 CURIOSIDADE DO DIA_*\n\nVocê sabia? ${s}${sign()}`)); },
  data: async () => bubble(wa(`${E()} *_🎂 DATA ESPECIAL_*\n\nHoje é dia de comemorar! 🎉${sign()}`) + `<p class="muted" style="margin:8px 0 0;font-size:13px">Só sai nos dias que você cadastrar. Depois de ativar, mande no WhatsApp: <b>/canaldata 13/12 Aniversário!</b> (com ano, ex. 05/03/2027, vira contagem regressiva).</p>`),
  musica: async () => {
    if (!ctx.artist) return bubble(wa('_Sem artista definido: este post fica desligado. Preencha o campo do artista para ativar._'));
    const s = await jsonp(`https://api.deezer.com/search/artist?q=${encodeURIComponent(ctx.artist)}&limit=1`); const id = s.data?.[0]?.id; if (!id) throw new Error('artista não encontrado no Deezer');
    const t = pick((await jsonp(`https://api.deezer.com/artist/${id}/top?limit=25`)).data);
    return bubble(`<img src="${esc(t.album.cover_big)}" alt="">` + wa(`${E()} *_🎧 MÚSICA DO DIA_*\n\n🎵 *${t.title}*\n👤 ${t.artist.name}\n💿 _${t.album.title}_${sign()}`)) + bubble(`🎤 Prévia de 30 s<audio controls src="${esc(t.preview)}"></audio>`);
  },
  icon: async () => { const i = ctx.imgs[0]; if (!i) throw new Error('nenhuma imagem livre encontrada'); return bubble(`<img src="${esc(i.url)}" alt="">` + wa(`${E()} *_🖼️ ICON LIBERADO_*\n\nSalva e usa à vontade! 💅\n_📷 ${i.credit}_${sign()}`)); },
  figurinhas: async () => { const st = ctx.imgs.slice(1, 6); if (!st.length) throw new Error('nenhuma imagem livre encontrada'); return bubble(wa(`${E()} *_🎨 HORA DAS FIGURINHASSS‼️_*\n\nSegura aí ${st.length} figurinhas fresquinhas 👇`)) + `<div class="stickers">${st.map(i => `<img src="${esc(i.url)}" alt="">`).join('')}</div>`; },
  isso: async () => { const [a, b] = pick([['Fase antiga', 'Fase atual'], ['Ver ao vivo', 'Assistir no sofá'], ['Conhecer pessoalmente', 'Ganhar um autógrafo'], ['Camiseta oficial', 'Pôster gigante'], ['Maratonar tudo hoje', 'Ir com calma a semana toda']]); return poll(`🤔 ISSO OU AQUILO (${ctx.topic}): ${a} ou ${b}?`, [a, b]); },
  enquete: async () => poll(`🗳️ ENQUETE DO DIA: há quanto tempo você acompanha ${ctx.topic}?`, ['Desde o começo 👑', 'Uns 2 ou 3 anos', 'Cheguei este ano', 'Cheguei hoje 👀']),
  quiz: async () => { ctx.quiz = makeQuiz(); if (!ctx.quiz) throw new Error('sem datas na Wikipédia para montar o quiz'); return poll(`🧠 QUIZ: ${ctx.quiz.pergunta}`, ctx.quiz.opcoes); },
  resposta: async () => { const q = ctx.quiz; if (!q) throw new Error('o quiz não foi gerado'); return bubble(wa(`${E()} *_✅ RESPOSTA DO QUIZ_*\n\n👉 *${q.opcoes[q.correta]}*\n\n> ${q.explicacao}${sign()}`)); },
  mecore: async () => bubble(wa(`${E()} *_🖤 ME CORE_*\n\n${pick([`ser fã de ${ctx.topic} é sentir saudade de uma época que eu nem vivi... e depois lembrar que tenho prova amanhã 🫠`, `a vida passa, as estações mudam, e eu continuo aqui, pensando em ${ctx.topic} às 3 da manhã. normal. totalmente normal 🙂`, `às vezes eu olho pela janela e penso em ${ctx.topic}. aí o ônibus passa direto do meu ponto 🚌💨`])}${sign()}`)),
  jogo: async () => {
    const s = pick(ctx.sents.filter(x => /\b(19|20)\d{2}\b/.test(x))) || pick(ctx.sents); if (!s) throw new Error('sem fatos na Wikipédia');
    const truth = Math.random() < 0.5; let claim = s;
    if (!truth) { const y = s.match(/\b(19|20)\d{2}\b/); claim = y ? s.replace(y[0], String(+y[0] + pick([-3, -2, 2, 3]))) : s.replace(/\bnão\b/, '').replace(/\bé\b/, 'não é'); }
    return bubble(wa(`${E()} *_🎮 JOGO DA NOITE: VERDADE OU MENTIRA?_*\n\n_"${claim}"_\n\n✅ = verdade\n❌ = mentira\n\n`) + hiddenAnswer(truth || claim === s ? `É VERDADE! ${s}` : `É MENTIRA! O certo é: ${s}`) + wa(sign()));
  },
  news: async () => bubble(wa(`${E()} *_📰 [manchete mais recente sobre ${ctx.topic}]_*\n\n_O bot busca no Google News a cada 10 minutos e escreve um resumo com IA._\n\n🔗 `) + `<a href="https://news.google.com/search?q=${encodeURIComponent(ctx.topic)}&hl=pt-BR" target="_blank" rel="noopener">ver as notícias de agora</a>`),
  videos: async () => bubble(wa(`${E()} *_🎬 VÍDEO NOVO_*\n\nO bot procura vídeos novos sobre *${ctx.topic}* no YouTube e posta até 3 por dia.\n\n▶️ `) + `<a href="https://www.youtube.com/results?search_query=${encodeURIComponent(ctx.topic)}&sp=CAI%253D" target="_blank" rel="noopener">ver exemplos</a>`),
};

$('#canal-form').addEventListener('submit', async e => {
  e.preventDefault();
  Object.assign(ctx, Object.fromEntries(new FormData(e.target)), { imgs: [], quiz: null, modo: 'canal' }); ctx.name ||= ctx.topic;
  $('#promo-opcoes').hidden = true; $('#r-titulo').textContent = 'Grade do dia'; $('#r-sub').textContent = 'Mude horários, desligue o que não quiser e confira cada prévia. No canal, os posts são criados na hora, sempre novos e com IA.';
  const btn = e.target.querySelector('button'); btn.disabled = true;
  $('#canal-progress').hidden = false; $('#canal-progress').innerHTML = ''; $('#canal-result').hidden = true;
  let s = step(`Pesquisando "${ctx.topic}" na Wikipédia`);
  ctx.wiki = await wiki(ctx.topic); ctx.sents = sentences(ctx.wiki.text);
  done(s, ctx.sents.length > 3, ctx.sents.length > 3 ? `Wikipédia: "${ctx.wiki.title}" (${ctx.sents.length} fatos encontrados)` : 'Pouca coisa na Wikipédia: alguns posts terão menos fatos');
  s = step('Buscando imagens de licença livre');
  try { ctx.imgs = await timeout(images(8)); done(s, ctx.imgs.length > 0, `${ctx.imgs.length} imagens encontradas`); } catch { done(s, false, 'Imagens indisponíveis agora'); }
  if (ctx.wiki.image) ctx.imgs.unshift({ url: ctx.wiki.image, credit: 'Wikimedia Commons' });
  s = step('Montando a grade com uma prévia de cada post');
  $('#r-topic').textContent = ctx.topic;
  $('#grade-body').innerHTML = SLOTS.map(([k, t, label, sub]) => `<li data-k="${k}"><div class="when">${t.includes(':') ? `<input type="time" value="${t}" aria-label="Horário de ${esc(label)}">` : `<small>${t}</small>`}</div><div class="kind"><b>${esc(label)}</b><small>${esc(sub)}</small></div><div class="preview" id="pv-${k}"><div class="msg in">gerando...</div></div><input type="checkbox" class="switch" aria-label="Ativar ${esc(label)}" ${(k === 'musica' && !ctx.artist) || (['jogos', 'tabela'].includes(k) && !ctx.liga) || (ctx.iaDesligar || []).includes(k) ? '' : 'checked'}></li>`).join('');
  $$('#grade-body li').forEach(li => li.classList.toggle('off', !li.querySelector('.switch').checked));
  $('#canal-result').hidden = false;
  let ok = 0;
  for (const [k] of SLOTS) { // em ordem: a resposta depende do quiz
    try { $('#pv-' + k).innerHTML = await timeout(BUILD[k](), 30000); ok++; } catch (err) { $('#pv-' + k).innerHTML = bubble(wa(`_Prévia indisponível (${err.message}). No canal, o bot tenta de novo na hora do post._`)); }
  }
  done(s, true, `${ok} de ${SLOTS.length} prévias prontas. Confira a grade abaixo.`);
  if (ctx.iaDestino) setDestino(ctx.iaDestino);
  if (!$('#ch-cnome').value) $('#ch-cnome').value = ctx.name; if (!$('#ch-cdesc').value) $('#ch-cdesc').value = ctx.iaDescricao || `Tudo sobre ${ctx.topic}: curiosidades, notícias, enquetes e muito mais, todo dia ${E()}`;
  btn.disabled = false;
  $('#canal-result').scrollIntoView({ behavior: 'smooth' });
});
$('#grade-body').addEventListener('change', e => { if (e.target.classList.contains('switch')) e.target.closest('li').classList.toggle('off', !e.target.checked); });

function buildConfig() {
  const slots = {}, disabled = [];
  for (const li of $$('#grade-body li')) { const k = li.dataset.k, t = li.querySelector('input[type=time]'); if (t) slots[k] = t.value; if (!li.querySelector('.switch').checked) disabled.push(k); }
  const id = ctx.topic.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  return { id, name: ctx.name, topic: ctx.topic, query: ctx.topic, emoji: ctx.emoji, signature: ctx.signature || undefined, tone: ctx.tone, artist: ctx.artist || undefined, invite: destino() === 'canal' ? $('#ch-invite').value.trim() : '', grupo: destino() === 'grupo' ? $('#ch-grupo').value : undefined, grupoNome: destino() === 'grupo' ? $('#ch-grupo').selectedOptions[0]?.textContent : undefined, liga: ctx.liga || undefined, slots, disabled, news: !disabled.includes('news'), videos: !disabled.includes('videos'), dates: [], enabled: true };
}
$('#btn-approve').addEventListener('click', () => {
  if (destino() === 'grupo' ? !$('#ch-grupo').value : !/whatsapp\.com\/channel\//.test($('#ch-invite').value)) { (destino() === 'grupo' ? $('#ch-grupo') : $('#ch-invite')).focus(); return; }
  $('#cfg-json').textContent = JSON.stringify(buildConfig(), null, 2); $('#approve-out').hidden = false;
});
$('#btn-copy').addEventListener('click', () => { navigator.clipboard?.writeText($('#cfg-json').textContent); $('#btn-copy').lastChild.textContent = 'Copiado'; });
$('#btn-github').addEventListener('click', async () => {
  const btn = $('#btn-github');
  if (!session) { alert('Entre no painel primeiro (aba Conectar / Painel). Depois volte aqui e toque de novo.'); return; }
  btn.disabled = true;
  if (ctx.modo === 'promo') {
    try { const r = await ativarPromo(); btn.lastChild.textContent = `Ligado! ${r.destinos.length} destino(s). O primeiro post sai em até 10 minutos`; openPanel('promos').catch(() => {}); }
    catch (err) { btn.disabled = false; alert(err.message); }
    return;
  }
  try { await api('/api/canais', { method: 'POST', body: { canal: buildConfig() } }); btn.lastChild.textContent = 'Ativado! Começa em até 10 minutos'; openPanel('canais').catch(() => {}); }
  catch (err) { btn.disabled = false; alert(err.message); }
});

// ---------- canal: IA grátis que configura tudo, destino canal/grupo, foto e criar canal ----------
const destino = () => document.querySelector('#ch-destino input:checked')?.value || 'canal';
function setDestino(v) {
  for (const i of $$('#ch-destino input')) i.checked = i.value === v;
  $('#dest-canal').hidden = v !== 'canal'; $('#dest-grupo').hidden = v !== 'grupo';
  if (v === 'grupo') gruposDoSelect();
}
$('#ch-destino').addEventListener('change', () => setDestino(destino()));
async function gruposDoSelect() {
  const sel = $('#ch-grupo');
  if (!session) { sel.innerHTML = '<option value="">Entre no painel primeiro (aba Conectar / Painel)</option>'; return; }
  try {
    if (!grupos.length) grupos = (await api('/api/grupos')).grupos;
    sel.innerHTML = '<option value="">Escolha o grupo</option>' + grupos.map(g => `<option value="${esc(g.jid)}">${esc(g.nome || 'Grupo sem nome')}</option>`).join('');
  } catch (err) { sel.innerHTML = `<option value="">${esc(err.message)}</option>`; }
}

$('#btn-ia').addEventListener('click', async () => {
  const pedido = $('#ch-desc').value.trim(); const msg = $('#ia-msg'); if (!pedido) { $('#ch-desc').focus(); return; }
  const btn = $('#btn-ia'); btn.disabled = true; msg.hidden = false; msg.textContent = 'A IA está pensando no seu canal...';
  const tons = [...document.querySelectorAll('#canal-form [name=tone] option')].map(o => o.textContent);
  /* o pedido para a IA fica no servidor (a IA grátis não aceita chamada direto do navegador) */
  try {
    const c = await timeout(api('/api/ia/canal', { method: 'POST', body: { pedido, tons, slots: SLOTS.map(x => x[0]), ligas: Object.keys(LIGAS) } }), 130000);
    const f = $('#canal-form');
    f.topic.value = String(c.topic || pedido).slice(0, 80); f.name.value = String(c.name || '').slice(0, 60); f.emoji.value = [...String(c.emoji || '💜')].slice(0, 2).join('');
    f.signature.value = String(c.signature || '').slice(0, 40); f.artist.value = String(c.artist || '').slice(0, 60);
    if (tons.includes(c.tone)) f.tone.value = c.tone;
    f.liga.value = LIGAS[c.liga] ? c.liga : '';
    ctx.iaDesligar = Array.isArray(c.desligar) ? c.desligar.filter(k => SLOTS.some(x => x[0] === k)) : [];
    ctx.iaDestino = c.destino === 'grupo' ? 'grupo' : 'canal'; ctx.iaDescricao = String(c.descricao || '').slice(0, 500); ctx.iaFoto = String(c.foto || '').slice(0, 400);
    $('#ch-cnome').value = f.name.value; $('#ch-cdesc').value = ctx.iaDescricao;
    msg.textContent = `✓ Pronto: "${f.name.value || f.topic.value}"${f.liga.value ? ` com jogos e tabela do ${LIGAS[f.liga.value][1]}` : ''}, postando ${ctx.iaDestino === 'grupo' ? 'num grupo' : 'num canal'}. Montando a grade...`;
    if (ctx.iaDestino === 'canal') gerarFoto();
    if (c.tipo === 'promocoes') { msg.textContent = `✓ Pronto: "${f.name.value}", um ${ctx.iaDestino === 'grupo' ? 'grupo' : 'canal'} de promoções. Confira a grade abaixo e escolha onde postar.`; montarPromo(c.promo || {}); }
    else f.requestSubmit();
  } catch (err) { msg.textContent = `Não deu: ${err.message.replace(/\.$/, '')}.`; }
  btn.disabled = false;
});
let fotoB64 = null;
async function gerarFoto() {
  const img = $('#ch-foto'), m = $('#ch-foto-msg'); m.textContent = 'Gerando a foto...';
  const tema = ctx.iaFoto || `${$('#canal-form').topic.value || 'news'} themed colorful avatar, centered icon, vibrant`;
  try {
    const r = await timeout(api('/api/ia/foto', { method: 'POST', body: { prompt: tema } }), 100000);
    fotoB64 = r.b64; img.src = `data:${r.tipo};base64,${r.b64}`; img.hidden = false;
    m.textContent = 'Não gostou? Gere outra.';
  } catch { fotoSimples(); m.textContent = 'A IA de imagem está ocupada, então fiz uma foto com o emoji. Toque em "Gerar foto" para tentar a da IA de novo.'; }
}
function fotoSimples() { // reserva: emoji num degrade, feito no proprio navegador
  const c = document.createElement('canvas'); c.width = c.height = 640; const g = c.getContext('2d');
  const h = [...(ctx.topic || 'x')].reduce((a, ch) => a + ch.codePointAt(0), 0) % 360;
  const gr = g.createLinearGradient(0, 0, 640, 640); gr.addColorStop(0, `hsl(${h} 80% 55%)`); gr.addColorStop(1, `hsl(${(h + 50) % 360} 85% 35%)`);
  g.fillStyle = gr; g.fillRect(0, 0, 640, 640); g.font = '320px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(E(), 320, 345);
  const url = c.toDataURL('image/jpeg', 0.9); $('#ch-foto').src = url; $('#ch-foto').hidden = false; fotoB64 = url.split(',')[1];
}
$('#btn-foto').addEventListener('click', gerarFoto);
$('#btn-criar').addEventListener('click', async () => {
  const m = $('#criar-msg'); m.hidden = false;
  if (!session) { m.textContent = 'Entre no painel primeiro (aba Conectar / Painel).'; return; }
  const btn = $('#btn-criar'); btn.disabled = true; m.textContent = 'Criando o canal no WhatsApp...';
  try {
    const r = await api('/api/promos/criarcanal', { method: 'POST', body: { nome: $('#ch-cnome').value.trim() || ctx.name, descricao: $('#ch-cdesc').value, fotoB64, usarNoRobo: false } });
    $('#ch-invite').value = r.invite; m.textContent = `✓ Canal "${r.nome}" criado! O link já está no campo acima. Agora toque em Aprovar.`;
  } catch (err) { m.textContent = err.message; btn.disabled = false; }
});

// ---------- robo de promocoes montado pela IA ----------
const LOJA_NOME = { mercadolivre: 'Mercado Livre', amazon: 'Amazon', shopee: 'Shopee', aliexpress: 'AliExpress' };
const LOJA_IMG = l => `https://raw.githubusercontent.com/nickguigui/gumball-bot/main/assets/lojas/${l}.jpg`;
const PROMO_POSTS = [
  ['ofertas', '🔥 Ofertas', 'No intervalo escolhido. Preço DE/POR só quando tem desconto; cupom só quando tem'],
  ['cupons', '🎟️ Cupons novos', 'Com a imagem da loja, quando aparece cupom público novo'],
  ['esgotado', '❌ Cupom esgotado', 'Confere a cada 10 min e só avisa quando confirma que acabou'],
  ['datas', '📅 Contagem das datas', 'Black Friday, 11.11, Natal... (só perto das datas)'],
];
function promoEstilo() { return document.querySelector('#promo-opcoes [name=estilo]:checked')?.value || 'profissional'; }
function promoLojas() { return $$('#po-lojas input:checked').map(i => i.value); }
function previaPromo(k) {
  const fofo = promoEstilo() === 'fofo'; const lj = promoLojas()[0] || 'mercadolivre';
  const data = '> 🚨 _Faltam poucos dias para a próxima data especial! Ativa as notificações e fica ligado!_';
  if (k === 'ofertas') return bubble(wa(fofo
    ? `🛍️✨ *achadinho do dia!* ✨🛍️\n\n💖 Fone Bluetooth com cancelamento de ruído\n\nde ~R$ 299,90~ por *R$ 149,90* (-50%) 🥳\n🎟️ cupom: *EXEMPLO10*\n👉 link de afiliado\n\n_link de afiliado 💕_`
    : `*FONE BLUETOOTH: SILÊNCIO NO BUSÃO*\n\n✅ Fone Bluetooth com cancelamento de ruído\n\nDE ~R$ 299,90~\n🔥POR R$ 149,90 🔥 50% OFF (com cupom)\n\n🎟️Cupom: EXEMPLO10\n\n🔗 link de afiliado\n\n*anúncio*`)
    + wa('\n\n_Sem desconto e sem cupom, o post mostra só o preço (💰 R$ 149,90)._'));
  if (k === 'cupons') return bubble(`<img src="${LOJA_IMG(lj)}" alt="" style="width:100%;border-radius:6px;margin-bottom:6px">` + wa(fofo
    ? `🎀 *cupom novinho ${LOJA_NOME[lj]}!* 🎀\n\n🎟️ *CODIGO* · _10% OFF acima de R$ 199_\n\n👉 link da loja\n_resgata o cupom e usa na hora de pagar 💕_`
    : `*🚨 NOVO CUPOM ${LOJA_NOME[lj].toUpperCase()}*\n\n🎟️ Cupom: " *CODIGO* "\n_10% OFF acima de R$ 199_\n\n_Acesse o link, procure os produtos desejados e ative o cupom na tela de pagamento clicando em "cupons"_\n\n🔗 link da loja\n\n*anúncio*`));
  if (k === 'esgotado') return bubble(wa(fofo ? '🎟️ cupom *CODIGO* esgotou 😢❌' : '🎟️ Cupom: *CODIGO* ESGOTADO ❌'));
  if (k === 'datas') return bubble(wa(`(vai no fim dos posts)\n\n${data}`));
}
function renderPromo() { for (const [k] of PROMO_POSTS) { const el = $('#pv-' + k); if (el) el.innerHTML = previaPromo(k); } }
function montarPromo(pr) {
  ctx.modo = 'promo'; const f = $('#canal-form'); ctx.name = f.name.value || 'Promoções'; ctx.topic = f.topic.value || 'promoções'; ctx.emoji = f.emoji.value || '🔥';
  const o = $('#promo-opcoes'); o.hidden = false;
  for (const i of o.querySelectorAll('[name=estilo]')) i.checked = i.value === (pr.estilo === 'fofo' ? 'fofo' : 'profissional');
  const lojas = Array.isArray(pr.lojas) && pr.lojas.length ? pr.lojas : ['mercadolivre', 'amazon', 'shopee'];
  for (const i of $$('#po-lojas input')) i.checked = lojas.includes(i.value);
  o.buscas.value = (Array.isArray(pr.buscas) ? pr.buscas : []).slice(0, 6).join(', ');
  if (pr.intervalo >= 15 && pr.intervalo <= 180) o.intervalo.value = Math.round(pr.intervalo);
  if (pr.descontoMin >= 0 && pr.descontoMin <= 60) o.descontoMin.value = Math.round(pr.descontoMin);
  $('#r-titulo').textContent = 'Robô de promoções'; $('#r-topic').textContent = ctx.name;
  $('#r-sub').textContent = 'É isso que vai sair. Ajuste o estilo, as lojas e o nicho, desligue o que não quiser e escolha onde postar.';
  $('#grade-body').innerHTML = PROMO_POSTS.map(([k, label, sub]) => `<li data-k="${k}"><div class="when"><small>${k === 'ofertas' ? 'no intervalo' : k === 'datas' ? 'perto das datas' : 'quando tiver'}</small></div><div class="kind"><b>${esc(label)}</b><small>${esc(sub)}</small></div><div class="preview" id="pv-${k}"></div><input type="checkbox" class="switch" aria-label="Ativar ${esc(label)}" checked></li>`).join('');
  renderPromo(); $('#canal-progress').hidden = true; $('#canal-result').hidden = false; $('#approve-out').hidden = true;
  setDestino(ctx.iaDestino || 'grupo');
  if (!$('#ch-cnome').value) $('#ch-cnome').value = ctx.name;
  if (!$('#ch-cdesc').value) $('#ch-cdesc').value = ctx.iaDescricao || `As melhores promoções e cupons, todo dia ${ctx.emoji}`;
  $('#canal-result').scrollIntoView({ behavior: 'smooth' });
}
$('#promo-opcoes').addEventListener('change', renderPromo);
async function ativarPromo() {
  const o = $('#promo-opcoes'); const liga = k => $(`#grade-body li[data-k="${k}"] .switch`)?.checked !== false;
  const atual = await api('/api/promos'); // nao apaga destinos que ja existiam
  const novo = destino() === 'grupo'
    ? { tipo: 'grupo', jid: $('#ch-grupo').value, nome: $('#ch-grupo').selectedOptions[0]?.textContent || 'Grupo' }
    : { tipo: 'canal', invite: $('#ch-invite').value.trim(), nome: $('#ch-cnome').value.trim() || ctx.name };
  const destinos = [...(atual.destinos || []).filter(d => (d.jid || d.invite) !== (novo.jid || novo.invite)), novo];
  const lojas = promoLojas();
  const { resumo } = await api('/api/promos', { method: 'POST', body: {
    ativo: true, estilo: promoEstilo(), destinos, emoji: ctx.emoji,
    intervalo: liga('ofertas') ? +o.intervalo.value || 30 : 1440, de: o.de.value, ate: o.ate.value, descontoMin: +o.descontoMin.value || 0,
    buscas: o.buscas.value.split(',').map(x => x.trim()).filter(Boolean),
    datas: liga('datas'), cupons: { auto: liga('cupons') && lojas.length > 0, lojas },
  } });
  return resumo;
}

// ---------- painel: escrever post (agora ou agendado) ----------
let postId = null;
const b64 = file => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(file); });
async function encolher(file) { // fotos grandes do celular: reduz para caber no envio
  const bmp = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return b64(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)));
}
function mostrarAgenda(l = []) {
  $('#pp-agenda').innerHTML = l.length ? l.map(i => `<li><div><b>🕒 ${esc(new Date(i.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))}${i.foto ? ' · 🖼️' : ''}</b><p>${esc(i.texto || '(só foto)')}</p></div><button type="button" class="btn text" data-desag="${i.em}">Cancelar</button></li>`).join('') : '';
}
async function abrirPost(id) {
  postId = id; const c = canaisPainel.find(x => x.id === id); const f = $('#pn-post');
  $('#pp-nome').textContent = c ? `${c.emoji || '📰'} ${c.name || c.topic}` : id; f.hidden = false; $('#pp-msg').hidden = true; f.texto.focus();
  f.scrollIntoView({ behavior: 'smooth', block: 'center' });
  try { mostrarAgenda((await api('/api/canais/agenda', { method: 'POST', body: { id } })).agenda); } catch { mostrarAgenda([]); }
}
$('#pp-fechar').addEventListener('click', () => { $('#pn-post').hidden = true; });
$('#pn-post').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, m = $('#pp-msg'), btn = f.querySelector('[type=submit]'); m.hidden = false;
  if (!f.texto.value.trim() && !f.foto.files[0]) { m.textContent = 'Escreva o post ou escolha uma foto.'; return; }
  const em = f.em.value ? new Date(f.em.value).getTime() : 0;
  if (em && em < Date.now()) { m.textContent = 'Esse horário já passou.'; return; }
  btn.disabled = true; m.textContent = em ? 'Agendando...' : 'Postando...';
  try {
    const fotoB64 = f.foto.files[0] ? await encolher(f.foto.files[0]) : undefined;
    const r = await api('/api/canais/post', { method: 'POST', body: { id: postId, texto: f.texto.value, fotoB64, em } });
    m.textContent = r.agendado ? '✓ Agendado! Sai no horário escolhido.' : '✓ Postado!'; f.reset(); mostrarAgenda(r.agenda);
  } catch (err) { m.textContent = err.message; }
  btn.disabled = false;
});
$('#pp-agenda').addEventListener('click', async e => {
  const b = e.target.closest('[data-desag]'); if (!b) return; b.disabled = true;
  try { mostrarAgenda((await api('/api/canais/desagendar', { method: 'POST', body: { id: postId, em: +b.dataset.desag } })).agenda); } catch (err) { b.disabled = false; alert(err.message); }
});
// Site instalavel (app na tela inicial do celular)
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
