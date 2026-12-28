const { EmbedBuilder, ButtonBuilder, StringSelectMenuBuilder } = require('discord.js');

const GOLD = 0xC9A227;
const FRAME_OPEN = '『✦・';
const FRAME_CLOSE = '・✦』';

function boldLatin(value) {
  return String(value).replace(/[A-Za-z]/g, ch => {
    const upper = ch.toUpperCase();
    return String.fromCodePoint(0x1D5D4 + upper.charCodeAt(0) - 65);
  });
}
function framed(value, max = 256) {
  const raw = String(value || 'NIGHT CITY RP');
  const room = Math.max(0, max - FRAME_OPEN.length - FRAME_CLOSE.length);
  return FRAME_OPEN + Array.from(boldLatin(raw)).slice(0, room).join('') + FRAME_CLOSE;
}

if (!EmbedBuilder.prototype.__nightCityGoldTheme) {
  const originalTitle = EmbedBuilder.prototype.setTitle;
  const originalColor = EmbedBuilder.prototype.setColor;
  EmbedBuilder.prototype.setTitle = function(value) {
    return originalTitle.call(this, framed(value, 256));
  };
  EmbedBuilder.prototype.setColor = function(_value) {
    return originalColor.call(this, GOLD);
  };
  Object.defineProperty(EmbedBuilder.prototype, '__nightCityGoldTheme', { value: true });
}

if (!ButtonBuilder.prototype.__nightCityGoldLabels) {
  const originalLabel = ButtonBuilder.prototype.setLabel;
  ButtonBuilder.prototype.setLabel = function(value) {
    return originalLabel.call(this, Array.from(boldLatin(String(value || ''))).slice(0, 80).join(''));
  };
  Object.defineProperty(ButtonBuilder.prototype, '__nightCityGoldLabels', { value: true });
}
if (!StringSelectMenuBuilder.prototype.__nightCityGoldPlaceholders) {
  const originalPlaceholder = StringSelectMenuBuilder.prototype.setPlaceholder;
  StringSelectMenuBuilder.prototype.setPlaceholder = function(value) {
    return originalPlaceholder.call(this, Array.from(boldLatin(String(value || ''))).slice(0, 150).join(''));
  };
  Object.defineProperty(StringSelectMenuBuilder.prototype, '__nightCityGoldPlaceholders', { value: true });
}

module.exports = { GOLD, framed, boldLatin };
