const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const CIA_COLOR = '#212121';
const NIGHT = '𝗡𝗜𝗚𝗛𝗧 𝗖𝗜𝗧𝗬';
const CATEGORY_NAMES = {
  'المعلومات': 'INFORMATION', 'المعلومات العامة': 'INFORMATION', 'الإعلانات': 'ANNOUNCEMENTS',
  'الترحيب': 'WELCOME', 'القوانين': 'RULES', 'القوانين العامة': 'GENERAL RULES',
  'التفعيل': 'ACTIVATION', 'الدعم': 'SUPPORT', 'الشكاوى': 'COMPLAINTS',
  'الدعم والشكاوى': 'SUPPORT & COMPLAINTS', 'الإدارة': 'ADMINISTRATION',
  'الإدارة العليا': 'EXECUTIVE MANAGEMENT', 'القيادة': 'LEADERSHIP',
  'الموظفين': 'STAFF', 'القطاعات': 'SECTORS', 'الرحلات': 'OPERATIONS',
  'التقارير': 'REPORTS', 'البروتوكولات': 'PROTOCOLS',
  'وزارة الداخلية': 'MINISTRY OF INTERIOR', 'العصابات': 'GANGS',
  'المستشفى': 'HOSPITAL', 'المركبات': 'VEHICLES', 'الهوية': 'IDENTIFICATION',
  'الوثائق الرسمية': 'OFFICIAL DOCUMENTS', 'المالية': 'FINANCE', 'البنك': 'BANKING',
  'المستودعات': 'WAREHOUSE', 'القنوات الصوتية': 'VOICE CHANNELS',
  'الرومات الصوتية': 'VOICE CHANNELS', 'السجلات': 'LOGS', 'الأرشيف': 'ARCHIVES'
};
const CHANNEL_NAMES = {
  'announcements': 'الإعلانات', 'announcement': 'الإعلانات',
  'welcome': 'الترحيب بأعضاء NIGHT CITY', 'rules': 'القوانين العامة',
  'general': 'الدردشة العامة', 'chat': 'الدردشة العامة', 'news': 'أخبار المدينة',
  'updates': 'آخر التحديثات', 'staff-chat': 'دردشة الموظفين', 'staff': 'الموظفين',
  'reports': 'التقارير', 'applications': 'طلبات التوظيف', 'apply': 'التقديم على الوظائف',
  'support': 'الدعم الفني', 'complaints': 'الشكاوى', 'tickets': 'التذاكر',
  'activation': 'طلبات التفعيل', 'logs': 'سجل العمليات', 'protocols': 'البروتوكولات',
  'laws': 'القوانين', 'government': 'الجهات الحكومية', 'police': 'وزارة الداخلية',
  'cia': 'C.I.A', 'trips': 'الرحلات والتقارير', 'trip-reports': 'تقارير الرحلات',
  'voice': 'اجتماع صوتي', 'general-voice': 'الصالة الصوتية العامة',
  'media': 'الوسائط', 'images': 'الصور والمرفقات', 'suggestions': 'الاقتراحات',
  'polls': 'التصويتات', 'bot-commands': 'أوامر البوت', 'commands': 'أوامر البوت'
};
const CATEGORY_PREFIX = '╭━━〔';
const CATEGORY_SUFFIX = '〕━━╮';
const CHANNEL_FRAME = '『✦・';
const CHANNEL_END = '・✦』';

const ROLE_FRAME = '『✦・';
const ROLE_END = '・✦』';
const ROLE_PALETTE = ['#FF1744','#FF6D00','#FFAB00','#C6FF00','#76FF03','#00E676','#1DE9B6','#00E5FF','#00B0FF','#2979FF','#3D5AFE','#651FFF','#D500F9','#F50057','#FF4081','#FF9100','#AEEA00','#64DD17','#00BFA5','#00B8D4','#0091EA','#304FFE','#7C4DFF','#E040FB','#FF5252','#FFAB40','#EEFF41','#B2FF59','#69F0AE','#84FFFF','#80D8FF','#8C9EFF','#B388FF','#EA80FC','#FF80AB'];
function roleName(r) {
  const raw = clean(r.name).replace(/^『✦・|・✦』$/g, '').trim();
  const label = boldLatin(raw.toUpperCase());
  return ROLE_FRAME + Array.from(label).slice(0, 100 - ROLE_FRAME.length - ROLE_END.length).join('') + ROLE_END;
}

function normalLatin(value) {
  return Array.from(value, ch => {
    const cp = ch.codePointAt(0);
    return cp >= 0x1D5D4 && cp <= 0x1D5ED ? String.fromCharCode(cp - 0x1D5D4 + 65) : ch;
  }).join('');
}
function boldLatin(value) {
  return value.replace(/[A-Z]/g, ch => String.fromCodePoint(ch.charCodeAt(0) + 0x1D5D4 - 65));
}
function isAdmin(i) { return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator)); }
function isCiaRole(r) { return /\bC\.?I\.?A\b|cia|الاستخبارات/i.test(r.name || ''); }
function clean(n) {
  let value = String(n || '')
    .replace(/^╭━━〔|〕━━╮$/g, '')
    .replace(/^『✦・|・✦』$/g, '')
    .replace(/^(?:━━・|◖・|◖|・)/, '')
    .replace(/\s*・\s*(?:𝗡𝗜𝗚𝗛𝗧 𝗖𝗜𝗧𝗬|𝗡𝗖|NIGHT CITY|NC)$/i, '')
    .replace(/^[╭╮『』〔〕✦・\s]+|[╭╮『』〔〕✦・\s]+$/g, '')
    .trim();
  return normalLatin(value);
}
function categoryName(c) {
  const old = clean(c.name);
  const key = old.toLowerCase().replace(/[-_]/g, ' ');
  const mapped = CATEGORY_NAMES[old] || CATEGORY_NAMES[key];
  const fallback = 'NIGHT CITY ' + String(c.id || '').slice(-4);
  const english = (mapped || (/[ء-ي]/.test(old) ? fallback : old.replace(/[-_]/g, ' ')))
    .toUpperCase().replace(/[^A-Z0-9 &'\-]/g, '').trim().slice(0, 90) || fallback;
  return boldLatin(english);
}
function channelName(c) {
  const old = clean(c.name);
  const mapped = CHANNEL_NAMES[old.toLowerCase()] || CHANNEL_NAMES[old.toLowerCase().replace(/\s+/g, '-')];
  const arabic = mapped || (/[ء-ي]/.test(old) ? old : 'قناة ' + old.replace(/[-_]/g, ' '));
  const voice = [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(c.type);
  const prefix = (voice ? '◖' : '') + CHANNEL_FRAME;
  const suffix = CHANNEL_END;
  const fullBrand = ' ・' + NIGHT;
  const shortBrand = ' ・𝗡𝗖';
  const room = 100 - prefix.length - suffix.length - fullBrand.length;
  const brand = String(arabic).length <= room ? fullBrand : shortBrand;
  const maxLabel = 100 - prefix.length - suffix.length - brand.length;
  return prefix + Array.from(String(arabic)).slice(0, maxLabel).join('') + suffix + brand;
}
function decoratedName(c) {
  return c.type === ChannelType.GuildCategory ? CATEGORY_PREFIX + categoryName(c) + CATEGORY_SUFFIX : channelName(c);
}
function command(name = 'roles-nc') {
  return new SlashCommandBuilder().setName(name)
    .setDescription('تنسيق أقسام وقنوات NIGHT CITY')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(s => s.setName('preview').setDescription('معاينة التنسيق قبل تطبيقه'))
    .addSubcommand(s => s.setName('apply').setDescription('تطبيق أسماء الأقسام والقنوات الجديدة'));
}
async function inspect(g) {
  await g.channels.fetch(); await g.roles.fetch();
  const channels = [...g.channels.cache.values()].filter(c =>
    c.type === ChannelType.GuildCategory || c.isTextBased() ||
    [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(c.type));
  const roles = [...g.roles.cache.values()].filter(r => r.id !== g.id && !r.managed);
  const orderedRoles = roles.filter(r => !isCiaRole(r)).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const ciaRoles = roles.filter(isCiaRole);
  return { channels, changed: channels.filter(c => c.name !== decoratedName(c)), roles, orderedRoles, ciaRoles };
}
async function apply(g, r) {
  const me = g.members.me || await g.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) throw new Error('البوت يحتاج صلاحية Manage Channels.');
  if (r.roles.length && !me.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('البوت يحتاج صلاحية Manage Roles.');
  let renamed = 0, recolored = 0, decoratedRoles = 0;
  for (const c of r.changed) {
    await c.setName(decoratedName(c), 'NIGHT CITY Arabic channel and uppercase category naming')
      .then(() => renamed++).catch(e => console.error('[dicored] rename failed', c.id, e.message));
  }
  for (let index = 0; index < r.orderedRoles.length; index++) {
    const role = r.orderedRoles[index];
    const nextName = roleName(role);
    if (role.name !== nextName) await role.setName(nextName, 'NIGHT CITY decorative rank styling')
      .then(() => decoratedRoles++).catch(e => console.error('[dicored] role name failed', role.id, e.message));
    const nextColor = ROLE_PALETTE[index % ROLE_PALETTE.length];
    if (role.hexColor.toUpperCase() !== nextColor) await role.setColor(nextColor, 'NIGHT CITY vivid rank color palette')
      .then(() => recolored++).catch(e => console.error('[dicored] role color failed', role.id, e.message));
  }
  for (const role of r.ciaRoles) {
    const nextName = roleName(role);
    if (role.name !== nextName) await role.setName(nextName, 'C.I.A monochrome rank styling')
      .then(() => decoratedRoles++).catch(e => console.error('[dicored] CIA role name failed', role.id, e.message));
    if (role.hexColor.toUpperCase() !== CIA_COLOR) await role.setColor(CIA_COLOR, 'C.I.A monochrome identity')
      .then(() => recolored++).catch(e => console.error('[dicored] CIA role color failed', role.id, e.message));
  }
  return { renamed, recolored, decoratedRoles };
}
function install(client) {
  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand() || !['roles-nc', 'dicored'].includes(i.commandName)) return;
    if (!isAdmin(i)) return i.reply({ content: 'هذا الأمر مخصص للإدارة فقط.', ephemeral: true });
    await i.deferReply({ ephemeral: true });
    try {
      const r = await inspect(i.guild);
      if (i.options.getSubcommand() === 'preview') {
        const sample = r.changed.slice(0, 18).map(c => '• ' + c.name + ' ← ' + decoratedName(c)).join('\n');
        const e = new EmbedBuilder().setColor(CIA_COLOR).setTitle('NIGHT CITY | معاينة التنسيق')
          .setDescription('الأقسام: إنجليزية كبيرة مزخرفة وبأحرف كبيرة.\nالقنوات: بزخرفة عربية بارزة وإطار كبير، وتنتهي بعبارة ' + NIGHT +
            '.\n\nإجمالي القنوات والأقسام: ' + r.channels.length +
            '\nالأسماء التي ستتغير: ' + r.changed.length + '\nرتب C.I.A المكتشفة: ' + r.ciaRoles.length +
            '\n\nنماذج:\n' + (sample || 'الأسماء منسقة بالفعل.') +
            '\n\nلن يتم حذف أي قناة أو قسم، وستبقى الصلاحيات والرسائل كما هي.')
          .setFooter({ text: 'NIGHT CITY RP • DESIGN PREVIEW' });
        return i.editReply({ embeds: [e] });
      }
      const out = await apply(i.guild, r);
      const e = new EmbedBuilder().setColor(CIA_COLOR).setTitle('NIGHT CITY | تم تطبيق التنسيق')
        .setDescription('تمت إعادة تسمية ' + out.renamed + ' قناة/قسم.\nتم توحيد لون ' + out.recolored +
          ' رتبة C.I.A إلى ' + CIA_COLOR + '\n\nالأقسام بالإنجليزية العريضة المزخرفة، والقنوات بالعربية بإطارات زخرفية مع ' +
          NIGHT + ' في نهاية الاسم.\nلم يتم حذف أي قناة أو قسم.')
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
        const definitions = [command('roles-nc').toJSON(), command('dicored').toJSON()];
        for (const g of this.guilds.cache.values()) {
          try {
            const existing = await g.commands.fetch();
            for (const data of definitions) {
              const found = existing.find(c => c.name === data.name);
              if (found) await g.commands.edit(found.id, data);
              else await g.commands.create(data);
            }
          } catch (e) { console.error('[roles-nc] registration failed:', g.id, e); }
        }
      });
    }
    return originalLogin.apply(this, args);
  };
  Client.prototype.__nightCityDesignHooked = true;
}
