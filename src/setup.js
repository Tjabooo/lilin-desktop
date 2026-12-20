'use strict';
// The app's own page: asks for the server on first run (and from Lilin → Change server), and says so when the server
// doesn't answer. English, or Swedish when the computer is set to Swedish (like Lilin itself).
(async () => {
  const sv = /^sv\b/i.test(navigator.language || '');
  const SV = {
    title: 'Anslut till din Lilin', lede: 'Adressen du öppnar Lilin på i webbläsaren.', label: 'Serveradress', connect: 'Anslut',
    cancel: 'Avbryt', tip: 'Tips: på Lilins webbplats visar nedladdningsknappen adressen och kan öppna appen åt dig.',
    offTitle: 'Lilin svarar inte', offLede: 'Kunde inte nå', retry: 'Försök igen', change: 'Byt server',
    invalid: 'Det ser inte ut som en adress. Skriv den som i webbläsaren, till exempel lilin.example.com.',
    unreachable: 'Fick inget svar från {0}. Kolla adressen och att servern är igång.', connecting: 'Ansluter…', version: 'Lilin för datorn {0}',
  };
  const EN = {
    invalid: 'That doesn’t look like an address. Type it as you would in a browser, like lilin.example.com.',
    unreachable: 'No answer from {0}. Check the address and that the server is running.', connecting: 'Connecting…', version: 'Lilin desktop {0}',
  };
  const t = (key, ...args) => ((sv ? SV[key] : EN[key]) || '').replace(/\{(\d)\}/g, (_, i) => args[i] ?? '');
  if (sv) {
    document.documentElement.lang = 'sv';
    for (const el of document.querySelectorAll('[data-t]')) if (SV[el.dataset.t]) el.textContent = SV[el.dataset.t];
  }

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const state = await window.lilinDesktop.state();
  $('version').textContent = t('version', state.version);

  const showSetup = () => {
    $('offline').hidden = true;
    $('setup').hidden = false;
    $('cancel').hidden = !state.server;
    if (state.server) $('address').value = new URL(state.server).host;
    $('address').focus();
    $('address').select();
  };

  if (params.get('mode') === 'offline' && state.server) {
    $('offline').hidden = false;
    $('host').textContent = new URL(state.server).host;
    $('detail').textContent = state.error || '';
    $('retry').focus();
  } else {
    showSetup();
  }

  $('retry').addEventListener('click', () => window.lilinDesktop.retry());
  $('change').addEventListener('click', showSetup);
  $('cancel').addEventListener('click', () => window.lilinDesktop.retry());
  $('address').addEventListener('input', () => { $('error').hidden = true; });

  $('setup').addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = $('connect');
    const label = button.textContent;
    button.disabled = true;
    button.textContent = t('connecting');
    $('error').hidden = true;
    let r;
    try { r = await window.lilinDesktop.connect($('address').value); } catch { r = { ok: false, reason: 'unreachable' }; }
    if (r.ok) return; // the main process loads Lilin
    button.disabled = false;
    button.textContent = label;
    $('error').textContent = r.reason === 'invalid' ? t('invalid') : t('unreachable', r.origin ? new URL(r.origin).host : $('address').value);
    $('error').hidden = false;
    $('address').focus();
  });
})();
