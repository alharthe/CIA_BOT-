const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const CIA_COLOR = '#212121';
const ROLE_FRAME = '『✦・';
const ROLE_END = '・✦』';
const PALETTE = ['#FF1744','#FF6D00','#FFAB00','#C6FF00','#76FF03','#00E676','#1DE9B6','#00E5FF','#00B0FF','#2979FF','#3D5AFE','#651FFF','#D500F9','#F50057','#FF4081','#FF9100','#AEEA00','#64DD17','#00BFA5','#00B8D4','#0091EA','#304FFE','#7C4DFF','#E040FB','#FF5252','#FFAB40','#EEFF41','#B2FF59','#69F0AE','#84FFFF','#80D8FF','#8C9EFF','#B388FF','#EA80FC','#FF80AB'];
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
  // Preserve any role that already has a custom department/sector color.
  // Only roles with Discord's default color (0) are eligible for palette colors.
  const alreadyColored = regular.filter(role => role.color !== 0);
  const uncolored = regular.filter(role => role.color === 0);
  return { manageable, cia, regular, alreadyColored, uncolored, skipped: guild.roles.cache.size - 1 - manageable.length };
}
async function apply(guild, data) {
  const me = guild.members.me || await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('البوت يحتاج صلاحية Manage Roles، ويجب رفع رتبته فوق الرتب المطلوب تعديلها.');
  let renamed=0, recolored=0, failed=0;
  for (const role of data.regular) {
    try {
      const name=styledName(role), edit={};
      if (role.name !== name) edit.name=name;
      // Existing custom colors identify departments/sectors; never overwrite them.
      if (role.color === 0) {
        const index=data.uncolored.findIndex(r=>r.id===role.id);
        const color=PALETTE[(index < 0 ? 0 : index) % PALETTE.length];
        if (role.hexColor.toUpperCase() !== color) edit.color=color;
      }
      if (Object.keys(edit).length) { await role.edit(edit,{reason:'NIGHT CITY role styling; preserve existing department colors'}); if(edit.name) renamed++; if(edit.color) recolored++; }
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
function install(client) {
  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand() || i.commandName !== 'roles-nc') return;
    if (!isAdmin(i)) return i.reply({content:'هذا الأمر مخصص للإدارة فقط.',ephemeral:true});
    await i.deferReply({ephemeral:true});
    try {
      const data=await inspect(i.guild);
      if(i.options.getSubcommand()==='preview') {
        const examples=[...data.manageable].slice(0,16).map(r=>'• '+r.name+' ← '+styledName(r)).join('\n');
        const embed=new EmbedBuilder().setColor(CIA_COLOR).setTitle('NIGHT CITY // ROLES SYSTEM')
          .setDescription('هذا الأمر مخصص للرتب فقط.\n\n**الرتب القابلة للتعديل:** '+data.manageable.length+'\n**رتب بألوان محفوظة (لن تتغير):** '+data.alreadyColored.length+'\n**رتب بلا لون مخصص (قد تحصل على لون):** '+data.uncolored.length+'\n**رتب C.I.A (فحمي):** '+data.cia.length+'\n**رتب متجاوزة/مدارة/غير قابلة للتعديل:** '+data.skipped+'\n\n**معاينة الأسماء:**\n'+(examples||'لا توجد رتب قابلة للتعديل.')+'\n\nسيتم تنسيق أسماء الرتب، مع الحفاظ على كل لون مخصص موجود مسبقًا وعدم استبداله. الألوان الزاهية تُمنح فقط للرتب التي لا تملك لونًا مخصصًا، وتبقى رتب C.I.A فحمية #212121. لا يتم تعديل القنوات أو الأقسام أو الصلاحيات أو ترتيب الرتب.')
          .setFooter({text:'NIGHT CITY RP • ROLES ONLY'});
        return i.editReply({embeds:[embed]});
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
