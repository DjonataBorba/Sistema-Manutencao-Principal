// INKOR Maintenance — pausa de serviço no painel do coordenador (etapa 7)
// Carregue este arquivo DEPOIS do app.js, etapa3.js, etapa4.js, etapa5.js e etapa6.js. Requer CONFIGURAR-PAUSA-MECANICO.sql.
//  - Em "Em aberto": botões "⏸ Pausar" e "▶ Retomar" (o mecânico também pausa pelo celular dele).
//  - O tempo parado é descontado do tempo executado, do atraso e do relatório.
// Usa do app.js: duration, runningTime, elapsedLabel, completeService, services, currentView, render, renderServiceCards,
// showToast, window.inkorSupabase. Usa da etapa3.js: atrasoDaOS.

const pausasDasOS = new Map();   // id da O.S. -> { pausedMs, pausedAt }

// Tempo realmente trabalhado: (fim ou agora) - início - tempo parado. Se estiver pausada, o tempo fica congelado.
function tempoTrabalhadoMs(s) {
  if (!s.startAt) return 0;
  const p = pausasDasOS.get(s.id);
  const fim = s.endAt || p?.pausedAt || Date.now();
  return Math.max(0, fim - s.startAt - (p?.pausedMs || 0));
}

runningTime = function (s) {
  return s.startAt ? duration(tempoTrabalhadoMs(s)) : '—';
};

elapsedLabel = function (s) {
  if (!s.startAt) return 'Não iniciado';
  const pausada = pausasDasOS.get(s.id)?.pausedAt;
  return pausada ? `${duration(tempoTrabalhadoMs(s))} trabalhados · ⏸ pausado` : `${duration(tempoTrabalhadoMs(s))} decorridos`;
};

// Atraso nos concluídos passa a considerar só o tempo trabalhado (sem as pausas).
atrasoDaOS = function (s) {
  if (s.status !== 'completed' || !s.startAt || !s.endAt || !(Number(s.estimate) > 0)) return null;
  const diferenca = tempoTrabalhadoMs(s) - Number(s.estimate) * 3600000;
  if (diferenca > 60000) return { atrasada: true, texto: `Atraso de ${duration(diferenca)}` };
  if (diferenca < -60000) return { atrasada: false, texto: `No prazo (${duration(-diferenca)} abaixo do estimado)` };
  return { atrasada: false, texto: 'No prazo' };
};

// ---------- Busca das pausas no banco ----------
let assinaturaPausas = '';

async function carregarPausas(forcar = false) {
  const c = window.inkorSupabase;
  if (!c) return;
  try {
    const { data: sessao } = await c.auth.getSession();
    if (!sessao?.session) return;                       // só com o coordenador logado
    const { data, error } = await c.rpc('list_service_pauses');
    if (error) throw error;
    const lista = Array.isArray(data) ? data : [];
    const assinatura = JSON.stringify(lista);
    if (assinatura === assinaturaPausas && !forcar) return;   // nada mudou: não redesenha a tela à toa
    assinaturaPausas = assinatura;
    pausasDasOS.clear();
    lista.forEach(p => pausasDasOS.set(p.id, { pausedMs: Number(p.pausedMs) || 0, pausedAt: p.pausedAt ? Number(p.pausedAt) : null }));
    render();
    if (['pending', 'active', 'completed'].includes(currentView)) renderServiceCards();
  } catch (e) {
    console.warn('Pausas indisponíveis (rode CONFIGURAR-PAUSA-MECANICO.sql no Supabase):', e?.message || e);
  }
}

// ---------- Botões e selo nos cartões de "Em aberto" ----------
new MutationObserver(() => {
  $('#serviceCards').querySelectorAll('.service-card').forEach(card => {
    if (card.dataset.pausaPronta) return;
    card.dataset.pausaPronta = '1';
    const concluir = card.querySelector('[data-complete]');       // só os cartões "Em aberto" têm este botão
    if (!concluir) return;
    const id = concluir.dataset.complete;
    const pausada = Boolean(pausasDasOS.get(id)?.pausedAt);

    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'tiny-btn';
    if (pausada) {
      botao.dataset.resumeService = id;
      botao.textContent = '▶ Retomar';
      botao.title = 'O tempo volta a contar de onde parou';
    } else {
      botao.dataset.pauseService = id;
      botao.textContent = '⏸ Pausar';
      botao.title = 'Para o tempo (ex.: surgiu uma urgência). Depois é só retomar';
    }
    concluir.after(botao);

    if (pausada) {
      const selo = document.createElement('span');
      selo.className = 'pill late';
      selo.textContent = '⏸ Pausado';
      (card.querySelector('.pill.active') || card.querySelector('.pill'))?.after(selo);
    }
  });
}).observe($('#serviceCards'), { childList: true });

document.addEventListener('click', async e => {
  const botao = e.target.closest('[data-pause-service], [data-resume-service]');
  if (!botao) return;
  const pausando = Boolean(botao.dataset.pauseService);
  const id = botao.dataset.pauseService || botao.dataset.resumeService;
  botao.disabled = true;
  try {
    const { data, error } = await window.inkorSupabase.rpc(pausando ? 'coordinator_pause_service' : 'coordinator_resume_service', { p_service_id: id });
    if (error) throw error;
    if (data?.ok) showToast(pausando ? 'Serviço pausado. O tempo parou de contar.' : 'Serviço retomado. O tempo voltou a contar.');
    else if (data?.error === 'already_active') showToast(`O mecânico já está com outro serviço em execução${data.title ? ' (' + data.title + ')' : ''}. Pause ou conclua esse antes de retomar.`);
    else if (data?.error === 'not_active') showToast('O banco ainda não registrou este serviço como em aberto. Aguarde alguns segundos e tente de novo.');
    else showToast('Não foi possível atualizar o serviço. Atualize a tela e tente de novo.');
  } catch (erro) {
    console.error(erro);
    const falta = erro?.code === 'PGRST202' || /could not find the function/i.test(erro?.message || '');
    showToast(falta ? 'Falta rodar o CONFIGURAR-PAUSA-MECANICO.sql no Supabase.' : 'Não foi possível pausar/retomar. Confira a conexão.');
  } finally {
    botao.disabled = false;
    await carregarPausas(true);
  }
});

// Não deixa o coordenador concluir um serviço que está pausado (o tempo parado ficaria contado como trabalhado).
const concluirAntesDaPausa = completeService;
completeService = async function (id) {
  await carregarPausas(true);
  if (pausasDasOS.get(id)?.pausedAt) {
    showToast('Este serviço está pausado. Retome-o antes de concluir.');
    return;
  }
  return concluirAntesDaPausa(id);
};

setTimeout(carregarPausas, 2500);
setInterval(carregarPausas, 10000);
