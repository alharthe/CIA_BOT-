const { Client, SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

function normalize(value) {
  return String(value || '')
    .replace(/[\\u{1D5D4}-\\u{1D5ED}]/gu, c => String.fromCharCode(c.codePointAt(0) - 0x1D5D4 + 65))
    .replace(/[\\u{1D5EE}-\\u{1D607}]/gu, c => String.fromCharCode(c.codePointAt(0) - 0x1D5EE + 97))
    .normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').toUpperCase();
}
function key(value) { return normalize(value).replace(/[^A-Z0-9\\u0600-\\u06FF]/g, ''); }
function roleType(name) {
  const n = key(name);
  if (/NOTACTIVATED|UNACTIVATED|INACTIVE|PENDING|UNDERREVIEW|غيرمفعل|غيرمفعّل/.test(n)) return 'pending';
  if (/POLICE|OFFICER|RECRUIT|وزارةالداخلية|الشرطة/.test(n)) return 'police';
  if (/CIA|INTELLIGENCE|AGENT|TRAINEE/.test(n)) return 'cia';
  if (/GANG|BROWN|PURPLE|MAFIA|عصابة|العصابات/.test(n)) return 'gang';
  if (/ADMINISTRATION|OWNER|FOUNDER|COOWNER|DIRECTOR|ADMINISTRATOR|SENIORADMIN|ADMIN|المؤسس|المالك|الادارة|الإدارة|اداري|إداري/.test(n)) return 'admin';
  return null;
}
function categoryType(name) {
  const n = key(name);
  if (/ACTIVATION|التفعيل/.test(n)) return 'activation';
  if (/CIA|INTELLIGENCE|الاستخبارات/.test(n)) return 'cia';
  if (/POLICE|وزارةالداخلية|الشرطة/.test(n)) return 'police';
  if (/GANG|BROWN|PURPLE|MAFIA|العصابات/.test(n)) return 'gang';
  return null;
}
const sessions = new Map();
const sessionKey = i => i.guildId + ':' + i.user.id;

function makeCommand() {
  return new SlashCommandBuilder().setName('nc-access')
    .setDescription('مراجعة خصوصية قطاعات NIGHT CITY قبل تطبيقها')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(s => s.setName('apply').setDescription('معاينة التغييرات ثم تأكيدها بزر مستقل'));
}

async function buildPlan(guild) {
  await Promise.all([guild.roles.fetch(), guild.channels.fetch()]);
  const me = guild.members.me || await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles) || !me.permissions.has(PermissionFlagsBits.ManageChannels)) {
    throw new Error('البوت يحتاج Manage Roles وManage Channels.');
  }
  const roles = [...guild.roles.cache.values()].filter(r => r.id !== guild.id && !r.managed);
  const groups = { admin: [], pending: [], police: [], cia: [], gang: [] };
  for (const role of roles) {
    const type = roleType(role.name);
    if (type && groups[type]) groups[type].push(role);
  }
  const categories = [...guild.channels.cache.values()]
    .filter(c => c.type === ChannelType.GuildCategory)
    .map(category => ({ category, type: categoryType(category.name) }))
    .filter(x => x.type);
  if (!categories.length) {
    throw new Error('لم أجد أقساماً معروفة. سمّ الأقسام Activation أو C.I.A أو Police أو Gangs ثم أعد المعاينة.');
  }
  const botRoleTop = me.roles.highest.position;
  const manageableAdminRoles = groups.admin.filter(role => role.position < botRoleTop);
  if (!manageableAdminRoles.length) {
    throw new Error('لم أتعرف على رتبة إدارة يمكن للبوت إدارتها. تأكد أن رتبة البوت أعلى من رتبة الإدارة، وأن اسم رتبة الإدارة واضح.');
  }
  for (const { category, type } of categories) {
    const required = type === 'activation' ? groups.pending : groups[type];
    if (!required?.some(role => role.position < botRoleTop)) {
      throw new Error('لم أجد رتبة مناسبة وقابلة للتعديل لقسم «' + category.name + '». لم يتم تطبيق أي تغيير.');
    }
  }
  const plan = [];
  for (const { category, type } of categories) {
    let allowed = [...manageableAdminRoles];
    if (type === 'activation') allowed.push(...groups.pending.filter(role => role.position < botRoleTop));
    if (type === 'police') allowed.push(...groups.police.filter(role => role.position < botRoleTop));
    if (type === 'cia') allowed.push(...groups.cia.filter(role => role.position < botRoleTop));
    if (type === 'gang') allowed.push(...groups.gang.filter(role => role.position < botRoleTop));
    allowed = [...new Map(allowed.map(role => [role.id, role])).values()];
    const channels = [category, ...guild.channels.cache.values()].filter((channel, index) =>
      index === 0 ? channel.id === category.id : channel.parentId === category.id && channel.type !== ChannelType.GuildCategory
    );
    for (const channel of channels) {
      plan.push({ channelId: channel.id, channelName: channel.name, type, allowedRoleIds: allowed.map(role => role.id) });
    }
  }
  return { groups, categories: categories.length, plan, meRoleTop: botRoleTop };
}

async function applyPlan(guild, plan) {
  await guild.roles.fetch();
  await guild.channels.fetch();
  const me = guild.members.me || await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageChannels) || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    throw new Error('يجب أن يحتفظ البوت بصلاحيتي Manage Channels وManage Roles حتى لحظة التطبيق.');
  }
  // Revalidate every target before the first write so a changed hierarchy cannot partially lock a sector.
  for (const item of plan) {
    const channel = guild.channels.cache.get(item.channelId);
    if (!channel?.permissionOverwrites) throw new Error('تغيرت القنوات بعد المعاينة. أعد تشغيل /nc-access.');
    for (const roleId of item.allowedRoleIds) {
      const role = guild.roles.cache.get(roleId);
      if (!role || role.managed || role.position >= me.roles.highest.position) {
        throw new Error('تغير تسلسل الرتب بعد المعاينة. لم يتم تطبيق أي تغيير؛ أعد تشغيل /nc-access.');
      }
    }
  }
  let changed = 0;
  let skipped = 0;
  for (const item of plan) {
    const channel = await guild.channels.fetch(item.channelId).catch(() => null);
    if (!channel?.permissionOverwrites) { skipped++; continue; }

    // Edit only ViewChannel for @everyone and approved sector roles.
    // Existing member overrides and every unrelated permission bit remain untouched.
    try {
      await channel.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: false }, {
        reason: 'NIGHT CITY: apply reviewed sector visibility without replacing existing overwrites'
      });
      changed++;
    } catch (error) {
      skipped++;
      console.error('[nc-access] everyone overwrite failed', channel.id, error.message);
    }

    for (const roleId of item.allowedRoleIds) {
      const role = await guild.roles.fetch(roleId).catch(() => null);
      if (!role || role.managed || role.position >= me.roles.highest.position) { skipped++; continue; }
      try {
        await channel.permissionOverwrites.edit(role, { ViewChannel: true, ReadMessageHistory: true }, {
          reason: 'NIGHT CITY: grant reviewed sector visibility without replacing existing overwrites'
        });
        changed++;
      } catch (error) {
        skipped++;
        console.error('[nc-access] role overwrite failed', { channelId: channel.id, roleId, message: error.message });
      }
    }
  }
  return { changed, skipped };
}

function previewEmbed(planData) {
  const { groups, categories, plan } = planData;
  return new EmbedBuilder()
    .setColor('#C9A227')
    .setTitle('NIGHT CITY // ACCESS REVIEW')
    .setDescription(
      '**معاينة فقط — لم يتم تعديل أي صلاحية بعد.**\\n\\n' +
      'الأقسام المطابقة: **' + categories + '**\\n' +
      'القنوات التي ستراجع: **' + plan.length + '**\\n' +
      'رتب الإدارة المكتشفة: **' + groups.admin.length + '**\\n' +
      'رتب غير المفعّلين: **' + groups.pending.length + '**\\n' +
      'رتب الشرطة: **' + groups.police.length + '**\\n' +
      'رتب C.I.A: **' + groups.cia.length + '**\\n' +
      'رتب العصابات: **' + groups.gang.length + '**\\n\\n' +
      '**الحماية المضافة:** تعديل View Channel فقط؛ وإبقاء بقية الصلاحيات والاستثناءات الموجودة كما هي.\\n' +
      '**لن يتم:** إنشاء رتب، تغيير ألوان أو صلاحيات الرتب، إعادة ترتيبها، أو حذف قنوات أو رتب.'
    )
    .setFooter({ text: 'NIGHT CITY RP • SAFE PERMISSION REVIEW' });
}

function install(client) {
  client.on('interactionCreate', async i => {
    if (!i.guild) return;
    if (i.isChatInputCommand() && i.commandName === 'nc-access') {
      if (!i.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        return i.reply({ content: 'هذا الأمر للإدارة فقط.', ephemeral: true });
      }
      await i.deferReply({ ephemeral: true });
      try {
        const planData = await buildPlan(i.guild);
        sessions.set(sessionKey(i), { plan: planData.plan, createdAt: Date.now() });
        const confirm = new ButtonBuilder()
          .setCustomId('nc_access_confirm')
          .setLabel('تأكيد تطبيق إعدادات المشاهدة')
          .setStyle(ButtonStyle.Success);
        const cancel = new ButtonBuilder()
          .setCustomId('nc_access_cancel')
          .setLabel('إلغاء')
          .setStyle(ButtonStyle.Secondary);
        return i.editReply({ embeds: [previewEmbed(planData)], components: [new ActionRowBuilder().addComponents(confirm, cancel)] });
      } catch (error) {
        console.error('[nc-access] preview failed:', error);
        return i.editReply({ content: 'تعذرت المعاينة: ' + error.message });
      }
    }
    if (!i.isButton() || !['nc_access_confirm', 'nc_access_cancel'].includes(i.customId)) return;
    if (!i.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return i.reply({ content: 'هذا الإجراء للإدارة فقط.', ephemeral: true });
    }
    const key = sessionKey(i);
    const session = sessions.get(key);
    if (!session || Date.now() - session.createdAt > 5 * 60 * 1000) {
      sessions.delete(key);
      return i.reply({ content: 'انتهت المعاينة. شغّل /nc-access من جديد.', ephemeral: true });
    }
    if (i.customId === 'nc_access_cancel') {
      sessions.delete(key);
      return i.update({ content: 'تم إلغاء المعاينة. لم تتغير أي صلاحية.', embeds: [], components: [] });
    }
    await i.deferUpdate();
    try {
      const result = await applyPlan(i.guild, session.plan);
      sessions.delete(key);
      return i.editReply({
        embeds: [new EmbedBuilder().setColor('#C9A227').setTitle('NIGHT CITY // ACCESS RESULT')
          .setDescription('اكتملت مراجعة إعدادات المشاهدة.\\n**التعديلات المنفذة:** ' + result.changed +
            '\\n**الحالات التي تم تجاوزها:** ' + result.skipped +
            '\\n\\nلم يتم حذف أي قناة أو رتبة، ولم تتغير ألوان الرتب أو صلاحياتها أو ترتيبها.')],
        components: []
      });
    } catch (error) {
      console.error('[nc-access] apply failed:', error);
      return i.editReply({ content: 'تعذر تطبيق الإعدادات: ' + error.message, embeds: [], components: [] });
    }
  });
}

if (!Client.prototype.__ncAccessHooked) {
  const originalLogin = Client.prototype.login;
  Client.prototype.login = function(...args) {
    if (!this.__ncAccessInstalled) {
      this.__ncAccessInstalled = true;
      install(this);
      this.once('ready', async () => {
        for (const guild of this.guilds.cache.values()) {
          try {
            const data = makeCommand().toJSON();
            const existing = await guild.commands.fetch();
            const found = existing.find(c => c.name === data.name);
            if (found) await guild.commands.edit(found.id, data);
            else await guild.commands.create(data);
          } catch (error) {
            console.error('[nc-access] command registration failed:', guild.id, error.message);
          }
        }
      });
    }
    return originalLogin.apply(this, args);
  };
  Client.prototype.__ncAccessHooked = true;
}
