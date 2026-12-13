// INKOR Maintenance — tempo em horas e minutos (preenchimento livre)
// Carregue este arquivo DEPOIS do app.js. O tempo continua guardado em horas (número) no restante do sistema.
//
// Aceita: 8:15 · 08:15 · 0:45 · 2h30 · 2h · 45min · 1,5 (uma hora e meia) · 2 (duas horas)

function lerTempoEmHoras(texto) {
  const t = String(texto ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return NaN;
  let m;
  let minutos;
  if ((m = t.match(/^(\d{1,3}):(\d{1,2})$/))) {
    if (Number(m[2]) > 59) return NaN;
    minutos = Number(m[1]) * 60 + Number(m[2]);
  } else if ((m = t.match(/^(\d{1,3})h(\d{1,2})?(?:min|m)?$/))) {
    if (Number(m[2] || 0) > 59) return NaN;
    minutos = Number(m[1]) * 60 + Number(m[2] || 0);
  } else if ((m = t.match(/^(\d{1,4})(?:min|m)$/))) {
    minutos = Number(m[1]);
  } else if ((m = t.match(/^(\d+(?:[.,]\d+)?)$/))) {
    minutos = Math.round(Number(m[1].replace(',', '.')) * 60);
  } else {
    return NaN;
  }
  if (!(minutos > 0) || minutos > 999 * 60) return NaN;
  return minutos / 60;
}

// Para mostrar na tela: 8h15, 2h, 45min.
function formatarHoras(horas) {
  const total = Math.round(Number(horas) * 60);
  if (!(total > 0)) return '0min';
  const h = Math.floor(total / 60), m = total % 60;
  if (!h) return `${m}min`;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

// Para preencher um campo de digitação: 8:15, 2:00.
function horasParaCampo(horas) {
  const total = Math.round(Number(horas) * 60);
  if (!(total > 0)) return '';
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
