// Antistatus, antipay, antisticker (que antes nao apagava), extrato e shipcard, num grupo falso.
process.env.DATA_DIR = './data-test-v22'; process.env.SEND_MIN_MS = '0'; process.env.SEND_JITTER_MS = '0'; process.env.DEFAULT_BOT_ON = 'true';
import fs from 'node:fs'; fs.rmSync('./data-test-v22', { recursive: true, force: true });
const { loadCommands } = await import('../src/registry.js'); const { handleMessage } = await import('../src/handler.js'); await loadCommands();
const G = '120363000000000009@g.us', ADM = '111111111111111@lid', MEMBRO = '333333333333333@lid';
const out = []; let n = 0;
const sock = {
  user: { id: '999999999999@s.whatsapp.net', lid: '222222222222222@lid' },
  sendMessage: async (j, c, o) => { out.push(c); return { key: { id: o?.messageId || 'S' + out.length } }; },
  groupMetadata: async () => ({ id: G, subject: 'Teste', participants: [{ id: ADM, admin: 'admin' }, { id: MEMBRO }, { id: '222222222222222@lid', admin: 'admin' }] }),
  groupParticipantsUpdate: async (j, l, a) => { out.push({ acao: a, quem: l }); return []; }, profilePictureUrl: async () => { throw new Error('sem'); },
};
const msg = (who, message) => handleMessage(sock, { key: { remoteJid: G, id: 'M' + (++n), participant: who }, messageTimestamp: Math.floor(Date.now() / 1000), pushName: who === ADM ? 'Nick' : 'Membro', message });
const txt = (who, t) => msg(who, /@\d+/.test(t) ? { extendedTextMessage: { text: t, contextInfo: { mentionedJid: [...t.matchAll(/@(\d+)/g)].map(m => m[1] + '@lid') } } } : { conversation: t });
const ultimo = () => out.slice(-3).map(x => x.delete ? '[APAGOU]' : x.acao ? `[${x.acao}]` : x.image ? '[IMAGEM] ' + (x.caption || '').slice(0, 60) : (x.text || '').slice(0, 90)).join(' | ');
const passo = async (nome, fn, espera) => { const a = out.length; await fn(); await new Promise(r => setTimeout(r, 200)); const novos = out.slice(a); const ok = espera(novos); console.log(ok ? '✅' : '❌', nome, '→', novos.map(x => x.delete ? '[apagou]' : x.acao ? `[${x.acao}]` : x.image ? '[imagem]' : (x.text || '').slice(0, 70).replace(/\n/g, ' ')).join(' | ')); };
const apagou = l => l.some(x => x.delete);
await passo('antistatus liga', () => txt(ADM, '/antistatus on'), l => l.some(x => /Antistatus\* ativado/.test(x.text || '')));
await passo('status marcando o grupo é apagado', () => msg(MEMBRO, { groupStatusMentionMessage: { message: { protocolMessage: { type: 25 } } } }), apagou);
await passo('antipay liga', () => txt(ADM, '/antipay on'), l => l.some(x => /Antipay/.test(x.text || '')));
await passo('cobrança apaga e remove', () => msg(MEMBRO, { requestPaymentMessage: { currencyCodeIso4217: 'BRL', amount1000: 50000 } }), l => apagou(l) && l.some(x => x.acao === 'remove'));
await passo('antisticker liga', () => txt(ADM, '/antisticker on'), l => l.some(x => /Antifigurinha/.test(x.text || '')));
await passo('figurinha é apagada', () => msg(MEMBRO, { stickerMessage: { mimetype: 'image/webp' } }), apagou);
await passo('antisticker desliga', () => txt(ADM, '/antisticker off'), l => l.some(x => /desativado/.test(x.text || '')));
await passo('figurinha passa', () => msg(MEMBRO, { stickerMessage: { mimetype: 'image/webp' } }), l => !apagou(l));
await passo('depositar', () => txt(ADM, '/depositar 1'), l => l.some(x => /DEPÓSITO|Saldo insuficiente/.test(x.text || '')));
await passo('extrato', () => txt(ADM, '/extrato'), l => l.some(x => /EXTRATO/.test(x.text || '')));
await passo('shipcard', () => txt(ADM, '/shipcard @333333333333333'), l => l.some(x => x.image));
await passo('amizade', () => txt(ADM, '/amizade @333333333333333'), l => l.some(x => x.image));
const img = out.filter(x => x.image).pop(); if (img) fs.writeFileSync(process.argv[2] || 'card.jpg', img.image);
try { fs.rmSync('./data-test-v22', { recursive: true, force: true }); } catch {}
process.exit(0);
