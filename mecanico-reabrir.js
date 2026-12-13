// INKOR Maintenance — histórico de manutenção e reabertura de chamados na tela do mecânico (etapa 11)
// Carregue este arquivo DEPOIS do mecanico.js em mecanico.html. Requer CONFIGURAR-REABERTURA.sql no Supabase.
//  - Botão "Histórico de manutenção": todos os serviços concluídos pelo mecânico, com o que foi feito,
//    o material, o tempo e as reaberturas. Dá para buscar por número ou equipamento.
//  - Botão "Reabrir" nos concluídos: o chamado volta para "Em execução" com o mesmo número.
//  - "Finalizar ajuste": o mecânico escreve o que mudou ou o que acrescentou (material e foto são opcionais).
// Usa o que o mecanico.js expõe em window.inkorMecanico (rpc, toast, aviso, reduzirFoto, sair, token, chamados, recarregar).
(function () {
  const M = window.inkorMecanico;
  if (!M) return;
  const $ = s => document.querySelector(s);
  const { esc, toast, aviso, rpc } = M;

  let historico = [];
  let ocupado = false;
  let reabrindoId = null;
  let finalizandoId = null;
  let fotoDoAjuste = '';

  // ---------------------------------------------------------------- estilo e estrutura
  const estilo = document.createElement('style');
  estilo.textContent = `
    .hist-item{border:1px solid #dfe5eb;border-radius:12px;padding:12px 14px;margin:0 0 10px;background:#fff}
    .hist-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;cursor:pointer}
    .hist-head b{color:#123b69}.hist-head small{display:block;color:#7b8896;margin-top:2px}
    .hist-body{margin-top:10px;border-top:1px dashed #dfe5eb;padding-top:10px;font-size:13px;color:#33414f}
    .hist-body p{margin:0 0 8px;color:#33414f;white-space:pre-wrap}
    .hist-body img{width:100%;max-height:200px;object-fit:cover;border-radius:10px;margin:0 0 8px;border:1px solid #dfe5eb}
    .hist-round{background:#fff8ec;border-radius:10px;padding:9px 11px;margin:0 0 8px}
    .hist-round.done-round{background:#f1f8f5}
    .hist-count{margin:0 0 10px;font-size:13px}
    #historyBtn{margin-bottom:12px}`;
  document.head.appendChild(estilo);

  const folhas = document.createElement('div');
  folhas.innerHTML = `
  <div id="historySheet" class="sheet hidden"><div>
    <h1>Histórico de manutenção</h1>
    <p class="muted">Os serviços que você concluiu. Toque em um para ver o que foi feito ou para reabrir.</p>
    <input id="historySearch" type="search" placeholder="Buscar por número ou equipamento" style="margin:0 0 12px">
    <div id="historyMsg" class="msg err hidden"></div>
    <div id="historyList"></div>
    <button class="btn ghost" id="historyClose" type="button">Fechar</button>
  </div></div>

  <div id="reopenSheet" class="sheet hidden"><div>
    <h1>Reabrir chamado</h1>
    <p id="reopenTitle" class="muted"></p>
    <p>O chamado volta para "Em execução" com o mesmo número e o cronômetro recomeça. O que você já registrou fica guardado.</p>
    <div id="reopenMsg" class="msg err hidden"></div>
    <form id="reopenForm" novalidate>
      <label>O que faltou ou precisa ser feito? *<textarea id="reopenReason" rows="4" maxlength="1000" placeholder="Ex.: faltou apertar a correia e testar a máquina."></textarea></label>
      <button class="btn red" id="reopenBtn" type="submit">Reabrir chamado</button>
      <div style="height:10px"></div>
      <button class="btn ghost" id="reopenCancel" type="button">Cancelar</button>
    </form>
  </div></div>

  <div id="refinishSheet" class="sheet hidden"><div>
    <h1>Finalizar ajuste</h1>
    <p id="refinishTitle" class="muted"></p>
    <div id="refinishReason" class="parts"></div>
    <div id="refinishMsg" class="msg err hidden"></div>
    <form id="refinishForm" novalidate>
      <label>O que mudou ou foi acrescentado? *<textarea id="refinishNotes" rows="4" maxlength="2000" placeholder="Descreva o que foi feito a mais ou o que mudou em relação ao serviço anterior."></textarea></label>
      <label>Material acrescentado (opcional)<textarea id="refinishParts" rows="3" placeholder="Uma peça por linha: nome | código | quantidade"></textarea></label>
      <label>Foto do ajuste (opcional)<input id="refinishPhoto" type="file" accept="image/*"></label>
      <img id="refinishPreview" class="preview hidden" alt="Prévia da foto do ajuste">
      <div style="height:14px"></div>
      <button class="btn green" id="refinishBtn" type="submit">Finalizar ajuste</button>
      <div style="height:10px"></div>
      <button class="btn ghost" id="refinishCancel" type="button">Cancelar</button>
    </form>
  </div></div>`;
  document.body.append(...folhas.children);

  // Botão de acesso ao histórico, logo acima da lista de chamados.
  const botaoHistorico = document.createElement('button');
  botaoHistorico.id = 'historyBtn';
  botaoHistorico.type = 'button';
  botaoHistorico.className = 'btn ghost';
  botaoHistorico.textContent = '📋 Histórico de manutenção';
  const referencia = $('#appMsg');
  if (referencia) referencia.before(botaoHistorico);

  // ---------------------------------------------------------------- utilidades
  function dataHora(ms) {
    return ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  }

  function materialDe(s) {
    if (Array.isArray(s.partsUsed) && s.partsUsed.length) {
      return s.partsUsed.map(p => esc([p.name, p.code && `(${p.code})`, p.quantity && `x ${p.quantity}`].filter(Boolean).join(' '))).join('<br>');
    }
    if (s.partsText) return esc(s.partsText).replace(/\n/g, '<br>');
    return 'Nenhum';
  }

  function tempoTotal(s) {
    const rodada = s.startAt && s.endAt ? Math.max(0, s.endAt - s.startAt - (s.pausedMs || 0)) : 0;
    return rodada + (Number(s.priorWorkedMs) || 0);
  }

  function falta(erro) {
    return erro?.code === 'PGRST202' || /could not find the function/i.test(erro?.message || '');
  }

  const fechar = id => $(id).classList.add('hidden');
  const abrir = id => $(id).classList.remove('hidden');

  // ---------------------------------------------------------------- histórico
  function cartaoDoHistorico(s, aberto) {
    const rodadas = Array.isArray(s.reopens) ? s.reopens : [];
    const reaberturas = rodadas.map((r, i) => `
      <div class="hist-round ${r.closedAt ? 'done-round' : ''}">
        <b>↺ ${i + 1}ª reabertura · ${esc(dataHora(r.at))}${r.by ? ' · ' + esc(r.by) : ''}</b><br>
        Motivo: ${esc(r.reason)}<br>
        ${r.closedAt
          ? `<b>Ajuste (${esc(dataHora(r.closedAt))}${r.closedBy ? ' · ' + esc(r.closedBy) : ''}):</b> ${esc(r.notes)}${r.parts ? '<br>Material acrescentado: ' + esc(r.parts).replace(/\n/g, '<br>') : ''}${r.hasPhoto ? '<br><small class="muted">Foto do ajuste enviada ao coordenador.</small>' : ''}`
          : '<i>Em andamento.</i>'}
      </div>`).join('');
    return `<article class="hist-item" data-hid="${esc(s.id)}">
      <div class="hist-head" data-hist-toggle="${esc(s.id)}">
        <div><b>${esc(s.id)}</b> · ${esc(s.title)}<small>${esc(s.location || '')}</small><small>Concluído em ${esc(dataHora(s.endAt))}</small></div>
        ${rodadas.length ? `<span class="pill run">↺ ${rodadas.length}×</span>` : ''}
      </div>
      <div class="hist-body ${aberto ? '' : 'hidden'}">
        ${s.category ? `<span class="pill">${esc(s.category)}</span>` : ''}
        <p class="timer" style="color:#123b69;margin:6px 0 8px">◷ Tempo trabalhado: ${esc(M.duracao(tempoTotal(s)))}${s.estimate ? ' · estimado ' + esc(M.formatarHoras(s.estimate)) : ''}</p>
        <p><b>Serviço realizado:</b> ${s.completionNotes ? esc(s.completionNotes) : '<span class="muted">sem relato</span>'}</p>
        <p><b>Material:</b><br>${materialDe(s)}</p>
        ${s.completionPhoto ? `<img src="${esc(s.completionPhoto)}" alt="Foto após o conserto" loading="lazy">` : ''}
        ${reaberturas}
        <button class="btn ghost" data-reabrir="${esc(s.id)}" type="button" style="margin-top:6px">↺ Reabrir chamado</button>
      </div>
    </article>`;
  }

  function desenharHistorico(abrirId) {
    const termo = ($('#historySearch').value || '').trim().toLowerCase();
    const lista = historico.filter(s => !termo || `${s.id} ${s.title} ${s.location || ''}`.toLowerCase().includes(termo));
    $('#historyList').innerHTML = lista.length
      ? `<p class="muted hist-count">${lista.length} ${lista.length === 1 ? 'serviço concluído' : 'serviços concluídos'}</p>` + lista.map(s => cartaoDoHistorico(s, s.id === abrirId)).join('')
      : `<div class="card"><p style="margin:0">${historico.length ? 'Nenhum serviço encontrado para essa busca.' : 'Você ainda não concluiu nenhum serviço.'}</p></div>`;
  }

  async function abrirHistorico(abrirId) {
    $('#historySearch').value = '';
    aviso($('#historyMsg'), '');
    $('#historyList').innerHTML = '<p class="muted">Carregando…</p>';
    abrir('#historySheet');
    try {
      const r = await rpc('mechanic_history', { p_token: M.token() });
      if (!r?.ok) { fechar('#historySheet'); await M.sair('Sua sessão terminou. Entre novamente com o PIN.'); return; }
      historico = Array.isArray(r.services) ? r.services : [];
      desenharHistorico(abrirId);
      if (abrirId) $(`[data-hid="${CSS.escape(abrirId)}"]`)?.scrollIntoView({ block: 'start' });
    } catch (erro) {
      console.error(erro);
      $('#historyList').innerHTML = '';
      aviso($('#historyMsg'), falta(erro)
        ? 'Falta atualizar o banco de dados para ver o histórico. Avise o coordenador.'
        : 'Não foi possível carregar o histórico. Confira a internet.');
    }
  }

  $('#historySearch').addEventListener('input', () => desenharHistorico());
  $('#historyClose').addEventListener('click', () => fechar('#historySheet'));
  botaoHistorico.addEventListener('click', () => abrirHistorico());

  // ---------------------------------------------------------------- reabrir
  function abrirReabertura(id) {
    const s = historico.find(x => x.id === id) || M.chamados().find(x => x.id === id);
    if (!s) return;
    reabrindoId = id;
    $('#reopenForm').reset();
    aviso($('#reopenMsg'), '');
    $('#reopenTitle').textContent = `${s.id} · ${s.title}`;
    abrir('#reopenSheet');
    $('#reopenReason').focus();
  }

  function fecharReabertura() {
    fechar('#reopenSheet');
    reabrindoId = null;
  }
  $('#reopenCancel').addEventListener('click', fecharReabertura);

  $('#reopenForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (ocupado || !reabrindoId) return;
    const motivo = $('#reopenReason').value.trim();
    if (!motivo) return aviso($('#reopenMsg'), 'Escreva o que faltou ou precisa ser feito.');
    ocupado = true;
    const botao = $('#reopenBtn');
    botao.disabled = true;
    botao.textContent = 'Reabrindo…';
    try {
      const r = await rpc('mechanic_reopen', { p_token: M.token(), p_service_id: reabrindoId, p_reason: motivo });
      if (r?.ok) {
        fecharReabertura();
        fechar('#historySheet');
        toast('Chamado reaberto. O cronômetro começou.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (r?.error === 'session') {
        fecharReabertura();
        await M.sair('Sua sessão terminou. Entre novamente com o PIN.');
        return;
      } else if (r?.error === 'already_active') {
        aviso($('#reopenMsg'), `Você já está com "${r.title || 'outro serviço'}" em execução. Conclua ou pause esse serviço antes de reabrir outro.`);
      } else if (r?.error === 'not_completed') {
        aviso($('#reopenMsg'), 'Este chamado não está concluído. Atualize a lista.');
      } else if (r?.error === 'reason') {
        aviso($('#reopenMsg'), 'Escreva o que faltou ou precisa ser feito (até 1000 caracteres).');
      } else {
        aviso($('#reopenMsg'), 'Não foi possível reabrir. Atualize a lista e tente de novo.');
      }
    } catch (erro) {
      console.error(erro);
      aviso($('#reopenMsg'), falta(erro)
        ? 'Falta atualizar o banco de dados para reabrir chamados. Avise o coordenador.'
        : 'Sem conexão. Seu texto continua na tela; tente de novo.');
    } finally {
      ocupado = false;
      botao.disabled = false;
      botao.textContent = 'Reabrir chamado';
      await M.recarregar();
    }
  });

  // ---------------------------------------------------------------- finalizar ajuste
  function finalizar(s) {
    finalizandoId = s.id;
    fotoDoAjuste = '';
    $('#refinishForm').reset();
    $('#refinishPreview').classList.add('hidden');
    aviso($('#refinishMsg'), '');
    $('#refinishTitle').textContent = `${s.id} · ${s.title}`;
    $('#refinishReason').innerHTML = `<b>Motivo da reabertura</b>${esc(s.reopenReason || '')}`;
    abrir('#refinishSheet');
    $('#refinishNotes').focus();
  }

  function fecharFinalizacao() {
    fechar('#refinishSheet');
    finalizandoId = null;
  }
  $('#refinishCancel').addEventListener('click', fecharFinalizacao);

  $('#refinishPhoto').addEventListener('change', async e => {
    const arquivo = e.target.files?.[0];
    fotoDoAjuste = '';
    $('#refinishPreview').classList.add('hidden');
    if (!arquivo) return;
    try {
      fotoDoAjuste = await M.reduzirFoto(arquivo);
      $('#refinishPreview').src = fotoDoAjuste;
      $('#refinishPreview').classList.remove('hidden');
      aviso($('#refinishMsg'), '');
    } catch (_) {
      aviso($('#refinishMsg'), 'Não foi possível ler essa foto. Tente outra ou envie sem foto.');
    }
  });

  $('#refinishForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (ocupado || !finalizandoId) return;
    const notas = $('#refinishNotes').value.trim();
    if (!notas) return aviso($('#refinishMsg'), 'Descreva o que mudou ou foi acrescentado.');
    ocupado = true;
    const botao = $('#refinishBtn');
    botao.disabled = true;
    botao.textContent = 'Enviando…';
    try {
      const r = await rpc('mechanic_recomplete', {
        p_token: M.token(), p_service_id: finalizandoId, p_notes: notas,
        p_parts: $('#refinishParts').value.trim(), p_photo: fotoDoAjuste || null
      });
      if (r?.ok) {
        fecharFinalizacao();
        toast('Ajuste finalizado e enviado ao coordenador.');
      } else if (r?.error === 'session') {
        fecharFinalizacao();
        await M.sair('Sua sessão terminou. Entre novamente com o PIN.');
        return;
      } else if (r?.error === 'paused') {
        fecharFinalizacao();
        toast('Este serviço está pausado. Retome-o antes de finalizar.');
      } else if (r?.error === 'photo') {
        aviso($('#refinishMsg'), 'A foto ficou grande demais. Tire outra foto ou envie sem foto.');
      } else if (r?.error === 'not_reopened') {
        fecharFinalizacao();
        toast('Este chamado não está mais reaberto. Atualize a lista.');
      } else {
        aviso($('#refinishMsg'), 'Não foi possível finalizar. Atualize a lista e confira se o chamado ainda está em execução.');
      }
    } catch (erro) {
      console.error(erro);
      aviso($('#refinishMsg'), falta(erro)
        ? 'Falta atualizar o banco de dados para finalizar o ajuste. Avise o coordenador.'
        : 'Sem conexão. Seus dados continuam na tela; tente enviar de novo.');
    } finally {
      ocupado = false;
      botao.disabled = false;
      botao.textContent = 'Finalizar ajuste';
      await M.recarregar();
    }
  });

  // ---------------------------------------------------------------- cliques
  document.addEventListener('click', e => {
    const reabrir = e.target.closest('[data-reabrir]');
    if (reabrir) { abrirReabertura(reabrir.dataset.reabrir); return; }
    const verHistorico = e.target.closest('[data-historico]');
    if (verHistorico) { abrirHistorico(verHistorico.dataset.historico); return; }
    const alternar = e.target.closest('[data-hist-toggle]');
    if (alternar) alternar.parentElement.querySelector('.hist-body')?.classList.toggle('hidden');
  });

  window.inkorMecanicoReabrir = { finalizar };
})();
