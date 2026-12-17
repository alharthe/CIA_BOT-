const fs = require('node:fs');
const path = require('node:path');
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle,
  StringSelectMenuBuilder, ChannelSelectMenuBuilder,
  ChannelType, PermissionFlagsBits
} = require('discord.js');

module.exports = function registerCIAFeatures(client) {
  const FILE = process.env.CIA_FEATURES_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'cia-features.json');
  const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID || '';
  const blank = () => ({ tickets: {}, activations: [], identities: {}, summons: [], welcome: {} });
  let data = blank();

  function load() {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      if (fs.existsSync(FILE)) data = { ...blank(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
      else save();
    } catch (e) {
      console.error('CIA features database load failed:', e);
      data = blank();
    }
  }
  function save() {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, FILE);
  }
  function admin(i) {
    return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
      i.member?.permissions?.has(PermissionFlagsBits.Administrator) ||
      (ADMIN_ROLE_ID && i.member?.roles?.cache?.has(ADMIN_ROLE_ID)));
  }
  function embed(title, description) {
    return new EmbedBuilder().setColor(0xC9A227)
      .setTitle('C.I.A  |  CENTRAL INTELLIGENCE AGENCY')
      .setDescription('**' + title + '**\n\n' + description)
      .setFooter({ text: 'C.I.A • CENTRAL INTELLIGENCE AGENCY' }).setTimestamp();
  }
  function btn(id, label, style) {
    return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style || ButtonStyle.Secondary);
  }
  function row(...items) { return new ActionRowBuilder().addComponents(...items); }
  function modalText(id, label, style, required, max) {
    return new TextInputBuilder().setCustomId(id).setLabel(label)
      .setStyle(style || TextInputStyle.Short).setRequired(required !== false).setMaxLength(max || 100);
  }
  function channelPicker(id, placeholder) {
    return new ChannelSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder)
      .setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1);
  }
  function adminOnly(i) {
    if (admin(i)) return true;
    i.reply({ content: 'هذا الإجراء مخصص لإدارة C.I.A.', ephemeral: true }).catch(() => {});
    return false;
  }
  function validId(value) { return /^\d{17,22}$/.test(value); }

  client.on('interactionCreate', async i => {
    try {
      if (i.isButton()) {
        const id = i.customId;

        if (id === 'tickets_panel' || id === 'activation_panel' || id === 'identity_panel') {
          if (!adminOnly(i)) return;
          const kind = id === 'tickets_panel' ? 'tickets' : id === 'activation_panel' ? 'activation' : 'identity';
          const pickerId = 'xf_publish_' + kind;
          const title = kind === 'tickets' ? 'نشر لوحة التذاكر' : kind === 'activation' ? 'نشر لوحة التفعيل' : 'نشر لوحة الهويات';
          return i.reply({ ephemeral: true, embeds: [embed(title, 'اختر القناة التي تريد نشر اللوحة فيها.')], components: [row(channelPicker(pickerId, 'اختر قناة نصية'))] });
        }

        if (id === 'activation_review') {
          if (!adminOnly(i)) return;
          const pending = data.activations.filter(x => x.status === 'قيد المراجعة').slice(0, 25);
          if (!pending.length) return i.reply({ content: 'لا توجد طلبات تفعيل قيد المراجعة.', ephemeral: true });
          const menu = new StringSelectMenuBuilder().setCustomId('xf_activation_pick')
            .setPlaceholder('اختر طلب التفعيل')
            .addOptions(pending.map(x => ({ label: (x.character || 'طلب تفعيل').slice(0, 90), description: 'من العضو ' + x.userId, value: x.id })));
          return i.reply({ ephemeral: true, embeds: [embed('طلبات التفعيل', 'اختر طلبًا لمراجعته.')], components: [row(menu)] });
        }

        if (id === 'activation_apply') {
          const m = new ModalBuilder().setCustomId('xf_activation_modal').setTitle('طلب تفعيل C.I.A')
            .addComponents(
              row(modalText('character', 'اسم الشخصية', TextInputStyle.Short, true, 50)),
              row(modalText('reason', 'سبب طلب التفعيل', TextInputStyle.Paragraph, true, 500))
            );
          return i.showModal(m);
        }

        if (id === 'identity_create') {
          const mine = data.identities[i.user.id] || [];
          if (mine.length >= 4) return i.reply({ content: 'وصلت للحد الأقصى: 4 هويات لكل عضو.', ephemeral: true });
          const m = new ModalBuilder().setCustomId('xf_identity_modal').setTitle('إنشاء هوية جديدة')
            .addComponents(
              row(modalText('character', 'اسم الشخصية', TextInputStyle.Short, true, 50)),
              row(modalText('age', 'العمر', TextInputStyle.Short, true, 3)),
              row(modalText('city', 'مدينة الميلاد', TextInputStyle.Short, true, 50)),
              row(modalText('gender', 'الجنس', TextInputStyle.Short, true, 20))
            );
          return i.showModal(m);
        }

        if (id === 'identity_view') {
          const list = data.identities[i.user.id] || [];
          const body = list.map((x, n) => (n + 1) + '. **' + x.character + '** — رقم الهوية: ' + x.number +
            '\nالعمر: ' + x.age + ' | الميلاد: ' + x.city + ' | الجنس: ' + x.gender).join('\n\n');
          return i.reply({ ephemeral: true, embeds: [embed('هوياتي', body || 'لا توجد هويات مسجلة لك حتى الآن.')] });
        }

        if (id === 'summons_create') {
          if (!adminOnly(i)) return;
          const m = new ModalBuilder().setCustomId('xf_summons_modal').setTitle('إرسال استدعاء رسمي')
            .addComponents(
              row(modalText('target_id', 'معرّف العضو في Discord', TextInputStyle.Short, true, 22)),
              row(modalText('reason', 'سبب الاستدعاء', TextInputStyle.Paragraph, true, 500))
            );
          return i.showModal(m);
        }

        if (id === 'welcome_setup') {
          if (!adminOnly(i)) return;
          return i.reply({ ephemeral: true, embeds: [embed('إعداد الترحيب', 'اختر القناة التي تُرسل فيها رسالة الترحيب تلقائيًا عند دخول عضو جديد.')], components: [row(channelPicker('xf_welcome_channel', 'اختر قناة الترحيب'))] });
        }

        if (id === 'ticket_open') {
          await i.deferReply({ ephemeral: true });
          const existing = Object.values(data.tickets).find(t => t.guildId === i.guild.id && t.ownerId === i.user.id && t.status === 'مفتوحة');
          if (existing) return i.editReply({ content: 'لديك تذكرة مفتوحة بالفعل: <#' + existing.channelId + '>' });
          const overwrites = [
            { id: i.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            { id: i.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] }
          ];
          if (ADMIN_ROLE_ID && i.guild.roles.cache.has(ADMIN_ROLE_ID)) {
            overwrites.push({ id: ADMIN_ROLE_ID, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
          }
          const ch = await i.guild.channels.create({
            name: ('ticket-' + i.user.username).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 90),
            type: ChannelType.GuildText, permissionOverwrites: overwrites,
            reason: 'C.I.A private support ticket'
          });
          data.tickets[ch.id] = { guildId: i.guild.id, channelId: ch.id, ownerId: i.user.id, claimedBy: null, status: 'مفتوحة', createdAt: new Date().toISOString() };
          save();
          await ch.send({
            embeds: [embed('تذكرة جديدة', 'صاحب التذكرة: <@' + i.user.id + '>\nاكتب طلبك هنا، وسيقوم الفريق المختص بمتابعته.')],
            components: [row(btn('ticket_claim', 'استلام التذكرة', ButtonStyle.Primary), btn('ticket_transfer', 'تحويل التذكرة'), btn('ticket_close', 'إغلاق التذكرة', ButtonStyle.Danger))]
          });
          return i.editReply({ content: 'تم فتح تذكرتك: ' + ch });
        }

        if (['ticket_claim', 'ticket_transfer', 'ticket_close'].includes(id)) {
          const ticket = data.tickets[i.channelId];
          if (!ticket || ticket.status !== 'مفتوحة') return i.reply({ content: 'هذه التذكرة غير مفتوحة أو غير مسجلة.', ephemeral: true });
          if (!admin(i)) return i.reply({ content: 'إدارة التذكرة متاحة لفريق الإدارة فقط.', ephemeral: true });
          if (id === 'ticket_claim') {
            ticket.claimedBy = i.user.id; save();
            return i.reply({ content: 'تم استلام التذكرة بواسطة ' + i.user + '.', ephemeral: false });
          }
          if (id === 'ticket_transfer') {
            const m = new ModalBuilder().setCustomId('xf_ticket_transfer_' + i.channelId).setTitle('تحويل التذكرة')
              .addComponents(row(modalText('target_id', 'معرّف الموظف المستلم', TextInputStyle.Short, true, 22)));
            return i.showModal(m);
          }
          ticket.status = 'مغلقة'; ticket.closedBy = i.user.id; ticket.closedAt = new Date().toISOString();
          await i.channel.permissionOverwrites.edit(ticket.ownerId, { SendMessages: false }).catch(() => {});
          await i.channel.setName(('closed-' + i.channel.name).slice(0, 100)).catch(() => {});
          save();
          return i.reply({ content: 'تم إغلاق التذكرة. بقيت القناة محفوظة للمراجعة.', ephemeral: false });
        }
      }

      if (i.isChannelSelectMenu()) {
        const id = i.customId, channel = i.guild.channels.cache.get(i.values[0]);
        if (id.startsWith('xf_publish_')) {
          if (!adminOnly(i)) return;
          if (!channel || channel.type !== ChannelType.GuildText) return i.reply({ content: 'اختر قناة نصية صالحة.', ephemeral: true });
          const kind = id.slice('xf_publish_'.length);
          let payload;
          if (kind === 'tickets') payload = {
            embeds: [embed('الدعم والتذاكر', 'اضغط الزر بالأسفل لفتح تذكرة خاصة مع فريق C.I.A.')],
            components: [row(btn('ticket_open', 'فتح تذكرة', ButtonStyle.Primary))]
          };
          else if (kind === 'activation') payload = {
            embeds: [embed('تفعيل العضوية', 'لإرسال طلب التفعيل، اضغط الزر بالأسفل واملأ البيانات المطلوبة.')],
            components: [row(btn('activation_apply', 'طلب تفعيل', ButtonStyle.Success))]
          };
          else payload = {
            embeds: [embed('نظام الهويات', 'أنشئ هويتك أو اعرض الهويات المسجلة باسمك. الحد الأقصى 4 هويات.')],
            components: [row(btn('identity_create', 'إنشاء هوية', ButtonStyle.Success), btn('identity_view', 'هوياتي', ButtonStyle.Secondary))]
          };
          await channel.send(payload);
          return i.reply({ content: 'تم نشر اللوحة في ' + channel + '.', ephemeral: true });
        }
        if (id === 'xf_welcome_channel') {
          if (!adminOnly(i)) return;
          if (!channel || channel.type !== ChannelType.GuildText) return i.reply({ content: 'اختر قناة نصية صالحة.', ephemeral: true });
          data.welcome[i.guild.id] = { channelId: channel.id, enabled: true };
          save();
          return i.reply({ content: 'تم تفعيل الترحيب في ' + channel + '.', ephemeral: true });
        }
      }

      if (i.isStringSelectMenu()) {
        if (i.customId === 'xf_activation_pick') {
          if (!adminOnly(i)) return;
          const req = data.activations.find(x => x.id === i.values[0]);
          if (!req) return i.reply({ content: 'لم يتم العثور على الطلب.', ephemeral: true });
          return i.reply({ ephemeral: true, embeds: [embed('مراجعة طلب التفعيل', 'العضو: <@' + req.userId + '>\nالشخصية: ' + req.character + '\nالسبب: ' + req.reason + '\nالحالة: ' + req.status)],
            components: [row(btn('xf_activation_approve_' + req.id, 'قبول', ButtonStyle.Success), btn('xf_activation_reject_' + req.id, 'رفض', ButtonStyle.Danger))] });
        }
      }

      if (i.isButton() && (i.customId.startsWith('xf_activation_approve_') || i.customId.startsWith('xf_activation_reject_'))) {
        if (!adminOnly(i)) return;
        const approve = i.customId.startsWith('xf_activation_approve_');
        const reqId = i.customId.slice(approve ? 'xf_activation_approve_'.length : 'xf_activation_reject_'.length);
        const req = data.activations.find(x => x.id === reqId);
        if (!req || req.status !== 'قيد المراجعة') return i.reply({ content: 'تمت مراجعة الطلب أو لم يعد موجودًا.', ephemeral: true });
        req.status = approve ? 'مقبول' : 'مرفوض'; req.reviewedBy = i.user.id; req.reviewedAt = new Date().toISOString();
        save();
        try { const u = await client.users.fetch(req.userId); await u.send('تم تحديث طلب تفعيلك في C.I.A إلى: ' + req.status + '.'); } catch {}
        return i.reply({ content: 'تم تحديث حالة الطلب إلى ' + req.status + '.', ephemeral: true });
      }

      if (i.isModalSubmit()) {
        const id = i.customId;
        if (id === 'xf_activation_modal') {
          data.activations.unshift({ id: String(Date.now()), userId: i.user.id,
            character: i.fields.getTextInputValue('character').trim(),
            reason: i.fields.getTextInputValue('reason').trim(),
            status: 'قيد المراجعة', createdAt: new Date().toISOString() });
          save();
          return i.reply({ content: 'تم استلام طلب التفعيل وهو قيد المراجعة.', ephemeral: true });
        }
        if (id === 'xf_identity_modal') {
          const list = data.identities[i.user.id] || [];
          if (list.length >= 4) return i.reply({ content: 'وصلت للحد الأقصى: 4 هويات.', ephemeral: true });
          const number = 'CIA-' + String(Date.now()).slice(-8);
          const identity = { number, character: i.fields.getTextInputValue('character').trim(),
            age: i.fields.getTextInputValue('age').trim(), city: i.fields.getTextInputValue('city').trim(),
            gender: i.fields.getTextInputValue('gender').trim(), createdAt: new Date().toISOString() };
          list.push(identity); data.identities[i.user.id] = list; save();
          return i.reply({ ephemeral: true, embeds: [embed('تم إنشاء الهوية', '**رقم الهوية:** ' + number +
            '\n**الاسم:** ' + identity.character + '\n**العمر:** ' + identity.age +
            '\n**مدينة الميلاد:** ' + identity.city + '\n**الجنس:** ' + identity.gender)] });
        }
        if (id === 'xf_summons_modal') {
          if (!adminOnly(i)) return;
          const target = i.fields.getTextInputValue('target_id').trim();
          const reason = i.fields.getTextInputValue('reason').trim();
          if (!validId(target)) return i.reply({ content: 'معرّف العضو غير صحيح.', ephemeral: true });
          let user;
          try { user = await client.users.fetch(target); } catch { return i.reply({ content: 'لم أتمكن من العثور على العضو.', ephemeral: true }); }
          data.summons.unshift({ id: String(Date.now()), guildId: i.guild.id, userId: target, reason,
            sentBy: i.user.id, createdAt: new Date().toISOString() });
          data.summons = data.summons.slice(0, 200); save();
          let dmSent = true;
          try { await user.send({ embeds: [embed('استدعاء رسمي من C.I.A', 'تم استدعاؤك لمراجعة الإدارة.\n**السبب:** ' + reason)] }); }
          catch { dmSent = false; }
          return i.reply({ content: dmSent ? 'تم تسجيل الاستدعاء وإرساله في الخاص.' : 'تم تسجيل الاستدعاء، لكن تعذر إرسال الخاص للعضو بسبب إعدادات الخصوصية.', ephemeral: true });
        }
        if (id.startsWith('xf_ticket_transfer_')) {
          const ticketId = id.slice('xf_ticket_transfer_'.length), ticket = data.tickets[ticketId];
          if (!ticket || ticket.status !== 'مفتوحة') return i.reply({ content: 'التذكرة غير متاحة للتحويل.', ephemeral: true });
          if (!admin(i)) return i.reply({ content: 'هذا الإجراء مخصص للإدارة.', ephemeral: true });
          const targetId = i.fields.getTextInputValue('target_id').trim();
          if (!validId(targetId)) return i.reply({ content: 'معرّف الموظف غير صحيح.', ephemeral: true });
          let member;
          try { member = await i.guild.members.fetch(targetId); } catch { return i.reply({ content: 'لم يتم العثور على الموظف داخل السيرفر.', ephemeral: true }); }
          await i.channel.permissionOverwrites.edit(member.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
          ticket.assignedTo = member.id; ticket.transferredBy = i.user.id; save();
          return i.reply({ content: 'تم تحويل التذكرة وإضافة ' + member + ' إلى القناة.', ephemeral: true });
        }
      }
    } catch (error) {
      console.error('CIA feature interaction error:', error);
      if (i.isRepliable() && !i.replied && !i.deferred) {
        i.reply({ content: 'تعذر تنفيذ العملية. تحقق من صلاحيات البوت وسجلات الاستضافة.', ephemeral: true }).catch(() => {});
      }
    }
  });

  client.on('guildMemberAdd', async member => {
    try {
      const setting = data.welcome[member.guild.id];
      if (!setting || !setting.enabled) return;
      const channel = member.guild.channels.cache.get(setting.channelId);
      if (!channel || channel.type !== ChannelType.GuildText) return;
      await channel.send({ embeds: [embed('مرحبًا بك في C.I.A', 'أهلًا ' + member + '، نرحب بانضمامك إلى السيرفر. يرجى الاطلاع على التعليمات والتواصل مع الإدارة عند الحاجة.')] });
    } catch (error) {
      console.error('CIA welcome message error:', error);
    }
  });

  load();
};
