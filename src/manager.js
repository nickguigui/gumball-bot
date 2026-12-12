// GUMBALL SERVIDOR: hospeda o bot de varias pessoas, cada numero num processo isolado,
// e expoe a API que o site usa (conectar por codigo, entrar no painel, configuracoes).
// Uso: node src/manager.js   (PORT, ALLOWED_ORIGINS, DATA_ROOT no .env)
import http from 'node:http';
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { galeria } from './galeria.js';
import { tenantData } from './tenantdata.js';

const ROOT = path.resolve(process.env.DATA_ROOT || './data/tenants');
const PORT = Number(process.env.PORT || 8787);
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://nickguigui.github.io,http://localhost:8790,http://127.0.0.1:8790').split(',').map(s => s.trim());
const MAX_TENANTS = Number(process.env.MAX_TENANTS || 200);
const BOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.js');
fs.mkdirSync(ROOT, { recursive: true });

// ---------- estado ----------
const REG = path.join(ROOT, '..', 'registry.json');
const reg = fs.existsSync(REG) ? JSON.parse(fs.readFileSync(REG, 'utf8')) : { tenants: {}, sessions: {} };
const saveReg = () => fs.writeFileSync(REG, JSON.stringify(reg, null, 1));
const G = galeria(reg, saveReg);
const TD = tenantData(ROOT);
const procs = new Map();   // phone -> { child, state, code, codeAt, waiters:[] }
const logins = new Map();  // phone -> { code, until, tries }
const tickets = new Map(); // ticket -> { phone, until }
const hits = new Map();    // chave de rate limit -> [timestamps]
const dead = new Map();    // phone -> ultimo log de um processo que saiu
const dir = phone => path.join(ROOT, phone);

function limited(key, max, windowMs) {
  const now = Date.now(); const list = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (list.length >= max) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list); return false;
}
function normPhone(raw) {
  let p = String(raw || '').replace(/\D/g, '');
  if (p.length === 10 || p.length === 11) p = '55' + p; // so DDD + numero: Brasil
  return p.length >= 12 && p.length <= 15 ? p : null;
}
const mask = p => `+${p.slice(0, 2)} ${p.slice(2, 4)} •••••-${p.slice(-4)}`;
const isRegistered = phone => { try { return JSON.parse(fs.readFileSync(path.join(dir(phone), 'auth', 'creds.json'), 'utf8')).registered === true; } catch { return false; } };

// ---------- processos ----------
function start(phone, { pairing = false } = {}) {
  const existing = procs.get(phone);
  if (existing?.child && existing.child.exitCode === null) return existing;
  const d = dir(phone); fs.mkdirSync(d, { recursive: true });
  const settingsFile = path.join(d, 'settings.json');
  if (!fs.existsSync(settingsFile)) fs.writeFileSync(settingsFile, JSON.stringify({ privateChats: true }, null, 1));
  const env = {
    ...process.env, MANAGED: '1',
    AUTH_DIR: path.join(d, 'auth'), DATA_DIR: path.join(d, 'data'), SETTINGS_FILE: settingsFile, CHANNELS_FILE: path.join(d, 'channels.json'),
    OWNER_NUMBERS: phone, OWNER_NAME: '', OWNER_ONLY: 'true', ALLOW_SELF: 'true', DEFAULT_BOT_ON: 'true',
    PAIR_NUMBER: pairing ? phone : '', PORT: '', CI: '', EDITOR_DIR,
  };
  const child = fork(BOT, [], { env, cwd: path.dirname(path.dirname(BOT)), execArgv: ['--no-warnings=ExperimentalWarning'], stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  child.stdout.on('data', b => { const s = b.toString().trim(); if (s) { p.log?.push(`${new Date().toISOString().slice(11, 19)} ${s.slice(0, 300)}`); if (p.log?.length > 200) p.log.shift(); } });
  const p = { child, state: pairing ? 'pairing' : 'starting', code: null, codeAt: 0, waiters: [], startedAt: Date.now() };
  procs.set(phone, p);
  p.log = [];
  child.stderr.on('data', b => {
    const s = b.toString().trim(); if (!s || /ExperimentalWarning/.test(s)) return;
    console.warn(`[${mask(phone)}] ${s.slice(0, 300)}`);
    p.log.push(`${new Date().toISOString().slice(11, 19)} ${s.slice(0, 500)}`); if (p.log.length > 200) p.log.shift();
  });
  // log persistente (vai junto no estado criptografado), sem conteudo de mensagem
  const logFile = path.join(ROOT, phone, 'diag.log');
  try { const old = fs.readFileSync(logFile, 'utf8').split('\n'); if (old.length > 600) fs.writeFileSync(logFile, old.slice(-300).join('\n')); } catch {}
  const _push = p.log.push.bind(p.log);
  p.log.push = (...l) => { try { fs.appendFileSync(logFile, l.join('\n') + '\n'); } catch {} return _push(...l); };
  child.on('message', msg => {
    p.log?.push(`${new Date().toISOString().slice(11, 19)} [ipc] ${msg.type}${msg.error ? ': ' + msg.error : ''}`);
    if (msg.type === 'pair') { p.state = 'pairing'; p.code = msg.code; p.codeAt = Date.now(); }
    if (msg.type === 'pair-error') { p.state = 'error'; p.error = msg.error; }
    if (msg.type === 'connected') {
      p.state = 'connected'; p.code = null;
      reg.tenants[phone] = { ...(reg.tenants[phone] || { createdAt: Date.now() }), name: msg.name, connectedAt: Date.now() }; delete reg.tenants[phone].guardado; saveReg();
    }
    if (msg.type === 'reconnecting' && p.state === 'connected') p.state = 'reconnecting';
    if (msg.type === 'logged-out') p.state = 'logged-out';
    // pedidos do bot para o servidor (galeria): responde com manager-reply
    if (msg.type === 'manager') {
      const ops = { 'galeria-publicar': () => G.publicar(phone, msg.dir), 'galeria-ler': () => G.ler(String(msg.idPacote || '')), 'galeria-meus': async () => G.meus(phone), 'galeria-apagar': () => G.apagar(phone, String(msg.idPacote || '')), 'galeria-reexibir': () => G.reexibir(phone, String(msg.idPacote || '')) };
      Object.assign(ops, opsAvulsas(phone, msg));
      const fn = ops[msg.op];
      Promise.resolve(fn ? fn() : Promise.reject(new Error('Pedido desconhecido.')))
        .then(data => p.child.send({ type: 'manager-reply', id: msg.id, data }), e => p.child.send({ type: 'manager-reply', id: msg.id, erro: e.message || 'Deu erro no servidor.' }));
    }
    for (const w of p.waiters.splice(0)) w(msg);
  });
  child.on('exit', code => {
    p.log.push(`${new Date().toISOString().slice(11, 19)} [saiu] código ${code}`);
    dead.set(phone, { at: Date.now(), code, log: p.log.slice(-40) }); // para o diagnostico
    const wasConnected = isRegistered(phone);
    if (procs.get(phone) === p) procs.delete(phone);
    if (p.parando) return p.parando(); // parado de proposito (restaurar backup / comecar do zero)
    const sairSessoes = () => { for (const [t, s] of Object.entries(reg.sessions)) if (s.phone === phone) delete reg.sessions[t]; };
    if (code === 4) { // "Desconectar" no painel: apaga tudo desse numero, inclusive os backups
      delete reg.tenants[phone]; sairSessoes(); saveReg();
      fs.rmSync(dir(phone), { recursive: true, force: true }); TD.apagarBackups(phone);
    } else if (code === 5) { // o WhatsApp tirou o bot (celular/aparelhos conectados): so perde o login, as configuracoes ficam
      fs.rmSync(path.join(dir(phone), 'auth'), { recursive: true, force: true });
      if (reg.tenants[phone]) reg.tenants[phone].guardado = Date.now(); sairSessoes(); saveReg();
    } else if (code === 3 && !wasConnected) { // pareamento expirou sem conectar
      if (reg.tenants[phone]?.guardado) fs.rmSync(path.join(dir(phone), 'auth'), { recursive: true, force: true }); // reconexao: nao perde o que estava guardado
      else fs.rmSync(dir(phone), { recursive: true, force: true });
    } else if (wasConnected && code !== 0) { // caiu: religa
      setTimeout(() => start(phone), 5000);
    }
  });
  return p;
}
// Para o bot de um numero sem o exit handler religar/apagar nada (para mexer nos arquivos)
function parar(phone) {
  const p = procs.get(phone); if (!p || p.child.exitCode !== null) return Promise.resolve();
  return new Promise(res => { const t = setTimeout(res, 10_000); p.parando = () => { clearTimeout(t); res(); }; p.child.kill('SIGTERM'); });
}
// Backup de todo mundo uma vez por noite (03:00 de Brasilia); numeros guardados ha 60 dias sem voltar sao apagados
function rodadaNoturna() {
  const hoje = TD.hojeBR(); const hora = new Date(Date.now() - 3 * 3600_000).getUTCHours();
  if (hora < 3 || reg.backupNoite === hoje) return;
  reg.backupNoite = hoje; saveReg();
  for (const [phone, t] of Object.entries(reg.tenants)) {
    if (t.guardado && Date.now() - t.guardado > 60 * 864e5) { fs.rmSync(dir(phone), { recursive: true, force: true }); TD.apagarBackups(phone); delete reg.tenants[phone]; saveReg(); continue; }
    if (t.guardado) continue; // nada muda enquanto esta desconectado
    try { TD.backup(phone, dir(phone), 'noite'); } catch (e) { console.warn(`[backup] ${mask(phone)}: ${e.message}`); }
  }
}
setInterval(rodadaNoturna, 10 * 60_000).unref(); setTimeout(rodadaNoturna, 60_000).unref();

// Pergunta algo ao processo do numero e espera a resposta (por id)
function ask(p, msg, ms = 15000) {
  const id = crypto.randomBytes(6).toString('hex');
  return new Promise(res => {
    const t = setTimeout(() => res(null), ms);
    p.waiters.push(function w(m) { if (m.type === 'reply' && m.id === id) { clearTimeout(t); res(m.data); } else p.waiters.push(w); });
    p.child.send({ ...msg, id });
  });
}
const waitFor = (p, types, ms) => new Promise(res => {
  if (types.includes(p.state === 'pairing' && p.code ? 'pair' : p.state)) return res({ type: p.state === 'pairing' ? 'pair' : p.state });
  const t = setTimeout(() => res({ type: 'timeout' }), ms);
  p.waiters.push(function w(msg) { if (types.includes(msg.type)) { clearTimeout(t); res(msg); } else p.waiters.push(w); });
});

// ---------- HTTP ----------
function send(res, status, body, origin) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}), 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
async function body(req, max = 20000) {
  let s = ''; for await (const c of req) { s += c; if (s.length > max) throw new Error('grande demais'); }
  try { return JSON.parse(s || '{}'); } catch { return {}; }
}
function auth(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/, '');
  const s = t && reg.sessions[crypto.createHash('sha256').update(t).digest('hex')];
  return s && s.until > Date.now() ? s.phone : null;
}
// Editor de figurinhas: pastas temporarias criadas pelo bot (/editarfig), fora dos dados salvos
const EDITOR_DIR = process.env.EDITOR_DIR || path.join(os.tmpdir(), 'gumball-editor');
const figDir = t => (/^[A-Za-z0-9_-]{20,40}$/.test(t || '') ? path.join(EDITOR_DIR, t) : null);
function figMeta(url) {
  const d = figDir(url.searchParams.get('t')); if (!d) return null;
  try { const m = JSON.parse(fs.readFileSync(path.join(d, 'meta.json'), 'utf8')); return m.exp > Date.now() && m.phone ? m : null; } catch { return null; }
}
// Corpo binario direto para arquivo, com limite de tamanho
function rawToFile(req, file, max) {
  return new Promise(res => {
    let n = 0; const out = fs.createWriteStream(file); let done = false;
    const fail = () => { if (done) return; done = true; out.destroy(); fs.rmSync(file, { force: true }); req.resume(); res(false); };
    req.on('data', c => { n += c.length; if (n > max) return fail(); out.write(c); });
    req.on('end', () => { if (done) return; done = true; out.end(() => res(n > 0)); });
    req.on('error', fail);
  });
}
async function promoAsk(req, msg, ms = 30_000) {
  const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
  const p = procs.get(phone); if (p?.state !== 'connected') return [409, { erro: 'O bot está ligando. Tente em alguns segundos.' }];
  const r = await ask(p, msg, ms); if (!r) return [504, { erro: 'O bot não respondeu. Tente de novo.' }];
  return r.erro ? [400, r] : [200, r];
}
const ip = req =>(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

// ---------- Figurinhas avulsas: qualquer pessoa cria no site (sem conectar o bot); o dono aprova ----------
const PEND = path.join(path.dirname(ROOT), 'galeria-pendentes');
const CATS = ['engracadas', 'reacoes', 'bomdia', 'amor', 'futebol', 'musica', 'animais', 'outras'];
const CAT_NOME = { engracadas: '😂 Engraçadas', reacoes: '😮 Reações', bomdia: '☀️ Bom dia e boa noite', amor: '❤️ Amor', futebol: '⚽ Futebol', musica: '🎵 Música', animais: '🐶 Animais', outras: '✨ Outras' };
const hashIp = req => crypto.createHash('sha256').update(ip(req) + (process.env.STATE_KEY || 'gb')).digest('hex').slice(0, 16);
const procPublico = () => { const on = ph => procs.get(ph)?.state === 'connected'; return G.DONO && on(G.DONO) ? G.DONO : [...procs.keys()].find(on) || null; };
const pendInfo = c => { try { return JSON.parse(fs.readFileSync(path.join(PEND, c, 'info.json'), 'utf8')); } catch { return null; } };
const pendSave = (c, i) => fs.writeFileSync(path.join(PEND, c, 'info.json'), JSON.stringify(i));
const pendentes = () => { try { return fs.readdirSync(PEND).map(c => ({ c, i: pendInfo(c) })).filter(x => x.i?.status === 'pendente').sort((a, b) => a.i.em - b.i.em); } catch { return []; } };
const pendMidia = c => { for (const f of ['fig.webp', 'som.ogg', 'video.mp4']) fs.rmSync(path.join(PEND, c, f), { force: true }); };
setInterval(() => { // respostas ficam 7 dias (para a pessoa ver o resultado); pendentes esquecidas, 15
  try { for (const c of fs.readdirSync(PEND)) { const i = pendInfo(c); if (!i || Date.now() - (i.fim || i.em) > (i.status === 'pendente' ? 15 : 7) * 86400_000) fs.rmSync(path.join(PEND, c), { recursive: true, force: true }); } } catch {}
}, 3600_000).unref();
const codigoPend = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function opsAvulsas(phone, msg) {
  const soDono = () => { if (phone !== G.DONO) throw new Error('Só o dono do Gumball aprova figurinhas da galeria.'); };
  const pend = () => { const c = codigoPend(msg.codigo); const i = pendInfo(c); if (!i || i.status !== 'pendente') throw new Error('Não achei essa figurinha pendente. Veja a lista com /pendentes.'); return [c, i]; };
  return {
    'avulsa-ler': () => G.avulsaLer(String(msg.idFig || '').toLowerCase().replace(/[^a-z0-9]/g, '')),
    'avulsa-pendentes': async () => { soDono(); return pendentes().slice(0, 10).map(({ c, i }) => ({ codigo: c, nome: i.nome, autor: i.autor, cat: CAT_NOME[i.cat] || i.cat, som: i.som, dur: i.dur, dir: path.join(PEND, c) })); },
    'avulsa-aprovar': async () => {
      soDono(); const [c, i] = pend();
      const e = await G.avulsaPublicar({ dir: path.join(PEND, c), nome: i.nome, autor: i.autor, cat: i.cat, dur: i.dur });
      Object.assign(i, { status: 'aprovada', id: e.id, fim: Date.now() }); pendSave(c, i); pendMidia(c); return e;
    },
    'avulsa-recusar': async () => {
      soDono(); const [c, i] = pend();
      Object.assign(i, { status: 'recusada', motivo: String(msg.motivo || '').trim().slice(0, 140) || 'Não segue as regras da galeria.', fim: Date.now() }); pendSave(c, i); pendMidia(c); return { codigo: c, nome: i.nome, motivo: i.motivo };
    },
    'avulsa-apagar': () => G.avulsaApagar(phone, String(msg.idFig || '').toLowerCase().replace(/[^a-z0-9]/g, '')),
  };
}
// curtidas e visualizacoes (contagem no registro do servidor; quem curtiu fica so na memoria)
reg.figStats = reg.figStats || {};
const jaViu = new Set(), curtiu = new Set();
let saveT = null; const saveRegSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveReg, 8000); };
const statDe = id => { if (!/^[a-z0-9]{7}$/.test(id || '')) return null; if (!reg.figStats[id] && Object.keys(reg.figStats).length > 20000) return null; return (reg.figStats[id] ||= { v: 0, c: 0, h: {} }); };
// IA gratis (Pollinations) pelo servidor: do navegador ela pede Turnstile. Limite por IP para nao virar proxy aberto.
const iaUso = new Map();
function iaLimite(req, max = 15) {
  const k = ip(req), agora = Date.now(); const l = (iaUso.get(k) || []).filter(t => t > agora - 600_000);
  if (l.length >= max) return false; l.push(agora); iaUso.set(k, l); if (iaUso.size > 5000) iaUso.clear(); return true;
}
const lista = (v, n = 40, t = 60) => (Array.isArray(v) ? v : []).slice(0, n).map(x => String(x).slice(0, t));
async function iaCanal(b) {
  const pedido = String(b.pedido || '').trim().slice(0, 400); if (!pedido) throw new Error('Descreva o que você quer.');
  const tons = lista(b.tons, 10), slots = lista(b.slots, 30, 20), ligas = lista(b.ligas, 20, 20);
  const sistema = `Você configura um bot que posta sozinho num canal ou grupo de WhatsApp. Responda SÓ com um JSON, sem texto fora dele, com as chaves:
"tipo" ("promocoes" se a pessoa quer um grupo/canal de promoções, ofertas, cupons, achadinhos ou descontos; senão "assunto"),
"promo" (só quando tipo for "promocoes": {"estilo": "profissional" (padrão, estilo canal de promoção sério) ou "fofo" (se pedir fofo/com emoticons), "buscas": lista de até 6 palavras de produto do nicho pedido em português (ex.: ["fone bluetooth","smartwatch"]) ou [] se for de tudo, "lojas": lojas de cupons dentre mercadolivre, amazon, shopee, aliexpress (todas as que a pessoa citou; se não citou, ["mercadolivre","amazon","shopee"]), "descontoMin": número de 0 a 60, "intervalo": minutos entre ofertas de 15 a 180}),
"topic" (assunto principal para pesquisar na Wikipédia, curto, ex.: "Clube de Regatas do Flamengo"), "name" (nome criativo do canal/grupo, até 40 letras), "emoji" (1 emoji), "signature" (assinatura curta ou ""), "artist" (artista/banda para a música do dia, ou "" se não fizer sentido), "tone" (exatamente um destes: ${tons.join(' | ')}), "liga" (uma destas chaves se for sobre futebol, senão "": ${ligas.join(', ')}), "destino" ("grupo" se a pessoa falou grupo, senão "canal"), "desligar" (lista de posts que NÃO combinam com o pedido, dentre: ${slots.join(', ')}), "descricao" (descrição do canal, 1 a 2 frases com emoji), "foto" (descrição em inglês de uma imagem quadrada para a foto do canal, sem texto escrito, sem logos nem marcas registradas).`;
  // mesma ordem do /gpt: provedor com chave (se o servidor tiver) e depois a IA gratis
  const tries = [];
  if (process.env.OPENAI_API_KEY) tries.push({ url: `${process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'}/chat/completions`, model: process.env.OPENAI_MODEL || 'gpt-4o-mini', auth: process.env.OPENAI_API_KEY });
  tries.push({ url: 'https://text.pollinations.ai/openai', model: 'openai' }, { url: 'https://text.pollinations.ai/openai', model: 'openai-fast' });
  let ultimo = '';
  for (const t of tries) {
    const r = await fetch(t.url, { method: 'POST', signal: AbortSignal.timeout(60_000), headers: { 'Content-Type': 'application/json', ...(t.auth ? { Authorization: `Bearer ${t.auth}` } : {}) }, body: JSON.stringify({ model: t.model, messages: [{ role: 'system', content: sistema }, { role: 'user', content: pedido }] }) }).catch(e => ({ ok: false, status: e.name }));
    if (!r.ok) { ultimo = `${r.status} ${r.text ? (await r.text().catch(() => '')).slice(0, 120) : ''}`; console.error('[ia canal]', new URL(t.url).host, ultimo); continue; }
    const tx = (await r.json().catch(() => ({}))).choices?.[0]?.message?.content || ''; const m = tx.match(/\{[\s\S]*\}/);
    try { if (m) return JSON.parse(m[0]); } catch {}
  }
  throw new Error('A IA grátis está ocupada agora. Tente de novo em instantes.');
}
async function iaFoto(b) {
  const prompt = String(b.prompt || '').trim().slice(0, 400); if (!prompt) throw new Error('Falta o assunto da foto.');
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt + ', no text, square profile picture')}?width=640&height=640&nologo=true&seed=${Math.floor(Math.random() * 1e6)}`;
  let r = await fetch(url, { signal: AbortSignal.timeout(90_000) }).catch(() => null);
  // gratis: 1 imagem a cada 45 s por IP (o servidor e um IP so) -> espera o tempo pedido e tenta de novo
  if (r?.status === 402 || r?.status === 429) { const s = +(/after (\d+)s/i.exec(await r.text().catch(() => '')) || [])[1] || 45; if (s <= 60) { await new Promise(ok => setTimeout(ok, (s + 1) * 1000)); r = await fetch(url, { signal: AbortSignal.timeout(90_000) }).catch(() => null); } }
  if (!r?.ok || !/^image\//.test(r.headers.get('content-type') || '')) throw new Error('A foto não veio agora. Tente de novo.');
  const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 3_000_000) throw new Error('Foto grande demais.');
  return { b64: buf.toString('base64'), tipo: r.headers.get('content-type') };
}

const routes = {
  // Diagnostico (so com a chave ADMIN_KEY do servidor): estado e log de um numero
  'GET /api/diag': async (req, url) => {
    const k = url.searchParams.get('k') || '';
    if (!process.env.ADMIN_KEY || k.length !== process.env.ADMIN_KEY.length || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(process.env.ADMIN_KEY))) return [404, { erro: 'Não encontrado' }];
    const phone = normPhone(url.searchParams.get('tel')); const p = phone && procs.get(phone);
    return [200, { procs: [...procs.entries()].map(([ph, x]) => ({ num: mask(ph), state: x.state, code: !!x.code, since: x.startedAt })), alvo: p ? { state: p.state, error: p.error, log: p.log } : null, morto: phone ? dead.get(phone) || null : null, historico: phone ? (() => { try { return fs.readFileSync(path.join(ROOT, phone, 'diag.log'), 'utf8').trim().split('\n').slice(-Number(url.searchParams.get('n') || 120)); } catch { return []; } })() : [], editor: (() => { try { return { dir: EDITOR_DIR, links: fs.readdirSync(EDITOR_DIR).map(t => { try { const m = JSON.parse(fs.readFileSync(path.join(EDITOR_DIR, t, 'meta.json'), 'utf8')); return `${t.slice(0, 4)}… ${m.phone ? 'ok' : 'sem número'} ${Math.round((m.exp - Date.now()) / 60000)} min`; } catch (e) { return `${t.slice(0, 4)}… ${e.code || e.message}`; } }) }; } catch (e) { return { dir: EDITOR_DIR, erro: e.code }; } })(), instalacao: (() => { try { return fs.readFileSync('instalar.log', 'utf8').trim().split(String.fromCharCode(10)).slice(-5); } catch { return null; } })() }];
  },
  'GET /api/saude': async () => [200, { ok: true, numeros: Object.keys(reg.tenants).length, online: [...procs.values()].filter(p => p.state === 'connected').length, pareando: [...procs.values()].filter(p => p.state === 'pairing').length }],

  // 1) Entrar: numero nao conectado -> codigo de 8 letras; conectado -> codigo de entrada na conversa "Voce"
  'POST /api/entrar': async (req) => {
    const { telefone } = await body(req); const phone = normPhone(telefone);
    if (!phone) return [400, { erro: 'Número inválido. Use DDD + número, ou o código do país para números de fora.' }];
    if (limited('ip:' + ip(req), 12, 3600_000) || limited('tel:' + phone, 5, 3600_000)) return [429, { erro: 'Muitas tentativas. Espere uns minutos e tente de novo.' }];
    const ticket = crypto.randomBytes(16).toString('hex'); tickets.set(ticket, { phone, until: Date.now() + 15 * 60_000 });
    if (isRegistered(phone)) {
      const p = start(phone); if (p.state !== 'connected') await waitFor(p, ['connected'], 30_000);
      if (p.state !== 'connected') return [409, { erro: 'O bot desse número está reconectando. Tente em 1 minuto.' }];
      const code = String(crypto.randomInt(100000, 999999)); logins.set(phone, { code, until: Date.now() + 10 * 60_000, tries: 0 });
      p.child.send({ type: 'login-code', code });
      return [200, { passo: 'entrar', ticket, numero: mask(phone) }];
    }
    if (Object.keys(reg.tenants).length >= MAX_TENANTS) return [429, { erro: 'O servidor está lotado agora. Tente mais tarde.' }];
    const p = start(phone, { pairing: true });
    // responde rapido; o site pergunta em /api/pareamento ate o codigo ficar pronto
    if (!(p.code && Date.now() - p.codeAt < 90_000)) await waitFor(p, ['pair', 'pair-error'], 8_000);
    if (p.state === 'error') return [422, { erro: 'O WhatsApp recusou o pedido de código. Confira o número.' }];
    return [200, { passo: 'parear', ticket, codigo: p.code || null, numero: mask(phone) }];
  },

  // 2) Acompanhar o pareamento (o site pergunta a cada poucos segundos)
  'GET /api/pareamento': async (req, url) => {
    const t = tickets.get(url.searchParams.get('ticket')); if (!t || t.until < Date.now()) return [404, { erro: 'Sessão expirada. Comece de novo.' }];
    const p = procs.get(t.phone);
    if (isRegistered(t.phone) && p?.state === 'connected') {
      const token = crypto.randomBytes(32).toString('base64url');
      reg.sessions[crypto.createHash('sha256').update(token).digest('hex')] = { phone: t.phone, until: Date.now() + 30 * 864e5 }; saveReg(); tickets.delete(url.searchParams.get('ticket'));
      return [200, { estado: 'conectado', token }];
    }
    if (!p) return [200, { estado: 'expirado' }];
    return [200, { estado: p.state === 'error' ? 'erro' : 'aguardando', codigo: p.code }];
  },

  // 3) Login com o codigo recebido na conversa "Voce"
  'POST /api/login': async (req) => {
    const { ticket, codigo } = await body(req); const t = tickets.get(ticket);
    if (!t || t.until < Date.now()) return [404, { erro: 'Sessão expirada. Comece de novo.' }];
    const l = logins.get(t.phone);
    if (!l || l.until < Date.now()) return [410, { erro: 'O código expirou. Peça outro.' }];
    if (++l.tries > 5) { logins.delete(t.phone); return [429, { erro: 'Muitas tentativas. Peça outro código.' }]; }
    if (String(codigo).replace(/\D/g, '') !== l.code) return [401, { erro: 'Código errado. Confira a mensagem na sua conversa "Você".' }];
    logins.delete(t.phone); tickets.delete(ticket);
    const token = crypto.randomBytes(32).toString('base64url');
    reg.sessions[crypto.createHash('sha256').update(token).digest('hex')] = { phone: t.phone, until: Date.now() + 30 * 864e5 }; saveReg();
    return [200, { token }];
  },

  // 4) Painel
  'GET /api/painel': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    const p = procs.get(phone); const d = dir(phone);
    const read = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { return def; } };
    return [200, { numero: mask(phone), nome: reg.tenants[phone]?.name || '', estado: p?.state || 'offline', desde: reg.tenants[phone]?.createdAt, config: read('settings.json', {}), canais: read('channels.json', { channels: [] }).channels }];
  },
  'POST /api/config': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    const b = await body(req); const f = path.join(dir(phone), 'settings.json');
    const cur = JSON.parse(fs.readFileSync(f, 'utf8')); if (typeof b.privateChats === 'boolean') cur.privateChats = b.privateChats;
    fs.writeFileSync(f, JSON.stringify(cur, null, 1)); procs.get(phone)?.child.send({ type: 'reload-settings' });
    return [200, { config: cur }];
  },
  // Grupos do numero, cada um com suas configuracoes (o bot responde por IPC)
  'GET /api/grupos': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    const p = procs.get(phone); if (p?.state !== 'connected') return [409, { erro: 'O bot está ligando. Tente em alguns segundos.' }];
    const r = await ask(p, { type: 'groups' }); return r ? [200, { grupos: r }] : [404, { erro: 'O bot não respondeu. Tente de novo.' }];
  },
  'POST /api/grupo': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    const { jid, bot, cfg } = await body(req);
    if (!/^[\d-]+@g\.us$/.test(jid || '')) return [400, { erro: 'Grupo inválido.' }];
    const p = procs.get(phone); if (p?.state !== 'connected') return [409, { erro: 'O bot está ligando. Tente em alguns segundos.' }];
    const r = await ask(p, { type: 'group-set', jid, patch: { bot, cfg } }); return r ? [200, r] : [404, { erro: 'O bot não respondeu. Tente de novo.' }];
  },
  'POST /api/canais': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    const { canal, remover } = await body(req); const f = path.join(dir(phone), 'channels.json');
    const data = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { channels: [] };
    if (remover) data.channels = data.channels.filter(c => c.id !== remover);
    if (canal?.id && canal.topic) { if (data.channels.length >= 5 && !data.channels.some(c => c.id === canal.id)) return [400, { erro: 'Máximo de 5 canais por número.' }]; data.channels = [...data.channels.filter(c => c.id !== canal.id), canal]; }
    fs.writeFileSync(f, JSON.stringify(data, null, 1));
    return [200, { canais: data.channels }];
  },
  // ---------- saves de configuracao por grupo ----------
  'GET /api/grupo/saves': async (req, url) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    const jid = url.searchParams.get('jid'); if (!/^[\d-]+@g\.us$/.test(jid || '')) return [400, { erro: 'Grupo inválido.' }];
    return [200, { saves: TD.saves(dir(phone), jid) }];
  },
  'POST /api/grupo/saves': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    const { jid, nome, bot, cfg, apagar } = await body(req); if (!/^[\d-]+@g\.us$/.test(jid || '')) return [400, { erro: 'Grupo inválido.' }];
    try {
      if (apagar) TD.apagarSave(dir(phone), jid, String(apagar)); else TD.salvarSave(dir(phone), jid, { nome, bot, cfg });
    } catch (e) { return [400, { erro: e.message }]; }
    return [200, { saves: TD.saves(dir(phone), jid) }];
  },
  // ---------- backups, restaurar e comecar do zero ----------
  'GET /api/backups': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    return [200, { backups: TD.listar(phone) }];
  },
  'POST /api/backups/restaurar': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    if (limited('rest:' + phone, 6, 3600_000)) return [429, { erro: 'Muitas restaurações seguidas. Espere um pouco.' }];
    const { id } = await body(req);
    if (!TD.listar(phone).some(b => b.id === id)) return [404, { erro: 'Esse backup não existe mais.' }];
    TD.backup(phone, dir(phone), 'antes-de-restaurar');
    await parar(phone);
    try { TD.restaurar(phone, dir(phone), id); } finally { if (isRegistered(phone)) start(phone); }
    return [200, { ok: true, backups: TD.listar(phone) }];
  },
  'POST /api/resetar': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    if (limited('reset:' + phone, 3, 3600_000)) return [429, { erro: 'Muitos resets seguidos. Espere um pouco.' }];
    const { confirmar } = await body(req); if (confirmar !== 'COMEÇAR DO ZERO') return [400, { erro: 'Digite COMEÇAR DO ZERO para confirmar.' }];
    const bk = TD.backup(phone, dir(phone), 'antes-de-resetar');
    await parar(phone);
    try { TD.zerar(dir(phone)); } finally { if (isRegistered(phone)) start(phone); }
    return [200, { ok: true, backup: bk }];
  },
  'POST /api/desconectar': async (req) => {
    const phone = auth(req); if (!phone) return [401, { erro: 'Entre de novo.' }];
    const p = procs.get(phone); if (p) p.child.send({ type: 'logout' }); else { fs.rmSync(dir(phone), { recursive: true, force: true }); TD.apagarBackups(phone); delete reg.tenants[phone]; saveReg(); }
    return [200, { ok: true }];
  },
  // ---------- Editor de figurinhas (link do /editarfig; o token e a "senha" do link) ----------
  'GET /api/fig': async (req, url) => {
    const m = figMeta(url); if (!m) return [410, { erro: 'Esse link expirou ou o bot reiniciou. Mande /editarfig de novo no WhatsApp.' }];
    const p = procs.get(m.phone);
    return [200, { chat: m.chatName, expira: m.exp, base: m.base?.kind || null, pacote: m.pack, autor: m.author, feitas: m.made, online: p?.state === 'connected', figurinha: m.figurinha || null, arquivos: m.files || [], modo: m.modo || null, mudo: !!m.mudo, publico: !!m.publico, publicada: m.publicada || null, pacoteAberto: (() => { try { const d = JSON.parse(fs.readFileSync(path.join(path.dirname(EDITOR_DIR), 'gumball-rascunho', m.phone, 'rascunho.json'), 'utf8')); return d.exp > Date.now() ? { nome: d.nome, qtd: d.figs.length, animado: d.animado } : null; } catch { return null; } })() }];
  },
  'GET /api/fig/midia': async (req, url) => {
    const m = figMeta(url); if (!m) return [404, { erro: 'Sem mídia.' }];
    // ?arquivo=original.webp|som.ogg|som.mp3 (pecas da figurinha); sem nada = a midia base
    const nome = url.searchParams.get('arquivo');
    if (nome) {
      if (!(m.files || []).includes(nome)) return [404, { erro: 'Esse arquivo não existe.' }];
      const tipo = { webp: 'image/webp', ogg: 'audio/ogg', mp3: 'audio/mpeg', mp4: 'video/mp4' }[nome.split('.').pop()] || 'application/octet-stream';
      return [200, fs.readFileSync(path.join(figDir(url.searchParams.get('t')), nome)), tipo];
    }
    if (!m.base) return [404, { erro: 'Sem mídia.' }];
    const f = path.join(figDir(url.searchParams.get('t')), m.base.file);
    return [200, fs.readFileSync(f), m.base.kind === 'video' ? 'video/mp4' : 'image/' + (m.base.file.endsWith('png') ? 'png' : 'jpeg')];
  },
  'POST /api/fig/arquivo': async (req, url) => {
    const m = figMeta(url); if (!m) return [410, { erro: 'Esse link expirou. Mande /editarfig de novo.' }];
    const campo = url.searchParams.get('campo'); const ext = (url.searchParams.get('ext') || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
    const max = { video: 60, audio: 40, overlay: 4, final: 6 }[campo]; if (!max) return [400, { erro: 'Arquivo inválido.' }];
    if (limited('fig:' + url.searchParams.get('t'), 60, 30 * 60_000)) return [429, { erro: 'Envios demais por esse link. Mande /editarfig de novo.' }];
    const d = figDir(url.searchParams.get('t'));
    for (const f of fs.readdirSync(d)) if (f.startsWith(campo + '.')) fs.rmSync(path.join(d, f), { force: true });
    const ok = await rawToFile(req, path.join(d, `${campo}.${ext}`), max * 1024 * 1024);
    if (!ok) return [413, { erro: `Arquivo grande demais (máximo ${max} MB).` }];
    return [200, { ok: true }];
  },
  'POST /api/fig/criar': async (req, url) => {
    const m = figMeta(url); if (!m) return [410, { erro: 'Esse link expirou. Mande /editarfig de novo.' }];
    const p = procs.get(m.phone); if (p?.state !== 'connected') return [409, { erro: 'O bot está ligando. Tente de novo em alguns segundos.' }];
    if (limited('figc:' + url.searchParams.get('t'), 20, 30 * 60_000)) return [429, { erro: 'Figurinhas demais por esse link. Mande /editarfig de novo.' }];
    const r = await ask(p, { type: 'fig-make', token: url.searchParams.get('t'), opts: await body(req) }, 170_000);
    if (!r) return [504, { erro: 'Demorou demais para montar. Tente um trecho menor.' }];
    return r.erro ? [400, r] : [200, r];
  },
  // Robo de promocoes: o bot guarda e responde (as chaves secretas nunca voltam para o site)
  'GET /api/promos': async (req) => promoAsk(req, { type: 'promos-get' }),
  'POST /api/promos': async (req) => promoAsk(req, { type: 'promos-set', dados: await body(req) }),
  'POST /api/promos/link': async (req) => promoAsk(req, { type: 'promos-link', url: (await body(req)).url }),
  'POST /api/promos/testar': async (req) => promoAsk(req, { type: 'promos-testar' }, 60_000),
  'POST /api/promos/oferta': async (req) => { const b = await body(req, 1_500_000); /* pode vir com foto */ return promoAsk(req, { type: 'promos-oferta', url: b.url, extra: b.extra, agora: !!b.agora }, 60_000); },
  'POST /api/promos/limpar': async (req) => promoAsk(req, { type: 'promos-limpar' }),
  // ---------- Criar figurinha no site (publico) e galeria de figurinhas avulsas ----------
  'POST /api/publico/novo': async (req) => {
    if (limited('pubnovo:' + ip(req), 40, 24 * 3600_000)) return [429, { erro: 'Você já criou muitas figurinhas hoje. Volte amanhã!' }];
    const phone = procPublico(); if (!phone) return [503, { erro: 'O criador está desligado agora. Tente de novo em alguns minutos.' }];
    const t = crypto.randomBytes(18).toString('base64url'); const d = path.join(EDITOR_DIR, t); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify({ phone, jid: null, chatName: '', exp: Date.now() + 60 * 60_000, base: null, pack: 'Gumball', author: 'nickguigui.github.io/gumball-bot', made: 0, publico: true, files: [] }));
    return [200, { token: t, restantes: 40 - (hits.get('pubnovo:' + ip(req)) || []).length }];
  },
  'POST /api/publico/publicar': async (req, url) => {
    const m = figMeta(url); if (!m?.publico) return [410, { erro: 'Esse link expirou. Crie a figurinha de novo.' }];
    const d = figDir(url.searchParams.get('t')); if (!fs.existsSync(path.join(d, 'saida.webp'))) return [400, { erro: 'Crie a figurinha antes de publicar.' }];
    if (m.publicada) return [200, { codigo: m.publicada }];
    if (limited('pubpub:' + ip(req), 20, 24 * 3600_000)) return [429, { erro: 'Você já mandou muitas figurinhas para a galeria hoje.' }];
    if (pendentes().length >= 80) return [503, { erro: 'Tem muitas figurinhas esperando aprovação agora. Tente mais tarde.' }];
    const b = await body(req); const nome = String(b.nome || '').trim().slice(0, 40); if (nome.length < 2) return [400, { erro: 'Dê um nome à figurinha.' }];
    let c; do c = crypto.randomBytes(8).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); while (c.length < 8 || fs.existsSync(path.join(PEND, c)));
    const pd = path.join(PEND, c); fs.mkdirSync(pd, { recursive: true });
    for (const [de, para] of [['saida.webp', 'fig.webp'], ['saida.ogg', 'som.ogg'], ['saida.mp4', 'video.mp4']]) if (fs.existsSync(path.join(d, de))) fs.copyFileSync(path.join(d, de), path.join(pd, para));
    const i = { codigo: c, nome, autor: String(b.autor || '').trim().slice(0, 30) || 'Anônimo', cat: CATS.includes(b.cat) ? b.cat : 'outras', som: fs.existsSync(path.join(pd, 'som.ogg')), dur: +m.dur || 0, em: Date.now(), status: 'pendente', quem: hashIp(req) };
    pendSave(c, i);
    m.publicada = c; fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify(m));
    if (G.DONO) procs.get(G.DONO)?.child.send({ type: 'avisar-dono', text: `🆕 *Figurinha esperando aprovação*\n\n🏷️ ${nome} · ${CAT_NOME[i.cat]}${i.som ? ' · 🔊' : ''}\n👤 ${i.autor}\n\nVer: */pendentes*\n✅ */aprovarfig ${c}*\n❌ */recusarfig ${c} motivo*` });
    return [200, { codigo: c }];
  },
  'GET /api/publico/status': async (req, url) => {
    const cs = String(url.searchParams.get('c') || '').split(',').map(codigoPend).filter(x => x.length === 8).slice(0, 40);
    return [200, { status: Object.fromEntries(cs.map(c => { const i = pendInfo(c); return [c, i ? { status: i.status, nome: i.nome, id: i.id || null, motivo: i.motivo || null, em: i.em, som: i.som } : { status: 'sumiu' }]; })) }];
  },
  'GET /api/publico/arquivo': async (req, url) => { // quem tem o codigo ve a propria figurinha enquanto espera
    const c = codigoPend(url.searchParams.get('c')); const f = url.searchParams.get('f'); const tipos = { 'fig.webp': 'image/webp', 'video.mp4': 'video/mp4' };
    if (!tipos[f] || !fs.existsSync(path.join(PEND, c, f))) return [404, { erro: 'Não achei.' }];
    return [200, fs.readFileSync(path.join(PEND, c, f)), tipos[f]];
  },
  'GET /api/galeria/stats': async () => [200, { stats: Object.fromEntries(Object.entries(reg.figStats).map(([id, s]) => [id, [s.v, s.c, Object.entries(s.h || {}).filter(([d]) => Date.now() - Date.parse(d) < 2 * 86400_000).reduce((a, [, n]) => a + n, 0)]])) }],
  'POST /api/galeria/ver': async (req) => {
    const { id } = await body(req); const s = statDe(id); if (!s) return [400, { erro: 'Figurinha inválida.' }];
    const k = hashIp(req) + id; if (!jaViu.has(k)) { if (jaViu.size > 300000) jaViu.clear(); jaViu.add(k); s.v++; const dia = new Date().toISOString().slice(0, 10); s.h = { ...Object.fromEntries(Object.entries(s.h || {}).filter(([dd]) => Date.now() - Date.parse(dd) < 3 * 86400_000)), [dia]: (s.h?.[dia] || 0) + 1 }; saveRegSoon(); }
    return [200, { v: s.v, c: s.c }];
  },
  'POST /api/galeria/curtir': async (req) => {
    const { id, on } = await body(req); const s = statDe(id); if (!s) return [400, { erro: 'Figurinha inválida.' }];
    if (limited('curtir:' + ip(req), 120, 3600_000)) return [429, { erro: 'Calma! Curtidas demais.' }];
    const k = hashIp(req) + id;
    if (on && !curtiu.has(k)) { curtiu.add(k); s.c++; saveRegSoon(); } else if (!on && curtiu.has(k)) { curtiu.delete(k); s.c = Math.max(0, s.c - 1); saveRegSoon(); }
    return [200, { c: s.c }];
  },
  // IA gratis para configurar o canal e gerar a foto (sem precisar estar conectado)
  'POST /api/ia/canal': async (req) => { if (!iaLimite(req)) return [429, { erro: 'Muitos pedidos. Espere uns minutos.' }]; try { return [200, await iaCanal(await body(req, 8000))]; } catch (e) { return [503, { erro: e.message }]; } },
  'POST /api/ia/foto': async (req) => { if (!iaLimite(req, 20)) return [429, { erro: 'Muitos pedidos. Espere uns minutos.' }]; try { return [200, await iaFoto(await body(req, 4000))]; } catch (e) { return [503, { erro: e.message }]; } },
  // canal/grupo automatico: escrever post (agora ou agendado) e ver/cancelar a agenda
  'POST /api/canais/post': async (req) => { const b = await body(req, 1_500_000); /* pode vir com foto */ return promoAsk(req, { type: 'canal-post', idCanal: b.id, texto: b.texto, fotoB64: b.fotoB64, em: +b.em || 0 }, 60_000); },
  'POST /api/canais/agenda': async (req) => { const b = await body(req); return promoAsk(req, { type: 'canal-agenda', idCanal: b.id }); },
  'POST /api/canais/desagendar': async (req) => { const b = await body(req); return promoAsk(req, { type: 'canal-desagendar', idCanal: b.id, em: +b.em }); },
  'POST /api/promos/cupom': async (req) => { const b = await body(req); return promoAsk(req, { type: 'promos-cupom', loja: b.loja, codigos: b.codigos, link: b.link }, 60_000); },
  'POST /api/promos/esgotou': async (req) => { const b = await body(req); return promoAsk(req, { type: 'promos-esgotou', codigo: b.codigo }, 60_000); },
  'POST /api/promos/criarcanal': async (req) => { const b = await body(req, 2_000_000); /* pode vir com foto */ return promoAsk(req, { type: 'promos-criarcanal', nome: b.nome, descricao: b.descricao, fotoB64: b.fotoB64, usarNoRobo: b.usarNoRobo }, 60_000); },
  // Galeria: denuncia de um pacote (3 pessoas diferentes escondem ate o dono da plataforma olhar)
  'POST /api/galeria/denunciar': async (req) => {
    if (limited('den:' + ip(req), 10, 3600_000)) return [429, { erro: 'Denúncias demais. Tente mais tarde.' }];
    const { id, motivo } = await body(req);
    if (!/^[a-z0-9]{6}$/.test(id || '')) return [400, { erro: 'Pacote inválido.' }];
    const r = await G.denunciar(id, ip(req), motivo);
    if (!r.ja && G.DONO) procs.get(G.DONO)?.child.send({ type: 'avisar-dono', text: `🚩 *Denúncia na galeria*\n\n📦 ${r.nome} (\`${id}\`)\n📝 ${String(motivo || 'sem motivo').slice(0, 200)}\n👥 ${r.total} denúncia(s)${r.oculto ? '\n\n🙈 Escondido da galeria até você decidir.' : ''}\n\n🗑️ */apagarpacote ${id}*${r.oculto ? `\n👁️ */mostrarpacote ${id}*` : ''}\n🔗 https://nickguigui.github.io/gumball-bot/#figurinhas/${id}` });
    return [200, { ok: true, oculto: !!r.oculto }];
  },
  'POST /api/sair': async (req) => {
    const t = (req.headers.authorization || '').replace(/^Bearer\s+/, ''); delete reg.sessions[crypto.createHash('sha256').update(t).digest('hex')]; saveReg();
    return [200, { ok: true }];
  },
};

http.createServer(async (req, res) => {
  const origin = ORIGINS.includes(req.headers.origin) ? req.headers.origin : null;
  if (req.method === 'OPTIONS') { res.writeHead(204, { ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET,POST', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400' } : {}) }); return res.end(); }
  const url = new URL(req.url, 'http://x'); const h = routes[`${req.method} ${url.pathname}`];
  if (!h) return send(res, 404, { erro: 'Não encontrado' }, origin);
  try {
    const [s, b, type] = await h(req, url);
    if (Buffer.isBuffer(b)) { res.writeHead(s, { 'Content-Type': type || 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': 'no-store', ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}) }); return res.end(b); }
    send(res, s, b, origin);
  } catch (e) { console.error(e); send(res, 500, { erro: 'Erro interno. Tente de novo.' }, origin); }
}).listen(PORT, () => {
  console.log(`🟢 Gumball servidor na porta ${PORT} (${Object.keys(reg.tenants).length} números)`);
  for (const phone of Object.keys(reg.tenants)) if (isRegistered(phone)) start(phone); // religa todo mundo
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { for (const p of procs.values()) p.child.kill('SIGTERM'); setTimeout(() => process.exit(0), 2000); });
