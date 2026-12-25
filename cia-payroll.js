const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, RoleSelectMenuBuilder
} = require('discord.js');

module.exports = function registerPayroll(client, deps) {
  const { getDb, saveDb, logAction, isAdmin } = deps;
  const DAY = 24 * 60 * 60 * 1000;
  const MAX_AMOUNT = 100000000;
  const pendingRoleRates = new Map();
  const money = n => Number(n || 0).toLocaleString('en-US') + ' ريال سعودي (SAR)';
  const embed = (title, description) =>
    new EmbedBuilder().setColor('#242428').setAuthor({ name: 'NIGHT CITY RP • COMMAND CENTER' })
      .setTitle(title).setDescription(description).setFooter({ text: 'NIGHT CITY RP • SECURE SYSTEM' }).setTimestamp();
  const row = (...items) => new ActionRowBuilder().addComponents(...items);
  const btn = (id, label, style = ButtonStyle.Secondary) =>
    new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);

  function stores(db) {
    db.sectorBudgets = db.sectorBudgets || {};
    db.salaryRates = db.salaryRates || {};
    db.payrollTransactions = db.payrollTransactions || [];
    db.bankAccounts = db.bankAccounts || {};
    db.staff = db.staff || {};
    db.gangs = db.gangs || [];
    db.sectors = db.sectors || [];
  }
  const key = (sector, rank) => String(sector).trim().toLowerCase() + '::' + String(rank).trim().toLowerCase();
  function allGroups(db) {
    return [...new Set([...db.sectors, ...db.gangs].map(x => String(x || '').trim()).filter(Boolean))];
  }
  function admin(i) {
    if (isAdmin(i.member)) return true;
    i.reply({ content: 'هذا الإجراء مخصص للإدارة العليا.', ephemeral: true }).catch(() => {});
    return false;
  }
  function dashboard(db) {
    const groups = allGroups(db);
    const budgetTotal = groups.reduce((n, name) => n + Number(db.sectorBudgets[name] || 0), 0);
    const rates = Object.keys(db.salaryRates).length;
    const last = db.payrollLastRunAt ? new Date(db.payrollLastRunAt).toLocaleString('ar-SA') : 'لم يتم الصرف بعد';
    return embed('NIGHT CITY | الرواتب وميزانيات القطاعات',
      '**إجمالي ميزانيات القطاعات والعصابات:** ' + money(budgetTotal) +
      '\n**الرواتب المحددة حسب القطاع والرتبة:** ' + rates +
      '\n**آخر صرف تلقائي:** ' + last +
      '\n**دورة الصرف:** كل 24 ساعة من ميزانية كل قطاع بشكل مستقل.' +
      '\n\nاختر الإجراء المطلوب من الأزرار أدناه.');
  }
  function dashboardRows() {
    return [
      row(btn('payroll_set_rate', 'تحديد راتب رتبة', ButtonStyle.Success), btn('payroll_add_budget', 'إضافة ميزانية', ButtonStyle.Primary)),
      row(btn('payroll_spend_budget', 'تسجيل مصروف', ButtonStyle.Secondary), btn('payroll_view_budgets', 'عرض الميزانيات', ButtonStyle.Primary)),
      row(btn('payroll_run_now', 'تنفيذ دورة الرواتب', ButtonStyle.Success), btn('payroll_history', 'سجل الرواتب', ButtonStyle.Secondary))
    ];
  }
  function groupSelect(customId, placeholder, db) {
    const groups = allGroups(db).slice(0, 25);
    if (!groups.length) return null;
    return new StringSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder)
      .addOptions(groups.map((name, i) => ({ label: name.slice(0, 100), value: String(i) })));
  }
  function groupName(db, value) {
    return allGroups(db)[Number(value)];
  }
  function listBudgets(db) {
    const groups = allGroups(db);
    if (!groups.length) return 'لا توجد قطاعات أو عصابات مسجلة.';
    return groups.map(name => '• **' + name + ':** ' + money(db.sectorBudgets[name] || 0)).join('\n');
  }
  function listRates(db) {
    const entries = Object.entries(db.salaryRates);
    if (!entries.length) return 'لم يتم تحديد رواتب للرتب بعد.';
    return entries.slice(0, 30).map(([k, amount]) => {
      const [sector, rank] = k.split('::');
      return '• **' + sector + ' / ' + rank + ':** ' + money(amount);
    }).join('\n');
  }
  async function runPayroll(reason = 'automatic') {
    const db = getDb(); stores(db);
    const now = Date.now();
    if (db.payrollLastRunAt && now - new Date(db.payrollLastRunAt).getTime() < DAY) {
      return { skipped: true, reason: 'لم يحن موعد دورة الـ24 ساعة بعد.' };
    }
    const grouped = new Map();
    for (const [userId, staff] of Object.entries(db.staff)) {
      if (!staff || !staff.sector || !staff.rank) continue;
      const amount = Number(db.salaryRates[key(staff.sector, staff.rank)] || 0);
      if (!Number.isSafeInteger(amount) || amount < 1) continue;
      const sector = String(staff.sector).trim();
      if (!grouped.has(sector)) grouped.set(sector, []);
      grouped.get(sector).push({ userId, amount, rank: staff.rank });
    }
    if (!grouped.size) return { skipped: true, reason: 'لم يتم تحديد رواتب للرتب بعد. حدّد الرواتب أولًا ثم تبدأ دورة الـ24 ساعة.' };
    let paid = 0, total = 0, skippedGroups = 0;
    const details = [];
    const notifications = [];
    for (const [sector, people] of grouped) {
      const due = people.reduce((sum, p) => sum + p.amount, 0);
      const available = Number(db.sectorBudgets[sector] || 0);
      if (available < due) {
        skippedGroups++;
        details.push(sector + ': لم تصرف الرواتب؛ الميزانية لا تكفي (' + money(available) + ' / المطلوب ' + money(due) + ').');
        continue;
      }
      db.sectorBudgets[sector] = available - due;
      for (const person of people) {
        db.bankAccounts[person.userId] = Number(db.bankAccounts[person.userId] || 0) + person.amount;
        db.payrollTransactions.unshift({
          type: 'salary', sector, rank: person.rank, userId: person.userId,
          amount: person.amount, cycleAt: new Date(now).toISOString(), reason
        });
        paid++; total += person.amount;
        notifications.push({ userId: person.userId, amount: person.amount, sector, rank: person.rank });
      }
      details.push(sector + ': ' + people.length + ' راتب — ' + money(due) + ' — المتبقي ' + money(db.sectorBudgets[sector]));
    }
    db.payrollLastRunAt = new Date(now).toISOString();
    db.payrollTransactions = db.payrollTransactions.slice(0, 500);
    await saveDb();
    for (const item of notifications) {
      try {
        const user = await client.users.fetch(item.userId);
        await user.send({ embeds: [embed('NIGHT CITY | تم إيداع راتبك',
          '**القطاع:** ' + item.sector + '\n**الرتبة:** ' + item.rank + '\n**المبلغ المودع:** ' + money(item.amount) + '\n**تم إيداع الراتب في حسابك البنكي.**', 0x2ECC71)] });
      } catch (error) { console.warn('Payroll DM could not be delivered to ' + item.userId); }
    }
    logAction(client.user?.id || 'system', reason === 'manual' ? 'صرف رواتب يدوي' : 'صرف رواتب تلقائي',
      'عدد المستفيدين: ' + paid + ' — الإجمالي: ' + money(total) + ' — مجموعات لم تصرف: ' + skippedGroups);
    return { skipped: false, paid, total, skippedGroups, details };
  }

  async function automaticCheck() {
    try {
      const db = getDb(); stores(db);
      if (!db.payrollLastRunAt || Date.now() - new Date(db.payrollLastRunAt).getTime() >= DAY) {
        const result = await runPayroll('automatic');
        if (!result.skipped && client.isReady()) {
          const channelId = db.settings?.logChannelId;
          const channel = channelId ? await client.channels.fetch(channelId).catch(() => null) : null;
          if (channel?.isTextBased() && channel.send) {
            await channel.send({ embeds: [embed('NIGHT CITY | تقرير صرف الرواتب',
              '**المستفيدون:** ' + result.paid + '\n**إجمالي الرواتب:** ' + money(result.total) +
              '\n**قطاعات لم تصرف بسبب نقص الميزانية:** ' + result.skippedGroups +
              (result.details.length ? '\n\n' + result.details.slice(0, 15).join('\n') : ''))] });
          }
        }
      }
    } catch (error) { console.error('Payroll automatic cycle failed:', error); }
  }

  client.once('clientReady', () => {
    automaticCheck();
    const timer = setInterval(automaticCheck, 60 * 1000);
    timer.unref?.();
  });

  client.on('interactionCreate', async i => {
    try {
      const db = getDb(); stores(db);
      if (i.isChatInputCommand() && i.commandName === 'payroll') {
        if (!admin(i)) return;
        return i.reply({ ephemeral: true, embeds: [dashboard(db)], components: dashboardRows() });
      }
      if (i.isChatInputCommand() && i.commandName === 'salary') {
        const staff = db.staff[i.user.id];
        if (!staff) return i.reply({ content: 'لا يوجد لك ملف موظف مسجل في النظام.', ephemeral: true });
        const amount = Number(db.salaryRates[key(staff.sector, staff.rank)] || 0);
        const history = db.payrollTransactions.filter(t => t.userId === i.user.id && t.type === 'salary').slice(0, 8);
        const historyText = history.length ? history.map(t => '• ' + money(t.amount) + ' — ' + new Date(t.cycleAt).toLocaleString('ar-SA')).join('\n') : 'لا توجد رواتب مصروفة مسجلة.';
        return i.reply({ ephemeral: true, embeds: [embed('كشف رواتبي',
          '**القطاع:** ' + staff.sector + '\n**الرتبة:** ' + staff.rank +
          '\n**الراتب المحدد:** ' + money(amount) +
          '\n**رصيد البنك الحالي:** ' + money(db.bankAccounts[i.user.id] || 0) +
          '\n\n**آخر الرواتب:**\n' + historyText)] });
      }
      if (i.isButton() && i.customId === 'payroll_open_btn') {
        if (!admin(i)) return;
        return i.reply({ ephemeral: true, embeds: [dashboard(db)], components: dashboardRows() });
      }
      if (i.isButton() && i.customId.startsWith('payroll_')) {
        if (!admin(i)) return;
        if (i.customId === 'payroll_view_budgets') {
          return i.reply({ ephemeral: true, embeds: [embed('ميزانيات القطاعات والعصابات', listBudgets(db) + '\n\n**الرواتب المحددة:**\n' + listRates(db))] });
        }
        if (i.customId === 'payroll_history') {
          const history = db.payrollTransactions.filter(t => t.type === 'salary').slice(0, 20).map(t =>
            '• <@' + t.userId + '> — ' + t.sector + ' / ' + t.rank + ' — ' + money(t.amount) + ' — ' + new Date(t.cycleAt || t.at).toLocaleString('ar-SA'));
          return i.reply({ ephemeral: true, embeds: [embed('سجل الرواتب', history.join('\n') || 'لا توجد عمليات رواتب مسجلة.')] });
        }
        if (i.customId === 'payroll_run_now') {
          await i.deferReply({ ephemeral: true });
          const result = await runPayroll('manual');
          if (result.skipped) return i.editReply({ content: result.reason });
          return i.editReply({ embeds: [embed('نتيجة صرف الرواتب',
            '**عدد المستفيدين:** ' + result.paid + '\n**الإجمالي:** ' + money(result.total) +
            '\n**مجموعات لم تصرف بسبب نقص الميزانية:** ' + result.skippedGroups +
            (result.details.length ? '\n\n' + result.details.slice(0, 15).join('\n') : ''))] });
        }
        const action = i.customId;
        const selector = groupSelect('payroll_group_' + action, 'اختر القطاع أو العصابة', db);
        if (!selector) return i.reply({ content: 'أضف القطاعات والعصابات أولًا من لوحة إدارة القطاعات.', ephemeral: true });
        return i.reply({ ephemeral: true, embeds: [embed('اختيار القطاع', 'حدد القطاع أو العصابة التي تريد إدارة ' + (action === 'payroll_set_rate' ? 'رواتبها' : 'ميزانيتها') + '.')] , components: [row(selector)] });
      }
      if (i.isStringSelectMenu() && i.customId.startsWith('payroll_group_')) {
        if (!admin(i)) return;
        const action = i.customId.slice('payroll_group_'.length);
        const sector = groupName(db, i.values[0]);
        if (!sector) return i.reply({ content: 'تعذر تحديد القطاع. أعد فتح لوحة الرواتب.', ephemeral: true });
        if (action === 'payroll_set_rate') {
          const rolePicker = new RoleSelectMenuBuilder()
            .setCustomId('payroll_pick_role')
            .setPlaceholder('اختر رتبة Discord التي تريد تحديد راتبها')
            .setMinValues(1)
            .setMaxValues(25);
          pendingRoleRates.set(i.user.id, { sector, guildId: i.guildId });
          return i.reply({
            ephemeral: true,
            embeds: [embed('اختيار رتبة Discord', 'اختر الرتبة مباشرة من قائمة رتب السيرفر، وبعدها أدخل مبلغ الراتب.')],
            components: [row(rolePicker)]
          });
        }
        const modal = new ModalBuilder().setCustomId(action === 'payroll_add_budget' ? 'payroll_budget_add_modal' : 'payroll_budget_spend_modal')
          .setTitle(action === 'payroll_add_budget' ? 'إضافة ميزانية قطاع' : 'تسجيل مصروف قطاع');
        modal.addComponents(
          row(new TextInputBuilder().setCustomId('sector').setLabel('القطاع').setStyle(TextInputStyle.Short).setRequired(true).setValue(sector).setMaxLength(80)),
          row(new TextInputBuilder().setCustomId('amount').setLabel('المبلغ بالريال السعودي').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12)),
          row(new TextInputBuilder().setCustomId('reason').setLabel('سبب العملية').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100))
        );
        return i.showModal(modal);
      }
      if (i.isRoleSelectMenu() && i.customId === 'payroll_pick_role') {
        if (!admin(i)) return;
        const pending = pendingRoleRates.get(i.user.id);
        const roles = await Promise.all(i.values.map(id => i.guild.roles.fetch(id).catch(() => null)));
        const selectedRoles = roles.filter(Boolean);
        if (!pending || pending.guildId !== i.guildId || !selectedRoles.length) {
          pendingRoleRates.delete(i.user.id);
          return i.reply({ content: 'انتهى اختيار الرتب أو تعذر العثور عليها. أعد المحاولة من لوحة الرواتب.', ephemeral: true });
        }
        pendingRoleRates.set(i.user.id, { ...pending, roleIds: selectedRoles.map(role => role.id), roleNames: selectedRoles.map(role => role.name) });
        const modal = new ModalBuilder().setCustomId('payroll_rate_modal').setTitle('تحديد راتب الرتب المحددة');
        modal.addComponents(
          row(new TextInputBuilder().setCustomId('amount').setLabel('الراتب الموحد لكل الرتب').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12))
        );
        return i.showModal(modal);
      }
      if (i.isModalSubmit() && i.customId === 'payroll_rate_modal') {
        if (!admin(i)) return;
        const pending = pendingRoleRates.get(i.user.id);
        if (!pending || pending.guildId !== i.guildId || !Array.isArray(pending.roleNames) || !pending.roleNames.length) {
          pendingRoleRates.delete(i.user.id);
          return i.reply({ content: 'انتهت جلسة اختيار الرتب. أعد تحديدها من لوحة الرواتب.', ephemeral: true });
        }
        pendingRoleRates.delete(i.user.id);
        const sector = pending.sector;
        const ranks = pending.roleNames;
        const raw = i.fields.getTextInputValue('amount').replace(/[\s,]/g, '');
        const amount = Number(raw);
        if (!sector || !ranks.length || !/^\d+$/.test(raw) || !Number.isSafeInteger(amount) || amount < 1 || amount > MAX_AMOUNT)
          return i.reply({ content: 'تحقق من المبلغ (من 1 إلى 100,000,000 ريال).', ephemeral: true });
        for (const rank of ranks) db.salaryRates[key(sector, rank)] = amount;
        await saveDb();
        logAction(i.user.id, 'تحديد رواتب رتب متعددة', sector + ' / ' + ranks.join('، ') + ' — ' + amount);
        return i.reply({ ephemeral: true, embeds: [embed('تم حفظ رواتب الرتب', '**القطاع:** ' + sector + '\n**الرتب:** ' + ranks.join('، ') + '\n**الراتب الموحد لكل رتبة كل 24 ساعة:** ' + money(amount))] });
      }
      if (i.isModalSubmit() && ['payroll_budget_add_modal', 'payroll_budget_spend_modal'].includes(i.customId)) {
        if (!admin(i)) return;
        const sector = i.fields.getTextInputValue('sector').trim();
        const raw = i.fields.getTextInputValue('amount').replace(/[\s,]/g, '');
        const amount = Number(raw);
        const reason = i.fields.getTextInputValue('reason').trim();
        if (!sector || !/^\d+$/.test(raw) || !Number.isSafeInteger(amount) || amount < 1 || amount > MAX_AMOUNT || !reason)
          return i.reply({ content: 'تحقق من القطاع والمبلغ والسبب. الحد الأعلى 100,000,000 ريال.', ephemeral: true });
        const isAdd = i.customId === 'payroll_budget_add_modal';
        const current = Number(db.sectorBudgets[sector] || 0);
        if (!isAdd && amount > current) return i.reply({ content: 'ميزانية القطاع لا تكفي لهذا المصروف.', ephemeral: true });
        db.sectorBudgets[sector] = current + (isAdd ? amount : -amount);
        db.payrollTransactions.unshift({ type: isAdd ? 'budget_add' : 'budget_spend', sector, amount, reason, userId: i.user.id, cycleAt: new Date().toISOString() });
        db.payrollTransactions = db.payrollTransactions.slice(0, 500);
        await saveDb(); logAction(i.user.id, isAdd ? 'إضافة ميزانية قطاع' : 'مصروف من ميزانية قطاع', sector + ' — ' + amount + ' — ' + reason);
        return i.reply({ ephemeral: true, embeds: [embed('تم تحديث ميزانية ' + sector,
          '**العملية:** ' + (isAdd ? 'إضافة' : 'مصروف') + '\n**المبلغ:** ' + money(amount) +
          '\n**السبب:** ' + reason + '\n**الرصيد المتبقي:** ' + money(db.sectorBudgets[sector]))] });
      }
    } catch (error) {
      console.error('NIGHT CITY payroll error:', error);
      if (i.isRepliable() && !i.replied && !i.deferred) await i.reply({ content: 'تعذر تنفيذ عملية الرواتب. راجع سجلات الاستضافة.', ephemeral: true }).catch(() => {});
      else if (i.isRepliable() && i.deferred) await i.editReply({ content: 'تعذر تنفيذ عملية الرواتب. راجع سجلات الاستضافة.' }).catch(() => {});
    }
  });
};
