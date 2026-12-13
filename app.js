const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const initialEmployees = [
  {id:'e1',name:'Carlos Mendes',role:'Mecânico de manutenção',initials:'CM'},
  {id:'e2',name:'Marcos Oliveira',role:'Auxiliar de manutenção',initials:'MO'},
  {id:'e3',name:'André Santos',role:'Eletricista industrial',initials:'AS'},
  {id:'e4',name:'Paulo Ribeiro',role:'Técnico de manutenção',initials:'PR'},
  {id:'e5',name:'Renato Lima',role:'Mecânico industrial',initials:'RL'},
  {id:'e6',name:'Bruno Costa',role:'Auxiliar de manutenção',initials:'BC'},
  {id:'e7',name:'Felipe Rocha',role:'Eletricista',initials:'FR'},
];
const initialTasks = [
  {name:'Inspeção preventiva de máquina',category:'Máquinas',hours:1.5},
  {name:'Lubrificação de equipamento',category:'Mecânica',hours:1},
  {name:'Revisão de motor elétrico',category:'Elétrica',hours:2},
  {name:'Troca de rolamento',category:'Mecânica',hours:2},
  {name:'Reparo de iluminação',category:'Elétrica',hours:0.5},
  {name:'Inspeção de proteção de máquina',category:'Segurança',hours:1}
];
const seed = [
 {id:'OS-1048',title:'Revisão do motor da esteira',category:'Elétrica',priority:'Alta',location:'Produção — Linha 02',description:'Verificar ruído no motor e revisar conexões elétricas.',estimate:2,status:'active',employees:['e1','e3'],createdAt:Date.now()-7200000,startAt:Date.now()-3600000,dueDate:'',history:[]},
 {id:'OS-1047',title:'Vazamento na tubulação',category:'Outro',priority:'Urgente',location:'Área de envase',description:'Identificado vazamento próximo à conexão da tubulação. Isolar área e corrigir o vazamento.',estimate:1.5,status:'active',employees:['e2'],createdAt:Date.now()-5400000,startAt:Date.now()-1800000,dueDate:'',history:[]},
 {id:'OS-1046',title:'Lubrificação da prensa',category:'Mecânica',priority:'Média',location:'Produção — Prensa 01',description:'Realizar lubrificação dos pontos indicados no plano preventivo.',estimate:1,status:'pending',employees:[],createdAt:Date.now()-900000,dueDate:'',history:[]},
 {id:'OS-1045',title:'Troca de lâmpadas do corredor',category:'Elétrica',priority:'Baixa',location:'Corredor administrativo',description:'Substituir lâmpadas queimadas e verificar acionamento.',estimate:.5,status:'pending',employees:[],createdAt:Date.now()-1800000,dueDate:'',history:[]},
 {id:'OS-1044',title:'Inspeção de proteção de máquina',category:'Segurança',priority:'Alta',location:'Produção — Misturador 02',description:'Inspecionar fixação e funcionamento das proteções.',estimate:1,dueDate:'',status:'pending',employees:[],createdAt:Date.now()-3600000,history:[]},
 {id:'OS-1043',title:'Ajuste de correia transportadora',category:'Mecânica',priority:'Média',location:'Expedição',description:'Ajuste de tensão e alinhamento da correia.',estimate:1.5,status:'completed',employees:['e4','e5'],createdAt:Date.now()-86400000,startAt:Date.now()-82000000,endAt:Date.now()-79000000,completionNotes:'Tensão ajustada e teste operacional concluído.',history:[]},
 {id:'OS-1042',title:'Reparo em quadro elétrico',category:'Elétrica',priority:'Alta',location:'Utilidades',description:'Inspecionar e reapertar conexões do quadro.',estimate:2,status:'completed',employees:['e3'],createdAt:Date.now()-86400000,startAt:Date.now()-80000000,endAt:Date.now()-76000000,completionNotes:'Conexões verificadas e quadro liberado.',history:[]}
];
let services = [];
let employees = [];
let tasks = [];
let sectors = [];
let equipment = [];
let preventives = [];
services.forEach(s=>{if(s.category==='Predial')s.category='Outro'});
tasks.forEach(t=>{if(t.category==='Predial')t.category='Outro'});
let currentView = 'dashboard', assigningId = null, photoData = '', editingServiceId = null, editingEmployeeId = null, editingTaskIndex = null, cameraStream = null, completionPhotoTargetId = null;
const viewNames = {equipment:['Setores e equipamentos','Cadastre setores, máquinas, peças e consulte o histórico de manutenção por equipamento.'],dashboard:['Visão geral','Acompanhe os serviços e a alocação das equipes em tempo real.'],pending:['Chamados','Serviços que precisam ser feitos. Envie cada chamado ao mecânico responsável.'],active:['Em aberto','Acompanhe o que está sendo feito e onde cada mecânico está trabalhando.'],completed:['Serviços concluídos','Consulte o histórico detalhado dos serviços realizados.'],team:['Equipe','Visualize a disponibilidade e a função de cada colaborador.'],catalog:['Catálogo de tarefas','Gerencie as tarefas predefinidas e seus tempos padrão.'],reports:['Relatórios e backup','Acompanhe os resultados por período e proteja uma cópia dos dados.']};
function load(key, fallback){try{const v=localStorage.getItem(key);return v?JSON.parse(v):structuredClone(fallback)}catch{return structuredClone(fallback)}}
let cloudSaveTimer=null, cloudReady=false, cloudSaving=false;
let knownServiceIds=new Set(), soundEnabled=false, soundContext=null, remotePollBusy=false;
function save(){
  localStorage.setItem('inkor-demo-services',JSON.stringify(services));
  localStorage.setItem('inkor-demo-employees',JSON.stringify(employees));
  localStorage.setItem('inkor-demo-tasks',JSON.stringify(tasks));
  localStorage.setItem('inkor-demo-sectors',JSON.stringify(sectors));
  localStorage.setItem('inkor-demo-equipment',JSON.stringify(equipment));
  localStorage.setItem('inkor-demo-preventives',JSON.stringify(preventives));
  if(!cloudReady||!window.inkorSupabase)return;
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer=setTimeout(async()=>{
    if(cloudSaving)return;
    cloudSaving=true;
    try{
      const payload={services,employees,tasks,sectors,equipment,preventives};
      const {error}=await window.inkorSupabase.from('maintenance_app_state').upsert({id:1,data:payload,updated_at:new Date().toISOString()},{onConflict:'id'});
      if(error)throw error;
      const status=document.querySelector('.connection');
      if(status){status.classList.add('online');status.querySelector('strong').textContent='Banco online conectado';status.querySelector('small').textContent='Dados sincronizados';}
    }catch(err){showToast('Não foi possível sincronizar com o banco. Confira a conexão.');console.error('Supabase save:',err)}
    finally{cloudSaving=false}
  },350);
}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function initials(name){return name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}
function person(id){return employees.find(e=>e.id===id)}
function fmtDate(t){return t?new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—'}
function duration(ms){let mins=Math.max(0,Math.floor(ms/60000));let h=Math.floor(mins/60),m=mins%60;return h?`${h}h ${String(m).padStart(2,'0')}min`:`${m} min`}
function runningTime(s){return s.startAt?duration((s.endAt||Date.now())-s.startAt):'—'}
function elapsedLabel(s){if(!s.startAt)return 'Não iniciado';const mins=Math.floor((Date.now()-s.startAt)/60000);return `${duration(Date.now()-s.startAt)} decorridos`}
function priorityClass(p){return ({Urgente:'urgent',Alta:'high',Média:'medium',Baixa:'low'})[p]||'medium'}
function statusPill(s){return `<span class="pill ${s.status}">${s.status==='pending'?'Chamado':s.status==='active'?'Em aberto':'Concluído'}</span>`}
function photo(s){return s.photo?`<img src="${s.photo}" alt="">`:({Elétrica:'ϟ',Mecânica:'⚙',Máquinas:'▦',Segurança:'◇'})[s.category]||'⚒'}
function busyEmployees(){return new Set(services.filter(s=>s.status==='active').flatMap(s=>s.employees||[]))}
function showToast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),2600)}
let dialogResolver=null;
function showDialog({title='Aviso',subtitle='',message='',confirmLabel='Entendi',cancelLabel='Cancelar',showCancel=false,input=false,inputLabel='',inputValue='',danger=false}={}){
  $('#feedbackTitle').textContent=title;$('#feedbackSubtitle').textContent=subtitle;$('#feedbackMessage').textContent=message;
  $('#feedbackForm').classList.toggle('hidden',!input);$('#feedbackInputLabel').textContent=inputLabel;$('#feedbackInput').value=inputValue;$('#feedbackInput').placeholder=inputLabel;
  $('#feedbackCancel').classList.toggle('hidden',!showCancel);$('#feedbackCancel').textContent=cancelLabel;$('#feedbackConfirm').textContent=confirmLabel;$('#feedbackConfirm').classList.toggle('danger-btn',danger);$('#feedbackConfirm').classList.toggle('primary-btn',!danger);
  openModal('feedbackModal');if(input)$('#feedbackInput').focus();
  return new Promise(resolve=>{dialogResolver=resolve});
}
function finishDialog(confirmed){const result=confirmed?($('#feedbackForm').classList.contains('hidden')?true:$('#feedbackInput').value):null;closeModal('feedbackModal');if(dialogResolver){dialogResolver(result);dialogResolver=null}}
$('#feedbackConfirm').addEventListener('click',()=>finishDialog(true));$('#feedbackCancel').addEventListener('click',()=>finishDialog(false));$('#feedbackClose').addEventListener('click',()=>finishDialog(false));
$('#feedbackModal').addEventListener('click',e=>{if(e.target.id==='feedbackModal')finishDialog(false)});
function navigate(view){currentView=view;$$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view));$('#crumb').textContent=viewNames[view][0];$('#pageTitle').textContent=viewNames[view][0];$('#pageSubtitle').textContent=viewNames[view][1];$('#dashboardView').classList.toggle('hidden',view!=='dashboard');$('#listView').classList.toggle('hidden',!['pending','active','completed'].includes(view));$('#teamView').classList.toggle('hidden',view!=='team');$('#catalogView').classList.toggle('hidden',view!=='catalog');$('#equipmentView').classList.toggle('hidden',view!=='equipment');$('#reportsView').classList.toggle('hidden',view!=='reports');$('#newServiceBtn').classList.toggle('hidden',['team','catalog','equipment','reports'].includes(view));closeSidebar();render();if(['pending','active','completed'].includes(view))renderServiceCards();if(view==='reports')renderReports()}
function render(){const pending=services.filter(s=>s.status==='pending'),active=services.filter(s=>s.status==='active'),completed=services.filter(s=>s.status==='completed');$('#statPending').textContent=pending.length;$('#statActive').textContent=active.length;$('#statCompleted').textContent=completed.length;$('#statBusy').innerHTML=`${busyEmployees().size}<span class="stat-total"> / ${employees.length}</span>`;$('#pendingNavCount').textContent=pending.length;$('#activeNavCount').textContent=active.length;
$('#dashboardActive').innerHTML=active.slice(0,4).map(s=>`<div class="service-row"><div class="service-thumb">${photo(s)}</div><div class="service-info"><h3>${esc(s.title)}</h3><p>${esc(s.location)} · ${esc((s.employees||[]).map(id=>person(id)?.name.split(' ')[0]).filter(Boolean).join(', ')||'Sem equipe')}</p><div class="service-meta"><span class="pill ${priorityClass(s.priority)}">${esc(s.priority)}</span><span class="muted">${elapsedLabel(s)}</span></div></div><div class="service-right"><button class="tiny-btn" data-detail="${s.id}">Detalhes</button></div></div>`).join('')||'<p class="muted">Nenhum serviço em aberto.</p>';
const busy=busyEmployees();$('#dashboardTeam').innerHTML=employees.slice(0,6).map(e=>{const task=services.find(s=>s.status==='active'&&(s.employees||[]).includes(e.id));return `<div class="team-row"><div class="avatar" style="background:${avatarColor(e.id)};color:#28516a">${esc(e.initials||initials(e.name))}</div><div class="team-details"><strong>${esc(e.name)}</strong><small>${esc(task?task.title:e.role)}</small></div><span class="availability ${task?'busy':'available'}">${task?'Ocupado':'Disponível'}</span></div>`}).join('');
$('#dashboardPending').innerHTML=pending.slice(0,3).map(s=>`<div class="compact-item"><strong>${esc(s.title)}</strong><small>${esc(s.location)} · ${esc(s.priority)} · ${formatarHoras(s.estimate)} estimadas</small></div>`).join('')||'<p class="muted">Fila vazia. Todos os serviços foram direcionados.</p>';
renderTeam();renderCatalog();renderEquipment();if(['pending','active','completed'].includes(currentView))renderServiceCards();renderNotifications()}
function avatarColor(id){const colors=['#d9f3ef','#e4eaff','#fcebd9','#eee4fb','#dceefc'];return colors[parseInt(String(id).slice(1),10)%colors.length]}
function renderServiceCards(){const q=($('#searchInput')?.value||'').toLowerCase(),p=$('#priorityFilter')?.value||'';const rows=services.filter(s=>s.status===currentView&&(!p||s.priority===p)&&`${s.title} ${s.location} ${s.description} ${s.id} ${(s.employees||[]).map(id=>person(id)?.name||'').join(' ')}`.toLowerCase().includes(q));ordenarListaDeServicos(rows);$('#serviceCards').innerHTML=rows.map(s=>{const assigned=(s.employees||[]).map(id=>person(id)).filter(Boolean);let actions='';if(s.status==='pending')actions=`<button class="tiny-btn" data-edit-service="${s.id}">✎ Editar</button><button class="tiny-btn start" data-assign="${s.id}">➤ Enviar ao mecânico</button><button class="tiny-btn danger-action" data-delete-service="${s.id}">Excluir</button>`;if(s.status==='active')actions=`<button class="tiny-btn start" data-complete="${s.id}">✓ Concluir serviço</button>`;if(s.status==='completed')actions=`<label class="tiny-btn photo-upload-btn" for="completedPhotoInput-${s.id}">＋ Adicionar foto</label><input id="completedPhotoInput-${s.id}" class="visually-hidden-file" type="file" accept="image/*" data-completed-photo-upload="${s.id}"><button class="tiny-btn" data-completed-camera="${s.id}">◎ Bater foto</button><button class="tiny-btn" data-detail="${s.id}">Ver histórico</button><button type="button" class="tiny-btn danger-action" data-delete-service="${s.id}" title="Excluir ordem concluída" aria-label="Excluir ordem concluída">× Excluir</button>`;return `<article class="service-card"><div class="card-top"><div class="service-thumb">${photo(s)}</div><div class="card-title"><div class="card-code">${s.id} · ${esc(s.category)}</div><h3>${esc(s.title)}</h3><p>⌖ ${esc(s.location)}</p></div>${statusPill(s)}</div><div class="service-meta" style="margin-top:13px"><span class="pill ${priorityClass(s.priority)}">${esc(s.priority)} prioridade</span><span class="pill medium">◷ ${formatarHoras(s.estimate)} estimadas</span></div><p class="card-description">${esc(s.description)}</p>${s.status==='active'?`<div class="service-meta" style="margin:0 0 13px"><span class="pill active">● ${elapsedLabel(s)}</span><span class="muted">Início: ${fmtDate(s.startAt)}</span></div>`:''}${s.status==='completed'?`<div class="service-meta" style="margin:0 0 13px"><span class="pill completed">Duração: ${runningTime(s)}</span><span class="muted">Fim: ${fmtDate(s.endAt)}${s.completedBy?' · por '+esc(s.completedBy):''}</span></div>${s.completionNotes?`<p class="card-description" style="margin:0 0 8px"><b>Serviço realizado:</b> ${esc(s.completionNotes)}</p>`:''}<p class="card-description" style="margin:0 0 13px"><b>Material:</b> ${(s.partsUsed||[]).length?s.partsUsed.map(p=>esc(p.name)+(p.quantity?' ('+esc(p.quantity)+')':'')).join(', '):'Nenhum'}</p>${s.completionPhoto?`<div class="completion-photo-preview"><img src="${s.completionPhoto}" alt="Foto do serviço após o conserto"><small>Foto após o conserto</small><button type="button" class="remove-completion-photo" data-delete-completion-photo="${s.id}" aria-label="Excluir foto após o conserto" title="Excluir foto">×</button></div>`:''}`:''}<div class="card-bottom"><div class="assigned"><div class="mini-avatars">${assigned.map(e=>`<div class="avatar" title="${esc(e.name)}" style="background:${avatarColor(e.id)};color:#28516a">${esc(e.initials||initials(e.name))}</div>`).join('')}</div>${assigned.length?assigned.map(e=>esc(e.name.split(' ')[0])).join(', '):'Equipe não definida'}</div><div class="card-actions">${actions}<button class="tiny-btn" data-detail="${s.id}">Detalhes</button></div></div></article>`}).join('');$('#emptyState').classList.toggle('hidden',rows.length>0)}
function renderTeam(){const q=($('#teamSearch')?.value||'').toLowerCase(),busy=busyEmployees();$('#teamGrid').innerHTML=employees.filter(e=>`${e.name} ${e.role}`.toLowerCase().includes(q)).map(e=>{const jobs=services.filter(s=>s.status==='active'&&(s.employees||[]).includes(e.id));return `<article class="employee-card"><div class="employee-head"><div class="avatar" style="background:${avatarColor(e.id)};color:#28516a">${esc(e.initials||initials(e.name))}</div><div><h3>${esc(e.name)}</h3><p>${esc(e.role)}</p></div></div><div class="employee-status"><strong>${jobs.length?'Em serviço':'Disponível para alocação'}</strong>${jobs.length?jobs.map(s=>`${esc(s.title)} — ${esc(s.location)}`).join('<br>'):'Sem ordens ativas no momento.'}</div><div class="employee-actions"><button class="secondary-btn" data-employee="${e.id}">Ver agenda</button><button class="secondary-btn" data-edit-employee="${e.id}">✎ Editar</button><button class="danger-btn" data-delete-employee="${e.id}">Excluir</button></div></article>`}).join('')}
function renderCatalog(){$('#catalogRows').innerHTML=tasks.map((t,i)=>`<tr><td class="task-name">${esc(t.name)}</td><td class="task-category">${esc(t.category)}</td><td class="task-time">${formatarHoras(t.hours)}</td><td class="task-actions"><button class="tiny-btn" data-edit-task="${i}">✎ Editar</button></td></tr>`).join('')}
function openModal(id){$('#'+id).classList.remove('hidden')}
function closeModal(id){$('#'+id).classList.add('hidden');if(id==='cameraModal')stopCamera()}

function openServiceEditor(id){
  const s=services.find(x=>x.id===id); if(!s)return;
  editingServiceId=id; photoData=s.photo||'';
  const f=$('#serviceForm'); f.reset();
  f.querySelector('[name=category]').value=s.category;
  f.querySelector('[name=priority]').value=s.priority;
  populateServiceSectors(s.sectorId||'');populateServiceEquipment(s.sectorId||'',s.equipmentId||'');
  f.querySelector('[name=description]').value=s.description;
  f.querySelector('[name=suggestedAt]').value=s.suggestedAt||'';
  $('#photoPreview').classList.toggle('hidden',!s.photo);
  if(s.photo)$('#photoPreview').src=s.photo;
  $('#serviceModal .eyebrow').textContent='EDITAR SOLICITAÇÃO';
  $('#serviceModal h2').textContent='Editar ordem de serviço';
  $('#serviceForm button[type=submit]').textContent='Salvar alterações';
  openModal('serviceModal');
}
function resetServiceModal(){
  editingServiceId=null; photoData='';
  $('#serviceModal .eyebrow').textContent='NOVA SOLICITAÇÃO';
  $('#serviceModal h2').textContent='Registrar ordem de serviço';
  $('#serviceForm button[type=submit]').textContent='Criar ordem de serviço';
  $('#photoPreview').classList.add('hidden');
  populateServiceSectors('');populateServiceEquipment('','');
}
function openEmployeeEditor(id=null){
  const f=$('#employeeForm'); f.reset(); editingEmployeeId=id;
  const e=id?person(id):null;
  $('#employeeModalTitle').textContent=e?'Editar colaborador':'Cadastrar colaborador';
  $('#employeeSaveBtn').textContent=e?'Salvar alterações':'Cadastrar colaborador';
  f.querySelector('[name=employeeId]').value=id||'';
  f.querySelector('[name=name]').value=e?.name||'';
  f.querySelector('[name=role]').value=e?.role||'';
  openModal('employeeModal');
}
function openTaskEditor(index=null){
  const f=$('#taskForm'); f.reset(); editingTaskIndex=index;
  const t=index===null?null:tasks[index];
  $('#taskModalTitle').textContent=t?'Editar tarefa':'Nova tarefa';
  f.querySelector('[name=originalName]').value=t?.name||'';
  f.querySelector('[name=name]').value=t?.name||'';
  f.querySelector('[name=category]').value=t?.category||'Mecânica';
  f.querySelector('[name=hours]').value=t?.hours||1;
  openModal('taskModal');
}

async function importPublicMaintenanceRequests(){
 if(!cloudReady||!window.inkorSupabase)return;
 try{
  const {data:requests,error}=await window.inkorSupabase.from('maintenance_public_requests').select('*').is('imported_at',null).order('created_at',{ascending:true}).limit(100);
  if(error)throw error;
  let changed=false;
  for(const r of (requests||[])){
   if(services.some(s=>s.publicRequestId===r.id)){
    await window.inkorSupabase.from('maintenance_public_requests').update({imported_at:new Date().toISOString()}).eq('id',r.id);continue;
   }
   const sector=sectors.find(x=>String(x.name||'').trim().toLowerCase()===String(r.sector||'').trim().toLowerCase());
   const eq=equipment.find(x=>x.sectorId===sector?.id&&String(x.name||'').trim().toLowerCase()===String(r.equipment||'').trim().toLowerCase()) || equipment.find(x=>String(x.name||'').trim().toLowerCase()===String(r.equipment||'').trim().toLowerCase());
   const next=services.reduce((max,s)=>Math.max(max,Number(String(s.id).replace('OS-',''))||0),1048)+1;
   const status=(r.status==='Concluído')?'completed':(r.status==='Conserto em andamento'||r.status==='Equipe a caminho')?'active':'pending';
   const svc={id:'OS-'+next,title:r.title,category:'Máquinas',priority:r.priority||'Média',sectorId:sector?.id||'',equipmentId:eq?.id||'',location:[r.sector, r.equipment].filter(Boolean).join(' — '),description:`Solicitante: ${r.requester||'Não informado'}\nMáquina parada há: ${r.downtime_hours||'Não informado'}\n\n${r.description||''}`,estimate:1,status,employees:[],createdAt:r.created_at?new Date(r.created_at).getTime():Date.now(),startAt:status==='active'?(r.updated_at?new Date(r.updated_at).getTime():Date.now()):undefined,endAt:status==='completed'?(r.updated_at?new Date(r.updated_at).getTime():Date.now()):undefined,history:[],photo:r.photo_data||'',publicRequestId:r.id,publicProtocol:r.protocol, downtimeHours:r.downtime_hours||''};
   services.unshift(svc);knownServiceIds.add(String(svc.id));changed=true;
   const {error:markError}=await window.inkorSupabase.from('maintenance_public_requests').update({imported_at:new Date().toISOString()}).eq('id',r.id);
   if(markError)console.warn('Não foi possível marcar pedido importado:',markError);
  }
  if(changed){save();render();if(['pending','active','completed'].includes(currentView))renderServiceCards();if(currentView==='equipment')renderEquipment();showToast('Novos pedidos públicos entraram em Chamados e foram vinculados às máquinas correspondentes.');}
 }catch(err){console.warn('Falha ao importar pedidos públicos:',err)}
}

async function updatePublicRequestTracking(service,status,message){
 if(!service?.publicRequestId||!window.inkorSupabase)return;
 try{
  const {data:row,error:readError}=await window.inkorSupabase.from('maintenance_public_requests').select('status_history').eq('id',service.publicRequestId).maybeSingle();
  if(readError)throw readError;
  const history=Array.isArray(row?.status_history)?row.status_history:[];
  history.push({status,at:new Date().toISOString(),message});
  const {error}=await window.inkorSupabase.from('maintenance_public_requests').update({status,status_history:history}).eq('id',service.publicRequestId);
  if(error)throw error;
 }catch(err){console.warn('Não foi possível atualizar o acompanhamento público:',err)}
}
function assignService(id){const s=services.find(x=>x.id===id);if(!s)return;assigningId=id;$('#assignForm [name=serviceId]').value=id;$('#assignSubtitle').textContent=`${s.id} · ${s.title}`;$('#assignForm [name=estimate]').value=horasParaCampo(s.estimate);$('#assignForm [name=location]').value=s.location;const busy=busyEmployees();$('#employeeChoices').innerHTML=employees.map(e=>{const occupied=busy.has(e.id)&&!(s.employees||[]).includes(e.id);return `<label class="employee-choice ${occupied?'disabled':''}"><input type="checkbox" name="employees" value="${e.id}" ${(s.employees||[]).includes(e.id)?'checked':''} ${occupied?'disabled':''}><span><strong>${esc(e.name)}</strong><small>${esc(e.role)}${occupied?' · já alocado':''}</small></span></label>`}).join('');openModal('assignModal')}
function showDetails(id){const s=services.find(x=>x.id===id);if(!s)return;const assigned=(s.employees||[]).map(person).filter(Boolean);$('#detailContent').innerHTML=`<div class="modal-header"><div><div class="eyebrow">${s.id} · ORDEM DE SERVIÇO</div><h2>Detalhes do serviço</h2></div><button class="close-btn" data-close="detailModal">×</button></div><div class="detail-hero">${s.photo?`<img src="${s.photo}" alt="Foto do serviço">`:`<div class="service-thumb" style="width:100px;height:100px;font-size:30px">${photo(s)}</div>`}<div><div class="service-meta">${statusPill(s)} <span class="pill ${priorityClass(s.priority)}">${esc(s.priority)}</span></div><h2>${esc(s.title)}</h2><div class="detail-body">${esc(s.location)}<br>${esc(s.category)}${s.sectorId?'<br>Setor: '+esc(sectors.find(x=>x.id===s.sectorId)?.name||'') : ''}${s.equipmentId?'<br>Equipamento: '+esc(equipment.find(x=>x.id===s.equipmentId)?.name||'') : ''}${s.taskName?'<br>Serviço do catálogo: '+esc(s.taskName):''}${s.preventiveId?'<br>Origem: manutenção preventiva':''}</div></div></div><div class="detail-stats"><div class="detail-stat"><small>Tempo estimado</small><strong>${formatarHoras(s.estimate)}</strong></div><div class="detail-stat"><small>Duração real</small><strong>${s.startAt?runningTime(s):'—'}</strong></div><div class="detail-stat"><small>Responsáveis</small><strong>${assigned.length||'Não definidos'}</strong></div></div><div class="detail-section"><h3>Descrição do serviço</h3><div class="detail-body">${esc(s.description)}</div></div><div class="detail-section"><h3>Equipe responsável</h3><div class="detail-body">${assigned.length?assigned.map(e=>`${esc(e.name)} — ${esc(e.role)}`).join('<br>'):'Equipe ainda não definida'}</div></div><div class="detail-section"><h3>Registro de horários</h3><div class="detail-body">Criado: ${fmtDate(s.createdAt)}${s.suggestedAt?'<br>Horário sugerido: '+fmtDate(Date.parse(s.suggestedAt)):''}${s.sentAt?'<br>Enviado ao mecânico: '+fmtDate(s.sentAt):''}<br>Início: ${fmtDate(s.startAt)}<br>Término: ${fmtDate(s.endAt)}${s.completedBy?'<br>Concluído por: '+esc(s.completedBy):''}</div></div>${(s.history||[]).length?`<div class="detail-section"><h3>Histórico do chamado</h3><div class="detail-body">${s.history.map(h=>fmtDate(h.at)+' — '+esc(h.action)+((h.employeeNames||[]).length?' ('+h.employeeNames.map(esc).join(', ')+')':'')).join('<br>')}</div></div>`:''}${s.completionNotes?`<div class="detail-section"><h3>Relato de conclusão</h3><div class="detail-body">${esc(s.completionNotes)}</div></div>`:''}${(s.partsUsed||[]).length?`<div class="detail-section"><h3>Peças utilizadas</h3><div class="detail-body">${s.partsUsed.map(p=>`${esc(p.name)}${p.code?' · Código: '+esc(p.code):''}${p.quantity?' · Quantidade: '+esc(p.quantity):''}`).join('<br>')}</div></div>`:''}${s.photo?`<div class="detail-section"><h3>Foto do problema</h3><img src="${s.photo}" alt="Foto do problema" style="width:100%;max-height:260px;object-fit:contain;border-radius:9px;background:#f5f7f9"></div>`:''}${s.completionPhoto?`<div class="detail-section"><h3>Foto após o conserto</h3><img src="${s.completionPhoto}" alt="Foto do serviço após o conserto" style="width:100%;max-height:320px;object-fit:contain;border-radius:9px;background:#f5f7f9"><p class="field-help">Adicionada em ${fmtDate(s.completionPhotoAt)}</p><button type="button" class="secondary-btn remove-photo-detail" data-delete-completion-photo="${s.id}">× Excluir foto</button></div>`:''}<div class="modal-actions"><button class="secondary-btn" data-close="detailModal">Fechar</button>${s.status==='pending'?`<button class="primary-btn" data-assign="${s.id}">Enviar ao mecânico</button>`:''}${s.status==='active'?`<button class="primary-btn" data-complete="${s.id}">Concluir serviço</button>`:''}</div>`;openModal('detailModal')}
async function completeService(id){const s=services.find(x=>x.id===id);if(!s)return;const notes=await showDialog({title:'Concluir ordem de serviço',subtitle:`${s.id} · ${s.title}`,message:'Descreva o trabalho realizado. Esse relato ficará registrado no histórico da máquina.',confirmLabel:'Continuar',showCancel:true,input:true,inputLabel:'Serviço executado',inputValue:s.completionNotes||''});if(notes===null)return;if(!String(notes).trim()){showToast('Informe o que foi realizado para concluir.');return}let partsText='';if(s.equipmentId){partsText=await showDialog({title:'Peças utilizadas',subtitle:`${equipment.find(x=>x.id===s.equipmentId)?.name||'Equipamento'}`,message:'Informe as peças utilizadas, uma por linha, no formato: nome da peça | código do material | quantidade. Se não utilizou peças, deixe em branco.',confirmLabel:'Registrar conclusão',showCancel:true,input:true,inputLabel:'Peças utilizadas (opcional)',inputValue:(s.partsUsed||[]).map(p=>`${p.name} | ${p.code||''} | ${p.quantity||''}`).join('\n')});if(partsText===null)return;}const partsUsed=String(partsText||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{const [name,code='',quantity='']=line.split('|').map(v=>v.trim());return {name:name||line,code,quantity}});s.status='completed';s.endAt=Date.now();s.completionNotes=String(notes).trim();s.partsUsed=partsUsed;s.completedBy='Coordenador';s.history=Array.isArray(s.history)?s.history:[];s.history.push({at:s.endAt,action:'Manutenção concluída',notes:s.completionNotes,partsUsed,employeeNames:(s.employees||[]).map(id=>person(id)?.name).filter(Boolean)});updatePublicRequestTracking(s,'Concluído','O conserto foi finalizado pela equipe de manutenção.');save();render();if(['pending','active','completed'].includes(currentView))renderServiceCards();if(currentView==='equipment')renderEquipment();showToast(`${s.id} concluída e registrada no histórico.`)}
function shareWhatsApp(s){const msg=`INKOR Maintenance — ${s.id}\nServiço: ${s.title}\nLocal: ${s.location}\nStatus: ${s.status==='pending'?'Chamado':s.status==='active'?'Em aberto':'Concluído'}\nPrioridade: ${s.priority}\nEquipe: ${(s.employees||[]).map(id=>person(id)?.name).filter(Boolean).join(', ')||'A definir'}\nDescrição: ${s.description}`;window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank','noopener')}
$('#today').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});
$$('.nav-item').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.view)));
$$('[data-goto]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.goto)));
function closeSidebar(){const sidebar=$('#sidebar');sidebar.classList.remove('open');$('#sidebarOverlay')?.classList.remove('visible');$('#menuToggle')?.setAttribute('aria-expanded','false')}function toggleSidebar(){const sidebar=$('#sidebar'),open=!sidebar.classList.contains('open');sidebar.classList.toggle('open',open);$('#sidebarOverlay')?.classList.toggle('visible',open);$('#menuToggle')?.setAttribute('aria-expanded',String(open))}$('#menuToggle').addEventListener('click',toggleSidebar);$('#sidebarOverlay')?.addEventListener('click',closeSidebar);document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSidebar()});window.addEventListener('resize',()=>{if(window.innerWidth>760)closeSidebar()});
$('#newServiceBtn').addEventListener('click',()=>{resetServiceModal();$('#serviceForm').reset();$('#photoInput').value='';$('#photoPreview').classList.add('hidden');populateServiceSectors('');populateServiceEquipment('','');openModal('serviceModal')});
document.addEventListener('click',e=>{const close=e.target.closest('[data-close]');if(close){e.preventDefault();closeModal(close.dataset.close);if(close.dataset.close==='serviceModal')resetServiceModal();}});
$$('.modal-backdrop').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)closeModal(m.id)}));
$('#searchInput').addEventListener('input',renderServiceCards);$('#priorityFilter').addEventListener('change',renderServiceCards);$('#teamSearch').addEventListener('input',renderTeam);
async function handlePhotoChange(e){const f=e.target.files?.[0];if(!f)return;if(!f.type.startsWith('image/')){showToast('Selecione um arquivo de imagem.');e.target.value='';return}if(f.size>12*1024*1024){showToast('Escolha uma foto de até 12 MB.');e.target.value='';return}showToast('Enviando foto…');photoData=await salvarFoto(f,'problemas');$('#photoPreview').src=photoData;$('#photoPreview').classList.remove('hidden');showToast('Foto anexada à ordem de serviço.')}
$('#photoInput').addEventListener('change',handlePhotoChange);
function stopCamera(){if(cameraStream){cameraStream.getTracks().forEach(track=>track.stop());cameraStream=null}const video=$('#cameraVideo');if(video)video.srcObject=null}
async function startCamera(){
  if(!navigator.mediaDevices?.getUserMedia){showToast('Este navegador não permite acesso direto à câmera. Abra o sistema em um navegador atualizado e usando HTTPS.');return}
  $('#cameraModalTitle').textContent=completionPhotoTargetId?'Fotografar serviço concluído':'Fotografar problema';$('#cameraHelp').textContent=completionPhotoTargetId?'A foto será anexada ao registro da manutenção concluída.':'Solicitando acesso à câmera…';$('#cameraPlaceholder').classList.remove('hidden');$('#capturePhotoBtn').disabled=true;openModal('cameraModal');
  try{
    try{cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false})}
    catch(firstError){cameraStream=await navigator.mediaDevices.getUserMedia({video:true,audio:false})}
    const video=$('#cameraVideo');video.srcObject=cameraStream;await video.play();$('#cameraPlaceholder').classList.add('hidden');$('#cameraHelp').textContent='Confira o enquadramento e clique em “Capturar foto”.';$('#capturePhotoBtn').disabled=false;
  }catch(error){stopCamera();closeModal('cameraModal');const message=error?.name==='NotAllowedError'?'A câmera foi bloqueada. Permita o acesso à câmera nas configurações do navegador e tente novamente.':error?.name==='NotFoundError'?'Nenhuma câmera foi encontrada neste dispositivo.':'Não foi possível abrir a câmera. Verifique as permissões e se o site está usando HTTPS.';showToast(message)}
}
$('#openCameraBtn').addEventListener('click',startCamera);
$('#capturePhotoBtn').addEventListener('click',async()=>{
  const video=$('#cameraVideo');if(!cameraStream||!video.videoWidth){showToast('A câmera ainda não está pronta. Aguarde um instante.');return}
  const canvas=document.createElement('canvas');const maxWidth=1280;const scale=Math.min(1,maxWidth/video.videoWidth);canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
  $('#capturePhotoBtn').disabled=true;const captured=await salvarFoto(canvas.toDataURL('image/jpeg',0.78),completionPhotoTargetId?'conclusao':'problemas',{semReduzir:true});
  if(completionPhotoTargetId){const svc=services.find(x=>x.id===completionPhotoTargetId);if(svc){svc.completionPhoto=captured;svc.completionPhotoAt=Date.now();svc.history=Array.isArray(svc.history)?svc.history:[];svc.history.push({at:svc.completionPhotoAt,action:'Foto após manutenção adicionada'});save();render();if(currentView==='completed')renderServiceCards();showToast('Foto do serviço concluído salva no histórico.')}completionPhotoTargetId=null;closeModal('cameraModal');return}
  photoData=captured;$('#photoPreview').src=photoData;$('#photoPreview').classList.remove('hidden');closeModal('cameraModal');showToast('Foto capturada e anexada à ordem de serviço.');
});
$('#cameraModal').addEventListener('click',e=>{if(e.target.id==='cameraModal')closeModal('cameraModal')});
window.addEventListener('pagehide',stopCamera);
$('#serviceForm').addEventListener('submit',e=>{
  e.preventDefault();const d=new FormData(e.currentTarget);
  const sectorId=d.get('sectorId')||'',equipmentId=d.get('equipmentId')||'',description=d.get('description').trim();
  if(!sectorId||!equipmentId){showToast('Selecione o setor e o equipamento.');return}
  if(!description){showToast('Descreva o problema.');return}
  const existing=editingServiceId?services.find(x=>x.id===editingServiceId):null;
  const data={category:d.get('category'),priority:d.get('priority'),sectorId,equipmentId,location:localizacaoDaOS(sectorId,equipmentId),description,suggestedAt:d.get('suggestedAt')||'',photo:photoData||''};
  const cat=resolverServicoCatalogo(d.get('taskIndex'));
  if(cat===false){showToast('Selecione o serviço do catálogo para definir o tempo estimado.');return}
  data.title=(existing&&existing.equipmentId===equipmentId&&existing.title)?existing.title:gerarTituloOS(equipmentId,description);
  data.estimate=cat?cat.estimate:(existing?existing.estimate:1);
  data.taskName=cat?cat.taskName:(existing?.taskName||'');
  if(cat)data.category=cat.category;
  if(editingServiceId){
    const s=services.find(x=>x.id===editingServiceId);if(!s)return;
    Object.assign(s,data);save();closeModal('serviceModal');resetServiceModal();navigate(s.status==='pending'?'pending':currentView);showToast('Ordem de serviço atualizada.');
  }else{
    const next=services.reduce((max,s)=>Math.max(max,Number(String(s.id).replace('OS-',''))||0),1048)+1;
    services.unshift({id:'OS-'+next,...data,status:'pending',employees:[],createdAt:Date.now(),history:[]});
    save();closeModal('serviceModal');resetServiceModal();navigate('pending');showToast('Ordem de serviço criada com sucesso.');
  }
  e.currentTarget.reset();$('#photoPreview').classList.add('hidden');
});
$('#assignForm').addEventListener('submit',e=>{e.preventDefault();const d=new FormData(e.currentTarget),ids=d.getAll('employees');if(!ids.length){showToast('Selecione pelo menos um colaborador.');return}const s=services.find(x=>x.id===d.get('serviceId'));if(!s)return;const conflicts=ids.filter(id=>services.some(x=>x.status==='active'&&x.id!==s.id&&(x.employees||[]).includes(id)));if(conflicts.length){showToast('Um colaborador selecionado já está alocado.');return}const est=lerTempoEmHoras(d.get('estimate'));if(!(est>0)){showToast('Informe o tempo estimado em horas e minutos, por exemplo 2:30.');return}s.employees=ids;s.sentTo=[...ids];s.sentAt=Date.now();(s.history=Array.isArray(s.history)?s.history:[]).push({at:s.sentAt,action:'Chamado enviado ao mecânico',employeeNames:ids.map(id=>person(id)?.name).filter(Boolean)});s.estimate=est;s.location=d.get('location').trim();updatePublicRequestTracking(s,'Equipe a caminho','A equipe foi designada e está a caminho para atender o chamado.');save();closeModal('assignModal');render();if(['pending','active','completed'].includes(currentView))renderServiceCards();showToast('Chamado enviado ao mecânico. O tempo começa quando ele tocar em Iniciar.')});
$('#addEmployeeBtn').addEventListener('click',()=>openEmployeeEditor());
$('#addTaskBtn').addEventListener('click',()=>openTaskEditor());
$('#employeeForm').addEventListener('submit',e=>{
  e.preventDefault();const d=new FormData(e.currentTarget),name=d.get('name').trim(),role=d.get('role').trim();if(!name||!role)return;
  if(editingEmployeeId){const emp=person(editingEmployeeId);if(emp){emp.name=name;emp.role=role;emp.initials=initials(name);aplicarCamposExtrasDoColaborador(emp);}}
  else{const novo={id:'e'+Date.now(),name,role,initials:initials(name)};aplicarCamposExtrasDoColaborador(novo);employees.push(novo);}
  save();closeModal('employeeModal');render();showToast(editingEmployeeId?'Cadastro do colaborador atualizado.':'Colaborador cadastrado.');editingEmployeeId=null;
});
$('#taskForm').addEventListener('submit',e=>{
  e.preventDefault();const d=new FormData(e.currentTarget),name=d.get('name').trim(),category=d.get('category'),hours=lerTempoEmHoras(d.get('hours'));if(!name)return;if(!(hours>0)){showToast('Informe o tempo em horas e minutos, por exemplo 2:30, 0:45 ou 8:15.');return}
  const vinculo={sectorId:d.get('sectorId')||'',equipmentId:d.get('equipmentId')||''};
  if(editingTaskIndex!==null){tasks[editingTaskIndex]={name,category,hours,...vinculo};}
  else tasks.push({name,category,hours,...vinculo});
  save();closeModal('taskModal');renderCatalog();showToast(editingTaskIndex!==null?'Tarefa atualizada.':'Tarefa adicionada ao catálogo.');editingTaskIndex=null;
});
document.addEventListener('click',async e=>{
  const editService=e.target.closest('[data-edit-service]');if(editService){openServiceEditor(editService.dataset.editService);return}
  const deleteService=e.target.closest('[data-delete-service]');if(deleteService){
    const id=deleteService.dataset.deleteService,service=services.find(x=>x.id===id);
    if(!service||!['pending','completed'].includes(service.status))return;
    const completed=service.status==='completed';
    const ok=await showDialog({title:completed?'Excluir ordem concluída?':'Cancelar ordem de serviço?',subtitle:`${service.id} · ${service.title}`,message:completed?'Esta ordem concluída será removida do sistema, incluindo seu registro no histórico de manutenção. Use esta opção para apagar pedidos de teste. Essa ação não pode ser desfeita. Deseja continuar?':'Esta ordem será removida da lista “Chamados”. Essa ação não pode ser desfeita. Deseja continuar?',confirmLabel:completed?'Excluir ordem concluída':'Excluir ordem',showCancel:true,danger:true});
    if(!ok)return;
    removerFotoDoStorage(service.photo);removerFotoDoStorage(service.completionPhoto);services=services.filter(x=>x.id!==id);save();render();if(['pending','active','completed'].includes(currentView))renderServiceCards();showToast(completed?`${id} concluída removida do sistema.`:`${id} excluída da fila de serviços.`);return;
  }
  const editEmployee=e.target.closest('[data-edit-employee]');if(editEmployee){openEmployeeEditor(editEmployee.dataset.editEmployee);return}
  const deleteEmployee=e.target.closest('[data-delete-employee]');if(deleteEmployee){
    const id=deleteEmployee.dataset.deleteEmployee,emp=person(id);if(!emp)return;
    const activeJobs=services.filter(s=>s.status==='active'&&(s.employees||[]).includes(id));
    if(activeJobs.length){showToast('Não é possível excluir: colaborador possui serviço em aberto.');return}
    const ok=await showDialog({title:'Excluir colaborador',subtitle:'Esta ação altera o cadastro da equipe',message:`Deseja excluir ${emp.name} do cadastro? O histórico de serviços concluídos será preservado.`,confirmLabel:'Excluir colaborador',showCancel:true,danger:true});if(!ok)return;
    employees=employees.filter(x=>x.id!==id);
    services.forEach(s=>{if(s.status!=='completed')s.employees=(s.employees||[]).filter(x=>x!==id)});
    save();render();showToast('Colaborador excluído do cadastro.');return;
  }
  const deleteCompletionPhoto=e.target.closest('[data-delete-completion-photo]');if(deleteCompletionPhoto){const id=deleteCompletionPhoto.dataset.deleteCompletionPhoto,svc=services.find(x=>x.id===id);if(!svc||!svc.completionPhoto)return;const ok=await showDialog({title:'Excluir foto após o conserto?',subtitle:`${svc.id} · ${svc.title}`,message:'A foto será removida deste registro. Você poderá tirar outra foto ou anexar uma imagem nova.',confirmLabel:'Excluir foto',showCancel:true,danger:true});if(!ok)return;removerFotoDoStorage(svc.completionPhoto);delete svc.completionPhoto;delete svc.completionPhotoAt;svc.history=Array.isArray(svc.history)?svc.history:[];svc.history.push({at:Date.now(),action:'Foto após manutenção removida'});save();render();if(['pending','active','completed'].includes(currentView))renderServiceCards();if(!$('#detailModal').classList.contains('hidden'))showDetails(id);showToast('Foto excluída. Você já pode enviar outra.');return}
  const completedPhotoInput=e.target.closest('[data-completed-photo-upload]');if(completedPhotoInput){const file=completedPhotoInput.files?.[0];if(!file)return;if(!file.type.startsWith('image/')){showToast('Selecione um arquivo de imagem.');return}if(file.size>2*1024*1024){showToast('Escolha uma foto de até 2 MB.');completedPhotoInput.value='';return}const reader=new FileReader();reader.onload=()=>{const svc=services.find(x=>x.id===completedPhotoInput.dataset.completedPhotoUpload);if(!svc)return;svc.completionPhoto=reader.result;svc.completionPhotoAt=Date.now();svc.history=Array.isArray(svc.history)?svc.history:[];svc.history.push({at:svc.completionPhotoAt,action:'Foto após manutenção adicionada'});save();render();if(currentView==='completed')renderServiceCards();showToast('Foto adicionada ao histórico da manutenção.');};reader.readAsDataURL(file);return}
  const completedCamera=e.target.closest('[data-completed-camera]');if(completedCamera){completionPhotoTargetId=completedCamera.dataset.completedCamera;startCamera();return}
  const editTask=e.target.closest('[data-edit-task]');if(editTask){openTaskEditor(Number(editTask.dataset.editTask));return}
  const detail=e.target.closest('[data-detail]');if(detail){showDetails(detail.dataset.detail);return}
  const assign=e.target.closest('[data-assign]');if(assign){closeModal('detailModal');assignService(assign.dataset.assign);return}
  const complete=e.target.closest('[data-complete]');if(complete){closeModal('detailModal');completeService(complete.dataset.complete);return}
  const empButton=e.target.closest('[data-employee]');if(empButton){
    const p=person(empButton.dataset.employee);if(!p)return;
    const jobs=services.filter(s=>s.status==='active'&&(s.employees||[]).includes(p.id));
    const text=jobs.length?jobs.map(s=>`${s.id} — ${s.title}\\nLocal: ${s.location}\\nInício: ${fmtDate(s.startAt)}`).join('\\n\\n'):'Sem serviços ativos no momento.';
    showToast(jobs.length?`${p.name}: ${jobs.length} serviço(s) ativo(s).`:`${p.name} está disponível.`);
    await showDialog({title:p.name,subtitle:p.role,message:text,confirmLabel:'Fechar'});
    return;
  }
});
setInterval(()=>{if(cloudReady)importPublicMaintenanceRequests();if(currentView==='dashboard'||currentView==='active'){const active=services.filter(s=>s.status==='active');$('#dashboardActive').innerHTML=active.slice(0,4).map(s=>`<div class="service-row"><div class="service-thumb">${photo(s)}</div><div class="service-info"><h3>${esc(s.title)}</h3><p>${esc(s.location)} · ${esc((s.employees||[]).map(id=>person(id)?.name.split(' ')[0]).filter(Boolean).join(', ')||'Sem equipe')}</p><div class="service-meta"><span class="pill ${priorityClass(s.priority)}">${esc(s.priority)}</span><span class="muted">${elapsedLabel(s)}</span></div></div><div class="service-right"><button class="tiny-btn" data-detail="${s.id}">Detalhes</button></div></div>`).join('')||'<p class="muted">Nenhum serviço em aberto.</p>';if(currentView==='active')renderServiceCards()}},30000);
async function startOnlineApp(user){
  const gate=$('#loginGate');
  // Acesso apenas por login existente no Supabase; não há cadastro público de contas.
  $('#loginError').textContent='';
  try{
    const {data:row,error}=await window.inkorSupabase.from('maintenance_app_state').select('data').eq('id',1).maybeSingle();
    if(error)throw error;
    if(row&&row.data){services=Array.isArray(row.data.services)?row.data.services:[];employees=Array.isArray(row.data.employees)?row.data.employees:[];tasks=Array.isArray(row.data.tasks)?row.data.tasks:[];sectors=Array.isArray(row.data.sectors)?row.data.sectors:[];equipment=Array.isArray(row.data.equipment)?row.data.equipment:[];preventives=Array.isArray(row.data.preventives)?row.data.preventives:[];}
    else{
      services=[];employees=[];tasks=[];sectors=[];equipment=[];preventives=[];
      const {error:insertError}=await window.inkorSupabase.from('maintenance_app_state').insert({id:1,data:{services,employees,tasks,sectors,equipment,preventives}});
      if(insertError)throw insertError;
    }
    knownServiceIds=new Set(services.map(s=>String(s.id)));
    cloudReady=true;
    await importPublicMaintenanceRequests();
    gate.classList.add('hidden');
    const profile=document.querySelector('.profile');if(profile){profile.querySelector('.profile-label strong').textContent=user.email||'Coordenador';profile.querySelector('.profile-label small').textContent='Coordenador • Online';}
    const conn=document.querySelector('.connection');if(conn){conn.classList.add('online');conn.querySelector('strong').textContent='Banco online conectado';conn.querySelector('small').textContent='Sincronização ativa';}
    navigate('dashboard');render();
  }catch(err){console.error('Supabase load:',err);$('#loginError').textContent='Não foi possível carregar os dados. Verifique se as políticas RLS foram executadas corretamente. Detalhe: '+(err.message||'erro de conexão');gate.classList.remove('hidden');}
}
async function bootOnline(){
  if(!window.supabase||!window.INKOR_SUPABASE_URL||!window.INKOR_SUPABASE_KEY){$('#loginError').textContent='A biblioteca de conexão não carregou. Confira sua internet e recarregue a página.';return;}
  window.inkorSupabase=window.supabase.createClient(window.INKOR_SUPABASE_URL,window.INKOR_SUPABASE_KEY);
  const {data:{session}}=await window.inkorSupabase.auth.getSession();
  if(session?.user)await startOnlineApp(session.user);
}
$('#loginForm').addEventListener('submit',async e=>{
  e.preventDefault();const button=$('#loginSubmit');button.disabled=true;button.textContent='Entrando…';$('#loginError').textContent='';
  try{
    const {data,error}=await window.inkorSupabase.auth.signInWithPassword({email:$('#loginEmail').value.trim(),password:$('#loginPassword').value});
    if(error)throw error;
    await startOnlineApp(data.user);
  }catch(err){$('#loginError').textContent=err.message==='Invalid login credentials'?'E-mail ou senha incorretos. Confira os dados cadastrados no Supabase.':(err.message||'Falha ao entrar.');}
  finally{button.disabled=false;button.textContent='Entrar no sistema';}
});

// Alerta sonoro de novos pedidos. O navegador exige ativação explícita do usuário.
function playNewRequestAlert(){
  if(!soundEnabled||!soundContext)return;
  try{soundContext.resume();const now=soundContext.currentTime;[0,0.24,0.48].forEach((offset,i)=>{const osc=soundContext.createOscillator(),gain=soundContext.createGain();osc.type='sine';osc.frequency.value=i===1?1046:880;gain.gain.setValueAtTime(0.0001,now+offset);gain.gain.exponentialRampToValueAtTime(0.22,now+offset+0.025);gain.gain.exponentialRampToValueAtTime(0.0001,now+offset+0.17);osc.connect(gain);gain.connect(soundContext.destination);osc.start(now+offset);osc.stop(now+offset+0.18)});}catch(err){console.warn('Alerta sonoro indisponível',err)}
}
$('#soundToggle')?.addEventListener('click',async()=>{try{const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx){showToast('Este navegador não oferece suporte ao alerta sonoro.');return}if(!soundContext)soundContext=new AudioCtx();await soundContext.resume();soundEnabled=!soundEnabled;const b=$('#soundToggle');b.classList.toggle('enabled',soundEnabled);b.textContent=soundEnabled?'🔊 Som ativado':'🔇 Som';b.title=soundEnabled?'Desativar alerta sonoro':'Ativar alerta sonoro';if(soundEnabled)playNewRequestAlert();showToast(soundEnabled?'Alerta sonoro ativado. Novos pedidos tocarão um aviso.':'Alerta sonoro desativado.');}catch(err){showToast('Não foi possível ativar o som neste navegador.')}});
async function pollNewMaintenanceRequests(){
 if(!cloudReady||!window.inkorSupabase||remotePollBusy)return;remotePollBusy=true;
 try{
  const {data:row,error}=await window.inkorSupabase.from('maintenance_app_state').select('data').eq('id',1).maybeSingle();
  if(error)throw error;
  const remote=Array.isArray(row?.data?.services)?row.data.services:[];
  const knownRemote=new Set(services.map(s=>String(s.id)));
  const incoming=remote.filter(s=>!knownRemote.has(String(s.id)));
  if(incoming.length){services.push(...incoming);incoming.filter(s=>s.status==='pending').forEach(s=>knownServiceIds.add(String(s.id)));render();}
  remote.forEach(s=>knownServiceIds.add(String(s.id)));

  // Pedidos públicos ficam numa tabela isolada (não expõe o banco completo ao visitante).
  const {data:publicRows,error:publicError}=await window.inkorSupabase.from('maintenance_public_requests').select('*').is('imported_at',null).order('created_at',{ascending:true}).limit(50);
  if(publicError)throw publicError;
  if(publicRows?.length){
   const newRows=publicRows.filter(r=>!services.some(s=>s.publicRequestId===r.id));
   if(newRows.length){
    const norm=v=>String(v||'').trim().toLowerCase();let proximo=services.reduce((max,s)=>Math.max(max,Number(String(s.id).replace('OS-',''))||0),1048);
    const added=newRows.map(r=>{const sector=sectors.find(x=>norm(x.name)===norm(r.sector));const eq=equipment.find(x=>x.sectorId===sector?.id&&norm(x.name)===norm(r.equipment))||equipment.find(x=>norm(x.name)===norm(r.equipment));proximo+=1;return {id:'OS-'+proximo,publicRequestId:r.id,publicProtocol:r.protocol,title:r.title,category:'Máquinas',priority:r.priority||'Média',sectorId:sector?.id||'',equipmentId:eq?.id||'',location:[r.sector,r.equipment].filter(Boolean).join(' — ')||r.sector||'Solicitação sem localização',description:`Solicitante: ${r.requester||'Não informado'}\nMáquina parada há: ${r.downtime_hours||'Não informado'}\n\n${r.description||''}`,photo:r.photo_data||'',requester:r.requester,downtimeHours:r.downtime_hours||'',status:'pending',employees:[],estimate:Number(r.estimate)||1,createdAt:new Date(r.created_at||Date.now()).getTime(),dueDate:'',history:[]}});
    services.push(...added);
    const payload={services,employees,tasks,sectors,equipment,preventives};
    const {error:saveError}=await window.inkorSupabase.from('maintenance_app_state').upsert({id:1,data:payload,updated_at:new Date().toISOString()},{onConflict:'id'});
    if(saveError){services=services.filter(s=>!added.some(a=>a.publicRequestId===s.publicRequestId));throw saveError;}
    const ids=newRows.map(r=>r.id);
    const {error:markError}=await window.inkorSupabase.from('maintenance_public_requests').update({imported_at:new Date().toISOString()}).in('id',ids);
    if(markError)console.warn('Pedidos importados, mas não foi possível marcá-los como importados:',markError);
    added.forEach(s=>knownServiceIds.add(String(s.id)));
    render();playNewRequestAlert();showToast(newRows.length===1?'Novo pedido de manutenção recebido!':`${newRows.length} novos pedidos de manutenção recebidos!`);
   }
  }
 }catch(err){console.warn('Não foi possível verificar novos pedidos:',err)}finally{remotePollBusy=false}
}
setInterval(pollNewMaintenanceRequests,12000);
// Notificações funcionais: geradas a partir do estado atual das ordens de serviço.
const notificationsToggle=$('#notificationsToggle');
const notificationsPanel=$('#notificationsPanel');
function renderNotifications(){
  const list=$('#notificationsList'); if(!list)return;
  const items=[
    ...services.filter(s=>s.status==='pending').map(s=>({id:s.id,title:'Chamado aguardando envio',text:`${s.id} · ${s.title}`,kind:'pending',status:'pending',time:s.createdAt||0})),
    ...services.filter(s=>s.status==='active'&&(s.priority==='Urgente'||s.priority==='Alta')).map(s=>({id:s.id,title:`Serviço ${s.priority.toLowerCase()} em aberto`,text:`${s.id} · ${s.title}`,kind:'urgent',status:'active',time:s.startAt||s.createdAt||0})),
    ...services.filter(s=>s.status==='active'&&!['Urgente','Alta'].includes(s.priority)).map(s=>({id:s.id,title:'Serviço em aberto',text:`${s.id} · ${s.title}`,kind:'active',status:'active',time:s.startAt||s.createdAt||0}))
  ].sort((a,b)=>b.time-a.time).slice(0,8);
  const count=items.length;const badge=$('#notificationBadge');
  badge?.classList.toggle('hidden',count===0);
  if(badge)badge.textContent=count>9?'9+':String(count);
  $('#notificationsSummary').textContent=count?`${count} atualização(ões) sobre ordens`:'Tudo em dia';
  list.innerHTML=items.length?items.map(n=>`<button type="button" class="notification-item" data-notification-service="${esc(n.id)}" data-notification-status="${n.status}"><span class="notification-mark ${n.kind}">${n.kind==='pending'?'!':n.kind==='urgent'?'↑':'◷'}</span><span class="notification-copy"><strong>${esc(n.title)}</strong><small>${esc(n.text)}</small><small class="notification-time">${fmtDate(n.time)}</small></span><span class="notification-arrow">›</span></button>`).join(''):'<div class="notifications-empty"><span>✓</span><strong>Nenhuma notificação</strong><p>Novos chamados e serviços em aberto aparecerão aqui.</p></div>';
}
function closeNotifications(){notificationsPanel?.classList.add('hidden');notificationsToggle?.setAttribute('aria-expanded','false')}
notificationsToggle?.addEventListener('click',e=>{e.stopPropagation();const opening=notificationsPanel.classList.contains('hidden');notificationsPanel.classList.toggle('hidden');notificationsToggle.setAttribute('aria-expanded',String(opening));if(opening)renderNotifications()});
$('#notificationsClose')?.addEventListener('click',closeNotifications);
document.addEventListener('click',e=>{if(!e.target.closest('.notifications-wrap'))closeNotifications()});
$('#notificationsList')?.addEventListener('click',e=>{const item=e.target.closest('[data-notification-service]');if(!item)return;const id=item.dataset.notificationService;const status=item.dataset.notificationStatus;closeNotifications();navigate(status==='pending'?'pending':'active');const service=services.find(s=>s.id===id);if(service)showDetails(id)});

// Menu de conta: trocar de conta retorna ao login; sair encerra a sessão no Supabase.
const accountMenuToggle=$('#accountMenuToggle');
const accountMenu=$('#accountMenu');
function closeAccountMenu(){if(accountMenu){accountMenu.classList.add('hidden');accountMenuToggle?.setAttribute('aria-expanded','false');}}
accountMenuToggle?.addEventListener('click',e=>{e.stopPropagation();const opening=accountMenu.classList.contains('hidden');accountMenu.classList.toggle('hidden');accountMenuToggle.setAttribute('aria-expanded',String(opening));});
document.addEventListener('click',e=>{if(!e.target.closest('.profile-wrap'))closeAccountMenu();});
async function leaveAccount(){
  closeAccountMenu();
  try{if(window.inkorSupabase)await window.inkorSupabase.auth.signOut();}catch(err){console.error('Erro ao sair:',err);}
  cloudReady=false;
  $('#loginPassword').value='';
  $('#loginError').textContent='';
  $('#loginGate').classList.remove('hidden');
  $('#loginEmail').focus();
}
$('#signOutBtn')?.addEventListener('click',leaveAccount);
$('#switchAccountBtn')?.addEventListener('click',leaveAccount);

bootOnline();


// Relatórios por intervalo e backup manual dos dados locais/online carregados.
function dateInputValue(d){const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10)}
function inReportRange(ts,start,end){if(!ts)return false;const d=dateInputValue(new Date(ts));return d>=start&&d<=end}
function reportDates(){return {start:$('#reportStart').value,end:$('#reportEnd').value}}
function reportServices(){const {start,end}=reportDates();return services.filter(s=>inReportRange(s.createdAt,start,end)||inReportRange(s.endAt,start,end))}
function renderReports(){if(!$('#reportStart').value){const now=new Date();$('#reportEnd').value=dateInputValue(now);const week=new Date(now);week.setDate(now.getDate()-6);$('#reportStart').value=dateInputValue(week)}const {start,end}=reportDates();const rows=reportServices();$('#reportCreated').textContent=services.filter(s=>inReportRange(s.createdAt,start,end)).length;$('#reportCompleted').textContent=services.filter(s=>s.status==='completed'&&inReportRange(s.endAt,start,end)).length;$('#reportActive').textContent=services.filter(s=>s.status==='active').length;$('#reportPending').textContent=services.filter(s=>s.status==='pending').length;$('#reportRangeLabel').textContent=`Período: ${start.split('-').reverse().join('/')} a ${end.split('-').reverse().join('/')}${resumoDePrazoDoRelatorio(start,end)}`;$('#reportRows').innerHTML=linhasDoRelatorioHtml(rows.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)));$('#reportEmpty').classList.toggle('hidden',rows.length>0)}
function csvCell(v){return '"'+String(v??'').replace(/"/g,'""')+'"'}
function exportReportCSV(){const {start,end}=reportDates();const rows=reportServices().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));downloadBlob('\ufeff'+montarCsvDoRelatorio(rows),`inkor-relatorio-${start}-a-${end}.csv`,'text/csv;charset=utf-8');showToast('Relatório CSV exportado.')}
function downloadBlob(content,filename,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function populateServiceSectors(selected=''){
  const options='<option value="">Selecione o setor</option>'+sectors.map(x=>`<option value="${esc(x.id)}" ${x.id===selected?'selected':''}>${esc(x.name)}</option>`).join('');
  $('#serviceSectorSelect').innerHTML=options;
}
function populateServiceEquipment(sectorId='',selected=''){
  const items=sectorId?equipment.filter(x=>x.sectorId===sectorId):[];
  $('#serviceEquipmentSelect').innerHTML=`<option value="">${sectorId?'Selecione o equipamento':'Selecione primeiro o setor'}</option>`+items.map(x=>`<option value="${esc(x.id)}" ${x.id===selected?'selected':''}>${esc(x.name)}${x.code?' · '+esc(x.code):''}</option>`).join('');
}
function renderEquipment(){
  const sectorSelect=$('#equipmentSectorSelect');if(!sectorSelect)return;
  sectorSelect.innerHTML=sectors.length?'<option value="">Selecione o setor</option>'+sectors.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join(''):'<option value="">Cadastre um setor primeiro</option>';
  $('#sectorRows').innerHTML=sectors.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.notes||'—')}</td><td>${equipment.filter(e=>e.sectorId===x.id).length}</td><td><button class="tiny-btn" data-edit-sector="${esc(x.id)}">✎ Editar</button> <button class="tiny-btn danger-action" data-delete-sector="${esc(x.id)}">Excluir</button></td></tr>`).join('')||'<tr><td colspan="4">Nenhum setor cadastrado. Você pode começar pelo formulário acima.</td></tr>';
  const searchText=($('#equipmentSearch')?.value||'').trim().toLowerCase();const filteredEquipment=equipment.filter(eq=>{const sec=sectors.find(x=>x.id===eq.sectorId);return `${eq.name} ${eq.code||''} ${sec?.name||''}`.toLowerCase().includes(searchText)});$('#equipmentSearchCount').textContent=`${filteredEquipment.length} equipamento(s)`;$('#equipmentList').innerHTML=filteredEquipment.map(eq=>{const sec=sectors.find(x=>x.id===eq.sectorId);const parts=Array.isArray(eq.parts)?eq.parts:[];const history=services.filter(s=>s.equipmentId===eq.id).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));return `<article class="equipment-card"><div class="equipment-card-head"><div><span class="eyebrow">${esc(sec?.name||'Setor não definido')}</span><h3>${esc(eq.name)}</h3><p>${eq.code?'Código: '+esc(eq.code):'Sem código de patrimônio'}</p></div><span class="pill medium">${history.length} manutenção(ões)</span></div>${eq.photo?`<img class="equipment-photo" src="${esc(eq.photo)}" alt="Foto de ${esc(eq.name)}" loading="lazy">`:''}<div class="equipment-actions"><button class="secondary-btn" data-add-part="${esc(eq.id)}">＋ Registrar peça</button><button class="secondary-btn" data-equipment-history="${esc(eq.id)}">Ver histórico</button><button class="secondary-btn" data-edit-equipment="${esc(eq.id)}">✎ Editar</button><button class="danger-btn" data-delete-equipment="${esc(eq.id)}">Excluir</button></div><div class="equipment-parts"><strong>Peças cadastradas (${parts.length})</strong>${parts.length?parts.map(p=>`<div class="part-row"><span><b>${esc(p.name)}</b><small>Código: ${esc(p.code)}${p.quantity?' · '+esc(p.quantity):''}${p.notes?' · '+esc(p.notes):''}</small></span><button class="tiny-btn" data-delete-part="${esc(eq.id)}" data-part-id="${esc(p.id)}">Remover</button></div>`).join(''):'<p class="muted">Nenhuma peça registrada ainda.</p>'}</div></article>`}).join('')||'<div class="empty-state"><h3>Nenhum equipamento cadastrado</h3><p>Cadastre um setor e depois registre os equipamentos de cada área.</p></div>';
}
$('#sectorForm')?.addEventListener('submit',e=>{e.preventDefault();const d=new FormData(e.currentTarget),name=String(d.get('name')).trim();if(sectors.some(x=>x.name.toLowerCase()===name.toLowerCase())){showToast('Esse setor já está cadastrado.');return}sectors.push({id:'SEC-'+Date.now(),name,notes:String(d.get('notes')||'').trim(),createdAt:Date.now()});save();e.currentTarget.reset();renderEquipment();populateServiceSectors('');showToast('Setor registrado.');});
$('#equipmentForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,d=new FormData(form);const name=String(d.get('name')).trim(),sectorId=String(d.get('sectorId'));if(!sectorId){showToast('Selecione um setor.');return}const file=d.get('photo');let photo='';if(file&&file.size){if(!file.type.startsWith('image/')){showToast('Selecione um arquivo de imagem.');return}photo=await salvarFoto(file,'equipamentos')}const item={id:'EQ-'+Date.now(),sectorId,name,code:String(d.get('code')||'').trim(),parts:[],createdAt:Date.now()};if(photo)item.photo=photo;equipment.push(item);save();form.reset();renderEquipment();showToast('Equipamento registrado.');});
$('#serviceSectorSelect')?.addEventListener('change',e=>populateServiceEquipment(e.target.value,''));
$('#equipmentSearch')?.addEventListener('input',renderEquipment);
$('#partForm')?.addEventListener('submit',e=>{e.preventDefault();const d=new FormData(e.currentTarget),eq=equipment.find(x=>x.id===d.get('equipmentId'));if(!eq)return;eq.parts=Array.isArray(eq.parts)?eq.parts:[];eq.parts.push({id:'PART-'+Date.now(),name:String(d.get('name')).trim(),code:String(d.get('code')).trim(),quantity:String(d.get('quantity')||'').trim(),notes:String(d.get('notes')||'').trim(),createdAt:Date.now()});save();closeModal('partModal');e.currentTarget.reset();renderEquipment();showToast('Peça cadastrada no equipamento.');});
function showEquipmentHistory(id){const eq=equipment.find(x=>x.id===id);if(!eq)return;const sec=sectors.find(x=>x.id===eq.sectorId);const history=services.filter(s=>s.equipmentId===id).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));const body=history.length?history.map(s=>`<div class="history-entry"><strong>${esc(s.id)} · ${esc(s.title)}</strong><small>${fmtDate(s.createdAt)} · ${s.status==='completed'?'Concluído':s.status==='active'?'Em aberto':'Chamado'}</small><p>${esc(s.completionNotes||s.description||'Sem relato registrado')}</p>${(s.partsUsed||[]).length?`<div class="used-parts"><b>Peças utilizadas</b>${s.partsUsed.map(p=>`<small>${esc(p.name)}${p.code?' · Código: '+esc(p.code):''}${p.quantity?' · Quantidade: '+esc(p.quantity):''}</small>`).join('')}</div>`:'<small>Peças utilizadas: não informadas</small>'}</div>`).join(''):'<p class="muted">Ainda não existem ordens vinculadas a este equipamento. Ao abrir um chamado e selecionar esta máquina, o histórico começará a ser formado.</p>';
$('#detailContent').innerHTML=`<div class="modal-header"><div><div class="eyebrow">HISTÓRICO DO EQUIPAMENTO</div><h2>${esc(eq.name)}</h2><p>${esc(sec?.name||'Setor não definido')} · ${esc(eq.code||'Sem código')}</p></div><button class="close-btn" data-close="detailModal">×</button></div><div class="detail-section"><h3>Peças cadastradas</h3><div class="detail-body">${(eq.parts||[]).length?eq.parts.map(p=>`<div class="part-row"><span><b>${esc(p.name)}</b><small>Código: ${esc(p.code)} ${p.quantity?'· '+esc(p.quantity):''}</small></span></div>`).join(''):'Nenhuma peça cadastrada.'}</div></div><div class="detail-section"><h3>Histórico de manutenção (${history.length})</h3>${body}</div><div class="modal-actions"><button class="secondary-btn" data-close="detailModal">Fechar</button><button class="primary-btn" data-add-part="${esc(eq.id)}">＋ Registrar peça</button></div>`;openModal('detailModal')}
document.addEventListener('click',async e=>{
 const addPart=e.target.closest('[data-add-part]');if(addPart){const id=addPart.dataset.addPart;closeModal('detailModal');$('#partForm').reset();$('#partForm [name=equipmentId]').value=id;openModal('partModal');return}
 const hist=e.target.closest('[data-equipment-history]');if(hist){showEquipmentHistory(hist.dataset.equipmentHistory);return}
 const delPart=e.target.closest('[data-delete-part]');if(delPart){const eq=equipment.find(x=>x.id===delPart.dataset.deletePart);if(!eq)return;eq.parts=(eq.parts||[]).filter(p=>p.id!==delPart.dataset.partId);save();renderEquipment();showToast('Peça removida do cadastro.');return}
 const delSector=e.target.closest('[data-delete-sector]');if(delSector){const id=delSector.dataset.deleteSector;if(equipment.some(x=>x.sectorId===id)){showToast('Mova ou exclua os equipamentos deste setor antes de removê-lo.');return}const ok=await showDialog({title:'Excluir setor?',message:'Esta ação não pode ser desfeita.',confirmLabel:'Excluir setor',showCancel:true,danger:true});if(!ok)return;sectors=sectors.filter(x=>x.id!==id);save();renderEquipment();populateServiceSectors('');showToast('Setor excluído.');}
});
function backupPayload(){return {application:'INKOR Maintenance',formatVersion:2,createdAt:new Date().toISOString(),services,employees,tasks,sectors,equipment,preventives}}
function downloadBackup(){const payload=backupPayload();downloadBlob(JSON.stringify(payload,null,2),`inkor-backup-${dateInputValue(new Date())}.json`,'application/json');$('#backupMeta').textContent=`Último backup baixado nesta sessão: ${new Date().toLocaleString('pt-BR')}.`;showToast('Backup JSON baixado. Guarde o arquivo em local seguro.')}
$('#generateReportBtn')?.addEventListener('click',renderReports);
$('#reportStart')?.addEventListener('change',renderReports);$('#reportEnd')?.addEventListener('change',renderReports);
$('#exportReportBtn')?.addEventListener('click',exportReportCSV);
function printMaintenanceReport(){if(!$('#reportsView').classList.contains('hidden')){window.print();return;}navigate('reports');setTimeout(()=>window.print(),180)}
$('#printReportBtn')?.addEventListener('click',printMaintenanceReport);
$('#downloadBackupBtn')?.addEventListener('click',downloadBackup);
$('#restoreBackupInput')?.addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const parsed=JSON.parse(await file.text());if(!Array.isArray(parsed.services)||!Array.isArray(parsed.employees)||!Array.isArray(parsed.tasks))throw new Error('Formato inválido.');const ok=await showDialog({title:'Restaurar backup?',subtitle:'Esta ação substitui os dados atuais',message:`O arquivo contém ${parsed.services.length} ordens, ${parsed.employees.length} colaboradores e ${parsed.tasks.length} tarefas. Faça isso apenas se tiver certeza.`,confirmLabel:'Restaurar dados',showCancel:true,danger:true});if(!ok)return;services=parsed.services;employees=parsed.employees;tasks=parsed.tasks;sectors=Array.isArray(parsed.sectors)?parsed.sectors:[];equipment=Array.isArray(parsed.equipment)?parsed.equipment:[];preventives=Array.isArray(parsed.preventives)?parsed.preventives:[];save();render();if(currentView==='reports')renderReports();showToast('Backup restaurado. Verifique os dados antes de continuar.')}catch(err){showToast(err.message==='Formato inválido.'?err.message:'Não foi possível ler esse backup JSON.')}finally{e.target.value=''}});
