const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AuditLogEvent, PermissionFlagsBits } = require('discord.js');
const CIA_COLOR = '#212121';
const ROLE_FRAME = '『✦・';
const ROLE_END = '・✦』';
function vibrantColor(index) {
  const hue = (index * 137.508 + 8) % 360;
  const s = 0.94, l = 0.58;
  const chroma = (1 - Math.abs(2*l - 1)) * s;
  const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
  const m = l - chroma / 2;
  let rgb;
  if (hue < 60) rgb=[chroma,x,0];
  else if (hue < 120) rgb=[x,chroma,0];
  else if (hue < 180) rgb=[0,chroma,x];
  else if (hue < 240) rgb=[0,x,chroma];
  else if (hue < 300) rgb=[x,0,chroma];
  else rgb=[chroma,0,x];
  return '#' + rgb.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('').toUpperCase();
}
function cleanName(name) {
  return Array.from(String(name || '').replace(/^『✦・|・✦』$/g, '')).map(ch => {
    const cp = ch.codePointAt(0);
    return cp >= 0x1D5D4 && cp <= 0x1D5ED ? String.fromCharCode(cp - 0x1D5D4 + 65) : ch;
  }).join('').trim();
}
function boldLatin(value) { return value.replace(/[A-Z]/g, ch => String.fromCodePoint(ch.charCodeAt(0) + 0x1D5D4 - 65)); }
function styledName(role) {
  const base = cleanName(role.name).toUpperCase();
  const label = boldLatin(base);
  return ROLE_FRAME + Array.from(label).slice(0, 100 - ROLE_FRAME.length - ROLE_END.length).join('') + ROLE_END;
}
function isCia(role) { return /C\.?I\.?A|CIA|الاستخبارات/i.test(role.name || ''); }
function isAdmin(i) { return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator)); }
function command() {
  return new SlashCommandBuilder().setName('roles-nc')
    .setDescription('تنسيق أسماء وألوان رتب NIGHT CITY فقط')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(s => s.setName('preview').setDescription('معاينة تنسيق الرتب قبل التطبيق'))
    .addSubcommand(s => s.setName('apply').setDescription('تطبيق زخرفة وألوان الرتب فقط'));
}
async function inspect(guild) {
  await guild.roles.fetch();
  const me = guild.members.me || await guild.members.fetchMe();
  const manageable = [...guild.roles.cache.values()]
    .filter(role => role.id !== guild.id && !role.managed && role.editable && role.position < me.roles.highest.position)
    .sort((a,b) => a.position - b.position || a.id.localeCompare(b.id));
  const cia = manageable.filter(isCia);
  const regular = manageable.filter(role => !isCia(role));
  return { manageable, cia, regular, skipped: guild.roles.cache.size - 1 - manageable.length };
}
async function apply(guild, data) {
  const me = guild.members.me || await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('البوت يحتاج صلاحية Manage Roles، ويجب رفع رتبته فوق الرتب المطلوب تعديلها.');
  let renamed=0, recolored=0, failed=0;
  for (const [index, role] of data.regular.entries()) {
    try {
      const name=styledName(role), color=vibrantColor(index), edit={};
      if (role.name !== name) edit.name=name;
      // Every non-C.I.A role receives a distinct vivid color, replacing any previous color.
      if (role.hexColor.toUpperCase() !== color) edit.color=color;
      if (Object.keys(edit).length) { await role.edit(edit,{reason:'NIGHT CITY premium vibrant role colors'}); if(edit.name) renamed++; if(edit.color) recolored++; }
    } catch(e) { failed++; console.error('[roles-nc] role update failed',role.id,e.message); }
  }
  for (const role of data.cia) {
    try {
      const name=styledName(role), edit={};
      if(role.name!==name) edit.name=name;
      if(role.hexColor.toUpperCase()!==CIA_COLOR) edit.color=CIA_COLOR;
      if(Object.keys(edit).length) { await role.edit(edit,{reason:'NIGHT CITY C.I.A monochrome styling'}); if(edit.name) renamed++; if(edit.color) recolored++; }
    } catch(e) { failed++; console.error('[roles-nc] CIA role update failed',role.id,e.message); }
  }
  return {renamed,recolored,failed};
}
async function restorePreviousColors(guild, client) {
  const me = guild.members.me || await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
    throw new Error('البوت يحتاج صلاحية View Audit Log حتى يقرأ سجل الألوان القديمة.');
  }
  const audit = await guild.fetchAuditLogs({ type: AuditLogEvent.RoleUpdate, limit: 100 });
  const changesByRole = new Map();
  // Oldest matching bot color edit contains the pre-NIGHT-CITY color.
  for (const entry of [...audit.entries.values()].reverse()) {
    if (entry.executor?.id !== client.user.id) continue;
    if (!/NIGHT CITY (premium vibrant role colors|C\\.I\\.A monochrome styling)/.test(entry.reason || '')) continue;
    const colorChange = entry.changes?.find(change => change.key === 'color' && Object.prototype.hasOwnProperty.call(change, 'old'));
    if (!colorChange || changesByRole.has(entry.targetId)) continue;
    changesByRole.set(entry.targetId, colorChange.old);
  }
  let restored = 0, skipped = 0, failed = 0;
  for (const [roleId, oldColor] of changesByRole) {
    try {
      const role = await guild.roles.fetch(roleId);
      if (!role || role.managed || !role.editable || role.position >= me.roles.highest.position) { skipped++; continue; }
      await role.edit({ color: oldColor }, { reason: 'NIGHT CITY restore previous role color' });
      restored++;
    } catch (error) {
      failed++;
      console.error('[roles-nc] color restore failed', roleId, error.message);
    }
  }
  return { restored, skipped, failed, found: changesByRole.size };
}
function install(client) {
  client.on('interactionCreate', async i => {
    if (i.isButton() && i.customId === 'roles_nc_restore_colors') {
      if (!isAdmin(i)) return i.reply({ content: 'هذا الزر مخصص للإدارة فقط.', ephemeral: true });
      await i.deferReply({ ephemeral: true });
      try {
        const out = await restorePreviousColors(i.guild, client);
        return i.editReply({ content:
          '**NIGHT CITY // OLD ROLE COLORS RESTORE**\\n' +
          'تمت استعادة الألوان القديمة: **' + out.restored + '**\\n' +
          'رتب تم تجاوزها لعدم إمكانية تعديلها: **' + out.skipped + '**\\n' +
          'عمليات تعذر تنفيذها: **' + out.failed + '**\\n' +
          (out.found ? '' : 'لم أجد تغييرات ألوان سابقة مسجلة من البوت في سجل Discord؛ لم أضع ألواناً تخمينية.')
        });
      } catch (e) {
        console.error('[roles-nc] restore failed:', e);
        return i.editReply({ content: 'تعذرت استعادة الألوان: ' + e.message });
      }
    }
    if (!i.isChatInputCommand() || i.commandName !== 'roles-nc') return;
    if (!isAdmin(i)) return i.reply({content:'هذا الأمر مخصص للإدارة فقط.',ephemeral:true});
    await i.deferReply({ephemeral:true});
    try {
      const data=await inspect(i.guild);
      if(i.options.getSubcommand()==='preview') {
        const examples=[...data.manageable].slice(0,16).map(r=>'• '+r.name+' ← '+styledName(r)).join('\n');
        const embed=new EmbedBuilder().setColor(CIA_COLOR).setTitle('NIGHT CITY // ROLES SYSTEM')
          .setDescription('هذا الأمر مخصص للرتب فقط.\n\n**الرتب القابلة للتعديل:** '+data.manageable.length+'\n**رتب ستحصل على ألوان متوهجة:** '+data.regular.length+'\n**رتب C.I.A (فحمي):** '+data.cia.length+'\n**رتب متجاوزة/مدارة/غير قابلة للتعديل:** '+data.skipped+'\n\n**معاينة الأسماء:**\n'+(examples||'لا توجد رتب قابلة للتعديل.')+'\n\nسيتم تنسيق أسماء الرتب وتلوين جميع الرتب العامة بألوان زاهية ومتنوعة حتى لو كان لها لون سابق. تبقى رتب C.I.A باللون الفحمي #212121. Discord لا يدعم تأثير توهج فعلي لألوان الرتب؛ سيتم استخدام ألوان قوية وواضحة مع زخرفة الأسماء. لا يتم تعديل القنوات أو الأقسام أو الصلاحيات أو ترتيب الرتب.')
          .setFooter({text:'NIGHT CITY RP • ROLES ONLY'});
        const restoreRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('roles_nc_restore_colors').setLabel('RESTORE OLD ROLE COLORS').setEmoji('♻️').setStyle(ButtonStyle.Success));
        return i.editReply({embeds:[embed], components:[restoreRow]});
      }
      const out=await apply(i.guild,data);
      const embed=new EmbedBuilder().setColor(CIA_COLOR).setTitle('NIGHT CITY // ROLES UPDATED')
        .setDescription('**تم الانتهاء من معالجة الرتب فقط.**\nالأسماء المزخرفة: '+out.renamed+'\nالألوان المعدلة: '+out.recolored+'\nالرتب التي تعذر تعديلها: '+out.failed+'\n\nلم يتم لمس القنوات أو الأقسام أو الرسائل أو الصلاحيات.');
      return i.editReply({embeds:[embed]});
    } catch(e) {
      console.error('[roles-nc] command failed:',e);
      return i.editReply({content:'تعذر تنفيذ أمر الرتب: '+e.message});
    }
  });
}
const Client=require('discord.js').Client;
if(!Client.prototype.__nightCityRolesHooked) {
  const originalLogin=Client.prototype.login;
  Client.prototype.login=function(...args) {
    if(!this.__nightCityRolesInstalled) {
      this.__nightCityRolesInstalled=true;
      install(this);
      this.once('ready',async()=>{
        for(const guild of this.guilds.cache.values()) {
          try {
            const existing=await guild.commands.fetch();
            const data=command().toJSON();
            const found=existing.find(c=>c.name===data.name);
            if(found) await guild.commands.edit(found.id,data);
            else await guild.commands.create(data);
            console.log('[roles-nc] registered dedicated roles command in',guild.id);
          } catch(e) { console.error('[roles-nc] registration failed:',guild.id,e.message); }
        }
      });
    }
    return originalLogin.apply(this,args);
  };
  Client.prototype.__nightCityRolesHooked=true;
}
