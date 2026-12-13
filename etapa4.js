// INKOR Maintenance — fluxo do mecânico (etapa 4)
// Carregue este arquivo DEPOIS do app.js e das etapas anteriores.
// Mudanças desta etapa:
//  - "Serviços a fazer" -> "Chamados"; "Em andamento" -> "Em aberto" (textos ajustados no app.js e index.html).
//  - "Iniciar serviço" -> "Enviar": o chamado é enviado ao mecânico escolhido; a O.S. grava sentTo (IDs dos
//    mecânicos) e sentAt. Desde a etapa 6 o chamado só passa para "Em aberto" quando o mecânico toca em
//    "Iniciar" (ou o coordenador inicia pelo botão da lista); é aí que o tempo começa a contar.
//  - Em "Em aberto": quadro com onde cada mecânico com serviço em aberto está trabalhando (quem está disponível não aparece).
// Usa funções do app.js: $, esc, services, employees, navigate, elapsedLabel, avatarColor, initials.

function quadroDeMecanicosHtml() {
  const emServico = new Map();
  services.filter(s => s.status === 'active').forEach(s => {
    (s.employees || []).forEach(id => { if (!emServico.has(id)) emServico.set(id, s); });
  });
  const ocupados = employees.filter(e => emServico.has(e.id));
  const linhaOcupado = e => {
    const s = emServico.get(e.id);
    return `<div class="team-row"><div class="avatar" style="background:${avatarColor(e.id)};color:#28516a">${esc(e.initials || initials(e.name))}</div><div class="team-details"><strong>${esc(e.name)}</strong><small>${esc(s.location || 'Local não informado')} · ${esc(s.id)} · ${esc(s.title)}</small></div><span class="availability busy">${esc(elapsedLabel(s))}</span></div>`;
  };
  return `<div class="panel-heading"><div><h2>Mecânicos em campo</h2><p>${ocupados.length} ${ocupados.length === 1 ? 'mecânico com serviço em aberto' : 'mecânicos com serviço em aberto'}</p></div></div>
    <div class="team-list">${ocupados.map(linhaOcupado).join('') || '<p class="muted">Nenhum mecânico em campo no momento.</p>'}</div>`;
}

function atualizarQuadroDeMecanicos() {
  const quadro = $('#mechanicBoard');
  if (!quadro) return;
  const visivel = currentView === 'active';
  quadro.classList.toggle('hidden', !visivel);
  if (visivel) quadro.innerHTML = quadroDeMecanicosHtml();
}

// A cada troca de tela e a cada nova renderização da lista (inclusive a atualização automática), refaz o quadro.
const navegarOriginal = navigate;
navigate = function (view) {
  navegarOriginal(view);
  atualizarQuadroDeMecanicos();
};
new MutationObserver(atualizarQuadroDeMecanicos).observe($('#serviceCards'), { childList: true });
