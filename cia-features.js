const fs = require('node:fs');
const path = require('node:path');
const { createCIAEmbed } = require('./cia-theme');
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, FileUploadBuilder, LabelBuilder,
  StringSelectMenuBuilder, ChannelSelectMenuBuilder, RoleSelectMenuBuilder,
  ChannelType, PermissionFlagsBits
} = require('discord.js');

module.exports = function registerCIAFeatures(client) {
  const FILE = process.env.CIA_FEATURES_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'cia-features.json');
  const blank = () => ({ tickets: {}, ticketCounter: 0, accessRoles: {}, activations: [], identities: {}, identityResetVersion: 0, summons: [], welcome: {} });
  let data = blank();

  function load() {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      if (fs.existsSync(FILE)) data = { ...blank(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
      else save();
      if ((data.identityResetVersion || 0) < 1) {
        data.identities = {};
        data.identityResetVersion = 1;
        save();
        console.log('Legacy CIA identities cleared for identity-system reset v1.');
      }
    } catch (e) {
      console.error('CIA features database load failed:', e);
      data = blank();
    }
  }
  let saveQueue = Promise.resolve();
  function save() {
    const snapshot = JSON.stringify(data, null, 2);
    saveQueue = saveQueue.then(async () => {
      await fs.promises.mkdir(path.dirname(FILE), { recursive: true });
      const tmp = FILE + '.' + process.pid + '.tmp';
      await fs.promises.writeFile(tmp, snapshot);
      await fs.promises.rename(tmp, FILE);
    }).catch(error => console.error('CIA features save failed:', error));
    return saveQueue;
  }
  function admin(i) {
    return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator));
  }
  const ACCESS_LABELS = { tickets:'إدارة التذاكر', activation:'التفعيل وقبول/رفض الطلبات', identityView:'مشاهدة سجلات الهويات', identityApprove:'قبول الهويات', identityReject:'رفض الهويات', nicknames:'تغيير أسماء الأعضاء' };
  function accessRoles(guildId, key) { return data.accessRoles?.[guildId]?.[key] || []; }
  function hasAccess(i, key) { return admin(i) || accessRoles(i.guildId, key).some(roleId => i.member?.roles?.cache?.has(roleId)); }
  function requireAccess(i, key) { if (hasAccess(i,key)) return true; i.reply({content:'لا تملك رتبة مخوّلة لهذه الصلاحية: **'+(ACCESS_LABELS[key]||key)+'**.',ephemeral:true}).catch(()=>{}); return false; }
  client.ciaHasAccess = hasAccess;
  function rolePicker(customId, placeholder) { return new RoleSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).setMinValues(0).setMaxValues(25); }
  function roleMentions(guild, ids) { const valid=(ids||[]).filter(id=>guild.roles.cache.has(id)); return valid.length?valid.map(id=>'<@&'+id+'>').join('، '):'لم يتم تحديد رتب بعد'; }
  function accessPanel(guild,key) { return embed('إعداد صلاحية '+ACCESS_LABELS[key],'**الرتب المحددة حاليًا:**\n'+roleMentions(guild,accessRoles(guild.id,key))+'\n\nاختر الرتب المسموح لها بهذه الصلاحية. الاختيار الجديد يستبدل القائمة الحالية، ويمكنك مسحها باختيار فارغ.'); }
  function embed(title, description) {
    return createCIAEmbed(title, description, null, 'C.I.A • CENTRAL INTELLIGENCE AGENCY');
  }
  function btn(id, label, style) {
    return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style || ButtonStyle.Secondary);
  }
  function label(key, fallback) { return typeof client.ciaButtonLabel === 'function' ? client.ciaButtonLabel(key, fallback) : fallback; }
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
  async function openTicket(i, type) {
    await i.deferReply({ ephemeral: true });
    const existing = Object.values(data.tickets).find(t => t.guildId === i.guild.id && t.ownerId === i.user.id && t.status === 'مفتوحة');
    if (existing) return i.editReply({ content: 'لديك تذكرة مفتوحة بالفعل: <#' + existing.channelId + '>' });
    const activation = type === 'activation';
    data.ticketCounter = (Number(data.ticketCounter) || 0) + 1;
    const ticketNumber = String(data.ticketCounter).padStart(3,'0');
    await save();
    const overwrites = [
      { id: i.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: i.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] }
    ];
    for (const roleId of accessRoles(i.guild.id, activation ? 'activation' : 'tickets')) if (i.guild.roles.cache.has(roleId)) overwrites.push({id:roleId,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]});
    const ch = await i.guild.channels.create({
      name: 'tickets.' + ticketNumber,
      type: ChannelType.GuildText, permissionOverwrites: overwrites,
      reason: activation ? 'C.I.A activation request ticket' : 'C.I.A private support ticket'
    });
    data.tickets[ch.id] = { guildId: i.guild.id, channelId: ch.id, ownerId: i.user.id, claimedBy: null, status: 'مفتوحة', type: activation ? 'activation' : 'support', createdAt: new Date().toISOString() };
    save();
    await ch.send({
      embeds: [embed(activation ? 'تذكرة طلب تفعيل' : 'تذكرة جديدة', activation ? 'صاحب الطلب: <@' + i.user.id + '>\\nاكتب بيانات طلب التفعيل هنا، وسيقوم فريق C.I.A بمراجعته.' : 'صاحب التذكرة: <@' + i.user.id + '>\\nاكتب طلبك هنا، وسيقوم الفريق المختص بمتابعته.')],
      components: [row(btn('ticket_claim', label('ticketClaim','استلام التذكرة'), ButtonStyle.Primary), btn('ticket_transfer', label('ticketTransfer','تحويل التذكرة')), btn('ticket_close', label('ticketClose','إغلاق التذكرة'), ButtonStyle.Danger))]
    });
    client.ciaSendLog?.({embeds:[embed(activation ? 'فتح تذكرة تفعيل' : 'فتح تذكرة دعم','**العضو:** <@'+i.user.id+'>\\n**القناة:** '+ch+'\\n**النوع:** '+(activation?'تفعيل':'دعم'))]}).catch(error => console.error('Ticket log send failed:',error));
    return i.editReply({ content: (activation ? 'تم فتح تذكرة طلب التفعيل: ' : 'تم فتح تذكرتك: ') + ch });
  }

  client.on('interactionCreate', async i => {
    try {
      if (i.isChatInputCommand() && i.commandName === 'permissions') {
        if (!adminOnly(i)) return;
        return i.reply({ephemeral:true,embeds:[embed('صلاحيات الرتب','اختر النظام الذي تريد تحديد رتب الوصول إليه. كل نظام مستقل عن الآخر.')],components:[
          row(btn('access_tickets','التذاكر',ButtonStyle.Primary),btn('access_activation','التفعيل',ButtonStyle.Success)),
          row(btn('access_identities','الهويات',ButtonStyle.Primary),btn('access_nicknames','تغيير الأسماء',ButtonStyle.Secondary))
        ]});
      }
      if (i.isChatInputCommand() && i.commandName === 'welcome') {
        if (!adminOnly(i)) return;
        const current = data.welcome[i.guild.id] || {};
        const goodbye = data.goodbye?.[i.guild.id] || {};
        return i.reply({ ephemeral: true, embeds: [embed('إعداد الترحيب والمغادرة', 'خصص رسالة دخول الأعضاء ورسالة مغادرتهم، واختر القنوات والألوان والصور.\\n\\n**الترحيب:** ' + (current.enabled ? 'مفعّل' : 'غير مفعّل') + '\\n**المغادرة:** ' + (goodbye.enabled ? 'مفعّلة' : 'غير مفعّلة'))], components: [
          row(btn('xf_welcome_edit','تعديل رسالة الترحيب',ButtonStyle.Primary),btn('xf_goodbye_edit','تعديل رسالة المغادرة',ButtonStyle.Primary)),
          row(btn('xf_welcome_channel_open','قناة الترحيب',ButtonStyle.Secondary),btn('xf_goodbye_channel_open','قناة المغادرة',ButtonStyle.Secondary)),
          row(btn('xf_welcome_preview','TEST',ButtonStyle.Success),btn('xf_goodbye_preview','معاينة المغادرة',ButtonStyle.Success)),
          row(btn('xf_welcome_toggle','تشغيل / إيقاف الترحيب',ButtonStyle.Secondary),btn('xf_goodbye_toggle','تشغيل / إيقاف المغادرة',ButtonStyle.Secondary))
        ] });
      }
      if (i.isButton()) {
        const id = i.customId;
        if (['access_tickets','access_activation','access_identities','access_nicknames'].includes(id)) {
          if (!adminOnly(i)) return;
          if (id === 'access_identities') return i.reply({ephemeral:true,embeds:[accessPanel(i.guild,'identityView'),accessPanel(i.guild,'identityApprove'),accessPanel(i.guild,'identityReject')],components:[
            row(rolePicker('access_roles_identityView','رتب مشاهدة الهويات')),
            row(rolePicker('access_roles_identityApprove','رتب قبول الهويات')),
            row(rolePicker('access_roles_identityReject','رتب رفض الهويات'))
          ]});
          const key=id==='access_tickets'?'tickets':id==='access_activation'?'activation':'nicknames';
          return i.reply({ephemeral:true,embeds:[accessPanel(i.guild,key)],components:[row(rolePicker('access_roles_'+key,'اختر الرتب المسموح لها'))]});
        }
        if (id === 'tickets_panel' || id === 'activation_panel' || id === 'identity_panel') {
          if (!adminOnly(i)) return;
          const kind = id === 'tickets_panel' ? 'tickets' : id === 'activation_panel' ? 'activation' : 'identity';
          const pickerId = 'xf_publish_' + kind;
          const title = kind === 'tickets' ? 'نشر لوحة التذاكر' : kind === 'activation' ? 'نشر لوحة التفعيل' : 'نشر لوحة الهويات';
          return i.reply({ ephemeral: true, embeds: [embed(title, 'اختر القناة التي تريد نشر اللوحة فيها.')], components: [row(channelPicker(pickerId, 'اختر قناة نصية'))] });
        }

        if (id === 'activation_review') {
          if (!requireAccess(i, 'activation')) return;
          const pending = data.activations.filter(x => x.status === 'قيد المراجعة').slice(0, 25);
          if (!pending.length) return i.reply({ content: 'لا توجد طلبات تفعيل قيد المراجعة.', ephemeral: true });
          const menu = new StringSelectMenuBuilder().setCustomId('xf_activation_pick')
            .setPlaceholder('اختر طلب التفعيل')
            .addOptions(pending.map(x => ({ label: (x.character || 'طلب تفعيل').slice(0, 90), description: 'من العضو ' + x.userId, value: x.id })));
          return i.reply({ ephemeral: true, embeds: [embed('طلبات التفعيل', 'اختر طلبًا لمراجعته.')], components: [row(menu)] });
        }

        if (id === 'activation_apply') return openTicket(i, 'activation');

        if (id === 'identity_create') {
          const m = new ModalBuilder().setCustomId('world_identity_modal').setTitle('طلب إصدار هوية');
          m.addComponents(
            worldRow(worldInput('full_name','الاسم الكامل (بالإنجليزية)',TextInputStyle.Short,true,80,'Enter your full name in English')),
            worldRow(worldInput('age','العمر',TextInputStyle.Short,true,10,'14 or 15/08/2000')),
            worldRow(worldInput('family','بيانات العائلة (بالإنجليزية)',TextInputStyle.Short,true,80,'Enter family details in English')),
            worldRow(worldInput('birth_city','City of Birth (optional)',TextInputStyle.Short,false,50)),
            worldRow(worldInput('portrait_url','رابط صورة الهوية',TextInputStyle.Short,true,400,'ألصق رابط الصورة من أي موقع هنا'))
          );
          return i.showModal(m);
        }

        if (id === 'identity_view') return i.reply(worldIdentityPage(i.user.id, 0));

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
          const current = data.welcome[i.guild.id] || {};
          const goodbye = data.goodbye?.[i.guild.id] || {};
          return i.reply({ ephemeral: true, embeds: [embed('إعداد الترحيب والمغادرة', 'خصص رسالة دخول الأعضاء ورسالة مغادرتهم، واختر القنوات والألوان والصور.\n\n**الترحيب:** ' + (current.enabled ? 'مفعّل' : 'غير مفعّل') + '\n**المغادرة:** ' + (goodbye.enabled ? 'مفعّلة' : 'غير مفعّلة'))], components: [
            row(btn('xf_welcome_edit','تعديل رسالة الترحيب',ButtonStyle.Primary),btn('xf_goodbye_edit','تعديل رسالة المغادرة',ButtonStyle.Primary)),
            row(btn('xf_welcome_channel_open','قناة الترحيب',ButtonStyle.Secondary),btn('xf_goodbye_channel_open','قناة المغادرة',ButtonStyle.Secondary)),
            row(btn('xf_welcome_preview','TEST',ButtonStyle.Success),btn('xf_goodbye_preview','معاينة المغادرة',ButtonStyle.Success)),
            row(btn('xf_welcome_toggle','تشغيل / إيقاف الترحيب',ButtonStyle.Secondary),btn('xf_goodbye_toggle','تشغيل / إيقاف المغادرة',ButtonStyle.Secondary))
          ] });
        }
        if (id === 'xf_welcome_edit' || id === 'xf_goodbye_edit') {
          if (!adminOnly(i)) return;
          const isWelcome = id === 'xf_welcome_edit';
          const setting = (isWelcome ? data.welcome : (data.goodbye || {}))[i.guild.id] || {};
          const m = new ModalBuilder().setCustomId(isWelcome ? 'xf_welcome_modal' : 'xf_goodbye_modal').setTitle(isWelcome ? 'تخصيص رسالة الترحيب' : 'تخصيص رسالة المغادرة');
          m.addComponents(
            row(modalText('title','عنوان الرسالة',TextInputStyle.Short,true,256)),
            row(modalText('description','نص الرسالة (استخدم {user} و {server})',TextInputStyle.Paragraph,true,1000)),
            row(modalText('color','لون HEX مثل #101A35',TextInputStyle.Short,true,7)),
            row(modalText('image','رابط صورة HTTPS (اختياري)',TextInputStyle.Short,false,300))
          );
          return i.showModal(m);
        }
        if (id === 'xf_welcome_channel_open' || id === 'xf_goodbye_channel_open') {
          if (!adminOnly(i)) return;
          const isWelcome = id === 'xf_welcome_channel_open';
          return i.reply({ephemeral:true,embeds:[embed(isWelcome?'اختيار قناة الترحيب':'اختيار قناة المغادرة','اختر القناة النصية التي تُرسل فيها الرسالة.')],components:[row(channelPicker(isWelcome?'xf_welcome_channel':'xf_goodbye_channel',isWelcome?'اختر قناة الترحيب':'اختر قناة المغادرة'))]});
        }
        if (id === 'xf_welcome_toggle' || id === 'xf_goodbye_toggle') {
          if (!adminOnly(i)) return;
          const isWelcome = id === 'xf_welcome_toggle';
          const store = isWelcome ? data.welcome : (data.goodbye = data.goodbye || {});
          const setting = store[i.guild.id] || (store[i.guild.id] = {});
          setting.enabled = !setting.enabled;
          save();
          return i.reply({content:(isWelcome?'الترحيب ':'رسالة المغادرة ') + (setting.enabled?'مفعّل الآن.':'متوقف الآن.'),ephemeral:true});
        }
        if (id === 'xf_welcome_preview' || id === 'xf_goodbye_preview') {
          if (!adminOnly(i)) return;
          const isWelcome = id === 'xf_welcome_preview';
          const setting = (isWelcome ? data.welcome : (data.goodbye || {}))[i.guild.id] || {};
          if (isWelcome) {
            await i.deferReply({ ephemeral: true });
            const card = await renderWelcomeCard(i.member, i.guild, setting);
            return i.editReply({ content: 'TEST — معاينة شكل الترحيب:', files: [{ attachment: card, name: 'welcome-test.png' }] });
          }
          const preview = buildMemberNotice(setting, i.member, false, i.guild);
          return i.reply({ephemeral:true,content:'معاينة رسالة المغادرة:',embeds:[preview]});
        }

        if (id === 'ticket_open') return openTicket(i, 'support');

        if (['ticket_claim', 'ticket_transfer', 'ticket_close'].includes(id)) {
          const ticket = data.tickets[i.channelId];
          if (!ticket || ticket.status !== 'مفتوحة') return i.reply({ content: 'هذه التذكرة غير مفتوحة أو غير مسجلة.', ephemeral: true });
          if (!requireAccess(i, ticket.type === 'activation' ? 'activation' : 'tickets')) return;
          if (id === 'ticket_claim') {
            ticket.claimedBy = i.user.id; save();
            client.ciaSendLog?.({embeds:[embed('استلام تذكرة','**المسؤول:** '+i.user+'\\n**القناة:** '+i.channel+'\\n**صاحب التذكرة:** <@'+ticket.ownerId+'>')]}).catch(error => console.error('Ticket log send failed:',error));
            return i.reply({ content: 'تم استلام التذكرة بواسطة ' + i.user + '.', ephemeral: false });
          }
          if (id === 'ticket_transfer') {
            const m = new ModalBuilder().setCustomId('xf_ticket_transfer_' + i.channelId).setTitle('تحويل التذكرة')
              .addComponents(row(modalText('target_id', 'معرّف الموظف المستلم', TextInputStyle.Short, true, 22)));
            return i.showModal(m);
          }
          ticket.status = 'مغلقة'; ticket.closedBy = i.user.id; ticket.closedAt = new Date().toISOString();
          await i.deferUpdate();
          await i.channel.permissionOverwrites.edit(ticket.ownerId, { SendMessages: false }).catch(() => {});
          save();
          client.ciaSendLog?.({embeds:[embed('إغلاق تذكرة','**المسؤول:** '+i.user+'\\n**القناة:** '+i.channel+'\\n**صاحب التذكرة:** <@'+ticket.ownerId+'>')]}).catch(error => console.error('Ticket log send failed:',error));
          return i.editReply({ content: 'تم إغلاق التذكرة. بقيت القناة محفوظة للمراجعة.', components: [] });
        }
      }

      if (i.isRoleSelectMenu() && i.customId.startsWith('access_roles_')) {
        if (!adminOnly(i)) return;
        const key=i.customId.slice('access_roles_'.length);
        if (!Object.prototype.hasOwnProperty.call(ACCESS_LABELS,key)) return i.reply({content:'إعداد الصلاحية غير معروف.',ephemeral:true});
        data.accessRoles=data.accessRoles||{}; data.accessRoles[i.guild.id]=data.accessRoles[i.guild.id]||{};
        data.accessRoles[i.guild.id][key]=[...i.values]; await save();
        return i.reply({content:'تم حفظ رتب **'+ACCESS_LABELS[key]+'**: '+roleMentions(i.guild,i.values),ephemeral:true});
      }

      if (i.isChannelSelectMenu()) {
        const id = i.customId, channel = i.guild.channels.cache.get(i.values[0]);
        if (id.startsWith('xf_publish_')) {
          if (!adminOnly(i)) return;
          if (!channel || channel.type !== ChannelType.GuildText) return i.reply({ content: 'اختر قناة نصية صالحة.', ephemeral: true });
          const kind = id.slice('xf_publish_'.length);
          let payload;
          if (kind === 'tickets') payload = {
            embeds: [embed('الدعم والتذاكر', 'اختر نوع التذكرة التي تريد فتحها مع فريق C.I.A.')],
            components: [row(btn('nc_ticket_start', 'بدء طلب جديد', ButtonStyle.Success))]
          };
          else if (kind === 'activation') payload = {
            embeds: [embed('NIGHT CITY • التفعيل', 'ابدأ طلب التفعيل، ثم أجب عن أسئلة القوانين سؤالًا واحدًا في كل مرة.')],
            components: [row(btn('nc_ticket_activation', 'بدء اختبار التفعيل', ButtonStyle.Success))]
          };
          else payload = {
            embeds: [embed('نظام الهويات', 'أنشئ أكثر من هوية، وأدخل رابط صورة قراند داخل النموذج. كل طلب يُرسل للخاص وسجل الإدارة، ولا تصبح الهوية سارية إلا بعد اعتمادها.')],
            components: [row(new StringSelectMenuBuilder().setCustomId('world_identity_more').setPlaceholder('المزيد').setMinValues(1).setMaxValues(1).addOptions([{label:'إنشاء هوية',value:'create',description:'تقديم طلب إصدار هوية جديدة'},{label:'هوياتي والبطاقات الوظيفية',value:'view',description:'عرض الهوية والرخص والبطاقات الوظيفية'}]))]
          };
          await i.deferReply({ephemeral:true});
          await channel.send(payload);
          return i.editReply({ content: 'تم نشر اللوحة في ' + channel + '.' });
        }
        if (id === 'xf_welcome_channel' || id === 'xf_goodbye_channel') {
          if (!adminOnly(i)) return;
          if (!channel || channel.type !== ChannelType.GuildText) return i.reply({ content: 'اختر قناة نصية صالحة.', ephemeral: true });
          const isWelcome = id === 'xf_welcome_channel';
          const store = isWelcome ? data.welcome : (data.goodbye = data.goodbye || {});
          const setting = store[i.guild.id] || (store[i.guild.id] = {});
          setting.channelId = channel.id;
          setting.enabled = true;
          save();
          return i.reply({ content: (isWelcome?'تم ضبط قناة الترحيب في ':'تم ضبط قناة المغادرة في ') + channel + '.', ephemeral: true });
        }
      }

      if (i.isStringSelectMenu()) {
        if (i.customId === 'world_identity_more') {
          if (i.values[0] === 'create') {
            const m = new ModalBuilder().setCustomId('world_identity_modal').setTitle('طلب إصدار هوية');
            m.addComponents(worldRow(worldInput('full_name','الاسم الكامل (بالإنجليزية)',TextInputStyle.Short,true,80,'Enter your full name in English')),worldRow(worldInput('age','AGE OR DATE OF BIRTH',TextInputStyle.Short,true,10,'14 or 15/08/2000')),worldRow(worldInput('family','بيانات العائلة (بالإنجليزية)',TextInputStyle.Short,true,80,'Enter family details in English')),worldRow(worldInput('birth_city','City of Birth (optional)',TextInputStyle.Short,false,50)),worldRow(worldInput('portrait_url','رابط صورة الهوية',TextInputStyle.Short,true,400,'ألصق رابط الصورة هنا')));
            return i.showModal(m);
          }
          if (i.values[0] === 'view') {
            const list = worldIdentityList(i.user.id);
            const cards = Object.values(world.cards).filter(x => x.memberId === i.user.id);
            if (!list.length && !cards.length) return i.reply({content:'لا توجد هوية أو بطاقة وظيفية مسجلة لهذا الحساب.',ephemeral:true});
            return i.reply(worldIdentityPage(i.user.id, 0));
          }
        }
        if (i.customId === 'xf_activation_pick') {
          if (!adminOnly(i)) return;
          const req = data.activations.find(x => x.id === i.values[0]);
          if (!req) return i.reply({ content: 'لم يتم العثور على الطلب.', ephemeral: true });
          return i.reply({ ephemeral: true, embeds: [embed('مراجعة طلب التفعيل', 'العضو: <@' + req.userId + '>\nالشخصية: ' + req.character + '\nالسبب: ' + req.reason + '\nالحالة: ' + req.status)],
            components: [row(btn('xf_activation_approve_' + req.id, label('activationApprove','قبول'), ButtonStyle.Success), btn('xf_activation_reject_' + req.id, label('activationReject','رفض'), ButtonStyle.Danger))] });
        }
      }

      if (i.isButton() && (i.customId.startsWith('xf_activation_approve_') || i.customId.startsWith('xf_activation_reject_'))) {
        if (!requireAccess(i, 'activation')) return;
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
        if (id === 'xf_welcome_modal' || id === 'xf_goodbye_modal') {
          if (!adminOnly(i)) return;
          const isWelcome = id === 'xf_welcome_modal';
          const title = i.fields.getTextInputValue('title').trim();
          const description = i.fields.getTextInputValue('description').trim();
          const color = i.fields.getTextInputValue('color').trim();
          const image = i.fields.getTextInputValue('image').trim();
          if (!/^#[0-9a-fA-F]{6}$/.test(color)) return i.reply({content:'اللون غير صحيح. اكتب HEX مثل #101A35.',ephemeral:true});
          if (image && !/^https:\/\//i.test(image)) return i.reply({content:'رابط الصورة يجب أن يبدأ بـ https://',ephemeral:true});
          const store = isWelcome ? data.welcome : (data.goodbye = data.goodbye || {});
          const setting = store[i.guild.id] || (store[i.guild.id] = {});
          Object.assign(setting,{title,description,color,image,enabled:true});
          save();
          return i.reply({content:'تم حفظ تصميم الرسالة. اختر القناة من لوحة إعداد الترحيب والمغادرة إذا لم تضبطها بعد.',ephemeral:true});
        }
        if (id === 'xf_activation_modal') {
          data.activations.unshift({ id: String(Date.now()), userId: i.user.id,
            character: i.fields.getTextInputValue('character').trim(),
            reason: i.fields.getTextInputValue('reason').trim(),
            status: 'قيد المراجعة', createdAt: new Date().toISOString() });
          save();
          return i.reply({ content: 'تم استلام طلب التفعيل وهو قيد المراجعة.', ephemeral: true });
        }
        if (id === 'xf_identity_modal') {
          return i.reply({content:'تم تحديث نموذج الهويات. افتح لوحة الهويات واستخدم النموذج الجديد الذي يتضمن رابط الصورة ومراجعة الإدارة.',ephemeral:true});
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
          await i.deferReply({ephemeral:true});
          let member;
          try { member = await i.guild.members.fetch(targetId); } catch { return i.editReply({ content: 'لم يتم العثور على الموظف داخل السيرفر.' }); }
          await i.channel.permissionOverwrites.edit(member.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
          ticket.assignedTo = member.id; ticket.transferredBy = i.user.id; save();
          return i.editReply({ content: 'تم تحويل التذكرة وإضافة ' + member + ' إلى القناة.' });
        }
      }
    } catch (error) {
      console.error('CIA feature interaction error:', error);
      if (i.isRepliable() && !i.replied && !i.deferred) {
        i.reply({ content: 'تعذر تنفيذ العملية. تحقق من صلاحيات البوت وسجلات الاستضافة.', ephemeral: true }).catch(() => {});
      } else if (i.isRepliable() && i.deferred) {
        i.editReply({ content: 'تعذر إكمال العملية. تم تسجيل الخطأ في سجلات البوت.' }).catch(() => {});
      } else if (i.isRepliable() && i.replied) {
        i.followUp({ content: 'تعذر إكمال العملية. تم تسجيل الخطأ في سجلات البوت.', ephemeral: true }).catch(() => {});
      }
    }
  });

  function buildMemberNotice(setting, member, isWelcome, guild) {
    const fallback = isWelcome
      ? {title:'مرحبًا بك في C.I.A',description:'أهلًا {user}، نرحب بانضمامك إلى {server}.',color:'#C9A227'}
      : {title:'مغادرة عضو',description:'غادر {user} السيرفر {server}.',color:'#555555'};
    const cfg = {...fallback,...(setting || {})};
    const replace = value => String(value || '').replace(/\{user\}/g, member?.user?.toString?.() || member?.toString?.() || 'عضو').replace(/\{server\}/g,guild?.name || 'C.I.A');
    const color = /^#[0-9a-fA-F]{6}$/.test(cfg.color) ? parseInt(cfg.color.slice(1),16) : 0xC9A227;
    const result = new EmbedBuilder().setColor(color).setTitle(cfg.title.slice(0,256)).setDescription(replace(cfg.description).slice(0,4096)).setFooter({text:'C.I.A • CENTRAL INTELLIGENCE AGENCY'});
    if (cfg.image && /^https:\/\//i.test(cfg.image)) result.setImage(cfg.image);
    return result;
  }
  async function renderWelcomeCard(member, guild, setting = {}) {
    const sharp = require('sharp');
    const width = 1200, height = 650;
    const esc = value => String(value || '').replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
    const name = esc(member.displayName || member.user.username);
    const server = esc(guild.name || 'C.I.A');
    const color = /^#[0-9a-fA-F]{6}$/.test(setting.color) ? setting.color : '#C9A227';
    const background = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#080D19"/><stop offset="1" stop-color="#18243A"/></linearGradient></defs>
      <rect width="100%" height="100%" rx="42" fill="url(#bg)"/>
      <rect x="18" y="18" width="1164" height="614" rx="32" fill="none" stroke="${color}" stroke-width="4"/>
      <text x="600" y="65" text-anchor="middle" fill="${color}" font-family="Arial,sans-serif" font-size="30" font-weight="bold" letter-spacing="5">WELCOME TO NIGHT CITY</text>
      <circle cx="600" cy="270" r="142" fill="none" stroke="${color}" stroke-width="10"/>
      <text x="600" y="485" text-anchor="middle" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="52" font-weight="bold">${name}</text>
      <text x="600" y="545" text-anchor="middle" fill="#B9C2D0" font-family="Arial,sans-serif" font-size="27">WELCOME TO ${server}</text>
      <text x="600" y="600" text-anchor="middle" fill="${color}" font-family="Arial,sans-serif" font-size="20" letter-spacing="4">CENTRAL INTELLIGENCE AGENCY</text>
    </svg>`);
    const avatarUrl = member.user.displayAvatarURL({ extension: 'png', size: 512 });
    const response = await fetch(avatarUrl);
    if (!response.ok) throw new Error('Could not download member avatar');
    const avatar = await sharp(Buffer.from(await response.arrayBuffer())).resize(260,260,{fit:'cover'})
      .composite([{input:Buffer.from('<svg width="260" height="260"><circle cx="130" cy="130" r="130" fill="white"/></svg>'),blend:'dest-in'}]).png().toBuffer();
    return sharp(background).composite([{input:avatar,left:470,top:140}]).png().toBuffer();
  }

  // Serialize welcome messages per guild so bursts of joins are handled safely.
  const welcomeQueues = new Map();
  client.on('guildMemberAdd', async member => {
    const guildId = member.guild.id;
    const previous = welcomeQueues.get(guildId) || Promise.resolve();
    const task = previous.catch(() => {}).then(async () => {
      try {
        const setting = data.welcome[member.guild.id];
        if (!setting || !setting.enabled || !setting.channelId) return;

        // Fetch the channel from Discord instead of relying on a possibly stale cache.
        const channel = await member.guild.channels.fetch(setting.channelId).catch(error => {
          console.error('CIA welcome channel fetch failed:', error);
          return null;
        });
        if (!channel || channel.type !== ChannelType.GuildText || !channel.isTextBased()) {
          console.error('CIA welcome channel is missing or is not a text channel:', setting.channelId);
          return;
        }

        const payload = {
          content: member.toString(),
          allowedMentions: { users: [member.id] }
        };

        // Keep the designed welcome card, but never let image rendering block the greeting.
        try {
          const card = await renderWelcomeCard(member, member.guild, setting);
          payload.files = [{ attachment: card, name: 'cia-welcome.png' }];
        } catch (imageError) {
          console.error('CIA welcome card render failed; sending text fallback:', imageError);
          payload.embeds = [buildMemberNotice(setting, member, true, member.guild)];
        }

        await channel.send(payload);
        console.log('CIA welcome sent:', member.id, 'in guild', guildId);
      } catch (error) {
        console.error('CIA welcome message error:', error);
      }
    });

    welcomeQueues.set(guildId, task);
    try {
      await task;
    } finally {
      if (welcomeQueues.get(guildId) === task) welcomeQueues.delete(guildId);
    }
  });
  client.on('guildMemberRemove', async member => {
    try {
      const setting = data.goodbye?.[member.guild.id];
      if (!setting || !setting.enabled || !setting.channelId) return;
      const channel = member.guild.channels.cache.get(setting.channelId);
      if (!channel || channel.type !== ChannelType.GuildText) return;
      await channel.send({embeds:[buildMemberNotice(setting,member,false,member.guild)]});
    } catch (error) {
      console.error('CIA goodbye message error:', error);
    }
  });


  const pendingWorldPhotos = new Map();
  async function renderCIACard(photoBuffer, data, kind) {
    const sharp = require('sharp');
    const width = 1200, height = 760;
    const esc = value => String(value ?? '—').replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
    const isIdentity = kind === 'identity';
    const isJobCard = kind === 'job';
    const title = isIdentity ? 'IDENTITY CARD' : isJobCard ? 'OFFICIAL STAFF CARD' : 'OFFICIAL LICENSE';
    const subtitle = isIdentity ? 'CIVIL IDENTIFICATION' : isJobCard ? 'NIGHT CITY PERSONNEL' : 'LICENSE CERTIFICATE';
    const fields = isIdentity
      ? [
          ['FULL NAME', data.name, true],
          ['IDENTIFICATION NUMBER', data.number],
          ['AGE', data.age],
          ['DATE OF BIRTH', data.birthDate || 'NOT PROVIDED'],
          ['FAMILY / HOUSEHOLD', data.family],
          ['DIGITAL FINGERPRINT', data.fingerprint]
        ]
      : isJobCard
        ? [
            ['FULL NAME', data.name, true],
            ['AGENCY', data.agency],
            ['DEPARTMENT', data.department],
            ['RANK', data.rank],
            ['STAFF CARD NUMBER', data.key],
            ['IDENTIFICATION NUMBER', data.identityNumber]
          ]
        : [
            ['FULL NAME', data.name, true],
            ['LICENSE TYPE', data.type],
            ['LICENSE NUMBER', data.key],
            ['STATUS', data.status]
          ];
    const photo = await sharp(photoBuffer).rotate().resize(390, 500, {fit:'cover', position:'north'}).png().toBuffer();
    const rows = fields.map(([label, value, isName], index) => {
      const y = 300 + index * (isIdentity ? 58 : isJobCard ? 65 : 104);
      const rawValue = String(value ?? '—');
      const text = esc(rawValue);
      const valueX = 510;
      const valueAnchor = 'start';
      const valueDirection = 'ltr';
      const fontSize = isName ? 28 : 27;
      const fitText = rawValue.length > 28 ? ' textLength="625" lengthAdjust="spacingAndGlyphs"' : '';
      return '<text x="510" y="' + y + '" text-anchor="start" direction="ltr" unicode-bidi="embed" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" letter-spacing="1.5" fill="#e2c477">' + esc(label) + '</text>' +
        '<text x="' + valueX + '" y="' + (y + 38) + '" text-anchor="' + valueAnchor + '" direction="' + valueDirection + '" unicode-bidi="embed" font-family="Arial, Helvetica, sans-serif" font-size="' + fontSize + '" font-weight="bold" fill="#ffffff"' + fitText + '>' + text + '</text>' +
        '<path d="M510 ' + (y + 52) + ' H1135" stroke="#51452c" stroke-width="1.5"/>';
    }).join('');
    const svg = Buffer.from(
      '<svg width="' + width + '" height="' + height + '" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#080b10"/><stop offset="1" stop-color="#171b22"/></linearGradient><linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8b6b2e"/><stop offset=".5" stop-color="#e2c477"/><stop offset="1" stop-color="#8b6b2e"/></linearGradient></defs>' +
      '<rect width="1200" height="760" fill="url(#bg)"/><rect x="18" y="18" width="1164" height="724" rx="30" fill="none" stroke="url(#gold)" stroke-width="5"/>' +
      '<rect x="42" y="42" width="1116" height="132" rx="18" fill="#10151c" stroke="#5f4a25" stroke-width="2"/>' +
      '<text x="600" y="96" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="46" font-weight="bold" letter-spacing="6" fill="#e4c477">C.I.A</text>' +
      '<text x="600" y="139" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" letter-spacing="3" fill="#e9e3d5">CENTRAL INTELLIGENCE AGENCY</text>' +
      '<rect x="55" y="205" width="410" height="520" rx="18" fill="#0d1117" stroke="#c7a45b" stroke-width="3"/>' +
      '<rect x="67" y="217" width="386" height="496" rx="12" fill="#20242a"/>' +
      '<text x="510" y="220" text-anchor="start" direction="ltr" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="bold" letter-spacing="2" fill="#d7b96e">' + title + '</text>' +
      '<text x="510" y="252" text-anchor="start" direction="ltr" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="2" fill="#f1e8d4">' + subtitle + '</text>' +
      rows +
      '<rect x="55" y="665" width="1090" height="48" rx="12" fill="#11161d" stroke="#7d6332" stroke-width="2"/>' +
      '<text x="600" y="697" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" letter-spacing="4" fill="#d9bd78">OFFICIAL • C.I.A • VERIFIED RECORD</text>' +
      '</svg>'
    );
    return sharp({create:{width,height,channels:4,background:'#080b10'}})
      .composite([{input:svg},{input:photo,left:65,top:217}]).png().toBuffer();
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
      if (!['jpeg','png','webp'].includes(meta.format)) return message.reply('Supported image formats: PNG, JPG, and WEBP only.');
      const req=world.requests[pending.requestId];
      if (!req || req.status!=='بانتظار الصورة أو المراجعة') return message.reply('طلب الهوية غير متاح. ابدأ طلباً جديداً.');
      const reviewChannel=await worldReviewChannel(message.guild);
      if (!reviewChannel) return message.reply('قناة مراجعة الطلبات غير مضبوطة. لم يُرسل الطلب؛ تواصل مع الإدارة.');
      req.identity.portraitUrl=file.url;
      const png=await renderCIACard(buffer,req.identity,'identity');
      const reviewEmbed=worldEmbed('NEW IDENTITY APPLICATION — PERSONNEL RECORDS','**APPLICANT:** <@'+req.userId+'>\n**REQUEST ID:** '+req.id+'\n**FULL NAME:** '+req.identity.name+'\n**IDENTITY NUMBER:** '+req.identity.number+'\n**AGE:** '+req.identity.age+'\n**FAMILY / HOUSEHOLD:** '+req.identity.family+'\n**STATUS:** PENDING REVIEW',0xC9A227);
      reviewEmbed.setImage('attachment://cia-identity.png');
      const portraitExt=meta.format==='jpeg'?'jpg':meta.format;
      const review=await reviewChannel.send({embeds:[reviewEmbed],files:[{attachment:png,name:'cia-identity.png'},{attachment:buffer,name:'identity-portrait.'+portraitExt}],components:[worldReviewButtons(req.id)]});
      const savedPortrait=review.attachments.find(a=>a.name?.startsWith('identity-portrait.'));
      if (savedPortrait?.url) req.identity.portraitUrl=savedPortrait.url;
      req.status='بانتظار المراجعة'; req.reviewChannelId=reviewChannel.id; req.reviewMessageId=review.id; req.portraitUrl=req.identity.portraitUrl; req.cardUrl=review.attachments.find(a=>a.name==='cia-identity.png')?.url||null;
      worldSave(); worldLog(message.author.id,'إرسال طلب هوية للمراجعة',req.id);
      pendingWorldPhotos.delete(message.author.id);
      return message.reply('تم إرسال نسخة الهوية إلى سجل الإدارة. لن تصبح سارية إلا بعد القبول.');
    } catch (e) { console.error('C.I.A identity review failed:',e); message.reply('تعذر إرسال الطلب للمراجعة. حاول مرة أخرى أو تواصل مع الإدارة.').catch(()=>{}); }
  });

  // Shared RP identity, rescue, property deed and activity registry.
  const WORLD_FILE = process.env.CIA_WORLD_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'cia-world.json');
  const MEDIC_ROLE_ID = process.env.MEDIC_ROLE_ID || '';
  const worldBlank = () => ({ identities:{}, identityResetVersion:0, cards:{}, licenses:{}, requests:{}, reviewChannelId:null, rescues:{}, properties:{}, deeds:{}, activities:[], audit:[], counters:{identity:0,deed:0,property:0,request:0} });
  let world = worldBlank();

  let worldSaveQueue = Promise.resolve();
  function worldSave() {
    // Keep interaction handlers responsive; serialize snapshots off the synchronous event path.
    const snapshot = JSON.stringify(world, null, 2);
    worldSaveQueue = worldSaveQueue.then(async () => {
      await fs.promises.mkdir(path.dirname(WORLD_FILE), { recursive:true });
      const tmp = WORLD_FILE + '.' + process.pid + '.tmp';
      await fs.promises.writeFile(tmp, snapshot);
      await fs.promises.rename(tmp, WORLD_FILE);
    }).catch(error => console.error('World database save failed:', error));
    return worldSaveQueue;
  }
  function worldLoad() {
    try {
      fs.mkdirSync(path.dirname(WORLD_FILE), { recursive:true });
      if (fs.existsSync(WORLD_FILE)) {
        const old = JSON.parse(fs.readFileSync(WORLD_FILE, 'utf8'));
        world = { ...worldBlank(), ...old, counters:{ ...worldBlank().counters, ...(old.counters || {}) } };
      } else world = worldBlank();
      if ((world.identityResetVersion || 0) < 1) {
        world.identities = {};
        for (const [requestId, request] of Object.entries(world.requests || {})) {
          if (request?.type === 'identity') delete world.requests[requestId];
        }
        world.identityResetVersion = 1;
        worldSave();
        console.log('Legacy world identities and pending identity requests cleared for reset v1.');
      }
    } catch (e) { console.error('World data load failed:', e); world = worldBlank(); }
  }
  function worldLog(actorId, action, detail) {
    const at = new Date().toISOString();
    const cleanDetail = String(detail || '').slice(0,400);
    world.audit.unshift({ actorId, action, detail:cleanDetail, at });
    world.audit = world.audit.slice(0,1000);
    worldSave();
    client.ciaSendLog?.({embeds:[worldEmbed('سجل العمليات المركزية','**المنفذ:** <@'+actorId+'>\\n**الإجراء:** '+action+'\\n**التفاصيل:** '+(cleanDetail || '—')+'\\n**الوقت:** '+new Date(at).toLocaleString('ar-SA'))]}).catch(error => console.error('Central world log send failed:',error));
  }
  function worldId(prefix, key, digits) {
    world.counters[key] = (world.counters[key] || 0) + 1;
    return prefix + String(world.counters[key]).padStart(digits, '0');
  }
  function nextIdentityNumber() {
    let highest = 9;
    const readNumber = value => {
      const match = String(value || '').match(/^NC-(\\d+)$/i) || String(value || '').match(/^(\\d+)$/);
      return match ? Number(match[1]) : 0;
    };
    for (const list of Object.values(world.identities || {})) {
      for (const identity of (Array.isArray(list) ? list : [list])) highest = Math.max(highest, readNumber(identity?.number));
    }
    for (const request of Object.values(world.requests || {})) {
      if (request?.type === 'identity') highest = Math.max(highest, readNumber(request.identity?.number));
    }
    world.counters.identity = Math.max(Number(world.counters.identity) || 0, highest);
    return worldId('NC-', 'identity', 6);
  }
  function worldEmbed(title, body, color = 0xC9A227, imageUrl) {
    const e = createCIAEmbed(title, body, null, 'C.I.A • السجل المركزي والأنظمة');
    if (imageUrl && /^https:\/\//i.test(imageUrl)) e.setThumbnail(imageUrl);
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
  function worldPortraitUrl(s) { try { const u=new URL(s), h=u.hostname.toLowerCase(); if (!['https:','http:'].includes(u.protocol) || !h || u.username || u.password || h==='localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return false; if (/^(\d{1,3}\.){3}\d{1,3}$/.test(h) && (/^(10\.|127\.|169\.254\.|192\.168\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h==='0.0.0.0')) return false; if (h==='::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return false; return true; } catch { return false; } }
  async function worldDownloadImage(url) {
    if (!worldPortraitUrl(url)) throw new Error('رابط الصورة يجب أن يكون رابط HTTP أو HTTPS عاماً.');
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),15000);
    try {
      const response=await fetch(url,{signal:controller.signal,redirect:'follow',headers:{'Accept':'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8','User-Agent':'NIGHT-CITY-Discord-Bot/1.0'}});
      if (!response.ok) throw new Error('تعذر تحميل الصورة (HTTP '+response.status+').');
      if (!worldPortraitUrl(response.url)) throw new Error('وجهة تحويل الرابط غير مسموحة.');
      const declared=Number(response.headers.get('content-length')||0);
      if (declared>8*1024*1024) throw new Error('حجم الصورة يتجاوز 8MB.');
      const chunks=[]; let total=0;
      if (!response.body) throw new Error('رابط الصورة لا يحتوي على ملف.');
      const reader=response.body.getReader();
      while(true) {
        const {done,value}=await reader.read();
        if(done) break;
        total+=value.byteLength;
        if(total>8*1024*1024) { await reader.cancel(); throw new Error('حجم الصورة يتجاوز 8MB.'); }
        chunks.push(Buffer.from(value));
      }
      const buffer=Buffer.concat(chunks);
      const sharp=require('sharp'), meta=await sharp(buffer,{failOn:'error'}).metadata();
      if (!buffer.length || !meta.format) throw new Error('الملف المرفوع ليس صورة قابلة للقراءة.');
      return {buffer,format:meta.format};
    } finally { clearTimeout(timer); }
  }
  function worldMedic(i) { return admin(i) || Boolean(MEDIC_ROLE_ID && i.member?.roles?.cache?.has(MEDIC_ROLE_ID)); }
  function worldIdentityList(uid) {
    const raw = world.identities[uid];
    if (!raw) return [];
    return Array.isArray(raw) ? raw : [raw];
  }
  function worldIdentityText(uid) {
    const list = worldIdentityList(uid);
    if (!list.length) return 'No identity record found.';
    return list.map((x,n) => '**IDENTITY ' + (n+1) + '**\n**FULL NAME:** ' + x.name + '\n**IDENTIFICATION NUMBER:** ' + x.number + '\n**AGE:** ' + (x.age || 'Not provided') + '\n**FAMILY / HOUSEHOLD:** ' + (x.family || 'Not provided') + '\n**DIGITAL FINGERPRINT:** ' + x.fingerprint + '\n**STATUS:** ' + (x.active ? 'ACTIVE' : 'SUSPENDED')).join('\n\n');
  }
  function worldIdentityPage(uid, page = 0) {
    const list = worldIdentityList(uid).slice().sort((a,b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const licenses = Object.values(world.licenses)
      .filter(x => x.memberId === uid)
      .sort((a,b) => new Date(b.issuedAt || 0) - new Date(a.issuedAt || 0));
    const staffCards = Object.values(world.cards)
      .filter(x => x.memberId === uid)
      .sort((a,b) => new Date(b.issuedAt || 0) - new Date(a.issuedAt || 0));
    const pageSize = 9;
    const pages = Math.max(1, Math.ceil(list.length / pageSize));
    const current = Math.max(0, Math.min(Number(page) || 0, pages - 1));
    const chunk = list.slice(current * pageSize, (current + 1) * pageSize);
    const components = [];
    if (pages > 1) {
      const prev = worldBtn('world_identity_page_' + uid + '_' + (current - 1), 'PREVIOUS');
      const next = worldBtn('world_identity_page_' + uid + '_' + (current + 1), 'NEXT');
      prev.setDisabled(current === 0);
      next.setDisabled(current >= pages - 1);
      components.push(worldRow(prev, next));
    }
    const embeds = chunk.map(identity => {
      const linked = licenses.filter(x => x.identityNumber === identity.number);
      const licenseText = linked.length
        ? linked.map(x => '**' + x.type + '** — ' + x.key + '\\nالحالة: ' + (x.status || 'سارية') + ' | الإصدار: ' + (x.issuedAt ? new Date(x.issuedAt).toLocaleDateString('ar-SA') : '—')).join('\\n\\n')
        : 'لا توجد رخص مرتبطة بهذه الشخصية.';
      const body = '**الاسم الكامل:** ' + identity.name +
        '\\n**رقم الهوية:** ' + identity.number +
        '\\n**العمر:** ' + (identity.age || '—') +
        '\\n**تاريخ/مدينة الميلاد:** ' + (identity.birthDate || identity.birthCity || '—') +
        '\\n**أفراد الأسرة:** ' + (identity.family || '—') +
        '\\n**البصمة الرقمية:** ' + (identity.fingerprint || '—') +
        '\\n**حالة الهوية:** ' + (identity.active ? 'معتمدة وسارية' : 'غير سارية') +
        '\\n\\n**الرخص المرتبطة بالشخصية (' + linked.length + '):**\\n' + licenseText;
      return worldEmbed('ملف الشخصية — ' + identity.name, body, identity.active ? 0xC9A227 : 0x777777, identity.portraitUrl);
    });
    if (!list.length) embeds.push(worldEmbed('الهويات الشخصية', 'لا توجد هويات مسجلة لهذا الحساب.'));
    if (current === 0 && staffCards.length) {
      const staffText = staffCards.map(card =>
        '**' + (card.key || 'بطاقة وظيفية') + '**\\nالجهة: ' + (card.agency || '—') +
        '\\nالقسم: ' + (card.department || '—') + '\\nالرتبة: ' + (card.rank || '—') +
        '\\nالشخصية: ' + (card.identityNumber || 'غير محددة')
      ).join('\\n\\n');
      embeds.push(worldEmbed('جميع البطاقات الوظيفية (' + staffCards.length + ')', staffText, 0xC9A227));
    }
    if (current === 0 && !licenses.length && !staffCards.length && !list.length) {
      embeds.push(worldEmbed('الرخص والبطاقات', 'لا توجد رخص أو بطاقات وظيفية مسجلة لهذا الحساب.'));
    }
    return { ephemeral:true, embeds:embeds.slice(0,10), components };
  }
  async function worldReviewChannel(guild) {
    return typeof client.ciaGetLogChannel === 'function' ? client.ciaGetLogChannel(guild) : null;
  }
  function worldReviewButtons(requestId) {
    return worldRow(worldBtn('world_review_approve_' + requestId, 'APPROVE', ButtonStyle.Success), worldBtn('world_review_reject_' + requestId, 'REJECT', ButtonStyle.Danger));
  }

  client.on('interactionCreate', async i => {
    try {
      if (i.isButton()) {
        const id = i.customId;
        if (id === 'world_panel') {
          if (!adminOnly(i)) return;
          return i.reply({ ephemeral:true, embeds:[worldEmbed('مركز الأنظمة المركزية','الهويات والبصمات مشتركة لجميع الأعضاء. البطاقات الوظيفية والصكوك والسجلات تُدار من هنا.')],
            components:[
              worldRow(new StringSelectMenuBuilder().setCustomId('world_identity_license_menu').setPlaceholder('الهوية والرخص').addOptions(
                {label:'طلب إصدار هوية',value:'identity_create',description:'إنشاء هوية جديدة وإرسالها للمراجعة'},
                {label:'عرض هوياتي',value:'identity_view',description:'عرض الهويات المعتمدة'},
                {label:'طلب إصدار رخصة',value:'license_request',description:'التقديم على رخصة مرتبطة بهوية معتمدة'},
                {label:'عرض رخصي',value:'license_view',description:'عرض الرخص الصادرة'}
              )),
              worldRow(worldBtn('world_identity_search','SEARCH RECORDS'),worldBtn('world_card_issue','ISSUE STAFF CARD'),worldBtn('world_license_issue','ISSUE LICENSE')),
              worldRow(worldBtn('world_rescue_request','طلب إنعاش',ButtonStyle.Danger),worldBtn('world_rescue_queue','طلبات الإنعاش')),
              worldRow(worldBtn('world_property_add','إضافة عقار'),worldBtn('world_property_list','العقارات'),worldBtn('world_property_buy','طلب شراء')),
              worldRow(worldBtn('world_activity_add','موقع نشاط RP'),worldBtn('world_audit','سجل العمليات'),worldBtn('world_publish','نشر لوحة الأعضاء'))
            ]});
        }
        if (id === 'world_documents_back') {
          return i.update({
            embeds:[worldEmbed('لوحة الهويات','اختر الخدمة المطلوبة من الأزرار التالية.')],
            components:[
              worldRow(worldBtn('world_identity_create','إنشاء هوية',ButtonStyle.Success),worldBtn('world_identity_view','هوياتي',ButtonStyle.Primary)),
              worldRow(worldBtn('world_license_request','طلب رخصة',ButtonStyle.Primary),worldBtn('world_license_view','رخصي',ButtonStyle.Secondary)),
              worldRow(worldBtn('world_card_issue','إصدار بطاقة وظيفية',ButtonStyle.Success),worldBtn('world_staff_card_view','بطاقتي الوظيفية',ButtonStyle.Secondary))
            ]
          });
        }
        if (id === 'world_identity_create') {
          const m = new ModalBuilder().setCustomId('world_identity_modal').setTitle('طلب إصدار هوية');
          m.addComponents(worldRow(worldInput('full_name','الاسم الكامل (بالإنجليزية)',TextInputStyle.Short,true,80,'Enter your full name in English')),worldRow(worldInput('age','AGE OR DATE OF BIRTH',TextInputStyle.Short,true,10,'14 or 15/08/2000')),worldRow(worldInput('family','بيانات العائلة (بالإنجليزية)',TextInputStyle.Short,true,80,'Enter family details in English')),worldRow(worldInput('birth_city','City of Birth (optional)',TextInputStyle.Short,false,50)),worldRow(worldInput('portrait_url','رابط صورة الهوية',TextInputStyle.Short,true,400,'ألصق رابط الصورة هنا')));
          return i.showModal(m);
        }
        if (id === 'world_identity_view' || id === 'world_staff_card_view') {
          const list = worldIdentityList(i.user.id);
          const cards = Object.values(world.cards).filter(x => x.memberId === i.user.id);
          if (!list.length && !cards.length) return i.reply({content:'لا توجد هوية أو بطاقة وظيفية مسجلة لهذا الحساب.',ephemeral:true});
          return i.reply(worldIdentityPage(i.user.id, 0));
        }
        if (id.startsWith('world_identity_page_')) {
          const match=id.match(/^world_identity_page_(\d{17,22})_(\d+)$/);
          if (!match) return i.reply({content:'Unable to open the identity page.',ephemeral:true});
          const uid=match[1], page=Number(match[2]);
          if (uid!==i.user.id && !requireAccess(i, 'identityView')) return;
          return i.update(worldIdentityPage(uid,page));
        }
        if (id === 'world_license_view') {
          const identities = worldIdentityList(i.user.id);
          const cards = Object.values(world.cards).filter(x => x.memberId === i.user.id);
          if (!identities.length && !cards.length) return i.reply({content:'لا توجد هوية أو بطاقة مسجلة لهذا الحساب.',ephemeral:true});
          return i.reply(worldIdentityPage(i.user.id, 0));
        }
        if (id === 'world_license_request') {
          const list = worldIdentityList(i.user.id).filter(x => x.active && x.portraitUrl);
          if (!list.length) return i.reply({content:'An approved identity with a portrait is required before applying for a license.',ephemeral:true});
          const m = new ModalBuilder().setCustomId('world_license_request_modal').setTitle('C.I.A LICENSE APPLICATION');
          m.addComponents(worldRow(worldInput('identity_number','IDENTITY NUMBER (NC-000010)',TextInputStyle.Short,true,20)),worldRow(worldInput('license_type','LICENSE TYPE',TextInputStyle.Short,true,50)),worldRow(worldInput('license_note','NOTES OR VALIDITY PERIOD',TextInputStyle.Short,false,100)),worldRow(worldInput('license_portrait_url','LICENSE IMAGE URL (HTTPS image link)',TextInputStyle.Short,true,200,'Paste a direct Discord image URL')));
          return i.showModal(m);
        }
        if (id === 'world_identity_search') {
          if (!requireAccess(i, 'identityView')) return;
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
            worldRow(worldInput('identity_number','اسم الشخصية / رقم الهوية',TextInputStyle.Short,true,80)),
            worldRow(worldInput('agency','الجهة: C.I.A أو وزارة الداخلية',TextInputStyle.Short,true,40)),
            worldRow(worldInput('department','القطاع أو القسم',TextInputStyle.Short,true,60)),
            worldRow(worldInput('rank','الرتبة',TextInputStyle.Short,true,60))
          );
          else m.addComponents(
            worldRow(worldInput('member_id','معرّف العضو',TextInputStyle.Short,true,22)),
            worldRow(worldInput('identity_number','اسم الشخصية / رقم الهوية',TextInputStyle.Short,true,80)),
            worldRow(worldInput('license_type','LICENSE TYPE',TextInputStyle.Short,true,50)),
            worldRow(worldInput('license_note','NOTES OR VALIDITY PERIOD',TextInputStyle.Short,false,100))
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

      if (i.isStringSelectMenu() && i.customId==='world_identity_license_menu') {
        const choice=i.values[0];
        if (choice==='identity_create') {
          const m=new ModalBuilder().setCustomId('world_identity_modal').setTitle('طلب إصدار هوية');
          m.addComponents(worldRow(worldInput('full_name','الاسم الكامل (بالإنجليزية)',TextInputStyle.Short,true,80,'Enter your full name in English')),worldRow(worldInput('age','AGE OR DATE OF BIRTH',TextInputStyle.Short,true,10,'14 or 15/08/2000')),worldRow(worldInput('family','بيانات العائلة (بالإنجليزية)',TextInputStyle.Short,true,80,'Enter family details in English')),worldRow(worldInput('birth_city','City of Birth (optional)',TextInputStyle.Short,false,50)),worldRow(worldInput('portrait_url','رابط صورة الهوية',TextInputStyle.Short,true,400,'ألصق رابط الصورة هنا')));
          return i.showModal(m);
        }
        if (choice==='identity_view' || choice==='license_view') {
          const identities=worldIdentityList(i.user.id);
          if (!identities.length) return i.reply({content:'لا توجد هوية مسجلة لهذا الحساب.',ephemeral:true});
          return i.reply(worldIdentityPage(i.user.id,0));
        }
        if (choice==='license_request') {
          const list=worldIdentityList(i.user.id).filter(x=>x.active && x.portraitUrl);
          if (!list.length) return i.reply({content:'يجب اعتماد هويتك أولاً قبل طلب الرخصة.',ephemeral:true});
          const m=new ModalBuilder().setCustomId('world_license_request_modal').setTitle('C.I.A LICENSE APPLICATION');
          m.addComponents(worldRow(worldInput('identity_number','IDENTITY NUMBER (NC-000010)',TextInputStyle.Short,true,20)),worldRow(worldInput('license_type','LICENSE TYPE',TextInputStyle.Short,true,50)),worldRow(worldInput('license_note','NOTES OR VALIDITY PERIOD',TextInputStyle.Short,false,100)),worldRow(worldInput('license_portrait_url','LICENSE IMAGE URL (Discord CDN)',TextInputStyle.Short,true,200,'Paste a direct Discord image URL')));
          return i.showModal(m);
        }
      }

      if (i.isStringSelectMenu() && i.customId==='world_property_buy_pick') {
        const p=world.properties[i.values[0]];
        if (!p || p.status!=='متاح') return i.reply({content:'العقار لم يعد متاحاً.',ephemeral:true});
        p.status='طلب شراء'; p.requestedBy=i.user.id; p.requestedAt=new Date().toISOString(); worldLog(i.user.id,'طلب شراء عقار',p.id+' — '+p.name);
        await i.deferReply({ephemeral:true});
        await i.channel.send({embeds:[worldEmbed('طلب شراء عقار', '**العقار:** '+p.name+'\n**النوع:** '+p.type+'\n**السعر:** '+p.price+' RP\n**المتقدم:** <@'+i.user.id+'>\nتحقق من الدفع قبل اعتماد الصك.')],
          components:[worldRow(worldBtn('world_property_approve_'+p.id,'اعتماد بعد التحقق',ButtonStyle.Success),worldBtn('world_property_reject_'+p.id,'رفض الطلب',ButtonStyle.Danger))]});
        return i.editReply({content:'تم إرسال طلب الشراء للإدارة. لن يصدر الصك إلا بعد اعتماد الدفع.'});
      }

      if (i.isChannelSelectMenu() && i.customId==='world_publish_channel') {
        if (!adminOnly(i)) return;
        const ch=i.guild.channels.cache.get(i.values[0]);
        if (!ch || ![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch.type)) return i.reply({content:'القناة غير صالحة.',ephemeral:true});
        await i.deferReply({ephemeral:true});
        await ch.send({embeds:[worldEmbed('الخدمات المركزية للأعضاء','أنشئ هويتك، اطلب الإنعاش، أو استعرض العقارات.')],
          components:[worldRow(new StringSelectMenuBuilder().setCustomId('world_identity_license_menu').setPlaceholder('الهوية والرخص').addOptions(
              {label:'طلب إصدار هوية',value:'identity_create',description:'إنشاء هوية جديدة وإرسالها للمراجعة'},
              {label:'عرض هوياتي',value:'identity_view',description:'عرض الهويات المعتمدة'},
              {label:'طلب إصدار رخصة',value:'license_request',description:'التقديم على رخصة مرتبطة بهوية معتمدة'},
              {label:'عرض رخصي',value:'license_view',description:'عرض الرخص الصادرة'}
            )),
            worldRow(worldBtn('world_my_deeds','صكوكي')),
            worldRow(worldBtn('world_rescue_request','طلب إنعاش',ButtonStyle.Danger),worldBtn('world_property_list','عرض العقارات'),worldBtn('world_property_buy','طلب شراء'))]});
        return i.editReply({content:'تم نشر لوحة الأعضاء في '+ch+'.'});
      }

            if (i.isButton() && (i.customId.startsWith('world_review_approve_') || i.customId.startsWith('world_review_reject_'))) {
        const identityDecision = i.customId.startsWith('world_review_approve_') ? 'identityApprove' : 'identityReject';
        if (!requireAccess(i, identityDecision)) return;
        await i.deferUpdate();
          const approve=i.customId.startsWith('world_review_approve_'), requestId=i.customId.slice(approve?'world_review_approve_'.length:'world_review_reject_'.length), req=world.requests[requestId];
          if (!req || req.status==='مقبول' || req.status==='مرفوض') return i.editReply({content:'تمت معالجة هذا الطلب مسبقاً أو لم يعد موجوداً.',components:[]});
          req.status=approve?'مقبول':'مرفوض'; req.reviewedBy=i.user.id; req.reviewedAt=new Date().toISOString();
          if (approve && req.type==='identity') {
            const list=worldIdentityList(req.userId);
            list.push({...req.identity,active:true,approvedBy:i.user.id,approvedAt:req.reviewedAt});
            world.identities[req.userId]=list;
          }
          if (approve && req.type==='license') {
            const key='LIC-'+Date.now().toString().slice(-8);
            world.licenses[key]={key,memberId:req.userId,type:req.license.type,note:req.license.note,identityNumber:req.identityNumber,portraitUrl:req.portraitUrl,issuedBy:i.user.id,issuedAt:req.reviewedAt,status:'سارية'};
            req.licenseKey=key;
          }
          worldSave(); worldLog(i.user.id,req.status==='مقبول'?'قبول طلب '+req.type:'رفض طلب '+req.type,requestId+' — '+req.userId);
          await i.editReply({embeds:[worldEmbed(req.status==='مقبول'?'تم قبول الطلب':'تم رفض الطلب','**رقم الطلب:** '+requestId+'\n**العضو:** <@'+req.userId+'>\n**نوع الطلب:** '+(req.type==='identity'?'هوية':'رخصة')+'\n**المسؤول:** <@'+i.user.id+'>\n**القرار:** '+req.status,req.status==='مقبول'?0x2ECC71:0xE74C3C)],components:[]});
          const member=await i.guild.members.fetch(req.userId).catch(()=>null);
          if (member && req.status==='مقبول' && req.type==='identity') {
            const cardEmbed=worldEmbed('IDENTITY APPROVED — PERSONNEL RECORDS','**IDENTITY NUMBER:** '+req.identity.number+'\n**FULL NAME:** '+req.identity.name+'\n**STATUS:** ACTIVE',0x2ECC71,req.cardUrl||req.portraitUrl);
            member.send({content:'Your C.I.A. identity application has been approved.',embeds:[cardEmbed]}).catch(()=>{});
          } else if (member && req.status==='مقبول' && req.type==='license') {
            const cardEmbed=worldEmbed('C.I.A LICENSE APPROVED','**LICENSE NUMBER:** '+req.licenseKey+'\n**LICENSE TYPE:** '+req.license.type+'\n**STATUS:** ACTIVE',0x2ECC71);
            try {
              const response=await fetch(req.portraitUrl);
              if (!response.ok) throw new Error('license portrait unavailable');
              const photo=Buffer.from(await response.arrayBuffer());
              const identity=worldIdentityList(req.userId).find(x=>x.number===req.identityNumber);
              const png=await renderCIACard(photo,{name:req.identityName||identity?.name||member.user.username,type:req.license.type,key:req.licenseKey,status:'سارية'},'license');
              cardEmbed.setImage('attachment://cia-license.png');
              await member.send({content:'Your C.I.A. license has been approved. Your official card is attached.',embeds:[cardEmbed],files:[{attachment:png,name:'cia-license.png'}]});
            } catch (error) {
              console.error('CIA license card render failed:',error);
              await member.send({content:'Your C.I.A. license has been approved.',embeds:[cardEmbed]}).catch(()=>{});
            }
          } else if (member) {
            member.send('تم رفض طلبك رقم '+requestId+'. يمكنك التواصل مع الإدارة للاستفسار.').catch(()=>{});
          }
          return;
        }

if (i.isModalSubmit()) {
        const id=i.customId;
        if (id==='world_identity_modal') {
          const name=i.fields.getTextInputValue('full_name').trim(), birthInput=i.fields.getTextInputValue('age').trim(), family=i.fields.getTextInputValue('family').trim(), birthCity=i.fields.getTextInputValue('birth_city').trim();
          const portraitUrl=i.fields.getTextInputValue('portrait_url').trim();
          let age, birthDate='';
          const dateMatch=birthInput.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
          if (dateMatch) {
            const day=Number(dateMatch[1]), month=Number(dateMatch[2]), year=Number(dateMatch[3]);
            const dob=new Date(Date.UTC(year,month-1,day)), today=new Date();
            if (dob.getUTCFullYear()!==year || dob.getUTCMonth()!==month-1 || dob.getUTCDate()!==day || dob>new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()))) return i.reply({content:'تاريخ الميلاد غير صحيح. استخدم الصيغة 15/08/2000 وتأكد أنه ليس في المستقبل.',ephemeral:true});
            age=today.getUTCFullYear()-year-((today.getUTCMonth()<month-1 || (today.getUTCMonth()===month-1 && today.getUTCDate()<day))?1:0);
            birthDate=dateMatch[0];
            if (age<0 || age>120) return i.reply({content:'تاريخ الميلاد ينتج عمرًا غير صالح.',ephemeral:true});
          } else if (/^\d{1,3}$/.test(birthInput) && Number(birthInput)>=1 && Number(birthInput)<=120) {
            age=Number(birthInput);
          } else return i.reply({content:'أدخل العمر بالأرقام الإنجليزية مثل 14، أو تاريخ الميلاد مثل 15/08/2000.',ephemeral:true});
          const latinOnly = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u;
          if (!latinOnly.test(name) || !latinOnly.test(family) || (birthCity && !latinOnly.test(birthCity))) return i.reply({content:'اكتب الاسم وبيانات العائلة ومدينة الميلاد باللغة الإنجليزية فقط حتى تظهر البطاقة بالإنجليزية بالكامل.',ephemeral:true});

          if (!portraitUrl || !/^https:\/\//i.test(portraitUrl)) return i.reply({content:'أدخل رابط صورة يبدأ بـ HTTPS ثم أعد إرسال الطلب.',ephemeral:true});
          await i.deferReply({ephemeral:true});
          const reviewChannel=await worldReviewChannel(i.guild);
          if (!reviewChannel) return i.editReply({content:'The review channel is not configured. Please contact an administrator.'});
          let downloaded;
          try { downloaded=await worldDownloadImage(portraitUrl); }
          catch(error) { console.error('Identity image download failed:',error); return i.editReply({content:'تعذر تحميل الصورة. تأكد أن الرابط عام ويفتح الصورة نفسها (وليس صفحة موقع)، وأن الملف صورة صالحة وأقل من 8MB. لا يشترط امتداد معين للرابط.'}); }
          const {buffer,format}=downloaded, meta={format};
          const number=nextIdentityNumber(), crypto=require('node:crypto'), fingerprint='FP-'+crypto.randomBytes(5).toString('hex').toUpperCase(), requestId=worldId('REQ-','request',6);
          const identity={number,fingerprint,name,age,family,birthDate,birthCity,portraitUrl,active:true,createdAt:new Date().toISOString()};
          const png=await renderCIACard(buffer,identity,'identity');
          const reviewEmbed=worldEmbed('طلب هوية جديد — السجل المدني','**مقدم الطلب:** <@'+i.user.id+'>\n**رقم الطلب:** '+requestId+'\n**الاسم الكامل:** '+name+'\n**رقم الهوية:** '+number+'\n**العمر:** '+age+'\n**بيانات العائلة:** '+family+'\n**تاريخ الميلاد:** '+birthDate+'\n**الحالة:** قيد المراجعة',0xC9A227);
          reviewEmbed.setImage('attachment://cia-identity.png');
          const portraitExt=meta.format==='jpeg'?'jpg':meta.format;
          const review=await reviewChannel.send({embeds:[reviewEmbed],files:[{attachment:png,name:'cia-identity.png'},{attachment:buffer,name:'identity-portrait.'+portraitExt}],components:[worldReviewButtons(requestId)]});
          const savedPortrait=review.attachments.find(a=>a.name?.startsWith('identity-portrait.'));
          if (savedPortrait?.url) identity.portraitUrl=savedPortrait.url;
          world.requests[requestId]={id:requestId,type:'identity',userId:i.user.id,guildId:i.guildId,status:'بانتظار المراجعة',identity,reviewChannelId:reviewChannel.id,reviewMessageId:review.id,portraitUrl:identity.portraitUrl,cardUrl:review.attachments.find(a=>a.name==='cia-identity.png')?.url||null,createdAt:new Date().toISOString()};
          worldSave(); worldLog(i.user.id,'إرسال طلب هوية للمراجعة',requestId);
          let dmSent=true;
          try { await i.user.send({content:'هذه معاينة بطاقة هويتك. الطلب بانتظار اعتماد الإدارة.',embeds:[worldEmbed('معاينة بطاقة الهوية','**رقم الطلب:** '+requestId+'\n**رقم الهوية:** '+number+'\n**الاسم الكامل:** '+name+'\n**الحالة:** قيد المراجعة',0xC9A227)],files:[{attachment:png,name:'cia-identity-preview.png'}]}); }
          catch { dmSent=false; }
          return i.editReply({content:dmSent?'Your identity card has been created and sent to your DMs. A copy was sent to the review team. It becomes valid after approval.':'Your card was sent to the review team, but I could not DM you. Enable server DMs and contact an administrator.',components:[worldRow(worldBtn('world_documents_back','رجوع إلى لوحة الوثائق',ButtonStyle.Secondary))]});
        }
        if (id==='world_license_request_modal') {
          const identityNumber=i.fields.getTextInputValue('identity_number').trim().toUpperCase(), type=i.fields.getTextInputValue('license_type').trim(), note=i.fields.getTextInputValue('license_note').trim(); let portraitUrl=i.fields.getTextInputValue('license_portrait_url').trim();
          const identity=worldIdentityList(i.user.id).find(x=>x.number===identityNumber && x.active);
          if (!identity) return i.reply({content:'رقم الهوية غير صحيح أو لا توجد هوية معتمدة.',ephemeral:true});
          if (!portraitUrl || !worldPortraitUrl(portraitUrl)) return i.reply({content:'رابط صورة الرخصة مطلوب. أضف رابط صورة مباشر من أي موقع بصيغة HTTPS ثم أعد إرسال الطلب.',ephemeral:true});
          await i.deferReply({ephemeral:true});
          const reviewChannel=await worldReviewChannel(i.guild);
          if (!reviewChannel) return i.editReply({content:'The review channel is not configured. Please contact an administrator.'});
          let downloaded;
          try { downloaded=await worldDownloadImage(portraitUrl); }
          catch(error) {
            console.error('License image URL download failed:',error);
            await i.editReply({content:'الرابط لم يعمل. ارفع صورة الرخصة الآن كمرفق في هذه القناة خلال دقيقتين، وسأكمل الطلب تلقائياً.'});
            try {
              const prompt=await i.channel.send({content:'<@'+i.user.id+'> أرفق صورة الرخصة هنا كملف صورة (PNG أو JPG أو WEBP)، ولا ترسل رابطاً.'});
              const messages=await i.channel.awaitMessages({filter:m=>m.author.id===i.user.id && m.attachments.size>0,max:1,time:120000,errors:['time']});
              const uploaded=messages.first(), attachment=uploaded.attachments.find(a=>!a.contentType || a.contentType.startsWith('image/')) || uploaded.attachments.first();
              portraitUrl=attachment.url;
              downloaded=await worldDownloadImage(portraitUrl);
              await prompt.delete().catch(()=>{});
            } catch(uploadError) {
              console.error('License image attachment fallback failed:',uploadError);
              return i.editReply({content:'ما قدرت أستلم صورة صالحة. أعد طلب الرخصة وارفع الصورة كمرفق PNG أو JPG أو WEBP أقل من 8MB.'});
            }
          }
          const photoBuffer=downloaded.buffer, photoType=downloaded.format==='jpeg'?'image/jpeg':downloaded.format==='png'?'image/png':'image/webp';
          const requestId=worldId('REQ-','request',6);
          world.requests[requestId]={id:requestId,type:'license',userId:i.user.id,guildId:i.guildId,status:'بانتظار المراجعة',identityNumber:identity.number,identityName:identity.name,portraitUrl,license:{type,note},createdAt:new Date().toISOString()};
          const review=await reviewChannel.send({embeds:[worldEmbed('NEW LICENSE APPLICATION','**APPLICANT:** <@'+i.user.id+'>\n**REQUEST ID:** '+requestId+'\n**IDENTITY NUMBER:** '+identity.number+'\n**FULL NAME:** '+identity.name+'\n**LICENSE TYPE:** '+type+'\n**NOTES:** '+(note||'None')+'\n**STATUS:** PENDING REVIEW',0xC9A227,portraitUrl)],files:[{attachment:photoBuffer,name:'license-portrait.'+(photoType==='image/jpeg'?'jpg':photoType.split('/')[1])}],components:[worldReviewButtons(requestId)]});
          world.requests[requestId].reviewMessageId=review.id; world.requests[requestId].reviewChannelId=reviewChannel.id; worldSave(); worldLog(i.user.id,'تقديم طلب رخصة',requestId+' — '+type);
          return i.editReply({content:'Your license application has been sent to the review team.'});
        }
        if (id==='world_identity_search_modal') {
          if (!adminOnly(i)) return;
          const uid=i.fields.getTextInputValue('member_id').trim(), list=worldIdentityList(uid);
          if (!list.length) return i.reply({content:'No identity record found for this member.',ephemeral:true});
          return i.reply(worldIdentityPage(uid, 0));
        }
        if (id==='world_card_modal') {
          if (!adminOnly(i)) return;
          const uid=i.fields.getTextInputValue('member_id').trim();
          await i.deferReply({ephemeral:true});
          let member; try { member=await i.guild.members.fetch(uid); } catch { return i.editReply({content:'Member not found.'}); }
          const identityNumber=i.fields.getTextInputValue('identity_number').trim();
          const identity=worldIdentityList(uid).find(x=>x.active && x.portraitUrl && x.number.toLowerCase()===identityNumber.toLowerCase());
          if (!identity) return i.editReply({content:'لم يتم العثور على هوية معتمدة بهذه الشخصية. أدخل اسم الشخصية كما يظهر في سجل الهويات.'});
          const key='CARD-'+Date.now().toString().slice(-8);
          const card={key,memberId:uid,agency:i.fields.getTextInputValue('agency').trim(),department:i.fields.getTextInputValue('department').trim(),
            rank:i.fields.getTextInputValue('rank').trim(),equipment:'',identityNumber:identity.number,issuedBy:i.user.id,issuedAt:new Date().toISOString()};
          world.cards[key]=card; worldSave(); worldLog(i.user.id,'إصدار بطاقة وظيفية',key+' — '+uid);
          try {
            const downloaded=await worldDownloadImage(identity.portraitUrl);
            const png=await renderCIACard(downloaded.buffer,{...card,name:identity.name},'job');
            const cardEmbed=worldEmbed('OFFICIAL STAFF CARD','**CARD NUMBER:** '+key+'\n**AGENCY:** '+card.agency+'\n**DEPARTMENT:** '+card.department+'\n**RANK:** '+card.rank,0xC9A227);
            cardEmbed.setImage('attachment://night-city-staff-card.png');
            await member.send({embeds:[cardEmbed],files:[{attachment:png,name:'night-city-staff-card.png'}]});
            return i.editReply({content:'تم إصدار البطاقة الوظيفية وإرسال النسخة المصورة إلى الخاص للعضو '+member+'.',embeds:[cardEmbed],files:[{attachment:png,name:'night-city-staff-card.png'}]});
          } catch (error) {
            console.error('Staff card render or DM failed:',error);
            return i.editReply({content:'تم حفظ البطاقة الوظيفية، لكن تعذر تجهيز الصورة أو إرسالها في الخاص. راجع سجلات البوت.'});
          }
        }
        if (id==='world_license_modal') {
          if (!adminOnly(i)) return;
          const uid=i.fields.getTextInputValue('member_id').trim();
          await i.deferReply({ephemeral:true});
          let member; try { member=await i.guild.members.fetch(uid); } catch { return i.editReply({content:'Member not found.'}); }
          const identityNumber=i.fields.getTextInputValue('identity_number').trim();
          const identity=worldIdentityList(uid).find(x=>x.active && x.portraitUrl && x.number.toLowerCase()===identityNumber.toLowerCase());
          if (!identity?.portraitUrl) return i.editReply({content:'لم يتم العثور على هوية معتمدة بهذه الشخصية. أدخل اسم الشخصية كما يظهر في سجل الهويات.'});
          const key='LIC-'+Date.now().toString().slice(-8), license={key,memberId:uid,identityNumber:identity.number,type:i.fields.getTextInputValue('license_type').trim(),
            note:i.fields.getTextInputValue('license_note').trim(),portraitUrl:identity.portraitUrl,issuedBy:i.user.id,issuedAt:new Date().toISOString(),status:'سارية'};
          world.licenses[key]=license; worldLog(i.user.id,'إصدار رخصة C.I.A',key+' — '+uid);
          return i.editReply({embeds:[worldEmbed('رخصة C.I.A','**العضو:** '+member+'\n**النوع:** '+license.type+'\n**الرقم:** '+key+'\n**الحالة:** سارية',0xC9A227,identity.portraitUrl)]});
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
          await i.deferReply({ephemeral:true});
          await ch.send({content:image?'':'🎬 مشهد نهوض الشخصية من سرير المستشفى: '+media,embeds:[e]});
          return i.editReply({content:'تم إنهاء الإنعاش وحفظه في سجل المستشفى.'});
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
      else if (i.isRepliable()&&i.deferred) i.editReply({content:'تعذر إكمال العملية. تم تسجيل الخطأ في سجلات البوت.'}).catch(()=>{});
      else if (i.isRepliable()&&i.replied) i.followUp({content:'تعذر إكمال العملية. تم تسجيل الخطأ في سجلات البوت.',ephemeral:true}).catch(()=>{});
    }
  });
  worldLoad();

  load();
};
