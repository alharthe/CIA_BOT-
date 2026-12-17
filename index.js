require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder,
  PermissionFlagsBits
} = require('discord.js');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;
const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID || '';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'cia-data.json');

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error('Missing DISCORD_TOKEN, CLIENT_ID, or GUILD_ID environment variable.');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const blankDb = () => ({ sectors: ['الإدارة المركزية', 'العمليات', 'التحليل'], ranks: ['AGENT RECRUIT', 'TRAINEE AGENT', 'JUNIOR AGENT', 'SPECIAL AGENT'], staff: {}, attendance: {}, applications: [], logs: [] });
let db = blankDb();

function loadDb() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    if (fs.existsSync(DATA_FILE)) db = { ...blankDb(), ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) };
    else saveDb();
  } catch (e) {
    console.error('Database load failed:', e);
    db = blankDb();
  }
}
function saveDb() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const temp = DATA_FILE + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, DATA_FILE);
}
function logAction(userId, action, detail = '') {
  db.logs.unshift({ userId, action, detail, at: new Date().toISOString() });
  db.logs = db.logs.slice(0, 100);
  saveDb();
}
function isAdmin(member) {
  return Boolean(member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    (ADMIN_ROLE_ID && member?.roles?.cache?.has(ADMIN_ROLE_ID)));
}
function panelEmbed(title, description) {
  return new EmbedBuilder().setColor(0xC9A227).setTitle('╭・ C.I.A ・╮').setDescription('**' + title + '**\n' + description).setFooter({ text: 'CENTRAL INTELLIGENCE AGENCY • ROLEPLAY' }).setTimestamp();
}
function button(id, label, style = ButtonStyle.Secondary, emoji) {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  if (emoji) b.setEmoji(emoji);
  return b;
}
function row(...components) { return new ActionRowBuilder().addComponents(...components); }
async function safeReply(interaction, payload) {
  if (interaction.deferred || interaction.replied) return interaction.followUp(payload);
  return interaction.reply(payload);
}
function staffSummary(id) {
  const s = db.staff[id];
  if (!s) return 'لا يوجد سجل لهذا العضو.';
  const hours = Math.floor((s.totalSeconds || 0) / 3600);
  const mins = Math.floor(((s.totalSeconds || 0) % 3600) / 60);
  return [
    '**العضو:** <@' + id + '>',
    '**الاسم الشخصي:** ' + (s.characterName || 'غير مسجل'),
    '**رقم الهوية:** ' + (s.identity || 'غير مسجل'),
    '**القطاع:** ' + (s.sector || 'غير محدد'),
    '**الرتبة:** ' + (s.rank || 'غير محددة'),
    '**الأجنحة / الأوسمة:** ' + (s.awards || 'لا يوجد'),
    '**إجمالي الخدمة:** ' + hours + ' ساعة و' + mins + ' دقيقة',
    '**الحالة:** ' + (db.attendance[id]?.clockIn ? 'على رأس العمل' : 'خارج الخدمة')
  ].join('\n');
}
function adminOnly(interaction) {
  if (isAdmin(interaction.member)) return true;
  safeReply(interaction, { content: 'هذا الإجراء مخصص لإدارة القطاع.', ephemeral: true });
  return false;
}

const commands = [
  new SlashCommandBuilder().setName('cia').setDescription('فتح لوحة الاستخبارات المركزية')
];
const rest = new REST({ version: '10' }).setToken(TOKEN);

async function registerCommands() {
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands.map(c => c.toJSON()) });
  console.log('Registered /cia command.');
}

client.once('ready', () => console.log('C.I.A BOT online as ' + client.user.tag));

client.on('interactionCreate', async interaction => {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === 'cia') {
      const embed = panelEmbed('نظام الإدارة المركزي', 'اختر القسم المطلوب من الأزرار أدناه.\n\n🟡 إدارة الموظفين والملفات\n🟡 القطاعات والرتب\n🟡 الحضور والانصراف\n🟡 طلبات الانضمام\n🟡 السجلات الإدارية');
      return interaction.reply({ embeds: [embed], components: [
        row(button('staff_menu', 'الموظفون', ButtonStyle.Primary, '👥'), button('org_menu', 'القطاعات والرتب', ButtonStyle.Secondary, '🏢'), button('attendance_menu', 'الحضور', ButtonStyle.Secondary, '🕒')),
        row(button('apply_open', 'طلب انضمام', ButtonStyle.Success, '📨'), button('applications_view', 'مراجعة الطلبات', ButtonStyle.Secondary, '📋'), button('logs_view', 'السجلات', ButtonStyle.Secondary, '📑'))
      ] });
    }

    if (interaction.isButton()) {
      const id = interaction.customId;
      if (id === 'staff_menu') {
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('إدارة الموظفين', 'إدارة ملفات أعضاء القطاع.')], components: [
          row(button('staff_add', 'تسجيل موظف', ButtonStyle.Success), button('staff_view', 'عرض ملف', ButtonStyle.Primary)),
          row(button('staff_update', 'تعديل / ترقية', ButtonStyle.Secondary), button('staff_remove', 'إنهاء خدمة', ButtonStyle.Danger))
        ] });
      }
      if (id === 'org_menu') {
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('الهيكل الإداري', '**القطاعات:**\n' + db.sectors.map(x => '• ' + x).join('\n') + '\n\n**الرتب:**\n' + db.ranks.map(x => '• ' + x).join('\n'))], components: [
          row(button('sector_add', 'إضافة قطاع', ButtonStyle.Success), button('rank_add', 'إضافة رتبة', ButtonStyle.Success)),
          row(button('org_refresh', 'تحديث القائمة', ButtonStyle.Secondary))
        ] });
      }
      if (id === 'org_refresh') {
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('الهيكل الإداري', '**القطاعات:**\n' + db.sectors.map(x => '• ' + x).join('\n') + '\n\n**الرتب:**\n' + db.ranks.map(x => '• ' + x).join('\n'))] });
      }
      if (id === 'attendance_menu') {
        const active = Boolean(db.attendance[interaction.user.id]?.clockIn);
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('الحضور والانصراف', active ? 'أنت مسجل حاليًا على رأس العمل.' : 'لم تسجل دخولك اليوم.')], components: [
          row(button('clock_in', 'تسجيل دخول', ButtonStyle.Success), button('clock_out', 'تسجيل خروج', ButtonStyle.Danger))
        ] });
      }
      if (id === 'clock_in') {
        if (db.attendance[interaction.user.id]?.clockIn) return safeReply(interaction, { content: 'لديك تسجيل دخول مفتوح بالفعل.', ephemeral: true });
        db.attendance[interaction.user.id] = { ...(db.attendance[interaction.user.id] || {}), clockIn: Date.now() };
        logAction(interaction.user.id, 'تسجيل حضور');
        return safeReply(interaction, { content: 'تم تسجيل حضورك بنجاح.', ephemeral: true });
      }
      if (id === 'clock_out') {
        const a = db.attendance[interaction.user.id];
        if (!a?.clockIn) return safeReply(interaction, { content: 'لا يوجد تسجيل حضور مفتوح.', ephemeral: true });
        const seconds = Math.max(0, Math.floor((Date.now() - a.clockIn) / 1000));
        a.totalSeconds = (a.totalSeconds || 0) + seconds;
        a.clockIn = null;
        if (db.staff[interaction.user.id]) db.staff[interaction.user.id].totalSeconds = (db.staff[interaction.user.id].totalSeconds || 0) + seconds;
        saveDb(); logAction(interaction.user.id, 'تسجيل انصراف', seconds + ' seconds');
        return safeReply(interaction, { content: 'تم تسجيل انصرافك. مدة هذه المباشرة: ' + Math.floor(seconds / 60) + ' دقيقة.', ephemeral: true });
      }
      if (id === 'apply_open') {
        const modal = new ModalBuilder().setCustomId('application_modal').setTitle('طلب انضمام إلى C.I.A');
        modal.addComponents(
          row(new TextInputBuilder().setCustomId('app_character').setLabel('اسم الشخصية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50)),
          row(new TextInputBuilder().setCustomId('app_age').setLabel('عمر الشخصية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(3)),
          row(new TextInputBuilder().setCustomId('app_reason').setLabel('سبب التقديم').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500))
        );
        return interaction.showModal(modal);
      }
      if (id === 'staff_add' || id === 'staff_update') {
        if (!adminOnly(interaction)) return;
        const modal = new ModalBuilder().setCustomId(id === 'staff_add' ? 'staff_add_modal' : 'staff_update_modal').setTitle(id === 'staff_add' ? 'تسجيل موظف جديد' : 'تعديل ملف موظف');
        modal.addComponents(
          row(new TextInputBuilder().setCustomId('member_id').setLabel('معرّف العضو في Discord').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(22)),
          row(new TextInputBuilder().setCustomId('character').setLabel('اسم الشخصية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50)),
          row(new TextInputBuilder().setCustomId('identity').setLabel('رقم الهوية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(30)),
          row(new TextInputBuilder().setCustomId('sector').setLabel('القطاع').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50)),
          row(new TextInputBuilder().setCustomId('rank').setLabel('الرتبة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50))
        );
        return interaction.showModal(modal);
      }
      if (id === 'staff_view') {
        if (!adminOnly(interaction)) return;
        const modal = new ModalBuilder().setCustomId('staff_view_modal').setTitle('عرض ملف موظف');
        modal.addComponents(row(new TextInputBuilder().setCustomId('member_id').setLabel('معرّف العضو في Discord').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(22)));
        return interaction.showModal(modal);
      }
      if (id === 'staff_remove') {
        if (!adminOnly(interaction)) return;
        const modal = new ModalBuilder().setCustomId('staff_remove_modal').setTitle('إنهاء خدمة موظف');
        modal.addComponents(row(new TextInputBuilder().setCustomId('member_id').setLabel('معرّف العضو في Discord').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(22)));
        return interaction.showModal(modal);
      }
      if (id === 'sector_add' || id === 'rank_add') {
        if (!adminOnly(interaction)) return;
        const isSector = id === 'sector_add';
        const modal = new ModalBuilder().setCustomId(isSector ? 'sector_add_modal' : 'rank_add_modal').setTitle(isSector ? 'إضافة قطاع' : 'إضافة رتبة');
        modal.addComponents(row(new TextInputBuilder().setCustomId('item_name').setLabel(isSector ? 'اسم القطاع الجديد' : 'اسم الرتبة الجديدة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60)));
        return interaction.showModal(modal);
      }
      if (id === 'applications_view') {
        if (!adminOnly(interaction)) return;
        const pending = db.applications.map((a, i) => ({ ...a, index: i })).filter(a => a.status === 'قيد المراجعة').slice(0, 25);
        if (!pending.length) return safeReply(interaction, { content: 'لا توجد طلبات قيد المراجعة.', ephemeral: true });
        const menu = new StringSelectMenuBuilder().setCustomId('application_pick').setPlaceholder('اختر طلبًا لمراجعته').addOptions(pending.map(a => ({ label: (a.character || 'متقدم') + ' — ' + (a.status || ''), description: 'طلب من ' + a.userId, value: String(a.index) })));
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('طلبات الانضمام', 'اختر طلبًا من القائمة لمراجعته.')], components: [row(menu)] });
      }
      if (id.startsWith('app_decide_approve_') || id.startsWith('app_decide_reject_')) {
        if (!adminOnly(interaction)) return;
        const approve = id.startsWith('app_decide_approve_');
        const appId = id.slice(approve ? 'app_decide_approve_'.length : 'app_decide_reject_'.length);
        const app = db.applications.find(x => x.id === appId);
        if (!app) return safeReply(interaction, { content: 'تعذر العثور على الطلب.', ephemeral: true });
        app.status = approve ? 'مقبول' : 'مرفوض';
        app.reviewedBy = interaction.user.id;
        app.reviewedAt = new Date().toISOString();
        saveDb(); logAction(interaction.user.id, approve ? 'قبول طلب انضمام' : 'رفض طلب انضمام', app.userId);
        return safeReply(interaction, { content: 'تم تحديث حالة الطلب إلى: **' + app.status + '**', ephemeral: true });
      }
      if (id === 'logs_view') {
        if (!adminOnly(interaction)) return;
        const lines = db.logs.slice(0, 12).map(x => '• <t:' + Math.floor(new Date(x.at).getTime() / 1000) + ':R> — <@' + x.userId + '> — **' + x.action + '** ' + (x.detail || ''));
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('آخر السجلات الإدارية', lines.join('\n') || 'لا توجد سجلات بعد.')] });
      }
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'application_pick') {
      if (!adminOnly(interaction)) return;
      const idx = Number(interaction.values[0]);
      const app = db.applications[idx];
      if (!app) return interaction.reply({ content: 'هذا الطلب لم يعد متاحًا.', ephemeral: true });
      const embed = panelEmbed('مراجعة طلب انضمام', '**المتقدم:** <@' + app.userId + '>\\n**الشخصية:** ' + app.character + '\\n**عمر الشخصية:** ' + app.age + '\\n**سبب التقديم:** ' + app.reason + '\\n**الحالة:** ' + app.status);
      embed.setFooter({ text: 'APP:' + idx });
      return interaction.reply({ ephemeral: true, embeds: [embed], components: [row(button('app_decide_approve_' + app.id, 'قبول', ButtonStyle.Success), button('app_decide_reject_' + app.id, 'رفض', ButtonStyle.Danger))] });
    }

    if (interaction.isModalSubmit()) {
      const id = interaction.customId;
      if (id === 'application_modal') {
        db.applications.unshift({
          id: String(Date.now()),
          userId: interaction.user.id,
          character: interaction.fields.getTextInputValue('app_character'),
          age: interaction.fields.getTextInputValue('app_age'),
          reason: interaction.fields.getTextInputValue('app_reason'),
          at: new Date().toISOString(),
          status: 'قيد المراجعة'
        });
        saveDb(); logAction(interaction.user.id, 'تقديم طلب انضمام');
        return interaction.reply({ content: 'تم استلام طلبك وهو الآن قيد المراجعة.', ephemeral: true });
      }
      if (id === 'staff_add_modal' || id === 'staff_update_modal') {
        if (!adminOnly(interaction)) return;
        const memberId = interaction.fields.getTextInputValue('member_id').trim();
        if (!/^\d{17,22}$/.test(memberId)) return interaction.reply({ content: 'معرّف Discord غير صحيح. انسخه من ملف العضو.', ephemeral: true });
        const previous = db.staff[memberId] || {};
        db.staff[memberId] = {
          ...previous,
          characterName: interaction.fields.getTextInputValue('character').trim(),
          identity: interaction.fields.getTextInputValue('identity').trim(),
          sector: interaction.fields.getTextInputValue('sector').trim(),
          rank: interaction.fields.getTextInputValue('rank').trim(),
          awards: previous.awards || '',
          totalSeconds: previous.totalSeconds || db.attendance[memberId]?.totalSeconds || 0,
          updatedAt: new Date().toISOString()
        };
        saveDb(); logAction(interaction.user.id, id === 'staff_add_modal' ? 'تسجيل موظف' : 'تحديث / ترقية موظف', memberId);
        return interaction.reply({ content: 'تم حفظ ملف الموظف:\n' + staffSummary(memberId), ephemeral: true });
      }
      if (id === 'staff_view_modal') {
        if (!adminOnly(interaction)) return;
        const memberId = interaction.fields.getTextInputValue('member_id').trim();
        return interaction.reply({ content: staffSummary(memberId), ephemeral: true });
      }
      if (id === 'staff_remove_modal') {
        if (!adminOnly(interaction)) return;
        const memberId = interaction.fields.getTextInputValue('member_id').trim();
        if (!db.staff[memberId]) return interaction.reply({ content: 'لا يوجد ملف لهذا العضو.', ephemeral: true });
        delete db.staff[memberId]; saveDb(); logAction(interaction.user.id, 'إنهاء خدمة', memberId);
        return interaction.reply({ content: 'تم إنهاء الخدمة وحذف ملف الموظف من سجل العاملين.', ephemeral: true });
      }
      if (id === 'sector_add_modal' || id === 'rank_add_modal') {
        if (!adminOnly(interaction)) return;
        const name = interaction.fields.getTextInputValue('item_name').trim();
        const list = id === 'sector_add_modal' ? db.sectors : db.ranks;
        if (list.some(x => x.toLowerCase() === name.toLowerCase())) return interaction.reply({ content: 'هذا الاسم موجود مسبقًا.', ephemeral: true });
        list.push(name); saveDb(); logAction(interaction.user.id, id === 'sector_add_modal' ? 'إضافة قطاع' : 'إضافة رتبة', name);
        return interaction.reply({ content: 'تمت الإضافة: **' + name + '**', ephemeral: true });
      }
    }
  } catch (error) {
    console.error('Interaction error:', error);
    if (interaction.isRepliable()) {
      const payload = { content: 'حدث خطأ أثناء تنفيذ الطلب. راجع سجلات الاستضافة.', ephemeral: true };
      try { await safeReply(interaction, payload); } catch {}
    }
  }
});

loadDb();
registerCommands().then(() => client.login(TOKEN)).catch(error => {
  console.error('Startup failed:', error);
  process.exit(1);
});
