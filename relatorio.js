// INKOR Maintenance — relatório (tela, impressão e CSV) com todos os campos das etapas 2 a 7
// Carregue este arquivo DEPOIS do app.js, tempo.js e etapa3.js (usa atrasoDaOS e formatarHoras).

function rotuloDeStatus(s) {
  return s.status === 'pending' ? 'Chamado' : s.status === 'active' ? 'Em aberto' : 'Concluído';
}

function origemDaOS(s) {
  if (s.preventiveId) return 'Preventiva';
  if (s.publicRequestId) return 'Pedido público';
  return 'Coordenação';
}

function solicitanteDaOS(s) {
  if (s.requester) return s.requester;
  const achado = String(s.description || '').match(/^Solicitante:\s*(.+)$/m);
  return achado ? achado[1].trim() : '';
}

function nomesDosMecanicos(ids) {
  return (ids || []).map(id => person(id)?.name).filter(Boolean);
}

function materialDaOS(s) {
  return (s.partsUsed || []).map(p => `${p.name}${p.code ? ' (' + p.code + ')' : ''}${p.quantity ? ' x ' + p.quantity : ''}`).join('; ');
}

// Tempo executado e diferença para o estimado (somente quando há início e fim).
function tempoDaOS(s) {
  const estimadoMin = Number(s.estimate) > 0 ? Math.round(Number(s.estimate) * 60) : null;
  // tempoTrabalhadoMs (etapa7.js) desconta o tempo em que o serviço ficou pausado.
  const trabalhadoMs = s.startAt && s.endAt ? (typeof tempoTrabalhadoMs === 'function' ? tempoTrabalhadoMs(s) : s.endAt - s.startAt) : null;
  const executadoMin = trabalhadoMs === null ? null : Math.max(0, Math.round(trabalhadoMs / 60000));
  const diferencaMin = estimadoMin !== null && executadoMin !== null ? executadoMin - estimadoMin : null;
  let prazo = '';
  if (s.status === 'completed' && diferencaMin !== null) {
    prazo = diferencaMin > 1 ? 'Atraso' : 'No prazo';
  }
  return { estimadoMin, executadoMin, diferencaMin, prazo };
}

function minutosParaTexto(min) {
  if (min === null || min === undefined) return '—';
  return formatarHoras(Math.abs(min) / 60);
}

function horarioSugeridoTexto(s) {
  if (!s.suggestedAt) return '';
  const d = new Date(s.suggestedAt);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

// ---------- Tabela na tela / impressão ----------
function linhasDoRelatorioHtml(rows) {
  return rows.map(s => {
    const setor = sectors.find(x => x.id === s.sectorId)?.name || '';
    const eq = equipment.find(x => x.id === s.equipmentId)?.name || '';
    const t = tempoDaOS(s);
    const equipe = nomesDosMecanicos(s.employees);
    const concluido = s.status === 'completed';
    const prazoHtml = t.prazo === 'Atraso'
      ? `<span class="pill late">Atraso de ${esc(minutosParaTexto(t.diferencaMin))}</span>`
      : t.prazo === 'No prazo' ? '<span class="pill on-time">No prazo</span>' : '—';
    const detalhes = [
      `Origem: ${origemDaOS(s)}${s.taskName ? ' · Serviço: ' + s.taskName : ''}`,
      s.suggestedAt ? `Horário sugerido: ${horarioSugeridoTexto(s)}` : '',
      concluido && s.completionNotes ? `Serviço realizado: ${s.completionNotes}` : '',
      concluido ? `Material: ${materialDaOS(s) || 'Nenhum'}` : '',
      typeof resumoDasReaberturas === 'function' ? resumoDasReaberturas(s) : ''      // etapa11.js
    ].filter(Boolean).map(l => `<small style="display:block;color:#7b8896;margin-top:3px">${esc(l.length > 160 ? l.slice(0, 157) + '...' : l)}</small>`).join('');
    return `<tr>
      <td>${esc(s.id)}</td>
      <td><strong>${esc(s.title)}</strong>${detalhes}</td>
      <td>${esc(setor || '—')}${eq ? '<br><small>' + esc(eq) + '</small>' : ''}</td>
      <td>${rotuloDeStatus(s)}</td>
      <td>${fmtDate(s.createdAt)}</td>
      <td>${fmtDate(s.endAt)}</td>
      <td>${s.status === 'completed' || s.estimate ? esc(formatarHoras(s.estimate)) : '—'}</td>
      <td>${t.executadoMin === null ? '—' : esc(minutosParaTexto(t.executadoMin))}</td>
      <td>${prazoHtml}</td>
      <td>${equipe.map(esc).join(', ') || '—'}${concluido && s.completedBy && !equipe.includes(s.completedBy) ? '<br><small>Concluído por ' + esc(s.completedBy) + '</small>' : ''}</td>
    </tr>`;
  }).join('');
}

// "N concluídas no período: X no prazo e Y com atraso".
function resumoDePrazoDoRelatorio(start, end) {
  const concluidas = services.filter(s => s.status === 'completed' && inReportRange(s.endAt, start, end));
  const medidas = concluidas.map(tempoDaOS).filter(t => t.prazo);
  if (!medidas.length) return '';
  const atrasadas = medidas.filter(t => t.prazo === 'Atraso').length;
  return ` · Das ${medidas.length} concluídas com tempo medido: ${medidas.length - atrasadas} no prazo e ${atrasadas} com atraso`;
}

// ---------- CSV ----------
function montarCsvDoRelatorio(rows) {
  const data = ts => ts ? new Date(ts).toLocaleString('pt-BR') : '';
  const cabecalho = ['Ordem', 'Origem', 'Protocolo do pedido', 'Solicitante', 'Serviço', 'Categoria', 'Prioridade', 'Setor', 'Equipamento', 'Local',
    'Serviço do catálogo', 'Status', 'Criada em', 'Horário sugerido', 'Enviada ao mecânico em', 'Enviada para', 'Início', 'Concluída em',
    'Tempo estimado (min)', 'Tempo executado (min)', 'Diferença (min, positivo = atraso)', 'Prazo', 'Concluída por', 'Equipe',
    'Descrição do problema', 'Serviço realizado', 'Material utilizado', 'Reaberturas'];
  const linhas = rows.map(s => {
    const t = tempoDaOS(s);
    return [
      s.id, origemDaOS(s), s.publicProtocol || '', solicitanteDaOS(s), s.title, s.category, s.priority,
      sectors.find(x => x.id === s.sectorId)?.name || '', equipment.find(x => x.id === s.equipmentId)?.name || '', s.location,
      s.taskName || '', rotuloDeStatus(s), data(s.createdAt), horarioSugeridoTexto(s), data(s.sentAt), nomesDosMecanicos(s.sentTo).join('; '),
      data(s.startAt), data(s.endAt),
      t.estimadoMin ?? '', t.executadoMin ?? '', t.diferencaMin ?? '', t.prazo, s.completedBy || '', nomesDosMecanicos(s.employees).join('; '),
      s.description, s.completionNotes || '', materialDaOS(s) || (s.status === 'completed' ? 'Nenhum' : ''),
      typeof textoDasReaberturas === 'function' ? textoDasReaberturas(s) : ''      // etapa11.js
    ];
  });
  return [cabecalho, ...linhas].map(l => l.map(csvCell).join(';')).join('\r\n');
}

// ---------- Ordem das listas (Chamados, Em aberto, Concluídos) ----------
// Chamados: prioridade (urgente primeiro) e, dentro dela, o mais antigo primeiro.
// Em aberto: o que começou há mais tempo primeiro. Concluídos: o concluído mais recentemente primeiro.
function ordenarListaDeServicos(rows) {
  const peso = { 'Urgente': 0, 'Alta': 1, 'Média': 2, 'Baixa': 3 };
  if (currentView === 'completed') rows.sort((a, b) => (b.endAt || 0) - (a.endAt || 0));
  else if (currentView === 'active') rows.sort((a, b) => (a.startAt || 0) - (b.startAt || 0));
  else rows.sort((a, b) => (peso[a.priority] ?? 2) - (peso[b.priority] ?? 2) || (a.createdAt || 0) - (b.createdAt || 0));
  return rows;
}
