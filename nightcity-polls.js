const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ChannelSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType, PermissionFlagsBits
} = require('discord.js');

module.exports = function registerNightCityPolls(client) {
  const FILE = process.env.NIGHTCITY_POLLS_FILE || path.join(
    process.env.RAILWAY_PROJECT_ID ? '/data' : path.join(__dirname, 'data'),
    'nightcity-polls.json'
  );
  let polls = [];
  const pending = new Map();

  function load() {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      if (fs.existsSync(FILE)) {
        const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
        polls = Array.isArray(parsed) ? parsed : [];
      } else save();
    } catch (error) {
      console.error('[polls] Database load failed:', error);
      polls = [];
    }
  }

  let saveQueue = Promise.resolve();
  function save() {
    const snapshot = JSON.stringify(polls, null, 2);
    saveQueue = saveQueue.then(async () => {
      await fs.promises.mkdir(path.dirname(FILE), { recursive: true });
      const temp = FILE + '.' + process.pid + '.tmp';
      await fs.promises.writeFile(temp, snapshot);
      await fs.promises.rename(temp, FILE);
    }).catch(error => console.error('[polls] Database save failed:', error));
    return saveQueue;
  }

  function isAdmin(interaction) {
    return Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.Administrator));
  }

  function pollEmbed(poll) {
    const counts = poll.options.map((_, index) =>
      Number(poll.baseCounts?.[index] || 0) +
      Object.values(poll.votes || {}).filter(value => Number(value) === index).length
    );
    const total = counts.reduce((sum, value) => sum + value, 0);
    const lines = poll.options.map((option, index) => {
      const count = counts[index];
      const percent = total ? Math.round(count / total * 100) : 0;
      return '**' + (index + 1) + '. ' + option + '**\n' +
        count + ' صوت — ' + percent + '%';
    });
    return new EmbedBuilder()
      .setColor(0xC9A227)
      .setTitle('🗳️ ' + poll.title)
      .setDescription(lines.join('\n\n') + '\n\n**إجمالي الأصوات:** ' + total +
        '\n\nاختر إجابتك من القائمة أدناه. يمكنك تغيير تصويتك في أي وقت.')
      .setFooter({ text: 'NIGHT CITY RP • لوحة التصويت' })
      .setTimestamp(new Date(poll.createdAt));
  }

  function components(poll) {
    if (poll.closed) return [];
    const menu = new StringSelectMenuBuilder()
      .setCustomId('poll_vote:' + poll.id)
      .setPlaceholder('اضغط هنا واختر إجابتك')
      .setMinValues(1).setMaxValues(1)
      .addOptions(poll.options.map((label, index) => ({
        label: label.slice(0, 100),
        value: String(index),
        description: 'التصويت للخيار ' + (index + 1)
      })));
    return [new ActionRowBuilder().addComponents(menu)];
  }

  async function refresh(poll) {
    const channel = await client.channels.fetch(poll.channelId).catch(() => null);
    if (!channel?.isTextBased()) return false;
    const message = await channel.messages.fetch(poll.messageId).catch(() => null);
    if (!message) return false;
    await message.edit({ embeds: [pollEmbed(poll)], components: components(poll) });
    return true;
  }

  client.on('interactionCreate', async interaction => {
    try {
      if (interaction.isChatInputCommand() && interaction.commandName === 'poll') {
        if (!isAdmin(interaction)) {
          return interaction.reply({ content: 'إنشاء لوحات التصويت مخصص للإدارة فقط.', ephemeral: true });
        }
        const modal = new ModalBuilder().setCustomId('poll_create_modal').setTitle('إنشاء لوحة تصويت');
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('poll_title').setLabel('عنوان التصويت')
              .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(200)
              .setPlaceholder('مثال: ما هو الخيار الأفضل؟')
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('poll_options')
              .setLabel('الخيارات — كل خيار في سطر مستقل')
              .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(4000)
              .setPlaceholder('الخيار الأول\nالخيار الثاني\nالخيار الثالث')
          )
        );
        return interaction.showModal(modal);
      }

      if (interaction.isModalSubmit() && interaction.customId === 'poll_create_modal') {
        if (!isAdmin(interaction)) return interaction.reply({ content: 'هذا الإجراء مخصص للإدارة فقط.', ephemeral: true });
        const title = interaction.fields.getTextInputValue('poll_title').trim();
        const options = [...new Set(interaction.fields.getTextInputValue('poll_options')
          .split(/\r?\n/).map(value => value.trim()).filter(Boolean))];
        if (!title || title.length > 200) return interaction.reply({ content: 'اكتب عنواناً صحيحاً للتصويت.', ephemeral: true });
        if (options.length < 2 || options.length > 25) {
          return interaction.reply({ content: 'أضف خيارين على الأقل، والحد الأقصى 25 خياراً، كل خيار في سطر مستقل.', ephemeral: true });
        }
        if (options.some(value => value.length > 100)) {
          return interaction.reply({ content: 'كل خيار يجب ألا يتجاوز 100 حرف.', ephemeral: true });
        }
        pending.set(interaction.user.id, { title, options, guildId: interaction.guildId, createdAt: new Date().toISOString() });
        const picker = new ChannelSelectMenuBuilder().setCustomId('poll_channel_pick')
          .setPlaceholder('اختر قناة نشر التصويت')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1).setMaxValues(1);
        return interaction.reply({
          ephemeral: true,
          embeds: [new EmbedBuilder().setColor(0xC9A227).setTitle('اختيار قناة التصويت')
            .setDescription('تم تجهيز **' + title + '** مع **' + options.length + '** خيارات. اختر القناة التي تريد نشر اللوحة فيها.')],
          components: [new ActionRowBuilder().addComponents(picker)]
        });
      }

      if (interaction.isChannelSelectMenu() && interaction.customId === 'poll_channel_pick') {
        if (!isAdmin(interaction)) return interaction.reply({ content: 'هذا الإجراء مخصص للإدارة فقط.', ephemeral: true });
        const draft = pending.get(interaction.user.id);
        if (!draft || draft.guildId !== interaction.guildId) {
          return interaction.reply({ content: 'انتهت صلاحية إعداد التصويت. استخدم /poll لإنشاء لوحة جديدة.', ephemeral: true });
        }
        const channel = await interaction.guild.channels.fetch(interaction.values[0]).catch(() => null);
        if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
          return interaction.reply({ content: 'القناة المحددة غير صالحة.', ephemeral: true });
        }
        await interaction.deferUpdate();
        const poll = {
          id: randomUUID().replace(/-/g, '').slice(0, 16),
          title: draft.title, options: draft.options, votes: {},
          guildId: interaction.guildId, channelId: channel.id,
          createdBy: interaction.user.id, createdAt: draft.createdAt,
          closed: false, messageId: null
        };
        const message = await channel.send({ embeds: [pollEmbed(poll)], components: components(poll) });
        poll.messageId = message.id;
        polls.unshift(poll);
        await save();
        pending.delete(interaction.user.id);
        return interaction.editReply({
          embeds: [new EmbedBuilder().setColor(0xC9A227).setTitle('تم نشر لوحة التصويت')
            .setDescription('تم نشر **' + poll.title + '** في ' + channel + '.\nعدد الخيارات: **' + poll.options.length + '**')],
          components: []
        });
      }

      if (interaction.isStringSelectMenu() && interaction.customId.startsWith('poll_vote:')) {
        const pollId = interaction.customId.slice('poll_vote:'.length);
        let poll = polls.find(item => item.id === pollId &&
          item.guildId === interaction.guildId &&
          item.messageId === interaction.message.id &&
          item.channelId === interaction.channelId);

        // Recover an already-published poll if its JSON record was lost during a redeploy.
        // Keep the original Discord message and its displayed vote totals.
        if (!poll) {
          const menu = interaction.message.components
            ?.flatMap(row => row.components || [])
            .find(component => component.customId === interaction.customId);
          const embed = interaction.message.embeds?.[0];
          const options = (menu?.options || []).map(option => option.label).filter(Boolean);
          if (embed?.title?.startsWith('🗳️ ') && options.length >= 2) {
            const description = embed.description || '';
            const descriptionLines = description.split(/\\r?\\n/);
            const baseCounts = options.map((_, index) => {
              const header = descriptionLines.findIndex(line => line.startsWith('**' + (index + 1) + '. '));
              const countLine = header >= 0 ? descriptionLines[header + 1] || '' : '';
              const match = countLine.match(/^(\\d+)\\s+صوت/);
              return match ? Number(match[1]) || 0 : 0;
            });
            poll = {
              id: pollId,
              title: embed.title.replace(/^🗳️\s*/, ''),
              options,
              baseCounts,
              votes: {},
              guildId: interaction.guildId,
              channelId: interaction.channelId,
              messageId: interaction.message.id,
              createdAt: interaction.message.createdAt?.toISOString?.() || new Date().toISOString(),
              closed: false
            };
            polls.unshift(poll);
            await save();
            console.warn('[polls] Recovered existing poll from its Discord message:', pollId);
          }
        }
        if (!poll || poll.closed) return interaction.reply({ content: 'هذا التصويت غير متاح حالياً.', ephemeral: true });
        const choice = Number(interaction.values[0]);
        if (!Number.isInteger(choice) || choice < 0 || choice >= poll.options.length) {
          return interaction.reply({ content: 'الخيار المحدد غير صالح.', ephemeral: true });
        }
        const previous = poll.votes[interaction.user.id];
        poll.votes[interaction.user.id] = choice;
        await save();
        const refreshed = await refresh(poll);
        return interaction.reply({
          content: (previous === undefined ? 'تم تسجيل صوتك' : 'تم تحديث تصويتك') +
            ' لصالح **' + poll.options[choice] + '**.' +
            (refreshed ? '' : ' تعذر تحديث أرقام اللوحة تلقائياً؛ تم حفظ صوتك.'),
          ephemeral: true
        });
      }
    } catch (error) {
      console.error('[polls] Interaction failed:', error);
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'تعذر تنفيذ عملية التصويت. حاول مجدداً أو راجع سجلات البوت.', ephemeral: true }).catch(() => {});
      }
    }
  });

  load();
};
