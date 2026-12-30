// Puente window.api para la versión web: lo mismo que src/main/preload.js, pero hablando con CineLocal Server
// por HTTP en vez de con el proceso principal de Electron. app.js no nota la diferencia.
(function () {
  const listeners = {};
  const on = ev => cb => {
    (listeners[ev] ||= new Set()).add(cb);
    return () => listeners[ev].delete(cb);
  };
  const emit = (ev, data) => { for (const cb of listeners[ev] || []) try { cb(data); } catch (e) { console.error(e); } };

  async function call(method, url, body, expect) {
    const t0 = performance.now();
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-CineLocal': '1' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {})
    });
    const tHead = performance.now();
    if (res.status === 401) { location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search); throw new Error('Sesión caducada'); }
    // una respuesta cortada a mitad o vacía (conexión que se cae, proxy, antivirus) no se toma por buena: antes la
    // biblioteca salía sin nada, sin ningún aviso. Lo que llegó, para el registro
    // con «expect» (la biblioteca, unos MB) se va contando lo que llega y cuánto tarda, para saber si una conexión es
    // lenta o se corta a mitad (KB ya descomprimidos; los «anunciados» son los comprimidos)
    let text = '', got = 0;
    const secs = t => ((t - t0) / 1000).toFixed(1);
    const what = () => `${Math.round(got / 1024)} KB en ${secs(performance.now())} s (empezó a llegar a los ${secs(tHead)} s) · ${res.headers.get('content-encoding') || 'sin comprimir'} · anunciados ${res.headers.get('content-length') || '?'} · HTTP ${res.status}`;
    try {
      if (expect && res.body?.getReader) {
        const reader = res.body.getReader(), dec = new TextDecoder(), parts = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          got += value.length;
          parts.push(dec.decode(value, { stream: true }));
        }
        parts.push(dec.decode());
        text = parts.join('');
      } else { text = await res.text(); got = text.length; }
    } catch (e) { throw new Error(`${CUT} (${e.message || e} · ${what()})`); }
    if (expect && res.ok && performance.now() - t0 > 8000) call('POST', '/api/log', { where: 'Web · biblioteca', message: 'Ha tardado mucho: ' + what() }).catch(() => {});
    let data = null;
    if (text) {
      try { data = JSON.parse(text); }
      catch { if (res.ok && /^\s*[[{]/.test(text)) throw new Error(`${CUT} (${what()})`); }
    }
    if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
    if (expect && !expect(data)) throw new Error(`${CUT} (${text ? 'sin lo esperado' : 'vacía'} · ${what()})`);
    return data;
  }
  const CUT = 'La respuesta del servidor ha llegado incompleta';
  // la biblioteca es lo más grande que se pide (unos MB): si no llega entera, otra vez antes de dar el error
  const isLib = d => Array.isArray(d?.items);
  const getLib = url => call('GET', url, undefined, isLib).catch(e => {
    if (!e.message.startsWith(CUT)) throw e;
    call('POST', '/api/log', { where: 'Web · biblioteca', message: e.message + '; se vuelve a pedir' }).catch(() => {});
    return call('GET', url, undefined, isLib);
  });
  const get = url => call('GET', url);
  const post = (url, body) => call('POST', url, body);

  // eventos en vivo del servidor (biblioteca, metadatos, progreso desde otro dispositivo…)
  function connect() {
    const es = new EventSource('/api/events');
    for (const ev of ['meta:progress', 'progress:updated', 'toast', 'library:new', 'requests:updated', 'letterboxd:update', 'letterboxd:status', 'emule:update']) {
      es.addEventListener(ev, e => emit(ev, JSON.parse(e.data)));
    }
    es.addEventListener('library:changed', reloadLibrary);
    es.onerror = () => { es.close(); setTimeout(connect, 5000); };
  }
  // la biblioteca ha cambiado en el servidor: se vuelve a pedir (varios avisos seguidos, una sola vez)
  let libTimer = null;
  function reloadLibrary() {
    clearTimeout(libTimer);
    libTimer = setTimeout(() => getLib('/api/library?slim=1').then(v => emit('library:updated', v)).catch(() => {}), 300);
  }
  connect();

  document.addEventListener('fullscreenchange', () => emit('window:fullscreen', !!document.fullscreenElement));
  const setFs = async v => {
    try { v ? await document.documentElement.requestFullscreen() : document.fullscreenElement && await document.exitFullscreen(); } catch {}
    return !!document.fullscreenElement;
  };

  const noop = () => () => {};

  window.api = {
    platform: 'web',
    getSettings: () => get('/api/settings'),
    setSettings: patch => post('/api/settings', patch),
    testKey: key => post('/api/tmdb/test', { key }),
    getLibrary: () => getLib('/api/library?slim=1'),
    // Wrapped de la temporada (server/wrapped.js)
    wrapped: {
      list: () => get('/api/wrapped'),
      get: (id, user) => get('/api/wrapped/' + encodeURIComponent(id) + (user ? '?user=' + encodeURIComponent(user) : '')),
      users: id => get('/api/wrapped/' + encodeURIComponent(id) + '/users'),
      titles: (id, user, from) => get('/api/wrapped/' + encodeURIComponent(id) + '/titles?' + (from ? 'from=' + encodeURIComponent(from) : 'user=' + encodeURIComponent(user))),
      op: q => post('/api/wrapped', q),
      seen: id => post('/api/wrapped/seen', { id })
    },
    getItem: id => get('/api/item/' + encodeURIComponent(id)),
    mediaInfo: id => get('/api/media/' + encodeURIComponent(id) + '/info'),
    scan: () => post('/api/scan'),
    refreshMeta: () => post('/api/meta/refresh'),
    getPerson: id => get('/api/person/' + encodeURIComponent(id)),
    faces: people => post('/api/faces', { people }),
    findPerson: name => get('/api/person-find?name=' + encodeURIComponent(name)),
    searchMeta: q => post('/api/meta/search', q),
    getTitleEs: q => get('/api/title-es/' + (q.type === 'series' ? 'series' : 'movie') + '/' + encodeURIComponent(q.id)),
    getTitle: q => get('/api/title/' + (q.type === 'series' ? 'series' : 'movie') + '/' + encodeURIComponent(q.id)),
    discoverYear: q => get('/api/discover/' + (q.kind === 'series' ? 'series' : 'movies') + '/' + (+q.year)),
    getGala: q => get(`/api/galas/${q.award}${q.year ? '?year=' + q.year : ''}`),
    getAwards: q => get(`/api/awards/${q.type}/${q.id}${q.year ? '?year=' + q.year : ''}`),
    getCalendar: q => get('/api/calendar/' + (q.kind === 'series' ? 'series' : 'movies') + '/' + encodeURIComponent(q.month)),
    identify: q => post('/api/meta/identify', q),
    getPosters: id => get(`/api/item/${encodeURIComponent(id)}/posters`),
    setPoster: (id, poster) => post(`/api/item/${encodeURIComponent(id)}/poster`, { poster }),
    setTags: (id, tags) => post(`/api/item/${encodeURIComponent(id)}/tags`, { tags }),
    setVersions: (id, q) => post(`/api/item/${encodeURIComponent(id)}/versions`, q),
    // en la web se reproduce en el navegador (web/player.js) en vez de con mpv
    play: async q => {
      const r = await post('/api/play', q);
      // pistas elegidas en la ficha de la película
      if (r.ok && q.tracks && r.playlist[0]) r.playlist[0].tracks = q.tracks;
      if (r.ok) window.webPlayer.open(r.playlist, r.prefs, () => emit('player:closed', {}));
      return { ok: r.ok, error: r.error, web: true };
    },
    markProgress: q => post('/api/progress/mark', q),
    toggleFavorite: id => post('/api/favorites/toggle', { id }),
    lists: { op: q => post('/api/lists', q), image: q => post('/api/lists/image', q) },
    // perfil (server/profile.js)
    profile: {
      people: () => get('/api/profiles'),
      get: name => get('/api/profile/' + encodeURIComponent(name)),
      ranking: name => get(`/api/profile/${encodeURIComponent(name)}/ranking`),
      map: name => get(`/api/profile/${encodeURIComponent(name)}/map`),
      set: q => post('/api/profile', q),
      image: q => post('/api/profile/image', q),
      goal: q => post('/api/profile/goal', q)
    },
    social: { people: () => get('/api/social/people'), op: q => post('/api/social', q) },
    hideContinue: q => post('/api/continue/hide', q),
    hideTitles: q => post('/api/hidden', q),
    rate: q => post('/api/ratings', q),
    collections: { op: q => post('/api/collections', q), seen: () => post('/api/collections/seen', {}), image: q => post('/api/collections/image', q) },
    requests: { get: () => get('/api/requests'), op: q => post('/api/requests', q) },
    notifications: { get: () => get('/api/notifications?v=2'), seen: () => post('/api/notifications/seen', {}), dismiss: q => post('/api/notifications/dismiss', q) },
    announcements: { list: () => get('/api/announcements'), op: q => post('/api/announcements', q),
      upcoming: q => get('/api/upcoming/' + (q.type === 'series' ? 'series' : 'movie') + '/' + encodeURIComponent(q.id)) },
    backups: { list: () => get('/api/backups'), op: q => post('/api/backups', q), url: name => '/api/backups/' + encodeURIComponent(name) },
    accessLog: q => get('/api/access?' + new URLSearchParams(q)),
    users: { list: () => get('/api/users'), get: name => get('/api/users/' + encodeURIComponent(name)), set: q => post('/api/users', q), folders: q => post('/api/users/folders', q) },
    logError: e => post('/api/log', e),
    toggleFullscreen: () => setFs(!document.fullscreenElement),
    setFullscreen: v => setFs(!!v),
    isFullscreen: async () => !!document.fullscreenElement,
    pickFolder: async () => null,
    pickMpv: async () => null,
    openExternal: async url => { if (/^https:\/\//.test(url)) window.open(url, '_blank', 'noopener,noreferrer'); },
    showInFolder: async () => {},
    copy: text => navigator.clipboard.writeText(String(text)),
    me: () => get('/api/me'),
    logout: async () => { await post('/api/logout'); location.href = '/login'; },
    // vincular una tele: el código que enseña la app de Android TV (server/tvlink.js)
    tvLink: code => post('/api/tv/link', { code }),
    reportProgress: (id, pos, dur) => post('/api/progress', { id, pos, dur }).catch(() => {}),
    // descargas con aMule en el NAS (sólo administradores): server/amule/
    emule: {
      get: () => get('/api/downloads'),
      refresh: () => get('/api/downloads'),
      folders: dir => get('/api/downloads/folders?path=' + encodeURIComponent(dir || '')),
      call: (action, q) => post('/api/downloads', { ...q, action }),
      onUpdate: on('emule:update')
    },
    // Letterboxd guardado en el servidor (server/letterboxd.js): lo sube la app de escritorio o la exportación ZIP de aquí
    letterboxd: {
      get: () => get('/api/letterboxd'),
      sync: async () => ({ ok: false, error: 'Desde la web no se puede leer letterboxd.com: sincroniza en la app de escritorio o sube la exportación .zip' }),
      importZip: () => new Promise(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.zip,application/zip';
        input.onchange = async () => {
          const file = input.files[0];
          if (!file) return resolve({ ok: false, canceled: true });
          const res = await fetch('/api/letterboxd/import', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/zip', 'X-CineLocal': '1' }, body: file }).catch(() => null);
          const data = await res?.json().catch(() => null);
          resolve(res?.ok ? { ok: true, started: true } : { ok: false, error: data?.error || 'No se pudo subir el archivo' });
        };
        input.addEventListener('cancel', () => resolve({ ok: false, canceled: true }));
        input.click();
      }),
      clear: () => post('/api/letterboxd/clear'),
      onUpdate: on('letterboxd:update'), onStatus: on('letterboxd:status')
    },
    discord: { status: async () => ({}), test: async () => ({ ok: false }), onStatus: noop() },
    update: { status: async () => ({ state: 'disabled' }), check: async () => ({ state: 'disabled' }), install: async () => {}, openRelease: async () => {}, onStatus: noop() },
    onLibrary: on('library:updated'),
    onMetaProgress: on('meta:progress'),
    onProgress: on('progress:updated'),
    onPlayerClosed: on('player:closed'),
    onFullscreen: on('window:fullscreen'),
    onToast: on('toast'),
    onNewItems: on('library:new'),
    onRequests: on('requests:updated'),
    onOpenItem: on('open-item')
  };
})();
