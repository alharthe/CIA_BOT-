const fs = require('node:fs');
const path = require('node:path');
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
  const GENERAL = '1. الالتزام بالتسلسل الإداري واحترام الرتب والمسؤوليات.\n' +
    '2. تنفيذ التعليمات الإدارية الواضحة، وطلب التوضيح عند وجود تعارض.\n' +
    '3. يمنع استغلال الصلاحيات أو الرتبة لتحقيق مصالح شخصية.\n' +
    '4. المحافظة على سرية معلومات القطاع وعدم نشر بيانات الأعضاء أو السجلات خارج القنوات المصرح بها.\n' +
    '5. يمنع انتحال صفة مسؤول أو استخدام اسم القطاع دون تصريح.\n' +
    '6. الالتزام بالأدب والاحترام ومنع الإساءة أو التمييز أو إثارة النزاعات.\n' +
    '7. استخدام قنوات القطاع للغرض المخصص لها، وعدم إغراقها بالرسائل.\n' +
    '8. توثيق القرارات الإدارية المهمة ورفع الملاحظات عبر القنوات المعتمدة.\n' +
    '9. المحافظة على ممتلكات وموارد القطاع وعدم استخدامها دون إذن.\n' +
    '10. الالتزام بالحضور والاجتماعات والمواعيد المعلنة، أو تقديم عذر عند التعذر.\n' +
    '11. يمنع نشر الشائعات أو المعلومات غير المؤكدة باسم القطاع.\n' +
    '12. عند وقوع خلاف، يُرفع للمسؤول المختص ويُمنع التصعيد أو رد الخطأ بالخطأ.\n' +
    '13. تخضع المخالفات للمراجعة العادلة، ويحق للعضو توضيح موقفه قبل اعتماد الإجراء الإداري.';
  const blank = () => ({ 'القوانين العامة لجميع القطاعات': GENERAL });
  let rules = blank();
  const pending = new Map();

  function save() {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(rules, null, 2));
    fs.renameSync(tmp, FILE);
  }
  function load() {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      if (fs.existsSync(FILE)) rules = { ...blank(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
      else save();
    } catch (error) {
      console.error('CIA sector rules load failed:', error);
      rules = blank();
    }
  }
  function isAdmin(i) {
    return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
      i.member?.permissions?.has(PermissionFlagsBits.Administrator) ||
      (ADMIN_ROLE_ID && i.member?.roles?.cache?.has(ADMIN_ROLE_ID)));
  }
  function embed(title, body) {
    return new EmbedBuilder().setColor(0xC9A227)
      .setTitle('C.I.A  |  CENTRAL INTELLIGENCE AGENCY')
      .setDescription('**' + title + '**\n\n' + body)
      .setFooter({ text: 'C.I.A • قوانين القطاعات' }).setTimestamp();
  }
  function row(...items) { return new ActionRowBuilder().addComponents(...items); }
  function button(id, label, style = ButtonStyle.Secondary) {
    return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  }
  function sectors(guild) {
    let names = [];
    try {
      if (fs.existsSync(DATA_FILE)) {
        const db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        if (Array.isArray(db.sectors)) names = db.sectors;
      }
    } catch (error) {
      console.error('CIA sectors read failed:', error);
    }
    return [...new Set(['القوانين العامة لجميع القطاعات', ...names, ...Object.keys(rules)])].slice(0, 25);
  }
  function sectorMenu(customId, placeholder, guild) {
    const options = sectors(guild).map(name => ({
      label: name.slice(0, 100),
      value: name.slice(0, 100),
      description: 'عرض أو إدارة قوانين ' + name
    }));
    return new StringSelectMenuBuilder().setCustomId(customId)
      .setPlaceholder(placeholder).addOptions(options);
  }
  function safeText(value) {
    return String(value || '').slice(0, 3800);
  }

  client.on('interactionCreate', async i => {
    try {
      if (i.isStringSelectMenu() && i.customId === 'cia_action_select' &&
          ['general_rules_view', 'general_rules_edit', 'general_rules_publish'].includes(i.values[0])) {
        const action = i.values[0];
        if (action !== 'general_rules_view' && !isAdmin(i)) {
          return i.reply({ content: 'إدارة القوانين العامة مخصصة للإدارة.', ephemeral: true });
        }
        if (action === 'general_rules_view') {
          return i.reply({ ephemeral: true, embeds: [embed('القوانين العامة لجميع القطاعات', safeText(rules['القوانين العامة لجميع القطاعات'] || GENERAL))] });
        }
        if (action === 'general_rules_edit') {
          const modal = new ModalBuilder().setCustomId('cia_general_rules_edit_modal').setTitle('تعديل القوانين العامة');
          modal.addComponents(row(
            new TextInputBuilder().setCustomId('rules_text')
              .setLabel('اكتب القوانين العامة (حتى 3800 حرف)')
              .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(3800)
              .setValue(safeText(rules['القوانين العامة لجميع القطاعات'] || GENERAL))
          ));
          return i.showModal(modal);
        }
        const picker = new ChannelSelectMenuBuilder().setCustomId('cia_general_rules_publish_channel')
          .setPlaceholder('اختر قناة نشر القوانين العامة')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return i.reply({
          ephemeral: true,
          embeds: [embed('نشر القوانين العامة', 'اختر القناة التي تريد نشر القوانين العامة فيها.')],
          components: [row(picker)]
        });
      }

      if (i.isChannelSelectMenu() && i.customId === 'cia_general_rules_publish_channel') {
        if (!isAdmin(i)) return i.reply({ content: 'نشر القوانين مخصص للإدارة.', ephemeral: true });
        const channel = i.guild.channels.cache.get(i.values[0]);
        if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
          return i.reply({ content: 'القناة المختارة غير صالحة.', ephemeral: true });
        }
        const body = rules['القوانين العامة لجميع القطاعات'] || GENERAL;
        await channel.send({ embeds: [embed('القوانين العامة لجميع القطاعات', safeText(body))] });
        return i.reply({ content: 'تم نشر القوانين العامة في ' + channel + '.', ephemeral: true });
      }

      if (i.isModalSubmit() && i.customId === 'cia_general_rules_edit_modal') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const text = i.fields.getTextInputValue('rules_text').trim();
        if (!text) return i.reply({ content: 'لا يمكن حفظ قوانين فارغة.', ephemeral: true });
        rules['القوانين العامة لجميع القطاعات'] = text;
        save();
        return i.reply({ ephemeral: true, embeds: [embed('تم حفظ القوانين العامة', 'تم حفظ القوانين العامة بنجاح.') ] });
      }

      if (i.isStringSelectMenu() && i.customId === 'cia_action_select' &&
          ['sector_rules_edit', 'sector_rules_view', 'sector_rules_publish'].includes(i.values[0])) {
        const action = i.values[0];
        if (action === 'sector_rules_edit' && !isAdmin(i)) {
          return i.reply({ content: 'تعديل قوانين القطاعات مخصص للإدارة.', ephemeral: true });
        }
        const mode = action === 'sector_rules_edit' ? 'edit' : action === 'sector_rules_view' ? 'view' : 'publish';
        const customId = 'cia_rules_' + mode + '_pick';
        return i.reply({
          ephemeral: true,
          embeds: [embed(mode === 'edit' ? 'تعديل قوانين قطاع' : mode === 'view' ? 'عرض قوانين قطاع' : 'نشر قوانين قطاع',
            'اختر القطاع المطلوب من القائمة.')],
          components: [row(sectorMenu(customId, 'اختر القطاع', i.guild))]
        });
      }

      if (i.isStringSelectMenu() && i.customId === 'cia_rules_edit_pick') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const sector = i.values[0];
        pending.set(i.user.id, sector);
        const modal = new ModalBuilder().setCustomId('cia_rules_edit_modal').setTitle('تعديل قوانين القطاع');
        modal.addComponents(row(
          new TextInputBuilder().setCustomId('rules_text')
            .setLabel('اكتب القوانين كاملة (حتى 3800 حرف)')
            .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(3800)
            .setValue(safeText(rules[sector] || GENERAL))
        ));
        return i.showModal(modal);
      }

      if (i.isStringSelectMenu() && i.customId === 'cia_rules_view_pick') {
        const sector = i.values[0];
        const body = rules[sector] || 'لا توجد قوانين مخصصة لهذا القطاع حتى الآن. يمكن للإدارة إضافتها من لوحة قوانين القطاعات.';
        return i.update({
          embeds: [embed('قوانين ' + sector, safeText(body))],
          components: [row(button('cia_rules_back', 'العودة لقائمة القوانين'))]
        });
      }

      if (i.isButton() && i.customId === 'cia_rules_back') {
        return i.reply({
          ephemeral: true,
          embeds: [embed('قوانين القطاعات', 'اختر عرض القوانين أو ارجع إلى لوحة التحكم لإدارتها.')],
          components: [row(button('cia_rules_show_general', 'القوانين العامة'))]
        });
      }

      if (i.isButton() && i.customId === 'cia_rules_show_general') {
        return i.reply({ ephemeral: true, embeds: [embed('القوانين العامة لجميع القطاعات', safeText(rules['القوانين العامة لجميع القطاعات'] || GENERAL))] });
      }

      if (i.isStringSelectMenu() && i.customId === 'cia_rules_publish_pick') {
        if (!isAdmin(i)) return i.reply({ content: 'نشر القوانين مخصص للإدارة.', ephemeral: true });
        pending.set(i.user.id, i.values[0]);
        const picker = new ChannelSelectMenuBuilder().setCustomId('cia_rules_publish_channel')
          .setPlaceholder('اختر قناة نشر القوانين')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return i.update({
          embeds: [embed('اختيار قناة النشر', 'اختر القناة التي تريد نشر قوانين القطاع فيها.')],
          components: [row(picker)]
        });
      }

      if (i.isChannelSelectMenu() && i.customId === 'cia_rules_publish_channel') {
        if (!isAdmin(i)) return i.reply({ content: 'نشر القوانين مخصص للإدارة.', ephemeral: true });
        const sector = pending.get(i.user.id);
        pending.delete(i.user.id);
        if (!sector) return i.reply({ content: 'انتهت صلاحية العملية. أعد اختيار القطاع.', ephemeral: true });
        const channel = i.guild.channels.cache.get(i.values[0]);
        if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
          return i.reply({ content: 'القناة المختارة غير صالحة.', ephemeral: true });
        }
        const body = rules[sector] || 'لم تُضف قوانين مخصصة لهذا القطاع بعد.';
        await channel.send({ embeds: [embed('قوانين ' + sector, safeText(body))] });
        return i.reply({ content: 'تم نشر قوانين **' + sector + '** في ' + channel + '.', ephemeral: true });
      }

      if (i.isModalSubmit() && i.customId === 'cia_rules_edit_modal') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const sector = pending.get(i.user.id);
        pending.delete(i.user.id);
        if (!sector) return i.reply({ content: 'انتهت صلاحية التعديل. أعد اختيار القطاع.', ephemeral: true });
        const text = i.fields.getTextInputValue('rules_text').trim();
        if (!text) return i.reply({ content: 'لا يمكن حفظ قائمة قوانين فارغة.', ephemeral: true });
        rules[sector] = text;
        save();
        return i.reply({
          ephemeral: true,
          embeds: [embed('تم حفظ قوانين ' + sector, 'تم حفظ القوانين بنجاح. يمكنك الآن عرضها أو نشرها في قناة تختارها.')],
          components: [row(button('cia_rules_show_general', 'عرض القوانين العامة'))]
        });
      }
    } catch (error) {
      console.error('CIA sector rules interaction error:', error);
      if (i.isRepliable() && !i.replied && !i.deferred) {
        i.reply({ content: 'تعذر تنفيذ قوانين القطاع. راجع صلاحيات البوت وسجلات الاستضافة.', ephemeral: true }).catch(() => {});
      }
    }
  });

  load();
};
