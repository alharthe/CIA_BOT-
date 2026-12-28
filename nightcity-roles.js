const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');

const ROLE_FRAME = '『✦・';
const ROLE_END = '・✦』';
const ROLE_GROUPS = [
  { title: 'ADMINISTRATION', color: '#D4AF37', roles: [
    'OWNER', 'FOUNDER', 'CO-OWNER', 'PRESIDENT', 'VICE PRESIDENT',
    'CHAIRMAN', 'DEPUTY CHAIRMAN', 'BOARD CHAIRMAN', 'BOARD MEMBER',
    'DIRECTOR GENERAL', 'DEPUTY DIRECTOR GENERAL', 'CHIEF EXECUTIVE OFFICER',
    'DEPUTY CHIEF EXECUTIVE OFFICER', 'EXECUTIVE DIRECTOR', 'DEPUTY EXECUTIVE DIRECTOR',
    'GENERAL DIRECTOR', 'DEPUTY GENERAL DIRECTOR', 'OPERATIONS DIRECTOR',
    'ADMINISTRATIVE DIRECTOR', 'DIRECTOR', 'DEPUTY DIRECTOR', 'ASSISTANT DIRECTOR',
    'DEPARTMENT DIRECTOR', 'GENERAL MANAGER', 'DEPUTY GENERAL MANAGER',
    'ASSISTANT GENERAL MANAGER', 'HIGH ADMINISTRATION', 'SENIOR ADMINISTRATOR',
    'EXECUTIVE ADMINISTRATOR', 'ADMINISTRATOR', 'SENIOR ADMIN', 'ADMIN',
    'SENIOR MANAGEMENT', 'MANAGEMENT', 'GENERAL SUPERVISOR', 'SUPERVISOR',
    'ASSISTANT SUPERVISOR', 'ADMINISTRATIVE ASSISTANT'
  ]},
  { title: 'RESPONSIBILITIES', color: '#B8860B', roles: [
    'HEAD OF RESPONSIBILITIES', 'DEPUTY HEAD OF RESPONSIBILITIES',
    'RESPONSIBILITIES DIRECTOR', 'RESPONSIBILITIES MANAGER',
    'SENIOR SUPERVISOR', 'SUPERVISOR', 'GENERAL SUPERVISOR',
    'SECTION MANAGER', 'ASSISTANT MANAGER', 'TEAM LEADER'
  ]},
  { title: 'C.I.A LEADERSHIP', color: '#6B1025', roles: [
    'P-1', 'P-2', 'P-3', 'C.I.A PRESIDENT', 'C.I.A VICE PRESIDENT',
    'C.I.A DIRECTOR', 'C.I.A DEPUTY DIRECTOR', 'C.I.A ASSISTANT DIRECTOR',
    'C.I.A COMMANDER', 'C.I.A DEPUTY COMMANDER'
  ]},
  { title: 'C.I.A MANAGEMENT', color: '#080808', roles: [
    'MANAGEMENT', 'M-1', 'M-2', 'M-3', 'SENIOR MANAGER',
    'DEPUTY MANAGER', 'UNIT MANAGER', 'SECTION MANAGER',
    'OPERATIONS MANAGER', 'INTELLIGENCE MANAGER'
  ]},
  { title: 'C.I.A OFFICERS', color: '#080808', roles: [
    'O-1', 'O-2', 'O-3', 'CHIEF OFFICER', 'DEPUTY CHIEF OFFICER',
    'SENIOR OFFICER', 'SPECIAL OFFICER', 'FIELD OFFICER',
    'INTELLIGENCE OFFICER', 'OPERATIONS OFFICER', 'OFFICER'
  ]},
  { title: 'C.I.A PERSONNEL', color: '#080808', roles: [
    'A-1', 'A-2', 'A-3', 'SENIOR AGENT', 'SPECIAL AGENT',
    'FIELD AGENT', 'INTELLIGENCE AGENT', 'OPERATIVE',
    'AGENT', 'JUNIOR AGENT', 'TRAINEE'
  ]},
  { title: 'C.I.A INVESTIGATIONS', color: '#080808', roles: [
    'I-1', 'I-2', 'I-3', 'CHIEF INVESTIGATOR',
    'DEPUTY CHIEF INVESTIGATOR', 'SENIOR INVESTIGATOR',
    'SPECIAL INVESTIGATOR', 'FIELD INVESTIGATOR',
    'INTELLIGENCE ANALYST', 'INVESTIGATOR', 'INVESTIGATION TRAINEE'
  ]},
  { title: 'دورة الضباط', color: '#080808', roles: [
    'متدرب دورة الضباط', 'خريج دورة الضباط'
  ]},
  { title: 'دورة الأفراد', color: '#080808', roles: [
    'متدرب دورة الأفراد', 'خريج دورة الأفراد'
  ]},
  { title: 'POLICE LEADERSHIP', color: '#168BFF', roles: [
    'مدير الشرطة', 'نائب مدير الشرطة', 'مساعد مدير الشرطة',
    'قائد الشرطة', 'نائب قائد الشرطة', 'رئيس الضباط',
    'نائب رئيس الضباط', 'مشرف الشرطة'
  ]},
  { title: 'POLICE DEPARTMENT', color: '#101B3D', roles: [
    'ضابط أول', 'ضابط', 'رقيب أول', 'رقيب', 'وكيل رقيب',
    'عريف', 'جندي أول', 'جندي', 'متدرب الشرطة'
  ]},
  { title: 'MAFIA', color: '#3B2020', roles: [
    'MAFIA BOSS', 'MAFIA UNDERBOSS', 'MAFIA CONSIGLIERE',
    'MAFIA CAPTAIN', 'MAFIA MEMBER'
  ]},
  { title: 'GANGS • BROWN', color: '#6B3F24', roles: [
    'BROWN GANG LEADER', 'BROWN GANG UNDERBOSS',
    'BROWN GANG CAPTAIN', 'BROWN GANG MEMBER', 'BROWN GANG RECRUIT'
  ]},
  { title: 'GANGS • PURPLE', color: '#5B2C83', roles: [
    'PURPLE GANG LEADER', 'PURPLE GANG UNDERBOSS',
    'PURPLE GANG CAPTAIN', 'PURPLE GANG MEMBER', 'PURPLE GANG RECRUIT'
  ]},
  { title: 'GANGS • THIRD', color: '#7A2020', roles: [
    'THIRD GANG LEADER', 'THIRD GANG UNDERBOSS',
    'THIRD GANG CAPTAIN', 'THIRD GANG MEMBER', 'THIRD GANG RECRUIT'
  ]},
  { title: 'ADMINISTRATIVE STATUS', color: '#858585', roles: [
    'غير مفعّل', 'مفعّل', 'على رأس العمل', 'خارج الدوام',
    'إجازة', 'إيقاف', 'تحت المراجعة', 'تحت التحقيق',
    'مفصول', 'مستقيل'
  ]},
  { title: 'BOTS', color: '#3B0000', roles: [
    'BOT', 'SYSTEM BOT', 'MANAGEMENT BOT', 'SECURITY BOT'
  ]}
];

function boldLatin(value) {
  return value.replace(/[A-Z]/g, ch => String.fromCodePoint(ch.charCodeAt(0) + 0x1D5D4 - 65));
}
function styledName(value) {
  const text = boldLatin(String(value).toUpperCase());
  return ROLE_FRAME + Array.from(text).slice(0, 100 - ROLE_FRAME.length - ROLE_END.length).join('') + ROLE_END;
}
function isAdmin(i) {
  return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator));
}
function command() {
  return new SlashCommandBuilder().setName('server-roles')
    .setDescription('رتب السيرفر المتكاملة - إنشاء وترتيب وتلوين جميع الرتب')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(s => s.setName('preview').setDescription('معاينة الرتب الجديدة قبل الحذف والإنشاء'))
    .addSubcommand(s => s.setName('rebuild').setDescription('حذف الرتب القديمة وإنشاء نظام الرتب الجديد'));
}
function getOldRoles(guild, me) {
  return [...guild.roles.cache.values()]
    .filter(role => role.id !== guild.id && !role.managed && role.editable && role.position < me.roles.highest.position)
    .sort((a, b) => a.position - b.position);
}
async function rebuildRoles(guild) {
  await guild.roles.fetch();
  const me = guild.members.me || await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('البوت يحتاج صلاحية Manage Roles.');
  const oldRoles = getOldRoles(guild, me);
  let deleted = 0, deleteFailed = 0, created = 0, createFailed = 0;
  for (const role of oldRoles) {
    try {
      await role.delete('NIGHT CITY complete role system rebuild');
      deleted++;
    } catch (error) {
      deleteFailed++;
      console.error('[roles-nc] delete failed', role.id, error.message);
    }
  }
  const createdRoles = [];
  const definitions = ROLE_GROUPS.flatMap(group => [
    { name: group.title, color: group.color, isHeader: true },
    ...group.roles.map(name => ({ name, color: group.color, isHeader: false }))
  ]);
  for (const item of [...definitions].reverse()) {
    try {
      const role = await guild.roles.create({
        name: styledName(item.name),
        colors: { primaryColor: Number.parseInt(item.color.replace('#', ''), 16) },
        permissions: [],
        hoist: item.isHeader,
        mentionable: false,
        reason: 'NIGHT CITY new decorated role hierarchy'
      });
      createdRoles.push(role);
      created++;
    } catch (error) {
      createFailed++;
      console.error('[roles-nc] create failed', item.name, error.message);
    }
  }
  try {
    const refreshedMe = guild.members.me || await guild.members.fetchMe();
    const strongestFirst = [...createdRoles].reverse()
      .filter(role => role.editable && role.position < refreshedMe.roles.highest.position);
    const highestAllowed = refreshedMe.roles.highest.position - 1;
    if (strongestFirst.length > highestAllowed) {
      throw new Error('عدد الرتب الجديدة يتجاوز المواقع المتاحة أسفل رتبة البوت.');
    }
    const applyAndCheck = async (ordered) => {
      const top = refreshedMe.roles.highest.position - 1;
      const positions = ordered.map((role, index) => ({
        role: role.id,
        position: top - index
      }));
      await guild.roles.setPositions(positions);
      await guild.roles.fetch();
      const actual = ordered.map(role => guild.roles.cache.get(role.id)).filter(Boolean);
      return actual.length === ordered.length && actual.every((role, index) =>
        index === 0 || actual[index - 1].position > role.position
      );
    };
    let correct = await applyAndCheck(strongestFirst);
    if (!correct) {
      console.warn('[roles-nc] first hierarchy pass was inverted; applying reverse order');
      correct = await applyAndCheck([...strongestFirst].reverse());
    }
    if (!correct) throw new Error('فشل التحقق من ترتيب الرتب بعد محاولتي التصحيح.');
    console.log('[roles-nc] hierarchy order verified; strongest role is above weakest role');
  }
  } catch (error) {
    console.error('[roles-nc] reorder failed', error.message);
  }
  return { deleted, deleteFailed, created, createFailed };
}
function install(client) {
  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand() || i.commandName !== 'server-roles') return;
    if (!isAdmin(i)) return i.reply({ content: 'هذا الأمر مخصص للإدارة فقط.', ephemeral: true });
    await i.deferReply({ ephemeral: true });
    try {
      await i.guild.roles.fetch();
      const me = i.guild.members.me || await i.guild.members.fetchMe();
      const oldRoles = getOldRoles(i.guild, me);
      if (i.options.getSubcommand() === 'preview') {
        const summary = new EmbedBuilder().setColor('#171717').setTitle('NIGHT CITY // NEW ROLE STRUCTURE')
          .setDescription('**الرتب القديمة القابلة للحذف:** ' + oldRoles.length +
            '\n**مجموعات الرتب الجديدة:** ' + ROLE_GROUPS.length +
            '\n**إجمالي الرتب الجديدة:** ' + ROLE_GROUPS.reduce((sum, group) => sum + group.roles.length + 1, 0) +
            '\n\n**تنبيه:** حذف الرتب القديمة يزيلها من الأعضاء، ولا يحذف @everyone أو رتب البوتات المدارة من Discord.');
        const pages = [];
        let pageText = '';
        for (const group of ROLE_GROUPS) {
          const block = '**' + styledName(group.title) + '**\n' +
            group.roles.map(name => styledName(name)).join('\n') + '\n\n';
          if (pageText.length + block.length > 3500 && pageText) {
            pages.push(pageText);
            pageText = '';
          }
          pageText += block;
        }
        if (pageText) pages.push(pageText);
        const embeds = [summary, ...pages.map((description, index) =>
          new EmbedBuilder().setColor('#171717')
            .setTitle('ROLE LIST // PAGE ' + (index + 1) + ' OF ' + pages.length)
            .setDescription(description)
            .setFooter({ text: 'NIGHT CITY RP • ROLE SYSTEM' })
        )];
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('roles_nc_rebuild_confirm').setLabel('DELETE OLD & CREATE NEW').setEmoji('♻️').setStyle(ButtonStyle.Danger)
        );
        return i.editReply({ embeds, components: [row] });
      }
      const result = await rebuildRoles(i.guild);
      const embed = new EmbedBuilder().setColor('#171717').setTitle('NIGHT CITY // ROLE REBUILD RESULT')
        .setDescription('تم تنفيذ إعادة بناء الرتب.\n\nالرتب القديمة المحذوفة: **' + result.deleted +
          '**\nتعذر حذفها: **' + result.deleteFailed + '**\nالرتب الجديدة المنشأة: **' + result.created +
          '**\nتعذر إنشاؤها: **' + result.createFailed + '**')
        .setFooter({ text: 'NIGHT CITY RP • ROLE SYSTEM' });
      return i.editReply({ embeds: [embed], components: [] });
    } catch (error) {
      console.error('[roles-nc] command failed:', error);
      return i.editReply({ content: 'تعذر تنفيذ نظام الرتب: ' + error.message, components: [] });
    }
  });
  client.on('interactionCreate', async i => {
    if (!i.isButton() || i.customId !== 'roles_nc_rebuild_confirm') return;
    if (!isAdmin(i)) return i.reply({ content: 'هذا الزر مخصص للإدارة فقط.', ephemeral: true });
    await i.deferReply({ ephemeral: true });
    try {
      const result = await rebuildRoles(i.guild);
      return i.editReply({
        content: '**NIGHT CITY // ROLE REBUILD RESULT**\nتم حذف **' + result.deleted +
          '** رتبة قديمة وإنشاء **' + result.created + '** رتبة جديدة.\nتعذر حذف: **' +
          result.deleteFailed + '** • تعذر إنشاء: **' + result.createFailed + '**'
      });
    } catch (error) {
      console.error('[roles-nc] rebuild button failed:', error);
      return i.editReply({ content: 'تعذر تنفيذ إعادة البناء: ' + error.message });
    }
  });
}
const Client = require('discord.js').Client;
if (!Client.prototype.__nightCityRolesHooked) {
  const originalLogin = Client.prototype.login;
  Client.prototype.login = function(...args) {
    if (!this.__nightCityRolesInstalled) {
      this.__nightCityRolesInstalled = true;
      install(this);
      this.once('ready', async () => {
        for (const guild of this.guilds.cache.values()) {
          try {
            const existing = await guild.commands.fetch();
            const data = command().toJSON();
            const oldCommand = existing.find(c => c.name === 'roles-nc');
            if (oldCommand) await guild.commands.delete(oldCommand.id);
            const found = existing.find(c => c.name === data.name);
            if (found) await guild.commands.edit(found.id, data);
            else await guild.commands.create(data);
            console.log('[roles-nc] registered role rebuild command in', guild.id);
          } catch (error) {
            console.error('[roles-nc] registration failed:', guild.id, error.message);
          }
        }
      });
    }
    return originalLogin.apply(this, args);
  };
  Client.prototype.__nightCityRolesHooked = true;
}