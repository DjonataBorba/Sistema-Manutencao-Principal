// INKOR Maintenance — formulário da O.S. e conclusão (etapa 2)
// Carregue este arquivo DEPOIS do app.js, fotos.js e cadastros.js.
// Usa funções do app.js: $, esc, showToast, save, render, openModal, closeModal, services, equipment, sectors,
// person, updatePublicRequestTracking, renderServiceCards, renderEquipment, startCamera.

const TITULO_MAX_RESUMO = 60;

// Primeira frase da descrição, cortada em ~60 caracteres sem partir palavra.
function resumirDescricao(descricao) {
  const linha = String(descricao || '').split(/\r?\n/).map(l => l.trim()).find(Boolean) || '';
  const texto = linha.replace(/\s+/g, ' ');
  const primeira = texto.split(/[.!?]\s/)[0].replace(/[.!?]+$/, '').trim();
  if (primeira.length <= TITULO_MAX_RESUMO) return primeira;
  const corte = primeira.slice(0, TITULO_MAX_RESUMO + 1);
  const ultimoEspaco = corte.lastIndexOf(' ');
  const base = ultimoEspaco > 20 ? corte.slice(0, ultimoEspaco) : primeira.slice(0, TITULO_MAX_RESUMO);
  return base.replace(/[\s,;:\-–—]+$/, '') + '...';
}

// Título = [Equipamento] - [resumo da descrição]. Gerado uma vez e gravado na O.S.
function gerarTituloOS(equipmentId, descricao) {
  const eq = equipment.find(x => x.id === equipmentId);
  const resumo = resumirDescricao(descricao);
  return eq ? `${eq.name} - ${resumo}` : resumo;
}

// O campo "location" continua existindo nos dados (listas, relatórios e WhatsApp usam),
// mas agora é montado a partir do setor e do equipamento escolhidos.
function localizacaoDaOS(sectorId, equipmentId) {
  const setor = sectors.find(x => x.id === sectorId)?.name || '';
  const eq = equipment.find(x => x.id === equipmentId)?.name || '';
  return [setor, eq].filter(Boolean).join(' — ');
}

// ---------- Conclusão da O.S. ----------
let conclusaoServicoId = null;

function atualizarPreviaConclusao() {
  const svc = services.find(x => x.id === conclusaoServicoId);
  const previa = $('#completePhotoPreview');
  if (svc?.completionPhoto) {
    previa.src = svc.completionPhoto;
    previa.classList.remove('hidden');
  } else {
    previa.removeAttribute('src');
    previa.classList.add('hidden');
  }
}

// Substitui a antiga sequência de caixas de diálogo por um formulário único com tudo obrigatório.
completeService = function (id) {
  const s = services.find(x => x.id === id);
  if (!s) return;
  conclusaoServicoId = id;
  const form = $('#completeForm');
  form.reset();
  form.elements.serviceId.value = id;
  form.elements.notes.value = s.completionNotes || '';
  form.elements.parts.value = (s.partsUsed || []).map(p => `${p.name} | ${p.code || ''} | ${p.quantity || ''}`).join('\n');
  $('#completeSubtitle').textContent = `${s.id} · ${s.title}`;
  atualizarPreviaConclusao();
  openModal('completeModal');
};

function lerMaterialUtilizado(texto) {
  const bruto = String(texto || '').trim();
  if (/^(nenhum|nenhuma|sem material|n[ãa]o utilizou|n[ãa]o houve)\b/i.test(bruto)) return [];
  return bruto.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(linha => {
    const [name, code = '', quantity = ''] = linha.split('|').map(v => v.trim());
    return { name: name || linha, code, quantity };
  });
}

$('#completeForm').addEventListener('submit', e => {
  e.preventDefault();
  const d = new FormData(e.currentTarget);
  const s = services.find(x => x.id === d.get('serviceId'));
  if (!s) return;
  const notes = String(d.get('notes') || '').trim();
  const materialTexto = String(d.get('parts') || '').trim();
  if (!notes) { showToast('Descreva o serviço realizado.'); return; }
  if (!materialTexto) { showToast('Informe o material utilizado (ou escreva "Nenhum").'); return; }
  if (!s.completionPhoto) { showToast('Anexe a foto após o conserto para concluir.'); return; }
  const partsUsed = lerMaterialUtilizado(materialTexto);
  s.status = 'completed';
  s.endAt = Date.now();
  s.completionNotes = notes;
  s.partsUsed = partsUsed;
  s.completedBy = 'Coordenador';
  s.history = Array.isArray(s.history) ? s.history : [];
  s.history.push({
    at: s.endAt,
    action: 'Manutenção concluída',
    notes,
    partsUsed,
    employeeNames: (s.employees || []).map(id => person(id)?.name).filter(Boolean)
  });
  updatePublicRequestTracking(s, 'Concluído', 'O conserto foi finalizado pela equipe de manutenção.');
  save();
  closeModal('completeModal');
  conclusaoServicoId = null;
  render();
  if (['pending', 'active', 'completed'].includes(currentView)) renderServiceCards();
  if (currentView === 'equipment') renderEquipment();
  showToast(`${s.id} concluída e registrada no histórico.`);
});

// Foto escolhida do dispositivo. A foto fica gravada na própria O.S. (mesmo caminho da câmera existente).
$('#completePhotoInput').addEventListener('change', async e => {
  const arquivo = e.target.files?.[0];
  e.target.value = '';
  if (!arquivo) return;
  if (!arquivo.type.startsWith('image/')) { showToast('Selecione um arquivo de imagem.'); return; }
  const s = services.find(x => x.id === conclusaoServicoId);
  if (!s) return;
  showToast('Enviando foto…');
  const url = await salvarFoto(arquivo, 'conclusao');
  const fotoAntiga = s.completionPhoto;
  s.completionPhoto = url;
  s.completionPhotoAt = Date.now();
  s.history = Array.isArray(s.history) ? s.history : [];
  s.history.push({ at: s.completionPhotoAt, action: 'Foto após manutenção adicionada' });
  save();
  if (fotoAntiga && fotoAntiga !== url) removerFotoDoStorage(fotoAntiga);
  atualizarPreviaConclusao();
  showToast('Foto anexada.');
});

// Câmera: reaproveita a câmera existente (que grava em completionPhoto da O.S.).
$('#completeCameraBtn').addEventListener('click', () => {
  completionPhotoTargetId = conclusaoServicoId;
  startCamera();
});

// Quando a câmera fecha, atualiza a prévia da foto no formulário de conclusão.
new MutationObserver(() => {
  if (!$('#cameraModal').classList.contains('hidden')) return;
  completionPhotoTargetId = null; // evita que um "cancelar" da câmera deixe a O.S. de destino armada
  if (!$('#completeModal').classList.contains('hidden')) atualizarPreviaConclusao();
}).observe($('#cameraModal'), { attributes: true, attributeFilter: ['class'] });
