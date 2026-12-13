// INKOR Maintenance — reabrir chamado concluído (etapa 11), lado do coordenador
// Carregue este arquivo DEPOIS de todos os outros scripts (depois do etapa8.js). Requer CONFIGURAR-REABERTURA.sql no Supabase.
//  - Botão "Reabrir chamado" nas O.S. concluídas (lista e detalhes). A O.S. volta para "Em aberto" com o MESMO número.
//  - Ao finalizar de novo, o coordenador escreve o que mudou ou foi acrescentado. A conclusão original não é sobrescrita:
//    cada reabertura fica guardada em s.reopens (motivo, quem reabriu, ajuste feito, material e foto).
//  - Aplica no painel as reaberturas e finalizações feitas pelos mecânicos em mecanico.html.
//  - O tempo de trabalho passa a somar as rodadas anteriores (s.priorWorkedMs).
// Usa funções do app.js e das etapas anteriores: $, esc, showToast, showDialog, openModal, closeModal, fmtDate, services,
// cloudReady, currentView, salvarFoto (fotos.js), lerMaterialUtilizado (etapa2), salvarEstadoAgora e
// atualizarTelasDeServicos (etapa6), tempoTrabalhadoMs, carregarPausas e pausasDasOS (etapa7).

(function () {
  const cliente = () => window.inkorSupabase;

  // ---------- Dados da reabertura (guardados na própria O.S.) ----------
  function reaberturas(s) { return Array.isArray(s.reopens) ? s.reopens : []; }
  function reaberturaAberta(s) {
    const ultima = reaberturas(s)[reaberturas(s).length - 1];
    return s.status === 'active' && Boolean(ultima) && !ultima.closedAt;
  }

  function dataHora(ts) {
    return ts ? new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  }

  function materialTexto(lista) {
    return (lista || []).map(p => `${p.name}${p.code ? ' (' + p.code + ')' : ''}${p.quantity ? ' x ' + p.quantity : ''}`).join('; ');
  }

  // Usadas pelo relatorio.js (tela, impressão e CSV).
  window.textoDasReaberturas = function (s) {
    return reaberturas(s).map((r, i) => {
      const abertura = `${i + 1}ª reabertura em ${dataHora(r.at)} por ${r.by || '—'}: ${r.reason}`;
      if (!r.closedAt) return `${abertura} → ainda em andamento`;
      const material = materialTexto(r.partsUsed);
      return `${abertura} → Ajuste em ${dataHora(r.closedAt)} por ${r.closedBy || '—'}: ${r.notes}${material ? ' · Material: ' + material : ''}`;
    }).join(' | ');
  };

  window.resumoDasReaberturas = function (s) {
    const lista = reaberturas(s);
    if (!lista.length) return '';
    const ultima = lista[lista.length - 1];
    return `Reaberta ${lista.length}×${ultima.closedAt && ultima.notes ? ' · Último ajuste: ' + ultima.notes : ' · reaberta e em andamento'}`;
  };

  // ---------- Tempo trabalhado: soma as rodadas anteriores ----------
  if (typeof tempoTrabalhadoMs === 'function') {
    const tempoDaRodada = tempoTrabalhadoMs;
    tempoTrabalhadoMs = function (s) {
      const anterior = Number(s.priorWorkedMs);
      return tempoDaRodada(s) + (anterior > 0 ? anterior : 0);
    };
  }

  // ---------- Aplicar reaberturas (do coordenador e dos mecânicos) no estado do sistema ----------
  let aplicando = false;
  let repetir = false;
  let avisouFaltaDoBanco = false;

  async function processarReaberturas() {
    if (!cloudReady || !cliente()) return;
    const { data: linhas, error } = await cliente().from('maintenance_service_reopens').select('*')
      .or('open_applied_at.is.null,and(closed_at.not.is.null,close_applied_at.is.null)')
      .order('id', { ascending: true }).limit(30);
    if (error) {
      if (!avisouFaltaDoBanco) { avisouFaltaDoBanco = true; console.warn('Reaberturas indisponíveis (rode CONFIGURAR-REABERTURA.sql no Supabase):', error.message || error); }
      return;
    }
    if (!linhas?.length) return;

    // Se o mecânico concluiu e ainda há conclusão dele esperando para entrar no painel (etapa6.js), espera:
    // senão a conclusão original (relato, material e foto) ficaria sem ser aplicada.
    const comConclusaoPendente = new Set();
    const idsParaAbrir = [...new Set(linhas.filter(r => !r.open_applied_at).map(r => r.service_id))];
    if (idsParaAbrir.length) {
      const { data: pendentes, error: erroPendentes } = await cliente().from('maintenance_mechanic_events')
        .select('service_id').eq('kind', 'complete').is('applied_at', null).in('service_id', idsParaAbrir);
      if (erroPendentes) throw erroPendentes;
      (pendentes || []).forEach(p => comConclusaoPendente.add(p.service_id));
    }

    const marcarAbertas = [], marcarFechadas = [], descartadas = [];
    let reabertas = 0, finalizadas = 0;

    for (const r of linhas) {
      const s = services.find(x => x.id === r.service_id);
      if (!s) {
        // O.S. que não existe neste painel (excluída): só descarta se a linha já tem mais de um dia.
        if (Date.now() - Date.parse(r.opened_at) > 86400000) descartadas.push(r.id);
        continue;
      }
      // Linha criada ANTES desta O.S. existir = sobrou de outra O.S. com o mesmo número (número reaproveitado).
      if (s.createdAt && Date.parse(r.opened_at) < Number(s.createdAt) - 60000) { descartadas.push(r.id); continue; }
      s.history = Array.isArray(s.history) ? s.history : [];
      s.reopens = Array.isArray(s.reopens) ? s.reopens : [];
      let registro = s.reopens.find(x => x.id === r.id);

      if (!r.open_applied_at) {
        if (!registro && comConclusaoPendente.has(r.service_id)) continue;   // volta no próximo ciclo
        if (!registro) {
          const quando = Date.parse(r.opened_at) || Date.now();
          registro = { id: r.id, at: quando, by: r.opened_by_name || 'Mecânico', reason: r.reason, workedMs: Number(r.worked_ms) || 0 };
          s.reopens.push(registro);
          s.priorWorkedMs = s.reopens.reduce((total, x) => total + (Number(x.workedMs) || 0), 0);
          s.status = 'active';
          s.startAt = quando;
          delete s.endAt;
          s.history.push({ at: quando, action: 'Chamado reaberto', notes: r.reason, employeeNames: [registro.by] });
          reabertas++;
        }
        marcarAbertas.push(r.id);
      }

      if (r.closed_at && !r.close_applied_at) {
        if (!registro) continue;
        if (!registro.closedAt) {
          const fim = Date.parse(r.closed_at) || Date.now();
          let foto = '';
          if (r.close_photo) {
            try {
              foto = /^data:/.test(r.close_photo)
                ? await salvarFoto(r.close_photo, 'conclusao', { semReduzir: true, silencioso: true })
                : r.close_photo;
            } catch (erroFoto) { console.warn('Não foi possível guardar a foto do ajuste:', erroFoto); }
          }
          Object.assign(registro, {
            closedAt: fim,
            closedBy: r.closed_by_name || 'Mecânico',
            notes: String(r.close_notes || ''),
            partsUsed: lerMaterialUtilizado(r.close_parts || ''),
            photo: foto || ''
          });
          s.status = 'completed';
          s.endAt = fim;
          s.history.push({ at: fim, action: 'Ajuste concluído', notes: registro.notes, partsUsed: registro.partsUsed, employeeNames: [registro.closedBy] });
          finalizadas++;
        }
        marcarFechadas.push(r.id);
      }
    }

    if (reabertas || finalizadas) await salvarEstadoAgora();   // se falhar, tenta de novo no próximo ciclo (nada foi marcado)

    const agora = new Date().toISOString();
    if (marcarAbertas.length) {
      const { error: e1 } = await cliente().from('maintenance_service_reopens').update({ open_applied_at: agora }).in('id', marcarAbertas);
      if (e1) console.warn('Não foi possível marcar reaberturas como aplicadas:', e1);
    }
    if (marcarFechadas.length) {
      const { error: e2 } = await cliente().from('maintenance_service_reopens').update({ close_applied_at: agora }).in('id', marcarFechadas);
      if (e2) console.warn('Não foi possível marcar finalizações como aplicadas:', e2);
    }
    if (descartadas.length) {
      await cliente().from('maintenance_service_reopens').update({ open_applied_at: agora, close_applied_at: agora }).in('id', descartadas);
    }

    if (reabertas || finalizadas) {
      atualizarTelasDeServicos();
      const partes = [];
      if (reabertas) partes.push(reabertas === 1 ? '1 chamado reaberto' : `${reabertas} chamados reabertos`);
      if (finalizadas) partes.push(finalizadas === 1 ? '1 ajuste finalizado' : `${finalizadas} ajustes finalizados`);
      showToast(`Atualização dos mecânicos: ${partes.join(' e ')}.`);
    }
  }

  async function aplicarReaberturas() {
    if (aplicando) { repetir = true; return; }
    aplicando = true;
    try {
      await processarReaberturas();
    } catch (erro) {
      console.warn('Não foi possível aplicar as reaberturas:', erro);
    } finally {
      aplicando = false;
      if (repetir) { repetir = false; setTimeout(aplicarReaberturas, 300); }
    }
  }
  setInterval(aplicarReaberturas, 8000);
  setTimeout(aplicarReaberturas, 3500);

  // ---------- Reabrir ----------
  function faltaFuncaoNoBanco(erro) {
    return erro?.code === 'PGRST202' || /could not find the function/i.test(erro?.message || '');
  }

  async function reabrirChamado(id) {
    const s = services.find(x => x.id === id);
    if (!s || s.status !== 'completed') return;
    closeModal('detailModal');
    const motivo = await showDialog({
      title: 'Reabrir chamado?',
      subtitle: `${s.id} · ${s.title}`,
      message: 'A O.S. volta para "Em aberto" com o mesmo número e o tempo recomeça a contar. A conclusão anterior fica guardada no histórico.',
      confirmLabel: 'Reabrir chamado',
      showCancel: true,
      input: true,
      inputLabel: 'O que faltou ou precisa ser feito? *'
    });
    if (motivo === null) return;
    const texto = String(motivo).trim();
    if (!texto) { showToast('Informe o que faltou para reabrir o chamado.'); return; }
    try {
      const { data, error } = await cliente().rpc('coordinator_reopen_service', { p_service_id: s.id, p_reason: texto });
      if (error) throw error;
      if (data?.ok) {
        await aplicarReaberturas();
        showToast(`${s.id} reaberta. Ela voltou para "Em aberto".`);
      } else if (data?.error === 'already_active') {
        await showDialog({
          title: 'Mecânico com outro serviço em execução',
          subtitle: data.title || '',
          message: 'Pause ou conclua esse serviço antes de reabrir esta O.S. (cada mecânico executa um serviço por vez).'
        });
      } else if (data?.error === 'not_completed') {
        showToast('O banco ainda não registrou esta O.S. como concluída. Aguarde alguns segundos e tente de novo.');
      } else {
        showToast('Não foi possível reabrir. Atualize a tela e tente de novo.');
      }
    } catch (erro) {
      console.error(erro);
      showToast(faltaFuncaoNoBanco(erro) ? 'Falta rodar o CONFIGURAR-REABERTURA.sql no Supabase.' : 'Não foi possível reabrir. Confira a conexão.');
    }
  }

  document.addEventListener('click', e => {
    const botao = e.target.closest('[data-reopen-service]');
    if (botao) reabrirChamado(botao.dataset.reopenService);
  });

  // ---------- Finalizar o ajuste (O.S. reaberta) ----------
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop hidden';
  modal.id = 'reopenFinishModal';
  modal.innerHTML = `<div class="modal">
    <div class="modal-header"><div><div class="eyebrow">REABERTURA</div><h2>Finalizar ajuste</h2><p id="reopenFinishSubtitle"></p></div><button type="button" class="close-btn" data-close="reopenFinishModal" aria-label="Fechar">×</button></div>
    <form id="reopenFinishForm">
      <input type="hidden" name="serviceId">
      <div class="form-grid">
        <p class="field-help full" id="reopenFinishReason"></p>
        <label class="full">O que mudou ou foi acrescentado? *<textarea name="notes" rows="4" maxlength="2000" placeholder="Descreva o que foi feito a mais ou o que mudou em relação ao serviço anterior."></textarea></label>
        <label class="full">Material acrescentado (opcional)<textarea name="parts" rows="3" placeholder="Uma peça por linha: nome | código | quantidade"></textarea></label>
        <div class="full photo-field"><span class="field-label">Foto do ajuste (opcional)</span><div class="photo-options"><label class="photo-option secondary-btn" for="reopenFinishPhoto"><span>▧</span> Escolher arquivo</label><input id="reopenFinishPhoto" class="visually-hidden-file" type="file" accept="image/*"></div><img id="reopenFinishPreview" class="photo-preview hidden" alt="Prévia da foto do ajuste"></div>
      </div>
      <div class="modal-actions"><button type="button" class="secondary-btn" data-close="reopenFinishModal">Cancelar</button><button type="submit" class="primary-btn" id="reopenFinishSubmit">Finalizar ajuste</button></div>
    </form></div>`;
  document.body.appendChild(modal);

  let fotoDoAjuste = null;
  let finalizando = false;

  function limparPreviaDoAjuste() {
    const previa = $('#reopenFinishPreview');
    if (previa.src && previa.src.startsWith('blob:')) URL.revokeObjectURL(previa.src);
    previa.removeAttribute('src');
    previa.classList.add('hidden');
    fotoDoAjuste = null;
  }

  function abrirFinalizacao(s) {
    const ultima = reaberturas(s)[reaberturas(s).length - 1];
    const form = $('#reopenFinishForm');
    form.reset();
    limparPreviaDoAjuste();
    form.elements.serviceId.value = s.id;
    $('#reopenFinishSubtitle').textContent = `${s.id} · ${s.title}`;
    $('#reopenFinishReason').textContent = ultima ? `Motivo da reabertura: ${ultima.reason}` : '';
    openModal('reopenFinishModal');
  }

  $('#reopenFinishPhoto').addEventListener('change', e => {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    if (!arquivo.type.startsWith('image/')) { showToast('Selecione um arquivo de imagem.'); return; }
    limparPreviaDoAjuste();
    fotoDoAjuste = arquivo;
    const previa = $('#reopenFinishPreview');
    previa.src = URL.createObjectURL(arquivo);
    previa.classList.remove('hidden');
  });

  $('#reopenFinishForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (finalizando) return;
    const form = e.currentTarget;
    const id = form.elements.serviceId.value;
    const notas = String(form.elements.notes.value || '').trim();
    const material = String(form.elements.parts.value || '').trim();
    if (!notas) { showToast('Descreva o que mudou ou foi acrescentado.'); return; }
    finalizando = true;
    const botao = $('#reopenFinishSubmit');
    botao.disabled = true;
    try {
      let url = '';
      if (fotoDoAjuste) {
        showToast('Enviando foto…');
        url = await salvarFoto(fotoDoAjuste, 'conclusao');
        if (!url) throw new Error('foto');
      }
      const { data, error } = await cliente().rpc('coordinator_recomplete_service', {
        p_service_id: id, p_notes: notas, p_parts: material, p_photo: url || null
      });
      if (error) throw error;
      if (data?.ok) {
        closeModal('reopenFinishModal');
        await aplicarReaberturas();
        showToast(`${id} concluída novamente. O ajuste ficou registrado no histórico.`);
      } else if (data?.error === 'paused') {
        showToast('Este serviço está pausado. Retome-o antes de finalizar.');
      } else if (data?.error === 'not_reopened') {
        showToast('O banco ainda não registrou esta reabertura. Aguarde alguns segundos e tente de novo.');
      } else {
        showToast('Não foi possível finalizar. Atualize a tela e tente de novo.');
      }
    } catch (erro) {
      console.error(erro);
      showToast(faltaFuncaoNoBanco(erro) ? 'Falta rodar o CONFIGURAR-REABERTURA.sql no Supabase.' : 'Não foi possível finalizar. Confira a conexão.');
    } finally {
      finalizando = false;
      botao.disabled = false;
    }
  });

  // O botão "Concluir serviço" de uma O.S. reaberta abre o formulário do ajuste (não o de conclusão normal,
  // que sobrescreveria o relato e a foto originais).
  const concluirNormal = completeService;
  completeService = async function (id) {
    const s = services.find(x => x.id === id);
    if (s && reaberturaAberta(s)) {
      if (typeof carregarPausas === 'function') await carregarPausas(true);
      if (typeof pausasDasOS !== 'undefined' && pausasDasOS.get(id)?.pausedAt) {
        showToast('Este serviço está pausado. Retome-o antes de concluir.');
        return;
      }
      abrirFinalizacao(s);
      return;
    }
    return concluirNormal(id);
  };

  // ---------- Cartões das listas ----------
  function blocoDaReabertura(r) {
    const ajuste = r.closedAt
      ? ` → <b>Ajuste:</b> ${esc(r.notes)}`
      : ' → <i>em andamento</i>';
    return `<b>Reabertura:</b> ${esc(r.reason)}${ajuste}`;
  }

  new MutationObserver(() => {
    $('#serviceCards').querySelectorAll('.service-card').forEach(card => {
      if (card.dataset.reabrirPronto) return;
      card.dataset.reabrirPronto = '1';
      const id = card.querySelector('[data-detail]')?.dataset.detail;
      const s = services.find(x => x.id === id);
      if (!s) return;
      const lista = reaberturas(s);

      if (s.status === 'completed') {
        const botao = document.createElement('button');
        botao.type = 'button';
        botao.className = 'tiny-btn';
        botao.dataset.reopenService = s.id;
        botao.textContent = '↺ Reabrir chamado';
        botao.title = 'Volta esta O.S. para "Em aberto" para fazer o que faltou';
        card.querySelector('.card-actions [data-detail]')?.before(botao);
      }
      if (reaberturaAberta(s)) {
        const concluir = card.querySelector('[data-complete]');
        if (concluir) concluir.textContent = '✓ Finalizar ajuste';
      }
      if (lista.length) {
        const selo = document.createElement('span');
        selo.className = 'pill medium';
        selo.textContent = `↺ Reaberta ${lista.length}×`;
        card.querySelector('.service-meta')?.append(selo);
        const texto = document.createElement('p');
        texto.className = 'card-description';
        texto.style.margin = '0 0 13px';
        texto.innerHTML = blocoDaReabertura(lista[lista.length - 1]);
        card.querySelector('.card-bottom')?.before(texto);
      }
    });
  }).observe($('#serviceCards'), { childList: true });

  // ---------- Detalhes da O.S.: histórico das reaberturas e botão de reabrir ----------
  new MutationObserver(() => {
    const topo = $('#detailContent');
    if (topo.querySelector('[data-reaberturas]')) return;
    const codigo = topo.querySelector('.eyebrow')?.textContent.split(' · ')[0]?.trim();
    const s = services.find(x => x.id === codigo);
    const acoes = topo.querySelector('.modal-actions');
    if (!s || !acoes) return;
    const lista = reaberturas(s);

    if (s.status === 'completed' && !acoes.querySelector('[data-reopen-service]')) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'primary-btn';
      botao.dataset.reopenService = s.id;
      botao.textContent = '↺ Reabrir chamado';
      acoes.append(botao);
    }
    if (lista.length) {
      const secao = document.createElement('div');
      secao.className = 'detail-section';
      secao.dataset.reaberturas = '1';
      secao.innerHTML = `<h3>Reaberturas (${lista.length})</h3><div class="detail-body">${lista.map((r, i) => {
        const material = materialTexto(r.partsUsed);
        return `<p style="margin:0 0 12px"><b>${i + 1}ª reabertura · ${esc(dataHora(r.at))} · ${esc(r.by || '—')}</b><br>Motivo: ${esc(r.reason)}<br>` +
          (r.closedAt
            ? `<b>Ajuste concluído em ${esc(dataHora(r.closedAt))} por ${esc(r.closedBy || '—')}:</b> ${esc(r.notes)}${material ? '<br>Material acrescentado: ' + esc(material) : ''}`
            : '<i>Reaberta e em andamento.</i>') +
          (r.photo ? `<br><img src="${esc(r.photo)}" alt="Foto do ajuste" style="width:100%;max-height:220px;object-fit:contain;border-radius:9px;background:#f5f7f9;margin-top:6px">` : '') +
          '</p>';
      }).join('')}</div>`;
      acoes.before(secao);
    }
  }).observe($('#detailContent'), { childList: true });
})();
