const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  RoleSelectMenuBuilder, ChannelSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  ChannelType, PermissionFlagsBits
} = require('discord.js');

module.exports = function registerNightCityTickets(client) {
  const FILE = process.env.NIGHTCITY_TICKETS_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'nightcity-tickets.json');
  const blank = () => ({ tickets: {}, counter: 0, access: {}, ratings: [], archived: [], designs: {}, threadParents: {}, ticketCategories: {}, activationPanels: {} });
  let db = blank();
  const pending = new Map();
  let queue = Promise.resolve();

  function load() {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      if (fs.existsSync(FILE)) db = { ...blank(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
      else save();
    } catch (e) { console.error('Night City tickets database load failed:', e); db = blank(); }
  }
  function save() {
    const snapshot = JSON.stringify(db, null, 2);
    queue = queue.then(async () => {
      await fs.promises.mkdir(path.dirname(FILE), { recursive: true });
      const tmp = FILE + '.' + process.pid + '.tmp';
      await fs.promises.writeFile(tmp, snapshot);
      await fs.promises.rename(tmp, FILE);
    }).catch(e => console.error('Night City ticket save failed:', e));
    return queue;
  }
  const types = {
    activation: { label: 'التفعيل', emoji: '🔑', color: 0x8B0000, roles: 'activation', questions: [
      'ما اسمك؟', 'كم عمرك؟', 'ما المقصود بـ VDM؟', 'ما المقصود بـ RDM؟', 'ما هو الحاجز السمعي؟', 'ما المقصود بالرول بلاي (Roleplay)؟'
    ]},
    support: { label: 'الدعم الفني', emoji: '🛠️', color: 0x5865F2, roles: 'support', questions: [
      'اشرح المشكلة التي تواجهك.',
      'متى بدأت المشكلة؟',
      'ما الخطوات التي جربتها لحلها؟'
    ]},
    complaint: { label: 'شكوى', emoji: '⚖️', color: 0xED4245, roles: 'complaints', questions: [
      'من الشخص الذي تريد تقديم الشكوى عليه؟ اكتب منشنه أو معرّف Discord حتى يتم استبعاده من مشاهدة الشكوى.',
      'ما سبب الشكوى؟',
      'اشرح تفاصيل الواقعة بوضوح.',
      'هل لديك إثباتات؟ اذكرها، ويمكنك إرفاق الملفات داخل التذكرة بعد إنشائها.'
    ]}
  };
  function embed(title, description, color) {
    return new EmbedBuilder().setColor('#242428').setAuthor({ name: 'NIGHT CITY RP • TICKET CENTER' })
      .setTitle(title).setDescription(description).setFooter({ text: 'NIGHT CITY RP • SECURE SUPPORT SYSTEM' }).setTimestamp();
  }
  function row(...items) { return new ActionRowBuilder().addComponents(...items); }
  function button(id, text, style) { return new ButtonBuilder().setCustomId(id).setLabel(text).setStyle(style || ButtonStyle.Secondary); }
  function isAdmin(i) {
    return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator));
  }
  function hasAccess(i, key) {
    return isAdmin(i) || (db.access[i.guildId]?.[key] || []).some(id => i.member?.roles?.cache?.has(id));
  }
  function requireAccess(i, key) {
    if (hasAccess(i, key)) return true;
    i.reply({ content: 'ليس لديك رتبة مخوّلة لإدارة هذا النوع من التذاكر.', ephemeral: true }).catch(() => {});
    return false;
  }
  function log(payload) {
    if (typeof client.ciaSendLog === 'function') client.ciaSendLog(payload).catch(e => console.error('Ticket report log failed:', e));
  }
  function questionsFor(type) { return types[type].questions; }
  function questionModal(type, number) {
    const qs = questionsFor(type);
    const modal = new ModalBuilder().setCustomId('nc_question').setTitle(types[type].label + ' • السؤال ' + (number + 1) + '/' + qs.length);
    const input = new TextInputBuilder().setCustomId('answer').setLabel(qs[number].slice(0, 45))
      .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000);
    modal.addComponents(row(input));
    return modal;
  }
  async function startFlow(i, type) {
    await i.deferReply({ ephemeral: true });
    const channel = await createTicket(i, { guildId:i.guildId, userId:i.user.id, type, answers:[], index:0, draft:type!=='activation', startedAt:new Date().toISOString() });
    return i.editReply({ content: (type==='activation'?'تم إنشاء طلب التفعيل الخاص بك: ':'تم إنشاء تذكرتك الخاصة: ') + channel + (type==='activation'?'\nافتح القناة واضغط «بدء الأسئلة» عندما تكون مستعدًا.':'\nافتح القناة واضغط «بدء الأسئلة» للإجابة عن الطلب.') });
  }
  async function createTicket(i, state) {
    const guild=i.guild, type=types[state.type];
    let reportedId=null;
    if(state.type==='complaint' && state.answers[0]){
      const raw=String(state.answers[0]||''), match=raw.match(/(?:<@!?(\d{17,22})>|\b(\d{17,22})\b)/);
      reportedId=match&&(match[1]||match[2]);
      if(!reportedId)throw new Error('اكتب منشن الشخص المشتكى عليه أو معرّف Discord الصحيح.');
      if(reportedId===state.userId)throw new Error('لا يمكنك تقديم شكوى على نفسك.');
      const reportedMember=await guild.members.fetch(reportedId).catch(()=>null), owner=await guild.members.fetch(state.userId).catch(()=>null);
      if(!reportedMember||!owner)throw new Error('تعذر العثور على صاحب الشكوى أو الشخص المشتكى عليه داخل السيرفر.');
      if(reportedMember.roles.highest.position<=owner.roles.highest.position)throw new Error('نظام الشكاوى مخصص لتقديم شكوى على شخص رتبته أعلى من رتبتك فقط.');
    }
    const roleIds=(db.access[guild.id]?.[type.roles]||[]).filter(id=>guild.roles.cache.has(id));
    const categoryId=db.ticketCategories[guild.id]||db.threadParents[guild.id];
    const category=categoryId?await guild.channels.fetch(categoryId).catch(()=>null):null;
    if(!category||category.type!==ChannelType.GuildCategory)throw new Error('حدد فئة التذاكر أولاً من /ticket-access واختر Category.');
    const botMember=guild.members.me||await guild.members.fetch(client.user.id);
    if(!botMember.permissions.has(PermissionFlagsBits.ManageChannels))throw new Error('البوت يحتاج صلاحية Manage Channels لإنشاء القنوات الخاصة.');
    const owner=await guild.members.fetch(state.userId).catch(()=>null);
    if(!owner)throw new Error('تعذر العثور على صاحب الطلب داخل السيرفر.');
    db.counter=(Number(db.counter)||0)+1;
    const number=String(db.counter).padStart(4,'0');
    const channelName='tickets-'+number;
    const staffAllow=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.AttachFiles,PermissionFlagsBits.EmbedLinks];
    const permissionOverwrites=[
      {id:guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},
      {id:state.userId,allow:staffAllow},
      {id:client.user.id,allow:[...staffAllow,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ManageMessages]},
      ...roleIds.map(id=>({id,allow:staffAllow}))
    ];
    if(reportedId)permissionOverwrites.push({id:reportedId,deny:[PermissionFlagsBits.ViewChannel]});
    const channel=await guild.channels.create({name:channelName,type:ChannelType.GuildText,parent:category.id,permissionOverwrites,reason:'NIGHT CITY RP private ticket '+number});
    const ticket={id:'NC-'+number,number,guildId:guild.id,channelId:channel.id,ownerId:state.userId,type:state.type,status:'مفتوحة',claimedBy:null,transferredTo:null,decision:'قيد المراجعة',answers:state.answers,createdAt:state.startedAt,openedAt:new Date().toISOString(),closedAt:null,closedBy:null,rating:null,...(state.type==='activation'?{activationStage:'waiting_reply',activationIndex:0}:state.draft?{questionStage:'waiting_start'}:{})};
    if(reportedId)ticket.reportedUserId=reportedId;
    db.tickets[channel.id]=ticket; await save();
    const controls=[button('nc_claim','استلام',ButtonStyle.Primary),button('nc_transfer','تحويل الاستلام',ButtonStyle.Secondary),button('nc_close','إغلاق وأرشفة',ButtonStyle.Secondary),button('nc_delete','حذف التذكرة',ButtonStyle.Danger)];
    if(state.type==='activation')controls.push(button('nc_accept','قبول التفعيل',ButtonStyle.Success),button('nc_reject','رفض التفعيل',ButtonStyle.Danger));
    if(state.draft){
      const welcome=embed('𓆩 NIGHT CITY RP • '+type.label+' 𓆪','**رقم التذكرة:** '+ticket.id+'\n\nتم إنشاء قناة طلبك الخاصة بنجاح.\n\nاضغط «بدء الأسئلة» ثم أجب عن الأسئلة بالترتيب. تبقى هذه القناة خاصة بك وبالرتب المخوّلة فقط.',type.color);
      const panel=await channel.send({content:'<@'+state.userId+'>',embeds:[welcome],components:[row(button('nc_ticket_begin:'+channel.id,'بدء الأسئلة',ButtonStyle.Success)),row(...controls)]});
      ticket.panelMessageId=panel.id; await save();
      log({embeds:[embed('تم فتح تذكرة جديدة','**العضو:** <@'+state.userId+'>\n**النوع:** '+type.label+'\n**القناة:** <#'+channel.id+'>\n**الرقم:** '+ticket.id,type.color)]});
      return channel;
    }
    if(state.type==='activation'){
      const welcome=embed('𓆩 NIGHT CITY RP • بوابة التفعيل 𓆪','**رقم الطلب:** '+ticket.id+'\n\nالسلام عليكم ورحمة الله وبركاته.\n\nحياك الله في NIGHT CITY RP. رد على هذه الرسالة بأي تحية، وبعد ردك سأبدأ معك أسئلة التفعيل سؤالًا واحدًا في كل مرة.',0x8B0000);
      await channel.send({content:'<@'+state.userId+'>',embeds:[welcome],components:[row(...controls.slice(0,4))]});
      const rulesChannelId=db.activationPanels[guild.id]?.rulesChannelId;
      await channel.send({content: rulesChannelId ? '📜 قناة القوانين العامة: <#' + rulesChannelId + '>' : '📜 لم تحدد الإدارة قناة القوانين العامة بعد. يرجى مراجعة الإدارة.'});
      log({embeds:[embed('تم فتح طلب تفعيل','**العضو:** <@'+state.userId+'>\n**رقم التذكرة:** '+ticket.id+'\n**القناة:** <#'+channel.id+'>',0x8B0000)]});
      return channel;
    }
    const description=state.answers.map((a,n)=>'**'+(n+1)+'. '+questionsFor(state.type)[n]+'**\n'+a).join('\n\n');
    const design=db.designs[state.type]||{};
    const card=embed(design.title||('NIGHT CITY • '+type.label+' #'+number),(design.description?design.description+'\n\n':'')+'**صاحب التذكرة:** <@'+state.userId+'>\n**رقم الطلب:** '+ticket.id+'\n**القناة:** '+channelName+'\n**الحالة:** مفتوحة\n\n'+description+(state.type==='complaint'?'\n\n🔒 هذه الشكوى خاصة بصاحبها والرتب المخوّلة فقط. الشخص المشتكى عليه ممنوع من مشاهدة القناة.':''),design.color||type.color);
    if(design.imageUrl)card.setImage(design.imageUrl);
    await channel.send({content:'<@'+state.userId+'>'+(roleIds.length?' '+roleIds.map(id=>'<@&'+id+'>').join(' '):''),embeds:[card],components:[row(...controls)]});
    log({embeds:[embed('تم فتح تذكرة جديدة','**العضو:** <@'+state.userId+'>\n**النوع:** '+type.label+'\n**القناة:** <#'+channel.id+'>\n**الرقم:** '+ticket.id,type.color)]});
    return channel;
  }
  async function transcript(channel, ticketId) {
    const messages = [];
    let before;
    while (true) {
      const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) }).catch(() => null);
      if (!batch || !batch.size) break;
      const ordered = [...batch.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
      for (const m of ordered) messages.push({
        id: m.id, authorId: m.author.id, authorTag: m.author.tag,
        content: m.content, createdAt: m.createdAt.toISOString(),
        attachments: await Promise.all([...m.attachments.values()].map(async a => {
          const item = { id: a.id, name: a.name, url: a.url, contentType: a.contentType, size: a.size, saved: false };
          try {
            const folder = path.join(path.dirname(FILE), 'nightcity-ticket-attachments', String(ticketId));
            await fs.promises.mkdir(folder, { recursive: true });
            const safeName = String(a.name || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
            const target = path.join(folder, a.id + '-' + safeName);
            const response = await fetch(a.url);
            if (!response.ok) throw new Error('Attachment download failed: ' + response.status);
            const bytes = Buffer.from(await response.arrayBuffer());
            await fs.promises.writeFile(target, bytes);
            item.archiveFile = target; item.saved = true;
          } catch (error) { item.archiveError = String(error.message || error).slice(0, 180); }
          return item;
        })),
        embeds: m.embeds.map(e => e.toJSON())
      });
      before = batch.last().id;
      if (batch.size < 100) break;
    }
    return messages;
  }
  async function archiveTicket(i, ticket) {
    const channel = i.channel;
    const messages = await transcript(channel, ticket.id);
    ticket.status = 'مغلقة';
    ticket.closedBy = i.user.id;
    ticket.closedAt = new Date().toISOString();
    ticket.durationSeconds = Math.max(0, Math.floor((new Date(ticket.closedAt) - new Date(ticket.createdAt)) / 1000));
    ticket.transcript = messages;
    db.archived.push({ ticketId: ticket.id, channelId: ticket.channelId, ownerId: ticket.ownerId, type: ticket.type, archivedAt: ticket.closedAt, messageCount: messages.length, transcript: messages });
    await save();
    await channel.send({ embeds: [embed('تم إغلاق التذكرة وأرشفتها', '**أغلقها:** <@' + i.user.id + '>\n**المدة:** ' + formatDuration(ticket.durationSeconds) + '\n**تم حفظ سجل المحادثة والمرفقات وروابطها في أرشيف النظام.')] , components: [] });
    if(channel.isThread()){await channel.setArchived(true).catch(()=>{});await channel.setLocked(true).catch(()=>{});}
    else await channel.permissionOverwrites.edit(ticket.ownerId,{SendMessages:false,AddReactions:false}).catch(()=>{});
    const report = embed('تقرير إغلاق تذكرة', '**صاحب التذكرة:** <@' + ticket.ownerId + '>\n**النوع:** ' + types[ticket.type].label + '\n**المسؤول المستلم:** ' + (ticket.claimedBy ? '<@' + ticket.claimedBy + '>' : 'لم يتم الاستلام') + '\n**القرار:** ' + ticket.decision + '\n**المدة:** ' + formatDuration(ticket.durationSeconds) + '\n**عدد الرسائل المحفوظة:** ' + messages.length + '\n**المرفقات المحفوظة:** ' + messages.reduce((n,m) => n + m.attachments.filter(a => a.saved).length, 0) + '\n**التقييم:** ' + (ticket.rating ? ticket.rating.score + '/10' : 'بانتظار التقييم'), types[ticket.type].color);
    log({ embeds: [report] });
    await channel.send({ embeds: [embed('قيّم تجربتك في NIGHT CITY', 'قيّم تعامل الموظف من 1 إلى 10، ثم اكتب ملاحظتك. التقييم داخل هذه التذكرة.', 0xC9A227)], components: [row(new StringSelectMenuBuilder().setCustomId('nc_rate').setPlaceholder('اختر تقييمك من 1 إلى 10').addOptions(Array.from({ length: 10 }, (_, n) => ({ label: (n + 1) + ' / 10', value: String(n + 1) }))))] });
  }

  async function deleteTicket(i,ticket) {
    const channel=i.channel, messages=await transcript(channel,ticket.id);
    ticket.status='مغلقة';ticket.closedBy=i.user.id;ticket.closedAt=new Date().toISOString();
    ticket.durationSeconds=Math.max(0,Math.floor((new Date(ticket.closedAt)-new Date(ticket.createdAt))/1000));
    ticket.transcript=messages;ticket.deletedAt=ticket.closedAt;
    db.archived.push({ticketId:ticket.id,channelId:ticket.channelId,ownerId:ticket.ownerId,type:ticket.type,archivedAt:ticket.closedAt,deleted:true,messageCount:messages.length,transcript:messages});
    await save();
    log({embeds:[embed('تم حذف قناة تذكرة بعد أرشفتها','**رقم التذكرة:** '+ticket.id+'\\n**النوع:** '+types[ticket.type].label+'\\n**حذف بواسطة:** <@'+i.user.id+'>\\n**الرسائل المؤرشفة:** '+messages.length,types[ticket.type].color)]});
    await channel.delete('NIGHT CITY RP ticket deleted after transcript archive');
  }

  function activationSetupPayload(guildId) {
    const d = db.activationPanels[guildId] || {};
    const card = embed(d.title || 'NIGHT CITY • التفعيل', d.description || 'خصص لوحة التفعيل ثم انشرها في القناة المناسبة.', d.color || 0xC9A227);
    if (d.imageUrl) card.setImage(d.imageUrl);
    const styleMenu = new StringSelectMenuBuilder().setCustomId('nc_activation_panel_style').setPlaceholder('اختر شكل زر التفعيل')
      .addOptions(
        { label: 'أزرق — أساسي', value: 'Primary', default: (d.buttonStyle || 'Success') === 'Primary' },
        { label: 'رمادي — ثانوي', value: 'Secondary', default: d.buttonStyle === 'Secondary' },
        { label: 'أخضر — نجاح', value: 'Success', default: (d.buttonStyle || 'Success') === 'Success' },
        { label: 'أحمر — تحذير', value: 'Danger', default: d.buttonStyle === 'Danger' }
      );
    const channelPicker = new ChannelSelectMenuBuilder().setCustomId('nc_activation_panel_channel').setPlaceholder(d.channelId ? 'قناة نشر اللوحة: ' + d.channelId : 'اختر قناة نشر لوحة التفعيل').setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1);
    const rulesPicker = new ChannelSelectMenuBuilder().setCustomId('nc_activation_rules_channel').setPlaceholder(d.rulesChannelId ? 'قناة القوانين: ' + d.rulesChannelId : 'حدد قناة القوانين العامة').setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1);
    return { ephemeral: true, embeds: [card], content: '**إعداد لوحة التفعيل**\nالعنوان: ' + (d.title || 'غير مخصص') + '\nالزر: ' + (d.buttonLabel || 'طلب تفعيل') + '\nالقناة: ' + (d.channelId ? '<#' + d.channelId + '>' : 'لم تحدد بعد'),
      components: [row(button('nc_activation_panel_edit', 'تعديل الكلام والتصميم', ButtonStyle.Primary), button('nc_activation_panel_publish', 'نشر اللوحة', ButtonStyle.Success)), row(styleMenu), row(channelPicker), row(rulesPicker)] };
  }


  const activationQuestions = [
    'ما اسمك؟',
    'كم عمرك؟',
    'ما المقصود بـ VDM؟',
    'ما المقصود بـ RDM؟',
    'ما هو الحاجز السمعي؟',
    'ما المقصود بالرول بلاي (Roleplay)؟'
  ];
  function normalizeArabic(value) {
    return String(value || '').toLowerCase().normalize('NFKC')
      .replace(/[\u064B-\u065F\u0670ـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي')
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[.,!?،؛:()[\]{}"'~_\-]/g,' ').replace(/\s+/g,' ').trim();
  }
  function activationAnswerStatus(index, answer) {
    const a=normalizeArabic(answer);
    if (!a) return 'unclear';
    const has=(words)=>words.some(w=>a.includes(w));
    if (index===0) return a.length>=2 ? 'correct' : 'unclear';
    if (index===1) return /^\d{1,2}$/.test(a) && Number(a)>0 && Number(a)<=99 ? 'correct' : 'incorrect';
    if (index===2) {
      const direct=has(['الصدم العشوائي','صدم عشوائي','الدهس العشوائي','دهس عشوائي','الدعس العشوائي','دعس عشوائي','صدم المواطنين','دعس المواطنين','دهس المواطنين','صدم المدنيين','دعس المدنيين','دهس المدنيين','vdm']);
      const vehicle=has(['سياره','سيارت','مركبه','مركبت','موتر','دباب','مركبة']);
      const harm=has(['دهس','صدم','دعس','قتل','اذي','ايذاء']);
      const noReason=has(['بدون سبب','بدون اي سبب','من غير سبب','من دون سبب','بلا سبب','بلا مبرر','ماله سبب','بدون مبرر','عشوائي','دون سبب','دون اي سبب','ما له سبب']);
      return direct || (vehicle&&harm&&noReason) ? 'correct' : (vehicle||harm?'unclear':'incorrect');
    }
    if (index===3) {
      const direct=has(['القتل العشوائي','قتل عشوائي','الاعتداء العشوائي','ضرب عشوائي','الطلق العشوائي','طلق عشوائي','اطلاق النار العشوائي','اطلاق نار عشوائي','اطلاق النار بدون سبب','اطلاق النار على اللاعبين بدون سبب','r dm','rdm','قتل المواطنين بدون سبب','قتل لاعب بدون سبب']);
      const harm=has(['قتل','تقتل','ضرب','تضرب','اعتداء','يعتدي','يهاجم','هجوم','طلق','اطلاق','اطلق','نار']);
      const noReason=has(['بدون سبب','من غير سبب','بلا سبب','ماله سبب','بدون مبرر','عشوائي','دون سبب','ما له سبب']);
      return direct || (harm&&noReason) ? 'correct' : (harm?'unclear':'incorrect');
    }
    if (index===4) {
      const direct=has(['الحاجز السمعي','حدود السماع','نطاق السماع','مدى السماع','حدود الصوت']);
      const hearing=has(['تسمع','اسمع','سماع','صوت','اصوات','يسمع','سمع']);
      const limit=has(['بعيد','مسافه','جدار','حاجز','باب','مكان','نطاق','قريب','حولك','ورا','وراء','خلف','داخل','خارج']);
      return direct || (hearing&&limit) ? 'correct' : (hearing||limit?'unclear':'incorrect');
    }
    if (index===5) {
      const direct=has(['رول بلاي','roleplay','role play','rp','تقمص الشخصيه','تقمص دور','تمثيل الشخصيه']);
      const role=has(['شخصيه','شخصيت','دور','تمثيل','تقمص','تعيش','تتصرف','داخل اللعبه']);
      const context=has(['واقعي','حسب','قوانين','العالم','اللعبه','الشخصيه','الدور','سيناريو']);
      return direct || (role&&(context||a.length>=24)) ? 'correct' : (role?'unclear':'incorrect');
    }
    return 'unclear';
  }
  function getGeneralRules() {
    const defaults = [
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
    try {
      const rulesFile = path.join(path.dirname(FILE), 'cia-sector-rules.json');
      if (fs.existsSync(rulesFile)) {
        const stored = JSON.parse(fs.readFileSync(rulesFile, 'utf8'));
        const list = stored && stored['القوانين العامة لجميع القطاعات'];
        if (Array.isArray(list) && list.length) {
          return list.slice(0, 30).map((item, index) =>
            '**' + (index + 1) + '. ' + String(item.title || ('القانون ' + (index + 1))) + '**\n' +
            String(item.body || '').trim()
          ).filter(Boolean);
        }
      }
    } catch (error) {
      console.error('Night City activation general rules load failed:', error);
    }
    return defaults.map((law, index) => '**' + (index + 1) + '. القانون ' + (index + 1) + '**\n' + law);
  }
  async function sendActivationGeneralRules(channel) {
    const rules = getGeneralRules();
    const pages = [];
    let page = '';
    for (const rule of rules) {
      const next = page ? page + '\n\n' + rule : rule;
      if (next.length > 3700 && page) { pages.push(page); page = rule; }
      else page = next;
    }
    if (page) pages.push(page);
    for (let index = 0; index < pages.length; index++) {
      const card = embed(
        index === 0 ? '𓆩 NIGHT CITY RP • القوانين العامة 𓆪' : '𓆩 القوانين العامة • متابعة 𓆪',
        (index === 0 ? 'اقرأ القوانين التالية قبل البدء بأسئلة التفعيل. استمرارك يعني اطلاعك عليها والتزامك بها.\n\n' : '') +
          pages[index] + '\n\n' + (index === pages.length - 1 ? '**المبدأ الأساسي: عدم رد الخطأ بالخطأ.**\nبعد قراءة القوانين اضغط «بدء الأسئلة» في رسالة التفعيل.' : 'يتبع في الرسالة التالية.'),
        0xC9A227
      );
      await channel.send({ embeds: [card] });
    }
  }
  function escapeSvg(value) {
    return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  async function buildActivationQuestionImage(ticket, number) {
    const question = escapeSvg(activationQuestions[number] || '');
    const serial = escapeSvg(ticket.id || 'NIGHT CITY');
    const svg = [
      '<svg width="1200" height="675" viewBox="0 0 1200 675" xmlns="http://www.w3.org/2000/svg">',
      '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#101116"/><stop offset="1" stop-color="#242428"/></linearGradient><linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8D6A1D"/><stop offset=".5" stop-color="#E4C16A"/><stop offset="1" stop-color="#8D6A1D"/></linearGradient></defs>',
      '<rect width="1200" height="675" rx="34" fill="url(#bg)"/><rect x="22" y="22" width="1156" height="631" rx="25" fill="none" stroke="url(#gold)" stroke-width="3"/>',
      '<path d="M70 150 H1130" stroke="#C9A227" stroke-opacity=".45" stroke-width="2"/>',
      '<text x="600" y="105" text-anchor="middle" fill="#E4C16A" font-family="Arial, Tahoma, sans-serif" font-size="34" font-weight="700" letter-spacing="5">NIGHT CITY RP</text>',
      '<text x="600" y="205" text-anchor="middle" fill="#C9A227" font-family="Arial, Tahoma, sans-serif" font-size="28">ACTIVATION • QUESTION ' + (number + 1) + ' / ' + activationQuestions.length + '</text>',
      '<rect x="90" y="250" width="1020" height="250" rx="22" fill="#191A20" stroke="#49402B" stroke-width="2"/>',
      '<text x="600" y="385" text-anchor="middle" direction="rtl" unicode-bidi="plaintext" fill="#F4F1E8" font-family="Arial, Tahoma, sans-serif" font-size="54" font-weight="700">' + question + '</text>',
      '<text x="600" y="565" text-anchor="middle" fill="#B9B5AA" font-family="Arial, Tahoma, sans-serif" font-size="24">اكتب إجابتك برسالة نصية داخل هذه التذكرة</text>',
      '<text x="600" y="615" text-anchor="middle" fill="#8F8B80" font-family="Arial, Tahoma, sans-serif" font-size="18">' + serial + ' • SECURE ACTIVATION</text>',
      '</svg>'
    ].join('');
    return sharp(Buffer.from(svg)).png().toBuffer();
  }
  async function sendActivationQuestion(channel, ticket) {
    const n = ticket.activationIndex;
    const card = embed('𓆩 NIGHT CITY • سؤال التفعيل ' + (n + 1) + ' / ' + activationQuestions.length + ' 𓆪',
      'أجب عن السؤال الظاهر في الصورة برسالة نصية هنا داخل نفس التذكرة.', 0xC9A227);
    try {
      const image = await buildActivationQuestionImage(ticket, n);
      card.setImage('attachment://night-city-activation-question.png');
      await channel.send({ embeds: [card], files: [{ attachment: image, name: 'night-city-activation-question.png' }] });
    } catch (error) {
      console.error('Activation question image generation failed:', error);
      card.setDescription('**' + activationQuestions[n] + '**\n\nاكتب إجابتك برسالة نصية هنا داخل نفس التذكرة.');
      await channel.send({ embeds: [card] });
    }
  }
  async function finishActivation(channel, ticket) {
    ticket.activationStage='review';
    ticket.decision='قيد المراجعة';
    await save();
    const law=embed('𓆩 القانون الذهبي • NIGHT CITY RP 𓆪','**عدم رد الخطأ بالخطأ.**\n\nيرجى الالتزام بهذا المبدأ طوال تجربتك داخل المدينة.',0x8B0000);
    await channel.send({embeds:[law]});
    const answers=ticket.answers.map((a,n)=>'**'+(n+1)+'. '+activationQuestions[n]+'**\n'+a).join('\n\n');
    const review=embed('𓆩 اكتمل طلب التفعيل • بانتظار الإدارة العليا 𓆪',
      '**العضو:** <@'+ticket.ownerId+'>\n**رقم الطلب:** '+ticket.id+'\n**الحالة:** بانتظار المراجعة\n\n'+answers+
      '\n\n**تم استلام جميع الإجابات.** راجعوا الإجابات واعتمدوا الطلب أو ارفضوه من الأزرار أدناه.',0x8B0000);
    await channel.send({content:'<@'+ticket.ownerId+'>',embeds:[review],components:[row(
      button('nc_claim','استلام',ButtonStyle.Primary),
      button('nc_transfer','تحويل الاستلام',ButtonStyle.Secondary),
      button('nc_close','إغلاق وأرشفة',ButtonStyle.Secondary),
      button('nc_delete','حذف التذكرة',ButtonStyle.Danger)
    ),row(button('nc_accept','قبول التفعيل',ButtonStyle.Success),button('nc_reject','رفض التفعيل',ButtonStyle.Danger))]});
    const done=embed('𓆩 انتهت أسئلة التفعيل 𓆪',
      'تم الانتهاء من جميع أسئلة التفعيل! نرجو منك انتظار مراجعة الإدارة العليا، وسيتم اعتماد تفعيلك وإبلاغك عند اكتمال المراجعة. لا يلزمك القيام بأي إجراء آخر حاليًا. شكرًا لاختيارك NIGHT CITY RP.',0x8B0000);
    await channel.send({embeds:[done]});
    log({embeds:[embed('طلب تفعيل مكتمل وبانتظار المراجعة','**العضو:** <@'+ticket.ownerId+'>\n**التذكرة:** '+ticket.id+'\n**القناة:** <#'+ticket.channelId+'>',0x8B0000)]});
  }

  function formatDuration(seconds) {
    const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
    return (h ? h + ' ساعة ' : '') + (m ? m + ' دقيقة ' : '') + s + ' ثانية';
  }
  function ratingModal(score) {
    const modal = new ModalBuilder().setCustomId('nc_rating_note:' + score).setTitle('ملاحظات التقييم');
    modal.addComponents(row(new TextInputBuilder().setCustomId('note').setLabel('ملاحظاتك على تعامل الموظف (اختياري)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(800)));
    return modal;
  }

  client.on('messageCreate', async message => {
    try {
      if (!message.guild || message.author.bot || !message.channel.isTextBased()) return;
      const activationCommand = message.content.match(/^-تفعيل-\s*<@!?(\d{17,22})>\s*-\s*<@&(\d{17,22})>\s*$/);
      if (activationCommand) {
        const memberId=activationCommand[1], roleId=activationCommand[2];
        if (!message.member?.permissions?.has(PermissionFlagsBits.Administrator)) return message.reply('هذا الأمر للإدارة العليا فقط.');
        const member=await message.guild.members.fetch(memberId).catch(()=>null), role=await message.guild.roles.fetch(roleId).catch(()=>null);
        if (!member || !role) return message.reply('تعذر العثور على العضو أو الرتبة المحددة.');
        await member.roles.add(role, 'NIGHT CITY RP activation approval');
        const related=Object.values(db.tickets).filter(t=>t.guildId===message.guild.id && t.ownerId===memberId && t.type==='activation' && t.status==='مفتوحة').sort((a,b)=>new Date(b.openedAt)-new Date(a.openedAt))[0];
        if (related) { related.decision='مقبول'; related.decidedBy=message.author.id; related.decidedAt=new Date().toISOString(); related.grantedRoleId=roleId; await save(); }
        return message.reply('تم اعتماد تفعيل <@'+memberId+'> وإعطاؤه رتبة <@&'+roleId+'>.');
      }
      const ticket=db.tickets[message.channel.id];
      if (!ticket || ticket.type!=='activation' || ticket.status!=='مفتوحة' || ticket.ownerId!==message.author.id || ticket.channelId!==message.channel.id) return;
      const answer=String(message.content||'').trim();
      if (!answer) return;
      if (ticket.activationStage==='waiting_reply') {
        ticket.activationStage='question';
        ticket.activationIndex=0;
        await save();
        await message.reply('وعليكم السلام ورحمة الله وبركاته! نبدأ الآن أسئلة التفعيل. أجب عن السؤال الأول:');
        return sendActivationQuestion(message.channel,ticket);
      }
      if (ticket.activationStage!=='question') return;
      const idx=ticket.activationIndex, status=activationAnswerStatus(idx,answer);
      if (status!=='correct') {
        const feedback=status==='unclear' ? 'إجابتك قريبة، لكن نحتاج توضيحًا أكثر حتى نتأكد من فهمك. حاول تشرحها بكلماتك.' :
          (idx===1 ? 'العمر يجب أن يكون رقمًا فقط، مثل 14.' : 'الإجابة غير صحيحة حسب قواعد التفعيل. راجع معنى السؤال وحاول مرة أخرى بكلماتك.');
        await message.reply({embeds:[embed('𓆩 نحتاج توضيح إجابتك 𓆪',feedback+'\n\n**السؤال:** '+activationQuestions[idx],0x8B0000)]});
        return;
      }
      ticket.answers[idx]=answer; ticket.activationIndex++; await save();
      if (ticket.activationIndex<activationQuestions.length) return sendActivationQuestion(message.channel,ticket);
      return finishActivation(message.channel,ticket);
    } catch(error) { console.error('Night City activation answer handler failed:',error); }
  });

  client.on('interactionCreate', async i => {
    try {
      if (i.isChatInputCommand() && i.commandName === 'activation-panel') {
        if (!isAdmin(i)) return i.reply({ content: 'إعداد لوحة التفعيل للإدارة العليا فقط.', ephemeral: true });
        db.activationPanels[i.guildId] = db.activationPanels[i.guildId] || {};
        return i.reply(activationSetupPayload(i.guildId));
      }
      if (i.isButton() && i.customId === 'nc_activation_panel_edit') {
        if (!isAdmin(i)) return i.reply({ content:'هذا الإعداد للإدارة العليا فقط.', ephemeral:true });
        const d = db.activationPanels[i.guildId] || {};
        const modal = new ModalBuilder().setCustomId('nc_activation_panel_modal').setTitle('تصميم لوحة التفعيل');
        const title = new TextInputBuilder().setCustomId('title').setLabel('عنوان اللوحة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100).setValue(d.title || 'NIGHT CITY • التفعيل');
        const description = new TextInputBuilder().setCustomId('description').setLabel('الكلام والوصف').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(900).setValue(d.description || 'اضغط الزر أدناه لبدء طلب التفعيل.');
        const label = new TextInputBuilder().setCustomId('button').setLabel('اسم زر التفعيل').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setValue(d.buttonLabel || 'طلب تفعيل');
        const color = new TextInputBuilder().setCustomId('color').setLabel('لون اللوحة HEX مثل #C9A227').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(7).setValue(d.color || '#C9A227');
        const image = new TextInputBuilder().setCustomId('image').setLabel('رابط صورة HTTPS (اختياري)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(300).setValue(d.imageUrl || '');
        modal.addComponents(row(title), row(description), row(label), row(color), row(image));
        return i.showModal(modal);
      }
      if (i.isModalSubmit() && i.customId === 'nc_activation_panel_modal') {
        if (!isAdmin(i)) return i.reply({ content:'هذا الإعداد للإدارة العليا فقط.', ephemeral:true });
        const d = db.activationPanels[i.guildId] || {};
        const color = i.fields.getTextInputValue('color').trim() || '#C9A227';
        const imageUrl = i.fields.getTextInputValue('image').trim();
        if (!/^#[0-9a-fA-F]{6}$/.test(color)) return i.reply({ content:'اللون غير صحيح؛ استخدم HEX مثل #C9A227.', ephemeral:true });
        if (imageUrl && !/^https:\/\//i.test(imageUrl)) return i.reply({ content:'رابط الصورة يجب أن يبدأ بـ HTTPS.', ephemeral:true });
        db.activationPanels[i.guildId] = { ...d, title:i.fields.getTextInputValue('title').trim(), description:i.fields.getTextInputValue('description').trim(), buttonLabel:i.fields.getTextInputValue('button').trim(), color, imageUrl };
        await save();
        return i.reply(activationSetupPayload(i.guildId));
      }
      if (i.isStringSelectMenu() && i.customId === 'nc_activation_panel_style') {
        if (!isAdmin(i)) return i.reply({ content:'هذا الإعداد للإدارة العليا فقط.', ephemeral:true });
        const style = i.values[0];
        if (!['Primary','Secondary','Success','Danger'].includes(style)) return i.reply({content:'شكل الزر غير صالح.',ephemeral:true});
        db.activationPanels[i.guildId] = { ...(db.activationPanels[i.guildId] || {}), buttonStyle:style };
        await save();
        return i.update(activationSetupPayload(i.guildId));
      }
      if (i.isChannelSelectMenu() && i.customId === 'nc_activation_panel_channel') {
        if (!isAdmin(i)) return i.reply({ content:'هذا الإعداد للإدارة العليا فقط.',ephemeral:true });
        db.activationPanels[i.guildId] = { ...(db.activationPanels[i.guildId] || {}), channelId:i.values[0] };
        await save();
        return i.update(activationSetupPayload(i.guildId));
      }
      if (i.isChannelSelectMenu() && i.customId === 'nc_activation_rules_channel') {
        if (!isAdmin(i)) return i.reply({ content:'هذا الإعداد للإدارة العليا فقط.',ephemeral:true });
        db.activationPanels[i.guildId] = { ...(db.activationPanels[i.guildId] || {}), rulesChannelId:i.values[0] };
        await save();
        return i.update(activationSetupPayload(i.guildId));
      }
      if (i.isButton() && i.customId === 'nc_activation_panel_publish') {
        if (!isAdmin(i)) return i.reply({ content:'نشر لوحة التفعيل للإدارة العليا فقط.',ephemeral:true });
        const d = db.activationPanels[i.guildId] || {};
        if (!d.channelId) return i.reply({content:'اختر قناة النشر أولاً.',ephemeral:true});
        const channel = await i.guild.channels.fetch(d.channelId).catch(() => null);
        if (!channel || channel.type !== ChannelType.GuildText) return i.reply({content:'قناة النشر غير متاحة. اختر قناة أخرى.',ephemeral:true});
        const card = embed(d.title || 'NIGHT CITY • التفعيل', d.description || 'اضغط الزر أدناه لبدء طلب التفعيل.', d.color || 0xC9A227);
        if (d.imageUrl) card.setImage(d.imageUrl);
        const styles = { Primary:ButtonStyle.Primary, Secondary:ButtonStyle.Secondary, Success:ButtonStyle.Success, Danger:ButtonStyle.Danger };
        await channel.send({ embeds:[card], components:[row(button('nc_activation_panel_start', d.buttonLabel || 'طلب تفعيل', styles[d.buttonStyle || 'Success']))] });
        return i.reply({content:'تم نشر لوحة التفعيل في ' + channel + '.',ephemeral:true});
      }
      if (i.isButton() && i.customId === 'nc_activation_panel_start') return startFlow(i, 'activation');
      if (i.isButton() && i.customId.startsWith('nc_ticket_begin:')) {
        const ticket=db.tickets[i.channelId];
        if(!ticket||!['support','complaint'].includes(ticket.type)||ticket.ownerId!==i.user.id||ticket.status!=='مفتوحة'||ticket.questionStage!=='waiting_start')return i.reply({content:'لا يمكن بدء أسئلة هذا الطلب من هذا الحساب أو أنه بدأ مسبقًا.',ephemeral:true});
        ticket.questionStage='answering'; await save();
        pending.set(ticket.channelId+':'+i.user.id,{guildId:i.guildId,userId:i.user.id,type:ticket.type,answers:[],index:0,channelId:ticket.channelId,startedAt:ticket.createdAt});
        return i.showModal(questionModal(ticket.type,0));
      }
      if (i.isButton() && i.customId.startsWith('nc_activation_begin:')) {
        const ticket=db.tickets[i.channelId];
        if (!ticket || ticket.type!=='activation' || ticket.status!=='مفتوحة' || ticket.ownerId!==i.user.id || ticket.activationStage!=='waiting_start')
          return i.reply({content:'لا يمكن بدء هذه الأسئلة من هذا الحساب أو أن الطلب بدأ مسبقًا.',ephemeral:true});
        ticket.activationStage='question'; ticket.activationIndex=0; await save();
        await i.deferUpdate();
        return sendActivationQuestion(i.channel,ticket);
      }

      if (i.isChatInputCommand() && i.commandName === 'activation') return startFlow(i, 'activation');
      if (i.isChatInputCommand() && i.commandName === 'support-complaints') {
        const menu = new StringSelectMenuBuilder().setCustomId('nc_support_complaints_type')
          .setPlaceholder('اختر الخدمة المطلوبة')
          .addOptions(
            { label: 'الدعم الفني', value: 'support', description: 'للمشكلات والاستفسارات التقنية', emoji: '🛠️' },
            { label: 'تقديم شكوى', value: 'complaint', description: 'شكوى سرية على رتبة أعلى', emoji: '⚖️' }
          );
        return i.reply({ ephemeral: true, embeds: [embed('NIGHT CITY • الدعم والشكاوى',
          'اختر نوع الطلب. لكل خيار أسئلته وصلاحياته وسجلاته وتصميمه الخاص.', 0xC9A227)], components: [row(menu)] });
      }
      if (i.isChatInputCommand() && i.commandName === 'ticket-access') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الأمر للإدارة العليا فقط.', ephemeral: true });
        const guildAccess = db.access[i.guildId] || {};
        const make = (key, label) => new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder().setCustomId('nc_access:' + key).setPlaceholder(label + ' — اختر الرتب').setMinValues(0).setMaxValues(25)
        );
        const channelPicker = new ChannelSelectMenuBuilder().setCustomId('nc_parent_channel').setPlaceholder('اختر فئة Category لقنوات التذاكر').setChannelTypes(ChannelType.GuildCategory).setMinValues(1).setMaxValues(1);
        return i.reply({ ephemeral: true, embeds: [embed('إعدادات أنظمة التذاكر',
          '**فئة قنوات التذاكر:** ' + ((db.ticketCategories[i.guildId]||db.threadParents[i.guildId]) ? '<#' + (db.ticketCategories[i.guildId]||db.threadParents[i.guildId]) + '>' : 'لم يتم تحديدها') +
          '\n**التفعيل:** ' + (guildAccess.activation || []).map(x => '<@&' + x + '>').join('، ') + '\n**الدعم الفني:** ' + (guildAccess.support || []).map(x => '<@&' + x + '>').join('، ') + '\n**الشكاوى:** ' + (guildAccess.complaints || []).map(x => '<@&' + x + '>').join('، ') +
          '\n\nكل طلب ينشئ قناة نصية خاصة مستقلة داخل فئة التذاكر. التفعيل باسم activation- متبوعًا بالرقم، وباقي التذاكر باسم ticket- متبوعًا بالرقم. صاحب الطلب والرتب المخوّلة فقط يمكنهم المشاهدة. الشخص المشتكى عليه لا يستطيع رؤية الشكوى.', 0xC9A227)],
          components: [row(channelPicker), make('activation', 'رتب التفعيل'), make('support', 'رتب الدعم الفني'), make('complaints', 'رتب الشكاوى')] });
      }
      if (i.isChatInputCommand() && i.commandName === 'ticket-stats') {
        if (!isAdmin(i)) return i.reply({ content: 'إحصائيات التذاكر وتقييم الموظفين متاحة للإدارة العليا فقط.', ephemeral: true });
        const list = Object.values(db.tickets).filter(t => t.guildId === i.guildId);
        const closed = list.filter(t => t.status === 'مغلقة');
        const avg = closed.filter(t => t.rating).length ? (closed.filter(t => t.rating).reduce((n,t) => n + t.rating.score, 0) / closed.filter(t => t.rating).length).toFixed(1) : 'لا توجد تقييمات';
        const accepted = list.filter(t => t.decision === 'مقبول').length, rejected = list.filter(t => t.decision === 'مرفوض').length;
        const avgTime = closed.length ? formatDuration(Math.round(closed.reduce((n,t) => n + (t.durationSeconds || 0), 0) / closed.length)) : '—';
        return i.reply({ ephemeral: true, embeds: [embed('إحصائيات التذاكر',
          '**إجمالي التذاكر:** ' + list.length + '\n**المفتوحة:** ' + list.filter(t => t.status === 'مفتوحة').length + '\n**المغلقة:** ' + closed.length +
          '\n**طلبات مقبولة:** ' + accepted + '\n**طلبات مرفوضة:** ' + rejected + '\n**متوسط التقييم:** ' + avg + '/10\n**متوسط مدة المعالجة:** ' + avgTime +
          '\n\n' + staffStats(list), 0xC9A227)] });
      }
      if (i.isChatInputCommand() && i.commandName === 'ticket-design') {
        if (!isAdmin(i)) return i.reply({ content: 'تخصيص تصاميم التذاكر للإدارة العليا فقط.', ephemeral: true });
        const menu = new StringSelectMenuBuilder().setCustomId('nc_design_type').setPlaceholder('اختر نوع التذكرة لتخصيص تصميمه')
          .addOptions(Object.entries(types).map(([value,t]) => ({ label:t.label, value, description:'تخصيص العنوان والوصف واللون والصورة' })));
        return i.reply({ ephemeral:true, embeds:[embed('تصميم التذاكر','خصص إمبد وصورة مستقلة لكل نوع تذكرة.')], components:[row(menu)] });
      }
      if (i.isButton() && ['nc_ticket_start','nc_ticket_activation','nc_begin_activation','nc_begin_support','nc_begin_complaint'].includes(i.customId)) {
        if (i.customId === 'nc_ticket_activation' || i.customId === 'nc_begin_activation') return startFlow(i, 'activation');
        if (i.customId === 'nc_begin_support') return startFlow(i, 'support');
        if (i.customId === 'nc_begin_complaint') return startFlow(i, 'complaint');
        const menu = new StringSelectMenuBuilder().setCustomId('nc_support_complaints_type').setPlaceholder('اختر الدعم الفني أو الشكاوى')
          .addOptions(['support','complaint'].map(value => ({ label: types[value].label, value, description: value === 'complaint' ? 'شكوى سرية للرتب المخوّلة' : 'للمشكلات والاستفسارات التقنية', emoji: types[value].emoji })));
        return i.reply({ ephemeral: true, embeds: [embed('الدعم الفني والشكاوى', 'اختر الخدمة المطلوبة. طلب التفعيل له أمر مستقل: /activation.')], components: [row(menu)] });
      }
      if (i.isStringSelectMenu() && i.customId === 'nc_support_complaints_type') {
        const type = i.values[0];
        if (!['support','complaint'].includes(type)) return i.reply({ content:'نوع الطلب غير صالح.', ephemeral:true });
        return startFlow(i, type);
      }
      if (i.isStringSelectMenu() && i.customId === 'nc_ticket_type') {
        const type = i.values[0];
        if (!types[type]) return i.reply({ content: 'نوع التذكرة غير صالح.', ephemeral: true });
        const t = types[type], design = db.designs[type] || {};
        const card = embed(design.title || ('NIGHT CITY • ' + t.label), design.description || ('هذا القسم مخصص لـ ' + t.label + '. ستظهر الأسئلة بالتتابع قبل إنشاء التذكرة.'), design.color || t.color);
        if (design.imageUrl) card.setImage(design.imageUrl);
        return i.update({ embeds:[card], components:[row(button('nc_begin_' + type, 'متابعة وبدء الأسئلة', ButtonStyle.Success))] });
      }
      if (i.isStringSelectMenu() && i.customId === 'nc_design_type') {
        if (!isAdmin(i)) return i.reply({ content:'هذا الإعداد للإدارة العليا فقط.',ephemeral:true });
        const type=i.values[0], old=db.designs[type] || {};
        const modal=new ModalBuilder().setCustomId('nc_design_modal:' + type).setTitle('تصميم ' + types[type].label);
        const titleInput = new TextInputBuilder().setCustomId('title').setLabel('عنوان الإمبد').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100);
        const descriptionInput = new TextInputBuilder().setCustomId('description').setLabel('وصف الإمبد').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(900);
        const imageInput = new TextInputBuilder().setCustomId('image').setLabel('رابط الصورة HTTPS').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(300);
        if (old.title) titleInput.setValue(old.title);
        if (old.description) descriptionInput.setValue(old.description);
        if (old.imageUrl) imageInput.setValue(old.imageUrl);
        const colorInput = new TextInputBuilder().setCustomId('color').setLabel('لون الإمبد HEX مثل #C9A227').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(7);
        if (old.color) colorInput.setValue(old.color);
        modal.addComponents(row(titleInput), row(descriptionInput), row(imageInput), row(colorInput));
        return i.showModal(modal);
      }
      if (i.isModalSubmit() && i.customId.startsWith('nc_design_modal:')) {
        if (!isAdmin(i)) return i.reply({content:'هذا الإعداد للإدارة العليا فقط.',ephemeral:true});
        const type=i.customId.split(':')[1], title=i.fields.getTextInputValue('title').trim(), description=i.fields.getTextInputValue('description').trim(), imageUrl=i.fields.getTextInputValue('image').trim(), color=i.fields.getTextInputValue('color').trim();
        if (!types[type]) return i.reply({content:'نوع التذكرة غير صالح.',ephemeral:true});
        if (imageUrl && !/^https:\/\//i.test(imageUrl)) return i.reply({content:'رابط الصورة يجب أن يبدأ بـ HTTPS.',ephemeral:true});
        if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) return i.reply({content:'اللون يجب أن يكون بصيغة HEX مثل #C9A227.',ephemeral:true});
        db.designs[type]={title,description,imageUrl,color}; await save();
        return i.reply({content:'تم حفظ تصميم ' + types[type].label + ' بصورة مستقلة.',ephemeral:true});
      }
      if (i.isButton() && i.customId === 'nc_next_question') {
        const key = i.channelId + ':' + i.user.id, state = pending.get(key);
        if (!state) return i.reply({ content: 'انتهت جلسة الأسئلة. ابدأ طلبًا جديدًا.', ephemeral: true });
        return i.showModal(questionModal(state.type, state.index));
      }
      if (i.isModalSubmit() && i.customId === 'nc_question') {
        const key = i.channelId + ':' + i.user.id, state = pending.get(key);
        if (!state) return i.reply({ content: 'انتهت جلسة الأسئلة. ابدأ طلبًا جديدًا من الأمر المخصص.', ephemeral: true });
        state.answers.push(i.fields.getTextInputValue('answer').trim());
        if(state.type==='complaint'&&state.index===0){
          const raw=state.answers[0],match=raw.match(/(?:<@!?(\d{17,22})>|\b(\d{17,22})\b)/),reportedId=match&&(match[1]||match[2]);
          if(!reportedId){state.answers.pop();return i.reply({content:'اكتب منشن الشخص المشتكى عليه أو معرّف Discord صحيحًا.',components:[row(button('nc_next_question','إعادة إدخال المعرّف',ButtonStyle.Primary))],ephemeral:true});}
          if(reportedId===i.user.id){state.answers.pop();return i.reply({content:'لا يمكنك تقديم شكوى على نفسك.',components:[row(button('nc_next_question','إعادة إدخال المعرّف',ButtonStyle.Primary))],ephemeral:true});}
          const reported=await i.guild.members.fetch(reportedId).catch(()=>null),owner=await i.guild.members.fetch(i.user.id).catch(()=>null);
          if(!reported||!owner){state.answers.pop();return i.reply({content:'تعذر العثور على أحد أطراف الشكوى داخل السيرفر. تحقق من المعرّف.',components:[row(button('nc_next_question','إعادة إدخال المعرّف',ButtonStyle.Primary))],ephemeral:true});}
          if(reported.roles.highest.position<=owner.roles.highest.position){state.answers.pop();return i.reply({content:'يمكن تقديم الشكوى على شخص رتبته أعلى من رتبتك فقط.',components:[row(button('nc_next_question','إعادة إدخال المعرّف',ButtonStyle.Primary))],ephemeral:true});}
          state.reportedId=reportedId;
        }
        state.index++;
        if (state.index < questionsFor(state.type).length) {
          return i.reply({
            content: 'تم تسجيل إجابتك بنجاح. اضغط للانتقال إلى السؤال التالي.',
            components: [row(button('nc_next_question', 'السؤال التالي', ButtonStyle.Primary))],
            ephemeral: true
          });
        }
        pending.delete(key);
        await i.deferReply({ ephemeral: true });
        if(state.channelId){
          const channel=await i.guild.channels.fetch(state.channelId).catch(()=>null), ticket=db.tickets[state.channelId];
          if(!channel||!ticket||ticket.ownerId!==i.user.id)return i.editReply({content:'تعذر العثور على قناة طلبك. ابدأ طلبًا جديدًا.'});
          if(state.type==='complaint'&&state.reportedId){
            await channel.permissionOverwrites.edit(state.reportedId,{ViewChannel:false});
            ticket.reportedUserId=state.reportedId;
          }
          ticket.answers=state.answers;ticket.questionStage='complete';await save();
          const design=db.designs[state.type]||{},desc=state.answers.map((a,n)=>'**'+(n+1)+'. '+questionsFor(state.type)[n]+'**\n'+a).join('\n\n');
          const card=embed(design.title||('NIGHT CITY • '+types[state.type].label+' #'+ticket.number),(design.description?design.description+'\n\n':'')+'**صاحب الطلب:** <@'+ticket.ownerId+'>\n**رقم التذكرة:** '+ticket.id+'\n**الحالة:** مفتوحة\n\n'+desc+(state.type==='complaint'?'\n\n🔒 الشخص المشتكى عليه لا يملك صلاحية مشاهدة هذه القناة.':''),design.color||types[state.type].color);
          if(design.imageUrl)card.setImage(design.imageUrl);
          await channel.send({embeds:[card]});
          log({embeds:[embed('اكتملت بيانات التذكرة','**الرقم:** '+ticket.id+'\n**النوع:** '+types[state.type].label+'\n**القناة:** <#'+channel.id+'>',types[state.type].color)]});
          return i.editReply({content:'اكتملت إجاباتك وتم حفظها داخل '+channel+'.'});
        }
        const channel=await createTicket(i,state);
        return i.editReply({content:'اكتمل الاستبيان وتم إنشاء تذكرتك: '+channel+'\nيمكنك الآن إرفاق الإثباتات داخل القناة إن وجدت.'});
      }
      if (i.isChannelSelectMenu() && i.customId === 'nc_parent_channel') {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإعداد للإدارة العليا فقط.', ephemeral: true });
        const parent = await i.guild.channels.fetch(i.values[0]).catch(() => null);
        if (!parent || parent.type !== ChannelType.GuildCategory) return i.reply({ content: 'اختر فئة Category صحيحة.', ephemeral: true });
        const botMember = i.guild.members.me || await i.guild.members.fetch(client.user.id);
        if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) return i.reply({ content: 'البوت يحتاج صلاحية Manage Channels لإنشاء القنوات الخاصة.', ephemeral: true });
        db.ticketCategories[i.guildId] = parent.id;
        await save();
        return i.reply({ content: 'تم اعتماد فئة قنوات التذاكر: ' + parent + '. ستنشأ كل تذكرة كقناة خاصة مستقلة داخلها.', ephemeral: true });
      }
      if (i.isRoleSelectMenu() && i.customId.startsWith('nc_access:')) {
        if (!isAdmin(i)) return i.reply({ content: 'هذا الإعداد للإدارة العليا فقط.', ephemeral: true });
        const key = i.customId.split(':')[1];
        if (!['activation','support','complaints'].includes(key)) return i.reply({ content: 'إعداد غير صالح.', ephemeral: true });
        db.access[i.guildId] = db.access[i.guildId] || {};
        db.access[i.guildId][key] = [...i.values];
        await save();
        const accessLabel = key === 'complaints' ? types.complaint.label : types[key].label;
        return i.reply({ content: 'تم حفظ رتب ' + accessLabel + ': ' + (i.values.length ? i.values.map(id => '<@&' + id + '>').join('، ') : 'لا توجد رتب محددة') + '. الإدارة العليا تظل مخولة.', ephemeral: true });
      }
      if (i.isButton() && ['nc_claim','nc_transfer','nc_close','nc_delete','nc_accept','nc_reject'].includes(i.customId)) {
        const ticket = db.tickets[i.channelId];
        if (!ticket || ticket.status !== 'مفتوحة') return i.reply({ content: 'هذه التذكرة غير مفتوحة.', ephemeral: true });
        const accessKey = types[ticket.type].roles;
        if (!requireAccess(i, accessKey)) return;
        if (i.customId === 'nc_claim') {
          if(ticket.claimedBy&&ticket.claimedBy!==i.user.id)return i.reply({content:'هذه التذكرة مستلمة بالفعل من <@'+ticket.claimedBy+'>. استخدم تحويل الاستلام.',ephemeral:true});
          ticket.claimedBy = i.user.id; ticket.claimedAt = new Date().toISOString(); await save();
          await i.channel.send({ embeds: [embed('تم استلام التذكرة', 'الموظف المسؤول: <@' + i.user.id + '>', 0xC9A227)] });
          log({ embeds: [embed('استلام تذكرة', '**الموظف:** <@' + i.user.id + '>\n**التذكرة:** ' + ticket.id)] });
          return i.reply({ content: 'تم تسجيل استلامك لهذه التذكرة.', ephemeral: true });
        }
        if (i.customId === 'nc_transfer') {
          const modal = new ModalBuilder().setCustomId('nc_transfer_modal').setTitle('تحويل مسؤولية التذكرة');
          modal.addComponents(row(new TextInputBuilder().setCustomId('member_id').setLabel('معرّف الموظف الجديد').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(22)));
          return i.showModal(modal);
        }
        if (i.customId === 'nc_delete') {
          await i.deferReply({ephemeral:true}); await deleteTicket(i,ticket);
          return i.editReply({content:'تم حفظ سجل التذكرة في الأرشيف ثم حذف القناة.'});
        }
        if (i.customId === 'nc_accept' || i.customId === 'nc_reject') {
          if (ticket.type !== 'activation' || !requireAccess(i, 'activation')) return;
          ticket.decision = i.customId === 'nc_accept' ? 'مقبول' : 'مرفوض';
          ticket.decidedBy = i.user.id; ticket.decidedAt = new Date().toISOString();
          await save();
          await i.channel.send({ embeds: [embed('قرار طلب التفعيل: ' + ticket.decision, '**اعتماد بواسطة:** <@' + i.user.id + '>', ticket.decision === 'مقبول' ? 0x57F287 : 0xED4245)] });
          try { const u = await client.users.fetch(ticket.ownerId); await u.send('تم تحديث طلب التفعيل في NIGHT CITY RP إلى: ' + ticket.decision + '.'); } catch {}
          log({ embeds: [embed('قرار تفعيل', '**العضو:** <@' + ticket.ownerId + '>\n**القرار:** ' + ticket.decision + '\n**المسؤول:** <@' + i.user.id + '>')] });
          return i.reply({ content: 'تم حفظ القرار: ' + ticket.decision + '.', ephemeral: true });
        }
        await i.deferReply({ ephemeral: true });
        await archiveTicket(i, ticket);
        return i.editReply({ content: 'أُغلقت التذكرة ونُقلت إلى الأرشيف، وحُفظ سجل المحادثة. أُرسل طلب التقييم لصاحبها.' });
      }
      if (i.isModalSubmit() && i.customId === 'nc_transfer_modal') {
        const ticket = db.tickets[i.channelId];
        if (!ticket || ticket.status !== 'مفتوحة' || !requireAccess(i, types[ticket.type].roles)) return;
        const memberId = i.fields.getTextInputValue('member_id').trim();
        const member = await i.guild.members.fetch(memberId).catch(() => null);
        if (!member || (!isAdmin(i) && !(db.access[i.guildId]?.[types[ticket.type].roles] || []).some(roleId => member.roles.cache.has(roleId)))) return i.reply({ content: 'الموظف غير موجود أو لا يملك صلاحية هذا النوع من التذاكر.', ephemeral: true });
        await i.channel.permissionOverwrites.edit(member.id,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true,AttachFiles:true,EmbedLinks:true});
        ticket.claimedBy = member.id; ticket.transferredTo = member.id; ticket.transferredAt = new Date().toISOString();
        await save();
        await i.channel.send({ embeds: [embed('تم تحويل مسؤولية التذكرة', '**الموظف الجديد:** <@' + member.id + '>\n**تم التحويل بواسطة:** <@' + i.user.id + '>')] });
        log({ embeds: [embed('تحويل تذكرة', '**التذكرة:** ' + ticket.id + '\n**من:** <@' + i.user.id + '>\n**إلى:** <@' + member.id + '>')] });
        return i.reply({ content: 'تم تحويل التذكرة إلى ' + member + '.', ephemeral: true });
      }
      if (i.isStringSelectMenu() && i.customId === 'nc_rate') {
        const ticket = db.tickets[i.channelId];
        if (!ticket || ticket.ownerId !== i.user.id || ticket.status !== 'مغلقة' || ticket.rating) return i.reply({ content:'لا يوجد تقييم معلق لهذه التذكرة.',ephemeral:true });
        if (!ticket) return i.reply({ content: 'لا يوجد تقييم معلق مرتبط بحسابك.', ephemeral: true });
        return i.showModal(ratingModal(Number(i.values[0])));
      }
      if (i.isModalSubmit() && i.customId.startsWith('nc_rating_note:')) {
        const ticket = db.tickets[i.channelId];
        if (!ticket || ticket.ownerId !== i.user.id || ticket.status !== 'مغلقة' || ticket.rating) return i.reply({ content:'تعذر العثور على التقييم المطلوب لهذه التذكرة.',ephemeral:true });
        if (!ticket) return i.reply({ content: 'تعذر العثور على التذكرة المطلوب تقييمها.', ephemeral: true });
        const score = Number(i.customId.split(':')[1]);
        if (!Number.isInteger(score) || score < 1 || score > 10) return i.reply({ content: 'التقييم غير صالح.', ephemeral: true });
        ticket.rating = { score, note: i.fields.getTextInputValue('note').trim(), submittedAt: new Date().toISOString() };
        db.ratings.push({ ticketId: ticket.id, staffId: ticket.claimedBy, ownerId: ticket.ownerId, score, note: ticket.rating.note, submittedAt: ticket.rating.submittedAt });
        await save();
        log({ embeds: [embed('تقييم خدمة التذاكر', '**التذكرة:** ' + ticket.id + '\n**الموظف:** ' + (ticket.claimedBy ? '<@' + ticket.claimedBy + '>' : 'غير محدد') + '\n**التقييم:** ' + score + '/10\n**الملاحظات:** ' + (ticket.rating.note || 'لا توجد'))] });
        return i.reply({ content: 'شكرًا لك، تم حفظ تقييمك وملاحظاتك.', ephemeral: true });
      }
    } catch (e) {
      console.error('Night City ticket interaction failed:', e);
      if (i.isRepliable() && !i.replied && !i.deferred) i.reply({ content: 'تعذر تنفيذ العملية. راجع سجلات البوت.', ephemeral: true }).catch(() => {});
      else if (i.isRepliable() && i.deferred) i.editReply({ content: 'تعذر إكمال العملية. تم تسجيل الخطأ.' }).catch(() => {});
    }
  });
  function staffStats(list) {
    const ids = [...new Set(list.map(t => t.claimedBy).filter(Boolean))];
    if (!ids.length) return '**تقييم الموظفين:** لا توجد بيانات كافية بعد.';
    return '**تقييم الموظفين:**\n' + ids.map(id => {
      const scores = list.filter(t => t.claimedBy === id && t.rating).map(t => t.rating.score);
      const average = scores.length ? (scores.reduce((a,b) => a+b,0) / scores.length).toFixed(1) + '/10' : 'لا توجد تقييمات';
      return '<@' + id + '> — ' + average + ' (' + scores.length + ' تقييم)';
    }).join('\n');
  }

  client.on('interactionCreate', async i => {
    try {
      if (!i.guild || !i.customId) return;
      const canReview = isAdmin(i) || ['activation','support','complaints'].some(k => hasAccess(i,k));
      if (i.isButton() && i.customId === 'cia_publish_action_tickets_tickets_review') {
        if (!canReview) return i.reply({content:'ليس لديك صلاحية مراجعة التكتات.',ephemeral:true});
        const open = Object.values(db.tickets).filter(t => t.guildId === i.guildId && t.status === 'مفتوحة');
        const archived = db.archived.filter(t => {
          const live = db.tickets[t.channelId];
          return live?.guildId === i.guildId || t.guildId === i.guildId;
        }).slice(-10).reverse();
        const description = [
          '**التكتات المفتوحة:** ' + open.length,
          ...open.slice(0,20).map(t => '• **' + t.id + '** — ' + (types[t.type]?.label || t.type) + ' — <@' + t.ownerId + '> — ' + (t.decision || 'قيد المراجعة')),
          '',
          '**آخر التكتات المؤرشفة:** ' + archived.length,
          ...archived.map(t => '• **' + t.ticketId + '** — <@' + t.ownerId + '> — ' + (t.type || 'تكت'))
        ].join('\\n');
        const rows = [];
        if (open.length) {
          const menu = new StringSelectMenuBuilder().setCustomId('nc_review_open_select')
            .setPlaceholder('اختر تكتًا مفتوحًا للدخول إليه')
            .addOptions(open.slice(0,25).map(t => ({
              label: (t.id + ' • ' + (types[t.type]?.label || t.type)).slice(0,100),
              description: ('صاحب الطلب: ' + t.ownerId).slice(0,100),
              value: t.channelId
            })));
          rows.push(row(menu));
        }
        return i.reply({ephemeral:true,embeds:[embed('𓆩 NIGHT CITY • إدارة ومراجعة التكتات 𓆪',description || 'لا توجد تكتات مسجلة.',0xC9A227)],components:rows});
      }
      if (i.isStringSelectMenu() && i.customId === 'nc_review_open_select') {
        if (!canReview) return i.reply({content:'ليس لديك صلاحية مراجعة التكتات.',ephemeral:true});
        const channel = await i.guild.channels.fetch(i.values[0]).catch(()=>null);
        if (!channel) return i.reply({content:'تعذر العثور على قناة التكت. ربما أُغلقت أو حُذفت.',ephemeral:true});
        const ticket = db.tickets[channel.id];
        if (!ticket || ticket.guildId !== i.guildId || ticket.status !== 'مفتوحة') return i.reply({content:'هذا التكت لم يعد مفتوحًا.',ephemeral:true});
        return i.reply({ephemeral:true,content:'**التكت:** ' + ticket.id + '\\n**صاحب التكت:** <@' + ticket.ownerId + '>\\n**النوع:** ' + (types[ticket.type]?.label || ticket.type) + '\\n**الحالة:** ' + ticket.status + '\\n**القرار:** ' + (ticket.decision || 'قيد المراجعة') + '\\n**رابط الدخول:** ' + channel.toString()});
      }
    } catch (error) {
      console.error('[NC ticket review] failed:',error);
      if (i.isRepliable() && !i.replied && !i.deferred) i.reply({content:'تعذر فتح لوحة مراجعة التكتات.',ephemeral:true}).catch(()=>{});
    }
  });
  load();
};
