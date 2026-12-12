// Teste do servidor: saves por grupo, backups, restaurar e "comecar do zero" (sem WhatsApp).
// Sobe o manager com um numero falso numa pasta temporaria e chama as rotas.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-td-'));
const ROOT = path.join(tmp, 'tenants'); const phone = '5511999990000'; const d = path.join(ROOT, phone);
fs.mkdirSync(path.join(d, 'data'), { recursive: true }); fs.mkdirSync(path.join(d, 'auth'), { recursive: true });
fs.writeFileSync(path.join(d, 'auth', 'creds.json'), '{"registered":false}');
fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify({ privateChats: false }));
fs.writeFileSync(path.join(d, 'channels.json'), JSON.stringify({ channels: [{ id: 'c1', topic: 'teste' }] }));
const db = new DatabaseSync(path.join(d, 'data', 'bot.db')); db.exec('PRAGMA journal_mode=WAL; CREATE TABLE groups(jid TEXT PRIMARY KEY, data TEXT)');
db.prepare('INSERT INTO groups VALUES(?,?)').run('1@g.us', '{"bot":true,"settings":{"welcome":true}}'); // fica aberto (WAL), como o bot rodando
const token = 'tok-teste'; const PORT = 18000 + Math.floor(Math.random() * 1000);
fs.writeFileSync(path.join(tmp, 'registry.json'), JSON.stringify({ tenants: { [phone]: { createdAt: 1 } }, sessions: { [crypto.createHash('sha256').update(token).digest('hex')]: { phone, until: Date.now() + 1e7 } } }));

const srv = fork('src/manager.js', [], { env: { ...process.env, DATA_ROOT: ROOT, PORT: String(PORT) }, stdio: 'pipe' });
await new Promise(r => setTimeout(r, 1500));
const api = async (p, body) => { const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
let ok = 0, falhas = 0; const t = (nome, cond) => { cond ? ok++ : falhas++; console.log(`${cond ? '✅' : '❌'} ${nome}`); };
const lerGrupo = () => { const s = new DatabaseSync(path.join(d, 'data', 'bot.db'), { readOnly: true }); try { return s.prepare('SELECT data FROM groups WHERE jid=?').get('1@g.us')?.data || null; } catch { return null; } finally { s.close(); } };

try {
  // saves
  let [s, r] = await api('/api/grupo/saves', { jid: '1@g.us', nome: 'Modo festa', bot: true, cfg: { welcome: true, noFun: false } });
  t('guarda save', s === 200 && r.saves.length === 1 && r.saves[0].nome === 'Modo festa');
  [s, r] = await api('/api/grupo/saves?jid=1@g.us'); t('lista saves', s === 200 && r.saves[0].cfg.welcome === true);
  [s] = await api('/api/grupo/saves', { jid: 'x', cfg: {} }); t('recusa grupo inválido', s === 400);
  for (let i = 0; i < 9; i++) await api('/api/grupo/saves', { jid: '1@g.us', cfg: { n: i } });
  [s, r] = await api('/api/grupo/saves', { jid: '1@g.us', cfg: {} }); t('limite de 10 saves', s === 400 && /10/.test(r.erro));
  const id = (await api('/api/grupo/saves?jid=1@g.us'))[1].saves[0].id;
  [s, r] = await api('/api/grupo/saves', { jid: '1@g.us', apagar: id }); t('apaga save', r.saves.length === 9);

  // reset
  [s, r] = await api('/api/resetar', { confirmar: 'sim' }); t('reset pede confirmação', s === 400);
  db.prepare('UPDATE groups SET data=? WHERE jid=?').run('{"bot":true,"settings":{"welcome":true,"marca":"antes"}}', '1@g.us');
  // copia com o banco aberto e a mudanca ainda no WAL (como com o bot rodando)
  const { tenantData } = await import('../src/tenantdata.js'); const TD = tenantData(path.join(tmp, 'outro', 'tenants'));
  TD.backup('x', d, 'teste'); const copia = new DatabaseSync(path.join(tmp, 'outro', 'backups', 'x', TD.listar('x')[0].id, 'data', 'bot.db'), { readOnly: true });
  t('backup com o bot rodando pega o que está no WAL', /"antes"/.test(copia.prepare('SELECT data FROM groups').get().data)); copia.close();
  db.close(); // o servidor para o bot antes de mexer nos arquivos
  [s, r] = await api('/api/resetar', { confirmar: 'COMEÇAR DO ZERO' }); t('reset ok', s === 200 && r.backup?.tipo === 'antes-de-resetar');
  t('reset apagou banco e canais', !fs.existsSync(path.join(d, 'data')) && !fs.existsSync(path.join(d, 'channels.json')));
  t('reset manteve login e saves', fs.existsSync(path.join(d, 'auth', 'creds.json')) && fs.existsSync(path.join(d, 'saves.json')));
  t('reset voltou settings ao padrão', JSON.parse(fs.readFileSync(path.join(d, 'settings.json'), 'utf8')).privateChats === true);

  // backups + restaurar
  [s, r] = await api('/api/backups'); t('lista backups', s === 200 && r.backups.length === 1);
  const bk = path.join(tmp, 'backups', phone, r.backups[0].id);
  t('backup sem login e com banco (WAL incluso)', !fs.existsSync(path.join(bk, 'auth')) && fs.existsSync(path.join(bk, 'data', 'bot.db')));
  [s] = await api('/api/backups/restaurar', { id: r.backups[0].id }); t('restaurar ok', s === 200);
  t('restaurou o banco do jeito de antes', /"antes"/.test(lerGrupo() || ''));
  t('restaurou canais', JSON.parse(fs.readFileSync(path.join(d, 'channels.json'), 'utf8')).channels.length === 1);
  [s, r] = await api('/api/backups'); t('guardou cópia antes de restaurar', r.backups.some(b => b.tipo === 'antes-de-restaurar'));
  [s] = await api('/api/backups/restaurar', { id: '../../x' }); t('recusa id estranho', s === 404);
} finally {
  srv.kill(); try { db.close(); } catch {} fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${ok} ok, ${falhas} falha(s)`); process.exit(falhas ? 1 : 0);
