const fs = require('node:fs');
const path = require('node:path');
const { EmbedBuilder } = require('discord.js');

const DATA_FILE = process.env.DATA_FILE || path.join(
  process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'),
  'cia-data.json'
);
const BRAND = 'C E N T R A L   I N T E L L I G E N C E   A G E N C Y';

function readSettings() {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return data.settings || {};
  } catch {
    return {};
  }
}

function createCIAEmbed(title, description, settingsOverride, footerText) {
  const settings = settingsOverride || readSettings();
  const color = /^#[0-9A-Fa-f]{6}$/.test(settings.panelColor || '')
    ? settings.panelColor
    : '#C9A227';
  const glow = settings.glow !== false;
  const heading = (glow ? '✦  ' : '') + String(title || 'C.I.A').slice(0, 240) + (glow ? '  ✦' : '');
  const body = '━━━━━━━━━━━━━━━━━━━━\n' +
    String(description || ' ').slice(0, 3900) +
    '\n\n**C.I.A  /  OPERATIONS CONSOLE**';

  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: BRAND })
    .setTitle(heading)
    .setDescription(body)
    .setFooter({ text: footerText || 'CENTRAL INTELLIGENCE AGENCY  •  SECURE COMMAND INTERFACE' })
    .setTimestamp();

  if (typeof settings.panelImage === 'string' && /^https:\/\//i.test(settings.panelImage)) {
    embed.setImage(settings.panelImage);
  }
  return embed;
}

module.exports = { createCIAEmbed, readSettings };
