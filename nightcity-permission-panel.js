const { Client, SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, RoleSelectMenuBuilder, ChannelSelectMenuBuilder, StringSelectMenuBuilder } = require('discord.js');

const sessions = new Map();
const PERMISSIONS = [
  ['ViewChannel','مشاهدة القناة'], ['SendMessages','إرسال الرسائل'],
  ['ReadMessageHistory','قراءة سجل الرسائل'], ['ManageMessages','إدارة الرسائل'],
  ['ManageChannels','إدارة القنوات'], ['ManageRoles','إدارة الرتب'],
  ['AttachFiles','إرفاق الملفات'], ['EmbedLinks','إضافة الروابط المضمنة'],
  ['UseApplicationCommands','استخدام أوامر التطبيقات'],
  ['Connect','الاتصال الصوتي'], ['Speak','التحدث']
];
const key = i => i.guildId + ':' + i.user.id;
function panel(s) {
  const e = new EmbedBuilder().setColor('#202020').setTitle('NIGHT CITY | ROLE & CHANNEL PERMISSIONS')
    .setDescription('اختر القنوات والرتب والصلاحيات، ثم اضغط حفظ وتطبيق.\n\n' +
      '**القنوات المحددة:** ' + s.channels.length + '\n**الرتب المحددة:** ' + s.roles.length +
      '\n**الصلاحيات المحددة:** ' + (s.permissions.length ? s.permissions.map(x => PERMISSIONS.find(p => p[0] === x)?.[1] || x).join('، ') : 'لم تحدد') +
      '\n**نوع التعديل:** ' + (s.mode === 'deny' ? 'منع الصلاحيات' : 'السماح بالصلاحيات') +
      '\n\nتنبيه: التعديل يطبق على الرتب والقنوات التي اخترتها فقط، ولا يحذف بقية إعدادات الصلاحيات.');
  const role = new RoleSelectMenuBuilder().setCustomId('ncpp_roles').setPlaceholder('اختر رتبة أو عدة رتب').setMinValues(1).setMaxValues(25);
  const channel = new ChannelSelectMenuBuilder().setCustomId('ncpp_channels').setPlaceholder('اختر قناة أو عدة قنوات').setMinValues(1).setMaxValues(25)
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ChannelType.GuildStageVoice);
  const perms = new StringSelectMenuBuilder().setCustomId('ncpp_permissions').setPlaceholder('اختر الصلاحيات (متعدد)').setMinValues(1).setMaxValues(PERMISSIONS.length)
    .addOptions(PERMISSIONS.map(([value,label]) => ({label, value})));
  const mode = new StringSelectMenuBuilder().setCustomId('ncpp_mode').setPlaceholder('اختر السماح أو المنع').addOptions(
    {label:'السماح بالصلاحيات المحددة',value:'allow'},
    {label:'منع الصلاحيات المحددة',value:'deny'}
  );
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ncpp_apply').setLabel('حفظ وتطبيق').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('ncpp_clear').setLabel('مسح الاختيارات').setStyle(ButtonStyle.Secondary)
  );
  return { embeds:[e], components:[
    new ActionRowBuilder().addComponents(role),
    new ActionRowBuilder().addComponents(channel),
    new ActionRowBuilder().addComponents(perms),
    new ActionRowBuilder().addComponents(mode),
    buttons
  ]};
}
function makeCommand() {
  return new SlashCommandBuilder().setName('nc-permissions')
    .setDescription('لوحة التحكم في صلاحيات الرتب والقنوات في NIGHT CITY')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles);
}
function install(client) {
  client.on('interactionCreate', async i => {
    if (!i.guild || !i.customId?.startsWith('ncpp_')) return;
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) {
      if (i.isRepliable()) return i.reply({content:'تحتاج صلاحية Manage Roles لاستخدام هذه اللوحة.',ephemeral:true});
      return;
    }
    const id = key(i);
    let s = sessions.get(id);
    if (!s && i.isChatInputCommand()) { s = {roles:[],channels:[],permissions:[],mode:'deny'}; sessions.set(id,s); }
    if (!s) return i.reply({content:'انتهت جلسة اللوحة. افتح /nc-permissions من جديد.',ephemeral:true});
    if (i.isRoleSelectMenu()) { s.roles = [...i.values]; return i.update(panel(s)); }
    if (i.isChannelSelectMenu()) { s.channels = [...i.values]; return i.update(panel(s)); }
    if (i.isStringSelectMenu() && i.customId === 'ncpp_permissions') { s.permissions = [...i.values]; return i.update(panel(s)); }
    if (i.isStringSelectMenu() && i.customId === 'ncpp_mode') { s.mode = i.values[0]; return i.update(panel(s)); }
    if (i.isButton() && i.customId === 'ncpp_clear') {
      s.roles=[]; s.channels=[]; s.permissions=[]; s.mode='deny';
      return i.update(panel(s));
    }
    if (i.isButton() && i.customId === 'ncpp_apply') {
      if (!s.roles.length || !s.channels.length || !s.permissions.length)
        return i.reply({content:'حدد رتبة واحدة على الأقل، وقناة واحدة على الأقل، وصلاحية واحدة على الأقل.',ephemeral:true});
      await i.deferUpdate();
      const guild = i.guild;
      const me = guild.members.me || await guild.members.fetchMe();
      if (!me.permissions.has(PermissionFlagsBits.ManageRoles) || !me.permissions.has(PermissionFlagsBits.ManageChannels))
        return i.followUp({content:'البوت يحتاج Manage Roles وManage Channels.',ephemeral:true});
      let changed=0, skipped=0;
      const values = Object.fromEntries(s.permissions.map(p => [p, s.mode === 'allow']));
      for (const channelId of s.channels) {
        const channel = await guild.channels.fetch(channelId).catch(()=>null);
        if (!channel || !channel.permissionOverwrites) { skipped++; continue; }
        for (const roleId of s.roles) {
          const role = await guild.roles.fetch(roleId).catch(()=>null);
          if (!role || role.managed || role.position >= me.roles.highest.position) { skipped++; continue; }
          try {
            await channel.permissionOverwrites.edit(role, values, {reason:'NIGHT CITY permission panel'});
            changed++;
          } catch (err) { skipped++; console.error('[nc-permissions] overwrite failed',err.message); }
        }
      }
      sessions.delete(id);
      return i.followUp({embeds:[new EmbedBuilder().setColor('#202020').setTitle('NIGHT CITY | تم تنفيذ التعديل')
        .setDescription('تم تحديث **'+changed+'** إعداد صلاحية.'+(skipped?'\nتعذر تعديل '+skipped+' حالة بسبب التسلسل الإداري أو نوع القناة أو الصلاحيات.':'')+
        '\n\nالتعديل شمل الاختيارات المحددة فقط.')],ephemeral:true});
    }
  });
  client.on('interactionCreate', async i => {
    if (!i.isChatInputCommand() || i.commandName !== 'nc-permissions') return;
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) return i.reply({content:'هذا الأمر للإدارة المخولة فقط.',ephemeral:true});
    const s={roles:[],channels:[],permissions:[],mode:'deny'};
    sessions.set(key(i),s);
    return i.reply({...panel(s),ephemeral:true});
  });
}
if (!Client.prototype.__ncPermissionPanelHooked) {
  const originalLogin=Client.prototype.login;
  Client.prototype.login=function(...args){
    if(!this.__ncPermissionPanelInstalled){
      this.__ncPermissionPanelInstalled=true;
      install(this);
      this.once('ready',async()=>{
        for(const guild of this.guilds.cache.values()){
          try {
            const data=makeCommand().toJSON();
            const commands=await guild.commands.fetch();
            const found=commands.find(c=>c.name===data.name);
            if(found) await guild.commands.edit(found.id,data); else await guild.commands.create(data);
          } catch(error){console.error('[nc-permissions] registration failed:',guild.id,error.message);}
        }
      });
    }
    return originalLogin.apply(this,args);
  };
  Client.prototype.__ncPermissionPanelHooked=true;
}
