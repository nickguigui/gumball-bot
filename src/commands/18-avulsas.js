// Figurinhas avulsas da galeria do site (criadas por qualquer pessoa em "Criar figurinha"):
// /pegar recebe com som; o dono da plataforma aprova ou recusa as que chegam (/pendentes).
// E o /fake (dados ficticios para teste), que faltava em relacao ao Zenitsu.
import fs from 'node:fs';
import path from 'node:path';
import { askManager } from '../lib/ipc.js';
import { addExif } from '../lib/media.js';
import { attachSound } from '../lib/soundsticker.js';
import { config } from '../config.js';

const C = '🎨 FIGURINHAS & STICKERS';
const SITE = 'https://nickguigui.github.io/gumball-bot/#figurinhas';
async function mandar(ctx, dir, info) {
  const webp = await addExif(fs.readFileSync(path.join(dir, 'fig.webp')), String(info.nome || config.botName).slice(0, 60), String(info.autor || config.botName).slice(0, 60));
  const som = path.join(dir, 'som.ogg');
  if (fs.existsSync(som)) await attachSound(ctx.sock, webp, fs.readFileSync(som), info.dur || 5);
  await ctx.send({ sticker: webp });
}
const pick = a => a[Math.floor(Math.random() * a.length)];
const rnd = n => Array.from({ length: n }, () => Math.floor(Math.random() * 10));
function cpf() {
  const n = rnd(9); const dv = b => { const s = b.reduce((a, d, i) => a + d * (b.length + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  n.push(dv(n)); n.push(dv(n)); const s = n.join(''); return `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}`;
}

export const commands = [
  {
    name: 'pegar', aliases: ['pegarfig', 'baixarfig'], category: C, react: '📥', run: async ctx => {
      const id = (ctx.args[0] || '').replace(/^.*fig\//, '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!id) return ctx.reply(`📥 *Uso:* /pegar código\n\nCada figurinha da galeria tem um código (ex.: */pegar abc1234*). Ela chega aqui com som, se tiver.\n🔗 ${SITE}`);
      const { dir, info } = await askManager('avulsa-ler', { idFig: id }, 60_000);
      await mandar(ctx, dir, info);
    },
  },
  {
    name: 'pendentes', aliases: ['figpendentes'], category: C, react: '🕒', run: async ctx => {
      const l = await askManager('avulsa-pendentes', {}, 30_000);
      if (!l.length) return ctx.reply('✅ Nenhuma figurinha esperando aprovação.');
      await ctx.reply(`🕒 *FIGURINHAS PARA APROVAR* (${l.length}${l.length === 10 ? '+' : ''})\n\n${l.map(i => `• \`${i.codigo}\` *${i.nome}*\n  ${i.cat} · ${i.autor}${i.som ? ' · 🔊' : ''}`).join('\n')}\n\n✅ */aprovarfig CODIGO*\n❌ */recusarfig CODIGO motivo*\n\n_Mandando cada uma, na ordem:_`);
      for (const i of l) { await ctx.reply(`👇 \`${i.codigo}\` · ${i.nome}`); await mandar(ctx, i.dir, i); }
    },
  },
  {
    name: 'aprovarfig', category: C, react: '✅', run: async ctx => {
      const cods = ctx.args.filter(Boolean); if (!cods.length) return ctx.reply('✅ *Uso:* /aprovarfig CODIGO [OUTRO...]\nVeja as que estão esperando com */pendentes*.');
      const ok = [];
      for (const codigo of cods.slice(0, 10)) { const e = await askManager('avulsa-aprovar', { codigo }, 180_000).catch(err => ({ erro: err.message })); ok.push(e.erro ? `❌ ${codigo}: ${e.erro}` : `✅ *${e.nome}* → código \`${e.id}\``); }
      return ctx.reply(`${ok.join('\n')}\n\nJá aparecem na galeria (pode levar uns minutos): ${SITE}`);
    },
  },
  {
    name: 'recusarfig', category: C, react: '❌', run: async ctx => {
      const [codigo, ...m] = ctx.args; if (!codigo) return ctx.reply('❌ *Uso:* /recusarfig CODIGO motivo\nA pessoa vê o motivo em "Minhas figurinhas" no site.');
      const r = await askManager('avulsa-recusar', { codigo, motivo: m.join(' ') }, 30_000);
      return ctx.reply(`❌ *${r.nome}* recusada.\n📝 ${r.motivo}`);
    },
  },
  {
    name: 'apagarfig', category: C, react: '🗑️', run: async ctx => {
      const id = ctx.args[0]; if (!id) return ctx.reply('🗑️ *Uso:* /apagarfig código (tira uma figurinha da galeria)');
      await askManager('avulsa-apagar', { idFig: id }, 60_000); return ctx.reply(`🗑️ Figurinha \`${id}\` apagada da galeria.`);
    },
  },
  {
    name: 'fake', aliases: ['pessoafake', 'dadosfake'], category: '🧰 UTILITÁRIOS', react: '🎭', run: ctx => {
      const nome = `${pick(['Ana', 'Bruno', 'Carla', 'Diego', 'Eduarda', 'Felipe', 'Gabriela', 'Heitor', 'Isabela', 'João', 'Larissa', 'Marcos', 'Natália', 'Otávio', 'Paula', 'Rafael', 'Sofia', 'Thiago', 'Valéria', 'Yuri'])} ${pick(['Silva', 'Santos', 'Oliveira', 'Souza', 'Lima', 'Pereira', 'Costa', 'Rodrigues', 'Almeida', 'Nascimento', 'Carvalho', 'Ribeiro'])}`;
      const ano = 1960 + Math.floor(Math.random() * 45), mes = 1 + Math.floor(Math.random() * 12), dia = 1 + Math.floor(Math.random() * 28);
      const user = nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(' ', '.') + Math.floor(Math.random() * 99);
      const cidade = pick([['São Paulo', 'SP', '11'], ['Rio de Janeiro', 'RJ', '21'], ['Belo Horizonte', 'MG', '31'], ['Brasília', 'DF', '61'], ['Salvador', 'BA', '71'], ['Recife', 'PE', '81'], ['Fortaleza', 'CE', '85'], ['Curitiba', 'PR', '41'], ['Porto Alegre', 'RS', '51'], ['Manaus', 'AM', '92']]);
      const tel = `(${cidade[2]}) 9${rnd(4).join('')}-${rnd(4).join('')}`;
      return ctx.reply(`🎭 *PESSOA FICTÍCIA*\n_(dados inventados, só para teste de sistemas)_\n\n👤 *Nome:* ${nome}\n🎂 *Nascimento:* ${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}\n🪪 *CPF:* ${cpf()}\n📧 *E-mail:* ${user}@exemplo.com\n📱 *Telefone:* ${tel}\n🏙️ *Cidade:* ${cidade[0]} - ${cidade[1]}\n📮 *CEP:* ${rnd(5).join('')}-${rnd(3).join('')}\n🩸 *Tipo sanguíneo:* ${pick(['A+', 'A-', 'B+', 'B-', 'AB+', 'O+', 'O-'])}`);
    },
  },
];
