const fs = require('node:fs');
const path = require('node:path');
const { EmbedBuilder } = require('discord.js');

const DATA_FILE = process.env.DATA_FILE || path.join(
  process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'),
  'cia-data.json'
);
const BRAND = 'N I G H T   C I T Y   R P';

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
  const heading = String(title || 'NIGHT CITY RP').slice(0, 240);
  const body = String(description || ' ').slice(0, 3900);

  const embed = new EmbedBuilder()
    .setColor('#242428')
    .setAuthor({ name: BRAND })
    .setTitle(heading)
    .setDescription(body)
    .setFooter({ text: footerText || 'NIGHT CITY RP • COMMAND CENTER' })
    .setTimestamp();

  if (typeof settings.panelImage === 'string' && /^https:\/\//i.test(settings.panelImage)) {
    embed.setImage(settings.panelImage);
  }
  return embed;
}

module.exports = { createCIAEmbed, readSettings };
