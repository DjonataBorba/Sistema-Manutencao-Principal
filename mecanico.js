// INKOR Maintenance — tela do mecânico (etapa 6)
// Entra com nome + PIN (funções do Supabase em CONFIGURAR-ACESSO-MECANICO.sql) e vê só os chamados enviados a ele.
(function () {
  const $ = s => document.querySelector(s);
  const CHAVE = 'inkor-mecanico-sessao';
  let sb = null;
  let sessao = null;          // { token, employee: { id, name } }
  let chamados = [];
  let enviando = false;
  let fotoConclusao = '';
  let concluindoId = null;
  let pendentesVistos = null;   // ids dos chamados já vistos; null = ainda não carregou nesta sessão
  const TITULO = document.title;

  const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function cliente() {
    if (sb) return sb;
    if (!window.supabase || !window.INKOR_SUPABASE_URL || !window.INKOR_SUPABASE_KEY) {
      throw new Error('A conexão não carregou. Atualize a página e tente novamente.');
    }
    sb = window.supabase.createClient(window.INKOR_SUPABASE_URL, window.INKOR_SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    return sb;
  }

  async function rpc(nome, args) {
    const { data, error } = await cliente().rpc(nome, args);
    if (error) throw error;
    return data;
  }

  function aviso(el, texto) {
    el.textContent = texto || '';
    el.classList.toggle('hidden', !texto);
  }

  function toast(texto) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = texto;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  function duracao(ms) {
    const min = Math.max(0, Math.round(ms / 60000));
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m} min`;
  }

  function formatarHoras(horas) {
    const total = Math.round(Number(horas) * 60);
    if (!(total > 0)) return '';
    const h = Math.floor(total / 60), m = total % 60;
    if (!h) return `${m}min`;
    return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
  }

  function horario(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function classeDePrioridade(p) {
    return String(p || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  // ---------------------------------------------------------------- entrada
  async function carregarMecanicos() {
    const select = $('#mechanicSelect');
    try {
      const lista = await rpc('mechanic_list');
      if (!Array.isArray(lista) || !lista.length) {
        select.innerHTML = '<option value="">Nenhum mecânico com PIN cadastrado</option>';
        aviso($('#loginMsg'), 'Peça ao coordenador para cadastrar o seu PIN.');
        return;
      }
      select.innerHTML = '<option value="">Selecione seu nome</option>' +
        lista.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
    } catch (erro) {
      console.error(erro);
      select.innerHTML = '<option value="">Não foi possível carregar</option>';
      aviso($('#loginMsg'), 'Não foi possível carregar a lista. Confira a internet e atualize a página.');
    }
  }

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const id = $('#mechanicSelect').value;
    const pin = $('#pinInput').value.trim();
    aviso($('#loginMsg'), '');
    if (!id) return aviso($('#loginMsg'), 'Selecione o seu nome.');
    if (!/^[0-9]{4,6}$/.test(pin)) return aviso($('#loginMsg'), 'Digite o PIN de 4 a 6 números.');
    const botao = $('#loginBtn');
    botao.disabled = true;
    botao.textContent = 'Entrando…';
    try {
      const r = await rpc('mechanic_login', { p_employee_id: id, p_pin: pin });
      if (r?.ok) {
        sessao = { token: r.token, employee: r.employee };
        localStorage.setItem(CHAVE, JSON.stringify(sessao));
        $('#pinInput').value = '';
        await abrirApp();
      } else if (r?.error === 'locked') {
        aviso($('#loginMsg'), `Muitas tentativas erradas. Tente de novo em ${Math.max(1, Math.ceil((r.retry_seconds || 600) / 60))} min.`);
      } else {
        const resta = r?.attempts_left;
        aviso($('#loginMsg'), resta > 0 ? `PIN incorreto. Restam ${resta} tentativa${resta === 1 ? '' : 's'}.` : 'PIN incorreto.');
      }
    } catch (erro) {
      console.error(erro);
      aviso($('#loginMsg'), 'Não foi possível entrar. Confira a internet e tente novamente.');
    } finally {
      botao.disabled = false;
      botao.textContent = 'Entrar';
    }
  });

  async function sair(mensagem) {
    const token = sessao?.token;
    sessao = null;
    chamados = [];
    pendentesVistos = null;
    limparAlerta();
    localStorage.removeItem(CHAVE);
    $('#appView').classList.add('hidden');
    $('#logoutBtn').classList.add('hidden');
    $('#loginView').classList.remove('hidden');
    aviso($('#loginMsg'), mensagem || '');
    if (token) { try { await rpc('mechanic_logout', { p_token: token }); } catch (_) { /* sessão expira sozinha */ } }
    carregarMecanicos();
  }

  $('#logoutBtn').addEventListener('click', () => sair(''));
  $('#refreshBtn').addEventListener('click', () => carregarChamados(true));


  // ---------------------------------------------------------------- aviso de novo chamado
  // Funciona com a página aberta (inclusive em segundo plano): faixa na tela, vibração, som e, se o mecânico
  // permitir, notificação do celular. Com o celular bloqueado e a página fechada, use o aviso por WhatsApp.
  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      [0, 0.28].forEach(atraso => {
        const osc = ctx.createOscillator(), ganho = ctx.createGain();
        osc.type = 'sine'; osc.frequency.value = 880;
        ganho.gain.setValueAtTime(0.0001, ctx.currentTime + atraso);
        ganho.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + atraso + 0.02);
        ganho.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + atraso + 0.22);
        osc.connect(ganho); ganho.connect(ctx.destination);
        osc.start(ctx.currentTime + atraso); osc.stop(ctx.currentTime + atraso + 0.25);
      });
    } catch (_) { /* som é opcional */ }
  }

  function limparAlerta() {
    $('#newBanner').classList.add('hidden');
    document.title = TITULO;
  }

  function alertarNovos(novos) {
    const texto = novos.length === 1 ? `🔔 1 novo chamado: ${novos[0].title}` : `🔔 ${novos.length} novos chamados`;
    const banner = $('#newBanner');
    banner.textContent = texto;
    banner.classList.remove('hidden');
    document.title = `(${novos.length}) Novo chamado`;
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (_) { /* opcional */ }
    beep();
    if ('Notification' in window && Notification.permission === 'granted' && navigator.serviceWorker) {
      navigator.serviceWorker.ready.then(reg => reg.showNotification('Novo chamado de manutenção', {
        body: novos.length === 1 ? `${novos[0].title}${novos[0].location ? ' — ' + novos[0].location : ''}` : `${novos.length} novos chamados`,
        icon: 'inkor-logo.png', tag: 'novo-chamado', renotify: true, vibrate: [300, 150, 300]
      })).catch(() => {});
    }
  }

  function detectarNovosChamados() {
    const pendentes = chamados.filter(s => s.status === 'pending');
    if (pendentesVistos !== null) {
      const novos = pendentes.filter(s => !pendentesVistos.has(s.id));
      if (novos.length) alertarNovos(novos);
    }
    pendentesVistos = new Set(pendentes.map(s => s.id));
  }

  function atualizarBotaoDeAvisos() {
    const botao = $('#notifyBtn');
    const possivel = 'Notification' in window && Notification.permission === 'default' && 'serviceWorker' in navigator;
    botao.classList.toggle('hidden', !possivel);
  }

  $('#notifyBtn').addEventListener('click', async () => {
    try {
      const resposta = await Notification.requestPermission();
      toast(resposta === 'granted' ? 'Avisos ativados neste celular.' : 'Os avisos não foram permitidos.');
    } catch (_) { toast('Este navegador não permite avisos.'); }
    atualizarBotaoDeAvisos();
  });

  $('#newBanner').addEventListener('click', limparAlerta);

  // ---------------------------------------------------------------- chamados
  async function abrirApp() {
    $('#loginView').classList.add('hidden');
    $('#appView').classList.remove('hidden');
    $('#logoutBtn').classList.remove('hidden');
    atualizarBotaoDeAvisos();
    $('#helloName').textContent = `Olá, ${(sessao.employee.name || '').split(' ')[0] || 'mecânico'}`;
    await carregarChamados(true);
  }

  async function carregarChamados(avisar) {
    if (!sessao) return;
    try {
      const r = await rpc('mechanic_tasks', { p_token: sessao.token });
      if (!r?.ok) { await sair('Sua sessão terminou. Entre novamente com o PIN.'); return; }
      chamados = Array.isArray(r.services) ? r.services : [];
      aviso($('#appMsg'), '');
      desenhar();
      detectarNovosChamados();
    } catch (erro) {
      console.error(erro);
      if (avisar) aviso($('#appMsg'), 'Não foi possível atualizar. Confira a internet.');
    }
  }

  function cartao(s, corpoExtra) {
    const prioridade = s.priority ? `<span class="pill ${classeDePrioridade(s.priority)}">${esc(s.priority)}</span>` : '';
    const pecas = Array.isArray(s.plannedParts) && s.plannedParts.length
      ? `<div class="parts"><b>Peças previstas</b>${s.plannedParts.map(p => esc([p.name, p.code, p.quantity].filter(Boolean).join(' · '))).join('<br>')}</div>` : '';
    const reaberto = s.reopenOpen
      ? `<div class="parts" style="background:#fff3da;color:#7a5410"><b>↺ Chamado reaberto${s.reopenCount > 1 ? ' (' + s.reopenCount + 'ª vez)' : ''}</b>${esc(s.reopenReason || '')}</div>` : '';
    return `<article class="card job" data-id="${esc(s.id)}">
      ${prioridade}<span class="pill">${esc(s.id)}</span>${s.reopenOpen ? '<span class="pill run">↺ Reaberto</span>' : ''}${s.category ? `<span class="pill">${esc(s.category)}</span>` : ''}
      <h3>${esc(s.title)}</h3>
      <div class="where">${esc(s.location || 'Local não informado')}</div>
      ${s.photo ? `<img class="thumb" src="${esc(s.photo)}" alt="Foto do problema" loading="lazy">` : ''}
      <p class="desc">${esc(s.description || '')}</p>
      ${reaberto}${pecas}${corpoExtra}
    </article>`;
  }

  function desenhar() {
    const emAberto = chamados.filter(s => s.status === 'active');
    const ativos = emAberto.filter(s => !s.pausedAt);      // trabalhando agora
    const pausados = emAberto.filter(s => s.pausedAt);     // interrompidos (tempo parado)
    const pendentes = chamados.filter(s => s.status === 'pending');
    const concluidos = chamados.filter(s => s.status === 'completed').sort((a, b) => (b.endAt || 0) - (a.endAt || 0));
    $('#helloInfo').textContent = `${ativos.length} em execução · ${pausados.length} pausado${pausados.length === 1 ? '' : 's'} · ${pendentes.length} aguardando início`;

    $('#activeList').innerHTML = ativos.length ? '<h2>EM EXECUÇÃO</h2>' + ativos.map(s => cartao(s,
      `<p class="timer" data-timer="${esc(s.startAt || '')}" data-est="${esc(s.estimate || '')}" data-paused-ms="${esc(s.pausedMs || 0)}" data-prior-ms="${esc(s.priorWorkedMs || 0)}"></p>
       <button class="btn green" data-concluir="${esc(s.id)}" type="button">${s.reopenOpen ? 'Finalizar ajuste' : 'Concluir serviço'}</button>
       <div style="height:10px"></div>
       <button class="btn ghost" data-pausar="${esc(s.id)}" type="button">⏸ Pausar serviço</button>`)).join('') : '';

    $('#pausedList').innerHTML = pausados.length ? '<h2>PAUSADOS</h2>' + pausados.map(s => cartao(s,
      `<p class="timer" data-timer="${esc(s.startAt || '')}" data-est="${esc(s.estimate || '')}" data-paused-ms="${esc(s.pausedMs || 0)}" data-prior-ms="${esc(s.priorWorkedMs || 0)}" data-paused-at="${esc(s.pausedAt)}"></p>
       <button class="btn red" data-retomar="${esc(s.id)}" type="button" ${ativos.length ? 'disabled' : ''}>▶ Retomar serviço</button>
       ${ativos.length ? '<p class="muted" style="margin-top:8px">Conclua ou pause o serviço em execução antes de retomar este.</p>' : ''}`)).join('') : '';

    $('#pendingList').innerHTML = pendentes.length ? '<h2>AGUARDANDO INÍCIO</h2>' + pendentes.map(s => cartao(s,
      `${s.suggestedAt ? `<p class="muted">Horário sugerido: ${esc(horario(s.suggestedAt))}${s.estimate ? ' · Estimado: ' + esc(formatarHoras(s.estimate)) : ''}</p>` : (s.estimate ? `<p class="muted">Estimado: ${esc(formatarHoras(s.estimate))}</p>` : '')}
       <button class="btn red" data-iniciar="${esc(s.id)}" type="button" ${ativos.length ? 'disabled' : ''}>▶ Iniciar serviço</button>
       ${ativos.length ? '<p class="muted" style="margin-top:8px">Conclua ou pause o serviço em execução antes de iniciar outro.</p>' : ''}`)).join('') : '';

    $('#doneList').innerHTML = concluidos.length
      ? '<h2>CONCLUÍDOS RECENTES</h2><div class="card">' + concluidos.slice(0, 15).map(s =>
          `<div class="done" style="align-items:center"><span data-historico="${esc(s.id)}" style="cursor:pointer;flex:1;min-width:0"><b>${esc(s.id)}</b> · ${esc(s.title)}${s.reopenCount ? ` <span class="pill run">↺ ${esc(s.reopenCount)}×</span>` : ''}<br><small class="muted">${esc(s.endAt ? new Date(s.endAt).toLocaleDateString('pt-BR') : '')}</small></span><button class="btn ghost" data-reabrir="${esc(s.id)}" type="button" style="width:auto;padding:7px 11px;font-size:12px">↺ Reabrir</button></div>`).join('') + '</div>'
      : '';

    if (!ativos.length && !pausados.length && !pendentes.length) {
      $('#pendingList').innerHTML = '<div class="card"><p style="margin:0">Nenhum chamado para você agora. Quando o coordenador enviar um, ele aparece aqui.</p></div>';
    }
    atualizarCronometros();
  }

  function atualizarCronometros() {
    document.querySelectorAll('[data-timer]').forEach(el => {
      const inicio = Number(el.dataset.timer);
      if (!inicio) { el.textContent = ''; return; }
      const est = Number(el.dataset.est);
      const pausadoMs = Number(el.dataset.pausedMs) || 0;
      const pausadoEm = Number(el.dataset.pausedAt) || 0;      // se pausado, o tempo fica congelado neste instante
      const anteriorMs = Number(el.dataset.priorMs) || 0;      // tempo das rodadas anteriores (chamado reaberto)
      const trabalhado = Math.max(0, (pausadoEm || Date.now()) - inicio - pausadoMs) + anteriorMs;
      el.textContent = `${pausadoEm ? '⏸ Pausado · tempo trabalhado' : '◷ Em execução há'} ${duracao(trabalhado)}${est > 0 ? ` · estimado ${formatarHoras(est)}` : ''}`;
    });
  }

  document.addEventListener('click', async e => {
    const iniciar = e.target.closest('[data-iniciar]');
    if (iniciar && !enviando) {
      enviando = true;
      iniciar.disabled = true;
      try {
        const r = await rpc('mechanic_start', { p_token: sessao.token, p_service_id: iniciar.dataset.iniciar });
        if (r?.ok) toast('Serviço iniciado. O cronômetro começou.');
        else if (r?.error === 'session') { await sair('Sua sessão terminou. Entre novamente com o PIN.'); return; }
        else if (r?.error === 'already_active') toast('Conclua o serviço em execução antes de iniciar outro.');
        else toast('Não foi possível iniciar este chamado. Atualize a lista.');
      } catch (erro) {
        console.error(erro);
        toast('Sem conexão. Tente novamente.');
      } finally {
        enviando = false;
        await carregarChamados(false);
      }
      return;
    }
    const pausar = e.target.closest('[data-pausar]');
    if (pausar && !enviando) { await alterarPausa('mechanic_pause', pausar); return; }
    const retomar = e.target.closest('[data-retomar]');
    if (retomar && !enviando) { await alterarPausa('mechanic_resume', retomar); return; }
    const concluir = e.target.closest('[data-concluir]');
    if (concluir) abrirConclusao(concluir.dataset.concluir);
  });

  // Pausar: o tempo para de contar e o mecânico pode iniciar outro chamado (ex.: uma urgência).
  // Retomar: o tempo volta a contar de onde parou.
  async function alterarPausa(funcao, botao) {
    const id = botao.dataset.pausar || botao.dataset.retomar;
    const pausando = funcao === 'mechanic_pause';
    enviando = true;
    botao.disabled = true;
    try {
      const r = await rpc(funcao, { p_token: sessao.token, p_service_id: id });
      if (r?.ok) toast(pausando ? 'Serviço pausado. O tempo parou de contar. Você já pode iniciar outro chamado.' : 'Serviço retomado. O tempo voltou a contar.');
      else if (r?.error === 'session') { await sair('Sua sessão terminou. Entre novamente com o PIN.'); return; }
      else if (r?.error === 'already_active') toast('Conclua ou pause o serviço em execução antes de retomar este.');
      else toast('Não foi possível atualizar este serviço. Atualize a lista.');
    } catch (erro) {
      console.error(erro);
      const faltaFuncao = erro?.code === 'PGRST202' || /could not find the function/i.test(erro?.message || '');
      toast(faltaFuncao ? 'Falta atualizar o banco de dados para usar a pausa. Avise o coordenador.' : 'Sem conexão. Tente novamente.');
    } finally {
      enviando = false;
      await carregarChamados(false);
    }
  }

  // ---------------------------------------------------------------- conclusão
  function abrirConclusao(id) {
    const s = chamados.find(x => x.id === id);
    if (!s) return;
    if (s.reopenOpen && window.inkorMecanicoReabrir) { window.inkorMecanicoReabrir.finalizar(s); return; }   // etapa 11
    concluindoId = id;
    fotoConclusao = '';
    $('#completeForm').reset();
    $('#photoPreview').classList.add('hidden');
    aviso($('#completeMsg'), '');
    $('#completeTitle').textContent = `${s.id} · ${s.title}`;
    if (Array.isArray(s.plannedParts) && s.plannedParts.length) {
      $('#partsInput').value = s.plannedParts.map(p => `${p.name} | ${p.code || ''} | ${p.quantity || ''}`).join('\n');
    }
    $('#completeSheet').classList.remove('hidden');
  }

  function fecharConclusao() {
    $('#completeSheet').classList.add('hidden');
    concluindoId = null;
  }
  $('#cancelCompleteBtn').addEventListener('click', fecharConclusao);

  // Reduz a foto (lado maior 1280 px, JPEG) para o envio ser rápido no celular.
  function reduzirFoto(arquivo) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(arquivo);
      const img = new Image();
      img.onload = () => {
        const escala = Math.min(1, 1280 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * escala);
        canvas.height = Math.round(img.height * escala);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Imagem inválida.')); };
      img.src = url;
    });
  }

  $('#photoInput').addEventListener('change', async e => {
    const arquivo = e.target.files?.[0];
    fotoConclusao = '';
    $('#photoPreview').classList.add('hidden');
    if (!arquivo) return;
    try {
      fotoConclusao = await reduzirFoto(arquivo);
      $('#photoPreview').src = fotoConclusao;
      $('#photoPreview').classList.remove('hidden');
      aviso($('#completeMsg'), '');
    } catch (_) {
      aviso($('#completeMsg'), 'Não foi possível ler essa foto. Tente outra.');
    }
  });

  $('#completeForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (enviando || !concluindoId) return;
    const notes = $('#notesInput').value.trim();
    const parts = $('#partsInput').value.trim();
    if (!notes) return aviso($('#completeMsg'), 'Descreva o serviço realizado.');
    if (!parts) return aviso($('#completeMsg'), 'Informe o material utilizado (ou escreva "Nenhum").');
    if (!fotoConclusao) return aviso($('#completeMsg'), 'Anexe a foto após o conserto.');
    enviando = true;
    const botao = $('#completeBtn');
    botao.disabled = true;
    botao.textContent = 'Enviando…';
    try {
      const r = await rpc('mechanic_complete', { p_token: sessao.token, p_service_id: concluindoId, p_notes: notes, p_parts: parts, p_photo: fotoConclusao });
      if (r?.ok) {
        fecharConclusao();
        toast('Serviço concluído e enviado ao coordenador.');
      } else if (r?.error === 'session') {
        fecharConclusao();
        await sair('Sua sessão terminou. Entre novamente com o PIN.');
        return;
      } else if (r?.error === 'paused') {
        fecharConclusao();
        toast('Este serviço está pausado. Retome-o antes de concluir.');
      } else if (r?.error === 'photo') {
        aviso($('#completeMsg'), 'A foto ficou grande demais. Tire outra foto.');
      } else {
        aviso($('#completeMsg'), 'Não foi possível concluir. Atualize a lista e confira se o serviço ainda está em execução.');
      }
    } catch (erro) {
      console.error(erro);
      aviso($('#completeMsg'), 'Sem conexão. Seus dados continuam na tela; tente enviar de novo.');
    } finally {
      enviando = false;
      botao.disabled = false;
      botao.textContent = 'Concluir serviço';
      await carregarChamados(false);
    }
  });

  // Usado por mecanico-reabrir.js (histórico, reabrir e finalizar ajuste).
  window.inkorMecanico = {
    rpc, toast, esc, aviso, reduzirFoto, duracao, formatarHoras, sair,
    token: () => sessao?.token || '',
    chamados: () => chamados,
    recarregar: () => carregarChamados(false)
  };

  // ---------------------------------------------------------------- início
  async function iniciar() {
    try { cliente(); } catch (erro) { aviso($('#loginMsg'), erro.message); return; }
    try { sessao = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (_) { sessao = null; }
    if (sessao?.token) { await abrirApp(); if (sessao) return; }
    carregarMecanicos();
  }

  setInterval(atualizarCronometros, 30000);
  setInterval(() => { if (sessao && !concluindoId && !enviando) carregarChamados(false); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && sessao && !concluindoId) carregarChamados(false); });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  iniciar();
})();
