const fs = require('node:fs');
const path = require('node:path');
const { createCIAEmbed } = require('./cia-theme');
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle,
  StringSelectMenuBuilder, ChannelSelectMenuBuilder,
  ChannelType, PermissionFlagsBits
} = require('discord.js');

module.exports = function registerCIASectorRules(client) {
  const FILE = process.env.CIA_SECTOR_RULES_FILE ||
    path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'cia-sector-rules.json');
  const DATA_FILE = process.env.DATA_FILE ||
    path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'cia-data.json');
  const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID || '';
  const GENERAL_KEY = 'القوانين العامة لجميع القطاعات';
  const GENERAL_TEXT = [
    'الالتزام بالتسلسل الإداري واحترام الرتب والمسؤوليات.',
    'تنفيذ التعليمات الإدارية الواضحة، وطلب التوضيح عند وجود تعارض.',
    'يمنع استغلال الصلاحيات أو الرتبة لتحقيق مصالح شخصية.',
    'المحافظة على سرية معلومات القطاع وعدم نشر بيانات الأعضاء أو السجلات خارج القنوات المصرح بها.',
    'يمنع انتحال صفة مسؤول أو استخدام اسم القطاع دون تصريح.',
    'الالتزام بالأدب والاحترام ومنع الإساءة أو التمييز أو إثارة النزاعات.',
    'استخدام قنوات القطاع للغرض المخصص لها، وعدم إغراقها بالرسائل.',
    'توثيق القرارات الإدارية المهمة ورفع الملاحظات عبر القنوات المعتمدة.',
    'المحافظة على ممتلكات وموارد القطاع وعدم استخدامها دون إذن.',
    'الالتزام بالحضور والاجتماعات والمواعيد المعلنة، أو تقديم عذر عند التعذر.',
    'يمنع نشر الشائعات أو المعلومات غير المؤكدة باسم القطاع.',
    'عند وقوع خلاف، يُرفع للمسؤول المختص ويُمنع التصعيد أو رد الخطأ بالخطأ.',
    'تخضع المخالفات للمراجعة العادلة، ويحق للعضو توضيح موقفه قبل اعتماد الإجراء الإداري.'
  ];
  const defaultGeneral = () => GENERAL_TEXT.map((body, index) => ({ title: 'القانون ' + (index + 1), body }));
  let rules = {};
  let saveQueue = Promise.resolve();
  const pendingEdit = new Map();
  const pendingDelete = new Map();

  function normalizeGeneral(value) {
    if (Array.isArray(value)) {
      return value.slice(0, 50).map((item, index) => ({
        title: String(item && item.title || ('القانون ' + (index + 1))).slice(0, 100),
        body: String(item && item.body || '').slice(0, 900)
      })).filter(item => item.body.trim());
    }
    if (typeof value === 'string' && value.trim()) {
      return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 50)
        .map((line, index) => {
          const match = line.match(/^\d+[.)-]\s*(.*)$/);
          return { title: 'القانون ' + (index + 1), body: match ? match[1] : line };
        });
    }
    return defaultGeneral();
  }
  function save() {
    const snapshot = JSON.stringify(rules, null, 2);
    saveQueue = saveQueue.then(async () => {
      await fs.promises.mkdir(path.dirname(FILE), { recursive: true });
      const tmp = FILE + '.' + process.pid + '.tmp';
      await fs.promises.writeFile(tmp, snapshot);
      await fs.promises.rename(tmp, FILE);
    }).catch(error => console.error('CIA sector rules save failed:', error));
    return saveQueue;
  }
  function load() {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      if (fs.existsSync(FILE)) rules = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      if (!rules || typeof rules !== 'object' || Array.isArray(rules)) rules = {};
      rules[GENERAL_KEY] = normalizeGeneral(rules[GENERAL_KEY]);
      if (!fs.existsSync(FILE)) save();
      else if (!Array.isArray(rules[GENERAL_KEY])) save();
    } catch (error) {
      console.error('CIA sector rules load failed:', error);
      rules = { [GENERAL_KEY]: defaultGeneral() };
    }
  }
  function isAdmin(i) {
    if (i.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
        i.member?.permissions?.has(PermissionFlagsBits.Administrator)) return true;
    if (!ADMIN_ROLE_ID || !i.member?.guild?.roles?.cache) return false;
    const adminRole = i.member.guild.roles.cache.get(ADMIN_ROLE_ID);
    if (!adminRole) return false;
    const highestRole = i.member.roles?.highest;
    return Boolean(highestRole && highestRole.comparePositionTo(adminRole) >= 0);
  }
  function embed(title, body) {
    return createCIAEmbed(title, body, null, 'C.I.A • القوانين واللوائح');
  }
  function row(...items) { return new ActionRowBuilder().addComponents(...items); }
  function button(id, label, style = ButtonStyle.Secondary) {
    return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  }
  function safeText(value) { return String(value || '').slice(0, 3800); }
  function generalList() { return normalizeGeneral(rules[GENERAL_KEY]); }
  function generalPageCount() { return Math.max(1, Math.ceil(generalList().length / 3)); }
  function generalPageEmbed(page) {
    const list = generalList();
    const start = page * 3;
    const part = list.slice(start, start + 3);
    const body = part.map((law, offset) =>
      '**' + (start + offset + 1) + '. ' + law.title + '**\n' + law.body
    ).join('\n\n');
    return embed(GENERAL_KEY + ' (' + (start + 1) + '–' + (start + part.length) + ' من ' + list.length + ')',
      safeText(body || 'لم تتم إضافة قوانين بعد.'));
  }
  function generalViewComponents(page) {
    const buttons = [];
    if (page > 0) buttons.push(button('cia_gr_view_page_' + (page - 1), 'السابق'));
    if (page + 1 < generalPageCount()) buttons.push(button('cia_gr_view_page_' + (page + 1), 'التالي'));
    return buttons.length ? [row(...buttons)] : [];
  }
  function generalAdminPanel() {
    const count = generalList().length;
    return {
      embeds: [embed('إدارة القوانين العامة', 'عدد القوانين: **' + count + ' / 50**\nاختر العملية المطلوبة. تُحفظ التعديلات تلقائيًا.')],
      components: [
        row(button('cia_gr_add', '➕ إضافة قانون', ButtonStyle.Success), button('cia_gr_edit', '✏️ تعديل قانون', ButtonStyle.Primary)),
        row(button('cia_gr_delete', '🗑️ حذف قانون', ButtonStyle.Danger), button('cia_gr_view', '📖 عرض القوانين')),
        row(button('cia_gr_publish', '📢 نشر القوانين', ButtonStyle.Secondary))
      ]
    };
  }
  function lawPicker(mode, page) {
    const list = generalList();
    const start = page * 25;
    const options = list.slice(start, start + 25).map((law, offset) => ({
      label: ((start + offset + 1) + '. ' + law.title).slice(0, 100),
      value: String(start + offset),
      description: law.body.slice(0, 100) || 'قانون عام'
    }));
    const menu = new StringSelectMenuBuilder()
      .setCustomId('cia_gr_' + mode + '_pick_' + page)
      .setPlaceholder(mode === 'edit' ? 'اختر القانون الذي تريد تعديله' : 'اختر القانون الذي تريد حذفه')
      .setMinValues(1).setMaxValues(1).addOptions(options);
    const controls = [row(menu)];
    const nav = [];
    if (page > 0) nav.push(button('cia_gr_' + mode + '_page_' + (page - 1), 'السابق'));
    if (start + 25 < list.length) nav.push(button('cia_gr_' + mode + '_page_' + (page + 1), 'التالي'));
    if (nav.length) controls.push(...nav.map(item => row(item)));
    return controls;
  }
  function sectors(guild) {
    let names = [];
    try {
      if (fs.existsSync(DATA_FILE)) {
        const db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        if (Array.isArray(db.sectors)) names = db.sectors;
      }
    } catch (error) { console.error('CIA sectors read failed:', error); }
    return [...new Set([GENERAL_KEY, ...names, ...Object.keys(rules).filter(key => key !== GENERAL_KEY)])].slice(0, 25);
  }
  function sectorMenu(customId, placeholder, guild) {
    const options = sectors(guild).map(name => ({
      label: name.slice(0, 100), value: name.slice(0, 100),
      description: ('عرض أو إدارة قوانين ' + name).slice(0, 100)
    }));
    return new StringSelectMenuBuilder().setCustomId(customId)
      .setPlaceholder(placeholder).addOptions(options);
  }

  client.on('interactionCreate', async i => {
    try {
      if (i.isStringSelectMenu() && i.customId === 'cia_action_select' &&
          ['general_rules_view', 'general_rules_edit', 'general_rules_publish'].includes(i.values[0])) {
        const action = i.values[0];
        if (action !== 'general_rules_view' && !isAdmin(i))
          return i.reply({ content: 'إدارة القوانين العامة مخصصة للإدارة.', ephemeral: true });
        if (action === 'general_rules_view')
          return i.reply({ ephemeral: true, embeds: [generalPageEmbed(0)], components: generalViewComponents(0) });
        if (action === 'general_rules_edit')
          return i.reply({ ephemeral: true, ...generalAdminPanel() });
        const picker = new ChannelSelectMenuBuilder().setCustomId('cia_general_rules_publish_channel')
          .setPlaceholder('اختر قناة نشر القوانين العامة')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return i.reply({ ephemeral: true, embeds: [embed('نشر القوانين العامة', 'اختر القناة التي تريد نشر القوانين العامة فيها.')], components: [row(picker)] });
      }

      if (i.isButton() && i.customId === 'cia_gr_add') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        if (generalList().length >= 50) return i.reply({ content: 'وصلت إلى الحد الأقصى: 50 قانونًا.', ephemeral: true });
        const modal = new ModalBuilder().setCustomId('cia_gr_add_modal').setTitle('إضافة قانون عام');
        modal.addComponents(
          row(new TextInputBuilder().setCustomId('law_title').setLabel('عنوان القانون').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)),
          row(new TextInputBuilder().setCustomId('law_body').setLabel('شرح القانون').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(900))
        );
        return i.showModal(modal);
      }

      if (i.isButton() && ['cia_gr_edit', 'cia_gr_delete'].includes(i.customId)) {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const mode = i.customId === 'cia_gr_edit' ? 'edit' : 'delete';
        return i.reply({
          ephemeral: true,
          embeds: [embed(mode === 'edit' ? 'تعديل قانون' : 'حذف قانون', 'اختر القانون من القائمة. إذا كان لديك أكثر من 25 قانونًا استخدم أزرار التنقل.')],
          components: lawPicker(mode, 0)
        });
      }

      if (i.isButton() && /^cia_gr_(edit|delete)_page_\d+$/.test(i.customId)) {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const match = i.customId.match(/^cia_gr_(edit|delete)_page_(\d+)$/);
        const mode = match[1], page = Number(match[2]);
        return i.update({ embeds: [embed(mode === 'edit' ? 'تعديل قانون' : 'حذف قانون', 'اختر القانون المطلوب.')], components: lawPicker(mode, page) });
      }

      if (i.isStringSelectMenu() && /^cia_gr_edit_pick_\d+$/.test(i.customId)) {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const index = Number(i.values[0]);
        const law = generalList()[index];
        if (!law) return i.reply({ content: 'لم يتم العثور على القانون. افتح القائمة مجددًا.', ephemeral: true });
        pendingEdit.set(i.user.id, index);
        const modal = new ModalBuilder().setCustomId('cia_gr_edit_modal').setTitle('تعديل القانون');
        modal.addComponents(
          row(new TextInputBuilder().setCustomId('law_title').setLabel('عنوان القانون').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100).setValue(law.title)),
          row(new TextInputBuilder().setCustomId('law_body').setLabel('شرح القانون').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(900).setValue(law.body))
        );
        return i.showModal(modal);
      }

      if (i.isStringSelectMenu() && /^cia_gr_delete_pick_\d+$/.test(i.customId)) {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const index = Number(i.values[0]);
        const law = generalList()[index];
        if (!law) return i.reply({ content: 'لم يتم العثور على القانون. افتح القائمة مجددًا.', ephemeral: true });
        pendingDelete.set(i.user.id, index);
        return i.reply({
          ephemeral: true,
          embeds: [embed('تأكيد حذف القانون', 'هل تريد حذف القانون **' + (index + 1) + '. ' + law.title + '**؟')],
          components: [row(button('cia_gr_delete_confirm', 'تأكيد الحذف', ButtonStyle.Danger), button('cia_gr_delete_cancel', 'إلغاء'))]
        });
      }

      if (i.isButton() && i.customId === 'cia_gr_delete_cancel') {
        pendingDelete.delete(i.user.id);
        return i.update({ content: 'تم إلغاء الحذف.', embeds: [], components: [] });
      }

      if (i.isButton() && i.customId === 'cia_gr_delete_confirm') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const index = pendingDelete.get(i.user.id);
        pendingDelete.delete(i.user.id);
        const list = generalList();
        if (!Number.isInteger(index) || !list[index]) return i.update({ content: 'انتهت صلاحية العملية. أعد المحاولة.', embeds: [], components: [] });
        const removed = list.splice(index, 1)[0];
        rules[GENERAL_KEY] = list;
        await save();
        return i.update({ embeds: [embed('تم حذف القانون', 'تم حذف **' + removed.title + '**. عدد القوانين الحالي: **' + list.length + ' / 50**.')], components: [] });
      }

      if (i.isModalSubmit() && ['cia_gr_add_modal', 'cia_gr_edit_modal'].includes(i.customId)) {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const title = i.fields.getTextInputValue('law_title').trim();
        const body = i.fields.getTextInputValue('law_body').trim();
        if (!title || !body) return i.reply({ content: 'اكتب عنوان القانون وشرحه قبل الحفظ.', ephemeral: true });
        const list = generalList();
        if (i.customId === 'cia_gr_add_modal') {
          if (list.length >= 50) return i.reply({ content: 'وصلت إلى الحد الأقصى: 50 قانونًا.', ephemeral: true });
          list.push({ title, body });
        } else {
          const index = pendingEdit.get(i.user.id);
          pendingEdit.delete(i.user.id);
          if (!Number.isInteger(index) || !list[index]) return i.reply({ content: 'انتهت صلاحية التعديل. افتح القائمة مجددًا.', ephemeral: true });
          list[index] = { title, body };
        }
        rules[GENERAL_KEY] = list;
        await i.deferReply({ ephemeral: true });
        await save();
        return i.editReply({ embeds: [embed('تم حفظ القانون', 'تم حفظ **' + title + '** بنجاح. عدد القوانين: **' + list.length + ' / 50**.')], components: [row(button('cia_gr_add', 'إضافة قانون آخر', ButtonStyle.Success), button('cia_gr_edit', 'تعديل قانون'))] });
      }

      if (i.isButton() && i.customId === 'cia_gr_view')
        return i.reply({ ephemeral: true, embeds: [generalPageEmbed(0)], components: generalViewComponents(0) });

      if (i.isButton() && /^cia_gr_view_page_\d+$/.test(i.customId)) {
        const page = Number(i.customId.slice('cia_gr_view_page_'.length));
        if (!Number.isInteger(page) || page < 0 || page >= generalPageCount()) return i.reply({ content: 'انتهت صلاحية الصفحة. افتح القوانين مجددًا.', ephemeral: true });
        return i.update({ embeds: [generalPageEmbed(page)], components: generalViewComponents(page) });
      }

      if (i.isButton() && i.customId === 'cia_gr_publish') {
        if (!isAdmin(i)) return i.reply({ content: 'نشر القوانين مخصص للإدارة.', ephemeral: true });
        const picker = new ChannelSelectMenuBuilder().setCustomId('cia_general_rules_publish_channel')
          .setPlaceholder('اختر قناة نشر القوانين العامة')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return i.reply({ ephemeral: true, embeds: [embed('نشر القوانين العامة', 'اختر قناة النشر.')], components: [row(picker)] });
      }

      if (i.isChannelSelectMenu() && i.customId === 'cia_general_rules_publish_channel') {
        if (!isAdmin(i)) return i.reply({ content: 'نشر القوانين مخصص للإدارة.', ephemeral: true });
        const channel = i.guild.channels.cache.get(i.values[0]);
        if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type))
          return i.reply({ content: 'القناة المختارة غير صالحة.', ephemeral: true });
        await i.deferReply({ ephemeral: true });
        const pages = generalPageCount();
        for (let page = 0; page < pages; page++) {
          await channel.send({ embeds: [generalPageEmbed(page)] });
        }
        return i.editReply({ content: 'تم نشر ' + generalList().length + ' قانونًا على ' + pages + ' رسائل متتابعة في ' + channel + '.' });
      }

      if (i.isStringSelectMenu() && i.customId === 'cia_action_select' &&
          ['sector_rules_edit', 'sector_rules_view', 'sector_rules_publish'].includes(i.values[0])) {
        const action = i.values[0];
        if (action === 'sector_rules_edit' && !isAdmin(i))
          return i.reply({ content: 'تعديل قوانين القطاعات مخصص للإدارة.', ephemeral: true });
        const mode = action === 'sector_rules_edit' ? 'edit' : action === 'sector_rules_view' ? 'view' : 'publish';
        const customId = 'cia_rules_' + mode + '_pick';
        return i.reply({
          ephemeral: true,
          embeds: [embed(mode === 'edit' ? 'تعديل قوانين قطاع' : mode === 'view' ? 'عرض قوانين قطاع' : 'نشر قوانين قطاع', 'اختر القطاع المطلوب من القائمة.')],
          components: [row(sectorMenu(customId, 'اختر القطاع', i.guild))]
        });
      }

      if (i.isStringSelectMenu() && i.customId === 'cia_rules_edit_pick') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const sector = i.values[0];
        pendingEdit.set(i.user.id, { sector });
        const modal = new ModalBuilder().setCustomId('cia_rules_edit_modal').setTitle('تعديل قوانين القطاع');
        modal.addComponents(row(
          new TextInputBuilder().setCustomId('rules_text').setLabel('اكتب القوانين كاملة (حتى 3800 حرف)')
            .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(3800)
            .setValue(safeText(rules[sector] || GENERAL_TEXT.map((x, n) => (n + 1) + '. ' + x).join('\n')))
        ));
        return i.showModal(modal);
      }

      if (i.isStringSelectMenu() && i.customId === 'cia_rules_view_pick') {
        const sector = i.values[0];
        const value = rules[sector];
        const body = Array.isArray(value) ? value.map((law, n) => (n + 1) + '. ' + law.title + '\n' + law.body).join('\n\n') :
          (value || 'لا توجد قوانين مخصصة لهذا القطاع حتى الآن. يمكن للإدارة إضافتها من لوحة قوانين القطاعات.');
        return i.update({ embeds: [embed('قوانين ' + sector, safeText(body))], components: [row(button('cia_rules_back', 'العودة لقائمة القوانين'))] });
      }

      if (i.isButton() && i.customId === 'cia_rules_back') {
        return i.reply({ ephemeral: true, embeds: [embed('قوانين القطاعات', 'اختر عرض القوانين أو ارجع إلى لوحة التحكم لإدارتها.')], components: [row(button('cia_rules_show_general', 'القوانين العامة'))] });
      }

      if (i.isButton() && i.customId === 'cia_rules_show_general')
        return i.reply({ ephemeral: true, embeds: [generalPageEmbed(0)], components: generalViewComponents(0) });

      if (i.isStringSelectMenu() && i.customId === 'cia_rules_publish_pick') {
        if (!isAdmin(i)) return i.reply({ content: 'نشر قوانين القطاعات مخصص للإدارة.', ephemeral: true });
        pendingEdit.set(i.user.id, { sector: i.values[0] });
        const picker = new ChannelSelectMenuBuilder().setCustomId('cia_rules_publish_channel')
          .setPlaceholder('اختر قناة نشر القوانين')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return i.update({ embeds: [embed('اختيار قناة النشر', 'اختر القناة التي تريد نشر قوانين القطاع فيها.')], components: [row(picker)] });
      }

      if (i.isChannelSelectMenu() && i.customId === 'cia_rules_publish_channel') {
        if (!isAdmin(i)) return i.reply({ content: 'نشر قوانين القطاعات مخصص للإدارة.', ephemeral: true });
        const pendingItem = pendingEdit.get(i.user.id);
        pendingEdit.delete(i.user.id);
        const sector = pendingItem && pendingItem.sector;
        if (!sector) return i.reply({ content: 'انتهت صلاحية العملية. أعد اختيار القطاع.', ephemeral: true });
        const channel = i.guild.channels.cache.get(i.values[0]);
        if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type))
          return i.reply({ content: 'القناة المختارة غير صالحة.', ephemeral: true });
        const body = rules[sector] || 'لم تُضف قوانين مخصصة لهذا القطاع بعد.';
        await i.deferReply({ ephemeral: true });
        await channel.send({ embeds: [embed('قوانين ' + sector, safeText(body))] });
        return i.editReply({ content: 'تم نشر قوانين **' + sector + '** في ' + channel + '.' });
      }

      if (i.isModalSubmit() && i.customId === 'cia_rules_edit_modal') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const pendingItem = pendingEdit.get(i.user.id);
        pendingEdit.delete(i.user.id);
        const sector = pendingItem && pendingItem.sector;
        if (!sector) return i.reply({ content: 'انتهت صلاحية التعديل. أعد اختيار القطاع.', ephemeral: true });
        const text = i.fields.getTextInputValue('rules_text').trim();
        if (!text) return i.reply({ content: 'لا يمكن حفظ قائمة قوانين فارغة.', ephemeral: true });
        rules[sector] = text;
        await i.deferReply({ ephemeral: true });
        await save();
        return i.editReply({ embeds: [embed('تم حفظ قوانين ' + sector, 'تم حفظ القوانين بنجاح. يمكنك الآن عرضها أو نشرها في قناة تختارها.')], components: [row(button('cia_rules_show_general', 'عرض القوانين العامة'))] });
      }
    } catch (error) {
      console.error('CIA sector rules interaction error:', error);
      if (i.isRepliable() && !i.replied && !i.deferred) {
        i.reply({ content: 'تعذر تنفيذ القوانين. راجع صلاحيات البوت وسجلات الاستضافة.', ephemeral: true }).catch(() => {});
      } else if (i.isRepliable() && i.deferred) {
        i.editReply({ content: 'تعذر تنفيذ القوانين. راجع سجلات الاستضافة.' }).catch(() => {});
      }
    }
  });

  load();
};
