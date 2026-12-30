require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, ChannelSelectMenuBuilder, RoleSelectMenuBuilder,
  PermissionFlagsBits, PermissionsBitField, ChannelType
} = require('discord.js');
const { createCIAEmbed } = require('./cia-theme');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;
const GUILD_IDS = [...new Set((process.env.GUILD_IDS || GUILD_ID || '').split(',').map(id => id.trim()).filter(Boolean))];
const DATA_FILE = process.env.DATA_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'cia-data.json');

if (!TOKEN || !CLIENT_ID) {
  console.error('Missing DISCORD_TOKEN or CLIENT_ID environment variable.');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] });

const NC_BACK_PATCH = Symbol('ncBackPatch');
client.on('interactionCreate', async interaction => {
  // Autocomplete interactions are not repliable and do not expose editReply().
  // Do not let this UI patch throw before other interactionCreate handlers run.
  if (!interaction.isRepliable?.() || typeof interaction.reply !== 'function' || typeof interaction.editReply !== 'function') return;
  if (interaction[NC_BACK_PATCH]) return;
  interaction[NC_BACK_PATCH] = true;
  const originalReply = interaction.reply.bind(interaction);
  const originalUpdate = typeof interaction.update === 'function' ? interaction.update.bind(interaction) : null;
  const originalEditReply = interaction.editReply.bind(interaction);
  const isDocsFlow = () => {
    const id = String(interaction.customId || '');
    if (id === 'nc_back_docs' || id === 'nc_back_main') return false;
    const docActions = new Set([
      'identity_panel','world_identity_create','world_identity_view','world_identity_search',
      'world_license_request','world_license_issue','world_license_view',
      'world_card_issue','world_staff_card_view','world_review_channel'
    ]);
    if (docActions.has(id) || /^(world_identity|world_license|world_card|world_staff_card|world_review_channel)/.test(id)) return true;
    if (id === 'cia_action_select' && docActions.has(String(interaction.values?.[0] || ''))) return true;
    return false;
  };
  const addBack = payload => {
    // The documents dashboard is the parent page: it must never receive a back button.
    if (interaction.customId === 'nc_back_docs' || interaction.customId === 'nc_back_main') return payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.custom_id) return payload;
    if (!payload.embeds?.length && !payload.components?.length && !payload.content) return payload;
    const components = [...(payload.components || [])];
    if (components.some(r => (r.components || []).some(c => ['nc_back_docs','nc_back_main'].includes(c.customId || c.data?.custom_id)))) return payload;
    if (components.length >= 5) return payload;
    const backId = isDocsFlow() ? 'nc_back_docs' : (interaction.customId === 'nc_back_docs' ? 'nc_back_main' : 'nc_back_main');
    const label = backId === 'nc_back_docs' ? 'رجوع إلى لوحة الوثائق' : 'رجوع للقائمة الرئيسية';
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(backId).setLabel(label).setStyle(ButtonStyle.Secondary).setEmoji('↩️')
    ));
    return { ...payload, components };
  };
  interaction.reply = payload => originalReply(addBack(payload));
  if (originalUpdate) interaction.update = payload => originalUpdate(addBack(payload));
  interaction.editReply = payload => originalEditReply(addBack(payload));
  if (interaction.isButton() && interaction.customId === 'nc_back_docs') {
    return interaction.update(identityDashboardPayload());
  }
  if (interaction.isButton() && interaction.customId === 'nc_back_main') {
    const menu = new StringSelectMenuBuilder().setCustomId('cia_main_section_select')
      .setPlaceholder('اختر القسم الذي تريد فتحه')
      .addOptions(CONTROL_SECTIONS.map(section => ({
        label: section.label, value: section.key, description: section.description.slice(0, 100)
      })));
    return interaction.update({ embeds: [panelEmbed('مركز القيادة والتحكم', '**C.I.A COMMAND CENTER**\\nاختر القسم الذي تريد الرجوع إليه.')], components: [row(menu)] });
  }
});
require('./cia-features')(client);
require('./nightcity-tickets')(client);
require('./cia-rules')(client);
require('./cia-trips')(client);
require('./nightcity-polls')(client);
const blankDb = () => ({ gangs: ['العصابات الأولى', 'العصابات الثانية', 'العصابات الثالثة'], tripReports: [], sectors: ['الإدارة المركزية', 'العمليات', 'التحليل'], ranks: ['AGENT RECRUIT', 'TRAINEE AGENT', 'JUNIOR AGENT', 'SPECIAL AGENT'], rankGroups: [], staff: {}, attendance: {}, applications: [], logs: [], budgetBalance: 0, budgetTransactions: [], bankAccounts: {}, fleet: [], warehouse: [], settings: { panelImage: '', panelColor: '#C9A227', rankHeaderColor: '#D6A642', glow: true, publishChannels: {}, publishMessages: {}, buttonLabels: {} }, roleGroups: [] });
let db = blankDb();
const BUTTON_LABEL_DEFAULTS = {
  ticketPanel:'نشر لوحة التذاكر', ticketOpen:'فتح تذكرة', ticketActivation:'طلب تفعيل', ticketClaim:'استلام التذكرة', ticketTransfer:'تحويل التذكرة', ticketClose:'إغلاق التذكرة',
  sectorAdd:'إضافة قطاع', sectorList:'عرض القطاعات',
  applicationApply:'التقديم على الوظيفة', applicationReview:'مراجعة طلبات التقديم', applicationApprove:'قبول', applicationReject:'رفض',
  activationPanel:'نشر لوحة التفعيل', activationApply:'طلب تفعيل', activationReview:'مراجعة طلبات التفعيل', activationApprove:'قبول', activationReject:'رفض'
};
client.ciaButtonLabel = (key, fallback) => String(db.settings?.buttonLabels?.[key] || BUTTON_LABEL_DEFAULTS[key] || fallback || '').slice(0, 80);
function actionButtonLabel(id, fallback) {
  const keys = {sector_add:'sectorAdd',sector_list:'sectorList',apply_open:'applicationApply',applications_view:'applicationReview',tickets_panel:'ticketPanel',activation_panel:'activationPanel',activation_review:'activationReview'};
  const key = keys[id];
  return key ? client.ciaButtonLabel(key, fallback) : fallback;
}
const pendingRoleGroups = new Map();
const pendingRoleCreations = new Map();
const pendingRankAdds = new Map();
const pendingVisibility = new Map();
const pendingRoleConfig = new Map();
const pendingRoleColors = new Map();
const pendingRoleTitleSelection = new Map();
const pendingRankGroupColor = new Map();
const pendingRankGroupDeletes = new Map();
const pendingAnnouncements = new Map();

function rankDefaultColor(title) {
  const t = String(title || '').toLowerCase();
  if (/القيادة|الإدارة العليا|قادة|leadership|executive/.test(t)) return '#D6A642';
  if (/cia|الاستخبارات|intelligence|agency/.test(t)) return '#232323';
  return '#232323';
}
function roleColorPalette() {
  return [
    ['ذهبي ملكي','#FFD700'], ['ذهبي داكن','#C9A227'],
    ['بنفسجي ملكي','#8A2BE2'], ['أزرق ملكي','#4169E1'],
    ['تركوازي','#00A6A6'], ['أخضر غابي','#228B22'],
    ['رمادي أردوازي','#708090'], ['أزرق فولاذي','#4682B4'],
    ['رمادي داكن','#A9A9A9'], ['قرمزي','#DC143C'],
    ['ذهبي فاتح','#F1C40F'], ['أبيض','#FFFFFF'], ['رمادي','#808080'],
    ['أسود','#232323'], ['أحمر','#E74C3C'], ['برتقالي','#E67E22'],
    ['أصفر','#FEE75C'], ['أخضر','#2ECC71'], ['أخضر داكن','#1F8B4C'],
    ['سماوي','#3498DB'], ['كحلي','#1F2D5A'], ['وردي','#E91E63'], ['بني','#8E5A2B']
  ];
}


const PRESET_RANK_GROUPS = [
  { title: 'قيادة المركز', color: '#101A35', ranks: ['『 رئيس قيادة المركز 』','『 نائب رئيس قيادة المركز 』','『 مساعد رئيس قيادة المركز 』','『 مدير المركز 』','『 نائب مدير المركز 』','『 مساعد مدير المركز 』','『 مستشار قيادة المركز 』','『 رئيس شؤون المركز 』','『 نائب رئيس شؤون المركز 』','『 عضو قيادة المركز 』'] },
  { title: 'الشؤون', color: '#101A35', ranks: ['『 رئيس الشؤون 』','『 نائب رئيس الشؤون 』','『 مساعد رئيس الشؤون 』','『 مدير الشؤون 』','『 نائب مدير الشؤون 』','『 مساعد مدير الشؤون 』','『 مستشار الشؤون 』','『 مشرف الشؤون 』','『 نائب مشرف الشؤون 』','『 عضو الشؤون 』'] },
  { title: 'الضباط', color: '#315A91', ranks: ['『 فريق أول 』','『 فريق 』','『 لواء 』','『 عميد 』','『 عقيد 』','『 مقدم 』','『 رائد 』','『 نقيب 』','『 ملازم أول 』','『 ملازم 』'] },
  { title: 'الأفراد', color: '#5B9BD5', ranks: ['『 رئيس رقباء 』','『 رقيب أول 』','『 رقيب 』','『 وكيل رقيب 』','『 عريف 』','『 جندي أول 』','『 جندي 』'] },
  { title: 'العصابات', color: '#241039', ranks: ['『 زعيم العصابة 』','『 نائب الزعيم 』','『 اليد اليمنى 』','『 قائد ميداني 』','『 مستشار العصابة 』','『 مسؤول التجنيد 』','『 مسؤول العلاقات 』','『 عضو مخضرم 』','『 عضو 』','『 منتسب جديد 』'] },
  { title: 'المستقلون', color: '#45415A', ranks: ['『 كبير المستقلين 』','『 نائب كبير المستقلين 』','『 قائد مستقل 』','『 مستقل محترف 』','『 مستقل معتمد 』','『 مستقل 』','『 مستقل جديد 』'] },
  { title: 'الحالات الإدارية', color: '#3A3A3A', ranks: ['『 مفصول 』','『 موقوف 』','『 تحت التحقيق 』','『 تحت المراقبة 』','『 مجمّد 』','『 مستقيل 』','『 متغيب 』','『 إجازة رسمية 』','『 غير مفعّل 』','『 بدون وظيفة 』'] }
];

function loadDb() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    if (fs.existsSync(DATA_FILE)) db = { ...blankDb(), ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) };
    else saveDb();
    db.settings = db.settings || {};
    // Migrate the previous charcoal default to the newly selected gold CIA accent.
    if (db.settings.panelColor === '#343434') db.settings.panelColor = '#C9A227';
    db.settings.publishChannels = db.settings.publishChannels || {};
    db.settings.publishMessages = db.settings.publishMessages || {};
    db.settings.buttonLabels = { ...BUTTON_LABEL_DEFAULTS, ...(db.settings.buttonLabels || {}) };
  } catch (e) {
    console.error('Database load failed:', e);
    db = blankDb();
  }
}
let dbSaveQueue = Promise.resolve();
function saveDb() {
  // Snapshot and persist asynchronously so disk I/O cannot block Discord's 3-second ACK window.
  const snapshot = JSON.stringify(db, null, 2);
  dbSaveQueue = dbSaveQueue.then(async () => {
    await fs.promises.mkdir(path.dirname(DATA_FILE), { recursive: true });
    const temp = DATA_FILE + '.' + process.pid + '.tmp';
    await fs.promises.writeFile(temp, snapshot);
    await fs.promises.rename(temp, DATA_FILE);
  }).catch(error => console.error('Database save failed:', error));
  return dbSaveQueue;
}
client.ciaGetLogChannel = async (guild) => {
  const channelId = db.settings?.logChannelId;
  if (!channelId || !guild) return null;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  return channel && [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type) ? channel : null;
};
client.ciaSendLog = async (payload) => {
  const channelId = db.settings?.logChannelId;
  if (!channelId) return false;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !channel.send) return false;
  await channel.send(payload);
  return true;
};
function logAction(userId, action, detail = '') {
  const at = new Date().toISOString();
  db.logs.unshift({ userId, action, detail, at });
  db.logs = db.logs.slice(0, 100);
  saveDb();
  client.ciaSendLog?.({ embeds: [panelEmbed('سجل العمليات', '**المنفذ:** <@' + userId + '>\\n**الإجراء:** ' + action + '\\n**التفاصيل:** ' + (detail || '—') + '\\n**الوقت:** ' + new Date(at).toLocaleString('ar-SA'))] }).catch(error => console.error('Central log send failed:', error));
}


function canOpenControlPanel(member) {
  return isAdmin(member);
}

function isAdmin(member) {
  const permissions = member?.memberPermissions || member?.permissions;
  try {
    return Boolean(permissions && new PermissionsBitField(permissions).has(PermissionFlagsBits.Administrator));
  } catch {
    return false;
  }
}
function panelEmbed(title, description) {
  return createCIAEmbed(title, description, db.settings);
}
const CONTROL_SECTIONS = [
  { key:'inquiries', label:'الاستعلامات', description:'الاستعلام عن ملفات الموظفين والبيانات المسجلة.' },
  { key:'attendance', label:'الحضور والانصراف', description:'تسجيل الحضور والانصراف ومتابعة مدة الدوام.' },
  { key:'fleet', label:'المركبات والمعارض', description:'عرض مركبات الوكالة وإضافة المركبات وتخصيصها.' },
  { key:'identity', label:'الوثائق الرسمية', description:'إدارة الهويات والرخص والبطاقات الوظيفية وإصدارها ومراجعة طلباتها.' },

  { key:'fingerprint', label:'التبصيم', description:'البحث في سجلات الهوية والبيانات المرتبطة بالبصمة.' },
  { key:'logs', label:'السجلات العامة', description:'عرض سجل العمليات والسجلات المركزية.' },
  { key:'rescues', label:'الإنعاشات', description:'إرسال طلبات الإنعاش ومراجعة الحالات المفتوحة.' },
  { key:'deeds', label:'العقارات والصكوك', description:'إدارة العقارات وطلبات الشراء وعرض الصكوك.' },
  { key:'announcements', label:'الإعلانات والتعميمات', description:'نشر تعميم في قناة تختارها وإرسال الاستدعاءات وإعداد الترحيب.' },
  { key:'warehouse', label:'المستودعات', description:'إضافة الأصناف إلى المستودع وعرض المخزون وصرف الكميات.' },
  { key:'staff', label:'التوظيف والترقيات', description:'استقبال طلبات الانضمام ومراجعتها وتسجيل الموظفين وترقياتهم وإنهاء الخدمة.' },
  { key:'sectors', label:'القطاعات', description:'إضافة القطاعات واستعراض القطاعات المسجلة.' },
  { key:'trips', label:'الرحلات والتقارير', description:'إنشاء الرحلات وإنهاؤها ومراجعة التقارير وسجل الرحلات.' },
  { key:'tickets', label:'التذاكر', description:'نشر لوحة التذاكر وفتح تذاكر الدعم وإدارتها.' },
  { key:'activation', label:'طلبات التفعيل', description:'نشر لوحة التفعيل ومراجعة الطلبات وقبولها أو رفضها.' },
  { key:'bank', label:'البنك والتحويلات', description:'عرض الأرصدة والتحويلات والخصم وإدارة الحسابات.' },
  { key:'budget', label:'الميزانية', description:'عرض الميزانية وتسجيل الإيداعات والمصروفات.' },
  { key:'laws', label:'القوانين العامة', description:'عرض القوانين العامة وقوانين القطاعات وتعديلها ونشرها.' },
  { key:'sector_rules', label:'قوانين القطاعات', description:'إضافة وتعديل وعرض ونشر قوانين كل قطاع.' },
  { key:'server_admin', label:'إدارة سيرفر Discord', description:'إدارة رتب Discord والقنوات والأقسام والمجموعات والصلاحيات من لوحة واحدة.' }
];
const PUBLISH_SECTIONS = CONTROL_SECTIONS.map(item => ({
  key:item.key, label:item.label, title:item.label, description:item.description
}));

const PUBLISH_ACTIONS = {
  staff: { title:'التوظيف والترقيات', actions:[['apply_open','استقبال طلب انضمام'],['applications_view','مراجعة طلبات الانضمام'],['staff_add','تسجيل موظف'],['staff_update','تعديل / ترقية موظف'],['staff_remove','إنهاء خدمة موظف']] },
  inquiries: { title:'الاستعلامات', actions:[['staff_view','الاستعلام عن ملف موظف']] },
  sectors: { title:'القطاعات', actions:[['sector_add','إضافة قطاع'],['sector_list','عرض القطاعات']] },
  attendance: { title:'الحضور والانصراف', actions:[['clock_in','تسجيل حضور'],['clock_out','تسجيل انصراف']] },
  bank: { title:'البنك والتحويلات', actions:[['bank_balance_btn','عرض رصيدي'],['bank_transfer_btn','تحويل رصيد'],['bank_deduct_btn','خصم رصيد']] },
  budget: { title:'الرواتب وميزانيات القطاعات', actions:[['payroll_open_btn','فتح لوحة الرواتب والميزانيات']] },
  fleet: { title:'المركبات والمعارض', actions:[['fleet_list_btn','عرض المركبات'],['fleet_add_btn','إضافة مركبة']] },
  trips: { title:'الرحلات والتقارير', actions:[['trip_create','إنشاء رحلة جديدة'],['trip_finish','إنهاء رحلة وكتابة التقرير'],['trip_history','سجل الرحلات'],['trip_channels_setup','إعداد قنوات الرحلات'],['gang_manage','إدارة العصابات']] },
  identity: { title:'الوثائق الرسمية', actions:[['identity_panel','نشر لوحة الوثائق الرسمية'],['world_identity_create','إنشاء هوية'],['world_identity_view','عرض هوياتي'],['world_license_request','طلب رخصة'],['world_license_issue','إصدار رخصة'],['world_license_view','عرض الرخص'],['world_card_issue','إصدار بطاقة وظيفية'],['world_staff_card_view','عرض بطاقتي الوظيفية'],['world_review_channel','قناة مراجعة الطلبات']] },
  tickets: { title:'التذاكر', actions:[['tickets_panel','نشر لوحة التذاكر'],['tickets_review','مراجعة جميع التكتات']] },
  activation: { title:'التفعيل', actions:[['activation_panel','نشر لوحة التفعيل'],['activation_review','مراجعة طلبات التفعيل']] },
  laws: { title:'القوانين العامة وقوانين القطاعات', actions:[['general_rules_view','عرض القوانين العامة'],['general_rules_edit','تعديل القوانين العامة'],['general_rules_publish','نشر القوانين العامة'],['sector_rules_view','عرض قوانين القطاعات'],['sector_rules_edit','تعديل قوانين القطاعات'],['sector_rules_publish','نشر قوانين القطاعات']] },
  sector_rules: { title:'قوانين القطاعات', actions:[['sector_rules_edit','إضافة / تعديل قوانين قطاع'],['sector_rules_view','عرض قوانين قطاع'],['sector_rules_publish','نشر قوانين قطاع']] },
  fingerprint: { title:'التبصيم', actions:[['world_identity_search','البحث في سجل الهوية والبصمة']] },
  logs: { title:'السجلات العامة', actions:[['logs_view','عرض السجلات'],['world_audit','سجل معاملات الأنظمة']] },
  rescues: { title:'الإنعاشات', actions:[['world_rescue_request','طلب إنعاش'],['world_rescue_queue','طلبات الإنعاش']] },
  deeds: { title:'العقارات والصكوك', actions:[['world_property_add','إضافة عقار'],['world_property_list','عرض العقارات'],['world_property_buy','طلب شراء عقار'],['world_my_deeds','عرض صكوكي']] },
  announcements: { title:'الإعلانات والتعميمات', actions:[['announcement_send','نشر تعميم'],['summons_create','إرسال استدعاء'],['welcome_setup','إعداد الترحيب']] },
  warehouse: { title:'المستودعات', actions:[['warehouse_view','عرض المخزون'],['warehouse_add','إضافة صنف'],['warehouse_remove','صرف كمية']] },
  server_admin: { title:'إدارة سيرفر Discord', actions:[['server_menu','فتح إدارة الرتب والقنوات والأقسام']] }
};

const ACTION_VISUALS = {
  staff_add:['🪪',ButtonStyle.Success], staff_view:['📁',ButtonStyle.Primary], staff_update:['⬆️',ButtonStyle.Primary], staff_remove:['⛔',ButtonStyle.Danger],
  sector_list:['📋',ButtonStyle.Primary], world_my_deeds:['📜',ButtonStyle.Primary],
  announcement_send:['📢',ButtonStyle.Primary], warehouse_view:['📦',ButtonStyle.Primary], warehouse_add:['➕',ButtonStyle.Success], warehouse_remove:['📤',ButtonStyle.Danger],
  org_refresh:['🏛️',ButtonStyle.Primary], rank_groups_create_all:['🧩',ButtonStyle.Success], sector_add:['➕',ButtonStyle.Success], rank_group_add:['🏷️',ButtonStyle.Primary], rank_add:['📋',ButtonStyle.Success], rank_group_delete:['🗑️',ButtonStyle.Danger], rank_header_color:['🎨',ButtonStyle.Secondary], rank_group_color:['🌈',ButtonStyle.Secondary],
  clock_in:['🟢',ButtonStyle.Success], clock_out:['🔴',ButtonStyle.Danger],
  trip_create:['✈️',ButtonStyle.Success], trip_finish:['🏁',ButtonStyle.Danger], trip_history:['📚',ButtonStyle.Primary], trip_channels_setup:['⚙️',ButtonStyle.Secondary], gang_manage:['👥',ButtonStyle.Secondary],
  apply_open:['📝',ButtonStyle.Success], applications_view:['📨',ButtonStyle.Primary],
  bank_balance_btn:['💳',ButtonStyle.Primary], bank_transfer_btn:['↗️',ButtonStyle.Primary], bank_add_btn:['➕',ButtonStyle.Success], bank_deduct_btn:['➖',ButtonStyle.Danger], budget_view_btn:['📊',ButtonStyle.Primary], budget_add_btn:['💰',ButtonStyle.Success], budget_spend_btn:['🧾',ButtonStyle.Secondary], payroll_open_btn:['💼',ButtonStyle.Primary],
  fleet_list_btn:['🚘',ButtonStyle.Primary], fleet_add_btn:['➕',ButtonStyle.Success],
  server_menu:['🛠️',ButtonStyle.Primary], discord_role_create:['🎭',ButtonStyle.Success], roles_configure:['🔐',ButtonStyle.Primary], role_edit:['✏️',ButtonStyle.Secondary], role_group:['🎨',ButtonStyle.Secondary], server_structure_btn:['🗂️',ButtonStyle.Success], channel_create:['#️⃣',ButtonStyle.Success],
  panel_image:['🖼️',ButtonStyle.Secondary], panel_style:['✨',ButtonStyle.Secondary],
  tickets_panel:['🎫',ButtonStyle.Primary], tickets_review:['📋',ButtonStyle.Success], activation_panel:['🔑',ButtonStyle.Success], activation_review:['📥',ButtonStyle.Primary], identity_panel:['🪪',ButtonStyle.Primary], world_panel:['🏢',ButtonStyle.Primary], world_identity_create:['🪪',ButtonStyle.Success], world_identity_view:['👤',ButtonStyle.Primary], world_identity_search:['🔎',ButtonStyle.Secondary], world_card_issue:['💳',ButtonStyle.Success], world_license_request:['📄',ButtonStyle.Primary], world_license_issue:['📜',ButtonStyle.Success], world_license_view:['🗃️',ButtonStyle.Primary], world_review_channel:['📨',ButtonStyle.Secondary], world_audit:['📑',ButtonStyle.Secondary], world_activity_add:['➕',ButtonStyle.Success], world_property_add:['🏠',ButtonStyle.Success], world_rescue_request:['🚑',ButtonStyle.Danger], world_more_services:['➕',ButtonStyle.Primary], summons_create:['📣',ButtonStyle.Primary], welcome_setup:['👋',ButtonStyle.Secondary],
  general_rules_view:['📖',ButtonStyle.Primary], general_rules_edit:['✏️',ButtonStyle.Secondary], general_rules_publish:['📢',ButtonStyle.Success], sector_rules_edit:['✏️',ButtonStyle.Primary], sector_rules_view:['📖',ButtonStyle.Secondary], sector_rules_publish:['📢',ButtonStyle.Success], logs_view:['📜',ButtonStyle.Primary], cia_test_mode:['🧪',ButtonStyle.Secondary]
};
function sectionActionRows(key) {
  const section = PUBLISH_ACTIONS[key];
  if (!section) return [];
  const rows = [];
  for (let i = 0; i < section.actions.length; i += 5) {
    rows.push(row(...section.actions.slice(i, i + 5).map(([id, label]) => {
      const visual = ACTION_VISUALS[id] || ['▪️',ButtonStyle.Secondary];
      return button('cia_publish_action_' + key + '_' + id, actionButtonLabel(id, label), visual[1], visual[0]);
    })));
  }
  rows.push(row(button('cia_section_back_' + key, '↩ العودة للأقسام', ButtonStyle.Secondary, '◀️')));
  return rows;
}
function directSectionActionRows(key) {
  const section=PUBLISH_ACTIONS[key];
  if (!section) return [];
  const rows=[];
  for (let i=0;i<section.actions.length;i+=5) {
    rows.push(row(...section.actions.slice(i,i+5).map(([id,label])=>{
      const visual=ACTION_VISUALS[id]||['▪️',ButtonStyle.Secondary];
      return button(id,actionButtonLabel(id,label),visual[1],visual[0]);
    })));
  }
  return rows;
}
function groupedDashboardPayload(group) {
  const definitions = {
    personnel: {
      title: 'شؤون الأفراد',
      description: 'جميع خدمات الأفراد في لوحة واحدة: الملفات الوظيفية، الرتب، التوظيف، الترقيات، الحضور والانصراف، والهويات.',
      actions: [
        ...PUBLISH_ACTIONS.staff.actions,
        ['staff_view','الاستعلام عن ملف موظف'],
        ['clock_in','تسجيل حضور'],
        ['clock_out','تسجيل انصراف'],
        ...PUBLISH_ACTIONS.identity.actions
      ]
    },
    requests: {
      title: 'الطلبات والتذاكر',
      description: 'جميع الطلبات في لوحة واحدة: تذاكر الدعم، طلبات التفعيل، وطلبات التوظيف ومراجعتها.',
      actions: [
        ...PUBLISH_ACTIONS.tickets.actions,
        ...PUBLISH_ACTIONS.activation.actions,
        ...PUBLISH_ACTIONS.staff.actions.filter(([id]) => ['apply_open','applications_view'].includes(id))
      ]
    }
  };
  const config = definitions[group];
  const menu = new StringSelectMenuBuilder()
    .setCustomId('cia_group_action_select_' + group)
    .setPlaceholder('المزيد')
    .addOptions(config.actions.map(([id,label]) => ({
      label: label.slice(0,100),
      value: id,
      emoji: (ACTION_VISUALS[id] || ['▪️'])[0]
    })));
  return {
    embeds: [panelEmbed(config.title, config.description + '\\nاختر الخدمة من القائمة لفتحها.')],
    components: [row(menu)]
  };
}
function identityDashboardPayload() {
  const section=PUBLISH_ACTIONS.identity;
  const actions=section?.actions||[];
  const embed=panelEmbed('لإصدار الوثائق الحكومية','إدارة وإصدار الهويات والرخص والبطاقات الوظيفية ومراجعة طلباتها من لوحة واحدة.')
    .addFields(
      {name:'الأوامر المتاحة',value:String(actions.length)+' خدمة — اختر الخدمة من القائمة أدناه.',inline:false},
      {name:'طريقة الاستخدام',value:'اختر الخدمة المطلوبة من القائمة، وستفتح لك نفس نافذة الإجراء المعتادة دون تغيير وظائفها.',inline:false},
      {name:'الخدمات',value:'الهويات • البطاقات • الرخص • المراجعة • السجلات • الخدمات المدنية',inline:false}
    );
  const actionMenu=new StringSelectMenuBuilder().setCustomId('cia_action_select')
    .setPlaceholder('المزيد')
    .addOptions(actions.map(([id,label])=>{
      const visual=ACTION_VISUALS[id]||['▪️',ButtonStyle.Secondary];
      return {label:label.slice(0,100),value:id,emoji:visual[0]};
    }));
  return {embeds:[embed],components:[row(actionMenu)]};
}
function sectionDashboardPayload(key) {
  const section = CONTROL_SECTIONS.find(x => x.key === key);
  const actions = PUBLISH_ACTIONS[key]?.actions || [];
  const embed = panelEmbed(section?.label || 'القسم', section?.description || '')
    .addFields({ name:'الأوامر المتاحة', value: String(actions.length) + ' أمر — اختر الأمر أدناه.', inline:false });
  const actionMenu = new StringSelectMenuBuilder().setCustomId('cia_action_select')
    .setPlaceholder('المزيد')
    .addOptions(actions.map(([id,label]) => {
      const visual = ACTION_VISUALS[id] || ['▪️',ButtonStyle.Secondary];
      return { label: label.slice(0,100), value:id, emoji:visual[0] };
    }));
  const sectionMenu = new StringSelectMenuBuilder().setCustomId('cia_main_section_select')
    .setPlaceholder('المزيد')
    .addOptions(CONTROL_SECTIONS.map(item => ({label:item.label,value:item.key,default:item.key===key})));
  return { embeds:[embed], components:[
    ...(actions.length ? [row(actionMenu)] : []),
    row(sectionMenu)
  ] };
}
function sectionLandingPayload(key) {
  const section = PUBLISH_SECTIONS.find(x => x.key === key);
  if (!section) return null;
  const actions = PUBLISH_ACTIONS[key]?.actions || [];
  const embed = panelEmbed('◈  ' + section.title, section.description)
    .addFields(
      { name: '▰ مركز القسم', value: 'لوحة مستقلة لإدارة **' + section.title + '** والتحكم في وظائفه.', inline: false },
      { name: '▰ الأوامر المتاحة', value: actions.map(([id,label], index) => '**' + String(index + 1).padStart(2,'0') + '**  ' + label).join('\n') || 'لا توجد أوامر مضافة بعد.', inline: false },
      { name: '▰ طريقة الاستخدام', value: 'اضغط **فتح لوحة القسم** لتظهر لك أزرار الإجراءات التفاعلية.', inline: false }
    );
  return {
    embeds: [embed],
    components: [row(button('cia_open_section_' + key, 'فتح لوحة القسم', ButtonStyle.Primary, '⚙️'))]
  };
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

function visibilityOverwrites(guild, privateMode, roleIds = []) {
  const overwrites = [{
    id: guild.roles.everyone.id,
    ...(privateMode
      ? { deny: [PermissionFlagsBits.ViewChannel] }
      : { allow: [PermissionFlagsBits.ViewChannel] })
  }];
  if (privateMode) {
    for (const roleId of roleIds) overwrites.push({
      id: roleId,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak]
    });
  }
  return overwrites;
}
async function finishVisibilityCreation(interaction, pending, roleIds = []) {
  const privateMode = pending.visibility === 'private';
  const permissionOverwrites = visibilityOverwrites(interaction.guild, privateMode, roleIds);
  if (pending.kind === 'structure') {
    const category = await interaction.guild.channels.create({
      name: pending.categoryName,
      type: ChannelType.GuildCategory,
      permissionOverwrites,
      reason: 'C.I.A category visibility setup'
    });
    const made = [];
    for (const name of pending.channelNames) {
      const ch = await interaction.guild.channels.create({
        name: name.slice(0, 90),
        type: ChannelType.GuildText,
        parent: category.id,
        permissionOverwrites,
        reason: 'C.I.A category channel setup'
      });
      made.push(ch);
    }
    logAction(interaction.user.id, privateMode ? 'إنشاء قسم خاص' : 'إنشاء قسم عام', category.name + ' — ' + made.length + ' قناة');
    return 'تم إنشاء القسم **' + category.name + '** مع ' + made.length + ' قناة.\nالخصوصية: **' + (privateMode ? 'خاص' : 'عام') + '**' +
      (privateMode ? '\nالرتب المسموح لها: ' + roleIds.map(id => '<@&' + id + '>').join('، ') : '');
  }
  const parent = pending.categoryId ? interaction.guild.channels.cache.get(pending.categoryId) : null;
  if (pending.categoryId && (!parent || parent.type !== ChannelType.GuildCategory)) throw new Error('القسم المحدد غير موجود.');
  const channel = await interaction.guild.channels.create({
    name: pending.channelName,
    type: pending.channelType === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText,
    parent: parent?.id,
    permissionOverwrites,
    reason: 'C.I.A channel visibility setup'
  });
  logAction(interaction.user.id, privateMode ? 'إنشاء قناة خاصة' : 'إنشاء قناة عامة', channel.name);
  return 'تم إنشاء القناة ' + channel + '.\nالخصوصية: **' + (privateMode ? 'خاص' : 'عام') + '**' +
    (privateMode ? '\nالرتب المسموح لها: ' + roleIds.map(id => '<@&' + id + '>').join('، ') : '');
}
async function startVisibilityFlow(interaction, pending) {
  pendingVisibility.set(interaction.user.id, pending);
  const menu = new StringSelectMenuBuilder()
    .setCustomId('visibility_pick')
    .setPlaceholder('اختر خصوصية القسم أو القناة')
    .addOptions(
      { label: 'عام', value: 'public', description: 'يمكن للجميع رؤية القناة أو القسم' },
      { label: 'خاص', value: 'private', description: 'تحدد الرتب المسموح لها بالرؤية' }
    );
  return interaction.reply({
    ephemeral: true,
    embeds: [panelEmbed('إعداد الخصوصية', 'اختر هل تبي القسم أو القناة **عام** أو **خاص**.')],
    components: [row(menu)]
  });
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

require('./cia-bank')(client, { getDb: () => db, saveDb, logAction, isAdmin });
require('./cia-payroll')(client, { getDb: () => db, saveDb, logAction, isAdmin });
const botManagerCommand = require('./nightcity-bot-manager')(client, { isAdmin, logAction });

const commands = [
  botManagerCommand,
  new SlashCommandBuilder().setName('poll').setDescription('إنشاء لوحة تصويت متعددة الخيارات').setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder().setName('button-labels').setDescription('تخصيص أسماء أزرار اللوحات والطلبات')
    .addSubcommand(x => x.setName('tickets').setDescription('تغيير أزرار التذاكر وطلب التفعيل'))
    .addSubcommand(x => x.setName('sectors').setDescription('تغيير أزرار القطاعات'))
    .addSubcommand(x => x.setName('applications').setDescription('تغيير أزرار التوظيف والقبول والرفض')),
  new SlashCommandBuilder().setName('cia').setDescription('فتح مركز التحكم الإداري العام للاستخبارات المركزية'),
  new SlashCommandBuilder().setName('dicored').setDescription('إعادة تنسيق أسماء القنوات والأقسام فقط'),
  new SlashCommandBuilder().setName('تست').setDescription('أمر فارغ للتجربة'),
  new SlashCommandBuilder().setName('trips').setDescription('فتح لوحة الرحلات والتقارير الخاصة'),
  new SlashCommandBuilder().setName('welcome').setDescription('إعداد رسالة الترحيب والمغادرة ومعاينتها'),
  new SlashCommandBuilder().setName('identities').setDescription('لوحة الهويات فقط'),
  new SlashCommandBuilder().setName('activation').setDescription('بدء طلب التفعيل بشكل مستقل'),
  new SlashCommandBuilder().setName('activation-panel').setDescription('تصميم ونشر لوحة التفعيل داخل السيرفر'),
  new SlashCommandBuilder().setName('support-complaints').setDescription('فتح الدعم الفني أو تقديم شكوى'),
  new SlashCommandBuilder().setName('ticket-access').setDescription('تحديد رتب مشاهدة وإدارة أنواع التذاكر'),
  new SlashCommandBuilder().setName('ticket-stats').setDescription('إحصائيات التذاكر وتقييم الموظفين'),
  new SlashCommandBuilder().setName('ticket-design').setDescription('تخصيص إمبد وصورة مستقلة لكل نوع تذكرة'),
  new SlashCommandBuilder().setName('join-requests').setDescription('طلبات الانضمام ومراجعتها فقط'),
  new SlashCommandBuilder().setName('attendance').setDescription('لوحة الحضور والانصراف فقط'),
  new SlashCommandBuilder().setName('cards').setDescription('إدارة البطاقات الوظيفية فقط'),
  new SlashCommandBuilder().setName('information').setDescription('الاستعلام عن المعلومات والملفات في لوحة واحدة'),
  new SlashCommandBuilder().setName('admin').setDescription('الأوامر الإدارية وإدارة السيرفر'),
  new SlashCommandBuilder().setName('permissions').setDescription('تحديد رتب صلاحيات التذاكر والهويات والتفعيل والأسماء'),
  new SlashCommandBuilder().setName('nicknames').setDescription('إدارة ألقاب وأسماء أعضاء Discord')
    .addSubcommand(s => s.setName('set').setDescription('تغيير لقب عضو')
      .addUserOption(o => o.setName('member').setDescription('العضو المستهدف').setRequired(true))
      .addStringOption(o => o.setName('nickname').setDescription('اللقب الجديد').setRequired(true).setMaxLength(32)))
    .addSubcommand(s => s.setName('reset').setDescription('إزالة لقب عضو')
      .addUserOption(o => o.setName('member').setDescription('العضو المستهدف').setRequired(true))),
  new SlashCommandBuilder().setName('sectors').setDescription('فتح لوحة إدارة القطاعات'),
  new SlashCommandBuilder().setName('bank').setDescription('فتح نظام البنك الشخصي'),
  new SlashCommandBuilder().setName('bank-settings').setDescription('تحديد قناة إعلانات عمليات البنك (للإدارة)'),
  new SlashCommandBuilder().setName('add-money').setDescription('إضافة رصيد إلى حساب عضو')
    .addUserOption(o => o.setName('member').setDescription('العضو المستهدف').setRequired(true)),
  new SlashCommandBuilder().setName('payroll').setDescription('إدارة الرواتب وميزانيات القطاعات والعصابات'),
  new SlashCommandBuilder().setName('salary').setDescription('عرض راتبي وسجل الرواتب الخاص بي'),
  new SlashCommandBuilder().setName('licenses').setDescription('فتح لوحة الرخص وطلباتها'),
  new SlashCommandBuilder().setName('laws').setDescription('فتح لوحة القوانين العامة وقوانين القطاعات'),
  new SlashCommandBuilder().setName('rescues').setDescription('فتح لوحة طلبات الإنعاش ومراجعتها'),
  new SlashCommandBuilder().setName('properties').setDescription('فتح لوحة العقارات وإدارتها'),
  new SlashCommandBuilder().setName('deeds').setDescription('فتح لوحة الصكوك العقارية'),
  new SlashCommandBuilder().setName('design').setDescription('تخصيص صورة وألوان إمبدات البوت')
    .addSubcommand(s => s.setName('image').setDescription('تغيير صورة اللوحات'))
    .addSubcommand(s => s.setName('style').setDescription('تغيير لون وزخرفة اللوحات')),
  new SlashCommandBuilder().setName('ranks').setDescription('إدارة الرتب الوظيفية الداخلية')
    .addSubcommand(s => s.setName('list').setDescription('عرض الرتب الوظيفية'))
    .addSubcommand(s => s.setName('add').setDescription('إضافة رتب وظيفية'))
    .addSubcommand(s => s.setName('remove').setDescription('حذف رتبة وظيفية').addStringOption(o => o.setName('name').setDescription('اسم الرتبة').setRequired(true))),
  new SlashCommandBuilder().setName('groups').setDescription('عرض أو حذف مجموعات الرتب')
    .addSubcommand(s => s.setName('list').setDescription('عرض مجموعات الرتب'))
    .addSubcommand(s => s.setName('delete').setDescription('حذف مجموعة رتب').addStringOption(o => o.setName('name').setDescription('اسم المجموعة').setRequired(true)))
];

const rest = new REST({ version: '10' }).setToken(TOKEN);

async function registerCommands() {
  const body = commands.map(c => c.toJSON());
  if (GUILD_IDS.length) {
    for (const guildId of GUILD_IDS) {
      const registered = await rest.put(Routes.applicationGuildCommands(CLIENT_ID, guildId), { body });
      const returnedNames = Array.isArray(registered) ? registered.map(command => '/' + command.name) : [];
      console.log('Registered guild commands for ' + guildId + ': ' + commands.map(c => '/' + c.name).join(', '));
      console.log('[command-sync] Discord API returned ' + returnedNames.length + ' commands for guild ' + guildId + ': ' + returnedNames.join(', '));
    }
  } else {
    const registered = await rest.put(Routes.applicationCommands(CLIENT_ID), { body });
    const returnedNames = Array.isArray(registered) ? registered.map(command => '/' + command.name) : [];
    console.log('Registered global commands: ' + commands.map(c => '/' + c.name).join(', '));
    console.log('[command-sync] Discord API returned ' + returnedNames.length + ' global commands: ' + returnedNames.join(', '));
  }
}

client.once('clientReady', () => console.log('C.I.A BOT online as ' + client.user.tag));
client.on('error', error => console.error('Discord client error:', error));
process.on('unhandledRejection', error => console.error('Unhandled promise rejection:', error));

client.on('interactionCreate', async interaction => {
  if (interaction.isButton() && interaction.customId === 'dicored_cancel') {
    return interaction.update({content:'تم إلغاء العملية. لم يتم تغيير أي شيء.',embeds:[],components:[]});
  }
  if (interaction.isButton() && interaction.customId === 'dicored_apply') {
    if (!isAdmin(interaction.member)) return interaction.reply({content:'هذا الزر مخصص لمدير السيرفر فقط.',ephemeral:true});
    await interaction.deferUpdate();
    const guild = interaction.guild;
    await guild.channels.fetch();
    await guild.roles.fetch();
    let renamedChannels=0, renamedCategories=0, failed=0;
    const decorate = (name, kind) => {
      const clean = String(name || '').replace(/^(?:『|╭─|・|♫\s*)/u,'').replace(/(?:』|─╮)$/u,'').trim();
      const safe = clean.replace(/\s+/g,'・').slice(0, kind==='category'?88:94);
      if (kind==='category') return '╭─・'+safe+'・─╮';
      if (kind==='voice') return '♫・'+safe;
      return '・'+safe;
    };
    for (const ch of guild.channels.cache.values()) {
      try {
        if (ch.type === ChannelType.GuildCategory) {
          const next = decorate(ch.name,'category');
          if (ch.name !== next) { await ch.setName(next,'NIGHT CITY DICORED: category styling'); renamedCategories++; }
        } else if (ch.name) {
          const next = decorate(ch.name, ch.type === ChannelType.GuildVoice || ch.type === ChannelType.GuildStageVoice ? 'voice' : 'text');
          if (ch.name !== next) { await ch.setName(next,'NIGHT CITY DICORED: channel styling'); renamedChannels++; }
        }
      } catch (error) { failed++; console.error('DICORED channel rename failed:',ch.id,error.message); }
    }
    logAction(interaction.user.id,'DICORED server styling','channels='+renamedChannels+', categories='+renamedCategories+', failed='+failed);
    return interaction.editReply({embeds:[panelEmbed('NIGHT CITY // DICORED COMPLETE','**تم تنفيذ تنسيق القنوات والأقسام فقط.**\nالقنوات المعدلة: '+renamedChannels+'\nالأقسام المعدلة: '+renamedCategories+'\nالعناصر التي تعذر تعديلها: '+failed+'\n\nلم يتم تعديل أي رتبة أو لون رتبة، ولم يتم حذف أي قناة أو قسم.')],components:[]});
  }
  if (interaction.isButton() && interaction.customId === 'identities_more') {
    return interaction.update({
      embeds:[panelEmbed('لوحة الهويات','اختر الخدمة المطلوبة من الأزرار التالية.')],
      components:[
        row(button('world_identity_create','إنشاء هوية',ButtonStyle.Success,'🪪'),button('world_identity_view','هوياتي',ButtonStyle.Primary,'👤')),
        row(button('world_license_request','طلب رخصة',ButtonStyle.Primary,'📄'),button('world_license_view','رخصي',ButtonStyle.Secondary,'📋')),
        row(button('world_card_issue','إصدار بطاقة وظيفية',ButtonStyle.Success,'💳'),button('world_staff_card_view','بطاقتي الوظيفية',ButtonStyle.Secondary,'🪪'))
      ]
    });
  }
  if (interaction.isChatInputCommand() && ['bank', 'bank-settings', 'accounts', 'transfer'].includes(interaction.commandName)) return;
  if (interaction.isChatInputCommand() && interaction.commandName === 'poll') return;
  if (interaction.isChatInputCommand() && interaction.commandName === 'dicored') {
    if (!isAdmin(interaction.member)) return interaction.reply({content:'هذا الأمر مخصص لمدير السيرفر فقط.',ephemeral:true});
    const guild = interaction.guild;
    if (!guild) return interaction.reply({content:'استخدم الأمر داخل السيرفر.',ephemeral:true});
    await interaction.deferReply({ephemeral:true});
    await guild.channels.fetch();
    await guild.roles.fetch();
    const channels = guild.channels.cache.filter(ch => ch.type !== ChannelType.GuildCategory && ch.name);
    const categories = guild.channels.cache.filter(ch => ch.type === ChannelType.GuildCategory);
    const roles = guild.roles.cache.filter(role => !role.managed && role.id !== guild.id);
    return interaction.editReply({
      ephemeral:true,
      embeds:[panelEmbed('NIGHT CITY // DICORED','**SYSTEM PREVIEW**\nسيتم تنسيق أسماء جميع القنوات والأقسام فقط.\n\n**CHANNELS:** '+channels.size+'\n**CATEGORIES:** '+categories.size+'\n\nلن يتم تعديل الرتب أو ألوانها، ولن يتم حذف أي قناة أو قسم. ستبقى الصلاحيات والرسائل كما هي.')],
      components:[row(button('dicored_apply','تطبيق التنسيق الكامل',ButtonStyle.Success,'⚙️'),button('dicored_cancel','إلغاء',ButtonStyle.Secondary,'✖️'))]
    });
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith('addmoney:')) {
    const [, requesterId, targetId] = interaction.customId.split(':');
    if (interaction.user.id !== requesterId || !isAdmin(interaction.member)) {
      return interaction.reply({content:'هذا الاختيار مخصص للمسؤول الذي بدأ العملية.',ephemeral:true});
    }
    const amount = Number(interaction.values[0]);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000000) {
      return interaction.reply({content:'المبلغ المختار غير صالح.',ephemeral:true});
    }
    const target = await interaction.guild.members.fetch(targetId).catch(() => null);
    if (!target || target.user.bot) return interaction.reply({content:'تعذر العثور على العضو المستهدف.',ephemeral:true});
    if (!db.bankProfiles?.[targetId]) return interaction.reply({content:'يجب أن يفتح العضو حسابًا بنكيًا أولًا قبل إضافة الرصيد.',ephemeral:true});
    db.bankAccounts = db.bankAccounts || {};
    db.bankAccounts[targetId] = (db.bankAccounts[targetId] || 0) + amount;
    saveDb();
    logAction(interaction.user.id,'إضافة رصيد بنكي',targetId+' — '+amount);
    return interaction.update({
      embeds:[panelEmbed('تمت إضافة الرصيد','**العضو:** <@'+targetId+'>\n**المبلغ المضاف:** '+amount.toLocaleString('en-US')+' ريال سعودي (SAR)\n**الرصيد الجديد:** '+db.bankAccounts[targetId].toLocaleString('en-US')+' ريال سعودي (SAR)')],
      components:[]
    });
  }
  // These interactions are owned by the dedicated feature modules below.
  // Do not let the main panel router apply section permissions or acknowledge them first.
  if (interaction.isButton() || interaction.isStringSelectMenu() ||
      interaction.isChannelSelectMenu() || interaction.isModalSubmit()) {
    const delegatedId = interaction.customId || '';
    const delegated =
      delegatedId.startsWith('trip_') ||
      (delegatedId.startsWith('world_') && delegatedId !== 'world_more_services') ||
      delegatedId.startsWith('xf_') ||
      delegatedId.startsWith('ticket_') ||
      delegatedId.startsWith('tickets_') ||
      delegatedId.startsWith('activation_') ||
      delegatedId.startsWith('identity_') ||
      delegatedId.startsWith('summons_') ||
      delegatedId.startsWith('welcome_') ||
      delegatedId.startsWith('bank_') ||
      delegatedId.startsWith('poll_');
    if (delegated) return;
  }
  // Identity dashboard uses a select menu, while the identity feature module
  // owns the actual world_* button actions. Convert the selection into that
  // module's button so it can acknowledge and execute the interaction.
  if (interaction.isStringSelectMenu() && /^cia_group_action_select_(personnel|requests)$/.test(interaction.customId)) {
    const selectedId = interaction.values[0];
    const allActions = Object.values(PUBLISH_ACTIONS).flatMap(section => section.actions);
    const action = allActions.find(([id]) => id === selectedId);
    if (!action) return interaction.reply({content:'الخدمة غير متاحة حالياً.',ephemeral:true});
    const visual = ACTION_VISUALS[selectedId] || ['▪️', ButtonStyle.Secondary];
    return interaction.update({
      embeds:[panelEmbed(action[1], 'تم اختيار الخدمة. اضغط الزر بالأسفل لفتحها.')],
      components:[row(button(selectedId, action[1], visual[1], visual[0]))]
    });
  }
  if (interaction.isStringSelectMenu() && interaction.customId === 'cia_action_select') {
    const selectedId = interaction.values[0];
    if (selectedId === 'identity_panel' || selectedId.startsWith('world_')) {
      const action = PUBLISH_ACTIONS.identity.actions.find(([id]) => id === selectedId);
      const label = action?.[1] || 'فتح الخدمة';
      const visual = ACTION_VISUALS[selectedId] || ['▪️', ButtonStyle.Secondary];
      return interaction.update({
        embeds: [panelEmbed(label, 'تم اختيار الخدمة. اضغط الزر بالأسفل لفتح الإجراء.\nلن تتغير وظيفة الخدمة أو بياناتها.')],
        components: [row(button(selectedId, label, visual[1], visual[0]))]
      });
    }
  }
  try {
    if (interaction.isButton() && interaction.customId === 'global_logs_channel_setup') {
      if (!adminOnly(interaction)) return;
      const picker = new ChannelSelectMenuBuilder()
        .setCustomId('global_logs_channel_select')
        .setPlaceholder('اختر قناة السجلات الموحدة لجميع الأوامر')
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setMinValues(1).setMaxValues(1);
      return interaction.reply({ephemeral:true,embeds:[panelEmbed('قناة السجلات الموحدة','اختر قناة واحدة فقط. ستصل إليها سجلات الأنظمة والطلبات والهويات والتذاكر والرحلات والإجراءات الإدارية.')],components:[row(picker)]});
    }
    if (interaction.isChannelSelectMenu() && interaction.customId === 'global_logs_channel_select') {
      if (!adminOnly(interaction)) return;
      const channel = interaction.guild.channels.cache.get(interaction.values[0]);
      if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
        return interaction.reply({content:'اختر قناة نصية صالحة.',ephemeral:true});
      }
      db.settings.logChannelId = channel.id;
      await saveDb();
      logAction(interaction.user.id,'تحديد قناة السجلات الموحدة','#' + channel.name);
      return interaction.reply({content:'تم حفظ قناة السجلات الموحدة: ' + channel + '\\nستستخدمها جميع الأنظمة تلقائيًا.',ephemeral:true});
    }
    if (interaction.isChatInputCommand()) {
      const command = interaction.commandName;
      if (command === 'تست') {
        await interaction.deferReply({ ephemeral: true });
        return interaction.deleteReply();
      }
      const panels = {
        identities: {
          title: 'لوحة الهويات',
          description: 'إنشاء الهوية وعرض هوياتك والرخص والبطاقات الوظيفية. اضغط «المزيد» لعرض الخدمات.',
          rows: [row(button('identities_more','المزيد',ButtonStyle.Secondary))]
        },
        'join-requests': {
          title: 'طلبات الانضمام',
          description: 'تقديم طلب انضمام ومراجعة الطلبات وقبولها أو رفضها. لا تتضمن التذاكر أو التفعيل.',
          rows: [row(button('applications_apply_btn','تقديم طلب',ButtonStyle.Success,'📝'),button('applications_view','مراجعة الطلبات',ButtonStyle.Primary,'📨'))]
        },
        attendance: {
          title: 'الحضور والانصراف',
          description: 'تسجيل بداية الدوام ونهايته وعرض مدة الخدمة.',
          rows: [row(button('attendance_in_btn','تسجيل حضور',ButtonStyle.Success,'🟢'),button('attendance_out_btn','تسجيل انصراف',ButtonStyle.Danger,'🔴'))]
        },
        cards: {
          title: 'البطاقات الوظيفية',
          description: 'إصدار بطاقة وظيفية لعضو. الهويات لها أمر مستقل.',
          rows: [row(button('world_card_issue','إصدار بطاقة وظيفية',ButtonStyle.Success,'💳'))]
        },
        information: {
          title: 'المعلومات والملفات',
          description: 'المعلومات العامة والتفصيلية في لوحة واحدة، مع فصل إجراءات الهويات والبطاقات والتذاكر.',
          rows: [row(button('staff_view','الاستعلام عن ملف موظف',ButtonStyle.Primary,'📁'),button('world_identity_search','البحث في سجل الهوية',ButtonStyle.Secondary,'🔎'))]
        },
        admin: {
          title: 'الأوامر الإدارية',
          description: 'إدارة رتب Discord والقنوات والأقسام والتصميم. قناة السجلات الموحدة: ' + (db.settings.logChannelId ? '<#' + db.settings.logChannelId + '>' : 'لم يتم تحديدها بعد.'),
          rows: [row(button('server_menu','إدارة الرتب والقنوات والأقسام',ButtonStyle.Primary,'🛠️'),button('design_menu','تخصيص التصميم',ButtonStyle.Secondary,'🎨')),row(button('global_logs_channel_setup','تحديد قناة سجلات جميع الأنظمة',ButtonStyle.Secondary,'📋'))]
        },
        accounts: {
          title: 'الحسابات البنكية',
          description: 'عرض الرصيد والتحويل وإدارة إضافة الأرصدة والخصم. إدارة الحسابات منفصلة عن البطاقات.',
          rows: [
            row(button('bank_balance_btn','عرض رصيدي',ButtonStyle.Primary,'💳'),button('bank_transfer_btn','تحويل رصيد',ButtonStyle.Primary,'↗️')),
            row(button('bank_add_btn','إضافة رصيد',ButtonStyle.Success,'➕'),button('bank_deduct_btn','خصم رصيد',ButtonStyle.Danger,'➖'))
          ]
        }
      };
      if (panels[command]) {
        if (['cards','admin'].includes(command) && !adminOnly(interaction)) return;
        if (!interaction.guild) return interaction.reply({content:'هذا الأمر متاح داخل السيرفر فقط.',ephemeral:true});
        return interaction.reply({ephemeral: false,embeds:[panelEmbed(panels[command].title,panels[command].description)],components:panels[command].rows});
      }
      if (command === 'nicknames') {
        if (!client.ciaHasAccess?.(interaction, 'nicknames')) return interaction.reply({content:'لا تملك رتبة مخوّلة لتغيير أسماء الأعضاء.',ephemeral:true});
        const sub = interaction.options.getSubcommand();
        const user = interaction.options.getUser('member', true);
        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        if (!member) return interaction.reply({content:'تعذر العثور على العضو داخل السيرفر.',ephemeral:true});
        if (!interaction.guild.members.me?.permissions.has(PermissionFlagsBits.ManageNicknames)) {
          return interaction.reply({content:'البوت يحتاج صلاحية Manage Nicknames لتغيير الألقاب.',ephemeral:true});
        }
        if (!member.manageable) return interaction.reply({content:'لا يستطيع البوت تعديل لقب هذا العضو بسبب ترتيب الرتب أو صلاحيات Discord.',ephemeral:true});
        if (sub === 'set') {
          const nickname = interaction.options.getString('nickname', true).trim();
          if (!nickname) return interaction.reply({content:'اكتب لقبًا صالحًا.',ephemeral:true});
          await member.setNickname(nickname, 'تعديل اللقب بواسطة لوحة NIGHT CITY');
          return interaction.reply({content:'تم تغيير لقب '+member+' إلى **'+nickname+'**.',ephemeral:true});
        }
        await member.setNickname(null, 'إزالة اللقب بواسطة لوحة NIGHT CITY');
        return interaction.reply({content:'تمت إزالة اللقب المخصص للعضو '+member+'.',ephemeral:true});
      }
    }
    if (interaction.isChatInputCommand() && interaction.commandName === 'button-labels') {
      if (!adminOnly(interaction)) return;
      const category = interaction.options.getSubcommand();
      const fields = {
        tickets: [['ticketPanel','زر نشر لوحة التذاكر'],['ticketOpen','زر فتح تذكرة دعم'],['ticketActivation','زر طلب تفعيل (تذكرة)'],['activationPanel','زر نشر لوحة طلبات التفعيل'],['ticketClaim','زر استلام التذكرة'],['ticketTransfer','زر تحويل التذكرة'],['ticketClose','زر إغلاق التذكرة']],
        sectors: [['sectorAdd','زر إضافة قطاع'],['sectorList','زر عرض القطاعات']],
        applications: [['applicationApply','زر التقديم على الوظيفة'],['applicationReview','زر مراجعة الطلبات'],['applicationApprove','زر قبول الطلب'],['applicationReject','زر رفض الطلب']]
      }[category];
      if (!fields) return interaction.reply({content:'الفئة غير معروفة.',ephemeral:true});
      const modal = new ModalBuilder().setCustomId('button_labels_modal_' + category).setTitle('تخصيص أزرار ' + ({tickets:'التذاكر وطلبات التفعيل',sectors:'القطاعات',applications:'التوظيف'}[category]));
      modal.addComponents(...fields.map(([key,label]) => row(new TextInputBuilder().setCustomId(key).setLabel(label).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setValue(client.ciaButtonLabel(key, BUTTON_LABEL_DEFAULTS[key])))));
      return interaction.showModal(modal);
    }

    if (interaction.isChatInputCommand() && interaction.commandName === 'add-money') {
      if (!isAdmin(interaction.member)) return interaction.reply({content:'ليس لديك صلاحية استخدام أمر إضافة الرصيد.',ephemeral:true});
      const selectedUser = interaction.options.getUser('member', true);
      if (selectedUser.bot) return interaction.reply({content:'لا يمكن إضافة رصيد لحساب بوت.',ephemeral:true});
      const target = await interaction.guild.members.fetch(selectedUser.id).catch(() => null);
      if (!target) return interaction.reply({content:'تعذر العثور على العضو داخل هذا السيرفر.',ephemeral:true});
      const options = [['1,000','1000'],['5,000','5000'],['10,000','10000'],['25,000','25000'],['50,000','50000'],['100,000','100000'],['250,000','250000'],['500,000','500000'],['1,000,000','1000000'],['2,500,000','2500000'],['5,000,000','5000000'],['10,000,000','10000000'],['25,000,000','25000000'],['50,000,000','50000000'],['75,000,000','75000000'],['100,000,000','100000000']];
      const menu = new StringSelectMenuBuilder().setCustomId('addmoney:' + interaction.user.id + ':' + target.id).setPlaceholder('اختر مبلغ الإضافة بالريال السعودي').addOptions(options.map(([label,value]) => ({label:label+' SAR',value})));
      return interaction.reply({ephemeral:true,embeds:[panelEmbed('إضافة رصيد بنكي','**العضو المستهدف:** <@'+target.id+'>\\nاختر المبلغ المطلوب إضافته. الحد الأعلى للعملية الواحدة **100,000,000 ريال سعودي (SAR)**.')],components:[row(menu)]});
    }
    if (interaction.isChatInputCommand() && ['rescues','properties','deeds'].includes(interaction.commandName)) {
      const command = interaction.commandName;
      const panels = {
        rescues: {
          title: 'لوحة الإنعاشات',
          description: 'قسم مستقل لطلبات الإنعاش واستلام الحالات وإنهائها ومراجعة الحالات المفتوحة.',
          rows: [
            row(button('world_rescue_request','طلب إنعاش',ButtonStyle.Danger,'🚑'),button('world_rescue_queue','طلبات الإنعاش',ButtonStyle.Primary,'📋'))
          ]
        },
        properties: {
          title: 'لوحة العقارات',
          description: 'إضافة العقارات واستعراض المعروض منها وإرسال طلبات الشراء. اعتماد البيع وإصدار الصك يتم بعد مراجعة الإدارة.',
          rows: [
            row(button('world_property_add','إضافة عقار',ButtonStyle.Success,'🏠'),button('world_property_list','سجل العقارات',ButtonStyle.Primary,'📚'),button('world_property_buy','طلب شراء',ButtonStyle.Secondary,'🛒'))
          ]
        },
        deeds: {
          title: 'لوحة الصكوك العقارية',
          description: 'قسم مستقل لعرض الصكوك العقارية السارية المسجلة باسمك. يصدر الصك عند اعتماد طلب شراء العقار من الإدارة.',
          rows: [
            row(button('world_my_deeds','عرض صكوكي',ButtonStyle.Primary,'📜'))
          ]
        }
      };
      const panel = panels[command];
      return interaction.reply({ephemeral:false,embeds:[panelEmbed(panel.title,panel.description)],components:panel.rows});
    }

    if (interaction.isChatInputCommand() && ['trips','personnel','requests','sectors','bank','transfer','budget','licenses','laws'].includes(interaction.commandName)) {
      const command = interaction.commandName;
      if (command === 'personnel' || command === 'requests') {
        return interaction.reply({ephemeral:false, ...groupedDashboardPayload(command)});
      }
      const key = ({trips:'trips', sectors:'sectors', bank:'bank', transfer:'bank', budget:'budget', licenses:'identity', laws:'laws'})[command];
      const titles = {trips:'الرحلات والتقارير', identity:'الهويات والبطاقات', tickets:'التذاكر', activation:'التفعيل', staff:'التوظيف والترقيات', sectors:'القطاعات', bank:command==='transfer'?'التحويلات المالية':'البنك والأرصدة', budget:'الميزانية', licenses:'الوثائق الرسمية', laws:'القوانين العامة وقوانين القطاعات'};
      const descriptions = {trips:'إدارة الرحلات الحالية وإنهاؤها وكتابة التقارير ومراجعة السجل وإعداد قنوات الرحلات.', identity:'إدارة الهويات والبطاقات وطلبات الإصدار والمراجعة.', tickets:'نشر لوحة التذاكر وفتح تذاكر الدعم وإدارتها.', activation:'نشر لوحة التفعيل ومراجعة طلبات الأعضاء.', staff:'استقبال طلبات الانضمام وتسجيل الموظفين وتعديل ملفاتهم وترقياتهم وإنهاء الخدمة.', sectors:'إضافة القطاعات واستعراضها.', bank:'عرض الأرصدة والتحويل والإضافة والخصم.', budget:'عرض الميزانية والإيداعات والمصروفات.', licenses:'إدارة الهوية والرخص والبطاقات الوظيفية وطلبات إصدارها ومراجعتها.', laws:'عرض القوانين العامة وقوانين القطاعات وإضافتها وتعديلها ونشرها.'};
      if (command === 'licenses') return interaction.reply({ephemeral:false, ...identityDashboardPayload()});
      let actionRows = directSectionActionRows(key);
      if (command === 'bank') {
        const actions = PUBLISH_ACTIONS.bank.actions.filter(([id]) => id !== 'bank_transfer_btn');
        actionRows = actions.map(([id,label]) => { const visual=ACTION_VISUALS[id]||['▪️',ButtonStyle.Secondary]; return button(id,label,visual[1],visual[0]); }).reduce((rows, item, index) => { if(index%5===0) rows.push([]); rows[rows.length-1].push(item); return rows; }, []).map(items => row(...items));
      }
      if (command === 'transfer') actionRows = [row(button('bank_transfer_btn','تحويل رصيد',ButtonStyle.Primary,'↗️'))];
      if (!actionRows.length) return interaction.reply({ephemeral:false,embeds:[panelEmbed(titles[key],descriptions[key])]});
      return interaction.reply({ephemeral:false,embeds:[panelEmbed('لوحة '+titles[key],descriptions[key])],components:actionRows});
    }

    if (interaction.isChatInputCommand() && interaction.commandName === 'cia') {
      if (!canOpenControlPanel(interaction.member)) {
        return interaction.reply({ content: 'لا تملك صلاحية فتح مركز التحكم. هذا الأمر مخصص لإدارة C.I.A.', ephemeral: true });
      }
      const menu = new StringSelectMenuBuilder()
        .setCustomId('cia_main_section_select')
        .setPlaceholder('اختر القسم الذي تريد فتحه')
        .addOptions(CONTROL_SECTIONS.map(section => ({
          label: section.label,
          value: section.key,
          description: section.description.slice(0, 100)
        })));
      const embed = panelEmbed('مركز القيادة والتحكم', '**C.I.A COMMAND CENTER**\nإدارة NIGHT CITY من لوحة واحدة.\nاضغط على القائمة الطويلة أدناه لعرض الأقسام والأوامر الفرعية.');
      menu.setPlaceholder('اضغط للمزيد... اختر القسم الذي تريد فتحه');
      return interaction.reply({ ephemeral:true, embeds:[embed], components:[row(menu)] });
    }

    if (interaction.isChatInputCommand() && ['server','channels','roles'].includes(interaction.commandName)) {
      if (!adminOnly(interaction)) return;
      const cmd=interaction.commandName, sub=interaction.options.getSubcommand(), guild=interaction.guild;
      if(cmd==='server' && sub==='create-structure'){
        const modal=new ModalBuilder().setCustomId('server_structure_modal').setTitle('إنشاء قسم وقنواته');
        modal.addComponents(
          row(new TextInputBuilder().setCustomId('category_name').setLabel('اسم القسم').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(90)),
          row(new TextInputBuilder().setCustomId('channel_names').setLabel('أسماء القنوات — كل قناة في سطر').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1800))
        );
        return interaction.showModal(modal);
      }
      if(cmd==='server' && sub==='delete-category'){
        const cat=interaction.options.getChannel('category',true), n=cat.name;
        await interaction.deferReply({ephemeral:true});
        await cat.delete('C.I.A admin category deletion'); logAction(interaction.user.id,'حذف قسم',n);
        return interaction.editReply({content:'تم حذف القسم **'+n+'**. القنوات التابعة تبقى في السيرفر خارج القسم.'});
      }
      if(cmd==='channels' && sub==='create'){
        const name=interaction.options.getString('name',true).trim(), type=interaction.options.getString('type',true), parent=interaction.options.getChannel('category');
        await interaction.deferReply({ephemeral:true});
        const ch=await guild.channels.create({name,type:type==='voice'?ChannelType.GuildVoice:ChannelType.GuildText,parent:parent?.id,reason:'C.I.A channel management'});
        logAction(interaction.user.id,'إنشاء قناة',name); return interaction.editReply({content:'تم إنشاء القناة '+ch});
      }
      if(cmd==='channels' && sub==='delete'){
        const ch=interaction.options.getChannel('channel',true), n=ch.name;
        await interaction.deferReply({ephemeral:true});
        await ch.delete('C.I.A admin channel deletion'); logAction(interaction.user.id,'حذف قناة',n);
        return interaction.editReply({content:'تم حذف القناة **#'+n+'**.'});
      }
      if(cmd==='roles' && sub==='create'){
        const name=interaction.options.getString('name',true).trim(), color=interaction.options.getString('color',true).trim();
        if(!/^#[0-9A-Fa-f]{6}$/.test(color)) return interaction.reply({content:'صيغة اللون غير صحيحة؛ مثال #C9A227.',ephemeral:true});
        await interaction.deferReply({ephemeral:true});
        const role=await guild.roles.create({name,color,reason:'C.I.A role management'}); logAction(interaction.user.id,'إنشاء رتبة',name+' '+color);
        return interaction.editReply({content:'تم إنشاء الرتبة **'+role.name+'** باللون '+color+'.'});
      }
      if(cmd==='roles' && sub==='delete'){
        const role=interaction.options.getRole('role',true);
        if(role.managed || role.id===guild.id) return interaction.reply({content:'لا يمكن حذف هذه الرتبة.',ephemeral:true});
        const n=role.name; await interaction.deferReply({ephemeral:true}); await role.delete('C.I.A admin role deletion'); logAction(interaction.user.id,'حذف رتبة',n);
        return interaction.editReply({content:'تم حذف الرتبة **'+n+'**.'});
      }
      if(cmd==='roles' && sub==='edit'){
        const role=interaction.options.getRole('role',true), name=interaction.options.getString('name',true).trim(), color=interaction.options.getString('color',true).trim();
        if(role.managed || !/^#[0-9A-Fa-f]{6}$/.test(color)) return interaction.reply({content:'تحقق من الرتبة واللون HEX.',ephemeral:true});
        await interaction.deferReply({ephemeral:true});
        await role.edit({name,color,reason:'C.I.A role management'}); logAction(interaction.user.id,'تعديل رتبة',name+' '+color);
        return interaction.editReply({content:'تم تحديث الرتبة **'+name+'** باللون '+color+'.'});
      }
      if(cmd==='roles' && (sub==='assign'||sub==='unassign')){
        await interaction.deferReply({ephemeral:true});
        const member=await guild.members.fetch(interaction.options.getUser('member',true).id);
        const role=interaction.options.getRole('role',true);
        if(role.managed || role.id===guild.id || !role.editable) return interaction.editReply({content:'لا يمكن للبوت إدارة هذه الرتبة بسبب نوعها أو ترتيبها.'});
        if(sub==='assign') await member.roles.add(role,'C.I.A role assignment');
        else await member.roles.remove(role,'C.I.A role removal');
        logAction(interaction.user.id,sub==='assign'?'إسناد رتبة':'سحب رتبة',member.id+' — '+role.name);
        return interaction.editReply({content:sub==='assign'?'تم إسناد رتبة **'+role.name+'** إلى '+member+'.':'تم سحب رتبة **'+role.name+'** من '+member+'.'});
      }
      if(cmd==='roles' && sub==='move'){
        const role=interaction.options.getRole('role',true), position=interaction.options.getInteger('position',true);
        if(role.managed || !role.editable) return interaction.reply({content:'لا يمكن تحريك هذه الرتبة. تحقق من صلاحيات البوت وترتيب رتبته.',ephemeral:true});
        await interaction.deferReply({ephemeral:true});
        await role.setPosition(position);
        logAction(interaction.user.id,'تغيير ترتيب رتبة',role.name+' — '+position);
        return interaction.editReply({content:'تم تحديث ترتيب الرتبة **'+role.name+'**.'});
      }
      if(cmd==='roles' && sub==='group'){
        const name=interaction.options.getString('name',true).trim(), color=interaction.options.getString('color',true).trim();
        const ids=[...new Set(interaction.options.getString('role_ids',true).split(/[ ,]+/).map(v=>v.replace(/[<@&>]/g,'').trim()).filter(Boolean))];
        if(!/^#[0-9A-Fa-f]{6}$/.test(color)) return interaction.reply({content:'صيغة اللون غير صحيحة.',ephemeral:true});
        if(ids.length<2 || ids.length>20 || ids.some(v=>! /^[0-9]{17,22}$/.test(v))) return interaction.reply({content:'أدخل معرّفات رتبتين على الأقل (حتى 20) مفصولة بفواصل.',ephemeral:true});
        const roles=ids.map(v=>guild.roles.cache.get(v));
        if(roles.some(r=>!r || r.managed || r.id===guild.id)) return interaction.reply({content:'تأكد من صحة جميع معرّفات الرتب.',ephemeral:true});
        await interaction.deferReply({ephemeral:true});
        for(const role of roles) await role.edit({color,reason:'C.I.A role group color'});
        db.roleGroups=db.roleGroups||[]; db.roleGroups.push({name,color,roleIds:ids,createdBy:interaction.user.id,createdAt:new Date().toISOString()});
        saveDb(); logAction(interaction.user.id,'إنشاء مجموعة رتب',name+' — '+roles.map(r=>r.name).join(', '));
        return interaction.editReply({content:'تم حفظ مجموعة **'+name+'** وتوحيد لون '+roles.length+' رتب إلى '+color+'. تظل كل رتبة مستقلة.'});
      }
    }

    if (interaction.isChatInputCommand() && ['staff','attendance','applications','logs','sectors','ranks','groups','budget','design','fleet','bank'].includes(interaction.commandName)) {
      const cmd=interaction.commandName, sub=interaction.options.getSubcommand();
      if(cmd==='staff'){
        if(!adminOnly(interaction)) return;
        if(sub==='list'){
          const entries=Object.entries(db.staff).slice(0,20);
          const body=entries.map(([id,v],i)=>(i+1)+'. <@'+id+'> — '+(v.characterName||'غير مسجل')+' — '+(v.rank||'بدون رتبة')).join(String.fromCharCode(10));
          return interaction.reply({ephemeral:true,embeds:[panelEmbed('قائمة الموظفين',body||'لا يوجد موظفون مسجلون.')]});
        }
        if(sub==='award'){
          const member=interaction.options.getUser('member',true), award=interaction.options.getString('award',true).trim(), record=db.staff[member.id];
          if(!record) return interaction.reply({content:'لا يوجد ملف وظيفي لهذا العضو. سجّله أولًا.',ephemeral:true});
          const awards=(record.awards||'').split(' | ').filter(Boolean); if(!awards.includes(award)) awards.push(award);
          record.awards=awards.join(' | '); saveDb(); logAction(interaction.user.id,'إضافة وسام',member.id+' — '+award);
          return interaction.reply({content:'تمت إضافة الوسام **'+award+'** إلى ملف '+member+'.',ephemeral:true});
        }
        const map={add:'staff_add_modal',edit:'staff_update_modal',view:'staff_view_modal',remove:'staff_remove_modal'};
        const modalId=map[sub], title={add:'تسجيل موظف جديد',edit:'تعديل ملف موظف',view:'عرض ملف موظف',remove:'إنهاء خدمة موظف'}[sub];
        const modal=new ModalBuilder().setCustomId(modalId).setTitle(title);
        if(sub==='add'||sub==='edit') modal.addComponents(
          row(new TextInputBuilder().setCustomId('member_id').setLabel('معرّف العضو في Discord').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(22)),
          row(new TextInputBuilder().setCustomId('character').setLabel('اسم الشخصية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50)),
          row(new TextInputBuilder().setCustomId('identity').setLabel('رقم الهوية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(30)),
          row(new TextInputBuilder().setCustomId('sector').setLabel('القطاع').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50)),
          row(new TextInputBuilder().setCustomId('rank').setLabel('الرتبة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50))
        );
        else modal.addComponents(row(new TextInputBuilder().setCustomId('member_id').setLabel('معرّف العضو في Discord').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(22)));
        return interaction.showModal(modal);
      }
      if(cmd==='attendance'){
        const userId=interaction.user.id;
        if(!db.staff[userId]) return interaction.reply({content:'تسجيل الحضور متاح للموظفين المسجلين فقط.',ephemeral:true});
        const a=db.attendance[userId]||{};
        if(sub==='in'){
          if(a.clockIn) return interaction.reply({content:'لديك تسجيل حضور مفتوح بالفعل.',ephemeral:true});
          db.attendance[userId]={...a,clockIn:Date.now()}; logAction(userId,'تسجيل حضور');
          return interaction.reply({content:'تم تسجيل حضورك.',ephemeral:true});
        }
        if(!a.clockIn) return interaction.reply({content:'لا يوجد تسجيل حضور مفتوح.',ephemeral:true});
        const seconds=Math.max(0,Math.floor((Date.now()-a.clockIn)/1000)); a.totalSeconds=(a.totalSeconds||0)+seconds; a.clockIn=null;
        db.staff[userId].totalSeconds=(db.staff[userId].totalSeconds||0)+seconds; db.attendance[userId]=a; saveDb(); logAction(userId,'تسجيل انصراف',seconds+' seconds');
        return interaction.reply({content:'تم تسجيل انصرافك. مدة هذه المباشرة: '+Math.floor(seconds/60)+' دقيقة.',ephemeral:true});
      }
      if(cmd==='applications'){
        if(sub==='apply'){
          const modal=new ModalBuilder().setCustomId('application_modal').setTitle('طلب انضمام إلى C.I.A');
          modal.addComponents(
            row(new TextInputBuilder().setCustomId('app_character').setLabel('اسم الشخصية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50)),
            row(new TextInputBuilder().setCustomId('app_age').setLabel('عمر الشخصية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(3)),
            row(new TextInputBuilder().setCustomId('app_reason').setLabel('سبب التقديم').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500))
          );
          return interaction.showModal(modal);
        }
        if(!adminOnly(interaction)) return;
        const pending=db.applications.filter(a=>a.status==='قيد المراجعة').slice(0,25);
        if(!pending.length) return interaction.reply({content:'لا توجد طلبات قيد المراجعة.',ephemeral:true});
        const menu=new StringSelectMenuBuilder().setCustomId('application_pick').setPlaceholder('اختر طلبًا لمراجعته').addOptions(pending.map(a=>({label:(a.character||'متقدم').slice(0,90),description:'طلب من '+a.userId,value:a.id})));
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('طلبات الانضمام','اختر الطلب المطلوب مراجعته.')],components:[row(menu)]});
      }
      if(cmd==='logs'){
        if(!adminOnly(interaction)) return;
        const lines=db.logs.slice(0,15).map(x=>'• <t:'+Math.floor(new Date(x.at).getTime()/1000)+':R> — <@'+x.userId+'> — **'+x.action+'** '+(x.detail||''));
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('آخر السجلات الإدارية',lines.join(String.fromCharCode(10))||'لا توجد سجلات بعد.')]});
      }
      if(cmd==='sectors'||cmd==='ranks'){
        if(sub==='list'){
          const list=cmd==='sectors'?db.sectors:db.ranks;
          const rankBody=(db.rankGroups||[]).map(g=>'**'+(g.roleName||('『 ✦ '+g.title+' ✦ 』'))+'**\n'+(g.ranks||[]).map(x=>'• '+(typeof x==='string'?x:x.name)).join('\n\n')).join('\n\n');
          return interaction.reply({ephemeral:true,embeds:[panelEmbed(cmd==='sectors'?'القطاعات':'الرتب',cmd==='sectors'?(list.map((x,i)=>(i+1)+'. '+x).join(String.fromCharCode(10))||'لا توجد عناصر مسجلة.'):(rankBody||list.map((x,i)=>(i+1)+'. '+x).join(String.fromCharCode(10))||'لا توجد عناصر مسجلة.'))]});
        }
        if(!adminOnly(interaction)) return;
        if(sub==='remove'){
          const name=interaction.options.getString('name',true).trim(), list=cmd==='sectors'?db.sectors:db.ranks;
          const index=list.findIndex(x=>x.toLowerCase()===name.toLowerCase());
          if(index<0) return interaction.reply({content:'لم يتم العثور على هذا الاسم.',ephemeral:true});
          list.splice(index,1); saveDb(); logAction(interaction.user.id,cmd==='sectors'?'حذف قطاع':'حذف رتبة',name);
          return interaction.reply({content:'تم حذف **'+name+'** من القائمة.',ephemeral:true});
        }
        const isSector=cmd==='sectors', modal=new ModalBuilder().setCustomId(isSector?'sector_add_modal':'rank_add_modal').setTitle(isSector?'إضافة قطاع':'إضافة رتب تحت عنوان');
        modal.addComponents(row(new TextInputBuilder().setCustomId('item_name').setLabel(isSector?'اسم القطاع الجديد':'أسماء الرتب — كل رتبة في سطر').setStyle(isSector?TextInputStyle.Short:TextInputStyle.Paragraph).setRequired(true).setMaxLength(isSector?60:1800)));
        return interaction.showModal(modal);
      }
      if(cmd==='groups'){
        if(sub==='delete'){
          if(!adminOnly(interaction)) return;
          const name=interaction.options.getString('name',true).trim(), index=(db.roleGroups||[]).findIndex(g=>g.name.toLowerCase()===name.toLowerCase());
          if(index<0) return interaction.reply({content:'لم يتم العثور على هذه المجموعة.',ephemeral:true});
          db.roleGroups.splice(index,1); saveDb(); logAction(interaction.user.id,'حذف مجموعة رتب',name);
          return interaction.reply({content:'تم حذف المجموعة **'+name+'** من سجل البوت. لم تتغير ألوان الرتب نفسها.',ephemeral:true});
        }
        const groups=db.roleGroups||[];
        const body=groups.map((g,i)=>(i+1)+'. **'+g.name+'** — '+g.color+'\n'+g.roleIds.map(id=>interaction.guild.roles.cache.get(id)?.name||'رتبة محذوفة').join('، ')).join(String.fromCharCode(10));
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('مجموعات الرتب',body||'لا توجد مجموعات محفوظة بعد.')]});
      }
      if(cmd==='fleet'){
        if(sub==='list'){
          const body=(db.fleet||[]).map((v,i)=>(i+1)+'. **'+v.name+'** — '+v.plate+' — '+(v.assignedTo?'<@'+v.assignedTo+'>':'متاحة')).join(String.fromCharCode(10));
          return interaction.reply({ephemeral:true,embeds:[panelEmbed('أسطول C.I.A',body||'لا توجد مركبات مسجلة.')]});
        }
        if(!adminOnly(interaction)) return;
        const plate=interaction.options.getString('plate');
        if(sub==='add'){
          const name=interaction.options.getString('name',true).trim(), p=interaction.options.getString('plate',true).trim();
          if(db.fleet.some(v=>v.plate.toLowerCase()===p.toLowerCase())) return interaction.reply({content:'رقم اللوحة مسجل مسبقًا.',ephemeral:true});
          db.fleet.push({name,plate:p,assignedTo:null,createdAt:new Date().toISOString()}); saveDb(); logAction(interaction.user.id,'إضافة مركبة للأسطول',name+' — '+p);
          return interaction.reply({content:'تمت إضافة **'+name+'** إلى الأسطول.',ephemeral:true});
        }
        const vehicle=db.fleet.find(v=>v.plate.toLowerCase()===plate.toLowerCase());
        if(!vehicle) return interaction.reply({content:'لم يتم العثور على رقم اللوحة.',ephemeral:true});
        if(sub==='assign'){
          const member=interaction.options.getUser('member',true);
          if(!db.staff[member.id]) return interaction.reply({content:'يجب تسجيل الموظف في ملفات C.I.A أولًا.',ephemeral:true});
          vehicle.assignedTo=member.id; vehicle.assignedAt=new Date().toISOString(); saveDb(); logAction(interaction.user.id,'تخصيص مركبة',plate+' — '+member.id);
          return interaction.reply({content:'تم تخصيص المركبة **'+vehicle.name+'** إلى '+member+'.',ephemeral:true});
        }
        vehicle.assignedTo=null; vehicle.assignedAt=null; saveDb(); logAction(interaction.user.id,'إرجاع مركبة',plate);
        return interaction.reply({content:'تم إرجاع المركبة إلى الأسطول.',ephemeral:true});
      }
      if(cmd==='bank'){
        db.bankAccounts=db.bankAccounts||{};
        const actor=interaction.user.id, own=db.bankAccounts[actor]||0;
        if(sub==='balance') return interaction.reply({ephemeral:true,embeds:[panelEmbed('الحساب الشخصي','**الرصيد:** '+own.toLocaleString('en-US')+' نقطة رول بلاي')]});
        if(sub==='transfer'){
          const recipient=interaction.options.getUser('member',true), amount=interaction.options.getInteger('amount',true);
          if(recipient.bot || recipient.id===actor) return interaction.reply({content:'اختر عضوًا آخر غير البوت.',ephemeral:true});
          if(amount>own) return interaction.reply({content:'رصيدك لا يكفي للتحويل.',ephemeral:true});
          db.bankAccounts[actor]=own-amount; db.bankAccounts[recipient.id]=(db.bankAccounts[recipient.id]||0)+amount;
          saveDb(); logAction(actor,'تحويل رصيد RP',amount+' إلى '+recipient.id);
          return interaction.reply({content:'تم تحويل '+amount.toLocaleString('en-US')+' نقطة رول بلاي إلى '+recipient+'.',ephemeral:true});
        }
        if(!adminOnly(interaction)) return;
        const member=interaction.options.getUser('member',true), amount=interaction.options.getInteger('amount',true), current=db.bankAccounts[member.id]||0;
        if(sub==='deduct' && amount>current) return interaction.reply({content:'رصيد العضو لا يكفي للخصم.',ephemeral:true});
        db.bankAccounts[member.id]=current+(sub==='add'?amount:-amount);
        saveDb(); logAction(actor,sub==='add'?'إضافة رصيد RP':'خصم رصيد RP',member.id+' — '+amount);
        return interaction.reply({content:'تم '+(sub==='add'?'إضافة':'خصم')+' '+amount.toLocaleString('en-US')+' نقطة رول بلاي. الرصيد الجديد: '+db.bankAccounts[member.id].toLocaleString('en-US')+'.',ephemeral:true});
      }
      if(cmd==='budget'){
        if(sub==='view') return interaction.reply({ephemeral:true,embeds:[panelEmbed('ميزانية القطاع','**الرصيد الحالي:** '+(db.budgetBalance||0).toLocaleString('en-US')+' نقطة رول بلاي')]});
        if(sub==='history'){
          if(!adminOnly(interaction)) return;
          const body=(db.budgetTransactions||[]).slice(0,15).map(t=>'• '+t.type+' '+t.amount.toLocaleString('en-US')+' — '+t.reason+' — <t:'+Math.floor(new Date(t.at).getTime()/1000)+':R>').join(String.fromCharCode(10));
          return interaction.reply({ephemeral:true,embeds:[panelEmbed('حركات الميزانية',body||'لا توجد حركات مسجلة.')]});
        }
        if(!adminOnly(interaction)) return;
        const amount=interaction.options.getInteger('amount',true), reason=interaction.options.getString('reason',true).trim();
        if(sub==='spend' && amount>(db.budgetBalance||0)) return interaction.reply({content:'الرصيد لا يكفي لإتمام هذا المصروف.',ephemeral:true});
        db.budgetBalance=(db.budgetBalance||0)+(sub==='add'?amount:-amount);
        db.budgetTransactions=db.budgetTransactions||[];
        db.budgetTransactions.unshift({type:sub==='add'?'إيداع':'مصروف',amount,reason,userId:interaction.user.id,at:new Date().toISOString()});
        db.budgetTransactions=db.budgetTransactions.slice(0,100); saveDb(); logAction(interaction.user.id,sub==='add'?'إضافة للميزانية':'صرف من الميزانية',amount+' — '+reason);
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('تم تحديث الميزانية','**الرصيد الجديد:** '+db.budgetBalance.toLocaleString('en-US')+' نقطة رول بلاي\n**العملية:** '+(sub==='add'?'إيداع':'مصروف')+' '+amount.toLocaleString('en-US')+'\n**السبب:** '+reason)]});
      }
      if(cmd==='design'){
        if(!adminOnly(interaction)) return;
        const image=sub==='image', modal=new ModalBuilder().setCustomId(image?'panel_image_modal':'panel_style_modal').setTitle(image?'تغيير صورة اللوحات':'ألوان اللوحات');
        if(image) modal.addComponents(row(new TextInputBuilder().setCustomId('image_url').setLabel('رابط صورة HTTPS أو اتركه فارغًا للحذف').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(400)));
        else modal.addComponents(row(new TextInputBuilder().setCustomId('panel_color').setLabel('لون HEX مثال #C9A227').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7)),row(new TextInputBuilder().setCustomId('glow_enabled').setLabel('التوهّج on أو off').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(3)));
        return interaction.showModal(modal);
      }
    }

    if (interaction.isChannelSelectMenu() && interaction.customId === 'announcement_channel_select') {
      if (!adminOnly(interaction)) return;
      const draft = pendingAnnouncements.get(interaction.user.id);
      if (!draft) return interaction.reply({content:'انتهت صلاحية التعميم. أعد إنشاءه.',ephemeral:true});
      const channel = interaction.guild.channels.cache.get(interaction.values[0]);
      if (!channel || ![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(channel.type)) {
        return interaction.reply({content:'اختر قناة نصية صالحة.',ephemeral:true});
      }
      await interaction.deferReply({ephemeral:true});
      await channel.send({embeds:[panelEmbed(draft.title,draft.body)]});
      pendingAnnouncements.delete(interaction.user.id);
      logAction(interaction.user.id,'نشر تعميم',draft.title+' — #'+channel.name);
      return interaction.editReply({content:'تم نشر التعميم **'+draft.title+'** في '+channel+'.'});
    }

    if (interaction.isChannelSelectMenu() && interaction.customId === 'cia_publish_channel') {
      if (!isAdmin(interaction.member)) return interaction.reply({ content: 'نشر لوحة التحكم مخصص للإدارة.', ephemeral: true });
      const target = interaction.guild.channels.cache.get(interaction.values[0]);
      if (!target || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(target.type)) {
        return interaction.reply({ content: 'القناة المختارة غير صالحة.', ephemeral: true });
      }
      const embed = panelEmbed('مركز التحكم الرئيسي', '**C.I.A COMMAND CENTER**\nجميع أوامر الوكالة مرتبة داخل أقسام مستقلة.\nاضغط **للمزيد** لعرض الأقسام والأوامر الفرعية.');
      const menu = new StringSelectMenuBuilder().setCustomId('cia_main_section_select')
        .setPlaceholder('اضغط للمزيد... اختر القسم الذي تريد فتحه')
        .addOptions(CONTROL_SECTIONS.map(section => ({ label:section.label, value:section.key, description:section.description.slice(0,100) })));
      await target.send({ embeds: [embed], components: [row(menu)] });
      logAction(interaction.user.id, 'نشر لوحة C.I.A', '#' + target.name);
      return interaction.reply({ content: 'تم إرسال لوحة التحكم في ' + target + '.', ephemeral: true });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'cia_main_section_select') {
      const key=interaction.values[0], section=CONTROL_SECTIONS.find(x=>x.key===key);
      if (!section) return interaction.reply({content:'القسم غير متاح.',ephemeral:true});
      return interaction.update(sectionDashboardPayload(key));
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'cia_category_select') {
      const key = interaction.values[0], selected = PUBLISH_ACTIONS[key];
      if (!selected) return interaction.reply({ content: 'القسم غير متاح.', ephemeral: true });
      const embed = panelEmbed('لوحة القسم  /  ' + selected.title, 'اختر الإجراء المطلوب. ستظهر نتيجة كل إجراء في رسالة خاصة بالإدارة أو العضو حسب الصلاحية.')
        .addFields({ name: '▰ عدد الإجراءات', value: String(selected.actions.length) + ' إجراء متاح', inline: true }, { name: '▰ مستوى الوصول', value: 'حسب صلاحيات الحساب', inline: true });
      return interaction.update({ embeds: [embed], components: sectionActionRows(key) });
    }

    if (interaction.isButton() && interaction.customId.startsWith('cia_open_section_')) {
      const key = interaction.customId.slice('cia_open_section_'.length), selected = PUBLISH_ACTIONS[key];
      if (!selected) return interaction.reply({ content: 'القسم غير متاح.', ephemeral: true });
      const embed = panelEmbed('لوحة القسم  /  ' + selected.title, 'اختر الإجراء المطلوب. ستظهر نتيجة كل إجراء في رسالة خاصة بالإدارة أو العضو حسب الصلاحية.')
        .addFields({ name: '▰ عدد الإجراءات', value: String(selected.actions.length) + ' إجراء متاح', inline: true }, { name: '▰ مستوى الوصول', value: 'حسب صلاحيات الحساب', inline: true });
      return interaction.update({ embeds: [embed], components: sectionActionRows(key) });
    }

    if (interaction.isButton() && interaction.customId.startsWith('cia_section_back_')) {
      const menu=new StringSelectMenuBuilder().setCustomId('cia_main_section_select').setPlaceholder('اختر القسم')
        .addOptions(CONTROL_SECTIONS.map(section=>({label:section.label,value:section.key})));
      return interaction.update({embeds:[panelEmbed('مركز القيادة والتحكم','اختر أحد الأقسام من القائمة المنسدلة.')],components:[row(menu)]});
    }

    if (interaction.isButton() && interaction.customId === 'cia_more') {
      const menu=new StringSelectMenuBuilder().setCustomId('cia_main_section_select').setPlaceholder('اختر القسم الذي تريد فتحه')
        .addOptions(CONTROL_SECTIONS.map(section=>({label:section.label,value:section.key,description:section.description.slice(0,100)})));
      return interaction.update({embeds:[panelEmbed('مركز التحكم — الأقسام','اختر القسم من القائمة المنسدلة.')],components:[row(menu)]});
    }

    if (interaction.isButton() && interaction.customId.startsWith('cia_category_')) {
      const key=interaction.customId.slice('cia_category_'.length);
      const section=CONTROL_SECTIONS.find(x=>x.key===key);
      if (!section) return interaction.reply({content:'القسم غير متاح.',ephemeral:true});
      return interaction.update(sectionDashboardPayload(key));
    }

    if (interaction.isButton() && interaction.customId === 'cia_publish_setup') {
      if (!adminOnly(interaction)) return;
      const menu = new StringSelectMenuBuilder()
        .setCustomId('cia_publish_setup_category')
        .setPlaceholder('اختر القسم الذي تريد تحديد قناته')
        .addOptions(PUBLISH_SECTIONS.map(section => ({ label: section.label, value: section.key })));
      return interaction.reply({ ephemeral: true, embeds: [panelEmbed('تحديد قنوات النشر', 'حدد قناة مستقلة لكل قسم. هذه الخطوة تُنفذ مرة واحدة، وبعدها يكفي الضغط على **نشر جميع الأقسام**.')], components: [row(menu)] });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'cia_publish_setup_category') {
      if (!adminOnly(interaction)) return;
      const key = interaction.values[0];
      const section = PUBLISH_SECTIONS.find(item => item.key === key);
      if (!section) return interaction.reply({ content: 'القسم غير معروف.', ephemeral: true });
      const picker = new ChannelSelectMenuBuilder()
        .setCustomId('cia_publish_setup_channel_' + key)
        .setPlaceholder('اختر قناة ديسكورد لقسم ' + section.label)
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setMinValues(1).setMaxValues(1);
      return interaction.reply({ ephemeral: true, embeds: [panelEmbed('قناة ' + section.label, 'اختر القناة التي ستُنشر فيها أوامر هذا القسم.')], components: [row(picker)] });
    }

    if (interaction.isChannelSelectMenu() && interaction.customId.startsWith('cia_publish_setup_channel_')) {
      if (!adminOnly(interaction)) return;
      const key = interaction.customId.slice('cia_publish_setup_channel_'.length);
      const section = PUBLISH_SECTIONS.find(item => item.key === key);
      const channel = interaction.guild.channels.cache.get(interaction.values[0]);
      if (!section || !channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
        return interaction.reply({ content: 'القسم أو القناة المحددة غير صالحة.', ephemeral: true });
      }
      db.settings.publishChannels = db.settings.publishChannels || {};
      db.settings.publishMessages = db.settings.publishMessages || {};
      await interaction.deferReply({ephemeral:true});
      let publishedMessage = null;
      const previous = db.settings.publishMessages[key];
      if (previous && previous.channelId === channel.id) {
        try { publishedMessage = await channel.messages.fetch(previous.messageId); } catch {}
      }
      if (publishedMessage) {
        await publishedMessage.edit(sectionLandingPayload(key));
      } else {
        publishedMessage = await channel.send(sectionLandingPayload(key));
        // Keep the previous published message; never delete it when changing channels.
      }
      db.settings.publishChannels[key] = channel.id;
      db.settings.publishMessages[key] = { channelId: channel.id, messageId: publishedMessage.id };
      saveDb();
      logAction(interaction.user.id, 'نشر أو تحديث قسم', section.label + ' — #' + channel.name);
      return interaction.reply({ content: 'تم نشر قسم **' + section.label + '** في القناة ' + channel + '، وتم حفظ الرسالة لتحديثها لاحقاً دون تكرار.', ephemeral: true });
    }

    if (interaction.isButton() && interaction.customId === 'cia_publish_all') {
      if (!adminOnly(interaction)) return;
      const mappings = db.settings.publishChannels || {};
      const missing = PUBLISH_SECTIONS.filter(section => !mappings[section.key] || !interaction.guild.channels.cache.has(mappings[section.key]));
      if (missing.length) {
        return interaction.reply({ ephemeral: true, content: 'لم يكتمل تحديد قنوات النشر. الأقسام التي تحتاج قناة:\n' + missing.map(section => '• ' + section.label).join('\n') + '\n\nاضغط **تحديد قنوات الأقسام** واربط كل قسم بقناته.' });
      }
      await interaction.deferReply({ ephemeral: true });
      const published = [], failed = [];
      db.settings.publishMessages = db.settings.publishMessages || {};
      for (const section of PUBLISH_SECTIONS) {
        try {
          const channel = interaction.guild.channels.cache.get(mappings[section.key]);
          const payload = sectionLandingPayload(section.key);
          const previous = db.settings.publishMessages[section.key];
          let message = null;
          if (previous && previous.channelId === channel.id) {
            try { message = await channel.messages.fetch(previous.messageId); } catch {}
          }
          if (message) {
            await message.edit(payload);
          } else {
            message = await channel.send(payload);
          }
          db.settings.publishMessages[section.key] = { channelId: channel.id, messageId: message.id };
          published.push(section.label);
        } catch (error) {
          console.error('Section publish failed (' + section.key + '):', error);
          failed.push(section.label);
        }
      }
      saveDb();
      logAction(interaction.user.id, 'نشر أقسام C.I.A', 'نجح: ' + published.length + ' — تعذر: ' + failed.length);
      return interaction.editReply({
        content: 'انتهى النشر.\nتم نشر أو تحديث **' + published.length + '** قسمًا دون تكرار الرسائل السابقة.' +
          (failed.length ? '\nتعذر نشر: ' + failed.join('، ') : '') +
          '\n\n' + (published.length ? 'الأقسام: ' + published.join('، ') : '')
      });
    }

    if (interaction.isButton() && interaction.customId.startsWith('cia_publish_action_')) {
      if (!adminOnly(interaction)) return interaction.reply({ content: 'نشر الأوامر مخصص للإدارة.', ephemeral: true });
      const selected = interaction.customId.slice('cia_publish_action_'.length);
      const splitAt = selected.indexOf('_');
      const sectionKey = splitAt > 0 ? selected.slice(0, splitAt) : '';
      const actionId = splitAt > 0 ? selected.slice(splitAt + 1) : '';
      const section = PUBLISH_ACTIONS[sectionKey];
      const action = section?.actions.find(item => item[0] === actionId);
      if (!action) return interaction.reply({ content: 'هذا الأمر غير موجود في قائمة النشر.', ephemeral: true });
      const picker = new ChannelSelectMenuBuilder()
        .setCustomId('cia_publish_action_channel_' + sectionKey + '_' + actionId)
        .setPlaceholder('اختر القناة التي سينشر فيها: ' + action[1])
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setMinValues(1).setMaxValues(1);
      return interaction.reply({
        ephemeral: true,
        embeds: [panelEmbed('اختيار قناة النشر', 'الأمر: **' + action[1] + '**\nالقسم: **' + section.title + '**\nاختر القناة التي تريد نشر إمبد هذا الأمر فيها.')],
        components: [row(picker)]
      });
    }

    if (interaction.isChannelSelectMenu() && interaction.customId.startsWith('cia_publish_action_channel_')) {
      if (!adminOnly(interaction)) return interaction.reply({ content: 'نشر الأوامر مخصص للإدارة.', ephemeral: true });
      const selected = interaction.customId.slice('cia_publish_action_channel_'.length);
      const sectionKey = Object.keys(PUBLISH_ACTIONS).sort((a,b) => b.length-a.length).find(key => selected.startsWith(key + '_')) || '';
      const actionId = sectionKey ? selected.slice(sectionKey.length + 1) : '';
      const section = PUBLISH_ACTIONS[sectionKey];
      const action = section?.actions.find(item => item[0] === actionId);
      const channel = interaction.guild.channels.cache.get(interaction.values[0]);
      if (!action || !channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
        return interaction.reply({ content: 'الأمر أو القناة المحددة غير صالحة.', ephemeral: true });
      }
      await interaction.deferReply({ephemeral:true});
      db.settings.publishActionMessages = db.settings.publishActionMessages || {};
      const previous = db.settings.publishActionMessages[actionId];
      let message = null;
      if (previous && previous.channelId === channel.id) {
        try { message = await channel.messages.fetch(previous.messageId); } catch {}
      }
      const visual = ACTION_VISUALS[actionId] || ['▪️', ButtonStyle.Secondary];
      const payload = {
        embeds: [panelEmbed(action[1], 'هذه لوحة مستقلة لأمر **' + action[1] + '** ضمن قسم **' + section.title + '**.\nاضغط الزر بالأسفل لبدء الإجراء. صلاحيات الإدارة تُطبق تلقائياً على الأوامر الإدارية.')],
        components: [row(button(actionId, action[1], visual[1], visual[0]))]
      };
      if (message) {
        await message.edit(payload);
      } else {
        message = await channel.send(payload);
        if (previous && previous.channelId !== channel.id) {
          const oldChannel = interaction.guild.channels.cache.get(previous.channelId);
          if (oldChannel) {
            /* Previous published message is retained; no automatic deletion. */
          }
        }
      }
      db.settings.publishActionMessages[actionId] = { channelId: channel.id, messageId: message.id };
      db.settings.publishChannels = db.settings.publishChannels || {};
      db.settings.publishChannels[actionId] = channel.id;
      saveDb();
      logAction(interaction.user.id, 'نشر أو تحديث أمر مستقل', action[1] + ' — #' + channel.name);
      return interaction.editReply({ content: 'تم نشر إمبد **' + action[1] + '** في ' + channel + '. ويمكن تحديثه لاحقاً دون تكرار.' });
    }

    if (interaction.isButton() || (interaction.isStringSelectMenu() && interaction.customId === 'cia_action_select')) {
      const id = interaction.isButton() ? interaction.customId : interaction.values[0];
      if (id === 'world_more_services') {
        return interaction.reply({
          ephemeral: true,
          embeds: [panelEmbed('المزيد من الخدمات', 'الخدمات الإضافية للمركز المدني والعمليات المساندة.')],
          components: [
            row(button('world_property_list', 'عرض الممتلكات'), button('world_property_buy', 'شراء ملكية'), button('world_rescue_queue', 'طلبات الإنعاش')),
            row(button('world_publish', 'نشر لوحة الخدمات', ButtonStyle.Primary), button('cia_section_back_services', 'العودة إلى الخدمات'))
          ]
        });
      }
      if (id === 'cia_publish_panel') {
        if (!adminOnly(interaction)) return;
        const picker = new ChannelSelectMenuBuilder().setCustomId('cia_publish_channel').setPlaceholder('اختر قناة نشر لوحة C.I.A').setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1);
        return interaction.reply({ ephemeral: true, embeds: [panelEmbed('نشر لوحة C.I.A', 'اختر القناة التي تريد نشر لوحة التحكم فيها.')], components: [row(picker)] });
      }
      if (id === 'rank_header_color') {
        if (!adminOnly(interaction)) return;
        const modal = new ModalBuilder().setCustomId('rank_header_color_modal').setTitle('لون العناوين الرئيسية');
        modal.addComponents(row(new TextInputBuilder().setCustomId('header_color').setLabel('لون HEX مثال #D6A642').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7).setValue(db.settings.rankHeaderColor || '#D6A642')));
        return interaction.showModal(modal);
      }
      if (id === 'server_full_setup' || id === 'server_full_setup_confirm') {
        return interaction.reply({ content: 'تم إيقاف خيار إعادة البناء القديم؛ لا يمكنه حذف قنوات السيرفر. استخدم أدوات إنشاء الأقسام والقنوات بشكل منفصل.', ephemeral: true });
      }
      if (id === 'server_full_setup_cancel') {
        return interaction.update({ content: 'تم الإلغاء. لم يتم تغيير أي قناة.', embeds: [], components: [] });
      }
      if (id === 'trip_finish') return; // Handled by cia-trips.js
      if (id === 'gang_manage') {
        if (!adminOnly(interaction)) return;
        const modal = new ModalBuilder().setCustomId('gang_manage_modal').setTitle('🏴 إدارة العصابات');
        modal.addComponents(row(new TextInputBuilder().setCustomId('gang_names').setLabel('اسم كل عصابة في سطر (احذف السطر لحذفها)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(900).setValue((db.gangs || []).join('\n'))));
        return interaction.showModal(modal);
      }
      if (id === 'cia_test_mode') {
        return interaction.reply({ ephemeral: true, embeds: [panelEmbed('وضع تجربة الأوامر', 'هذا الوضع للمعاينة فقط. اختر قسمًا لترى أسماء أوامره وما يظهر عند فتحها. لن يتم إنشاء أو حذف أو تعديل أي شيء.')], components: [
          row(button('test_staff', 'الموظفون'), button('test_org', 'القطاعات والرتب')),
          row(button('test_attendance', 'الحضور والانصراف'), button('test_applications', 'طلبات الانضمام')),
          row(button('test_finance', 'البنك والميزانية'), button('test_fleet', 'الأسطول')),
          row(button('test_server', 'إدارة السيرفر'), button('test_design', 'التصميم')),
          row(button('test_logs', 'السجلات'), button('test_services', 'خدمات الأعضاء'))
        ]});
      }
      const testPreviews = {
        test_staff: ['معاينة: الموظفون', '• تسجيل موظف — نموذج بيانات العضو والهوية والقطاع والرتبة.\n• عرض ملف — عرض بيانات الموظف وساعات خدمته.\n• تعديل / ترقية — تحديث القطاع أو الرتبة.\n• إنهاء خدمة — معاينة إجراء إنهاء الخدمة.'],
        test_org: ['معاينة: القطاعات والرتب', '• عرض القطاعات والرتب الحالية.\n• إضافة قطاع أو رتبة.\n• إنشاء قناة أو رتبة Discord.\n• تعديل رتبة Discord.\n• جمع عدة رتب وتوحيد لونها.\n• تخصيص صورة اللوحات وألوانها.'],
        test_attendance: ['معاينة: الحضور والانصراف', '• تسجيل حضور — تأكيد بداية الدوام.\n• تسجيل انصراف — عرض مدة الدوام.'],
        test_applications: ['معاينة: طلبات الانضمام', '• تقديم طلب — نموذج الاسم والعمر والسبب.\n• مراجعة الطلبات — عرض الطلبات وقبولها أو رفضها.'],
        test_finance: ['معاينة: البنك والميزانية', '• رصيدي — عرض الرصيد.\n• تحويل — نموذج المستلم والمبلغ.\n• إضافة الرصيد عبر الأمر -add-money مع تحديد العضو والمبلغ (حتى 5,000,000).\n• خصم الرصيد من لوحة البنك.\n• عرض الميزانية أو تسجيل إيداع ومصروف.'],
        test_fleet: ['معاينة: الأسطول', '• عرض قائمة المركبات وحالتها.\n• إضافة مركبة — نموذج اسم المركبة ورقم اللوحة.'],
        test_server: ['معاينة: إدارة السيرفر', '• إنشاء قسم مع عدة قنوات.\n• إنشاء قناة منفردة.\n• إدارة رتب Discord من قسم القطاعات والرتب.'],
        test_design: ['معاينة: التصميم', '• تغيير صورة اللوحات.\n• تغيير لون اللوحات.\n• تشغيل أو إيقاف الزخرفة اللامعة في العناوين.'],
        test_logs: ['معاينة: السجلات', '• عرض آخر العمليات الإدارية المسجلة.'],
        test_services: ['معاينة: خدمات الأعضاء', '• التذاكر — نشر لوحة، فتح قناة خاصة، استلام، تحويل، وإغلاق.\n• التفعيل — استقبال الطلبات ومراجعتها وقبولها أو رفضها.\n• الهويات — إنشاء الهوية وعرضها، بحد أقصى 4 هويات للعضو.\n• الاستدعاءات — إرسال استدعاء خاص وتسجيله.\n• الترحيب — اختيار قناة رسالة الترحيب التلقائية.']
      };
      if (testPreviews[id]) {
        const [title, body] = testPreviews[id];
        return interaction.reply({ ephemeral: true, embeds: [panelEmbed(title, body + '\n\n**وضع تجربة:** معاينة وصفية فقط؛ لم يتم تنفيذ أي أمر أو تغيير بيانات.')], components: [row(button('cia_test_mode', 'رجوع إلى أقسام التجربة', ButtonStyle.Secondary))] });
      }
      if (id === 'attendance_menu') return interaction.reply({ephemeral:true,embeds:[panelEmbed('الحضور والانصراف','سجّل بداية ونهاية دوامك من هنا.')],components:[row(button('attendance_in_btn','تسجيل حضور',ButtonStyle.Success),button('attendance_out_btn','تسجيل انصراف',ButtonStyle.Danger))]});
      if (id === 'applications_menu') return interaction.reply({ephemeral:true,embeds:[panelEmbed('طلبات الانضمام','يمكن للأعضاء تقديم طلب، ويمكن للإدارة مراجعة الطلبات.')],components:[row(button('applications_apply_btn','تقديم طلب',ButtonStyle.Success),button('applications_view','مراجعة الطلبات',ButtonStyle.Primary))]});
      if (id === 'finance_menu') {
        const bank=db.bankAccounts?.[interaction.user.id]||0;
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('البنك والميزانية','**رصيدك:** '+bank.toLocaleString('en-US')+' نقطة رول بلاي\n**نظام الرواتب:** ميزانيات مستقلة لكل قطاع وعصابة')],components:[
          row(button('bank_balance_btn','رصيدي'),button('bank_transfer_btn','تحويل',ButtonStyle.Primary),button('bank_deduct_btn','خصم رصيد',ButtonStyle.Danger)),
          row(button('payroll_open_btn','الرواتب وميزانيات القطاعات',ButtonStyle.Primary))
        ]});
      }
      if (id === 'role_color_existing') {
        if (!adminOnly(interaction)) return;
        const menu = new RoleSelectMenuBuilder().setCustomId('role_color_existing_pick').setPlaceholder('اختر رتبة موجودة لتغيير لونها').setMinValues(1).setMaxValues(1);
        return interaction.reply({ ephemeral: true, embeds: [panelEmbed('تلوين الرتب الموجودة', 'اختر رتبة موجودة في السيرفر. لن يتم إنشاء رتبة جديدة أو تغيير اسمها.')], components: [row(menu)] });
      }
      if (id === 'rank_group_color') {
        if (!adminOnly(interaction)) return;
        const groups = db.rankGroups || [];
        if (!groups.length) return interaction.reply({ content: 'لا توجد عناوين رتب محفوظة. أنشئ العناوين والرتب أولًا.', ephemeral: true });
        const menu = new StringSelectMenuBuilder().setCustomId('rank_group_color_title_pick').setPlaceholder('اختر عنوان الرتب المراد تغيير لونها').addOptions(groups.slice(0,25).map((g,i)=>({ label:String(g.title).slice(0,100), value:String(i), description:'تغيير لون الرتب التابعة لهذا العنوان' })));
        return interaction.reply({ ephemeral:true, embeds:[panelEmbed('تغيير لون مجموعة رتب', 'اختر العنوان الرئيسي. سيُغيّر البوت لون جميع الرتب الموجودة تحته فقط، ولن يغيّر لون العنوان نفسه أو أسماء الرتب.')], components:[row(menu)] });
      }
      if (id === 'roles_configure') {
        if (!adminOnly(interaction)) return;
        const menu = new RoleSelectMenuBuilder().setCustomId('roles_configure_pick').setPlaceholder('اختر رتبة لتعديل صلاحياتها وظهورها').setMinValues(1).setMaxValues(1);
        return interaction.reply({ ephemeral: true, embeds: [panelEmbed('إعداد الرتبة', 'اختر رتبة واحدة، ثم حدد الصلاحيات والقنوات التي تظهر فيها.')], components: [row(menu)] });
      }
      if (id === 'rank_publish_setup') {
        if (!adminOnly(interaction)) return;
        const groups = db.rankGroups || [];
        if (!groups.length) return interaction.reply({content:'لا توجد عناوين رتب. أنشئ العناوين والرتب أولًا.',ephemeral:true});
        const menu = new StringSelectMenuBuilder().setCustomId('rank_publish_group_pick').setPlaceholder('اختر عنوان الرتب الذي تريد نشره').addOptions(groups.slice(0,25).map((g,i)=>({label:String(g.title).slice(0,100),value:String(i),description:'اختيار قناة مستقلة لهذا العنوان'})));
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('نشر الرتب حسب العنوان','اختر عنوان الرتب، ثم حدد قناة Discord التي سيظهر فيها هذا العنوان ورتبه فقط.')],components:[row(menu)]});
      }
      if (id === 'server_menu') {
        if (!adminOnly(interaction)) return;
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('إدارة سيرفر Discord','كل إدارة السيرفر من هنا: إنشاء الرتب وتعديلها وتجميع ألوانها، ضبط صلاحياتها، وإنشاء الأقسام والقنوات.')],components:[row(button('rank_group_add','🏷️ إضافة عنوان رئيسي',ButtonStyle.Primary),button('discord_role_create','➕ إنشاء رتب جديدة',ButtonStyle.Success),button('rank_group_assign_existing','📚 اختيار رتب موجودة للعنوان',ButtonStyle.Secondary)),
          row(button('rank_groups_create_all','🚀 إنشاء مجموعات الرتب الجاهزة',ButtonStyle.Success)),row(button('role_edit','✏️ تعديل رتبة',ButtonStyle.Secondary),button('role_group','🎨 تجميع ألوان الرتب',ButtonStyle.Primary)),row(button('rank_group_delete','🗑️ حذف مجموعة رتب',ButtonStyle.Danger),button('rank_group_color','🌈 لون مجموعة',ButtonStyle.Secondary),button('role_color_existing','تلوين رتبة موجودة',ButtonStyle.Secondary)),row(button('roles_configure','🔐 صلاحيات وظهور الرتب',ButtonStyle.Primary),button('rank_publish_setup','📢 تحديد قناة نشر الرتب',ButtonStyle.Success),button('server_structure_btn','🗂️ إنشاء قسم وقنواته',ButtonStyle.Secondary),button('channel_create','➕ إنشاء قناة',ButtonStyle.Primary),button('rank_header_color','🎨 لون عناوين الرتب',ButtonStyle.Secondary))]});
      }
      if (id === 'design_menu') {
        if (!adminOnly(interaction)) return;
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('تخصيص التصميم','تغيير صورة اللوحات ولونها والزخرفة.')],components:[row(button('panel_image','تغيير الصورة'),button('panel_style','الألوان والزخرفة'))]});
      }
      if (id === 'fleet_menu') {
        const body=(db.fleet||[]).map((v,i)=>(i+1)+'. **'+v.name+'** — '+v.plate+' — '+(v.assignedTo?'<@'+v.assignedTo+'>':'متاحة')).join('\n');
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('أسطول C.I.A',body||'لا توجد مركبات مسجلة.')],components:[row(button('fleet_list_btn','تحديث القائمة'),button('fleet_add_btn','إضافة مركبة',ButtonStyle.Success))]});
      }
      if (id === 'attendance_in_btn' || id === 'attendance_out_btn') {
        const userId=interaction.user.id;
        if(!db.staff[userId]) return interaction.reply({content:'تسجيل الحضور متاح للموظفين المسجلين فقط.',ephemeral:true});
        const a=db.attendance[userId]||{};
        if(id==='attendance_in_btn'){
          if(a.clockIn) return interaction.reply({content:'لديك تسجيل حضور مفتوح بالفعل.',ephemeral:true});
          db.attendance[userId]={...a,clockIn:Date.now()}; logAction(userId,'تسجيل حضور');
          return interaction.reply({content:'تم تسجيل حضورك.',ephemeral:true});
        }
        if(!a.clockIn) return interaction.reply({content:'لا يوجد تسجيل حضور مفتوح.',ephemeral:true});
        const seconds=Math.max(0,Math.floor((Date.now()-a.clockIn)/1000)); a.totalSeconds=(a.totalSeconds||0)+seconds; a.clockIn=null;
        db.staff[userId].totalSeconds=(db.staff[userId].totalSeconds||0)+seconds; db.attendance[userId]=a; saveDb(); logAction(userId,'تسجيل انصراف',seconds+' seconds');
        return interaction.reply({content:'تم تسجيل انصرافك. مدة هذه المباشرة: '+Math.floor(seconds/60)+' دقيقة.',ephemeral:true});
      }
      if (id === 'applications_apply_btn') {
        const modal=new ModalBuilder().setCustomId('application_modal').setTitle('طلب انضمام إلى C.I.A');
        modal.addComponents(row(new TextInputBuilder().setCustomId('app_character').setLabel('اسم الشخصية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(50)),row(new TextInputBuilder().setCustomId('app_age').setLabel('عمر الشخصية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(3)),row(new TextInputBuilder().setCustomId('app_reason').setLabel('سبب التقديم').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500)));
        return interaction.showModal(modal);
      }
      if (id === 'bank_balance_btn') {
        const balance=db.bankAccounts?.[interaction.user.id]||0;
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('حساب البنك','**الرصيد:** '+balance.toLocaleString('en-US')+' نقطة رول بلاي')]});
      }
      if (['bank_transfer_btn','bank_add_btn','bank_deduct_btn','budget_add_btn','budget_spend_btn'].includes(id)) {
        const isBudget=id.startsWith('budget_'), modal=new ModalBuilder().setCustomId('finance_modal_'+id).setTitle(isBudget?'عملية ميزانية':'عملية بنكية');
        if(!isBudget) modal.addComponents(row(new TextInputBuilder().setCustomId('target_id').setLabel('معرّف العضو المستهدف').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(22)));
        modal.addComponents(row(new TextInputBuilder().setCustomId('amount').setLabel('المبلغ').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12)));
        if(isBudget) modal.addComponents(row(new TextInputBuilder().setCustomId('reason').setLabel('سبب العملية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)));
        return interaction.showModal(modal);
      }
      if (id === 'budget_view_btn') return interaction.reply({ephemeral:true,embeds:[panelEmbed('ميزانية C.I.A','**الرصيد الحالي:** '+(db.budgetBalance||0).toLocaleString('en-US')+' نقطة رول بلاي')]});
      if (id === 'fleet_list_btn') {
        const body=(db.fleet||[]).map((v,i)=>(i+1)+'. **'+v.name+'** — '+v.plate+' — '+(v.assignedTo?'<@'+v.assignedTo+'>':'متاحة')).join('\n');
        return interaction.update({embeds:[panelEmbed('أسطول C.I.A',body||'لا توجد مركبات مسجلة.')],components:[row(button('fleet_list_btn','تحديث القائمة'),button('fleet_add_btn','إضافة مركبة',ButtonStyle.Success))]});
      }
      if (id === 'fleet_add_btn') {
        if(!adminOnly(interaction)) return;
        const modal=new ModalBuilder().setCustomId('fleet_add_modal').setTitle('إضافة مركبة');
        modal.addComponents(row(new TextInputBuilder().setCustomId('vehicle_name').setLabel('اسم المركبة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60)),row(new TextInputBuilder().setCustomId('vehicle_plate').setLabel('رقم اللوحة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20)));
        return interaction.showModal(modal);
      }
      if (id === 'server_structure_btn') {
        if(!adminOnly(interaction)) return;
        const modal=new ModalBuilder().setCustomId('server_structure_modal').setTitle('إنشاء قسم وقنواته');
        modal.addComponents(row(new TextInputBuilder().setCustomId('category_name').setLabel('اسم القسم').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(90)),row(new TextInputBuilder().setCustomId('channel_names').setLabel('أسماء القنوات — كل قناة في سطر').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1800)));
        return interaction.showModal(modal);
      }
      if (id === 'staff_menu') {
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('إدارة الموظفين', 'إدارة ملفات أعضاء القطاع.')], components: [
          row(button('staff_add', 'تسجيل موظف', ButtonStyle.Success), button('staff_view', 'عرض ملف', ButtonStyle.Primary)),
          row(button('staff_update', 'تعديل / ترقية', ButtonStyle.Secondary), button('staff_remove', 'إنهاء خدمة', ButtonStyle.Danger))
        ] });
      }
      if (id === 'org_menu') {
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('الهيكل الإداري', '**القطاعات:**\n' + db.sectors.map(x => '• ' + x).join('\n') + '\n\n' + ((db.rankGroups||[]).map(g => '**' + (g.roleName || ('『 ✦ ' + g.title + ' ✦ 』')) + '**\n' + (g.ranks||[]).map(x => '• ' + (typeof x === 'string' ? x : x.name)).join('\n')).join('\n\n') || '**الرتب:**\n' + db.ranks.map(x => '• ' + x).join('\n')))], components: [
          row(button('channel_create', '➕ إنشاء قناة', ButtonStyle.Primary)),
          row(button('panel_image', '🖼️ تغيير الصور', ButtonStyle.Secondary), button('panel_style', '🎨 ألوان اللوحات', ButtonStyle.Secondary)),
          row(button('org_refresh', '🔄 تحديث القائمة', ButtonStyle.Secondary))
        ] });
      }
      if (id === 'org_refresh') {
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('الهيكل الإداري', '**القطاعات:**\n' + db.sectors.map(x => '• ' + x).join('\n') + '\n\n' + ((db.rankGroups||[]).map(g => '**' + g.title + '**\n' + (g.ranks||[]).map(x => '• ' + x).join('\n')).join('\n\n') || '**الرتب:**\n' + db.ranks.map(x => '• ' + x).join('\n')))] });
      }
      if (id === 'rank_groups_create_all') {
        if (!adminOnly(interaction)) return;
        const guild = interaction.guild;
        const allNames = PRESET_RANK_GROUPS.flatMap(g => g.ranks);
        await interaction.deferReply({ ephemeral: true });
        let headersCreated = 0, ranksCreated = 0, alreadyPresent = 0;
        const serverRoles = new Map(guild.roles.cache.map(role => [role.name.toLocaleLowerCase('ar'), role]));
        db.rankGroups = db.rankGroups || [];
        db.ranks = db.ranks || [];
        for (const preset of PRESET_RANK_GROUPS) {
          let group = db.rankGroups.find(item => item.title.toLocaleLowerCase('ar') === preset.title.toLocaleLowerCase('ar'));
          if (!group) {
            group = { title: preset.title, ranks: [] };
            db.rankGroups.push(group);
          }
          let header = group.roleId ? guild.roles.cache.get(group.roleId) : null;
          const headerName = group.roleName || ('『 ✦ ' + preset.title + ' ✦ 』');
          if (!header) header = serverRoles.get(headerName.toLocaleLowerCase('ar'));
          if (!header) {
            header = await guild.roles.create({ name: headerName, color: db.settings.rankHeaderColor || '#D6A642', reason: 'C.I.A create all rank groups' });
            headersCreated++;
            serverRoles.set(header.name.toLocaleLowerCase('ar'), header);
          } else alreadyPresent++;
          group.roleId = header.id;
          group.roleName = header.name;
          group.ranks = group.ranks || [];
          for (const name of preset.ranks) {
            let role = serverRoles.get(name.toLocaleLowerCase('ar'));
            if (!role) {
              role = await guild.roles.create({ name, color: preset.color, reason: 'C.I.A create all rank groups' });
              ranksCreated++;
              serverRoles.set(role.name.toLocaleLowerCase('ar'), role);
            } else {
              alreadyPresent++;
            }
            if (!group.ranks.some(item => (typeof item === 'string' ? item : item.name).toLocaleLowerCase('ar') === name.toLocaleLowerCase('ar'))) {
              group.ranks.push({ name: role.name, roleId: role.id });
            }
            if (!db.ranks.some(item => String(item).toLocaleLowerCase('ar') === name.toLocaleLowerCase('ar'))) db.ranks.push(name);
          }
        }
        saveDb();
        logAction(interaction.user.id, 'إنشاء جميع مجموعات الرتب', 'عناوين: ' + PRESET_RANK_GROUPS.length + '، رتب: ' + allNames.length);
        return interaction.editReply('اكتمل إنشاء مجموعات الرتب.\nالعناوين: **' + PRESET_RANK_GROUPS.length + '**\nالرتب الجديدة: **' + ranksCreated + '**\nعناوين جديدة: **' + headersCreated + '**\nموجودة مسبقًا وتم ربطها: **' + alreadyPresent + '**\n\nتم حفظ الهيكل في لوحة الاستخبارات. ألوان الرتب موزعة حسب المجموعة، ويمكن تعديل لون أي رتبة لاحقًا من لوحة إدارة الرتب.');
      }
      if (id === 'rank_group_delete') {
        if (!adminOnly(interaction)) return;
        const groups = db.rankGroups || [];
        if (!groups.length) return safeReply(interaction, { content: 'لا توجد مجموعات رتب محفوظة لحذفها.', ephemeral: true });
        const menu = new StringSelectMenuBuilder().setCustomId('rank_group_delete_pick')
          .setPlaceholder('اختر عنوانًا أو عدة عناوين للحذف')
          .setMinValues(1).setMaxValues(Math.min(25, groups.length))
          .addOptions(groups.slice(0,25).map((g,i)=>({ label:String(g.title).slice(0,100), value:String(i), description:'حذف العنوان وجميع الرتب التابعة له' })));
        return safeReply(interaction, { ephemeral:true, embeds:[panelEmbed('الحذف السريع للعناوين', 'اختر عنوانًا واحدًا أو عدة عناوين. سيعرض البوت ملخصًا ثم يطلب التأكيد قبل حذف العناوين ورتبها التابعة فقط.')], components:[row(menu)] });
      }
      if (id === 'rank_group_add') {
        if (!adminOnly(interaction)) return;
        const modal = new ModalBuilder().setCustomId('rank_group_add_modal').setTitle('إضافة عنوان رئيسي للرتب');
        modal.addComponents(row(new TextInputBuilder().setCustomId('group_title').setLabel('مثال: الضباط أو الأفراد').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60)));
        return interaction.showModal(modal);
      }
      if (id === 'rank_group_assign_existing') {
        if (!adminOnly(interaction)) return;
        const groups = db.rankGroups || [];
        if (!groups.length) return safeReply(interaction, {content:'أنشئ عنوانًا رئيسيًا أولًا.',ephemeral:true});
        const menu = new StringSelectMenuBuilder().setCustomId('rank_group_existing_title_pick').setPlaceholder('اختر العنوان الذي ستُضاف تحته الرتب').setMinValues(1).setMaxValues(1).addOptions(groups.slice(0,25).map((g,i)=>({label:String(g.title).slice(0,100),value:String(i),description:'ربط رتب موجودة بهذا العنوان'})));
        return safeReply(interaction,{ephemeral:true,embeds:[panelEmbed('إضافة رتب موجودة إلى عنوان','اختر العنوان أولًا، ثم حدد عدة رتب موجودة في السيرفر دفعة واحدة.')],components:[row(menu)]});
      }
      if (id === 'discord_role_create') {
        if (!adminOnly(interaction)) return;
        db.rankGroups = db.rankGroups || [];
        if (!db.rankGroups.length) return safeReply(interaction, { content: 'لا توجد عناوين رئيسية بعد. أضف العناوين أولًا من خيار «إضافة عنوان رئيسي للرتب».', ephemeral: true });
        const menu = new StringSelectMenuBuilder().setCustomId('role_create_titles_pick')
          .setPlaceholder('اختر عنوانًا رئيسيًا واحدًا')
          .setMinValues(1).setMaxValues(1)
          .addOptions(db.rankGroups.slice(0,25).map((g,i)=>({ label: String(g.title).slice(0,100), value:String(i), description:'ستُضاف جميع الرتب التي تكتبها تحت هذا العنوان' })));
        return safeReply(interaction, { ephemeral:true, embeds:[panelEmbed('إنشاء رتب تحت عنوان واحد', 'اختر العنوان مرة واحدة، ثم اكتب أسماء الرتب فقط، كل رتبة في سطر مستقل. لا تحتاج إلى كتابة العنوان بجانب كل رتبة.')], components:[row(menu)] });
      }
      if (id === 'discord_role_finish') {
        if (!adminOnly(interaction)) return;
        const names = pendingRoleCreations.get(interaction.user.id) || [];
        if (!names.length) return safeReply(interaction, { content: 'أضف رتبة واحدة على الأقل أولًا.', ephemeral: true });
        const palette = roleColorPalette();
        const menu = new StringSelectMenuBuilder().setCustomId('role_create_color_pick').setPlaceholder('اختر لون جميع الرتب').addOptions(palette.map(([label,value])=>({label,value,description:value})));
        return safeReply(interaction, { content: 'سيتم إنشاء **'+names.length+'** رتبة. اختر اللون:', components: [row(menu)], ephemeral: true });
      }
      if (id === 'channel_create' || id === 'panel_image' || id === 'panel_style') {
        if (!adminOnly(interaction)) return;
        const modal = new ModalBuilder();
        if (id === 'channel_create') {
          modal.setCustomId('channel_create_modal').setTitle('إنشاء قناة جديدة').addComponents(
            row(new TextInputBuilder().setCustomId('channel_name').setLabel('اسم القناة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(90)),
            row(new TextInputBuilder().setCustomId('channel_type').setLabel('النوع: text أو voice').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(10)),
            row(new TextInputBuilder().setCustomId('category_id').setLabel('معرّف القسم (اختياري)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(22))
          );
        } else if (id === 'panel_image') {
          modal.setCustomId('panel_image_modal').setTitle('تغيير صورة لوحات البوت').addComponents(
            row(new TextInputBuilder().setCustomId('image_url').setLabel('رابط صورة HTTPS أو اتركه فارغًا للحذف').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(400))
          );
        } else {
          modal.setCustomId('panel_style_modal').setTitle('ألوان اللوحات والتوهّج').addComponents(
            row(new TextInputBuilder().setCustomId('panel_color').setLabel('لون HEX مثال #C9A227').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7)),
            row(new TextInputBuilder().setCustomId('glow_enabled').setLabel('التوهّج: on أو off').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(3))
          );
        }
        return interaction.showModal(modal);
      }
      if (id === 'role_edit' || id === 'role_group') {
        if (!adminOnly(interaction)) return;
        const roles = interaction.guild.roles.cache.filter(r => r.id !== interaction.guild.id && !r.managed).sort((a,b) => b.position-a.position).first(25);
        if (!roles.length) return safeReply(interaction, { content: 'لا توجد رتب قابلة للإدارة.', ephemeral: true });
        const menu = new StringSelectMenuBuilder().setCustomId(id === 'role_edit' ? 'role_edit_pick' : 'role_group_pick')
          .setPlaceholder(id === 'role_edit' ? 'اختر رتبة لتعديلها' : 'اختر عدة رتب لتجميعها بلون واحد')
          .addOptions(roles.map(r => ({ label: r.name.slice(0,100), value: r.id, description: 'اللون الحالي: ' + r.hexColor })));
        if (id === 'role_group') menu.setMinValues(2).setMaxValues(Math.min(10, roles.length));
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('إدارة رتب ديسكورد', 'اختر الرتب من القائمة.')], components: [row(menu)] });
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
      if (id === 'announcement_send') {
        if (!adminOnly(interaction)) return;
        const modal = new ModalBuilder().setCustomId('announcement_modal').setTitle('إنشاء تعميم جديد');
        modal.addComponents(
          row(new TextInputBuilder().setCustomId('announcement_title').setLabel('عنوان التعميم').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)),
          row(new TextInputBuilder().setCustomId('announcement_body').setLabel('نص التعميم').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1800))
        );
        return interaction.showModal(modal);
      }
      if (id === 'warehouse_view') {
        const items = Array.isArray(db.warehouse) ? db.warehouse : [];
        const body = items.slice(0, 25).map((item, index) =>
          (index + 1) + '. **' + item.name + '** — الكمية: **' + item.quantity.toLocaleString('en-US') + '**' +
          (item.note ? '\n   ' + item.note : '')
        ).join('\n');
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('مخزون المستودع',body || 'المستودع فارغ حاليًا.')]});
      }
      if (id === 'warehouse_add' || id === 'warehouse_remove') {
        if (!adminOnly(interaction)) return;
        const adding = id === 'warehouse_add';
        const modal = new ModalBuilder().setCustomId(adding ? 'warehouse_add_modal' : 'warehouse_remove_modal')
          .setTitle(adding ? 'إضافة صنف للمستودع' : 'صرف كمية من المستودع');
        modal.addComponents(
          row(new TextInputBuilder().setCustomId('item_name').setLabel('اسم الصنف').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80)),
          row(new TextInputBuilder().setCustomId('item_quantity').setLabel('الكمية بالأرقام').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12)),
          row(new TextInputBuilder().setCustomId('item_note').setLabel('ملاحظة (اختياري)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100))
        );
        return interaction.showModal(modal);
      }
      if (id === 'sector_list') {
        const body = (db.sectors || []).map((name, index) => (index + 1) + '. ' + name).join('\n');
        return interaction.reply({ ephemeral:true, embeds:[panelEmbed('القطاعات المسجلة', body || 'لا توجد قطاعات مسجلة بعد.')] });
      }
      if (id === 'sector_add' || id === 'rank_add') {
        if (!adminOnly(interaction)) return;
        const isSector = id === 'sector_add';
        const modal = new ModalBuilder().setCustomId(isSector ? 'sector_add_modal' : 'rank_add_modal').setTitle(isSector ? 'إضافة قطاع' : 'إضافة رتب تحت عنوان');
        modal.addComponents(row(new TextInputBuilder().setCustomId('item_name').setLabel(isSector ? 'اسم القطاع الجديد' : 'أسماء الرتب — كل رتبة في سطر').setStyle(isSector ? TextInputStyle.Short : TextInputStyle.Paragraph).setRequired(true).setMaxLength(isSector ? 60 : 1800)));
        return interaction.showModal(modal);
      }
      if (id === 'applications_view') {
        if (!adminOnly(interaction)) return;
        const pending = db.applications.map((a, i) => ({ ...a, index: i })).filter(a => a.status === 'قيد المراجعة').slice(0, 25);
        if (!pending.length) return safeReply(interaction, { content: 'لا توجد طلبات قيد المراجعة.', ephemeral: true });
        const menu = new StringSelectMenuBuilder().setCustomId('application_pick').setPlaceholder('اختر طلبًا لمراجعته').addOptions(pending.map(a => ({ label: (a.character || 'متقدم') + ' — ' + (a.status || ''), description: 'طلب من ' + a.userId, value: a.id })));
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('طلبات الانضمام', 'اختر طلبًا من القائمة لمراجعته.')], components: [row(menu)] });
      }
      if (id.startsWith('app_decide_approve_') || id.startsWith('app_decide_reject_')) {
        if (!adminOnly(interaction)) return;
        const approve = id.startsWith('app_decide_approve_');
        const appId = id.slice(approve ? 'app_decide_approve_'.length : 'app_decide_reject_'.length);
        const app = db.applications.find(x => x.id === appId);
        if (!app) return safeReply(interaction, { content: 'تعذر العثور على الطلب.', ephemeral: true });
        if (app.status !== 'قيد المراجعة') return safeReply(interaction, { content: 'تمت مراجعة هذا الطلب مسبقًا.', ephemeral: true });
        app.status = approve ? 'مقبول' : 'مرفوض';
        app.reviewedBy = interaction.user.id;
        app.reviewedAt = new Date().toISOString();
        saveDb(); logAction(interaction.user.id, approve ? 'قبول طلب انضمام' : 'رفض طلب انضمام', app.userId);
        await interaction.deferReply({ephemeral:true});
        try { const applicant = await client.users.fetch(app.userId); await applicant.send('تم تحديث طلب انضمامك إلى C.I.A: **' + app.status + '**.'); } catch {}
        return interaction.editReply({ content: 'تم تحديث حالة الطلب إلى: **' + app.status + '**' });
      }
      if (id === 'logs_view') {
        if (!adminOnly(interaction)) return;
        const lines = db.logs.slice(0, 12).map(x => '• <t:' + Math.floor(new Date(x.at).getTime() / 1000) + ':R> — <@' + x.userId + '> — **' + x.action + '** ' + (x.detail || ''));
        return safeReply(interaction, { ephemeral: true, embeds: [panelEmbed('آخر السجلات الإدارية', lines.join('\n') || 'لا توجد سجلات بعد.')] });
      }
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'rank_group_delete_pick') {
      if (!adminOnly(interaction)) return;
      const selectedGroups = interaction.values.map(value => db.rankGroups?.[Number(value)]).filter(Boolean);
      if (!selectedGroups.length) return interaction.reply({ content:'لم يتم العثور على العناوين المختارة.', ephemeral:true });
      const selectedTitles = selectedGroups.map(group => group.title);
      pendingRankGroupDeletes.set(interaction.user.id, selectedTitles);
      const summary = selectedGroups.map(group => '• **'+group.title+'** — '+(group.ranks || []).length+' رتبة').join('\n');
      const totalRanks = selectedGroups.reduce((sum, group) => sum + (group.ranks || []).length, 0);
      return interaction.reply({ ephemeral:true, embeds:[panelEmbed('تأكيد الحذف السريع', 'العناوين المحددة:\n'+summary+'\n\nإجمالي الرتب التابعة: **'+totalRanks+'**\nسيتم حذف رتب Discord المسجلة لهذه العناوين وعناوينها فقط. لا يمكن التراجع عن الحذف.')], components:[row(button('rank_group_delete_confirm','تأكيد حذف المحدد',ButtonStyle.Danger),button('rank_group_delete_cancel','إلغاء',ButtonStyle.Secondary))] });
    }

    if (interaction.isButton() && interaction.customId === 'rank_group_delete_cancel') {
      pendingRankGroupDeletes.delete(interaction.user.id);
      return interaction.update({ content:'تم إلغاء الحذف، ولم تتغير الرتب.', embeds:[], components:[] });
    }

    if (interaction.isButton() && interaction.customId === 'rank_group_delete_confirm') {
      if (!adminOnly(interaction)) return;
      const titles = pendingRankGroupDeletes.get(interaction.user.id);
      pendingRankGroupDeletes.delete(interaction.user.id);
      if (!Array.isArray(titles) || !titles.length) return interaction.update({ content:'انتهى طلب الحذف. لم يتم حذف شيء؛ أعد الاختيار.', embeds:[], components:[] });
      const selected = (db.rankGroups || []).filter(group => titles.includes(group.title));
      if (!selected.length) return interaction.update({ content:'العناوين لم تعد موجودة. لم يتم حذف شيء.', embeds:[], components:[] });
      await interaction.deferUpdate();
      const ids = new Set();
      const names = new Set();
      for (const group of selected) {
        if (group.roleId) ids.add(group.roleId);
        for (const item of (group.ranks || [])) {
          const name = typeof item === 'string' ? item : item?.name;
          if (name) names.add(String(name).toLowerCase());
          if (item && typeof item === 'object' && item.roleId) ids.add(item.roleId);
        }
      }
      let deleted = 0, skipped = 0;
      for (const roleId of ids) {
        const role = interaction.guild.roles.cache.get(roleId);
        if (!role) { skipped++; continue; }
        if (role.managed || !role.editable || role.id === interaction.guild.id) { skipped++; continue; }
        try { await role.delete('C.I.A administrator deleted selected rank groups: '+titles.join(', ')); deleted++; }
        catch { skipped++; }
      }
      db.ranks = (db.ranks || []).filter(name => !names.has(String(name).toLowerCase()));
      db.rankGroups = (db.rankGroups || []).filter(group => !titles.includes(group.title));
      saveDb();
      logAction(interaction.user.id,'حذف سريع لمجموعات الرتب',titles.join('، ')+' — حذف '+deleted+' وتعذر '+skipped);
      return interaction.editReply({ content:'اكتمل الحذف المحدد.\nالعناوين المحذوفة من لوحة البوت: **'+selected.length+'**\nرتب Discord المحذوفة: **'+deleted+'**\nالرتب التي تعذر حذفها أو لم تعد موجودة: **'+skipped+'**.' , embeds:[], components:[] });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'role_create_titles_pick') {
      if (!adminOnly(interaction)) return;
      const selected = db.rankGroups?.[Number(interaction.values[0])];
      if (!selected) return interaction.reply({ content:'لم يتم العثور على العنوان المختار. أعد المحاولة.', ephemeral:true });
      pendingRoleTitleSelection.set(interaction.user.id, [selected.title]);
      const modal = new ModalBuilder().setCustomId('role_create_selected_titles_modal').setTitle('إضافة رتب تحت: ' + selected.title.slice(0, 35));
      modal.addComponents(row(new TextInputBuilder().setCustomId('role_title_rank_lines').setLabel('أسماء الرتب — كل رتبة في سطر').setStyle(TextInputStyle.Paragraph).setPlaceholder('وزير الداخلية\nنائب وزير الداخلية\nمستشار وزير الداخلية').setRequired(true).setMaxLength(1800)), row(new TextInputBuilder().setCustomId('role_hex_color').setLabel('اكتب لون الرتب HEX مثل #1F2D5A').setStyle(TextInputStyle.Short).setPlaceholder('#1F2D5A').setRequired(true).setMaxLength(7)));
      return interaction.showModal(modal);
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'role_create_color_pick') {
      if (!adminOnly(interaction)) return;
      const stored = pendingRoleCreations.get(interaction.user.id);
      const pending = Array.isArray(stored) ? { names: stored, created: [], skippedDuplicates: [] } : stored;
      if (!pending || !Array.isArray(pending.names) || !pending.names.length) {
        return interaction.reply({ content: 'انتهت صلاحية الطلب. أعد إدخال الرتب من خيار «إضافة أكثر من رتبة».', ephemeral: true });
      }
      const color = interaction.values[0];
      if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
        return interaction.reply({ content: 'اللون المختار غير صالح. أعد اختيار لون HEX صحيح.', ephemeral: true });
      }

      // Acknowledge immediately, then create EVERY role in this batch sequentially.
      // This avoids the old one-role-per-click behavior and prevents the 3-second interaction timeout.
      await interaction.deferUpdate();
      const created = [];
      const failed = [];
      const existing = new Set(interaction.guild.roles.cache.map(role => role.name.trim().toLowerCase()));

      for (const item of pending.names) {
        const name = (typeof item === 'string' ? item : item?.name || '').trim();
        if (!name) continue;
        if (existing.has(name.toLowerCase())) {
          (pending.skippedDuplicates ||= []).push(name);
          continue;
        }
        try {
          const role = await interaction.guild.roles.create({
            name,
            color,
            reason: 'C.I.A bot admin panel — bulk role creation'
          });
          created.push({ name: role.name, roleId: role.id, color });
          existing.add(name.toLowerCase());

          if (typeof item === 'object' && item) {
            const group = pending.groups?.[item.groupIndex];
            const savedGroup = group && db.rankGroups.find(g => g.roleId === group.roleId || g.title === group.title);
            if (savedGroup) savedGroup.ranks.push({ name: role.name, roleId: role.id });
          }
          if (!db.ranks.some(rank => String(rank).toLowerCase() === role.name.toLowerCase())) db.ranks.push(role.name);
        } catch (error) {
          console.error('Bulk role creation failed for "' + name + '":', error);
          failed.push({ name, reason: String(error?.message || error).slice(0, 180) });
        }
      }

      pendingRoleCreations.delete(interaction.user.id);
      if (created.length) {
        saveDb();
        logAction(interaction.user.id, 'إنشاء عدة رتب دفعة واحدة', color + ' — نجح: ' + created.length + ' — فشل: ' + failed.length);
      }

      const lines = [
        'انتهت عملية إضافة الرتب باللون **' + color + '**.',
        '✅ تم إنشاء: **' + created.length + '**',
        '❌ تعذر إنشاء: **' + failed.length + '**',
        '↪️ تم تجاوز المكرر: **' + (pending.skippedDuplicates || []).length + '**'
      ];
      if (failed.length) lines.push('**الرتب التي تعذر إنشاؤها:**\\n' + failed.map(item => '• ' + item.name + ' — ' + item.reason).join('\\n'));
      if ((pending.skippedDuplicates || []).length) lines.push('**الرتب المكررة:**\\n' + pending.skippedDuplicates.join('، '));
      const summary = lines.join('\\n');
      return interaction.editReply({ content: summary.slice(0, 1950), components: [] });
    }

    if (interaction.isRoleSelectMenu() && interaction.customId === 'role_color_existing_pick') {
      if (!adminOnly(interaction)) return;
      const role = interaction.guild.roles.cache.get(interaction.values[0]);
      if (!role || role.managed || !role.editable || role.id === interaction.guild.id) return interaction.reply({ content: 'هذه الرتبة غير قابلة للتعديل من البوت. تحقق من ترتيب رتبة البوت وصلاحياته.', ephemeral: true });
      pendingRoleColors.set(interaction.user.id, role.id);
      const menu = new StringSelectMenuBuilder().setCustomId('role_color_palette_pick').setPlaceholder('اختر اللون الجديد للرتبة: ' + role.name.slice(0,70)).addOptions(roleColorPalette().map(([label,value]) => ({ label, value, description: value })));
      return interaction.reply({ ephemeral: true, embeds: [panelEmbed('اختيار لون الرتبة', '**الرتبة:** ' + role.name + '\n**اللون الحالي:** ' + role.hexColor + '\nاختر اللون الجديد من القائمة.')], components: [row(menu)] });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'role_color_palette_pick') {
      if (!adminOnly(interaction)) return;
      const roleId = pendingRoleColors.get(interaction.user.id);
      pendingRoleColors.delete(interaction.user.id);
      const role = roleId && interaction.guild.roles.cache.get(roleId);
      const color = interaction.values[0];
      if (!role || role.managed || !role.editable || !/^#[0-9A-Fa-f]{6}$/.test(color)) return interaction.reply({ content: 'انتهى الاختيار أو لم تعد الرتبة قابلة للتعديل. أعد المحاولة.', ephemeral: true });
      await role.edit({ color, reason: 'C.I.A existing role color update' });
      logAction(interaction.user.id, 'تغيير لون رتبة موجودة', role.name + ' — ' + color);
      return interaction.update({ embeds: [panelEmbed('تم تغيير لون الرتبة', '**' + role.name + '**\nاللون الجديد: `' + color + '`')], components: [] });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'rank_group_color_title_pick') {
      if (!adminOnly(interaction)) return;
      const group = (db.rankGroups || [])[Number(interaction.values[0])];
      if (!group) return interaction.reply({ content:'العنوان المختار غير موجود. أعد المحاولة.', ephemeral:true });
      pendingRankGroupColor.set(interaction.user.id, group.title);
      const modal = new ModalBuilder().setCustomId('rank_group_color_input_modal').setTitle('كتابة لون رتب العنوان');
      modal.addComponents(row(new TextInputBuilder().setCustomId('group_hex_color').setLabel('اكتب HEX مثل #D6A642').setStyle(TextInputStyle.Short).setPlaceholder('#D6A642').setRequired(true).setMaxLength(7)));
      return interaction.showModal(modal);
    }

    if (interaction.isRoleSelectMenu() && interaction.customId === 'roles_configure_pick') {
      if (!adminOnly(interaction)) return;
      const role = interaction.guild.roles.cache.get(interaction.values[0]);
      if (!role || role.managed || !role.editable) return interaction.reply({ content: 'هذه الرتبة غير قابلة للإدارة من البوت.', ephemeral: true });
      pendingRoleConfig.set(interaction.user.id, { roleId: role.id });
      const perms = [
        ['عرض القنوات', 'ViewChannel'], ['إرسال الرسائل', 'SendMessages'], ['إدارة الرسائل', 'ManageMessages'],
        ['إدارة القنوات', 'ManageChannels'], ['إدارة الرتب', 'ManageRoles'], ['طرد الأعضاء', 'KickMembers'],
        ['حظر الأعضاء', 'BanMembers'], ['إدارة الألقاب', 'ManageNicknames'], ['إرفاق الملفات', 'AttachFiles'],
        ['ذكر الجميع', 'MentionEveryone']
      ];
      const menu = new StringSelectMenuBuilder().setCustomId('roles_permissions_pick').setPlaceholder('اختر صلاحيات الرتبة (يمكن اختيار أكثر من واحدة)').setMinValues(0).setMaxValues(perms.length).addOptions(perms.map(([label,key]) => ({ label, value: PermissionFlagsBits[key].toString() })));
      return interaction.reply({ ephemeral: true, embeds: [panelEmbed('صلاحيات ' + role.name, 'اختر الصلاحيات التي تريد منحها لهذه الرتبة. الاختيار الفارغ يعني بدون صلاحيات إضافية.')], components: [row(menu)] });
    }
    if (interaction.isStringSelectMenu() && interaction.customId === 'roles_permissions_pick') {
      if (!adminOnly(interaction)) return;
      const pending = pendingRoleConfig.get(interaction.user.id);
      const role = pending && interaction.guild.roles.cache.get(pending.roleId);
      if (!role || !role.editable) return interaction.reply({ content: 'انتهت صلاحية إعداد الرتبة. أعد المحاولة.', ephemeral: true });
      let permissions = 0n;
      for (const value of interaction.values) permissions |= BigInt(value);
      const combinedPermissions = role.permissions.bitfield | permissions;
      await role.setPermissions(combinedPermissions, 'Selected role permissions added by server administrator');
      pendingRoleConfig.set(interaction.user.id, { roleId: role.id, stage: 'visible' });
      const menu = new ChannelSelectMenuBuilder().setCustomId('roles_visible_channels').setPlaceholder('اختر القنوات التي تظهر لهذه الرتبة').setMinValues(1).setMaxValues(25).setChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildCategory);
      return interaction.update({ embeds: [panelEmbed('قنوات الظهور — ' + role.name, 'اختر القنوات التي تريد السماح لهذه الرتبة برؤيتها. بعدها ستحدد القنوات المخفية عنها.')], components: [row(menu)] });
    }
    if (interaction.isChannelSelectMenu() && interaction.customId === 'roles_visible_channels') {
      if (!adminOnly(interaction)) return;
      const pending = pendingRoleConfig.get(interaction.user.id);
      const role = pending && interaction.guild.roles.cache.get(pending.roleId);
      if (!role) return interaction.reply({ content: 'انتهت صلاحية إعداد الرتبة.', ephemeral: true });
      pending.visibleChannelIds = interaction.values;
      pendingRoleConfig.set(interaction.user.id, pending);
      const menu = new ChannelSelectMenuBuilder().setCustomId('roles_hidden_channels').setPlaceholder('اختر القنوات والأقسام التي تُخفى عن هذه الرتبة').setMinValues(0).setMaxValues(25).setChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildCategory);
      return interaction.update({ embeds: [panelEmbed('قنوات الإخفاء — ' + role.name, 'اختر القنوات التي تريد منع هذه الرتبة من رؤيتها. يمكنك ترك الاختيار فارغًا.')], components: [row(menu)] });
    }
    if (interaction.isChannelSelectMenu() && interaction.customId === 'roles_hidden_channels') {
      if (!adminOnly(interaction)) return;
      const pending = pendingRoleConfig.get(interaction.user.id);
      const role = pending && interaction.guild.roles.cache.get(pending.roleId);
      if (!role) return interaction.reply({ content: 'انتهت صلاحية إعداد الرتبة.', ephemeral: true });
      const visible = new Set(pending.visibleChannelIds || []);
      const hidden = new Set(interaction.values);
      for (const channelId of visible) {
        if (hidden.has(channelId)) continue;
        const channel = interaction.guild.channels.cache.get(channelId);
        if (channel) await channel.permissionOverwrites.edit(role.id, { ViewChannel: true }, 'Role channel visibility configured');
      }
      for (const channelId of hidden) {
        const channel = interaction.guild.channels.cache.get(channelId);
        if (channel) await channel.permissionOverwrites.edit(role.id, { ViewChannel: false }, 'Role channel visibility configured');
      }
      pendingRoleConfig.delete(interaction.user.id);
      logAction(interaction.user.id, 'إعداد صلاحيات وظهور رتبة', role.name + ' — ظاهرة: ' + visible.size + ' — مخفية: ' + hidden.size);
      return interaction.update({ embeds: [panelEmbed('تم إعداد الرتبة', '**' + role.name + '**\nالصلاحيات: تم تحديثها.\nالقنوات الظاهرة: **' + visible.size + '**\nالقنوات المخفية: **' + hidden.size + '**')], components: [] });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'rank_publish_group_pick') {
      if (!adminOnly(interaction)) return;
      const index = Number(interaction.values[0]);
      const group = (db.rankGroups || [])[index];
      if (!group) return interaction.reply({content:'عنوان الرتب غير موجود.',ephemeral:true});
      const picker = new ChannelSelectMenuBuilder().setCustomId('rank_publish_channel_pick_' + index).setPlaceholder('اختر قناة نشر ' + String(group.title).slice(0,60)).setChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1);
      return interaction.reply({ephemeral:true,embeds:[panelEmbed('اختيار قناة — ' + group.title,'حدد القناة التي تريد أن يظهر فيها هذا العنوان والرتب التابعة له.')],components:[row(picker)]});
    }

    if (interaction.isChannelSelectMenu() && interaction.customId.startsWith('rank_publish_channel_pick_')) {
      if (!adminOnly(interaction)) return;
      const index = Number(interaction.customId.slice('rank_publish_channel_pick_'.length));
      const group = (db.rankGroups || [])[index];
      const channel = interaction.guild.channels.cache.get(interaction.values[0]);
      if (!group || !channel || ![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(channel.type)) return interaction.reply({content:'العنوان أو القناة المحددة غير صالحة.',ephemeral:true});
      const rankLines = (group.ranks || []).map(item => {
        const name = typeof item === 'string' ? item : item.name;
        const roleId = typeof item === 'string' ? null : item.roleId;
        const role = roleId ? interaction.guild.roles.cache.get(roleId) : interaction.guild.roles.cache.find(r => r.name === name);
        return role ? '• ' + role.toString() : '• ' + String(name || '');
      }).filter(Boolean);
      const embed = panelEmbed(group.title, rankLines.join('\\n') || 'لا توجد رتب مضافة تحت هذا العنوان.');
      const payload = {embeds:[embed]};
      db.settings.rankPublishMessages = db.settings.rankPublishMessages || {};
      const key = String(index);
      const previous = db.settings.rankPublishMessages[key];
      let message = null;
      if (previous && previous.channelId === channel.id) {
        try { message = await channel.messages.fetch(previous.messageId); } catch {}
      }
      if (message) await message.edit(payload);
      else {
        message = await channel.send(payload);
        if (previous && previous.channelId !== channel.id) {
          const oldChannel = interaction.guild.channels.cache.get(previous.channelId);
          if (oldChannel) { /* Previous published message is retained; no automatic deletion. */ }
        }
      }
      db.settings.rankPublishMessages[key] = {channelId:channel.id,messageId:message.id};
      saveDb();
      logAction(interaction.user.id,'نشر رتب حسب العنوان',group.title+' — #'+channel.name);
      return interaction.reply({content:'تم نشر عنوان **'+group.title+'** ورتبه في '+channel+'. عند تغيير الرتب وإعادة النشر سيتم تحديث الرسالة نفسها.',ephemeral:true});
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'rank_group_existing_title_pick') {
      if (!adminOnly(interaction)) return;
      const group = db.rankGroups?.[Number(interaction.values[0])];
      if (!group) return interaction.reply({content:'العنوان غير موجود. أعد المحاولة.',ephemeral:true});
      pendingRankTitleSelection.set(interaction.user.id,[group.title]);
      const picker = new RoleSelectMenuBuilder().setCustomId('rank_group_existing_roles_pick').setPlaceholder('اختر عدة رتب موجودة (حتى 25)').setMinValues(1).setMaxValues(25);
      return interaction.update({embeds:[panelEmbed('اختيار رتب — '+group.title,'حدد رتبة واحدة أو عدة رتب موجودة. سيضيفها البوت تحت العنوان دون إنشاء نسخ جديدة أو حذف الرتب الأصلية.')],components:[row(picker)]});
    }

    if (interaction.isRoleSelectMenu() && interaction.customId === 'rank_group_existing_roles_pick') {
      if (!adminOnly(interaction)) return;
      const title = pendingRankTitleSelection.get(interaction.user.id)?.[0];
      pendingRankTitleSelection.delete(interaction.user.id);
      const group = (db.rankGroups||[]).find(g=>g.title===title);
      if (!group) return interaction.reply({content:'انتهى اختيار العنوان. أعد العملية.',ephemeral:true});
      const selected = interaction.values.map(id=>interaction.guild.roles.cache.get(id)).filter(role=>role && role.id!==interaction.guild.id && !role.managed);
      if (!selected.length) return interaction.reply({content:'لم يتم اختيار رتب قابلة للإضافة.',ephemeral:true});
      group.ranks = group.ranks || [];
      const known = new Set(group.ranks.map(item=>String(typeof item==='string'?item:(item?.roleId||item?.name||'')).toLowerCase()));
      const added=[]; const skipped=[];
      for (const role of selected) {
        if (known.has(role.id.toLowerCase()) || known.has(role.name.toLowerCase())) { skipped.push(role.name); continue; }
        group.ranks.push({name:role.name,roleId:role.id});
        if (!db.ranks.some(name=>String(name).toLowerCase()===role.name.toLowerCase())) db.ranks.push(role.name);
        added.push(role.name);
        known.add(role.id.toLowerCase()); known.add(role.name.toLowerCase());
      }
      saveDb();
      logAction(interaction.user.id,'ربط رتب موجودة بعنوان',title+' — '+added.join('، '));
      return interaction.update({embeds:[panelEmbed('تم تنظيم الرتب تحت '+title,'**تمت الإضافة:** '+added.length+'\n'+(added.map(name=>'• '+name).join('\n')||'لا توجد رتب جديدة.')+(skipped.length?'\n\n**تم تجاوز المكرر:** '+skipped.join('، '):'')+'\n\nلم يتم إنشاء رتب جديدة أو حذف أي رتبة.')],components:[]});
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'rank_group_assign_pick') {
      if (!adminOnly(interaction)) return;
      const names = pendingRankAdds.get(interaction.user.id);
      pendingRankAdds.delete(interaction.user.id);
      const group = db.rankGroups?.[Number(interaction.values[0])];
      if (!Array.isArray(names) || !names.length || !group) return interaction.reply({ content: 'انتهت صلاحية الاختيار. أعد إضافة الرتب.', ephemeral: true });
      group.ranks = group.ranks || [];
      const added = names.filter(name => !db.ranks.some(x => x.toLowerCase() === name.toLowerCase()));
      if (!added.length) return interaction.update({ content: 'كل الرتب موجودة مسبقًا.', components: [] });
      db.ranks.push(...added); group.ranks.push(...added); saveDb();
      logAction(interaction.user.id, 'إضافة عدة رتب ضمن عنوان', group.title+' — '+added.join('، '));
      return interaction.update({ content: 'تمت إضافة **'+added.length+'** رتبة تحت عنوان **'+group.title+'**:\n'+added.map(name=>'• '+name).join('\n'), components: [] });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'role_edit_pick') {
      if (!adminOnly(interaction)) return;
      const role = interaction.guild.roles.cache.get(interaction.values[0]);
      if (!role || role.managed) return interaction.reply({ content: 'تعذر العثور على الرتبة أو لا يمكن تعديلها.', ephemeral: true });
      const modal = new ModalBuilder().setCustomId('role_edit_modal_' + role.id).setTitle('تعديل رتبة ديسكورد');
      modal.addComponents(
        row(new TextInputBuilder().setCustomId('role_name').setLabel('اسم الرتبة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100).setValue(role.name)),
        row(new TextInputBuilder().setCustomId('role_color').setLabel('اللون HEX مثال #C9A227').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7).setValue(role.hexColor))
      );
      return interaction.showModal(modal);
    }
    if (interaction.isStringSelectMenu() && interaction.customId === 'role_group_pick') {
      if (!adminOnly(interaction)) return;
      pendingRoleGroups.set(interaction.user.id, interaction.values);
      const modal = new ModalBuilder().setCustomId('role_group_modal').setTitle('حفظ مجموعة الرتب');
      modal.addComponents(
        row(new TextInputBuilder().setCustomId('group_name').setLabel('اسم المجموعة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60)),
        row(new TextInputBuilder().setCustomId('group_color').setLabel('لون موحد HEX مثال #C9A227').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7))
      );
      return interaction.showModal(modal);
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'application_pick') {
      if (!adminOnly(interaction)) return;
      const app=db.applications.find(x=>x.id===interaction.values[0]);
      if(!app) return interaction.reply({content:'هذا الطلب لم يعد متاحًا.',ephemeral:true});
      const embed=panelEmbed('مراجعة طلب انضمام','**المتقدم:** <@'+app.userId+'>\n**الشخصية:** '+app.character+'\n**عمر الشخصية:** '+app.age+'\n**سبب التقديم:** '+app.reason+'\n**الحالة:** '+app.status);
      return interaction.reply({ephemeral:true,embeds:[embed],components:[row(button('app_decide_approve_'+app.id,client.ciaButtonLabel('applicationApprove','قبول'),ButtonStyle.Success),button('app_decide_reject_'+app.id,client.ciaButtonLabel('applicationReject','رفض'),ButtonStyle.Danger))]});
    }


    if (interaction.isStringSelectMenu() && interaction.customId === 'visibility_pick') {
      if (!adminOnly(interaction)) return;
      const pending = pendingVisibility.get(interaction.user.id);
      if (!pending) return interaction.reply({ content: 'انتهت صلاحية الطلب. أعد إنشاء القسم أو القناة.', ephemeral: true });
      pending.visibility = interaction.values[0];
      if (pending.visibility === 'public') {
        pendingVisibility.delete(interaction.user.id);
        await interaction.deferUpdate();
        const result = await finishVisibilityCreation(interaction, pending, []);
        return interaction.editReply({ embeds: [panelEmbed('تم الإنشاء', result)], components: [] });
      }
      const menu = new RoleSelectMenuBuilder()
        .setCustomId('visibility_roles_pick')
        .setPlaceholder('اختر الرتب التي يُسمح لها بالرؤية')
        .setMinValues(1)
        .setMaxValues(25);
      return interaction.update({
        embeds: [panelEmbed('تحديد الرتب المسموح لها', 'اختر رتبة واحدة أو أكثر. فقط أصحاب الرتب المحددة سيتمكنون من رؤية القسم أو القناة، بالإضافة إلى إدارة السيرفر.')],
        components: [row(menu)]
      });
    }

    if (interaction.isRoleSelectMenu() && interaction.customId === 'visibility_roles_pick') {
      if (!adminOnly(interaction)) return;
      const pending = pendingVisibility.get(interaction.user.id);
      if (!pending) return interaction.reply({ content: 'انتهت صلاحية الطلب. أعد إنشاء القسم أو القناة.', ephemeral: true });
      const roleIds = interaction.values;
      pendingVisibility.delete(interaction.user.id);
      await interaction.deferUpdate();
      const result = await finishVisibilityCreation(interaction, pending, roleIds);
      return interaction.editReply({ embeds: [panelEmbed('تم الإنشاء', result)], components: [] });
    }

    if (interaction.isModalSubmit()) {
      const id = interaction.customId;
      if (id.startsWith('button_labels_modal_')) {
        if (!adminOnly(interaction)) return;
        const category = id.slice('button_labels_modal_'.length);
        const keys = {
          tickets:['ticketPanel','ticketOpen','ticketActivation','activationPanel','ticketClaim','ticketTransfer','ticketClose'],
          sectors:['sectorAdd','sectorList'],
          applications:['applicationApply','applicationReview','applicationApprove','applicationReject']
        }[category];
        if (!keys) return interaction.reply({content:'فئة الأزرار غير صالحة.',ephemeral:true});
        db.settings.buttonLabels = db.settings.buttonLabels || {};
        for (const key of keys) {
          const value = interaction.fields.getTextInputValue(key).trim();
          if (!value) return interaction.reply({content:'لا يمكن ترك اسم زر فارغًا.',ephemeral:true});
          db.settings.buttonLabels[key] = value;
        }
        saveDb();
        logAction(interaction.user.id,'تخصيص أسماء الأزرار',category);
        return interaction.reply({content:'تم حفظ أسماء الأزرار. ستظهر في اللوحات عند نشرها أو تحديثها من جديد.',ephemeral:true});
      }
      if (id === 'rank_group_color_input_modal') {
        if (!adminOnly(interaction)) return;
        const title = pendingRankGroupColor.get(interaction.user.id);
        pendingRankGroupColor.delete(interaction.user.id);
        const group = (db.rankGroups || []).find(g => g.title === title);
        let color = interaction.fields.getTextInputValue('group_hex_color').trim();
        if (/^[0-9A-Fa-f]{6}$/.test(color)) color = '#' + color;
        if (!group) return interaction.reply({ content:'العنوان لم يعد موجودًا. أعد المحاولة.', ephemeral:true });
        if (!/^#[0-9A-Fa-f]{6}$/.test(color)) return interaction.reply({ content:'صيغة اللون غير صحيحة. اكتب HEX من 6 خانات، مثال #D6A642 أو D6A642.', ephemeral:true });
        const roles = (group.ranks || []).map(item => {
          const roleId = item && typeof item === 'object' ? item.roleId : null;
          const name = typeof item === 'string' ? item : item?.name;
          return (roleId && interaction.guild.roles.cache.get(roleId)) || (name && interaction.guild.roles.cache.find(r => r.name === name));
        }).filter((role,index,all) => role && all.findIndex(x => x && x.id === role.id) === index);
        await interaction.deferReply({ephemeral:true});
        let changed = 0, skipped = 0;
        for (const role of roles) {
          if (role.managed || !role.editable || role.id === interaction.guild.id) { skipped++; continue; }
          try { await role.edit({ color, reason:'C.I.A change all ranks color under title: ' + title }); changed++; }
          catch { skipped++; }
        }
        logAction(interaction.user.id, 'تغيير لون رتب عنوان كامل', title + ' — ' + color + ' — تم ' + changed + ' — تعذر ' + skipped);
        return interaction.editReply({ content:'تم تحديث لون رتب العنوان **' + title + '** إلى ' + color + '.\nالرتب التي تغيّر لونها: **' + changed + '**\nالرتب التي تعذر تعديلها: **' + skipped + '**.\nلون العنوان الرئيسي لم يتغير.' });
      }      if (id.startsWith('finance_modal_')) {
        const action=id.slice('finance_modal_'.length), amount=Number(interaction.fields.getTextInputValue('amount'));
        if(!Number.isSafeInteger(amount)||amount<1||amount>1000000000) return interaction.reply({content:'المبلغ غير صحيح.',ephemeral:true});
        if(action.startsWith('budget_')){
          if(!adminOnly(interaction)) return;
          const reason=interaction.fields.getTextInputValue('reason').trim();
          if(action==='budget_add_btn') db.budgetBalance=(db.budgetBalance||0)+amount;
          else { if((db.budgetBalance||0)<amount) return interaction.reply({content:'رصيد الميزانية لا يكفي.',ephemeral:true}); db.budgetBalance-=amount; }
          db.budgetTransactions=db.budgetTransactions||[]; db.budgetTransactions.unshift({type:action==='budget_add_btn'?'add':'spend',amount,reason,userId:interaction.user.id,at:new Date().toISOString()}); db.budgetTransactions=db.budgetTransactions.slice(0,100); saveDb(); logAction(interaction.user.id,action==='budget_add_btn'?'إيداع للميزانية':'مصروف من الميزانية',amount+' — '+reason);
          return interaction.reply({content:'تم تحديث الميزانية. الرصيد الحالي: '+db.budgetBalance.toLocaleString('en-US')+'.',ephemeral:true});
        }
        if(!adminOnly(interaction) && action!=='bank_transfer_btn') return;
        const target=interaction.fields.getTextInputValue('target_id').trim();
        if(!/^\d{17,22}$/.test(target)) return interaction.reply({content:'معرّف العضو غير صحيح.',ephemeral:true});
        db.bankAccounts=db.bankAccounts||{};
        if(action==='bank_transfer_btn'){
          const own=db.bankAccounts[interaction.user.id]||0;
          if(own<amount) return interaction.reply({content:'رصيدك لا يكفي للتحويل.',ephemeral:true});
          db.bankAccounts[interaction.user.id]=own-amount; db.bankAccounts[target]=(db.bankAccounts[target]||0)+amount;
        } else if(action==='bank_add_btn') db.bankAccounts[target]=(db.bankAccounts[target]||0)+amount;
        else { if((db.bankAccounts[target]||0)<amount) return interaction.reply({content:'رصيد العضو لا يكفي للخصم.',ephemeral:true}); db.bankAccounts[target]-=amount; }
        saveDb(); logAction(interaction.user.id,'عملية بنكية',action+' — '+target+' — '+amount);
        return interaction.reply({content:'تم تنفيذ العملية. المبلغ: '+amount.toLocaleString('en-US')+'.',ephemeral:true});
      }
      if (id === 'fleet_add_modal') {
        if(!adminOnly(interaction)) return;
        const name=interaction.fields.getTextInputValue('vehicle_name').trim(), plate=interaction.fields.getTextInputValue('vehicle_plate').trim();
        db.fleet=db.fleet||[];
        if(db.fleet.some(v=>v.plate.toLowerCase()===plate.toLowerCase())) return interaction.reply({content:'رقم اللوحة مسجل مسبقًا.',ephemeral:true});
        db.fleet.push({name,plate,assignedTo:null,createdAt:new Date().toISOString()}); saveDb(); logAction(interaction.user.id,'إضافة مركبة للأسطول',name+' — '+plate);
        return interaction.reply({content:'تمت إضافة المركبة **'+name+'** إلى الأسطول.',ephemeral:true});
      }
      if (id === 'trip_report_modal') {
        if (!adminOnly(interaction)) return;
        const report = {
          id: String(Date.now()), createdAt: new Date().toISOString(), createdBy: interaction.user.id,
          general: interaction.fields.getTextInputValue('trip_general'),
          ministry: interaction.fields.getTextInputValue('trip_ministry'),
          cia: interaction.fields.getTextInputValue('trip_cia'),
          gangs: interaction.fields.getTextInputValue('trip_gangs'),
          summary: interaction.fields.getTextInputValue('trip_summary')
        };
        db.tripReports = db.tripReports || [];
        db.tripReports.unshift(report); db.tripReports = db.tripReports.slice(0,100); saveDb();
        const embed = panelEmbed('✈️ تقرير انتهاء رحلة', [
          '🗺️ **أحداث الرحلة العامة**\n' + report.general,
          '🛡️ **وزارة الداخلية — الأحداث والأشخاص**\n' + report.ministry,
          '🕵️ **C.I.A — الأحداث والأشخاص**\n' + report.cia,
          (db.gangs || []).length ? '🏴 **العصابات — ' + db.gangs.join('، ') + '**\n' + (report.gangs || 'لم يتم تسجيل تفاصيل.') : '🏴 **العصابات:** لا توجد عصابات مضافة.',
          '📋 **الملخص والنتيجة**\n' + (report.summary || 'لم يضف ملخص.')
        ].join('\n\n'));
        const logChannel = interaction.guild.channels.cache.find(c => c.name === '📋・سجل-الرحلات' && c.isTextBased());
        await interaction.deferReply({ephemeral:true});
        if (logChannel) await logChannel.send({ embeds: [embed] });
        logAction(interaction.user.id, 'إنهاء رحلة وحفظ تقرير', report.id);
        return interaction.editReply({ content: logChannel ? '✅ تم حفظ التقرير ونشره في ' + logChannel + '.' : '✅ تم حفظ التقرير في قاعدة بيانات البوت، لكن لم أجد قناة سجل الرحلات للنشر.' });
      }
      if (id === 'gang_manage_modal') {
        if (!adminOnly(interaction)) return;
        const names = [...new Set(interaction.fields.getTextInputValue('gang_names').split(/\r?\n/).map(x => x.trim()).filter(Boolean))];
        if (names.length > 20 || names.some(x => x.length > 80)) return interaction.reply({ content: '⚠️ الحد الأقصى 20 عصابة، و80 حرفًا للاسم الواحد.', ephemeral: true });
        const previous = db.gangs || [];
        db.gangs = names; saveDb();
        logAction(interaction.user.id, 'تحديث قائمة العصابات', 'قبل: ' + previous.join('، ') + ' | بعد: ' + names.join('، '));
        return interaction.reply({ content: '✅ تم تحديث العصابات. الحالية: ' + (names.join('، ') || 'لا توجد عصابات') + '\nالتغيير يؤثر على التقارير الجديدة فقط؛ التقارير القديمة تبقى محفوظة.', ephemeral: true });
      }
      if (id === 'server_structure_modal') {
        if (!adminOnly(interaction)) return;
        const categoryName = interaction.fields.getTextInputValue('category_name').trim();
        const names = interaction.fields.getTextInputValue('channel_names').split(String.fromCharCode(10)).map(v => v.trim()).filter(Boolean);
        if (!names.length || names.length > 30) return interaction.reply({ content: 'أدخل من قناة إلى 30 قناة، كل اسم في سطر مستقل.', ephemeral: true });
        return startVisibilityFlow(interaction, { kind: 'structure', categoryName, channelNames: names });
      }
      if (id === 'channel_create_modal') {
        if (!adminOnly(interaction)) return;
        const name = interaction.fields.getTextInputValue('channel_name').trim();
        const type = interaction.fields.getTextInputValue('channel_type').trim().toLowerCase();
        const categoryId = interaction.fields.getTextInputValue('category_id').trim();
        if (!['text', 'voice'].includes(type)) return interaction.reply({ content: 'اكتب النوع text أو voice.', ephemeral: true });
        if (categoryId) {
          const parent = interaction.guild.channels.cache.get(categoryId);
          if (!parent || parent.type !== ChannelType.GuildCategory) return interaction.reply({ content: 'معرّف القسم غير صحيح.', ephemeral: true });
        }
        return startVisibilityFlow(interaction, { kind: 'channel', channelName: name, channelType: type, categoryId });
      }
      if (id === 'role_create_selected_titles_modal') {
        if (!adminOnly(interaction)) return;
        const chosenTitles = pendingRoleTitleSelection.get(interaction.user.id) || [];
        pendingRoleTitleSelection.delete(interaction.user.id);
        if (!chosenTitles.length) return interaction.reply({ content:'انتهى اختيار العناوين. ابدأ من جديد.', ephemeral:true });
        const lines = interaction.fields.getTextInputValue('role_title_rank_lines').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
        if (!lines.length || lines.length > 40) return interaction.reply({ content:'اكتب من رتبة واحدة إلى 40 رتبة، كل رتبة في سطر.', ephemeral:true });
        const selectedTitle = chosenTitles[0];
        const savedGroup = db.rankGroups.find(g => g.title === selectedTitle);
        if (!savedGroup) return interaction.reply({ content:'تعذر العثور على العنوان المختار. أعد المحاولة.', ephemeral:true });
        const groups = [{ ...savedGroup, ranks: savedGroup.ranks || [] }];
        const children = lines.map(name => {
          if (!name || name.length > 100) return null;
          return {name,groupIndex:0,groupTitle:savedGroup.title,defaultColor:rankDefaultColor(savedGroup.title)};
        });
        if (children.some(item => !item)) return interaction.reply({ content:'يوجد اسم رتبة فارغ أو أطول من 100 حرف. اختصر الاسم وحاول مجددًا.',ephemeral:true});
        const existing = new Set(interaction.guild.roles.cache.map(r=>r.name.trim().toLowerCase()));
        const seen = new Set();
        const skippedDuplicates = [];
        const freshChildren = children.filter(item => {
          const key = item.name.trim().toLowerCase();
          if (existing.has(key) || seen.has(key)) {
            skippedDuplicates.push(item.name);
            return false;
          }
          seen.add(key);
          return true;
        });
        if (!freshChildren.length) return interaction.reply({content:'تم استبعاد جميع الأسماء لأنها مكررة أو موجودة مسبقًا. لا توجد رتب جديدة لإنشائها، ولم يتم حذف أي رتبة موجودة في السيرفر.',ephemeral:true});
        let color = interaction.fields.getTextInputValue('role_hex_color').trim();
        if (/^[0-9A-Fa-f]{6}$/.test(color)) color = '#' + color;
        if (!/^#[0-9A-Fa-f]{6}$/.test(color)) return interaction.reply({content:'صيغة اللون غير صحيحة. اكتب HEX من 6 خانات مثل #1F2D5A أو 1F2D5A.',ephemeral:true});
        const headerColor = db.settings.rankHeaderColor || '#D6A642';
        for (const group of groups) {
          let header = group.roleId && interaction.guild.roles.cache.get(group.roleId);
          if (!header) {
            const roleName = group.roleName || ('『 ✦ ' + group.title + ' ✦ 』');
            header = interaction.guild.roles.cache.find(r=>r.name===roleName && !r.managed);
            if (!header) header = await interaction.guild.roles.create({name:roleName,color:headerColor,reason:'C.I.A grouped rank heading'});
            const saved = db.rankGroups.find(g=>g.title===group.title);
            if (saved) { saved.roleId=header.id; saved.roleName=header.name; }
            group.roleId=header.id;
          }
        }
        let created = [];
        for (const entry of freshChildren) {
          const role = await interaction.guild.roles.create({name:entry.name,color,reason:'C.I.A bulk rank creation with custom HEX color'});
          const savedGroup = db.rankGroups.find(g=>g.title===entry.groupTitle);
          if (savedGroup) savedGroup.ranks.push({name:role.name,roleId:role.id});
          db.ranks.push(role.name);
          created.push(role.name);
        }
        saveDb();
        logAction(interaction.user.id,'إنشاء رتب متعددة بلون مخصص',selectedTitle+' — '+color+' — '+created.join('، '));
        return interaction.reply({content:'تم إنشاء **'+created.length+'** رتبة تحت العنوان **'+selectedTitle+'** باللون الذي اخترته: **'+color+'**.\n'+created.map((name,index)=>(index+1)+'. '+name).join('\n')+(skippedDuplicates.length?'\n\nتم تجاوز الأسماء المكررة أو الموجودة مسبقًا: '+skippedDuplicates.join('، '):''),ephemeral:true});
      }
      if (id === 'rank_header_color_modal') {
        if (!adminOnly(interaction)) return;
        const color = interaction.fields.getTextInputValue('header_color').trim();
        if (!/^#[0-9A-Fa-f]{6}$/.test(color)) return interaction.reply({ content: 'صيغة اللون غير صحيحة؛ مثال #D6A642.', ephemeral: true });
        db.settings.rankHeaderColor = color;
        saveDb(); logAction(interaction.user.id, 'تغيير لون العناوين الرئيسية', color);
        return interaction.reply({ content: 'تم حفظ لون العناوين الرئيسية: ' + color + '. سيُستخدم عند إنشاء العناوين الجديدة.', ephemeral: true });
      }
      if (id === 'panel_image_modal') {
        if (!adminOnly(interaction)) return;
        const url = interaction.fields.getTextInputValue('image_url').trim();
        if (url && !/^https:\/\//i.test(url)) return interaction.reply({ content: 'يجب أن يبدأ رابط الصورة بـ HTTPS.', ephemeral: true });
        db.settings.panelImage = url;
        saveDb(); logAction(interaction.user.id, 'تغيير صورة اللوحات', url ? 'تم تعيين صورة' : 'تم حذف الصورة');
        return interaction.reply({ content: url ? 'تم حفظ صورة اللوحات. ستظهر في اللوحات التالية.' : 'تم حذف صورة اللوحات.', ephemeral: true });
      }
      if (id === 'panel_style_modal') {
        if (!adminOnly(interaction)) return;
        const color = interaction.fields.getTextInputValue('panel_color').trim();
        const glow = interaction.fields.getTextInputValue('glow_enabled').trim().toLowerCase();
        if (!/^#[0-9A-Fa-f]{6}$/.test(color) || !['on','off'].includes(glow)) return interaction.reply({ content: 'تحقق من اللون واكتب التوهّج on أو off.', ephemeral: true });
        db.settings.panelColor = color;
        db.settings.glow = glow === 'on';
        saveDb(); logAction(interaction.user.id, 'تعديل تصميم اللوحات', color + ' glow=' + glow);
        return interaction.reply({ content: 'تم حفظ لون اللوحات ' + color + '، ' + (glow === 'on' ? 'وتم تفعيل الزخرفة اللامعة ✦ في عناوين اللوحات.' : 'وتم إيقاف الزخرفة اللامعة في عناوين اللوحات.') + ' ملاحظة: هذا تأثير بصري زخرفي داخل رسائل البوت، وليس توهجًا حقيقيًا لرتب Discord.', ephemeral: true });
      }
      if (id.startsWith('role_edit_modal_')) {
        if (!adminOnly(interaction)) return;
        const roleId = id.slice('role_edit_modal_'.length);
        const role = interaction.guild.roles.cache.get(roleId);
        const name = interaction.fields.getTextInputValue('role_name').trim();
        const color = interaction.fields.getTextInputValue('role_color').trim();
        if (!role || role.managed || !/^#[0-9A-Fa-f]{6}$/.test(color)) return interaction.reply({ content: 'تعذر التعديل: تحقق من الرتبة وصيغة اللون.', ephemeral: true });
        await role.edit({ name, color, reason: 'C.I.A bot admin panel' });
        logAction(interaction.user.id, 'تعديل رتبة ديسكورد', name + ' ' + color);
        return interaction.reply({ content: 'تم تعديل الرتبة: ' + name + ' — ' + color, ephemeral: true });
      }
      if (id === 'role_group_modal') {
        if (!adminOnly(interaction)) return;
        const roleIds = pendingRoleGroups.get(interaction.user.id) || [];
        pendingRoleGroups.delete(interaction.user.id);
        if (roleIds.length < 2) return interaction.reply({ content: 'انتهت صلاحية اختيار الرتب. أعد اختيارها.', ephemeral: true });
        const name = interaction.fields.getTextInputValue('group_name').trim();
        const color = interaction.fields.getTextInputValue('group_color').trim();
        if (!/^#[0-9A-Fa-f]{6}$/.test(color)) return interaction.reply({ content: 'صيغة اللون غير صحيحة.', ephemeral: true });
        const roles = roleIds.map(roleId => interaction.guild.roles.cache.get(roleId));
        if (roles.some(r => !r || r.managed)) return interaction.reply({ content: 'إحدى الرتب غير متاحة للتعديل.', ephemeral: true });
        for (const role of roles) await role.edit({ color, reason: 'C.I.A role color group' });
        db.roleGroups = db.roleGroups || [];
        db.roleGroups.push({ name, color, roleIds, createdBy: interaction.user.id, createdAt: new Date().toISOString() });
        saveDb(); logAction(interaction.user.id, 'إنشاء مجموعة رتب', name + ': ' + roles.map(r => r.name).join(', '));
        return interaction.reply({ content: 'تم جمع ' + roles.length + ' رتب في مجموعة **' + name + '** وتوحيد لونها إلى ' + color + '. تظل الرتب منفصلة في ديسكورد ويمكن إسنادها للأعضاء كلٌ على حدة.', ephemeral: true });
      }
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
      if (id === 'announcement_modal') {
        if (!adminOnly(interaction)) return;
        pendingAnnouncements.set(interaction.user.id, {
          title: interaction.fields.getTextInputValue('announcement_title').trim(),
          body: interaction.fields.getTextInputValue('announcement_body').trim()
        });
        const picker = new ChannelSelectMenuBuilder().setCustomId('announcement_channel_select')
          .setPlaceholder('اختر قناة نشر التعميم')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('اختيار قناة التعميم','اختر القناة التي تريد نشر التعميم فيها.')],components:[row(picker)]});
      }
      if (id === 'warehouse_add_modal' || id === 'warehouse_remove_modal') {
        if (!adminOnly(interaction)) return;
        const name = interaction.fields.getTextInputValue('item_name').trim();
        const quantity = Number(interaction.fields.getTextInputValue('item_quantity').trim());
        const note = interaction.fields.getTextInputValue('item_note').trim();
        if (!name || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000000) {
          return interaction.reply({content:'اكتب اسم الصنف وكمية صحيحة من 1 إلى 1,000,000,000.',ephemeral:true});
        }
        db.warehouse = Array.isArray(db.warehouse) ? db.warehouse : [];
        const index = db.warehouse.findIndex(item => item.name.toLowerCase() === name.toLowerCase());
        if (id === 'warehouse_add_modal') {
          if (index >= 0) {
            db.warehouse[index].quantity += quantity;
            if (note) db.warehouse[index].note = note;
            db.warehouse[index].updatedAt = new Date().toISOString();
          } else {
            db.warehouse.push({name,quantity,note,addedBy:interaction.user.id,createdAt:new Date().toISOString()});
          }
        } else {
          if (index < 0 || db.warehouse[index].quantity < quantity) {
            return interaction.reply({content:'الصنف غير موجود أو الكمية الموجودة لا تكفي للصرف.',ephemeral:true});
          }
          db.warehouse[index].quantity -= quantity;
          db.warehouse[index].updatedAt = new Date().toISOString();
          if (db.warehouse[index].quantity === 0) db.warehouse.splice(index,1);
        }
        saveDb();
        logAction(interaction.user.id,id === 'warehouse_add_modal' ? 'إضافة للمستودع' : 'صرف من المستودع',name+' — '+quantity);
        const current = db.warehouse.find(item => item.name.toLowerCase() === name.toLowerCase())?.quantity || 0;
        return interaction.reply({ephemeral:true,embeds:[panelEmbed('تم تحديث المستودع','**الصنف:** '+name+'\n**العملية:** '+(id === 'warehouse_add_modal' ? 'إضافة' : 'صرف')+' '+quantity+'\n**المتبقي:** '+current)]});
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
      if (id === 'discord_role_create_modal') {
        if (!adminOnly(interaction)) return;
        const raw = interaction.fields.getTextInputValue('role_names');
        const names = [...new Set(raw.split(/\r?\n/).map(name => name.trim()).filter(Boolean))];
        if (!names.length) return interaction.reply({ content: 'اكتب اسم رتبة واحدة على الأقل، كل رتبة في سطر مستقل.', ephemeral: true });
        if (names.length > 20) return interaction.reply({ content: 'الحد الأقصى 20 رتبة في الدفعة الواحدة.', ephemeral: true });
        const tooLong = names.filter(name => name.length > 100);
        if (tooLong.length) return interaction.reply({ content: 'يوجد اسم رتبة أطول من 100 حرف. اختصر الأسماء وحاول مجددًا.', ephemeral: true });
        const existing = new Set(interaction.guild.roles.cache.map(role => role.name.toLowerCase()));
        const fresh = names.filter(name => !existing.has(name.toLowerCase()));
        if (!fresh.length) return interaction.reply({ content: 'كل أسماء الرتب موجودة مسبقًا في السيرفر.', ephemeral: true });
        pendingRoleCreations.set(interaction.user.id, { names: fresh, index: 0, created: [] });
        const palette = roleColorPalette();
        const menu = new StringSelectMenuBuilder().setCustomId('role_create_color_pick').setPlaceholder('اختر لون جميع الرتب').addOptions(palette.map(([label,value]) => ({ label, value, description: value })));
        return interaction.reply({ content: 'تم تجهيز **' + fresh.length + '** رتبة، كل سطر رتبة مستقلة. اختر اللون لإنشائها دفعة واحدة:\n' + fresh.map((name,index) => (index + 1) + '. ' + name).join('\n'), components: [row(menu)], ephemeral: true });
      }
      if (id === 'rank_group_add_modal') {
        if (!adminOnly(interaction)) return;
        const title = interaction.fields.getTextInputValue('group_title').trim();
        db.rankGroups = db.rankGroups || [];
        if (db.rankGroups.some(g => g.title.toLowerCase() === title.toLowerCase())) return interaction.reply({ content: 'هذا العنوان موجود مسبقًا.', ephemeral: true });
        db.rankGroups.push({ title, ranks: [] }); saveDb(); logAction(interaction.user.id, 'إضافة عنوان رتب', title);
        return interaction.reply({ content: 'تم إنشاء عنوان **' + title + '**. أضف الرتب واختر هذا العنوان عند الإضافة.', ephemeral: true });
      }
      if (id === 'sector_add_modal' || id === 'rank_add_modal') {
        if (!adminOnly(interaction)) return;
        const raw = interaction.fields.getTextInputValue('item_name').trim();
        if (id === 'sector_add_modal') {
          if (db.sectors.some(x => x.toLowerCase() === raw.toLowerCase())) return interaction.reply({ content: 'هذا القطاع موجود مسبقًا.', ephemeral: true });
          db.sectors.push(raw); saveDb(); logAction(interaction.user.id, 'إضافة قطاع', raw);
          return interaction.reply({ content: 'تمت الإضافة: **' + raw + '**', ephemeral: true });
        }
        const names = [...new Set(raw.split(String.fromCharCode(10)).map(x => x.trim()).filter(Boolean))].slice(0, 20);
        if (!names.length) return interaction.reply({ content: 'اكتب اسم رتبة واحدة على الأقل، كل رتبة في سطر.', ephemeral: true });
        const existing = new Set(db.ranks.map(x => x.toLowerCase()));
        const fresh = names.filter(x => !existing.has(x.toLowerCase()));
        if (!fresh.length) return interaction.reply({ content: 'كل الرتب التي أدخلتها موجودة مسبقًا.', ephemeral: true });
        db.rankGroups = db.rankGroups || [];
        if (!db.rankGroups.length) {
          db.ranks.push(...fresh); saveDb(); logAction(interaction.user.id, 'إضافة عدة رتب', fresh.join('، '));
          return interaction.reply({ content: 'تمت إضافة ' + fresh.length + ' رتبة. أنشئ عنوانًا رئيسيًا لتصنيفها لاحقًا.', ephemeral: true });
        }
        pendingRankAdds.set(interaction.user.id, fresh);
        const menu = new StringSelectMenuBuilder().setCustomId('rank_group_assign_pick').setPlaceholder('اختر العنوان الذي ستضاف تحته الرتب').addOptions(db.rankGroups.slice(0,25).map((g,i)=>({label:g.title.slice(0,100),value:String(i)})));
        return interaction.reply({ content: 'سيتم إضافة **'+fresh.length+'** رتبة. اختر العنوان الرئيسي الذي تندرج تحته:', components: [row(menu)], ephemeral: true });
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
