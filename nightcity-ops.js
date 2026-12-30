const fs = require('node:fs');
const path = require('node:path');
const {
  Client, SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, AttachmentBuilder
} = require('discord.js');

const DATA_DIR = path.join(__dirname, 'data');
const MAIN_FILE = process.env.DATA_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : DATA_DIR, 'cia-data.json');
const TICKETS_FILE = process.env.NIGHTCITY_TICKETS_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : DATA_DIR, 'nightcity-tickets.json');
const BACKUP_DIR = process.env.NC_BACKUP_DIR || path.join(path.dirname(MAIN_FILE), 'backups');
const MAX_DISCORD_ATTACHMENT_BYTES = 8 * 1024 * 1024;

function isAdmin(interaction) {
  return Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.Administrator));
}
function commands() {
  return [
    new SlashCommandBuilder()
      .setName('nc-status')
      .setDescription('فحص حالة بوت NIGHT CITY وقواعد بياناته')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('nc-backup')
      .setDescription('إنشاء نسخة احتياطية من بيانات البوت والتكت')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  ];
}
function bytesLabel(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}
function uptimeLabel(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [days ? days + ' يوم' : '', hours ? hours + ' ساعة' : '', minutes + ' دقيقة'].filter(Boolean).join('، ');
}
async function inspectFile(filePath) {
  try {
    const stat = await fs.promises.stat(filePath);
    return { exists: true, size: stat.size, modifiedAt: stat.mtime.toISOString() };
  } catch (error) {
    if (error.code === 'ENOENT') return { exists: false, size: 0, modifiedAt: null };
    throw error;
  }
}
async function sendStatus(interaction, client) {
  await interaction.deferReply({ ephemeral: true });
  const [main, tickets] = await Promise.all([inspectFile(MAIN_FILE), inspectFile(TICKETS_FILE)]);
  const memory = process.memoryUsage();
  const embed = new EmbedBuilder()
    .setColor('#C9A227')
    .setTitle('NIGHT CITY // SYSTEM STATUS')
    .setDescription(
      '**حالة الاتصال:** متصل\\n' +
      '**Ping:** ' + Math.round(client.ws.ping) + ' ms\\n' +
      '**مدة التشغيل:** ' + uptimeLabel(process.uptime()) + '\\n' +
      '**السيرفرات المتصلة:** ' + client.guilds.cache.size + '\\n' +
      '**استخدام الذاكرة:** ' + bytesLabel(memory.rss) + '\\n\\n' +
      '**قاعدة البيانات الرئيسية:** ' + (main.exists ? 'متوفرة — ' + bytesLabel(main.size) : 'لم تُنشأ بعد') + '\\n' +
      '**قاعدة بيانات التكت:** ' + (tickets.exists ? 'متوفرة — ' + bytesLabel(tickets.size) : 'لم تُنشأ بعد') + '\\n\\n' +
      '**Node.js:** ' + process.version
    )
    .setFooter({ text: 'NIGHT CITY RP • PRIVATE ADMIN DIAGNOSTICS' })
    .setTimestamp();
  return interaction.editReply({ embeds: [embed] });
}
async function createBackup(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const paths = [
    { key: 'mainDatabase', path: MAIN_FILE },
    { key: 'ticketsDatabase', path: TICKETS_FILE }
  ];
  const files = {};
  const missing = [];
  for (const item of paths) {
    try {
      const raw = await fs.promises.readFile(item.path, 'utf8');
      // Validate JSON before preserving it so corrupt files are not mislabeled as a valid backup.
      JSON.parse(raw);
      files[item.key] = { originalPath: item.path, content: raw };
    } catch (error) {
      if (error.code === 'ENOENT') missing.push(item.key);
      else throw new Error('تعذرت قراءة ' + item.key + ': ' + error.message);
    }
  }
  if (!Object.keys(files).length) {
    return interaction.editReply('لا توجد ملفات بيانات لإنشاء نسخة احتياطية منها بعد.');
  }
  const backup = {
    format: 'NIGHT_CITY_RP_BACKUP_V1',
    createdAt: new Date().toISOString(),
    guildId: interaction.guildId,
    files
  };
  const output = Buffer.from(JSON.stringify(backup, null, 2), 'utf8');
  await fs.promises.mkdir(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = 'night-city-backup-' + stamp + '.json';
  const outputPath = path.join(BACKUP_DIR, fileName);
  await fs.promises.writeFile(outputPath, output, { flag: 'wx' });

  const embed = new EmbedBuilder()
    .setColor('#C9A227')
    .setTitle('NIGHT CITY // BACKUP CREATED')
    .setDescription(
      '**تم إنشاء نسخة احتياطية بنجاح.**\\n' +
      '**الملفات المحفوظة:** ' + Object.keys(files).length + '\\n' +
      '**الحجم:** ' + bytesLabel(output.length) + '\\n' +
      '**الموقع:** `' + outputPath + '`' +
      (missing.length ? '\\n**ملفات غير موجودة:** ' + missing.join('، ') : '') +
      '\\n\\nاحتفظ بالنسخة في مكان آمن ولا تشاركها؛ قد تحتوي بيانات أعضاء وشخصيات RP.'
    )
    .setFooter({ text: 'NIGHT CITY RP • BACKUP SERVICE' })
    .setTimestamp();

  if (output.length <= MAX_DISCORD_ATTACHMENT_BYTES) {
    return interaction.editReply({
      embeds: [embed],
      files: [new AttachmentBuilder(output, { name: fileName })]
    });
  }
  return interaction.editReply({
    embeds: [embed],
    content: 'حُفظت النسخة على مساحة الاستضافة، لكن حجمها أكبر من حد الإرسال الآمن كمرفق Discord.'
  });
}
function install(client) {
  client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() || !['nc-status', 'nc-backup'].includes(interaction.commandName)) return;
    if (!interaction.guild || !isAdmin(interaction)) {
      return interaction.reply({ content: 'هذه الأوامر متاحة للإدارة العليا فقط داخل السيرفر.', ephemeral: true }).catch(() => {});
    }
    try {
      if (interaction.commandName === 'nc-status') return await sendStatus(interaction, client);
      return await createBackup(interaction);
    } catch (error) {
      console.error('[nightcity-ops] command failed:', error);
      const message = 'تعذر تنفيذ العملية: ' + (error.message || 'خطأ غير معروف');
      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ content: message, embeds: [], files: [] }).catch(() => {});
      }
      return interaction.reply({ content: message, ephemeral: true }).catch(() => {});
    }
  });

  client.once('ready', async () => {
    for (const guild of client.guilds.cache.values()) {
      for (const definition of commands()) {
        try {
          const body = definition.toJSON();
          const existing = await guild.commands.fetch();
          const found = existing.find(command => command.name === body.name);
          if (found) await guild.commands.edit(found.id, body);
          else await guild.commands.create(body);
          console.log('[nightcity-ops] registered /' + body.name + ' in ' + guild.id);
        } catch (error) {
          console.error('[nightcity-ops] command registration failed:', definition.name, guild.id, error.message);
        }
      }
    }
  });
}
if (!Client.prototype.__nightCityOpsHooked) {
  const originalLogin = Client.prototype.login;
  Client.prototype.login = function(...args) {
    if (!this.__nightCityOpsInstalled) {
      this.__nightCityOpsInstalled = true;
      install(this);
    }
    return originalLogin.apply(this, args);
  };
  Client.prototype.__nightCityOpsHooked = true;
}
