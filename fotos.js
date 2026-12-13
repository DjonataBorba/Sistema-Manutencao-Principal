// INKOR Maintenance — fotos no Supabase Storage (etapa 1)
// Carregue este arquivo DEPOIS do app.js. Usa funções do app.js: showToast, showDialog, save, render.
const FOTOS_BUCKET = 'maintenance-photos';
const FOTOS_MARCADOR = '/storage/v1/object/public/' + FOTOS_BUCKET + '/';

function fotoEhDataUrl(valor) {
  return typeof valor === 'string' && valor.startsWith('data:image');
}

function fotoEhDoStorage(valor) {
  return typeof valor === 'string' && valor.includes(FOTOS_MARCADOR);
}

function blobParaDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(leitor.result);
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(blob);
  });
}

// Redimensiona (lado maior = 1280px) e converte para JPEG. Aceita File/Blob ou data URL.
function reduzirImagem(origem, ladoMaximo = 1280, qualidade = 0.78) {
  return new Promise((resolve, reject) => {
    const imagem = new Image();
    const urlTemporaria = typeof origem === 'string' ? null : URL.createObjectURL(origem);
    imagem.onload = () => {
      const escala = Math.min(1, ladoMaximo / Math.max(imagem.width, imagem.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(imagem.width * escala));
      canvas.height = Math.max(1, Math.round(imagem.height * escala));
      canvas.getContext('2d').drawImage(imagem, 0, 0, canvas.width, canvas.height);
      if (urlTemporaria) URL.revokeObjectURL(urlTemporaria);
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Falha ao converter a imagem.'))), 'image/jpeg', qualidade);
    };
    imagem.onerror = () => {
      if (urlTemporaria) URL.revokeObjectURL(urlTemporaria);
      reject(new Error('Não foi possível ler a imagem.'));
    };
    imagem.src = urlTemporaria || origem;
  });
}

function storageDisponivel() {
  return Boolean(window.inkorSupabase && typeof cloudReady !== 'undefined' && cloudReady);
}

// Devolve o endereço (URL) da foto no Storage. Se estiver offline ou o envio falhar,
// devolve a foto comprimida como data URL para o sistema continuar funcionando.
async function salvarFoto(origem, pasta, opcoes = {}) {
  const blob = opcoes.semReduzir && typeof origem === 'string'
    ? await (await fetch(origem)).blob()
    : await reduzirImagem(origem);
  if (!storageDisponivel()) return blobParaDataUrl(blob);
  const caminho = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  try {
    const bucket = window.inkorSupabase.storage.from(FOTOS_BUCKET);
    const { error } = await bucket.upload(caminho, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) throw error;
    return bucket.getPublicUrl(caminho).data.publicUrl;
  } catch (erro) {
    console.error('Envio da foto ao Storage:', erro);
    if (!opcoes.silencioso) showToast('Não foi possível enviar a foto ao Storage. Ela foi mantida no sistema.');
    return blobParaDataUrl(blob);
  }
}

// Apaga do Storage a foto que não é mais usada. Nunca interrompe o fluxo se falhar.
async function removerFotoDoStorage(url) {
  if (!fotoEhDoStorage(url) || !window.inkorSupabase) return;
  try {
    const caminho = decodeURIComponent(url.split(FOTOS_MARCADOR)[1].split('?')[0]);
    await window.inkorSupabase.storage.from(FOTOS_BUCKET).remove([caminho]);
  } catch (erro) {
    console.error('Remoção da foto no Storage:', erro);
  }
}

// Move para o Storage as fotos antigas que ainda estão gravadas como texto (base64).
async function migrarFotosAntigas() {
  if (!storageDisponivel()) {
    showToast('Entre no sistema online para mover as fotos.');
    return;
  }
  const alvos = [];
  services.forEach(s => {
    if (fotoEhDataUrl(s.photo)) alvos.push({ dono: s, campo: 'photo', pasta: 'problemas' });
    if (fotoEhDataUrl(s.completionPhoto)) alvos.push({ dono: s, campo: 'completionPhoto', pasta: 'conclusao' });
  });
  equipment.forEach(eq => {
    if (fotoEhDataUrl(eq.photo)) alvos.push({ dono: eq, campo: 'photo', pasta: 'equipamentos' });
  });
  if (!alvos.length) {
    showToast('Não há fotos antigas para mover.');
    return;
  }
  const ok = await showDialog({
    title: 'Mover fotos para o Storage?',
    message: `Foram encontradas ${alvos.length} foto(s) gravadas dentro dos dados do sistema. Elas serão enviadas ao Storage e o sistema passará a guardar só o link. Recomendamos baixar o backup JSON antes. Deseja continuar?`,
    confirmLabel: 'Mover fotos',
    showCancel: true
  });
  if (!ok) return;
  let movidas = 0;
  for (const alvo of alvos) {
    const url = await salvarFoto(alvo.dono[alvo.campo], alvo.pasta, { semReduzir: true, silencioso: true });
    if (fotoEhDoStorage(url)) {
      alvo.dono[alvo.campo] = url;
      movidas++;
    }
  }
  save();
  render();
  showToast(`${movidas} de ${alvos.length} foto(s) movidas para o Storage.`);
}
