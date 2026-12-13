// INKOR Maintenance — acesso do mecânico por PIN (etapa 6), lado do coordenador
// Carregue este arquivo DEPOIS do app.js e das etapas anteriores. Requer CONFIGURAR-ACESSO-MECANICO.sql no Supabase.
//  - Aplica no painel o que os mecânicos fizeram em mecanico.html (iniciar / concluir).
//  - Define, troca e remove o PIN de cada colaborador (tela Equipe) e copia o link da tela do mecânico.
//  - Chamados enviados mostram "aguardando início" e ganham o botão "Iniciar agora" (para quando o mecânico
//    não puder usar o celular).
// Usa funções do app.js e das etapas anteriores: $, esc, showToast, showDialog, save, render, openModal, closeModal,
// services, employees, person, salvarFoto, lerMaterialUtilizado, renovarPreventivaDoServico, renderServiceCards.

// ---------- Aplicar eventos dos mecânicos ----------
let aplicandoEventosDosMecanicos = false;

async function salvarEstadoAgora() {
  save(); // localStorage e agenda o envio normal
  const { error } = await window.inkorSupabase.from('maintenance_app_state').upsert({
    id: 1,
    data: { services, employees, tasks, sectors, equipment, preventives },
    updated_at: new Date().toISOString()
  }, { onConflict: 'id' });
  if (error) throw error;
}

function atualizarTelasDeServicos() {
  render();
  if (['pending', 'active', 'completed'].includes(currentView)) renderServiceCards();
}

async function aplicarEventosDosMecanicos() {
  if (aplicandoEventosDosMecanicos || !cloudReady || !window.inkorSupabase) return;
  aplicandoEventosDosMecanicos = true;
  try {
    const { data: eventos, error } = await window.inkorSupabase
      .from('maintenance_mechanic_events').select('*').is('applied_at', null).order('id', { ascending: true }).limit(50);
    if (error) throw error;
    if (!eventos?.length) return;

    let iniciados = 0, concluidos = 0;
    const resolvidos = [];
    for (const ev of eventos) {
      const s = services.find(x => x.id === ev.service_id);
      if (!s) {
        // Chamado que não existe neste painel: só descarta se o evento já tem mais de um dia.
        if (Date.now() - Date.parse(ev.created_at) > 86400000) resolvidos.push(ev.id);
        continue;
      }
      // Evento criado ANTES desta O.S. existir = sobrou de outra O.S. que tinha o mesmo número (número reaproveitado).
      if (s.createdAt && Date.parse(ev.created_at) < Number(s.createdAt) - 60000) { resolvidos.push(ev.id); continue; }
      const quando = Date.parse(ev.created_at) || Date.now();
      const nome = person(ev.employee_id)?.name || 'Mecânico';
      s.history = Array.isArray(s.history) ? s.history : [];

      if (ev.kind === 'start' && s.status === 'pending') {
        s.status = 'active';
        s.startAt = quando;
        delete s.endAt;
        if (!(s.employees || []).includes(ev.employee_id)) s.employees = [ev.employee_id];
        s.history.push({ at: quando, action: 'Serviço iniciado pelo mecânico', employeeNames: [nome] });
        iniciados++;
      }

      if (ev.kind === 'complete' && s.status !== 'completed') {
        const d = ev.data || {};
        const partsUsed = lerMaterialUtilizado(d.parts_text || '');
        if (!s.startAt) s.startAt = quando;
        s.status = 'completed';
        s.endAt = quando;
        s.completionNotes = String(d.notes || '');
        s.partsUsed = partsUsed;
        s.completedBy = nome;
        if (d.photo) {
          s.completionPhoto = await salvarFoto(d.photo, 'conclusao', { semReduzir: true, silencioso: true });
          s.completionPhotoAt = quando;
        }
        s.history.push({ at: quando, action: 'Manutenção concluída', notes: s.completionNotes, partsUsed, employeeNames: [nome] });
        renovarPreventivaDoServico(s);
        concluidos++;
      }
      resolvidos.push(ev.id);
    }

    if (iniciados || concluidos) await salvarEstadoAgora();
    if (resolvidos.length) {
      const { error: marcarErro } = await window.inkorSupabase
        .from('maintenance_mechanic_events').update({ applied_at: new Date().toISOString() }).in('id', resolvidos);
      if (marcarErro) console.warn('Não foi possível marcar os eventos como aplicados:', marcarErro);
    }
    if (iniciados || concluidos) {
      atualizarTelasDeServicos();
      const partes = [];
      if (iniciados) partes.push(iniciados === 1 ? '1 serviço iniciado' : `${iniciados} serviços iniciados`);
      if (concluidos) partes.push(concluidos === 1 ? '1 serviço concluído' : `${concluidos} serviços concluídos`);
      showToast(`Atualização dos mecânicos: ${partes.join(' e ')}.`);
    }
  } catch (erro) {
    console.warn('Não foi possível aplicar as atualizações dos mecânicos:', erro);
  } finally {
    aplicandoEventosDosMecanicos = false;
  }
}
setInterval(aplicarEventosDosMecanicos, 8000);

// ---------- Lista de Chamados: enviado / iniciar agora ----------
function nomesDoEnvio(s) {
  return (s.sentTo || []).map(id => person(id)?.name).filter(Boolean).join(', ');
}

new MutationObserver(() => {
  if (currentView !== 'pending') return;
  $('#serviceCards').querySelectorAll('.service-card').forEach(card => {
    if (card.dataset.envioPronto) return;
    card.dataset.envioPronto = '1';
    const s = services.find(x => x.id === card.querySelector('[data-detail]')?.dataset.detail);
    if (!s || s.status !== 'pending' || !(s.sentTo || []).length) return;
    const selo = document.createElement('span');
    selo.className = 'pill active';
    selo.textContent = `➤ Enviado a ${nomesDoEnvio(s) || 'mecânico'} · aguardando início`;
    card.querySelector('.service-meta')?.append(selo);
    const botao = document.createElement('button');
    botao.className = 'tiny-btn';
    botao.type = 'button';
    botao.dataset.startService = s.id;
    botao.textContent = '▶ Iniciar agora';
    botao.title = 'Inicia o serviço pelo coordenador (use se o mecânico não puder tocar em Iniciar)';
    card.querySelector('[data-assign]')?.after(botao);
  });
}).observe($('#serviceCards'), { childList: true });

document.addEventListener('click', async e => {
  const botao = e.target.closest('[data-start-service]');
  if (!botao) return;
  const s = services.find(x => x.id === botao.dataset.startService);
  if (!s || s.status !== 'pending') return;
  const ok = await showDialog({
    title: 'Iniciar o serviço agora?',
    subtitle: s.title,
    message: `O tempo começa a contar agora e o chamado passa para "Em aberto". O normal é o mecânico tocar em Iniciar no celular dele${nomesDoEnvio(s) ? ' (' + nomesDoEnvio(s) + ')' : ''}.`,
    confirmLabel: 'Iniciar agora',
    showCancel: true
  });
  if (!ok) return;
  s.status = 'active';
  s.startAt = Date.now();
  delete s.endAt;
  s.history = Array.isArray(s.history) ? s.history : [];
  s.history.push({ at: s.startAt, action: 'Serviço iniciado pelo coordenador', employeeNames: (s.employees || []).map(id => person(id)?.name).filter(Boolean) });
  updatePublicRequestTracking(s, 'Conserto em andamento', 'O conserto foi iniciado pela equipe de manutenção.');
  save();
  atualizarTelasDeServicos();
  showToast('Serviço iniciado. O tempo está contando.');
});

// ---------- PIN dos mecânicos (tela Equipe) ----------
let pinsDefinidos = new Set();

async function carregarPinsDefinidos() {
  if (!cloudReady || !window.inkorSupabase) return;
  try {
    const { data, error } = await window.inkorSupabase.rpc('list_mechanic_pin_status');
    if (error) throw error;
    pinsDefinidos = new Set(Array.isArray(data) ? data : []);
    decorarEquipe();
  } catch (erro) {
    console.warn('Não foi possível consultar os PINs (rode CONFIGURAR-ACESSO-MECANICO.sql):', erro);
  }
}

function decorarEquipe() {
  $('#teamGrid').querySelectorAll('.employee-card').forEach(card => {
    const id = card.querySelector('[data-employee]')?.dataset.employee;
    if (!id) return;
    card.querySelectorAll('[data-pin-badge], [data-pin-employee]').forEach(x => x.remove());
    const tem = pinsDefinidos.has(id);
    const selo = document.createElement('p');
    selo.dataset.pinBadge = '1';
    selo.className = 'muted';
    selo.style.cssText = 'margin:8px 0 0;font-size:12px';
    selo.textContent = tem ? '🔑 Acesso do mecânico: PIN definido' : '🔑 Acesso do mecânico: sem PIN';
    card.querySelector('.employee-status')?.after(selo);
    const botao = document.createElement('button');
    botao.className = 'secondary-btn';
    botao.type = 'button';
    botao.dataset.pinEmployee = id;
    botao.textContent = tem ? '🔑 Trocar PIN' : '🔑 Definir PIN';
    card.querySelector('.employee-actions')?.prepend(botao);
  });
}
new MutationObserver(decorarEquipe).observe($('#teamGrid'), { childList: true });

const navegarAntesDosPins = navigate;
navigate = function (view) {
  navegarAntesDosPins(view);
  if (view === 'team') carregarPinsDefinidos();
};

document.addEventListener('click', e => {
  const botao = e.target.closest('[data-pin-employee]');
  if (!botao) return;
  const emp = person(botao.dataset.pinEmployee);
  if (!emp) return;
  const f = $('#pinForm');
  f.reset();
  f.elements.employeeId.value = emp.id;
  $('#pinSubtitle').textContent = `${emp.name} entra pelo botão "Acesso do mecânico" da tela inicial, escolhendo o nome e digitando este PIN.`;
  $('#pinRemoveBtn').classList.toggle('hidden', !pinsDefinidos.has(emp.id));
  openModal('pinModal');
});

$('#pinGenerateBtn').addEventListener('click', () => {
  $('#pinForm').elements.pin.value = String(Math.floor(1000 + Math.random() * 9000));
});

$('#pinForm').addEventListener('submit', async e => {
  e.preventDefault();
  const id = e.currentTarget.elements.employeeId.value;
  const pin = String(e.currentTarget.elements.pin.value || '').trim();
  if (!/^[0-9]{4,6}$/.test(pin)) { showToast('O PIN deve ter de 4 a 6 números.'); return; }
  try {
    await salvarEstadoAgora(); // garante que o colaborador já está no banco antes de criar o PIN
    const { error } = await window.inkorSupabase.rpc('set_mechanic_pin', { p_employee_id: id, p_pin: pin });
    if (error) throw error;
    closeModal('pinModal');
    showToast(`PIN definido para ${person(id)?.name || 'o mecânico'}. Anote: ele não aparece de novo.`);
    carregarPinsDefinidos();
  } catch (erro) {
    console.error(erro);
    showToast('Não foi possível salvar o PIN. Confira se rodou CONFIGURAR-ACESSO-MECANICO.sql no Supabase.');
  }
});

$('#pinRemoveBtn').addEventListener('click', async () => {
  const id = $('#pinForm').elements.employeeId.value;
  const ok = await showDialog({
    title: 'Remover o acesso do mecânico?',
    subtitle: person(id)?.name || '',
    message: 'O PIN deixa de funcionar e a sessão aberta no celular dele é encerrada. Você pode definir outro PIN depois.',
    confirmLabel: 'Remover acesso',
    showCancel: true,
    danger: true
  });
  if (!ok) return;
  try {
    const { error } = await window.inkorSupabase.rpc('clear_mechanic_pin', { p_employee_id: id });
    if (error) throw error;
    closeModal('pinModal');
    showToast('Acesso removido.');
    carregarPinsDefinidos();
  } catch (erro) {
    console.error(erro);
    showToast('Não foi possível remover o acesso.');
  }
});
