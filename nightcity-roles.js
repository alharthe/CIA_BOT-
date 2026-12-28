const { Client, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, PermissionFlagsBits } = require('discord.js');
const { framed, boldLatin } = require('./nightcity-global-theme');

const sessions = new Map();
function isAdmin(i) {
  return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator));
}
function command() {
  return new SlashCommandBuilder()
    .setName('server-roles')
    .setDescription('إدارة رتب NIGHT CITY وإضافة عدة رتب بلون مخصص')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
}
function panel() {
  return {
    embeds: [new EmbedBuilder()
      .setColor(0x171717)
      .setTitle('NIGHT CITY // SERVER ROLES')
      .setDescription(
        '**لوحة إدارة الرتب**\n' +
        'اكتب أسماء الرتب التي تريد إضافتها بنفسك، كل رتبة في سطر مستقل، ثم اختر لونًا موحدًا لها.\n\n' +
        '• إضافة حتى 20 رتبة في العملية الواحدة\n' +
        '• اختيار اللون بصيغة HEX\n' +
        '• تجاوز الرتب الموجودة مسبقًا\n' +
        '• لا يتم حذف أو تعديل أي رتبة موجودة\n' +
        '• الرتب الجديدة بدون صلاحيات إدارية'
      )
      .setFooter({ text: 'NIGHT CITY RP • ROLE SYSTEM' })],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('nc_roles_bulk_add')
        .setLabel('إضافة أكثر من رتبة')
        .setEmoji('➕')
        .setStyle(ButtonStyle.Success)
    )]
  };
}
function bulkRoleModal() {
  return new ModalBuilder()
    .setCustomId('nc_roles_bulk_modal')
    .setTitle('إضافة أكثر من رتبة')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('nc_role_names')
          .setLabel('أسماء الرتب — كل رتبة في سطر')
          .setStyle(TextInputStyle.Paragraph)
          .setPlaceholder('『 ✦ OWNER ✦ 』\n『 ✦ CO-OWNER ✦ 』')
          .setRequired(true)
          .setMaxLength(4000)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('nc_role_color')
          .setLabel('لون HEX — مثال #D6A642')
          .setStyle(TextInputStyle.Short)
          .setPlaceholder('#D6A642')
          .setRequired(true)
          .setMaxLength(7)
      )
    );
}
async function createCustomRoles(i) {
  const names = [...new Set(i.fields.getTextInputValue('nc_role_names')
    .split(/\r?\n/)
    .map(name => name.trim())
    .filter(Boolean))];
  let color = i.fields.getTextInputValue('nc_role_color').trim();
  if (/^[0-9A-Fa-f]{6}$/.test(color)) color = '#' + color;
  if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
    return i.reply({ content: 'صيغة اللون غير صحيحة. اكتب HEX مثل #D6A642.', ephemeral: true });
  }
  if (!names.length) return i.reply({ content: 'اكتب اسم رتبة واحدة على الأقل.', ephemeral: true });
  if (names.length > 20) return i.reply({ content: 'الحد الأقصى 20 رتبة في العملية الواحدة.', ephemeral: true });
  if (names.some(name => name.length > 100)) {
    return i.reply({ content: 'يوجد اسم أطول من 100 حرف. اختصر الاسم وحاول مجددًا.', ephemeral: true });
  }
  await i.deferReply({ ephemeral: true });
  await i.guild.roles.fetch();
  const botMember = await i.guild.members.fetchMe({ force: true });
  if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return i.editReply('البوت لا يملك صلاحية **Manage Roles**. فعّلها له ثم أعد المحاولة.');
  }
  const existing = new Set(i.guild.roles.cache.map(role => role.name.trim().toLowerCase()));
  const unique = [];
  const skipped = [];
  for (const name of names) {
    const key = name.toLowerCase();
    if (existing.has(key) || unique.some(item => item.toLowerCase() === key)) skipped.push(name);
    else unique.push(name);
  }
  if (!unique.length) return i.editReply('كل الأسماء موجودة مسبقًا أو مكررة؛ لم يتم إنشاء أي رتبة.');
  const created = [];
  const failed = [];
  for (const name of unique) {
    try {
      const role = await i.guild.roles.create({
        name,
        color,
        permissions: [],
        mentionable: false,
        hoist: false,
        reason: 'NIGHT CITY custom bulk role creation'
      });
      created.push(role.name);
    } catch (error) {
      failed.push(name + ' — ' + (error.message || 'تعذر الإنشاء'));
      console.error('[nightcity-roles] custom role failed', { role: name, code: error.code, status: error.status, message: error.message });
    }
    await new Promise(resolve => setTimeout(resolve, 1100));
    if ((created.length + failed.length) % 4 === 0) {
      await i.editReply('⏳ جارٍ إضافة الرتب: **' + (created.length + failed.length) + ' / ' + unique.length + '**');
    }
  }
  const result = new EmbedBuilder()
    .setColor(0x171717)
    .setTitle('NIGHT CITY // BULK ROLE RESULT')
    .setDescription(
      'تم إنشاء **' + created.length + '** رتبة.\\n' +
      '**اللون:** ' + color + '\\n' +
      '**لم يتم حذف أو تعديل أي رتبة موجودة، ولم تُمنح الرتب الجديدة صلاحيات إدارية.**' +
      (skipped.length ? '\\n\\n**تم تجاوز:** ' + skipped.join('، ') : '')
    );
  if (failed.length) result.addFields({ name: 'تعذر إنشاء هذه الرتب', value: failed.slice(0, 8).join('\\n').slice(0, 1024) });
  return i.editReply({ embeds: [result] });
}
function install(client) {
  client.on('interactionCreate', async i => {
    try {
      if (i.isChatInputCommand() && i.commandName === 'server-roles') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الأمر للإدارة العليا فقط.', ephemeral: true });
        return i.reply({ ...panel(), ephemeral: true });
      }
      if (i.isButton() && i.customId === 'nc_roles_bulk_add') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء للإدارة العليا فقط.', ephemeral: true });
        return i.showModal(bulkRoleModal());
      }
      if (i.isModalSubmit() && i.customId === 'nc_roles_bulk_modal') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء للإدارة العليا فقط.', ephemeral: true });
        const lockKey = i.guildId;
        if (sessions.has(lockKey)) {
          return i.reply({ content: 'هناك عملية إضافة رتب تعمل بالفعل. انتظر حتى تنتهي.', ephemeral: true });
        }
        sessions.set(lockKey, true);
        try {
          return await createCustomRoles(i);
        } finally {
          sessions.delete(lockKey);
        }
      }
    } catch (e) {
      console.error('[nightcity-roles] interaction error', e);
      const msg = 'تعذر تنفيذ العملية: ' + (e.message || 'خطأ غير معروف');
      if (i.deferred || i.replied) await i.followUp({ content: msg, ephemeral: true }).catch(() => {});
      else await i.reply({ content: msg, ephemeral: true }).catch(() => {});
    }
  });

  client.once('ready', async () => {
    for (const guild of client.guilds.cache.values()) {
      try {
        const commands = await guild.commands.fetch();
        const body = command().toJSON();
        const old = commands.find(c => c.name === body.name);
        if (old) await guild.commands.edit(old.id, body);
        else await guild.commands.create(body);
        console.log('[nightcity-roles] registered /server-roles in', guild.id);
      } catch (e) {
        console.error('[nightcity-roles] command registration failed', guild.id, e.message);
      }
    }
  });
}
if (!Client.prototype.__nightCityFullRolesHooked) {
  const originalLogin = Client.prototype.login;
  Client.prototype.login = function (...args) {
    if (!this.__nightCityFullRolesInstalled) {
      this.__nightCityFullRolesInstalled = true;
      install(this);
    }
    return originalLogin.apply(this, args);
  };
  Client.prototype.__nightCityFullRolesHooked = true;
}
