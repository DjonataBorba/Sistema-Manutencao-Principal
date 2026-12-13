// INKOR Maintenance — ponte de notificações push do app Android (Capacitor + Firebase Cloud Messaging).
// Só faz algo DENTRO do APK; no navegador comum não executa nada.
// Incluir no FINAL do <body> de index.html e de mecanico.html (depois dos outros scripts).
(function () {
  const cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return;
  const Push = cap.Plugins && cap.Plugins.PushNotifications;
  if (!Push) return;

  const KEY_FCM = 'inkor-fcm-token';
  const KEY_REG = 'inkor-push-registrado';          // 'c' (coordenador) ou 'm' (mecânico) — deste aparelho
  const KEY_MEC = 'inkor-mecanico-sessao';          // mesma chave usada por mecanico.js
  const ehMecanico = /\/mecanico(\.html)?\/?$/i.test(location.pathname);   // o Netlify serve /mecanico sem o .html

  let fcm = localStorage.getItem(KEY_FCM) || null;
  let registrado = null;                             // identidade já enviada ao servidor nesta página
  let cliente = null;

  function sb() {
    if (!ehMecanico) return window.inkorSupabase || null;      // coordenador: cliente criado pelo app.js
    if (!cliente && window.supabase && window.INKOR_SUPABASE_URL) {
      cliente = window.supabase.createClient(window.INKOR_SUPABASE_URL, window.INKOR_SUPABASE_KEY,
        { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    }
    return cliente;
  }

  async function sincronizar() {
    if (!fcm) return;
    const c = sb(); if (!c) return;
    try {
      if (ehMecanico) {
        let sessao = null;
        try { sessao = JSON.parse(localStorage.getItem(KEY_MEC) || 'null'); } catch (_) {}
        if (sessao && sessao.token) {
          const id = 'm:' + sessao.token + ':' + fcm;
          if (registrado !== id) {
            const { error } = await c.rpc('register_mechanic_device', { p_token: sessao.token, p_fcm_token: fcm });
            if (!error) { registrado = id; localStorage.setItem(KEY_REG, 'm'); }
            else console.warn('push: registro do mecânico falhou', error.message);
          }
        } else if (localStorage.getItem(KEY_REG) === 'm') {
          await c.rpc('unregister_device', { p_fcm_token: fcm });
          registrado = null; localStorage.removeItem(KEY_REG);
        }
      } else {
        const { data } = await c.auth.getSession();
        const user = data && data.session && data.session.user;
        if (user) {
          const id = 'c:' + user.id + ':' + fcm;
          if (registrado !== id) {
            const { error } = await c.rpc('register_coordinator_device', { p_fcm_token: fcm });
            if (!error) { registrado = id; localStorage.setItem(KEY_REG, 'c'); }
            else console.warn('push: registro do coordenador falhou', error.message);
          }
        } else if (localStorage.getItem(KEY_REG) === 'c') {
          await c.rpc('unregister_device', { p_fcm_token: fcm });
          registrado = null; localStorage.removeItem(KEY_REG);
        }
      }
    } catch (e) { console.warn('push: sincronizar', e); }
  }

  async function iniciar() {
    try {
      // Canal de alta prioridade: toca som e aparece na tela bloqueada (Android 8+).
      // Se quiser mudar o som depois, crie um canal com outro id (ex.: 'chamados_v2'); o Android não deixa alterar um canal já criado.
      await Push.createChannel({
        id: 'chamados', name: 'Novos chamados',
        description: 'Aviso sonoro de novos chamados de manutenção',
        importance: 5, visibility: 1, vibration: true, lights: true,
      });
      const perm = await Push.requestPermissions();
      if (perm.receive !== 'granted') { console.warn('push: permissão de notificação negada'); return; }

      Push.addListener('registration', t => { fcm = t.value; localStorage.setItem(KEY_FCM, fcm); registrado = null; sincronizar(); });
      Push.addListener('registrationError', e => console.warn('push: erro de registro', e));
      // Toque na notificação: abre a tela certa (mecânico -> mecanico.html, coordenador -> index.html).
      Push.addListener('pushNotificationActionPerformed', a => {
        const alvo = a && a.notification && a.notification.data && a.notification.data.target;
        if (!alvo) return;
        const querMecanico = /^mecanico/i.test(alvo);
        if (querMecanico !== ehMecanico) location.href = '/' + alvo;
      });
      await Push.register();
    } catch (e) { console.warn('push: iniciar', e); }
  }

  iniciar();
  setInterval(sincronizar, 4000);   // detecta login/logout do coordenador e do mecânico
})();
