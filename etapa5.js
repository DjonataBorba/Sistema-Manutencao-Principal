// INKOR Maintenance — manutenções preventivas (etapa 5)
// Carregue este arquivo DEPOIS do app.js e das etapas anteriores.
// - Cadastro de preventivas: setor, equipamento, peças, descrição da atividade, data e período de repetição.
// - Na data prevista, a preventiva vira um chamado automaticamente (lista "Chamados").
// - Ao concluir esse chamado, a preventiva é renovada: próxima data = data da conclusão + período.
// Usa funções do app.js e das etapas 2 e 3: $, esc, showToast, showDialog, save, render, openModal, closeModal,
// services, equipment, sectors, tasks, preventives, gerarTituloOS, localizacaoDaOS, servicosDoCatalogo.

viewNames.preventive = ['Preventivas', 'Programe manutenções recorrentes. Na data prevista, elas viram chamados automaticamente.'];

// ---------- Datas ----------
function paraISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function hojeISO() { return paraISO(new Date()); }

function somarPeriodo(iso, quantidade, unidade) {
  const [a, m, d] = iso.split('-').map(Number);
  const data = new Date(a, m - 1, d);
  if (unidade === 'meses') {
    const dia = data.getDate();
    data.setDate(1);
    data.setMonth(data.getMonth() + quantidade);
    data.setDate(Math.min(dia, new Date(data.getFullYear(), data.getMonth() + 1, 0).getDate()));
  } else {
    data.setDate(data.getDate() + quantidade * (unidade === 'semanas' ? 7 : 1));
  }
  return paraISO(data);
}

function dataBR(iso) {
  const [a, m, d] = String(iso || '').split('-');
  return a && m && d ? `${d}/${m}/${a}` : '—';
}

function diasAte(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const [ha, hm, hd] = hojeISO().split('-').map(Number);
  return Math.round((new Date(a, m - 1, d) - new Date(ha, hm - 1, hd)) / 86400000);
}

// ---------- Peças previstas ----------
function lerPecasExtras(texto) {
  return String(texto || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(linha => {
    const [name, code = '', quantity = ''] = linha.split('|').map(v => v.trim());
    return { name: name || linha, code, quantity };
  });
}

// Peças cadastradas no equipamento (as marcadas) + as digitadas à parte, na versão atual do cadastro.
function pecasDaPreventiva(p) {
  const eq = equipment.find(x => x.id === p.equipmentId);
  const marcadas = (eq?.parts || [])
    .filter(x => (p.partIds || []).includes(x.id))
    .map(x => ({ name: x.name, code: x.code || '', quantity: x.quantity || '' }));
  return [...marcadas, ...lerPecasExtras(p.extraParts)];
}

// ---------- Geração automática de chamados ----------
function proximoNumeroOS() {
  return services.reduce((max, s) => Math.max(max, Number(String(s.id).replace('OS-', '')) || 0), 1048) + 1;
}

function chamadoDaPreventiva(p) {
  const pecas = pecasDaPreventiva(p);
  const textoPecas = pecas.length
    ? '\n\nPeças previstas:\n' + pecas.map(x => `- ${x.name}${x.code ? ' · ' + x.code : ''}${x.quantity ? ' · ' + x.quantity : ''}`).join('\n')
    : '';
  return {
    id: 'OS-' + proximoNumeroOS(),
    title: gerarTituloOS(p.equipmentId, 'Preventiva: ' + p.description),
    category: p.category || 'Mecânica',
    priority: 'Média',
    sectorId: p.sectorId,
    equipmentId: p.equipmentId,
    location: localizacaoDaOS(p.sectorId, p.equipmentId),
    description: `Manutenção preventiva programada para ${dataBR(p.nextDate)}.\n\n${p.description}${textoPecas}`,
    estimate: Number(p.estimate) > 0 ? Number(p.estimate) : 1,
    taskName: p.taskName || '',
    suggestedAt: `${p.nextDate}T08:00`,
    plannedParts: pecas,
    photo: '',
    status: 'pending',
    employees: [],
    createdAt: Date.now(),
    history: [{ at: Date.now(), action: 'Chamado gerado automaticamente pela preventiva' }],
    preventiveId: p.id
  };
}

// Cria os chamados das preventivas vencidas. Devolve quantos foram criados.
function gerarChamadosDePreventivas() {
  const hoje = hojeISO();
  let criados = 0;
  let alterou = false;
  preventives.forEach(p => {
    if (p.active === false) return;
    if (p.currentServiceId) {
      const atual = services.find(s => s.id === p.currentServiceId);
      if (atual && atual.status !== 'completed') return;       // ainda há chamado em andamento
      // Chamado excluído (cancelado) ou concluído sem renovação: renova a partir de hoje.
      p.currentServiceId = '';
      const base = atual && atual.endAt ? paraISO(new Date(atual.endAt)) : hoje;
      p.nextDate = somarPeriodo(base, Number(p.periodValue) || 1, p.periodUnit || 'dias');
      alterou = true;
      return;
    }
    if (!p.nextDate || p.nextDate > hoje) return;
    if (!equipment.some(x => x.id === p.equipmentId)) return;  // equipamento removido
    const chamado = chamadoDaPreventiva(p);
    services.unshift(chamado);
    knownServiceIds.add(String(chamado.id));
    p.currentServiceId = chamado.id;
    criados++;
    alterou = true;
  });
  if (alterou) save();
  if (criados) showToast(criados === 1 ? 'Um chamado de preventiva foi gerado.' : `${criados} chamados de preventiva foram gerados.`);
  return criados;
}

function atualizarListasDeServicos() {
  if (['pending', 'active', 'completed'].includes(currentView)) renderServiceCards();
}

// Toda renderização geral confere as preventivas; a cada minuto também (a página pode ficar aberta por dias).
const renderizarOriginal = render;
render = function () {
  renderizarOriginal();
  if (gerarChamadosDePreventivas()) {
    renderizarOriginal();
    atualizarListasDeServicos();
  }
  renderPreventivas();
};
setInterval(() => { if (gerarChamadosDePreventivas()) { render(); atualizarListasDeServicos(); } }, 60000);

// ---------- Renovação ao concluir ----------
// Renova a preventiva ligada ao chamado concluído: próxima data = data da conclusão + período.
function renovarPreventivaDoServico(s) {
  if (!s || s.status !== 'completed' || !s.preventiveId) return null;
  const p = preventives.find(x => x.id === s.preventiveId && x.currentServiceId === s.id);
  if (!p) return null;
  p.lastDoneAt = s.endAt;
  p.currentServiceId = '';
  p.nextDate = somarPeriodo(paraISO(new Date(s.endAt || Date.now())), Number(p.periodValue) || 1, p.periodUnit || 'dias');
  save();
  return p;
}

$('#completeForm').addEventListener('submit', e => {
  const s = services.find(x => x.id === new FormData(e.currentTarget).get('serviceId'));
  const p = renovarPreventivaDoServico(s);
  if (!p) return;
  renderPreventivas();
  showToast(`Preventiva renovada: próxima em ${dataBR(p.nextDate)}.`);
});

// Na conclusão, sugere as peças previstas como material utilizado (o mecânico confere e ajusta).
const concluirServicoOriginal = completeService;
completeService = function (id) {
  concluirServicoOriginal(id);
  const s = services.find(x => x.id === id);
  const campo = $('#completeForm').elements.parts;
  if (s?.plannedParts?.length && !campo.value.trim()) {
    campo.value = s.plannedParts.map(x => `${x.name} | ${x.code || ''} | ${x.quantity || ''}`).join('\n');
  }
};

// ---------- Tela "Preventivas" ----------
function situacaoDaPreventiva(p) {
  if (p.currentServiceId) {
    const s = services.find(x => x.id === p.currentServiceId);
    if (s) return `<span class="pill ${s.status === 'active' ? 'active' : 'pending'}">${esc(s.id)} · ${s.status === 'active' ? 'Em aberto' : 'Chamado'}</span>`;
  }
  const dias = diasAte(p.nextDate);
  if (dias < 0) return '<span class="pill late">Atrasada</span>';
  if (dias === 0) return '<span class="pill active">Hoje</span>';
  return `<span class="pill medium">em ${dias} dia${dias === 1 ? '' : 's'}</span>`;
}

function renderPreventivas() {
  const corpo = $('#preventiveRows');
  if (!corpo) return;
  const ordenadas = [...preventives].sort((a, b) => String(a.nextDate).localeCompare(String(b.nextDate)));
  corpo.innerHTML = ordenadas.map(p => {
    const eq = equipment.find(x => x.id === p.equipmentId);
    const setor = sectors.find(x => x.id === p.sectorId)?.name || '';
    return `<tr>
      <td><strong>${esc(eq?.name || 'Equipamento removido')}</strong><br><small>${esc(setor)}</small></td>
      <td>${esc(p.description)}</td>
      <td>${pecasDaPreventiva(p).length}</td>
      <td>${esc(dataBR(p.nextDate))}<br>${situacaoDaPreventiva(p)}</td>
      <td>${esc(p.periodValue)} ${esc(p.periodUnit)}</td>
      <td class="task-actions"><button class="tiny-btn" data-edit-preventive="${esc(p.id)}">✎ Editar</button> <button class="tiny-btn danger-action" data-delete-preventive="${esc(p.id)}">Excluir</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="6">Nenhuma preventiva cadastrada. Use "＋ Nova preventiva" para começar.</td></tr>';
}

// ---------- Formulário ----------
function preencherSetoresDaPreventiva(selecionado) {
  $('#preventiveSector').innerHTML = '<option value="">Selecione o setor</option>' +
    sectors.map(x => `<option value="${esc(x.id)}" ${x.id === selecionado ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
}

function preencherEquipamentosDaPreventiva(setorId, selecionado) {
  const itens = setorId ? equipment.filter(x => x.sectorId === setorId) : [];
  $('#preventiveEquipment').innerHTML = `<option value="">${setorId ? 'Selecione o equipamento' : 'Selecione primeiro o setor'}</option>` +
    itens.map(x => `<option value="${esc(x.id)}" ${x.id === selecionado ? 'selected' : ''}>${esc(x.name)}${x.code ? ' · ' + esc(x.code) : ''}</option>`).join('');
}

function preencherServicosDaPreventiva(selecionadoNome) {
  const itens = servicosDoCatalogo($('#preventiveSector').value, $('#preventiveEquipment').value);
  const anterior = selecionadoNome ?? $('#preventiveTask').selectedOptions[0]?.dataset.nome ?? '';
  $('#preventiveTask').innerHTML = `<option value="">${itens.length ? 'Sem serviço do catálogo (tempo padrão de 1 h)' : 'Nenhum serviço no catálogo para este equipamento'}</option>` +
    itens.map(({ t, i }) => `<option value="${i}" data-nome="${esc(t.name)}" ${t.name === anterior ? 'selected' : ''}>${esc(t.name)} · ${esc(formatarHoras(t.hours))}</option>`).join('');
}

function preencherPecasDaPreventiva(equipamentoId, marcadas = []) {
  const eq = equipment.find(x => x.id === equipamentoId);
  const pecas = eq?.parts || [];
  $('#preventiveParts').innerHTML = pecas.length
    ? pecas.map(x => `<label class="employee-choice"><input type="checkbox" name="partIds" value="${esc(x.id)}" ${marcadas.includes(x.id) ? 'checked' : ''}><span><strong>${esc(x.name)}</strong><small>${esc([x.code, x.quantity].filter(Boolean).join(' · '))}</small></span></label>`).join('')
    : `<p class="field-help">${equipamentoId ? 'Este equipamento ainda não tem peças cadastradas. Use "Outras peças" abaixo.' : 'Escolha o equipamento para ver as peças cadastradas.'}</p>`;
}

function abrirEditorDePreventiva(id = null) {
  const p = id ? preventives.find(x => x.id === id) : null;
  const f = $('#preventiveForm');
  f.reset();
  f.elements.id.value = p?.id || '';
  $('#preventiveModalTitle').textContent = p ? 'Editar preventiva' : 'Nova preventiva';
  preencherSetoresDaPreventiva(p?.sectorId || '');
  preencherEquipamentosDaPreventiva(p?.sectorId || '', p?.equipmentId || '');
  preencherServicosDaPreventiva(p?.taskName || '');
  preencherPecasDaPreventiva(p?.equipmentId || '', p?.partIds || []);
  if (p) {
    f.elements.description.value = p.description;
    f.elements.extraParts.value = p.extraParts || '';
    f.elements.nextDate.value = p.nextDate;
    f.elements.periodValue.value = p.periodValue;
    f.elements.periodUnit.value = p.periodUnit;
  } else {
    f.elements.nextDate.value = hojeISO();
  }
  openModal('preventiveModal');
}

$('#addPreventiveBtn').addEventListener('click', () => abrirEditorDePreventiva());

$('#preventiveSector').addEventListener('change', e => {
  preencherEquipamentosDaPreventiva(e.target.value, '');
  preencherServicosDaPreventiva('');
  preencherPecasDaPreventiva('', []);
});
$('#preventiveEquipment').addEventListener('change', e => {
  preencherServicosDaPreventiva('');
  preencherPecasDaPreventiva(e.target.value, []);
});

$('#preventiveForm').addEventListener('submit', e => {
  e.preventDefault();
  const form = e.currentTarget;
  const d = new FormData(form);
  const sectorId = String(d.get('sectorId') || '');
  const equipmentId = String(d.get('equipmentId') || '');
  const description = String(d.get('description') || '').trim();
  const nextDate = String(d.get('nextDate') || '');
  const periodValue = Math.floor(Number(d.get('periodValue')));
  if (!sectorId || !equipmentId) { showToast('Selecione o setor e o equipamento.'); return; }
  if (!description) { showToast('Descreva a atividade da preventiva.'); return; }
  if (!nextDate) { showToast('Informe a próxima data.'); return; }
  if (!(periodValue >= 1)) { showToast('Informe o período de repetição.'); return; }
  const indice = d.get('taskIndex');
  const servico = indice === '' || indice === null ? null : tasks[Number(indice)];
  const dados = {
    sectorId,
    equipmentId,
    description,
    partIds: d.getAll('partIds').map(String),
    extraParts: String(d.get('extraParts') || '').trim(),
    nextDate,
    periodValue,
    periodUnit: String(d.get('periodUnit') || 'dias'),
    taskName: servico?.name || '',
    estimate: servico ? Number(servico.hours) : 1,
    category: servico?.category || 'Mecânica'
  };
  const existente = d.get('id') ? preventives.find(x => x.id === d.get('id')) : null;
  if (existente) Object.assign(existente, dados);
  else preventives.push({ id: 'PRV-' + Date.now(), ...dados, currentServiceId: '', lastDoneAt: null, createdAt: Date.now() });
  save();
  closeModal('preventiveModal');
  render();
  atualizarListasDeServicos();
  showToast(existente ? 'Preventiva atualizada.' : 'Preventiva cadastrada.');
});

document.addEventListener('click', async e => {
  const editar = e.target.closest('[data-edit-preventive]');
  if (editar) { abrirEditorDePreventiva(editar.dataset.editPreventive); return; }
  const excluir = e.target.closest('[data-delete-preventive]');
  if (!excluir) return;
  const p = preventives.find(x => x.id === excluir.dataset.deletePreventive);
  if (!p) return;
  const eq = equipment.find(x => x.id === p.equipmentId);
  const ok = await showDialog({
    title: 'Excluir preventiva?',
    subtitle: `${eq?.name || 'Equipamento'} · ${p.description.slice(0, 60)}`,
    message: 'A preventiva deixa de gerar chamados. Um chamado já aberto continua na lista. Essa ação não pode ser desfeita.',
    confirmLabel: 'Excluir preventiva',
    showCancel: true,
    danger: true
  });
  if (!ok) return;
  preventives = preventives.filter(x => x.id !== p.id);
  save();
  renderPreventivas();
  showToast('Preventiva excluída.');
});

// ---------- Navegação ----------
const navegarAntesDasPreventivas = navigate;
navigate = function (view) {
  navegarAntesDasPreventivas(view);
  $('#preventiveView').classList.toggle('hidden', view !== 'preventive');
  if (view === 'preventive') $('#newServiceBtn').classList.add('hidden');
};
