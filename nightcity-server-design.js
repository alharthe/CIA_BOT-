const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const CIA_COLOR = '#212121';
const PREFIX = '・', CATEGORY_PREFIX = '━━・', VOICE_PREFIX = '◖・';
function isAdmin(i) { return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator)); }
function isCiaRole(r) { return /\bC\.?I\.?A\b|cia|الاستخبارات/i.test(r.name || ''); }
function decoratedName(c) {
  const n = String(c.name || '').replace(/^(?:━━・|◖・|・)/, '');
  const p = c.type === ChannelType.GuildCategory ? CATEGORY_PREFIX :
    [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(c.type) ? VOICE_PREFIX : PREFIX;
  return (p + n).slice(0, 100);
}
function command() {
  return new SlashCommandBuilder().setName('dicored')
    .setDescription('معاينة وتنسيق قنوات NIGHT CITY وألوان رتب C.I.A')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(s => s.setName('preview').setDescription('معاينة التعديلات دون تغيير السيرفر'))
    .addSubcommand(s => s.setName('apply').setDescription('تطبيق الزخرفة وتوحيد لون رتب C.I.A'));
}
async function inspect(g) {
  await g.channels.fetch(); await g.roles.fetch();
  const channels = [...g.channels.cache.values()];
  return { channels, changed: channels.filter(c => c.name !== decoratedName(c)),
    ciaRoles: [...g.roles.cache.values()].filter(isCiaRole) };
}
async function apply(g, r) {
  const me = g.members.me || await g.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) throw new Error('البوت يحتاج صلاحية Manage Channels.');
  if (r.ciaRoles.length && !me.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('البوت يحتاج صلاحية Manage Roles.');
  let renamed = 0, recolored = 0;
  for (const c of r.changed) {
    const next = decoratedName(c);
    await c.setName(next, 'NIGHT CITY visual refresh').then(() => renamed++)
      .catch(e => console.error('[dicored] rename failed', c.id, e.message));
  }
  for (const role of r.ciaRoles) {
    if (role.id === g.id || role.managed || role.color === CIA_COLOR) continue;
    await role.setColor(CIA_COLOR, 'C.I.A monochrome identity').then(() => recolored++)
      .catch(e => console.error('[dicored] role color failed', role.id, e.message));
  }
  return { renamed, recolored };
}
function install(client) {
  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand() || i.commandName !== 'dicored') return;
    if (!isAdmin(i)) return i.reply({ content: 'هذا الأمر مخصص للإدارة فقط.', ephemeral: true });
    await i.deferReply({ ephemeral: true });
    try {
      const r = await inspect(i.guild);
      if (i.options.getSubcommand() === 'preview') {
        const sample = r.changed.slice(0, 12).map(c => '• ' + c.name + ' ← ' + decoratedName(c)).join('\n');
        const e = new EmbedBuilder().setColor(CIA_COLOR).setTitle('NIGHT CITY | معاينة إعادة التصميم')
          .setDescription('القنوات والتصنيفات: ' + r.channels.length +
            '\nالأسماء التي ستتغير: ' + r.changed.length +
            '\nرتب C.I.A المكتشفة: ' + r.ciaRoles.length +
            '\nلون C.I.A: ' + CIA_COLOR + '\n\nنماذج:\n' + (sample || 'لا توجد أسماء تحتاج إلى تعديل.') +
            '\n\nلن يتم حذف أي قناة أو تصنيف، وستبقى الصلاحيات والرسائل كما هي.')
          .setFooter({ text: 'NIGHT CITY RP • SYSTEM PREVIEW' });
        return i.editReply({ embeds: [e] });
      }
      const out = await apply(i.guild, r);
      const e = new EmbedBuilder().setColor(CIA_COLOR).setTitle('NIGHT CITY | اكتمل تطبيق التنسيق')
        .setDescription('تمت إعادة تسمية ' + out.renamed + ' قناة/تصنيف.' +
          '\nتم توحيد لون ' + out.recolored + ' رتبة C.I.A إلى ' + CIA_COLOR +
          '\n\nلم تُحذف أي قناة أو تصنيف، ولم تتغير الصلاحيات.')
        .setFooter({ text: 'NIGHT CITY RP • SYSTEM' });
      return i.editReply({ embeds: [e] });
    } catch (e) {
      console.error('[dicored] command failed:', e);
      return i.editReply({ content: 'تعذر تنفيذ الأمر: ' + e.message });
    }
  });
}
const Client = require('discord.js').Client;
if (!Client.prototype.__nightCityDesignHooked) {
  const originalLogin = Client.prototype.login;
  Client.prototype.login = function (...args) {
    if (!this.__nightCityDesignInstalled) {
      this.__nightCityDesignInstalled = true;
      install(this);
      this.once('ready', async () => {
        const data = command().toJSON();
        for (const g of this.guilds.cache.values()) {
          try {
            const existing = await g.commands.fetch();
            const found = existing.find(c => c.name === data.name);
            if (found) await g.commands.edit(found.id, data);
            else await g.commands.create(data);
          } catch (e) { console.error('[dicored] registration failed:', g.id, e); }
        }
      });
    }
    return originalLogin.apply(this, args);
  };
  Client.prototype.__nightCityDesignHooked = true;
}
