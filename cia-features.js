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


  const pendingWorldPhotos = new Map();
  async function renderNightCityCard(photoBuffer, data, kind) {
    const sharp = require('sharp'), size = 900;
    const esc = v => String(v || '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    const base = await sharp(photoBuffer).rotate().resize(size,size,{fit:'cover',position:sharp.strategy.attention}).png().toBuffer();
    const isId = kind === 'identity', title = isId ? 'هــويــة' : 'رخصــة';
    const fields = isId ? [['الاسم',data.name],['رقم الهوية',data.number],['البصمة',data.fingerprint],['الميلاد',data.birthDate+' - '+data.birthCity]] : [['الاسم',data.name],['نوع الرخصة',data.type],['رقم الرخصة',data.key],['الحالة',data.status]];
    const rows = fields.map((v,n)=>'<text x="55" y="'+(665+n*48)+'" font-size="27" fill="#f7e7bf">'+esc(v[0])+': '+esc(v[1])+'</text>').join('');
    const svg = Buffer.from('<svg width="900" height="900" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#080b12"/><stop offset="1" stop-color="#292015"/></linearGradient></defs><rect x="12" y="12" width="876" height="876" rx="42" fill="none" stroke="#c9a227" stroke-width="12"/><rect x="28" y="28" width="844" height="140" rx="28" fill="url(#g)"/><text x="450" y="83" text-anchor="middle" font-size="48" font-weight="bold" fill="#e7c46c">'+title+'</text><text x="450" y="128" text-anchor="middle" font-size="25" fill="#f5e6c5">NIGHT CITY • ROLEPLAY</text><rect x="28" y="610" width="844" height="262" rx="28" fill="url(#g)"/><rect x="45" y="625" width="810" height="232" rx="20" fill="none" stroke="#c9a227" stroke-width="2"/>'+rows+'</svg>');
    return sharp(base).composite([{input:svg}]).png().toBuffer();
  }
  client.on('messageCreate', async message => {
    try {
      if (message.author.bot || !message.guild) return;
      const pending = pendingWorldPhotos.get(message.author.id);
      if (!pending || pending.guildId !== message.guild.id || pending.channelId !== message.channelId || pending.expires < Date.now()) return;
      const file = message.attachments.find(x => x.contentType?.startsWith('image/') && x.size <= 8*1024*1024);
      if (!file) return message.reply('أرسل صورة PNG أو JPG أو WEBP بحجم أقل من 8MB.');
      const response = await fetch(file.url);
      if (!response.ok) throw new Error('portrait download failed');
      const buffer = Buffer.from(await response.arrayBuffer()), sharp = require('sharp'), meta = await sharp(buffer).metadata();
      if (!['jpeg','png','webp'].includes(meta.format)) return message.reply('الصيغ المدعومة PNG وJPG وWEBP فقط.');
      let data, kind;
      if (pending.kind === 'identity') {
        data = world.identities[pending.memberId]; if (!data) return;
        data.portraitUrl = file.url; kind = 'identity';
      } else {
        const identity = world.identities[pending.memberId], member = await message.guild.members.fetch(pending.memberId);
        const key='LIC-'+Date.now().toString().slice(-8);
        data={key,name:identity?.name || member.user.username,type:pending.licenseType,status:'سارية'};
        world.licenses[key]={key,memberId:pending.memberId,type:pending.licenseType,note:pending.licenseNote,portraitUrl:file.url,issuedBy:message.author.id,issuedAt:new Date().toISOString(),status:'سارية'};
        kind='license';
      }
      const png = await renderNightCityCard(buffer,data,kind);
      worldSave(); worldLog(message.author.id,'إصدار '+(kind==='identity'?'هوية':'رخصة')+' NIGHT CITY',kind==='identity'?data.number:data.key);
      pendingWorldPhotos.delete(message.author.id);
      return message.reply({content:'تم تجهيز بطاقة NIGHT CITY المربعة:',files:[{attachment:png,name:'night-city-'+kind+'.png'}]});
    } catch (e) { console.error('NIGHT CITY card generation failed:',e); message.reply('تعذر تجهيز البطاقة. حاول بصورة أوضح.').catch(()=>{}); }
  });

  // Shared RP identity, rescue, property deed and activity registry.
  const WORLD_FILE = process.env.CIA_WORLD_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'cia-world.json');
  const MEDIC_ROLE_ID = process.env.MEDIC_ROLE_ID || '';
  const worldBlank = () => ({ identities:{}, cards:{}, licenses:{}, rescues:{}, properties:{}, deeds:{}, activities:[], audit:[], counters:{identity:0,deed:0,property:0} });
  let world = worldBlank();

  function worldSave() {
    fs.mkdirSync(path.dirname(WORLD_FILE), { recursive:true });
    const tmp = WORLD_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(world, null, 2));
    fs.renameSync(tmp, WORLD_FILE);
  }
  function worldLoad() {
    try {
      fs.mkdirSync(path.dirname(WORLD_FILE), { recursive:true });
      if (fs.existsSync(WORLD_FILE)) {
        const old = JSON.parse(fs.readFileSync(WORLD_FILE, 'utf8'));
        world = { ...worldBlank(), ...old, counters:{ ...worldBlank().counters, ...(old.counters || {}) } };
      } else worldSave();
    } catch (e) { console.error('World data load failed:', e); world = worldBlank(); }
  }
  function worldLog(actorId, action, detail) {
    world.audit.unshift({ actorId, action, detail:String(detail || '').slice(0,400), at:new Date().toISOString() });
    world.audit = world.audit.slice(0,1000);
    worldSave();
  }
  function worldId(prefix, key, digits) {
    world.counters[key] = (world.counters[key] || 0) + 1;
    return prefix + String(world.counters[key]).padStart(digits, '0');
  }
  function worldEmbed(title, body, color = 0xC9A227, imageUrl) {
    const e = new EmbedBuilder().setColor(color).setTitle('CENTRAL ROLEPLAY SYSTEM')
      .setDescription('**' + title + '**\n\n' + body)
      .setFooter({ text:'C.I.A • وزارة الداخلية • السجل المركزي' }).setTimestamp();
    if (imageUrl && /^https?:\/\//i.test(imageUrl)) e.setImage(imageUrl);
    return e;
  }
  function worldBtn(id, label, style = ButtonStyle.Secondary) { return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style); }
  function worldRow(...items) { return new ActionRowBuilder().addComponents(...items); }
  function worldInput(id,label,style=TextInputStyle.Short,required=true,max=100,placeholder) {
    const x = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setMaxLength(max);
    if (placeholder) x.setPlaceholder(placeholder);
    return x;
  }
  function worldUrl(s) { try { return ['http:','https:'].includes(new URL(s).protocol); } catch { return false; } }
  function worldMedic(i) { return admin(i) || Boolean(MEDIC_ROLE_ID && i.member?.roles?.cache?.has(MEDIC_ROLE_ID)); }
  function worldIdentityText(uid) {
    const x = world.identities[uid];
    if (!x) return 'لا توجد هوية مسجلة.';
    return '**الاسم:** ' + x.name + '\n**رقم الهوية:** ' + x.number + '\n**البصمة الرقمية:** ' + x.fingerprint +
      '\n**الميلاد:** ' + x.birthDate + ' — ' + x.birthCity + '\n**الحالة:** ' + (x.active ? 'سارية' : 'موقوفة');
  }

  client.on('interactionCreate', async i => {
    try {
      if (i.isButton()) {
        const id = i.customId;
        if (id === 'world_panel') {
          if (!adminOnly(i)) return;
          return i.reply({ ephemeral:true, embeds:[worldEmbed('مركز الأنظمة المركزية','الهويات والبصمات مشتركة لجميع الأعضاء. البطاقات الوظيفية والصكوك والسجلات تُدار من هنا.')],
            components:[
              worldRow(worldBtn('world_identity_create','إنشاء هويتي',ButtonStyle.Success),worldBtn('world_identity_view','عرض هويتي'),worldBtn('world_identity_search','سجل الهوية')),
              worldRow(worldBtn('world_card_issue','إصدار بطاقة وظيفية'),worldBtn('world_license_issue','إصدار رخصة')),
              worldRow(worldBtn('world_rescue_request','طلب إنعاش',ButtonStyle.Danger),worldBtn('world_rescue_queue','طلبات الإنعاش')),
              worldRow(worldBtn('world_property_add','إضافة عقار'),worldBtn('world_property_list','العقارات'),worldBtn('world_property_buy','طلب شراء')),
              worldRow(worldBtn('world_activity_add','موقع نشاط RP'),worldBtn('world_audit','سجل العمليات'),worldBtn('world_publish','نشر لوحة الأعضاء'))
            ]});
        }
        if (id === 'world_identity_create') {
          if (world.identities[i.user.id]?.active) return i.reply({content:'لديك هوية سارية بالفعل. راجع سجل هويتك.',ephemeral:true});
          const m = new ModalBuilder().setCustomId('world_identity_modal').setTitle('إنشاء الهوية المركزية');
          m.addComponents(
            worldRow(worldInput('full_name','الاسم الكامل الرباعي',TextInputStyle.Short,true,80)),
            worldRow(worldInput('birth_date','تاريخ الميلاد',TextInputStyle.Short,true,30)),
            worldRow(worldInput('birth_city','مدينة الميلاد',TextInputStyle.Short,true,50))
          );
          return i.showModal(m);
        }
        if (id === 'world_identity_view') {
          const x = world.identities[i.user.id];
          if (!x) return i.reply({content:'لا توجد هوية مسجلة لك. أنشئ هويتك أولاً.',ephemeral:true});
          return i.reply({ephemeral:true,embeds:[worldEmbed('الهوية المركزية',worldIdentityText(i.user.id),0xC9A227,x.portraitUrl)]});
        }
        if (id === 'world_identity_search') {
          if (!adminOnly(i)) return;
          const m = new ModalBuilder().setCustomId('world_identity_search_modal').setTitle('البحث في سجل الهويات');
          m.addComponents(worldRow(worldInput('member_id','معرّف عضو Discord',TextInputStyle.Short,true,22)));
          return i.showModal(m);
        }
        if (id === 'world_card_issue' || id === 'world_license_issue') {
          if (!adminOnly(i)) return;
          const card = id === 'world_card_issue';
          const m = new ModalBuilder().setCustomId(card?'world_card_modal':'world_license_modal').setTitle(card?'إصدار بطاقة وظيفية':'إصدار رخصة RP');
          if (card) m.addComponents(
            worldRow(worldInput('member_id','معرّف العضو',TextInputStyle.Short,true,22)),
            worldRow(worldInput('agency','الجهة: C.I.A أو وزارة الداخلية',TextInputStyle.Short,true,40)),
            worldRow(worldInput('department','القطاع أو القسم',TextInputStyle.Short,true,60)),
            worldRow(worldInput('rank','الرتبة',TextInputStyle.Short,true,60)),
            worldRow(worldInput('equipment','بيانات RP إضافية / السلاح',TextInputStyle.Short,false,80))
          );
          else m.addComponents(
            worldRow(worldInput('member_id','معرّف العضو',TextInputStyle.Short,true,22)),
            worldRow(worldInput('license_type','نوع الرخصة',TextInputStyle.Short,true,50)),
            worldRow(worldInput('license_note','ملاحظات أو مدة الصلاحية',TextInputStyle.Short,false,100))
          );
          return i.showModal(m);
        }
        if (id === 'world_rescue_request') {
          const open = Object.values(world.rescues).find(x => x.userId === i.user.id && x.status !== 'مكتمل');
          if (open) return i.reply({content:'لديك طلب إنعاش قائم: ' + open.id,ephemeral:true});
          const req = {id:'MED-'+Date.now().toString().slice(-8),userId:i.user.id,guildId:i.guild.id,channelId:i.channelId,status:'بانتظار مسعف',createdAt:new Date().toISOString(),medicId:null};
          world.rescues[req.id] = req; worldLog(i.user.id,'طلب إنعاش',req.id);
          await i.reply({content:'تم إرسال طلب الإنعاش. رقم الحالة: ' + req.id,ephemeral:true});
          return i.channel.send({embeds:[worldEmbed('طلب إنعاش جديد','**المريض:** <@'+i.user.id+'>\n**رقم الحالة:** '+req.id+'\n**الحالة:** بانتظار مسعف')],
            components:[worldRow(worldBtn('world_rescue_claim_'+req.id,'استلام الحالة',ButtonStyle.Primary))]});
        }
        if (id === 'world_rescue_queue') {
          if (!worldMedic(i)) return i.reply({content:'القائمة مخصصة للمسعفين والمسؤولين.',ephemeral:true});
          const list = Object.values(world.rescues).filter(x=>x.status!=='مكتمل').slice(0,15);
          return i.reply({ephemeral:true,embeds:[worldEmbed('طلبات الإنعاش المفتوحة',list.length?list.map(x=>x.id+' — <@'+x.userId+'> — '+x.status).join('\n'):'لا توجد حالات مفتوحة.')]});
        }
        if (id.startsWith('world_rescue_claim_')) {
          if (!worldMedic(i)) return i.reply({content:'استلام الحالات مخصص للمسعفين.',ephemeral:true});
          const req = world.rescues[id.slice('world_rescue_claim_'.length)];
          if (!req || req.status!=='بانتظار مسعف') return i.reply({content:'الحالة غير متاحة.',ephemeral:true});
          req.status='قيد الإنعاش'; req.medicId=i.user.id; req.claimedAt=new Date().toISOString(); worldLog(i.user.id,'استلام إنعاش',req.id);
          return i.reply({content:'تم استلام الحالة. بعد إكمال مشهد الإنعاش اضغط إنهاء الإنعاش.',components:[worldRow(worldBtn('world_rescue_finish_'+req.id,'إنهاء الإنعاش',ButtonStyle.Success))]});
        }
        if (id.startsWith('world_rescue_finish_')) {
          if (!worldMedic(i)) return i.reply({content:'إنهاء الحالات مخصص للمسعفين.',ephemeral:true});
          const req=world.rescues[id.slice('world_rescue_finish_'.length)];
          if (!req || req.status!=='قيد الإنعاش' || (req.medicId!==i.user.id && !admin(i))) return i.reply({content:'الحالة غير متاحة لك.',ephemeral:true});
          const m=new ModalBuilder().setCustomId('world_rescue_media_'+req.id).setTitle('إنهاء الإنعاش');
          m.addComponents(worldRow(worldInput('media_url','رابط GIF أو فيديو نهوض الشخصية',TextInputStyle.Short,true,300)),
            worldRow(worldInput('summary','ملخص الحالة',TextInputStyle.Short,false,150)));
          return i.showModal(m);
        }
        if (id === 'world_property_add') {
          if (!adminOnly(i)) return;
          const m=new ModalBuilder().setCustomId('world_property_add_modal').setTitle('إضافة بيت أو مقر أو عقار');
          m.addComponents(
            worldRow(worldInput('property_name','اسم العقار',TextInputStyle.Short,true,80)),
            worldRow(worldInput('property_type','النوع: منزل / أرض / محل / استراحة / مقر عصابة / مقر قطاع',TextInputStyle.Short,true,60)),
            worldRow(worldInput('price','السعر بأرصدة RP',TextInputStyle.Short,true,15)),
            worldRow(worldInput('location','الموقع أو الوصف',TextInputStyle.Short,false,100)),
            worldRow(worldInput('image_url','رابط صورة العقار',TextInputStyle.Short,false,300))
          );
          return i.showModal(m);
        }
        if (id === 'world_my_deeds') {
          const deeds = Object.values(world.deeds).filter(d => d.ownerId === i.user.id && d.status === 'ساري');
          return i.reply({ ephemeral:true, embeds:[worldEmbed('صكوكي العقارية', deeds.length ? deeds.map(d => '**' + d.propertyName + '** — ' + d.type + '\nرقم الصك: ' + d.id + '\nالسعر: ' + d.price + ' RP').join('\n\n') : 'لا توجد صكوك مسجلة باسمك.')] });
        }
        if (id === 'world_property_list') {
          const list=Object.values(world.properties).slice(0,20);
          return i.reply({ephemeral:true,embeds:[worldEmbed('سجل العقارات',list.length?list.map(p=>p.id+' — **'+p.name+'** — '+p.type+' — '+p.price+' RP — '+p.status).join('\n'):'لا توجد عقارات مسجلة.')]});
        }
        if (id === 'world_property_buy') {
          const available=Object.values(world.properties).filter(p=>p.status==='متاح').slice(0,25);
          if (!available.length) return i.reply({content:'لا توجد عقارات متاحة حالياً.',ephemeral:true});
          const menu=new StringSelectMenuBuilder().setCustomId('world_property_buy_pick').setPlaceholder('اختر العقار')
            .addOptions(available.map(p=>({label:(p.name+' — '+p.price+' RP').slice(0,100),value:p.id,description:p.type.slice(0,100)})));
          return i.reply({ephemeral:true,embeds:[worldEmbed('طلب شراء عقار','اختر العقار لإرسال طلب شراء. اعتماد الصك يتطلب تحقق الإدارة من الدفع داخل RP.')],components:[worldRow(menu)]});
        }
        if (id.startsWith('world_property_approve_') || id.startsWith('world_property_reject_')) {
          if (!adminOnly(i)) return;
          const approve=id.startsWith('world_property_approve_');
          const pid=id.slice(approve?'world_property_approve_'.length:'world_property_reject_'.length);
          const p=world.properties[pid];
          if (!p || p.status!=='طلب شراء') return i.reply({content:'طلب الشراء غير متاح.',ephemeral:true});
          if (approve) {
            p.status='مملوك'; p.ownerId=p.requestedBy; p.soldAt=new Date().toISOString();
            const deedId=worldId('RE-','deed',6);
            world.deeds[deedId]={id:deedId,propertyId:p.id,propertyName:p.name,ownerId:p.ownerId,type:p.type,price:p.price,issuedAt:p.soldAt,previousOwnerId:null,status:'ساري'};
            p.deedId=deedId; worldLog(i.user.id,'إصدار صك ملكية',deedId+' — '+p.name);
            return i.update({embeds:[worldEmbed('تم اعتماد الصك','العقار: **'+p.name+'**\nالمالك: <@'+p.ownerId+'>\nرقم الصك: '+deedId)],components:[]});
          }
          p.status='متاح'; p.requestedBy=null; worldLog(i.user.id,'رفض طلب شراء',pid);
          return i.update({content:'تم رفض الطلب وإعادة العقار إلى قائمة المتاح.',embeds:[],components:[]});
        }
        if (id === 'world_activity_add') {
          if (!adminOnly(i)) return;
          const m=new ModalBuilder().setCustomId('world_activity_modal').setTitle('إضافة موقع نشاط RP');
          m.addComponents(worldRow(worldInput('activity_name','اسم الموقع',TextInputStyle.Short,true,80)),
            worldRow(worldInput('activity_type','نوع النشاط الافتراضي',TextInputStyle.Short,true,50)),
            worldRow(worldInput('activity_location','وصف الموقع داخل اللعبة',TextInputStyle.Short,true,120)));
          return i.showModal(m);
        }
        if (id === 'world_audit') {
          if (!adminOnly(i)) return;
          const list=world.audit.slice(0,15);
          return i.reply({ephemeral:true,embeds:[worldEmbed('سجل العمليات',list.length?list.map(x=>'<@'+x.actorId+'> — **'+x.action+'** — '+x.detail+'\n'+new Date(x.at).toLocaleString('ar-SA')).join('\n\n'):'السجل فارغ.')]});
        }
        if (id === 'world_publish') {
          if (!adminOnly(i)) return;
          const picker=new ChannelSelectMenuBuilder().setCustomId('world_publish_channel').setPlaceholder('اختر قناة لوحة الأعضاء')
            .setChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1);
          return i.reply({ephemeral:true,embeds:[worldEmbed('نشر لوحة الأعضاء','اختر قناة لنشر أزرار الهوية والإنعاش والعقارات.')],components:[worldRow(picker)]});
        }
      }

      if (i.isStringSelectMenu() && i.customId==='world_property_buy_pick') {
        const p=world.properties[i.values[0]];
        if (!p || p.status!=='متاح') return i.reply({content:'العقار لم يعد متاحاً.',ephemeral:true});
        p.status='طلب شراء'; p.requestedBy=i.user.id; p.requestedAt=new Date().toISOString(); worldLog(i.user.id,'طلب شراء عقار',p.id+' — '+p.name);
        await i.channel.send({embeds:[worldEmbed('طلب شراء عقار', '**العقار:** '+p.name+'\n**النوع:** '+p.type+'\n**السعر:** '+p.price+' RP\n**المتقدم:** <@'+i.user.id+'>\nتحقق من الدفع قبل اعتماد الصك.')],
          components:[worldRow(worldBtn('world_property_approve_'+p.id,'اعتماد بعد التحقق',ButtonStyle.Success),worldBtn('world_property_reject_'+p.id,'رفض الطلب',ButtonStyle.Danger))]});
        return i.reply({content:'تم إرسال طلب الشراء للإدارة. لن يصدر الصك إلا بعد اعتماد الدفع.',ephemeral:true});
      }

      if (i.isChannelSelectMenu() && i.customId==='world_publish_channel') {
        if (!adminOnly(i)) return;
        const ch=i.guild.channels.cache.get(i.values[0]);
        if (!ch || ![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch.type)) return i.reply({content:'القناة غير صالحة.',ephemeral:true});
        await ch.send({embeds:[worldEmbed('الخدمات المركزية للأعضاء','أنشئ هويتك، اطلب الإنعاش، أو استعرض العقارات.')],
          components:[worldRow(worldBtn('world_identity_create','إنشاء هوية',ButtonStyle.Success),worldBtn('world_identity_view','عرض هويتي'),worldBtn('world_my_deeds','صكوكي')),
            worldRow(worldBtn('world_rescue_request','طلب إنعاش',ButtonStyle.Danger),worldBtn('world_property_list','عرض العقارات'),worldBtn('world_property_buy','طلب شراء'))]});
        return i.reply({content:'تم نشر لوحة الأعضاء في '+ch+'.',ephemeral:true});
      }

      if (i.isModalSubmit()) {
        const id=i.customId;
        if (id==='world_identity_modal') {
          const name=i.fields.getTextInputValue('full_name').trim(), birthDate=i.fields.getTextInputValue('birth_date').trim();
          const birthCity=i.fields.getTextInputValue('birth_city').trim();
          const number=worldId('ID-','identity',6), crypto=require('node:crypto');
          const fingerprint='FP-'+crypto.randomBytes(5).toString('hex').toUpperCase();
          world.identities[i.user.id]={number,fingerprint,name,birthDate,birthCity,portraitUrl:'',active:true,createdAt:new Date().toISOString()};
          worldSave(); worldLog(i.user.id,'إنشاء هوية NIGHT CITY',number+' — '+name);
          pendingWorldPhotos.set(i.user.id,{kind:'identity',memberId:i.user.id,channelId:i.channelId,guildId:i.guildId,expires:Date.now()+10*60*1000});
          return i.reply({ephemeral:true,content:'تم تسجيل بياناتك. أرسل صورة شخصية قراند كمرفق صورة في هذه القناة خلال 10 دقائق ليجهز البوت بطاقة هوية NIGHT CITY المربعة.'});
        }
        if (id==='world_identity_search_modal') {
          if (!adminOnly(i)) return;
          const uid=i.fields.getTextInputValue('member_id').trim(), x=world.identities[uid];
          if (!x) return i.reply({content:'لا توجد هوية لهذا العضو.',ephemeral:true});
          return i.reply({ephemeral:true,embeds:[worldEmbed('سجل الهوية','**العضو:** <@'+uid+'>\n'+worldIdentityText(uid),0xC9A227,x.portraitUrl)]});
        }
        if (id==='world_card_modal') {
          if (!adminOnly(i)) return;
          const uid=i.fields.getTextInputValue('member_id').trim();
          let member; try { member=await i.guild.members.fetch(uid); } catch { return i.reply({content:'لم يتم العثور على العضو.',ephemeral:true}); }
          const identity=world.identities[uid], key='CARD-'+Date.now().toString().slice(-8);
          const card={key,memberId:uid,agency:i.fields.getTextInputValue('agency').trim(),department:i.fields.getTextInputValue('department').trim(),
            rank:i.fields.getTextInputValue('rank').trim(),equipment:i.fields.getTextInputValue('equipment').trim(),identityNumber:identity?.number||'غير مسجل',issuedBy:i.user.id,issuedAt:new Date().toISOString()};
          world.cards[key]=card; worldLog(i.user.id,'إصدار بطاقة وظيفية',key+' — '+uid);
          return i.reply({ephemeral:true,embeds:[worldEmbed('بطاقة وظيفية','**الاسم:** '+(identity?.name||member.user.username)+'\n**الجهة:** '+card.agency+'\n**القسم:** '+card.department+'\n**الرتبة:** '+card.rank+'\n**بيانات RP:** '+(card.equipment||'غير محدد')+'\n**رقم الهوية:** '+card.identityNumber+'\n**رقم البطاقة:** '+key)]});
        }
        if (id==='world_license_modal') {
          if (!adminOnly(i)) return;
          const uid=i.fields.getTextInputValue('member_id').trim();
          let member; try { member=await i.guild.members.fetch(uid); } catch { return i.reply({content:'لم يتم العثور على العضو.',ephemeral:true}); }
          const identity=world.identities[uid];
          if (!identity?.portraitUrl) {
            pendingWorldPhotos.set(i.user.id,{kind:'license',memberId:uid,licenseType:i.fields.getTextInputValue('license_type').trim(),licenseNote:i.fields.getTextInputValue('license_note').trim(),channelId:i.channelId,guildId:i.guildId,expires:Date.now()+10*60*1000});
            return i.reply({ephemeral:true,content:'أرسل صورة شخصية العضو كمرفق صورة في هذه القناة خلال 10 دقائق لإكمال رخصة NIGHT CITY.'});
          }
          const key='LIC-'+Date.now().toString().slice(-8), license={key,memberId:uid,type:i.fields.getTextInputValue('license_type').trim(),
            note:i.fields.getTextInputValue('license_note').trim(),portraitUrl:identity.portraitUrl,issuedBy:i.user.id,issuedAt:new Date().toISOString(),status:'سارية'};
          world.licenses[key]=license; worldLog(i.user.id,'إصدار رخصة NIGHT CITY',key+' — '+uid);
          return i.reply({ephemeral:true,embeds:[worldEmbed('رخصة NIGHT CITY','**العضو:** '+member+'\n**النوع:** '+license.type+'\n**الرقم:** '+key+'\n**الحالة:** سارية',0xC9A227,identity.portraitUrl)]});
        }
        if (id.startsWith('world_rescue_media_')) {
          if (!worldMedic(i)) return i.reply({content:'هذا الإجراء مخصص للمسعفين.',ephemeral:true});
          const rid=id.slice('world_rescue_media_'.length), req=world.rescues[rid];
          if (!req || req.status!=='قيد الإنعاش') return i.reply({content:'الحالة غير متاحة.',ephemeral:true});
          const media=i.fields.getTextInputValue('media_url').trim(), summary=i.fields.getTextInputValue('summary').trim();
          if (!worldUrl(media)) return i.reply({content:'رابط الوسائط غير صالح.',ephemeral:true});
          req.status='مكتمل'; req.finishedAt=new Date().toISOString(); req.summary=summary; req.mediaUrl=media; req.finishedBy=i.user.id;
          worldLog(i.user.id,'إنهاء إنعاش',rid+' — '+req.userId);
          const image=/\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(media);
          const e=worldEmbed('تم إنعاش الحالة بنجاح','**المريض:** <@'+req.userId+'>\n**المسعف:** <@'+i.user.id+'>\n**رقم الحالة:** '+rid+'\n**الملخص:** '+(summary||'تمت الإفاقة داخل RP.'));
          if (image) e.setImage(media);
          const ch=i.guild.channels.cache.get(req.channelId)||i.channel;
          await ch.send({content:image?'':'🎬 مشهد نهوض الشخصية من سرير المستشفى: '+media,embeds:[e]});
          return i.reply({content:'تم إنهاء الإنعاش وحفظه في سجل المستشفى.',ephemeral:true});
        }
        if (id==='world_property_add_modal') {
          if (!adminOnly(i)) return;
          const name=i.fields.getTextInputValue('property_name').trim(), type=i.fields.getTextInputValue('property_type').trim();
          const price=Number(i.fields.getTextInputValue('price').trim().replace(/,/g,'')), image=i.fields.getTextInputValue('image_url').trim();
          if (!Number.isSafeInteger(price)||price<0) return i.reply({content:'السعر يجب أن يكون رقماً صحيحاً موجباً.',ephemeral:true});
          if (image&&!worldUrl(image)) return i.reply({content:'رابط الصورة غير صالح.',ephemeral:true});
          const pid=worldId('PROP-','property',5), p={id:pid,name,type,price,location:i.fields.getTextInputValue('location').trim(),imageUrl:image,status:'متاح',createdBy:i.user.id,createdAt:new Date().toISOString()};
          world.properties[pid]=p; worldLog(i.user.id,'إضافة عقار',pid+' — '+name);
          return i.reply({ephemeral:true,embeds:[worldEmbed('تمت إضافة العقار','**الاسم:** '+name+'\n**النوع:** '+type+'\n**السعر:** '+price+' RP\n**الرقم:** '+pid,0xC9A227,image)]});
        }
        if (id==='world_activity_modal') {
          if (!adminOnly(i)) return;
          const a={id:'ACT-'+Date.now().toString().slice(-8),name:i.fields.getTextInputValue('activity_name').trim(),
            type:i.fields.getTextInputValue('activity_type').trim(),location:i.fields.getTextInputValue('activity_location').trim(),createdBy:i.user.id,createdAt:new Date().toISOString(),enabled:true};
          world.activities.unshift(a); worldLog(i.user.id,'إضافة موقع نشاط RP',a.name+' — '+a.location);
          return i.reply({ephemeral:true,embeds:[worldEmbed('تم تسجيل موقع النشاط','**الاسم:** '+a.name+'\n**النوع:** '+a.type+'\n**الموقع:** '+a.location+'\n**الرقم:** '+a.id)]});
        }
      }
    } catch (error) {
      console.error('Central RP systems error:',error);
      if (i.isRepliable()&&!i.replied&&!i.deferred) i.reply({content:'تعذر تنفيذ العملية. تحقق من صلاحيات البوت وسجلات الاستضافة.',ephemeral:true}).catch(()=>{});
    }
  });
  worldLoad();

  load();
};
