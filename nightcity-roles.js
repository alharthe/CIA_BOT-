const fs = require('node:fs');
const path = require('node:path');
const { Client, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, PermissionFlagsBits, PermissionsBitField } = require('discord.js');
const DATA_FILE = process.env.ROLE_MANAGER_DATA_FILE || path.join(process.env.RAILWAY_PROJECT_ID ? '/data' : __dirname, 'nightcity-role-manager.json');
const GROUPS = ['A','B','C'];
const sessions = new Map();
const FLAGS = [
 ['ViewChannels','عرض القنوات'],['ManageChannels','إدارة القنوات'],['ManageRoles','إدارة الرتب'],
 ['ManageWebhooks','إدارة Webhooks'],['CreateInstantInvite','إنشاء دعوات'],['SendMessages','إرسال الرسائل'],
 ['ManageMessages','إدارة الرسائل'],['EmbedLinks','إرفاق الروابط'],['AttachFiles','إرفاق الملفات'],
 ['ReadMessageHistory','قراءة السجل'],['MentionEveryone','منشن الجميع'],['UseExternalEmojis','إيموجي خارجي'],
 ['Connect','دخول الصوت'],['Speak','التحدث'],['MuteMembers','كتم الأعضاء'],['DeafenMembers','إخفاء صوت الأعضاء'],
 ['MoveMembers','نقل الأعضاء'],['ChangeNickname','تغيير الاسم'],['ManageNicknames','إدارة الأسماء'],
 ['KickMembers','طرد الأعضاء'],['BanMembers','حظر الأعضاء'],['ModerateMembers','إجراءات الإشراف']
].filter(([k]) => PermissionFlagsBits[k] !== undefined);
let db = { guilds: {} };
function load(){ try { fs.mkdirSync(path.dirname(DATA_FILE),{recursive:true}); if(fs.existsSync(DATA_FILE)) db={...db,...JSON.parse(fs.readFileSync(DATA_FILE,'utf8'))}; } catch(e){console.error('[role-manager] load',e.message);} }
function save(){ try { fs.mkdirSync(path.dirname(DATA_FILE),{recursive:true}); fs.writeFileSync(DATA_FILE,JSON.stringify(db,null,2)); } catch(e){console.error('[role-manager] save',e.message);} }
function data(id){ db.guilds[id] ||= {A:[],B:[],C:[]}; for(const g of GROUPS) db.guilds[id][g] ||= []; return db.guilds[id]; }
function sess(i){ const k=i.guildId+':'+i.user.id; if(!sessions.has(k)) sessions.set(k,{group:'A',roleId:null,flags:[]}); return sessions.get(k); }
function admin(i){ return Boolean(i.memberPermissions?.has(PermissionFlagsBits.Administrator)); }
function panel(i){ const s=sess(i), roles=data(i.guildId)[s.group].map(id=>i.guild.roles.cache.get(id)).filter(Boolean);
 const d=data(i.guildId), sections=d.sections[s.group]; const shown=new Set(); const blocks=sections.map(sec=>{const rs=sec.roles.map(id=>i.guild.roles.cache.get(id)).filter(Boolean);rs.forEach(r=>shown.add(r.id));return rs.length?'**'+sec.title+'**\n'+rs.map(r=>'• <@&'+r.id+'>').join('\n'):null;}).filter(Boolean); const loose=roles.filter(r=>!shown.has(r.id)); if(loose.length)blocks.push('**OTHER ROLES**\n'+loose.map(r=>'• <@&'+r.id+'>').join('\n')); const list=blocks.join('\n\n━━━━━━━━━━━━\n\n')||'لا توجد رتب في هذا القسم.';
 return {embeds:[new EmbedBuilder().setColor(0x171717).setTitle('NIGHT CITY // ROLE CONTROL').setDescription('**القسم: ROLES '+s.group+'**\n**عدد الرتب: '+roles.length+'**\n\n'+list).setFooter({text:'NIGHT CITY RP • ROLE MANAGEMENT'})],
 components:[
 new ActionRowBuilder().addComponents(...GROUPS.map(g=>new ButtonBuilder().setCustomId('ncrm_g_'+g).setLabel('ROLES '+g).setStyle(s.group===g?ButtonStyle.Primary:ButtonStyle.Secondary))),
 new ActionRowBuilder().addComponents(
 new ButtonBuilder().setCustomId('ncrm_add').setLabel('إضافة').setEmoji('➕').setStyle(ButtonStyle.Success),
 new ButtonBuilder().setCustomId('ncrm_del').setLabel('حذف').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
 new ButtonBuilder().setCustomId('ncrm_perms').setLabel('صلاحيات').setEmoji('⚙️').setStyle(ButtonStyle.Secondary)),\n new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ncrm_bulk').setLabel('إضافة كل الرتب').setEmoji('📋').setStyle(ButtonStyle.Primary))
 ]}; }
function opts(i){return data(i.guildId)[sess(i).group].map(id=>i.guild.roles.cache.get(id)).filter(Boolean).slice(0,25).map(r=>({label:r.name.slice(0,100),value:r.id}));}
function command(){return new SlashCommandBuilder().setName('server-roles').setDescription('لوحة إضافة وحذف وإدارة صلاحيات الرتب').setDefaultMemberPermissions(PermissionFlagsBits.Administrator);}
function install(client){
 client.on('interactionCreate',async i=>{try{
  if(i.isChatInputCommand()&&i.commandName==='server-roles'){
   if(!admin(i))return i.reply({content:'هذا الأمر للإدارة العليا فقط.',ephemeral:true});
   await i.deferReply({ephemeral:true}); await i.guild.roles.fetch(); return i.editReply(panel(i));
  }
  if(i.isButton()&&i.customId.startsWith('ncrm_')){
   if(!admin(i))return i.reply({content:'هذا الإجراء للإدارة العليا فقط.',ephemeral:true});
   const s=sess(i);
   if(i.customId==='ncrm_bulk'){\n    const m=new ModalBuilder().setCustomId('ncrm_bulk_modal').setTitle('إضافة هيكل الرتب كاملًا');\n    m.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('role_structure').setLabel('العناوين والرتب (كل رتبة بسطر)') .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(4000).setPlaceholder('[LEADERS]\\nPresident\\nDirector\\n---\\n[OFFICERS]\\nCaptain\\nLieutenant')));\n    return i.showModal(m);\n   }\n   if(i.customId==='ncrm_add'){
    const m=new ModalBuilder().setCustomId('ncrm_add_modal').setTitle('إضافة رتبة إلى ROLES '+s.group);
    m.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('role_name').setLabel('اسم الرتبة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)));
    return i.showModal(m);
   }
   await i.deferUpdate();
   if(i.customId.startsWith('ncrm_g_')){s.group=i.customId.slice(7);return i.editReply(panel(i));}
   if(i.customId==='ncrm_del'||i.customId==='ncrm_perms'){
    const o=opts(i); if(!o.length)return i.followUp({content:'لا توجد رتب في ROLES '+s.group+'.',ephemeral:true});
    const isDel=i.customId==='ncrm_del';
    return i.followUp({content:isDel?'اختر الرتبة التي تريد حذفها:':'اختر الرتبة التي تريد تعديل صلاحياتها:',
     components:[new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(isDel?'ncrm_delete_select':'ncrm_perm_role').setPlaceholder('اختر رتبة').addOptions(o))],ephemeral:true});
   }
   if(i.customId==='ncrm_grant'||i.customId==='ncrm_revoke'){
    const role=await i.guild.roles.fetch(s.roleId).catch(()=>null); if(!role)return i.followUp({content:'الرتبة غير موجودة.',ephemeral:true});
    const bits=s.flags.map(k=>PermissionFlagsBits[k]).filter(v=>v!==undefined); if(!bits.length)return i.followUp({content:'حدد الصلاحيات أولاً.',ephemeral:true});
    const p=new PermissionsBitField(role.permissions.bitfield); const next=i.customId==='ncrm_grant'?p.add(...bits):p.remove(...bits);
    await role.setPermissions(next,'NIGHT CITY role manager');
    return i.followUp({content:'تم تحديث صلاحيات **'+role.name+'**.',ephemeral:true});
   }
  }
  if(i.isModalSubmit()&&i.customId==='ncrm_add_modal'){
   if(!admin(i))return i.reply({content:'هذا الإجراء للإدارة العليا فقط.',ephemeral:true});
   await i.deferReply({ephemeral:true}); const s=sess(i),name=i.fields.getTextInputValue('role_name').trim();
   if(!name)return i.editReply('اكتب اسم الرتبة.'); const role=await i.guild.roles.create({name,permissions:[],reason:'NIGHT CITY role manager'});
   data(i.guildId)[s.group].push(role.id); data(i.guildId).sections[s.group].push({title:'MANUAL',roles:[role.id]}); save(); return i.editReply({content:'تم إنشاء **'+role.name+'** داخل ROLES '+s.group+'.',...panel(i)});
  }

  if(i.isModalSubmit()&&i.customId==='ncrm_bulk_modal'){
   if(!admin(i))return i.reply({content:'هذا الإجراء للإدارة العليا فقط.',ephemeral:true});
   await i.deferReply({ephemeral:true});
   const s=sess(i), raw=i.fields.getTextInputValue('role_structure');
   const sections=[]; let current=null;
   for(const rawLine of raw.split(/\\r?\\n/)){
    const line=rawLine.trim(); if(!line)continue;
    if(/^[-_=]{3,}$/.test(line)) { current=null; continue; }
    const heading=line.match(/^\\[(.{1,80})\\]$/)||line.match(/^#\\s*(.{1,80})$/);
    if(heading){current={title:heading[1].trim(),names:[]};sections.push(current);continue;}
    if(!current){current={title:'GENERAL',names:[]};sections.push(current);}
    current.names.push(line);
   }
   const cleaned=sections.map(x=>({...x,names:[...new Set(x.names)].filter(Boolean)})).filter(x=>x.names.length);
   const total=cleaned.reduce((n,x)=>n+x.names.length,0);
   if(!total)return i.editReply('ما لقيت رتب. اكتب العنوان بين [ ]، وكل رتبة في سطر، وافصل بين الأقسام بـ --- .');
   if(i.guild.roles.cache.size+total>250)return i.editReply('عدد الرتب المطلوب يتجاوز الحد المسموح به في Discord (250 رتبة).');
   if(total>80)return i.editReply('الحد الأقصى في العملية الواحدة 80 رتبة. قسّم الهيكل على أكثر من عملية.');
   const d=data(i.guildId), created=[], failures=[];
   for(const sec of cleaned){
    const ids=[];
    for(const name of sec.names){
     try{const role=await i.guild.roles.create({name:name.slice(0,100),permissions:[],reason:'NIGHT CITY bulk role structure'});ids.push(role.id);d[s.group].push(role.id);created.push({name:role.name,id:role.id});}
     catch(e){failures.push(name+': '+e.message);}
    }
    if(ids.length)d.sections[s.group].push({title:sec.title,roles:ids});
   }
   save();
   const summary=cleaned.map(sec=>{const made=created.filter(r=>sec.names.includes(r.name)).map(r=>'• '+r.name);return made.length?'**'+sec.title+'**\\n'+made.join('\\n'):null;}).filter(Boolean).join('\\n\\n━━━━━━━━━━━━\\n\\n');
   const embed=new EmbedBuilder().setColor(0x171717).setTitle('BULK ROLE CREATION').setDescription('تم إنشاء '+created.length+' رتبة داخل ROLES '+s.group+'.\\n\\n'+(summary||'')).setFooter({text:'NIGHT CITY RP'});
   if(failures.length)embed.addFields({name:'تعذر إنشاء بعض الرتب',value:failures.slice(0,8).join('\\n').slice(0,1024)});
   return i.editReply({embeds:[embed],...panel(i)});
  }
\n  if(i.isStringSelectMenu()&&i.customId==='ncrm_delete_select'){
   if(!admin(i))return i.reply({content:'للإدارة العليا فقط.',ephemeral:true}); await i.deferUpdate();
   const s=sess(i),id=i.values[0],d=data(i.guildId); if(!d[s.group].includes(id))return i.followUp({content:'الرتبة ليست ضمن هذا القسم.',ephemeral:true});
   const role=await i.guild.roles.fetch(id).catch(()=>null); if(role)await role.delete('NIGHT CITY role manager selected deletion');
   d[s.group]=d[s.group].filter(x=>x!==id); d.sections[s.group]=d.sections[s.group].map(sec=>({...sec,roles:sec.roles.filter(x=>x!==id)})).filter(sec=>sec.roles.length); save(); return i.editReply({content:role?'تم حذف رتبة **'+role.name+'**.':'تم تنظيف الرتبة غير الموجودة من القائمة.',components:[]});
  }
  if(i.isStringSelectMenu()&&i.customId==='ncrm_perm_role'){
   if(!admin(i))return i.reply({content:'للإدارة العليا فقط.',ephemeral:true}); await i.deferUpdate();
   const s=sess(i); s.roleId=i.values[0]; s.flags=[]; const role=await i.guild.roles.fetch(s.roleId).catch(()=>null);
   if(!role)return i.editReply({content:'الرتبة غير موجودة.',components:[]});
   return i.editReply({content:'الرتبة: **'+role.name+'**\nحدد الصلاحيات ثم اضغط منح أو سحب.',
    components:[
     new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('ncrm_flags').setPlaceholder('اختر الصلاحيات').setMinValues(1).setMaxValues(FLAGS.length).addOptions(FLAGS.map(([k,label])=>({label,value:k})))),
     new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ncrm_grant').setLabel('منح الصلاحيات').setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId('ncrm_revoke').setLabel('سحب الصلاحيات').setStyle(ButtonStyle.Danger))
    ]});
  }
  if(i.isStringSelectMenu()&&i.customId==='ncrm_flags'){
   if(!admin(i))return i.reply({content:'للإدارة العليا فقط.',ephemeral:true}); await i.deferUpdate(); sess(i).flags=i.values;
   return i.followUp({content:'تم تحديد '+i.values.length+' صلاحية. اختر منح أو سحب.',ephemeral:true});
  }
 }catch(e){console.error('[role-manager] interaction error',e);const msg='تعذر تنفيذ العملية: '+(e.message||'خطأ');if(i.deferred||i.replied)await i.followUp({content:msg,ephemeral:true}).catch(()=>{});else await i.reply({content:msg,ephemeral:true}).catch(()=>{});}});
 client.once('ready',async()=>{load();for(const guild of client.guilds.cache.values())try{const existing=await guild.commands.fetch();const d=command().toJSON();const found=existing.find(c=>c.name===d.name);if(found)await guild.commands.edit(found.id,d);else await guild.commands.create(d);console.log('[role-manager] registered /server-roles',guild.id);}catch(e){console.error('[role-manager] register',guild.id,e.message);}});
}
if(!Client.prototype.__nightCityRoleManagerHooked){const original=Client.prototype.login;Client.prototype.login=function(...args){if(!this.__nightCityRoleManagerInstalled){this.__nightCityRoleManagerInstalled=true;install(this);}return original.apply(this,args);};Client.prototype.__nightCityRoleManagerHooked=true;}
