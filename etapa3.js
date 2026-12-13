// INKOR Maintenance — catálogo por setor/equipamento e atraso nos concluídos (etapa 3)
// Carregue este arquivo DEPOIS do app.js, fotos.js, cadastros.js e etapa2.js.
// Usa funções do app.js: $, esc, showToast, showDialog, save, render, openModal, duration, services, tasks, sectors, equipment.

// ---------- Catálogo (tela "Catálogo de tarefas") ----------
function nomeDoSetor(id) { return sectors.find(x => x.id === id)?.name || ''; }
function nomeDoEquipamento(id) { return equipment.find(x => x.id === id)?.name || ''; }

// Substitui a listagem antiga: agora mostra setor e equipamento, e permite excluir.
renderCatalog = function () {
  $('#catalogRows').innerHTML = tasks.map((t, i) => `<tr>
    <td>${esc(nomeDoSetor(t.sectorId) || 'Todos')}</td>
    <td>${esc(nomeDoEquipamento(t.equipmentId) || 'Todos')}</td>
    <td class="task-name">${esc(t.name)}</td>
    <td class="task-category">${esc(t.category)}</td>
    <td class="task-time">${esc(formatarHoras(t.hours))}</td>
    <td class="task-actions"><button class="tiny-btn" data-edit-task="${i}">✎ Editar</button> <button class="tiny-btn danger-action" data-delete-task="${i}">Excluir</button></td>
  </tr>`).join('') || '<tr><td colspan="6">Nenhum serviço no catálogo. Use "＋ Nova tarefa" para começar.</td></tr>';
};

function preencherSetoresDaTarefa(selecionado) {
  $('#taskSectorSelect').innerHTML = '<option value="">Todos os setores</option>' +
    sectors.map(x => `<option value="${esc(x.id)}" ${x.id === selecionado ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
}

function preencherEquipamentosDaTarefa(setorId, selecionado) {
  const select = $('#taskEquipmentSelect');
  const itens = setorId ? equipment.filter(x => x.sectorId === setorId) : [];
  select.innerHTML = `<option value="">${setorId ? 'Todos os equipamentos do setor' : 'Todos os equipamentos'}</option>` +
    itens.map(x => `<option value="${esc(x.id)}" ${x.id === selecionado ? 'selected' : ''}>${esc(x.name)}${x.code ? ' · ' + esc(x.code) : ''}</option>`).join('');
  select.disabled = !setorId;
}

const abrirEditorDaTarefaOriginal = openTaskEditor;
openTaskEditor = function (index = null) {
  abrirEditorDaTarefaOriginal(index);
  const t = index === null ? null : tasks[index];
  preencherSetoresDaTarefa(t?.sectorId || '');
  preencherEquipamentosDaTarefa(t?.sectorId || '', t?.equipmentId || '');
  $('#taskForm').elements.hours.value = horasParaCampo(t ? t.hours : 1);
};

$('#taskSectorSelect').addEventListener('change', e => preencherEquipamentosDaTarefa(e.target.value, ''));

document.addEventListener('click', async e => {
  const excluir = e.target.closest('[data-delete-task]');
  if (!excluir) return;
  const i = Number(excluir.dataset.deleteTask);
  const t = tasks[i];
  if (!t) return;
  const ok = await showDialog({
    title: 'Excluir serviço do catálogo?',
    subtitle: t.name,
    message: 'As ordens de serviço já criadas mantêm o tempo estimado que receberam. Essa ação não pode ser desfeita.',
    confirmLabel: 'Excluir',
    showCancel: true,
    danger: true
  });
  if (!ok) return;
  tasks.splice(i, 1);
  save();
  renderCatalog();
  showToast('Serviço removido do catálogo.');
});

// ---------- Formulário da O.S.: serviço do catálogo define o tempo estimado ----------
// Serviços válidos para o equipamento escolhido: os do equipamento, os do setor e os gerais.
function servicosDoCatalogo(setorId, equipamentoId) {
  if (!equipamentoId) return [];
  const peso = t => (t.equipmentId ? 0 : t.sectorId ? 1 : 2);
  return tasks
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => (!t.equipmentId || t.equipmentId === equipamentoId) && (!t.sectorId || t.sectorId === setorId))
    .sort((a, b) => peso(a.t) - peso(b.t) || a.t.name.localeCompare(b.t.name, 'pt-BR'));
}

function atualizarAjudaDoServico() {
  const select = $('#serviceTaskSelect');
  const ajuda = $('#serviceTaskHelp');
  const t = select.value === '' ? null : tasks[Number(select.value)];
  if (t) {
    ajuda.textContent = `Tempo estimado do catálogo: ${formatarHoras(t.hours)}.`;
    const categoria = $('#taskCategory');
    if (categoria && [...categoria.options].some(o => o.value === t.category)) categoria.value = t.category;
  } else if (!$('#serviceEquipmentSelect').value) {
    ajuda.textContent = 'Escolha o setor e o equipamento para ver os serviços.';
  } else if (select.options.length <= 1) {
    ajuda.textContent = 'Nenhum serviço cadastrado para este equipamento. Cadastre no Catálogo de tarefas para definir o tempo estimado.';
  } else {
    ajuda.textContent = 'O tempo estimado vem do serviço escolhido.';
  }
}

function atualizarServicosDoFormulario(selecionado = '') {
  const select = $('#serviceTaskSelect');
  const setorId = $('#serviceSectorSelect').value;
  const equipamentoId = $('#serviceEquipmentSelect').value;
  const itens = servicosDoCatalogo(setorId, equipamentoId);
  const anterior = selecionado !== '' ? String(selecionado) : select.value;
  const rotulo = !equipamentoId ? 'Selecione o equipamento primeiro'
    : itens.length ? 'Selecione o serviço' : 'Nenhum serviço no catálogo para este equipamento';
  select.innerHTML = `<option value="">${rotulo}</option>` +
    itens.map(({ t, i }) => `<option value="${i}">${esc(t.name)} · ${esc(formatarHoras(t.hours))}</option>`).join('');
  if (itens.some(({ i }) => String(i) === anterior)) select.value = anterior;
  select.required = itens.length > 0;
  atualizarAjudaDoServico();
}

// Sempre que a lista de equipamentos do formulário é refeita (novo, editar, trocar setor), refaz os serviços.
const preencherEquipamentosDaOSOriginal = populateServiceEquipment;
populateServiceEquipment = function (setorId = '', selecionado = '') {
  preencherEquipamentosDaOSOriginal(setorId, selecionado);
  atualizarServicosDoFormulario('');
};

$('#serviceEquipmentSelect').addEventListener('change', () => atualizarServicosDoFormulario(''));
$('#serviceTaskSelect').addEventListener('change', atualizarAjudaDoServico);

// Ao editar uma O.S., seleciona o serviço que ela já tinha.
const abrirEditorDaOSOriginal = openServiceEditor;
openServiceEditor = function (id) {
  abrirEditorDaOSOriginal(id);
  const s = services.find(x => x.id === id);
  if (!s?.taskName) return;
  const achado = servicosDoCatalogo(s.sectorId || '', s.equipmentId || '').find(({ t }) => t.name === s.taskName);
  if (achado) {
    $('#serviceTaskSelect').value = String(achado.i);
    atualizarAjudaDoServico();
  }
};

// Chamado pelo app.js ao salvar a O.S.
//  false  -> há serviços no catálogo para o equipamento e nenhum foi escolhido
//  null   -> não há serviço (catálogo sem opções); o tempo estimado segue o padrão provisório
//  objeto -> serviço escolhido, com o tempo estimado do catálogo
function resolverServicoCatalogo(valor) {
  const select = $('#serviceTaskSelect');
  if (valor === '' || valor === null || valor === undefined) return select.options.length > 1 ? false : null;
  const t = tasks[Number(valor)];
  if (!t) return null;
  return { taskName: t.name, estimate: Number(t.hours), category: t.category };
}

// "Enviar chamado" (antes "Programar equipe"): quando a O.S. veio do catálogo, o tempo estimado não é mais digitado.
const programarEquipeOriginal = assignService;
assignService = function (id) {
  programarEquipeOriginal(id);
  const s = services.find(x => x.id === id);
  const campo = $('#assignForm [name=estimate]');
  campo.readOnly = Boolean(s?.taskName);
  campo.title = s?.taskName ? 'Definido pelo catálogo de tarefas' : '';
};

// ---------- Concluídos: diferença entre tempo estimado e tempo executado ----------
function atrasoDaOS(s) {
  if (s.status !== 'completed' || !s.startAt || !s.endAt || !(Number(s.estimate) > 0)) return null;
  const diferenca = (s.endAt - s.startAt) - Number(s.estimate) * 3600000;
  if (diferenca > 60000) return { atrasada: true, texto: `Atraso de ${duration(diferenca)}` };
  if (diferenca < -60000) return { atrasada: false, texto: `No prazo (${duration(-diferenca)} abaixo do estimado)` };
  return { atrasada: false, texto: 'No prazo' };
}

// Cartões da lista "Concluídos": acrescenta o selo de atraso depois de cada renderização.
new MutationObserver(() => {
  $('#serviceCards').querySelectorAll('.service-card').forEach(card => {
    if (card.dataset.atrasoPronto) return;
    card.dataset.atrasoPronto = '1';
    const s = services.find(x => x.id === card.querySelector('[data-detail]')?.dataset.detail);
    const atraso = s && atrasoDaOS(s);
    const duracao = [...card.querySelectorAll('.pill.completed')].find(p => p.textContent.trim().startsWith('Duração'));
    if (!atraso || !duracao) return;
    const selo = document.createElement('span');
    selo.className = `pill ${atraso.atrasada ? 'late' : 'on-time'}`;
    selo.textContent = `${formatarHoras(s.estimate)} estimadas · ${atraso.texto}`;
    duracao.after(selo);
  });
}).observe($('#serviceCards'), { childList: true });

// Detalhes da O.S. concluída: bloco "Estimado x executado".
new MutationObserver(() => {
  const topo = $('#detailContent');
  const codigo = topo.querySelector('.eyebrow')?.textContent.split(' · ')[0]?.trim();
  const s = services.find(x => x.id === codigo);
  const atraso = s && atrasoDaOS(s);
  const estatisticas = topo.querySelector('.detail-stats');
  if (!atraso || !estatisticas || estatisticas.querySelector('[data-atraso]')) return;
  const bloco = document.createElement('div');
  bloco.className = 'detail-stat';
  bloco.dataset.atraso = '1';
  bloco.style.gridColumn = '1 / -1';
  bloco.innerHTML = `<small>Estimado x executado</small><strong style="color:${atraso.atrasada ? '#c53d3d' : '#087c57'}">${esc(formatarHoras(s.estimate))} estimadas · ${esc(duration(typeof tempoTrabalhadoMs === 'function' ? tempoTrabalhadoMs(s) : s.endAt - s.startAt))} executadas — ${esc(atraso.texto)}</strong>`;
  estatisticas.appendChild(bloco);
}).observe($('#detailContent'), { childList: true });
