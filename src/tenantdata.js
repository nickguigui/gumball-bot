// Dados de cada numero no servidor: backups (toda noite e antes de resetar), restaurar,
// "comecar do zero" e os saves de configuracao por grupo.
// A pasta do numero tem: auth/ (login do WhatsApp), data/bot.db (grupos, economia, promocoes),
// settings.json, channels.json, saves.json e diag.log. Backups nunca levam o login nem o log.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const FORA = new Set(['auth', 'diag.log']);
const NOTURNOS = 7;   // backups da noite guardados
const MANUAIS = 5;    // "antes de resetar" / "antes de restaurar" guardados
const SAVES_POR_GRUPO = 10;

export function tenantData(root) {
  const BK = path.join(root, '..', 'backups');
  const pastaBk = phone => path.join(BK, phone);

  // copia a pasta do numero (sem login/log); o banco vai por VACUUM INTO, que e seguro com o bot rodando
  function copiar(de, para) {
    fs.mkdirSync(para, { recursive: true });
    for (const e of fs.readdirSync(de, { withFileTypes: true })) {
      if (FORA.has(e.name) || /-(wal|shm|journal)$/.test(e.name)) continue;
      const a = path.join(de, e.name), b = path.join(para, e.name);
      if (e.isDirectory()) copiar(a, b);
      else if (e.name.endsWith('.db')) { const s = new DatabaseSync(a, { readOnly: true }); try { s.exec(`VACUUM INTO '${b.replace(/'/g, "''")}'`); } finally { s.close(); } }
      else fs.copyFileSync(a, b);
    }
  }
  // apaga o conteudo da pasta do numero, menos login/log (e o que mais for pedido)
  function limpar(dir, manter = []) {
    if (!fs.existsSync(dir)) return;
    for (const n of fs.readdirSync(dir)) if (!FORA.has(n) && !manter.includes(n)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  }
  const hojeBR = (t = Date.now()) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10);

  function listar(phone) {
    try {
      return fs.readdirSync(pastaBk(phone)).map(id => {
        let info = {}; try { info = JSON.parse(fs.readFileSync(path.join(pastaBk(phone), id, 'backup.json'), 'utf8')); } catch {}
        return { id, em: info.em || 0, tipo: info.tipo || 'noite' };
      }).filter(b => b.em).sort((a, b) => b.em - a.em);
    } catch { return []; }
  }
  function backup(phone, dir, tipo = 'noite') {
    if (!fs.existsSync(dir)) return null;
    const em = Date.now();
    const id = tipo === 'noite' ? hojeBR(em) : `${hojeBR(em)}-${tipo}-${String(em).slice(-6)}`;
    const destino = path.join(pastaBk(phone), id);
    fs.rmSync(destino, { recursive: true, force: true });
    copiar(dir, destino);
    fs.writeFileSync(path.join(destino, 'backup.json'), JSON.stringify({ em, tipo }));
    // limpa os velhos de cada tipo
    const todos = listar(phone);
    const velhos = [...todos.filter(b => b.tipo === 'noite').slice(NOTURNOS), ...todos.filter(b => b.tipo !== 'noite').slice(MANUAIS)];
    for (const b of velhos) fs.rmSync(path.join(pastaBk(phone), b.id), { recursive: true, force: true });
    return { id, em, tipo };
  }
  // troca o conteudo da pasta pelo do backup (o bot desse numero precisa estar parado)
  function restaurar(phone, dir, id) {
    if (!/^[\w-]+$/.test(id || '')) throw new Error('Backup inválido.');
    const src = path.join(pastaBk(phone), id);
    if (!fs.existsSync(path.join(src, 'backup.json'))) throw new Error('Esse backup não existe mais.');
    limpar(dir);
    copiar(src, dir); fs.rmSync(path.join(dir, 'backup.json'), { force: true });
  }
  // "comecar do zero": tudo volta ao padrao, mas continua conectado e os saves de grupo ficam
  function zerar(dir) {
    limpar(dir, ['saves.json']);
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ privateChats: true }, null, 1));
  }
  const apagarBackups = phone => fs.rmSync(pastaBk(phone), { recursive: true, force: true });

  // ---------- saves de configuracao por grupo ----------
  const savesFile = dir => path.join(dir, 'saves.json');
  const lerSaves = dir => { try { return JSON.parse(fs.readFileSync(savesFile(dir), 'utf8')); } catch { return {}; } };
  const saves = (dir, jid) => (lerSaves(dir)[jid] || []).sort((a, b) => b.em - a.em);
  function salvarSave(dir, jid, { nome, bot, cfg }) {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('Configuração inválida.');
    if (JSON.stringify(cfg).length > 20000) throw new Error('Configuração grande demais.');
    const tudo = lerSaves(dir); const lista = tudo[jid] || [];
    if (lista.length >= SAVES_POR_GRUPO) throw new Error(`Máximo de ${SAVES_POR_GRUPO} saves por grupo. Apague um antes.`);
    const s = { id: Math.random().toString(36).slice(2, 8), nome: String(nome || '').trim().slice(0, 40) || `Save ${lista.length + 1}`, em: Date.now(), bot: bot !== false, cfg };
    tudo[jid] = [...lista, s]; fs.writeFileSync(savesFile(dir), JSON.stringify(tudo));
    return s;
  }
  function apagarSave(dir, jid, id) {
    const tudo = lerSaves(dir); tudo[jid] = (tudo[jid] || []).filter(s => s.id !== id);
    if (!tudo[jid].length) delete tudo[jid];
    fs.writeFileSync(savesFile(dir), JSON.stringify(tudo));
  }

  return { listar, backup, restaurar, zerar, apagarBackups, hojeBR, saves, salvarSave, apagarSave };
}
