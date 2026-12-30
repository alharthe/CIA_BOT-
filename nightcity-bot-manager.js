const {
  SlashCommandBuilder, EmbedBuilder, ActionRowBuilder,
  StringSelectMenuBuilder, ModalBuilder, TextInputBuilder,
  TextInputStyle, PermissionFlagsBits
} = require('discord.js');

module.exports = function attachBotManager(client, { isAdmin, logAction }) {
  const command = new SlashCommandBuilder()
    .setName('bot-manager')
    .setDescription('إدارة البوت وصورته واسمه داخل السيرفر')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(sub => sub.setName('avatar').setDescription('تغيير صورة حساب بوت NIGHT CITY')
      .addAttachmentOption(option => option.setName('image').setDescription('ارفع الصورة من جهازك').setRequired(true)));

  client.on('interactionCreate', async interaction => {
    try {
      if (interaction.isChatInputCommand() && interaction.commandName === 'bot-manager') {
        if (!interaction.guild) return interaction.reply({ content: 'هذا الأمر متاح داخل السيرفر فقط.', ephemeral: true });
        if (!isAdmin(interaction.member)) return interaction.reply({ content: 'هذه اللوحة مخصصة للإدارة فقط.', ephemeral: true });
        if (interaction.options.getSubcommand(false) === 'avatar') {
          const image = interaction.options.getAttachment('image');
          if (!image || !image.contentType?.startsWith('image/')) {
            return interaction.reply({ content: 'ارفع ملف صورة صالحًا مثل PNG أو JPG أو WEBP.', ephemeral: true });
          }
          if (image.size > 8 * 1024 * 1024) {
            return interaction.reply({ content: 'حجم الصورة كبير. الحد الأقصى 8 ميجابايت.', ephemeral: true });
          }
          await interaction.deferReply({ ephemeral: true });
          const response = await fetch(image.url);
          if (!response.ok) return interaction.editReply({ content: 'تعذر تحميل الصورة المرفوعة. جرّب رفعها مرة أخرى.' });
          const buffer = Buffer.from(await response.arrayBuffer());
          await client.user.setAvatar(buffer);
          logAction?.(interaction.user.id, 'تغيير صورة حساب البوت', 'تم رفع صورة جديدة');
          return interaction.editReply({ content: 'تم تغيير صورة حساب NIGHT CITY BOT بنجاح.' });
        }
        await interaction.deferReply({ ephemeral: true });
        const members = await interaction.guild.members.fetch();
        const bots = [...members.values()].filter(member => member.user.bot).sort((a,b) => a.displayName.localeCompare(b.displayName));
        if (!bots.length) return interaction.editReply({ content: 'لم يتم العثور على بوتات أخرى في هذا السيرفر.' });
        const menu = new StringSelectMenuBuilder()
          .setCustomId('nightcity_bot_pick:' + interaction.user.id)
          .setPlaceholder('اختر البوت الذي تريد تعديل اسمه')
          .setMinValues(1).setMaxValues(1)
          .addOptions(bots.slice(0,25).map(member => ({
            label: member.displayName.slice(0,100),
            description: ('@' + member.user.username).slice(0,100),
            value: member.id
          })));
        const embed = new EmbedBuilder()
          .setColor(0xC9A227)
          .setTitle('BOT MANAGER — إدارة البوتات')
          .setDescription('اختر بوتًا من القائمة لتغيير اسمه المستعار داخل هذا السيرفر.\n\n**الصلاحيات:** الإدارة فقط.\n**تنبيه الصورة:** Discord لا يتيح لبوت NIGHT CITY تغيير صورة الحساب لبوت آخر؛ رابط الصورة سيظهر في بطاقة عامة داخل السيرفر، لكنه لا يغيّر أيقونة حساب البوت الأصلية.')
          .addFields({ name: 'البوتات الموجودة', value: String(bots.length) + ' بوت' + (bots.length > 25 ? '\nتظهر أول 25 نتيجة في القائمة.' : '') });
        return interaction.editReply({ embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] });
      }

      if (interaction.isStringSelectMenu() && interaction.customId.startsWith('nightcity_bot_pick:')) {
        const ownerId = interaction.customId.split(':')[1];
        if (interaction.user.id !== ownerId || !isAdmin(interaction.member)) {
          return interaction.reply({ content: 'هذه القائمة مخصصة للمسؤول الذي فتحها.', ephemeral: true });
        }
        const botId = interaction.values[0];
        const member = await interaction.guild.members.fetch(botId).catch(() => null);
        if (!member?.user.bot) return interaction.reply({ content: 'تعذر العثور على البوت المحدد داخل السيرفر.', ephemeral: true });
        const modal = new ModalBuilder()
          .setCustomId('nightcity_bot_edit:' + ownerId + ':' + botId)
          .setTitle('تعديل اسم البوت');
        const nickname = new TextInputBuilder()
          .setCustomId('bot_nickname')
          .setLabel('الاسم الجديد داخل السيرفر')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(32)
          .setValue(member.nickname || member.user.username);
        const image = new TextInputBuilder()
          .setCustomId('bot_image_url')
          .setLabel('رابط صورة تظهر في بطاقة البوت داخل السيرفر (اختياري)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(500)
          .setPlaceholder('https://example.com/image.png');
        modal.addComponents(
          new ActionRowBuilder().addComponents(nickname),
          new ActionRowBuilder().addComponents(image)
        );
        return interaction.showModal(modal);
      }

      if (interaction.isModalSubmit() && interaction.customId.startsWith('nightcity_bot_edit:')) {
        const [, ownerId, botId] = interaction.customId.split(':');
        if (interaction.user.id !== ownerId || !isAdmin(interaction.member)) {
          return interaction.reply({ content: 'هذا النموذج مخصص للمسؤول الذي بدأ العملية.', ephemeral: true });
        }
        const nickname = interaction.fields.getTextInputValue('bot_nickname').trim();
        const imageUrl = interaction.fields.getTextInputValue('bot_image_url').trim();
        if (!nickname) return interaction.reply({ content: 'اكتب اسمًا صالحًا.', ephemeral: true });
        if (imageUrl && !/^https:\/\//i.test(imageUrl)) {
          return interaction.reply({ content: 'رابط المعاينة يجب أن يبدأ بـ HTTPS.', ephemeral: true });
        }
        const member = await interaction.guild.members.fetch(botId).catch(() => null);
        if (!member?.user.bot) return interaction.reply({ content: 'البوت المحدد لم يعد موجودًا في السيرفر.', ephemeral: true });
        const me = interaction.guild.members.me;
        if (!me?.permissions.has(PermissionFlagsBits.ManageNicknames)) {
          return interaction.reply({ content: 'يحتاج NIGHT CITY إلى صلاحية Manage Nicknames لتعديل أسماء البوتات.', ephemeral: true });
        }
        if (!member.manageable) {
          return interaction.reply({ content: 'لا يستطيع NIGHT CITY تعديل هذا البوت بسبب ترتيب الرتب أو قيود Discord. ارفع رتبة NIGHT CITY فوق رتبة البوت المستهدف ثم حاول مجددًا.', ephemeral: true });
        }
        await member.setNickname(nickname, 'NIGHT CITY BOT MANAGER — admin nickname update');
        logAction?.(interaction.user.id, 'تعديل اسم بوت داخل السيرفر', member.user.tag + ' → ' + nickname);
        const embed = new EmbedBuilder()
          .setColor(0xC9A227)
          .setTitle('تم تحديث الاسم داخل السيرفر')
          .setDescription('**البوت:** ' + member.user.tag + '\n**الاسم الجديد:** ' + nickname + '\n\n' + (imageUrl
            ? 'الصورة أدناه تظهر في بطاقة البوت داخل السيرفر؛ صورة حساب Discord الأصلية لم تتغير.'
            : 'لم يتم إرفاق صورة للمعاينة.'))
          .setFooter({ text: 'NIGHT CITY • BOT MANAGER' });
        if (imageUrl) embed.setImage(imageUrl);
        return interaction.reply({ embeds: [embed], ephemeral: false });
      }
    } catch (error) {
      console.error('[bot-manager] interaction failed:', error);
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        return interaction.reply({ content: 'تعذر تنفيذ العملية. تحقق من صلاحيات البوت ثم حاول مجددًا.', ephemeral: true }).catch(() => {});
      }
      if (interaction.deferred) return interaction.editReply({ content: 'تعذر تنفيذ العملية. تحقق من صلاحيات البوت ثم حاول مجددًا.', embeds: [], components: [] }).catch(() => {});
    }
  });

  return command;
};
