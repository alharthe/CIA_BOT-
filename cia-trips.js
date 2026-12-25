const fs = require('node:fs');
const path = require('node:path');
const { createCIAEmbed } = require('./cia-theme');
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle,
  StringSelectMenuBuilder, ChannelSelectMenuBuilder, ChannelType,
  PermissionFlagsBits
} = require('discord.js');

module.exports = function registerCIATrips(client) {
  const FILE = process.env.CIA_TRIPS_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'cia-trips.json');
  const blank = () => ({ channels: { news: null, current: null, log: null }, active: [], reports: [] });
  let db = blank();
  const pendingReports = new Map();

  function load() {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      if (fs.existsSync(FILE)) db = { ...blank(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
      db.channels = { ...blank().channels, ...(db.channels || {}) };
      db.active = Array.isArray(db.active) ? db.active : [];
      db.reports = Array.isArray(db.reports) ? db.reports : [];
    } catch (error) {
      console.error('CIA trips database load failed:', error);
      db = blank();
    }
  }
  let saveQueue = Promise.resolve();
  function save() {
    const snapshot = JSON.stringify(db, null, 2);
    saveQueue = saveQueue.then(async () => {
      await fs.promises.mkdir(path.dirname(FILE), { recursive: true });
      const temp = FILE + '.' + process.pid + '.tmp';
      await fs.promises.writeFile(temp, snapshot);
      await fs.promises.rename(temp, FILE);
    }).catch(error => console.error('CIA trips save failed:', error));
    return saveQueue;
  }
  function isAdmin(i) {
    if (i.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
        i.member?.permissions?.has(PermissionFlagsBits.Administrator)) return true;
    const adminRoleId = process.env.ADMIN_ROLE_ID || '';
    if (!adminRoleId || !i.member?.guild?.roles?.cache) return false;
    const adminRole = i.member.guild.roles.cache.get(adminRoleId);
    if (!adminRole) return false;
    const highestRole = i.member.roles?.highest;
    return Boolean(highestRole && highestRole.comparePositionTo(adminRole) >= 0);
  }
  function embed(title, description) {
    return createCIAEmbed(title, description, null, 'C.I.A • الرحلات والتقارير');
  }
  function row(...items) { return new ActionRowBuilder().addComponents(...items); }
  function button(id, label, style = ButtonStyle.Secondary) {
    return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  }
  function field(id, label, style = TextInputStyle.Paragraph, max = 900, required = true, placeholder) {
    const input = new TextInputBuilder().setCustomId(id).setLabel(label)
      .setStyle(style).setRequired(required).setMaxLength(max);
    if (placeholder) input.setPlaceholder(placeholder.slice(0, 100));
    return input;
  }
  function channelName(guild, id) {
    const channel = id && guild.channels.cache.get(id);
    return channel && channel.type === ChannelType.GuildText ? channel : null;
  }

  client.on('interactionCreate', async i => {
    try {
      if (i.isButton()) {
        if (['trip_create', 'trip_finish', 'trip_history', 'trip_channels_setup'].includes(i.customId) && !isAdmin(i)) {
          return i.reply({ content: 'هذا الإجراء مخصص لإدارة C.I.A.', ephemeral: true });
        }
        if (i.customId === 'trip_create') {
          const modal = new ModalBuilder().setCustomId('trip_create_modal').setTitle('✈️ إنشاء رحلة جديدة');
          modal.addComponents(
            row(field('owner', 'اسم صاحب الرحلة', TextInputStyle.Short, 80)),
            row(field('assistant', 'مساعد الرحلة', TextInputStyle.Short, 80)),
            row(field('time', 'وقت الرحلة', TextInputStyle.Short, 80)),
            row(field('news', 'أخبار الرحلة والإعلان', TextInputStyle.Paragraph, 900))
          );
          return i.showModal(modal);
        }
        if (i.customId === 'trip_finish') {
          const active = db.active.slice(0, 25);
          if (!active.length) return i.reply({ content: 'لا توجد رحلة حالية لإنهائها. أنشئ رحلة أولاً.', ephemeral: true });
          const menu = new StringSelectMenuBuilder().setCustomId('trip_finish_pick')
            .setPlaceholder('اختر الرحلة التي تريد إنهاءها')
            .addOptions(active.map(t => ({ label: (t.owner + ' — ' + t.time).slice(0, 100), description: ('الرحلة: ' + t.id).slice(0, 100), value: t.id })));
          return i.reply({ ephemeral: true, embeds: [embed('إنهاء رحلة', 'اختر الرحلة الحالية لكتابة تقريرها الكامل.')], components: [row(menu)] });
        }
        if (i.customId === 'trip_history') {
          const activeText = db.active.slice(0, 5).map(t => '• **' + t.owner + '** — ' + t.time + ' (قائمة حالية)').join('\n');
          const reportText = db.reports.slice(0, 8).map((r, n) =>
            (n + 1) + '. **' + r.owner + '** — ' + r.time + '\n   أنهى الرحلة: <@' + r.closedBy + '> • ' + new Date(r.closedAt).toLocaleString('ar-SA')
          ).join('\n\n');
          return i.reply({ ephemeral: true, embeds: [embed('سجل الرحلات', (activeText ? '**الرحلات الحالية**\n' + activeText + '\n\n' : '') + '**آخر التقارير المنجزة**\n' + (reportText || 'لا توجد تقارير محفوظة بعد.'))] });
        }
        if (i.customId === 'trip_channels_setup') {
          const picker = (key, label) => new ChannelSelectMenuBuilder().setCustomId('trip_channel_' + key)
            .setPlaceholder(label).setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1);
          return i.reply({ ephemeral: true, embeds: [embed('إعداد قنوات الرحلات', 'حدد القنوات الثلاث. يمكنك اختيار كل قناة بشكل مستقل.')], components: [
            row(picker('news', 'اختر قناة أخبار الرحلات')),
            row(picker('current', 'اختر قناة الرحلات الحالية'))
          ] });
        }
      }

      if (i.isChannelSelectMenu() && i.customId.startsWith('trip_channel_')) {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const key = i.customId.slice('trip_channel_'.length);
        if (!['news', 'current', 'log'].includes(key)) return;
        const channel = i.guild.channels.cache.get(i.values[0]);
        if (!channel || channel.type !== ChannelType.GuildText) return i.reply({ content: 'اختر قناة نصية صالحة.', ephemeral: true });
        db.channels[key] = channel.id; save();
        const labels = { news: 'أخبار الرحلات', current: 'الرحلات الحالية', log: 'سجل الرحلات' };
        return i.reply({ content: 'تم حفظ قناة **' + labels[key] + '**: ' + channel, ephemeral: true });
      }

      if (i.isStringSelectMenu() && i.customId === 'trip_finish_pick') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const trip = db.active.find(t => t.id === i.values[0]);
        if (!trip) return i.reply({ content: 'لم تعد هذه الرحلة ضمن الرحلات الحالية.', ephemeral: true });
        const modal = new ModalBuilder().setCustomId('trip_report_modal_' + trip.id).setTitle('تقرير إنهاء الرحلة');
        modal.addComponents(
          row(field('general', 'أحداث الرحلة العامة', TextInputStyle.Paragraph, 900, true)),
          row(field('military', 'العساكر: الأحداث والأفراد المتواجدون', TextInputStyle.Paragraph, 900, true)),
          row(field('cia', 'C.I.A: الأحداث والأفراد المتواجدون', TextInputStyle.Paragraph, 900, true)),
          row(field('ministry', 'وزارة الداخلية: الأحداث والأفراد', TextInputStyle.Paragraph, 900, true)),
          row(field('gangs', 'العصابات 1 و2 و3: أحداث وأفراد كل عصابة', TextInputStyle.Paragraph, 1800, true, 'العصابات الأولى: الأحداث — المتواجدون | الثانية: ... | الثالثة: ...'))
        );
        return i.showModal(modal);
      }

      if (i.isModalSubmit() && i.customId === 'trip_create_modal') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const trip = {
          id: String(Date.now()), owner: i.fields.getTextInputValue('owner').trim(),
          assistant: i.fields.getTextInputValue('assistant').trim(),
          time: i.fields.getTextInputValue('time').trim(),
          news: i.fields.getTextInputValue('news').trim(),
          createdBy: i.user.id, createdAt: new Date().toISOString()
        };
        db.active.unshift(trip); db.active = db.active.slice(0, 25); save();
        await i.deferReply({ ephemeral: true });
        const current = channelName(i.guild, db.channels.current);
        const news = channelName(i.guild, db.channels.news);
        const currentEmbed = embed('✈️ رحلة حالية', '**صاحب الرحلة:** ' + trip.owner +
          '\n**مساعد الرحلة:** ' + trip.assistant + '\n**الوقت:** ' + trip.time +
          '\n**الأخبار:** ' + trip.news + '\n**الحالة:** جارية');
        const newsEmbed = embed('📰 أخبار الرحلات', '**الرحلة:** ' + trip.owner +
          '\n**مساعد الرحلة:** ' + trip.assistant + '\n**الوقت:** ' + trip.time +
          '\n\n' + trip.news);
        if (current) await current.send({ embeds: [currentEmbed] });
        if (news) await news.send({ embeds: [newsEmbed] });
        const missing = [];
        if (!current) missing.push('الرحلات الحالية');
        if (!news) missing.push('أخبار الرحلات');
        return i.editReply({ content: 'تم تسجيل الرحلة.' +
          (current ? '\nنُشرت في ' + current + '.' : '') +
          (news ? '\nنُشر الإعلان في ' + news + '.' : '') +
          (missing.length ? '\nتنبيه: لم يتم تحديد قناة ' + missing.join(' و') + '. استخدم إعداد قنوات الرحلات.' : ''),
          ephemeral: true });
      }

      if (i.isModalSubmit() && i.customId.startsWith('trip_report_modal_')) {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
        const tripId = i.customId.slice('trip_report_modal_'.length);
        const index = db.active.findIndex(t => t.id === tripId);
        if (index < 0) return i.reply({ content: 'لم يتم العثور على الرحلة أو أنها أُنهيت مسبقًا.', ephemeral: true });
        const trip = db.active[index];
        const report = {
          ...trip, general: i.fields.getTextInputValue('general'),
          military: i.fields.getTextInputValue('military'),
          cia: i.fields.getTextInputValue('cia'),
          ministry: i.fields.getTextInputValue('ministry'),
          gangs: i.fields.getTextInputValue('gangs'),
          closedBy: i.user.id, closedAt: new Date().toISOString()
        };
        db.active.splice(index, 1);
        db.reports.unshift(report); db.reports = db.reports.slice(0, 100); save();
        await i.deferReply({ ephemeral: true });
        const reportEmbed = embed('📋 تقرير انتهاء الرحلة', [
          '**اسم الرحلة:** ' + report.owner,
          '**مساعد الرحلة:** ' + report.assistant,
          '**وقت الرحلة:** ' + report.time,
          '**من أنهى الرحلة:** <@' + i.user.id + '>',
          '**أحداث الرحلة العامة**\n' + report.general,
          '**العساكر — الأحداث والأفراد المتواجدون**\n' + report.military,
          '**C.I.A — الأحداث والأفراد المتواجدون**\n' + report.cia,
          '**وزارة الداخلية — الأحداث والأفراد المتواجدون**\n' + report.ministry,
          '**العصابات الأولى والثانية والثالثة — الأحداث والأفراد**\n' + report.gangs
        ].join('\n\n'));
        const logged = typeof client.ciaSendLog === 'function' ? await client.ciaSendLog({ embeds: [reportEmbed] }).catch(() => false) : false;
        return i.editReply({ content: 'تم إنهاء الرحلة وحفظ التقرير في سجل البوت.' +
          (logged ? '\\nنُشرت نسخة التقرير في قناة السجلات الموحدة.' : '\\nلم تحدد قناة السجلات الموحدة بعد؛ التقرير محفوظ ويمكن نشره بعد تحديدها.'),
          ephemeral: true });
      }
    } catch (error) {
      console.error('CIA trips interaction error:', error);
      if (i.isRepliable() && !i.replied && !i.deferred) {
        i.reply({ content: 'تعذر تنفيذ إجراء الرحلات. راجع سجلات الاستضافة.', ephemeral: true }).catch(() => {});
      } else if (i.isRepliable() && i.deferred) {
        i.editReply({ content: 'تعذر إكمال إجراء الرحلات. تم تسجيل الخطأ في سجلات البوت.' }).catch(() => {});
      } else if (i.isRepliable() && i.replied) {
        i.followUp({ content: 'تعذر إكمال إجراء الرحلات. تم تسجيل الخطأ في سجلات البوت.', ephemeral: true }).catch(() => {});
      }
    }
  });
  load();
};
