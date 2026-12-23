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
  function ensureAccount(db, user) {
    ensureStores(db);
    if (!db.bankProfiles[user.id]) {
      db.bankProfiles[user.id] = {
        accountNumber: newAccountNumber(db),
        ownerName: user.globalName || user.username || 'NIGHT CITY MEMBER',
        createdAt: new Date().toISOString()
      };
    }
    if (db.bankAccounts[user.id] === undefined) db.bankAccounts[user.id] = 0;
    return db.bankProfiles[user.id];
  }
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
    return {
      ephemeral: true,
      embeds: [embed('NIGHT CITY BANK', '**رقم الحساب:** ' + (profile(db, userId)?.accountNumber || '—') + '\\n**رصيدك الحالي:** ' + money(balance(db, userId)) + '\\n\\nاختر الخدمة التي تريدها. هذه اللوحة خاصة بك.')],
      components: [
        row(button('bank_balance_btn_' + userId, 'كشف الحساب', ButtonStyle.Primary, '💳'),
          button('bank_transfer_btn_' + userId, 'تحويل أموال', ButtonStyle.Success, '↗️'),
          button('bank_spend_btn_' + userId, 'صرف من الرصيد', ButtonStyle.Secondary, '💸'))
      ]
    };
  }
  function publicBankPanel() {
    return {
      embeds: [embed('NIGHT CITY BANK', 'مرحبًا بك في البنك المركزي لمدينة NIGHT CITY.\\n\\nاضغط **إنشاء حساب / دخول البنك** لفتح حسابك تلقائيًا والوصول إلى خدماتك البنكية.')],
      components: [row(button('bank_access_public', 'إنشاء حساب / دخول البنك', ButtonStyle.Success, '🏦'))]
    };
  }

  // Refresh the already-published public bank panel after every deployment.
  client.once('clientReady', async () => {
    try {
      const db = getDb();
      ensureStores(db);
      const channelId = db.settings.bankPublicChannelId;
      if (!channelId) return;
      const channel = await client.channels.fetch(channelId).catch(() => null);
      if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) return;
      let message = db.settings.bankPanelMessageId
        ? await channel.messages.fetch(db.settings.bankPanelMessageId).catch(() => null)
        : null;
      if (message) {
        await message.edit(publicBankPanel());
      } else {
        message = await channel.send(publicBankPanel());
        db.settings.bankPanelMessageId = message.id;
        await saveDb();
      }
      console.log('NIGHT CITY public bank panel refreshed.');
    } catch (error) {
      console.error('NIGHT CITY public bank panel refresh failed:', error);
    }
  });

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
            embeds: [embed('إعدادات البنك', '**قناة لوحة البنك العامة:** ' + (channelId ? '<#' + channelId + '>' : 'لم يتم تحديد قناة بعد.') + '\n\nحدد القناة التي ستظهر فيها لوحة البنك العامة للأعضاء. تفاصيل الحسابات والتحويلات تبقى داخل البنك وبشكل خاص.')],
            components: [row(button('bank_setup_public_channel', 'تحديد قناة العمليات', ButtonStyle.Primary, '📢'))]
          });
        }
        ensureAccount(db, i.user);
        await saveDb();
        return i.reply(panel(db, i.user.id));
      }

      if (i.isButton() && i.customId === 'bank_setup_public_channel') {
        if (!isAdmin(i.member)) return i.reply({ content: 'هذا الإعداد مخصص للإدارة.', ephemeral: true });
        const picker = new ChannelSelectMenuBuilder().setCustomId('bank_public_channel_select')
          .setPlaceholder('اختر قناة لوحة البنك وإعلانات العمليات')
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1);
        return i.reply({ ephemeral: true, embeds: [embed('قناة عمليات البنك', 'اختر قناة واحدة لنشر لوحة البنك العامة فقط. تفاصيل التحويلات لا تُنشر في القناة.')], components: [row(picker)] });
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
        return i.update({ embeds: [embed('تم نشر لوحة البنك', 'تم نشر لوحة البنك في ' + channel + '. كل عضو يفتح حسابه من الزر، وتظهر له خدماته في لوحة خاصة به. لن تُنشر تفاصيل التحويلات أو الصرف في القناة.')], components: [] });
      }

      if (i.isButton() && i.customId === 'bank_access_public') {
        if (!i.guild) return i.reply({ content: 'استخدم البنك من داخل السيرفر.', ephemeral: true });
        ensureAccount(db, i.user);
        await saveDb();
        return i.reply(panel(db, i.user.id));
      }

      if (i.isButton() && i.customId.startsWith('bank_open_account_')) {
        const panelOwner = i.customId.slice('bank_open_account_'.length);
        if (panelOwner !== i.user.id) return i.reply({ content: 'هذه اللوحة تخص عضوًا آخر.', ephemeral: true });
        ensureAccount(db, i.user);
        await saveDb();
        return i.update(panel(db, i.user.id));
      }

      if (i.isButton() && i.customId.startsWith('bank_balance_btn_')) {
        const panelOwner = i.customId.slice('bank_balance_btn_'.length);
        if (panelOwner !== i.user.id) return i.reply({ content: 'هذه لوحة البنك تخص عضوًا آخر. افتح /bank للوصول إلى لوحتك.', ephemeral: true });
        const transactions = (db.bankTransactions || []).filter(t => t.from === i.user.id || t.to === i.user.id).slice(0, 10);
        const history = transactions.length ? transactions.map(t => {
          const date = new Date(t.at).toLocaleString('ar-SA');
          const amountText = money(t.amount);
          if (t.type === 'transfer' && t.from === i.user.id) return '↗️ **تحويل صادر:** ' + amountText + ' — إلى <@' + t.to + '> (' + date + ')' + (t.note ? '\\n  الوصف: ' + t.note : '');
          if (t.type === 'transfer' && t.to === i.user.id) return '↙️ **تحويل وارد:** ' + amountText + ' — من <@' + t.from + '> (' + date + ')' + (t.note ? '\\n  الوصف: ' + t.note : '');
          if (t.type === 'spend') return '💸 **عملية صرف:** ' + amountText + ' (' + date + ')';
          if (t.type === 'deposit' || t.type === 'add') return '➕ **إيداع:** ' + amountText + ' (' + date + ')';
          return '**عملية بنكية:** ' + amountText + ' (' + date + ')';
        }).join('\\n') : 'لا توجد عمليات مسجلة حتى الآن.';
        return i.reply({ ephemeral: true, embeds: [embed('كشف الحساب البنكي', '**رقم الحساب:** ' + (profile(db, i.user.id)?.accountNumber || '—') + '\\n**رصيدك الحالي:** ' + money(balance(db, i.user.id)) + '\\n\\n**آخر العمليات (10):**\\n' + history)] });
      }

      if (i.isButton() && (i.customId.startsWith('bank_transfer_btn_') || i.customId.startsWith('bank_spend_btn_'))) {
        const isTransfer = i.customId.startsWith('bank_transfer_btn_');
        const panelOwner = i.customId.slice(isTransfer ? 'bank_transfer_btn_'.length : 'bank_spend_btn_'.length);
        if (panelOwner !== i.user.id) return i.reply({ content: 'هذه لوحة البنك تخص عضوًا آخر. افتح /bank للوصول إلى لوحتك.', ephemeral: true });
        const modal = new ModalBuilder().setCustomId(isTransfer ? 'bank_transfer_modal' : 'bank_spend_modal')
          .setTitle(isTransfer ? 'تحويل بنكي' : 'صرف من الحساب');
        if (isTransfer) modal.addComponents(row(new TextInputBuilder().setCustomId('recipient_id').setLabel('معرّف المستلم أو منشن العضو').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(30)));
        modal.addComponents(row(new TextInputBuilder().setCustomId('amount').setLabel('المبلغ بالريال السعودي').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(15)));
        if (isTransfer) modal.addComponents(row(new TextInputBuilder().setCustomId('note').setLabel('وصف التحويل (اختياري)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(80)));
        return i.showModal(modal);
      }

      if (i.isModalSubmit() && ['bank_transfer_modal', 'bank_spend_modal'].includes(i.customId)) {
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

          return i.reply({ ephemeral: true, embeds: [embed('تم تنفيذ التحويل', '**تم تحويل:** ' + money(amount) + '\n**إلى:** ' + recipient + '\n**رصيدك المتبقي:** ' + money(db.bankAccounts[i.user.id]) + '\n\n' + (!senderDm || !receiverDm ? 'تعذر إرسال إحدى الرسائل الخاصة؛ تحقق من إعدادات الخصوصية.' : 'تم إرسال إشعار للطرفين.'), 0x2ECC71)] });
        }

        db.bankAccounts[i.user.id] = senderBalance - amount;
        record(db, { type: 'spend', from: i.user.id, amount });
        await saveDb();
        logAction(i.user.id, 'صرف من الحساب البنكي', amount + ' ريال');
        const desc = '**صاحب العملية:** ' + i.user + '\n**المبلغ المصروف:** ' + money(amount) + '\n**الرصيد المتبقي:** ' + money(db.bankAccounts[i.user.id]);
        await dm(i.user, 'تم تنفيذ عملية الصرف', desc, 0x2ECC71);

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
