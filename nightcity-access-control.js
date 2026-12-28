const { Client, SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder } = require('discord.js');

function normalize(value) {
  return String(value || '').replace(/[\u{1D5D4}-\u{1D5ED}]/gu, c => String.fromCharCode(c.codePointAt(0) - 0x1D5D4 + 65))
    .replace(/[\u{1D5EE}-\u{1D607}]/gu, c => String.fromCharCode(c.codePointAt(0) - 0x1D5EE + 97))
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}
function key(value) { return normalize(value).replace(/[^A-Z0-9\u0600-\u06FF]/g, ''); }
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
function isPendingRole(role) { return roleType(role.name) === 'pending'; }
function makeCommand() {
  return new SlashCommandBuilder().setName('nc-access')
    .setDescription('تطبيق خصوصية قطاعات NIGHT CITY وصلاحيات المشاهدة')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(s => s.setName('apply').setDescription('ترتيب الرتب والصلاحيات وإخفاء القطاعات عن غير المختصين'));
}
async function applyAccess(guild) {
  await guild.roles.fetch();
  await guild.channels.fetch();
  const me = guild.members.me || await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles) || !me.permissions.has(PermissionFlagsBits.ManageChannels))
    throw new Error('البوت يحتاج Manage Roles وManage Channels.');
  const roles = [...guild.roles.cache.values()].filter(r => r.id !== guild.id && !r.managed);
  const groups = { admin: [], pending: [], police: [], cia: [], gang: [] };
  for (const role of roles) {
    const type = roleType(role.name);
    if (type && groups[type]) groups[type].push(role);
  }
  if (!groups.pending.length) {
    const created = await guild.roles.create({ name: '『✦・𝗡𝗢𝗧 𝗔𝗖𝗧𝗜𝗩𝗔𝗧𝗘𝗗・✦』', color: '#777777', permissions: [], hoist: true, reason: 'NIGHT CITY activation access role' });
    groups.pending.push(created);
  }
  // Give administration every Discord permission except Administrator and ManageMessages.
  // Administrator would bypass the requested ManageMessages exclusion.
  const adminPermissionBits = Object.entries(PermissionFlagsBits)
    .filter(([name]) => name !== 'Administrator' && name !== 'ManageMessages')
    .reduce((bits, [, value]) => bits | value, 0n);
  let adminRolesUpdated = 0;
  for (const role of groups.admin) {
    if (!role.editable) continue;
    try {
      await role.setPermissions(adminPermissionBits, 'NIGHT CITY administration permissions excluding Manage Messages');
      adminRolesUpdated++;
    } catch (error) {
      console.error('[nc-access] administration permissions failed', role.name, error.message);
    }
  }
  const categories = [...guild.channels.cache.values()].filter(c => c.type === ChannelType.GuildCategory).sort((a,b) => a.rawPosition - b.rawPosition);
  if (categories.length < 2) throw new Error('يلزم وجود قسمين على الأقل في أعلى قائمة الأقسام.');
  const firstTwo = categories.slice(0, 2);
  const activation = categories.find(c => categoryType(c.name) === 'activation');
  if (!activation) throw new Error('لم أجد قسم التفعيل. سمّ القسم Activation أو التفعيل ثم أعد الأمر.');
  const managedCategories = categories.filter(c => ['activation','cia','police','gang'].includes(categoryType(c.name)) || firstTwo.some(x => x.id === c.id));
  const everyoneId = guild.roles.everyone.id;
  const allowPerms = { ViewChannel: true, ReadMessageHistory: true, SendMessages: true, Connect: true, Speak: true };
  let updated = 0;
  for (const category of managedCategories) {
    const type = categoryType(category.name);
    const allowed = new Map();
    const add = list => list.forEach(role => allowed.set(role.id, role));
    add(groups.admin);
    if (firstTwo.some(x => x.id === category.id) || type === 'activation') add(groups.pending);
    if (type === 'police') add(groups.police);
    if (type === 'cia') add(groups.cia);
    if (type === 'gang') add(groups.gang);
    const overwrites = [
      { id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] },
      ...[...allowed.values()].map(role => ({ id: role.id, allow: Object.entries(allowPerms).filter(([k]) => k !== 'Connect' && k !== 'Speak').map(([k]) => PermissionFlagsBits[k]) }))
    ];
    for (const role of groups.admin) {
      if (!allowed.has(role.id)) overwrites.push({ id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages] });
    }
    await category.permissionOverwrites.set(overwrites, 'NIGHT CITY sector privacy and role access');
    updated++;
    const children = [...guild.channels.cache.values()].filter(c => c.parentId === category.id && c.type !== ChannelType.GuildCategory);
    for (const channel of children) {
      await channel.permissionOverwrites.set(overwrites, 'NIGHT CITY sector privacy and role access');
      updated++;
    }
  }
  // Highest ranks first: Discord's larger position value is visually higher.
  const rankGroups = [
    ['OWNER','FOUNDER','CO-OWNER','DIRECTOR','DEPUTY DIRECTOR','ADMINISTRATOR','SENIOR ADMIN','ADMIN'],
    ['HEAD OF RESPONSIBILITIES','RESPONSIBILITIES MANAGER','SUPERVISOR','SECTION MANAGER'],
    ['C.I.A COMMANDER','C.I.A DEPUTY COMMANDER','C.I.A HIGH COMMAND','C.I.A DIRECTOR'],
    ['C.I.A','SENIOR AGENT','SPECIAL AGENT','AGENT','TRAINEE'],
    ['POLICE CHIEF','DEPUTY CHIEF','POLICE COMMANDER','POLICE SUPERVISOR'],
    ['POLICE','SENIOR OFFICER','OFFICER','RECRUIT'],
    ['BROWN GANG LEADER','BROWN GANG MEMBER'],
    ['PURPLE GANG LEADER','PURPLE GANG MEMBER'],
    ['ON DUTY','OFF DUTY','ON LEAVE','SUSPENDED','UNDER REVIEW'],
    ['BOT']
  ];
  const ordered = [];
  for (const group of rankGroups) {
    for (const label of group) {
      const found = roles.find(r => key(r.name).includes(key(label)));
      if (found && found.editable && !ordered.some(x => x.id === found.id)) ordered.push(found);
    }
  }
  const botTop = me.roles.highest.position;
  let moved = 0;
  for (let i = 0; i < ordered.length; i++) {
    const role = ordered[i];
    const target = botTop - 1 - i;
    if (target < 1 || role.position === target) continue;
    try { await role.setPosition(target, { reason: 'NIGHT CITY strongest roles above weakest roles' }); moved++; }
    catch (e) { console.error('[nc-access] role order skipped', role.name, e.message); }
  }
  return { categories: managedCategories.length, channels: updated, moved, pending: groups.pending.length, police: groups.police.length, cia: groups.cia.length, gangs: groups.gang.length, adminRolesUpdated };
}
function install(client) {
  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand() || i.commandName !== 'nc-access') return;
    if (!i.memberPermissions?.has(PermissionFlagsBits.Administrator)) return i.reply({ content: 'هذا الأمر للإدارة فقط.', ephemeral: true });
    await i.deferReply({ ephemeral: true });
    try {
      const result = await applyAccess(i.guild);
      const embed = new EmbedBuilder().setColor('#171717').setTitle('NIGHT CITY // ACCESS CONTROL')
        .setDescription('تم تطبيق إعدادات الخصوصية على ' + result.categories + ' قسم و' + result.channels + ' قناة.\n' +
          'الرتب غير المفعّلة: ' + result.pending + '\nرتب الشرطة: ' + result.police + '\nرتب C.I.A: ' + result.cia +
          '\nرتب العصابات: ' + result.gangs + '\nرتب الإدارة التي تم تحديث صلاحياتها: ' + result.adminRolesUpdated + '\nالرتب التي أُعيد ترتيبها: ' + result.moved +
          '\n\nغير المفعّل يرى أول قسمين وقسم التفعيل فقط. الشرطة وC.I.A والعصابات ترى أقسامها فقط. الإدارة العليا تحتفظ بالوصول الإداري.\n' +
          'ملاحظة: أول قسمين هما أول قسمين ظاهرين أعلى قائمة الأقسام في Discord.')
        .setFooter({ text: 'NIGHT CITY RP • SECURITY' });
      return i.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('[nc-access] failed:', error);
      return i.editReply({ content: 'تعذر تطبيق الصلاحيات: ' + error.message });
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
          } catch (error) { console.error('[nc-access] command registration failed:', guild.id, error.message); }
        }
      });
    }
    return originalLogin.apply(this, args);
  };
  Client.prototype.__ncAccessHooked = true;
}
