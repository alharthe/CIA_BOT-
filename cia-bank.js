const {
  EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType
} = require('discord.js');
const crypto = require('node:crypto');

module.exports = function registerBank(client, deps) {
  const { getDb, saveDb, logAction, isAdmin } = deps;
  const money = n => Number(n || 0).toLocaleString('en-US') + ' ريال سعودي (SAR)';
  const embed = (title, description, color = 0xC9A227) =>
    new EmbedBuilder().setColor(color).setTitle(title).setDescription(description).setTimestamp();
  const row = (...items) => new ActionRowBuilder().addComponents(...items);
  const button = (id, label, style, emoji) => {
    const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
    if (emoji) b.setEmoji(emoji);
    return b;
  };
  const profile = (db, userId) => db.bankProfiles?.[userId] || null;
  const balance = (db, userId) => Number(db.bankAccounts?.[userId] || 0);
  const newAccountNumber = db => {
    let value;
    do { value = 'NC-' + crypto.randomInt(10000000, 99999999); }
    while (Object.values(db.bankProfiles || {}).some(x => x.accountNumber === value));
    return value;
  };
  const ensureStores = db => {
    db.bankAccounts = db.bankAccounts || {};
    db.bankProfiles = db.bankProfiles || {};
    db.bankTransactions = db.bankTransactions || [];
    db.settings = db.settings || {};
  };
  async function announce(interaction, title, description, color = 0xC9A227) {
    const db = getDb();
    const channelId = db.settings.bankPublicChannelId;
    if (!channelId) return false;
    const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
    if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) return false;
    await channel.send({ embeds: [embed(title, description, color)] });
    return true;
  }
  async function dm(user, title, description, color = 0xC9A227) {
    try { await user.send({ embeds: [embed(title, description, color)] }); return true; }
    catch { return false; }
  }
  function record(db, data) {
    db.bankTransactions.unshift({ ...data, at: new Date().toISOString() });
    db.bankTransactions = db.bankTransactions.slice(0, 250);
  }
  function panel(db, userId) {
    const p = profile(db, userId);
    const description = p
      ? '**رقم الحساب:** ' + p.accountNumber + '\n**الرصيد الحالي:** ' + money(balance(db, userId)) + '\n\nحسابك البنكي جاهز. هذه اللوحة خاصة بك.'
      : 'لا تملك حسابًا بنكيًا حتى الآن. افتح حسابك لتفعيل خدمات البنك.';
    return {
      ephemeral: true,
      embeds: [embed('NIGHT CITY BANK', description)],
      components: p ? [
        row(button('bank_balance_btn_' + userId, 'كشف الحساب', ButtonStyle.Primary, '💳'),
          button('bank_transfer_btn_' + userId, 'تحويل أموال', ButtonStyle.Success, '↗️'),
          button('bank_spend_btn_' + userId, 'صرف من الحساب', ButtonStyle.Secondary, '💸'))
      ] : [row(button('bank_open_account_' + userId, 'فتح حساب بنكي', ButtonStyle.Success, '🏦'))]
    };
  }
  function publicBankPanel() {
    return {
      embeds: [embed('NIGHT CITY BANK', 'مرحبًا بك في البنك المركزي لمدينة NIGHT CITY.\n\nاضغط **فتح حساب بنكي** لإنشاء حسابك الشخصي. بعد فتح الحساب ستظهر لك خدمات البنك في لوحة خاصة لا يراها غيرك.')],
      components: [row(button('bank_open_account_public', 'فتح حساب بنكي', ButtonStyle.Success, '🏦'))]
    };
  }

  client.on('interactionCreate', async i => {
    try {
      const db = getDb();
      ensureStores(db);

      if (i.isChatInputCommand() && ['bank', 'bank-settings'].includes(i.commandName)) {
        if (!i.guild) return i.reply({ content: 'هذا الأمر متاح داخل السيرفر فقط.', ephemeral: true });
        if (i.commandName === 'bank-settings') {
          if (!isAdmin(i.member)) return i.reply({ content: 'هذا الأمر مخصص للإدارة.', ephemeral: true });
          const channelId = db.settings.bankPublicChannelId;
          return i.reply({
            ephemeral: true,
            embeds: [embed('إعدادات البنك', '**قناة إعلانات العمليات الحالية:** ' + (channelId ? '<#' + channelId + '>' : 'لم يتم تحديد قناة بعد.') + '\n\nحدد القناة مرة واحدة، وستُنشر فيها جميع التحويلات وعمليات الصرف.')],
            components: [row(button('bank_setup_public_channel', 'تحديد قناة العمليات', ButtonStyle.Primary, '📢'))]
          });
        }
        return i.reply(panel(db, i.user.id));
      }

      if (i.isButton() && i.customId === 'bank_setup_public_channel') {
        if (!isAdmin(i.member)) return i.reply({ content: 'هذا الإعداد مخصص للإدارة.', ephemeral: true });
        const picker = new ChannelSelectMenuBuilder().setCustomId('bank_public_channel_select')
          .setPlaceholder('اختر قناة إعلانات عمليات البنك')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1);
        return i.reply({ ephemeral: true, embeds: [embed('قناة عمليات البنك', 'اختر قناة واحدة. سيستخدمها البوت تلقائيًا لجميع عمليات التحويل والصرف.')], components: [row(picker)] });
      }

      if (i.isChannelSelectMenu() && i.customId === 'bank_public_channel_select') {
        if (!isAdmin(i.member)) return i.reply({ content: 'هذا الإعداد مخصص للإدارة.', ephemeral: true });
        const channel = i.guild.channels.cache.get(i.values[0]);
        if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type))
          return i.reply({ content: 'اختر قناة نصية صالحة.', ephemeral: true });
        db.settings.bankPublicChannelId = channel.id;
        await saveDb();
        let panelMessage = null;
        const oldId = db.settings.bankPanelMessageId;
        if (oldId) panelMessage = await channel.messages.fetch(oldId).catch(() => null);
        if (panelMessage) await panelMessage.edit(publicBankPanel());
        else {
          panelMessage = await channel.send(publicBankPanel());
          db.settings.bankPanelMessageId = panelMessage.id;
          await saveDb();
        }
        logAction(i.user.id, 'نشر لوحة البنك العامة', '#' + channel.name);
        return i.update({ embeds: [embed('تم نشر لوحة البنك', 'تم نشر لوحة البنك في ' + channel + '. كل عضو يفتح حسابه من الزر، وتظهر له خدماته في لوحة خاصة به. إعلانات التحويل والصرف ستُنشر في القناة نفسها.')], components: [] });
      }

      if (i.isButton() && i.customId === 'bank_open_account_public') {
        if (!i.guild) return i.reply({ content: 'افتح الحساب من داخل السيرفر.', ephemeral: true });
        if (!profile(db, i.user.id)) {
          db.bankProfiles[i.user.id] = { accountNumber: newAccountNumber(db), openedAt: new Date().toISOString(), holderId: i.user.id, status: 'active' };
          db.bankAccounts[i.user.id] = balance(db, i.user.id);
          await saveDb();
          logAction(i.user.id, 'فتح حساب بنكي', db.bankProfiles[i.user.id].accountNumber);
          await dm(i.user, 'تم فتح حسابك البنكي', '**رقم الحساب:** ' + db.bankProfiles[i.user.id].accountNumber + '\n**الرصيد الافتتاحي:** ' + money(0), 0x2ECC71);
        }
        return i.reply(panel(db, i.user.id));
      }

      if (i.isButton() && i.customId.startsWith('bank_open_account_')) {
        const panelOwner = i.customId.slice('bank_open_account_'.length);
        if (panelOwner !== i.user.id) return i.reply({ content: 'هذه لوحة البنك تخص عضوًا آخر. افتح /bank لإنشاء لوحتك الخاصة.', ephemeral: true });
        if (profile(db, i.user.id)) return i.update(panel(db, i.user.id));
        db.bankProfiles[i.user.id] = { accountNumber: newAccountNumber(db), openedAt: new Date().toISOString(), holderId: i.user.id, status: 'active' };
        db.bankAccounts[i.user.id] = balance(db, i.user.id);
        await saveDb();
        logAction(i.user.id, 'فتح حساب بنكي', db.bankProfiles[i.user.id].accountNumber);
        await dm(i.user, 'تم فتح حسابك البنكي', '**رقم الحساب:** ' + db.bankProfiles[i.user.id].accountNumber + '\n**الرصيد الافتتاحي:** ' + money(0), 0x2ECC71);
        return i.update({
          embeds: [embed('تم فتح حسابك البنكي', 'تم تفعيل حسابك بنجاح. أزرار كشف الحساب والتحويل والصرف أصبحت متاحة لصاحب هذه اللوحة فقط.', 0x2ECC71)],
          components: [row(button('bank_balance_btn_' + i.user.id, 'كشف الحساب', ButtonStyle.Primary, '💳'), button('bank_transfer_btn_' + i.user.id, 'تحويل أموال', ButtonStyle.Success, '↗️'), button('bank_spend_btn_' + i.user.id, 'صرف من الحساب', ButtonStyle.Secondary, '💸'))]
        });
      }

      if (i.isButton() && i.customId.startsWith('bank_balance_btn_')) {
        const panelOwner = i.customId.slice('bank_balance_btn_'.length);
        if (panelOwner !== i.user.id) return i.reply({ content: 'هذه لوحة البنك تخص عضوًا آخر. افتح /bank للوصول إلى لوحتك.', ephemeral: true });
        const p = profile(db, i.user.id);
        if (!p) return i.reply({ content: 'يجب فتح حساب بنكي أولًا باستخدام أمر /bank.', ephemeral: true });
        return i.reply({ ephemeral: true, embeds: [embed('كشف الحساب البنكي', '**رقم الحساب:** ' + p.accountNumber + '\n**الرصيد الحالي:** ' + money(balance(db, i.user.id)))] });
      }

      if (i.isButton() && (i.customId.startsWith('bank_transfer_btn_') || i.customId.startsWith('bank_spend_btn_'))) {
        const isTransfer = i.customId.startsWith('bank_transfer_btn_');
        const panelOwner = i.customId.slice(isTransfer ? 'bank_transfer_btn_'.length : 'bank_spend_btn_'.length);
        if (panelOwner !== i.user.id) return i.reply({ content: 'هذه لوحة البنك تخص عضوًا آخر. افتح /bank للوصول إلى لوحتك.', ephemeral: true });
        if (!profile(db, i.user.id)) return i.reply({ content: 'يجب فتح حساب بنكي أولًا قبل استخدام هذه الخدمة.', ephemeral: true });
        const modal = new ModalBuilder().setCustomId(isTransfer ? 'bank_transfer_modal' : 'bank_spend_modal')
          .setTitle(isTransfer ? 'تحويل بنكي' : 'صرف من الحساب');
        if (isTransfer) modal.addComponents(row(new TextInputBuilder().setCustomId('recipient_id').setLabel('معرّف المستلم أو منشن العضو').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(30)));
        modal.addComponents(row(new TextInputBuilder().setCustomId('amount').setLabel('المبلغ بالريال السعودي').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(15)));
        if (isTransfer) modal.addComponents(row(new TextInputBuilder().setCustomId('note').setLabel('وصف التحويل (اختياري)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(80)));
        return i.showModal(modal);
      }

      if (i.isModalSubmit() && ['bank_transfer_modal', 'bank_spend_modal'].includes(i.customId)) {
        if (!profile(db, i.user.id)) return i.reply({ content: 'يجب فتح حساب بنكي أولًا.', ephemeral: true });
        const amountText = i.fields.getTextInputValue('amount').replace(/[,\s]/g, '');
        const amount = Number(amountText);
        if (!/^\d+$/.test(amountText) || !Number.isSafeInteger(amount) || amount < 1 || amount > 100000000)
          return i.reply({ content: 'أدخل مبلغًا صحيحًا من 1 إلى 100,000,000 ريال.', ephemeral: true });
        const senderBalance = balance(db, i.user.id);
        if (amount > senderBalance) return i.reply({ content: 'رصيدك غير كافٍ. رصيدك الحالي: ' + money(senderBalance), ephemeral: true });

        if (i.customId === 'bank_transfer_modal') {
          const raw = i.fields.getTextInputValue('recipient_id').trim();
          const recipientId = raw.replace(/[<@!>]/g, '');
          if (!/^\d{17,22}$/.test(recipientId) || recipientId === i.user.id)
            return i.reply({ content: 'أدخل منشن عضو صحيحًا أو معرّف Discord صحيحًا لشخص آخر.', ephemeral: true });
          const recipient = await i.guild.members.fetch(recipientId).catch(() => null);
          if (!recipient || recipient.user.bot) return i.reply({ content: 'المستلم غير موجود في هذا السيرفر أو أنه بوت.', ephemeral: true });
          if (!profile(db, recipientId)) return i.reply({ content: 'المستلم لا يملك حسابًا بنكيًا. يجب عليه فتح حساب أولًا.', ephemeral: true });
          const note = i.fields.getTextInputValue('note').trim();
          db.bankAccounts[i.user.id] = senderBalance - amount;
          db.bankAccounts[recipientId] = balance(db, recipientId) + amount;
          record(db, { type: 'transfer', from: i.user.id, to: recipientId, amount, note });
          await saveDb();
          logAction(i.user.id, 'تحويل بنكي', amount + ' ريال إلى ' + recipientId);
          const senderText = '**المستلم:** ' + recipient + '\n**المبلغ:** ' + money(amount) + '\n**الرصيد المتبقي:** ' + money(db.bankAccounts[i.user.id]) + (note ? '\n**الوصف:** ' + note : '');
          const receiverText = '**المرسل:** ' + i.user + '\n**المبلغ المستلم:** ' + money(amount) + '\n**رصيدك الجديد:** ' + money(db.bankAccounts[recipientId]) + (note ? '\n**الوصف:** ' + note : '');
          const senderDm = await dm(i.user, 'تأكيد تحويل بنكي', senderText, 0x2ECC71);
          const receiverDm = await dm(recipient.user, 'تم استلام حوالة بنكية', receiverText, 0x2ECC71);
          await announce(i, 'عملية تحويل بنكي', '**المرسل:** ' + i.user + '\n**المستلم:** ' + recipient + '\n**المبلغ:** ' + money(amount) + (note ? '\n**الوصف:** ' + note : ''), 0x2ECC71);
          return i.reply({ ephemeral: true, embeds: [embed('تم تنفيذ التحويل', '**تم تحويل:** ' + money(amount) + '\n**إلى:** ' + recipient + '\n**رصيدك المتبقي:** ' + money(db.bankAccounts[i.user.id]) + '\n\n' + (!senderDm || !receiverDm ? 'تعذر إرسال إحدى الرسائل الخاصة؛ تحقق من إعدادات الخصوصية.' : 'تم إرسال إشعار للطرفين.'), 0x2ECC71)] });
        }

        db.bankAccounts[i.user.id] = senderBalance - amount;
        record(db, { type: 'spend', from: i.user.id, amount });
        await saveDb();
        logAction(i.user.id, 'صرف من الحساب البنكي', amount + ' ريال');
        const desc = '**صاحب العملية:** ' + i.user + '\n**المبلغ المصروف:** ' + money(amount) + '\n**الرصيد المتبقي:** ' + money(db.bankAccounts[i.user.id]);
        await dm(i.user, 'تم تنفيذ عملية الصرف', desc, 0x2ECC71);
        await announce(i, 'عملية صرف بنكي', desc, 0x2ECC71);
        return i.reply({ ephemeral: true, embeds: [embed('تم تنفيذ عملية الصرف', '**المبلغ:** ' + money(amount) + '\n**الرصيد المتبقي:** ' + money(db.bankAccounts[i.user.id]), 0x2ECC71)] });
      }
    } catch (error) {
      console.error('NIGHT CITY bank error:', error);
      if (i.isRepliable() && !i.replied && !i.deferred)
        return i.reply({ content: 'تعذر إكمال العملية البنكية. حاول مرة أخرى أو تواصل مع الإدارة.', ephemeral: true }).catch(() => {});
      if (i.isRepliable() && i.deferred)
        return i.editReply({ content: 'تعذر إكمال العملية البنكية. حاول مرة أخرى.' }).catch(() => {});
    }
  });
};
