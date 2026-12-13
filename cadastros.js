// INKOR Maintenance — editar/excluir setores e equipamentos, foto do equipamento (etapa 1)
// Carregue este arquivo DEPOIS do app.js e do fotos.js.
const estadoFotoEquipamento = { novoArquivo: null, remover: false, urlTemporaria: '' };

function preencherSetoresNoSelect(select, selecionado) {
  select.innerHTML = sectors
    .map(x => `<option value="${esc(x.id)}" ${x.id === selecionado ? 'selected' : ''}>${esc(x.name)}</option>`)
    .join('');
}

function atualizarPreviaFotoEquipamento(url) {
  const previa = $('#equipmentEditPhotoPreview');
  const botaoRemover = $('#equipmentEditRemovePhoto');
  if (url) {
    previa.src = url;
    previa.classList.remove('hidden');
    botaoRemover.classList.remove('hidden');
  } else {
    previa.removeAttribute('src');
    previa.classList.add('hidden');
    botaoRemover.classList.add('hidden');
  }
}

function limparPreviaTemporaria() {
  if (estadoFotoEquipamento.urlTemporaria) URL.revokeObjectURL(estadoFotoEquipamento.urlTemporaria);
  estadoFotoEquipamento.urlTemporaria = '';
}

function abrirEdicaoSetor(id) {
  const setor = sectors.find(x => x.id === id);
  if (!setor) return;
  const form = $('#sectorEditForm');
  form.elements.id.value = setor.id;
  form.elements.name.value = setor.name;
  form.elements.notes.value = setor.notes || '';
  openModal('sectorEditModal');
}

function abrirEdicaoEquipamento(id) {
  const eq = equipment.find(x => x.id === id);
  if (!eq) return;
  const form = $('#equipmentEditForm');
  form.reset();
  limparPreviaTemporaria();
  Object.assign(estadoFotoEquipamento, { novoArquivo: null, remover: false });
  form.elements.id.value = eq.id;
  preencherSetoresNoSelect(form.elements.sectorId, eq.sectorId);
  form.elements.name.value = eq.name;
  form.elements.code.value = eq.code || '';
  atualizarPreviaFotoEquipamento(eq.photo || '');
  openModal('equipmentEditModal');
}

$('#sectorEditForm').addEventListener('submit', e => {
  e.preventDefault();
  const dados = new FormData(e.currentTarget);
  const setor = sectors.find(x => x.id === dados.get('id'));
  if (!setor) return;
  const nome = String(dados.get('name')).trim();
  if (!nome) {
    showToast('Informe o nome do setor.');
    return;
  }
  if (sectors.some(x => x.id !== setor.id && x.name.toLowerCase() === nome.toLowerCase())) {
    showToast('Já existe outro setor com esse nome.');
    return;
  }
  setor.name = nome;
  setor.notes = String(dados.get('notes') || '').trim();
  save();
  closeModal('sectorEditModal');
  renderEquipment();
  populateServiceSectors('');
  showToast('Setor atualizado.');
});

$('#equipmentEditPhotoInput').addEventListener('change', e => {
  const arquivo = e.target.files?.[0];
  if (!arquivo) return;
  if (!arquivo.type.startsWith('image/')) {
    showToast('Selecione um arquivo de imagem.');
    e.target.value = '';
    return;
  }
  limparPreviaTemporaria();
  estadoFotoEquipamento.novoArquivo = arquivo;
  estadoFotoEquipamento.remover = false;
  estadoFotoEquipamento.urlTemporaria = URL.createObjectURL(arquivo);
  atualizarPreviaFotoEquipamento(estadoFotoEquipamento.urlTemporaria);
});

$('#equipmentEditRemovePhoto').addEventListener('click', () => {
  limparPreviaTemporaria();
  estadoFotoEquipamento.novoArquivo = null;
  estadoFotoEquipamento.remover = true;
  $('#equipmentEditPhotoInput').value = '';
  atualizarPreviaFotoEquipamento('');
});

$('#equipmentEditForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const dados = new FormData(form);
  const eq = equipment.find(x => x.id === dados.get('id'));
  if (!eq) return;
  const setorId = String(dados.get('sectorId'));
  const nome = String(dados.get('name')).trim();
  if (!setorId || !nome) {
    showToast('Informe o setor e o nome do equipamento.');
    return;
  }
  const botao = form.querySelector('[type=submit]');
  botao.disabled = true;
  botao.textContent = 'Salvando…';
  try {
    const fotoAntiga = eq.photo || '';
    let fotoNova = fotoAntiga;
    if (estadoFotoEquipamento.novoArquivo) fotoNova = await salvarFoto(estadoFotoEquipamento.novoArquivo, 'equipamentos');
    else if (estadoFotoEquipamento.remover) fotoNova = '';
    eq.sectorId = setorId;
    eq.name = nome;
    eq.code = String(dados.get('code') || '').trim();
    if (fotoNova) eq.photo = fotoNova;
    else delete eq.photo;
    save();
    if (fotoNova !== fotoAntiga) removerFotoDoStorage(fotoAntiga);
    limparPreviaTemporaria();
    closeModal('equipmentEditModal');
    renderEquipment();
    showToast('Equipamento atualizado.');
  } finally {
    botao.disabled = false;
    botao.textContent = 'Salvar alterações';
  }
});

// Foto "após o conserto" enviada pelo botão "＋ Adicionar foto" (o evento certo é "change").
document.addEventListener('change', async e => {
  const campo = e.target.closest?.('[data-completed-photo-upload]');
  if (!campo) return;
  const arquivo = campo.files?.[0];
  campo.value = '';
  if (!arquivo) return;
  if (!arquivo.type.startsWith('image/')) {
    showToast('Selecione um arquivo de imagem.');
    return;
  }
  const servico = services.find(x => x.id === campo.dataset.completedPhotoUpload);
  if (!servico) return;
  showToast('Enviando foto…');
  const url = await salvarFoto(arquivo, 'conclusao');
  const fotoAntiga = servico.completionPhoto;
  servico.completionPhoto = url;
  servico.completionPhotoAt = Date.now();
  servico.history = Array.isArray(servico.history) ? servico.history : [];
  servico.history.push({ at: servico.completionPhotoAt, action: 'Foto após manutenção adicionada' });
  save();
  if (fotoAntiga && fotoAntiga !== url) removerFotoDoStorage(fotoAntiga);
  render();
  if (currentView === 'completed') renderServiceCards();
  showToast('Foto adicionada ao histórico da manutenção.');
});

document.addEventListener('click', async e => {
  const editarSetor = e.target.closest('[data-edit-sector]');
  if (editarSetor) {
    abrirEdicaoSetor(editarSetor.dataset.editSector);
    return;
  }
  const editarEquip = e.target.closest('[data-edit-equipment]');
  if (editarEquip) {
    abrirEdicaoEquipamento(editarEquip.dataset.editEquipment);
    return;
  }
  const excluirEquip = e.target.closest('[data-delete-equipment]');
  if (excluirEquip) {
    const id = excluirEquip.dataset.deleteEquipment;
    const eq = equipment.find(x => x.id === id);
    if (!eq) return;
    const vinculadas = services.filter(s => s.equipmentId === id).length;
    if (vinculadas) {
      showToast(`Este equipamento tem ${vinculadas} ordem(ns) de serviço vinculada(s). Exclua essas ordens antes ou use "Editar" para corrigir o cadastro.`);
      return;
    }
    const ok = await showDialog({
      title: 'Excluir equipamento?',
      subtitle: eq.name,
      message: 'O cadastro do equipamento, suas peças e a foto serão removidos. Essa ação não pode ser desfeita.',
      confirmLabel: 'Excluir equipamento',
      showCancel: true,
      danger: true
    });
    if (!ok) return;
    equipment = equipment.filter(x => x.id !== id);
    save();
    removerFotoDoStorage(eq.photo);
    renderEquipment();
    showToast('Equipamento excluído.');
    return;
  }
  if (e.target.closest('#migratePhotosBtn')) migrarFotosAntigas();
});
