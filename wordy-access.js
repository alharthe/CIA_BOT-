// Global command-access control and /wordy configuration for NIGHT CITY RP.
const fs = require('node:fs');
const path = require('node:path');
const {
  Client, REST, SlashCommandBuilder, RoleSelectMenuBuilder,
  ActionRowBuilder, PermissionFlagsBits, PermissionsBitField
} = require('discord.js');

const dataFile = process.env.DATA_FILE ||
  path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'), 'cia-data.json');

function readSettings() {
  try {
    if (!fs.existsSync(dataFile)) return {};
    const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    data.settings = data.settings || {};
    return data;
  } catch (error) {
    console.error('[wordy] Could not read bot settings:', error);
    return {};
  }
}

function writeSettings(data) {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  const temp = dataFile + '.wordy.tmp';
  fs.writeFileSync(temp, JSON.stringify(data, null, 2));
  fs.renameSync(temp, dataFile);
}

function isAdministrator(interaction) {
  const permissions = interaction.memberPermissions || interaction.member?.permissions;
  try {
    return Boolean(permissions && new PermissionsBitField(permissions).has(PermissionFlagsBits.Administrator));
  } catch {
    return false;
  }
}

function hasAllowedRole(interaction) {
  if (isAdministrator(interaction)) return true;
  const data = readSettings();
  const allowed = Array.isArray(data.settings?.commandAccessRoleIds)
    ? data.settings.commandAccessRoleIds : [];
  if (!allowed.length) return false;
  const memberRoles = interaction.member?.roles?.cache
    ? [...interaction.member.roles.cache.keys()]
    : Array.isArray(interaction.member?.roles) ? interaction.member.roles : [];
  return allowed.some(roleId => memberRoles.includes(roleId));
}

async function handleWordy(interaction) {
  const isWordyCommand = interaction.isChatInputCommand() && interaction.commandName === 'wordy';
  const isWordySelect = interaction.isRoleSelectMenu() && interaction.customId === 'wordy_roles_select';
  if (!isWordyCommand && !isWordySelect) return false;

  if (!isAdministrator(interaction)) {
    await interaction.reply({ content: 'هذا الأمر مخصص لمن لديه صلاحية Administrator في Discord.', ephemeral: true });
    return true;
  }

  if (isWordyCommand) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'reset') {
      const data = readSettings();
      data.settings = data.settings || {};
      data.settings.commandAccessRoleIds = [];
      writeSettings(data);
      await interaction.reply({
        content: 'تمت إعادة الصلاحيات: استخدام أوامر البوت للمسؤولين الذين لديهم Administrator فقط إلى أن تحدد رتبًا جديدة عبر /wordy set.',
        ephemeral: true
      });
      return true;
    }

    const menu = new RoleSelectMenuBuilder()
      .setCustomId('wordy_roles_select')
      .setPlaceholder('اختر رتبة واحدة أو أكثر للسماح لها باستخدام أوامر البوت')
      .setMinValues(1)
      .setMaxValues(25);
    const row = new ActionRowBuilder().addComponents(menu);
    await interaction.reply({
      content: 'حدد رتب Discord المسموح لها باستخدام أوامر البوت. يمكن اختيار أكثر من رتبة. سيبقى Administrator قادرًا على استخدام الأوامر دائمًا.',
      components: [row],
      ephemeral: true
    });
    return true;
  }

  const ids = [...new Set(interaction.values)].slice(0, 25);
  const data = readSettings();
  data.settings = data.settings || {};
  data.settings.commandAccessRoleIds = ids;
  writeSettings(data);
  const mentions = ids.map(id => '<@&' + id + '>').join('، ');
  await interaction.update({
    content: 'تم حفظ صلاحيات استخدام أوامر البوت للرتب التالية:\n' + mentions + '\n\nيمكنك تعديلها لاحقًا باستخدام /wordy set أو إرجاعها للمسؤولين فقط باستخدام /wordy reset.',
    components: []
  });
  return true;
}

const wordyCommand = new SlashCommandBuilder()
  .setName('wordy')
  .setDescription('تحديد رتب Discord المسموح لها باستخدام أوامر البوت')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(s => s.setName('set').setDescription('اختيار الرتب المسموح لها باستخدام أوامر البوت'))
  .addSubcommand(s => s.setName('reset').setDescription('إرجاع استخدام الأوامر للمسؤولين فقط'));

const originalPut = REST.prototype.put;
REST.prototype.put = function(route, options, ...rest) {
  const routeText = String(route);
  if (routeText.includes('/commands') && options && Array.isArray(options.body)) {
    const body = options.body.filter(command => command?.name !== 'wordy');
    options = { ...options, body: [...body, wordyCommand.toJSON()] };
  }
  return originalPut.call(this, route, options, ...rest);
};

const originalEmit = Client.prototype.emit;
Client.prototype.emit = function(eventName, ...args) {
  if (eventName !== 'interactionCreate' || !args[0]) {
    return originalEmit.call(this, eventName, ...args);
  }

  const interaction = args[0];
  Promise.resolve().then(async () => {
    if (await handleWordy(interaction)) return;
    if (!hasAllowedRole(interaction)) {
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'ليس لديك رتبة مخوّلة لاستخدام أوامر هذا البوت. راجع إدارة السيرفر لتحديد الرتب عبر /wordy.',
          ephemeral: true
        });
      }
      return;
    }
    originalEmit.call(this, eventName, ...args);
  }).catch(async error => {
    console.error('[wordy] Interaction access check failed:', error);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: 'تعذر التحقق من صلاحياتك. حاول مرة أخرى.', ephemeral: true }).catch(() => {});
    }
  });
  return true;
};

module.exports = { wordyCommand };
