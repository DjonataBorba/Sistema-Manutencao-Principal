// INKOR Maintenance — menu do coordenador no celular (etapa 8)
// Carregue este arquivo DEPOIS de todos os outros scripts (depois do etapa7.js).
//  - Botão "Sair" ao lado do sino de notificações (o selo "Powered by Netlify" cobria o "Sair da conta" do menu).
//  - Rodapé do menu: só o nome e o status ("Neto" / "Coordenador") em vez do e-mail completo.
//  - Toque no nome para trocá-lo (fica salvo na conta e neste aparelho).
// Usa do app.js: leaveAccount, showDialog, window.inkorSupabase.

(function () {
  const CHAVE_NOME = 'inkor-nome-coordenador';

  // ---------- Estilo ----------
  const estilo = document.createElement('style');
  estilo.id = 'etapa8-css';
  estilo.textContent = `
    .top-actions .top-signout{border:0;background:#f5f7f9;color:#a72b32;height:34px;padding:0 11px;border-radius:9px;font:700 12px 'DM Sans',system-ui,sans-serif;cursor:pointer;white-space:nowrap}
    .top-actions .top-signout:hover{background:#ffe8e8}
    .sidebar .profile-label strong{cursor:pointer}
    @media (max-width:760px){
      .sidebar .sidebar-bottom{padding-bottom:72px}           /* sobra espaço para o selo do Netlify não cobrir o menu */
      .top-actions .avatar{display:none}                       /* o "CO" do topo é repetido no menu: abre espaço para o Sair */
    }`;
  document.head.appendChild(estilo);

  // ---------- Botão Sair ao lado do sino ----------
  function criarBotaoSair() {
    if (document.getElementById('topSignOutBtn')) return;
    const sino = document.querySelector('.top-actions .notifications-wrap');
    if (!sino) return;
    const botao = document.createElement('button');
    botao.id = 'topSignOutBtn';
    botao.type = 'button';
    botao.className = 'top-signout';
    botao.textContent = '↪ Sair';
    botao.title = 'Sair da conta';
    botao.setAttribute('aria-label', 'Sair da conta');
    botao.addEventListener('click', async () => {
      const ok = await showDialog({
        title: 'Sair da conta?',
        message: 'Você precisará entrar de novo com e-mail e senha.',
        confirmLabel: 'Sair',
        showCancel: true
      });
      if (ok) leaveAccount();
    });
    sino.after(botao);
  }
  criarBotaoSair();

  // ---------- Nome e status no rodapé do menu ----------
  let nomeAtual = '';

  function nomeDoEmail(email) {
    const base = String(email || '').split('@')[0].toLowerCase()
      .replace(/manuten[cç][aã]o/g, '')
      .replace(/[^a-zà-ú]/g, '');
    return base.length >= 2 ? base.charAt(0).toUpperCase() + base.slice(1) : '';
  }

  async function descobrirNome() {
    const c = window.inkorSupabase;
    if (!c) return '';
    try {
      const { data } = await c.auth.getSession();
      const user = data?.session?.user;
      if (!user) return '';
      return user.user_metadata?.display_name || user.user_metadata?.name
        || localStorage.getItem(CHAVE_NOME) || nomeDoEmail(user.email) || 'Coordenador';
    } catch (_) {
      return '';
    }
  }

  function aplicarPerfil() {
    if (!nomeAtual) return;
    const nome = document.querySelector('.profile-label strong');
    const status = document.querySelector('.profile-label small');
    if (nome && nome.textContent !== nomeAtual) nome.textContent = nomeAtual;
    if (status && status.textContent !== 'Coordenador') status.textContent = 'Coordenador';
    if (nome) nome.title = 'Toque para alterar o nome';
  }

  // O app.js reescreve esse texto depois do login (com o e-mail): aqui ele é corrigido na hora.
  const rotulo = document.querySelector('.profile-label');
  if (rotulo) new MutationObserver(aplicarPerfil).observe(rotulo, { childList: true, characterData: true, subtree: true });

  async function atualizarNome() {
    nomeAtual = await descobrirNome();
    aplicarPerfil();
  }
  atualizarNome();
  setInterval(atualizarNome, 3000);

  document.addEventListener('click', async e => {
    if (!e.target.closest('.profile-label strong')) return;
    const novo = (window.prompt('Como você quer ser chamado?', nomeAtual) || '').trim().slice(0, 30);
    if (!novo || novo === nomeAtual) return;
    localStorage.setItem(CHAVE_NOME, novo);
    nomeAtual = novo;
    aplicarPerfil();
    try { await window.inkorSupabase.auth.updateUser({ data: { display_name: novo } }); } catch (_) { /* fica salvo neste aparelho */ }
  });
})();
