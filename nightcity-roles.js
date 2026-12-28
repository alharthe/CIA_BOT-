const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');

const ROLE_FRAME = '『✦・';
const ROLE_END = '・✦』';
const ROLE_GROUPS = [
  { title: 'ADMINISTRATION', color: '#D4AF37', roles: ['OWNER', 'FOUNDER', 'CO-OWNER', 'DIRECTOR', 'DEPUTY DIRECTOR', 'ADMINISTRATOR', 'SENIOR ADMIN', 'ADMIN'] },
  { title: 'RESPONSIBILITIES', color: '#B8860B', roles: ['HEAD OF RESPONSIBILITIES', 'RESPONSIBILITIES MANAGER', 'SUPERVISOR', 'SECTION MANAGER'] },
  { title: 'C.I.A LEADERSHIP', color: '#6B1025', roles: ['C.I.A COMMANDER', 'C.I.A DEPUTY COMMANDER', 'C.I.A HIGH COMMAND', 'C.I.A DIRECTOR'] },
  { title: 'C.I.A', color: '#080808', roles: ['C.I.A', 'SENIOR AGENT', 'SPECIAL AGENT', 'AGENT', 'TRAINEE'] },
  { title: 'POLICE LEADERSHIP', color: '#168BFF', roles: ['POLICE CHIEF', 'DEPUTY CHIEF', 'POLICE COMMANDER', 'POLICE SUPERVISOR'] },
  { title: 'POLICE DEPARTMENT', color: '#101B3D', roles: ['POLICE', 'SENIOR OFFICER', 'OFFICER', 'RECRUIT'] },
  { title: 'GANGS • BROWN', color: '#6B3F24', roles: ['BROWN GANG LEADER', 'BROWN GANG MEMBER'] },
  { title: 'GANGS • PURPLE', color: '#5B2C83', roles: ['PURPLE GANG LEADER', 'PURPLE GANG MEMBER'] },
  { title: 'ADMINISTRATIVE STATUS', color: '#858585', roles: ['ON DUTY', 'OFF DUTY', 'ON LEAVE', 'SUSPENDED', 'UNDER REVIEW'] },
  { title: 'BOTS', color: '#3B0000', roles: ['BOT'] }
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
  return new SlashCommandBuilder().setName('roles-nc')
    .setDescription('إدارة رتب NIGHT CITY وإعادة بنائها')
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
        color: item.color,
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
    // createdRoles is weakest-to-strongest; reverse it so the strongest roles are assigned the highest positions.
    const ordered = [...createdRoles].reverse().filter(role => role.editable && role.position < refreshedMe.roles.highest.position);
    const topPosition = refreshedMe.roles.highest.position - 1;
    for (let index = 0; index < ordered.length; index++) {
      try {
        const targetPosition = Math.max(1, topPosition - index);
        await ordered[index].setPosition(targetPosition);
      } catch (error) {
        console.error('[roles-nc] reorder skipped', ordered[index].id, error.message);
      }
    }
  } catch (error) {
    console.error('[roles-nc] reorder failed', error.message);
  }
  return { deleted, deleteFailed, created, createFailed };
}
function install(client) {
  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand() || i.commandName !== 'roles-nc') return;
    if (!isAdmin(i)) return i.reply({ content: 'هذا الأمر مخصص للإدارة فقط.', ephemeral: true });
    await i.deferReply({ ephemeral: true });
    try {
      await i.guild.roles.fetch();
      const me = i.guild.members.me || await i.guild.members.fetchMe();
      const oldRoles = getOldRoles(i.guild, me);
      if (i.options.getSubcommand() === 'preview') {
        const lines = ROLE_GROUPS.map(group => {
          const names = group.roles.map(name => styledName(name)).join('\n');
          return '**' + styledName(group.title) + '**\n' + names;
        }).join('\n\n');
        const embed = new EmbedBuilder().setColor('#171717').setTitle('NIGHT CITY // NEW ROLE STRUCTURE')
          .setDescription('**الرتب القديمة القابلة للحذف:** ' + oldRoles.length +
            '\n**مجموعات الرتب الجديدة:** ' + ROLE_GROUPS.length +
            '\n**إجمالي الرتب الجديدة:** ' + ROLE_GROUPS.reduce((sum, group) => sum + group.roles.length + 1, 0) +
            '\n\n' + lines +
            '\n\n**تنبيه:** حذف الرتب القديمة يزيلها من الأعضاء، ولا يحذف @everyone أو رتب البوتات المدارة من Discord.')
          .setFooter({ text: 'NIGHT CITY RP • ROLE SYSTEM' });
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('roles_nc_rebuild_confirm').setLabel('DELETE OLD & CREATE NEW').setEmoji('♻️').setStyle(ButtonStyle.Danger)
        );
        return i.editReply({ embeds: [embed], components: [row] });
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