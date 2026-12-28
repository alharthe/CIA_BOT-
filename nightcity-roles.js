const { Client, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, PermissionFlagsBits } = require('discord.js');
const { framed, boldLatin } = require('./nightcity-global-theme');

function decoratedRoleName(value) {
  const raw = String(value || '').replace(/^『✦・|・✦』$/g, '');
  return framed(raw.toUpperCase(), 100);
}

const COLORS = [
  0xD4AF37, 0xF1C40F, 0x8B4513, 0x111111,
  0x202020, 0x080808, 0x172554, 0x2563EB,
  0x3498DB, 0x1D4ED8, 0x60A5FA, 0x0EA5E9,
  0x704214, 0x7E22CE, 0x99AAB5, 0xA0522D
];

// ترتيب القائمة من الأعلى إلى الأسفل. لا تُحذف أو تُعدّل أي رتبة موجودة.
const ROLE_SECTIONS = [
  { title: 'ADMINISTRATION', roles: [
    'Owner','Co-Owner','Executive Manager','Deputy','Administration',
    'Assistant Administration','Technical Administration','Responsibilities',
    'Trip Manager','Activation','Identities','Accept & Reject'
  ]},
  { title: 'C.I.A LEADERS', roles: [
    'DIRECTOR','DEPUTY DIRECTOR','ASSISTANT DIRECTOR'
  ]},
  { title: 'C.I.A MANAGEMENT', roles: [
    'MANAGEMENT',
    'CHIEF OF STAFF',
    'DEPUTY CHIEF OF STAFF',
    'EXECUTIVE OFFICER',
    'DIVISION CHIEF',
    'DEPUTY DIVISION CHIEF',
    'BRANCH CHIEF',
    'ASSISTANT BRANCH CHIEF'
  ]},
  { title: 'C.I.A OFFICERS', roles: [
    'OFFICERS',
    'CHIEF INTELLIGENCE OFFICER',
    'DEPUTY INTELLIGENCE OFFICER',
    'SENIOR INTELLIGENCE OFFICER',
    'INTELLIGENCE OFFICER',
    'OPERATIONS OFFICER',
    'FIELD OPERATIONS OFFICER',
    'JUNIOR OFFICER'
  ]},
  { title: 'C.I.A AGENTS', roles: [
    'AGENTS',
    'SUPERVISORY SPECIAL AGENT',
    'SENIOR SPECIAL AGENT',
    'SPECIAL AGENT',
    'FIELD AGENT',
    'JUNIOR AGENT',
    'AGENT TRAINEE'
  ]},
  { title: 'MINISTRY OF INTERIOR', roles: [
    'The Ministers','وزير','نائب الوزير','مستشار',
    'رئيس شرطة','نائب رئيس شرطة','شؤون','نائب شؤون','أعضاء الشؤون'
  ]},
  { title: 'الضباط', roles: [
    'فريق أول','فريق','لواء','عميد','عقيد','رائد','مقدم','ملازم أول','ملازم'
  ]},
  { title: 'الأفراد', roles: [
    'رئيس رقباء','رقيب أول','رقيب','وكيل رقيب','عريف','جندي أول','جندي','متدرب'
  ]},
  { title: 'الدورة العسكرية', roles: ['بالدورة'] },
  { title: 'العصابات', roles: [
    'رئيس العصابة الأولى','نائب رئيس العصابة الأولى','أعضاء العصابة الأولى',
    'رئيس العصابة الثانية','نائب رئيس العصابة الثانية','أعضاء العصابة الثانية'
  ]},
  { title: 'الحالات الإدارية', roles: [
    'غير متفعل','مفصول','منعدم','إجازة','معتزل'
  ]},
  { title: 'BOTS', roles: ['بوت رئيس','غير رئيسي','للتجارب'] }
];

const sessions = new Map();
function isAdmin(i) {
  return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator));
}
function command() {
  return new SlashCommandBuilder()
    .setName('server-roles')
    .setDescription('إنشاء هيكل رتب NIGHT CITY كاملًا')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
}
function panel() {
  return {
    embeds: [new EmbedBuilder()
      .setColor(0x171717)
      .setTitle('NIGHT CITY // SERVER ROLES')
      .setDescription(
        '**لوحة إدارة الرتب**\\n' +
        'اكتب أسماء الرتب التي تريد إضافتها بنفسك، كل رتبة في سطر مستقل، ثم اختر لونًا موحدًا لها.\\n\\n' +
        '• إضافة حتى 20 رتبة في العملية الواحدة\\n' +
        '• اختيار اللون بصيغة HEX\\n' +
        '• تجاوز الرتب الموجودة مسبقًا\\n' +
        '• لا يتم حذف أو تعديل أي رتبة موجودة\\n' +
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
          .setPlaceholder('『 ✦ OWNER ✦ 』\\n『 ✦ CO-OWNER ✦ 』')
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
    .split(/\\r?\\n/)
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
async function createAll(i) {
  await i.deferReply({ ephemeral: true });
  await i.guild.roles.fetch();
  const botMember = await i.guild.members.fetchMe({ force: true });
  if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return i.editReply('البوت لا يملك صلاحية **Manage Roles**. فعّلها له ثم أعد المحاولة.');
  }
  const allNames = ROLE_SECTIONS.flatMap(s => s.roles);
  const uniqueNames = [...new Set(allNames)];
  const available = 250 - i.guild.roles.cache.size;
  const existingNames = new Set(i.guild.roles.cache.map(r => r.name));
  const decoratedNames = new Set([...existingNames].map(n => n.toLowerCase()));
  const missing = uniqueNames.filter(n => !existingNames.has(n) && !decoratedNames.has(decoratedRoleName(n).toLowerCase()));
  if (missing.length > available) {
    return i.editReply('لا يمكن إنشاء الهيكل كاملًا: المتبقي في حد Discord هو ' +
      Math.max(0, available) + ' رتبة، والمطلوب ' + missing.length +
      '. لم يتم حذف أو تعديل أي رتبة.');
  }

  const made = new Map();
  const failed = [];
  let colorIndex = 0;
  let attempted = 0;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (const section of ROLE_SECTIONS) {
    for (const name of section.roles) {
      const color = COLORS[colorIndex % COLORS.length];
      colorIndex++;
      if (existingNames.has(name) || existingNames.has(decoratedRoleName(name))) continue;

      let created = null;
      let lastError = null;
      for (let attempt = 1; attempt <= 6 && !created; attempt++) {
        try {
          created = await i.guild.roles.create({
            name: decoratedRoleName(name),
            color,
            permissions: [],
            mentionable: false,
            hoist: false,
            reason: 'NIGHT CITY full role structure setup'
          });
        } catch (e) {
          lastError = e;
          const status = e.status || e.httpStatus;
          const apiCode = e.code || e.rawError?.code;
          const retryAfter = Number(e.rawError?.retry_after ?? e.data?.retry_after ?? e.retryAfter ?? 0);
          const retryable = status === 429 || (typeof status === 'number' && status >= 500) ||
            apiCode === 20028 || /rate.?limit|timeout|temporar|server error/i.test(e.message || '');
          console.error('[nightcity-roles] create failed', {
            role: name, attempt, status, apiCode, message: e.message
          });
          if (!retryable || attempt === 6) break;
          const wait = retryAfter > 0 ? Math.ceil(retryAfter * 1000) + 500 : Math.min(30000, 2500 * attempt);
          console.warn('[nightcity-roles] retrying role creation', name, 'attempt', attempt, 'wait', wait);
          await sleep(wait);
        }
      }

      if (created) {
        made.set(name, created);
        existingNames.add(name);
        existingNames.add(decoratedRoleName(name));
      } else {
        failed.push(name + ' — ' + (lastError?.message || 'تعذر الإنشاء بعد المحاولات'));
      }

      attempted++;
      // Leave room for Discord's guild-role API bucket and keep the interaction alive.
      if (attempted % 3 === 0) {
        await i.editReply({
          content: '⏳ جارٍ إنشاء الرتب: **' + made.size + ' / ' + missing.length +
            '**\nالقسم الحالي: **' + section.title + '**\nلن يتم حذف أي رتبة موجودة.'
        }).catch(() => {});
      }
      await sleep(1200);
    }
  }

  const orderedRoles = [];
  for (const section of ROLE_SECTIONS) {
    for (const name of section.roles) {
      const role = made.get(name);
      if (role) orderedRoles.push(role);
    }
  }

  let ordered = false;
  if (orderedRoles.length) {
    try {
      const refreshedBot = await i.guild.members.fetchMe({ force: true });
      const botHighestPosition = refreshedBot.roles.highest.position;
      const highestNewPosition = Math.max(...orderedRoles.map(role => role.position));
      if (highestNewPosition < botHighestPosition) {
        const positions = orderedRoles.map((role, index) => ({
          role: role.id,
          position: orderedRoles.length - index
        }));
        await i.guild.roles.setPositions(positions, 'NIGHT CITY full role structure ordering');
        ordered = true;
      } else {
        failed.push('ترتيب الرتب — رتبة البوت ليست أعلى من الرتب الجديدة؛ ارفع رتبة البوت ثم أعد محاولة الترتيب.');
      }
    } catch (e) {
      failed.push('ترتيب الرتب — ' + (e.message || 'تعذر الترتيب'));
      console.error('[nightcity-roles] ordering failed', e);
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0x171717)
    .setTitle('NIGHT CITY // ROLE SETUP')
    .setDescription(
      'تم إنشاء **' + made.size + '** رتبة جديدة.\n' +
      'تم تجاوز **' + (uniqueNames.length - missing.length) + '** رتبة موجودة مسبقًا دون تعديلها.\n' +
      (ordered ? 'تم ترتيب الرتب من الأعلى إلى الأسفل. ' : 'لم يتم تغيير ترتيب الرتب؛ ارفع رتبة البوت فوق الرتب الجديدة ثم أعد المحاولة. ') +
      '\n**لم يتم حذف أي رتبة أو منح صلاحيات إدارية.**'
    )
    .setFooter({ text: 'NIGHT CITY RP • ROLE SYSTEM' });

  if (failed.length) {
    embed.addFields({
      name: 'ملاحظات / عمليات لم تكتمل',
      value: failed.slice(0, 8).join('\n').slice(0, 1024)
    });
  }
  return i.editReply({ embeds: [embed] });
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
