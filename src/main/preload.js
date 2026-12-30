const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (cb) => {
  const fn = (_e, data) => cb(data);
  ipcRenderer.on(ch, fn);
  return () => ipcRenderer.removeListener(ch, fn);
};

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  testKey: (key) => ipcRenderer.invoke('tmdb:test', key),
  nasLogin: (q) => ipcRenderer.invoke('nas:login', q),
  session: { get: () => ipcRenderer.invoke('session:get') },
  onSessionExpired: on('session:expired'),
  remote: {
    login: (q) => ipcRenderer.invoke('remote:login', q),
    logout: () => ipcRenderer.invoke('remote:logout'),
    me: () => ipcRenderer.invoke('remote:me')
  },
  getLibrary: () => ipcRenderer.invoke('library:get'),
  getItem: (id) => ipcRenderer.invoke('library:item', id),
  scan: () => ipcRenderer.invoke('library:scan'),
  refreshMeta: () => ipcRenderer.invoke('library:refreshMeta'),
  getPerson: (id) => ipcRenderer.invoke('meta:person', id),
  faces: (people) => ipcRenderer.invoke('meta:faces', people),
  findPerson: (name) => ipcRenderer.invoke('meta:findPerson', name),
  searchMeta: (q) => ipcRenderer.invoke('meta:search', q),
  getTitle: (q) => ipcRenderer.invoke('meta:title', q),
  getTitleEs: (q) => ipcRenderer.invoke('meta:titleEs', q),
  getAwards: (q) => ipcRenderer.invoke('awards', q),
  getGala: (q) => ipcRenderer.invoke('gala', q),
  getCalendar: (q) => ipcRenderer.invoke('calendar', q),
  discoverYear: (q) => ipcRenderer.invoke('discover:year', q),
  requests: { get: () => ipcRenderer.invoke('requests:get'), op: (q) => ipcRenderer.invoke('requests:op', q) },
  notifications: { get: () => ipcRenderer.invoke('notifications:get'), seen: () => ipcRenderer.invoke('notifications:seen'), dismiss: (q) => ipcRenderer.invoke('notifications:dismiss', q) },
  announcements: { list: () => ipcRenderer.invoke('announcements:list'), op: (q) => ipcRenderer.invoke('announcements:op', q), upcoming: (q) => ipcRenderer.invoke('announcements:upcoming', q) },
  backups: { list: () => ipcRenderer.invoke('backups:list'), op: (q) => ipcRenderer.invoke('backups:op', q) },
  accessLog: (q) => ipcRenderer.invoke('access:list', q),
  wrapped: {
    list: () => ipcRenderer.invoke('wrapped:list'),
    get: (id, user) => ipcRenderer.invoke('wrapped:get', { id, user }),
    users: (id) => ipcRenderer.invoke('wrapped:users', id),
    titles: (id, user, from) => ipcRenderer.invoke('wrapped:titles', { id, user, from }),
    op: (q) => ipcRenderer.invoke('wrapped:op', q),
    seen: (id) => ipcRenderer.invoke('wrapped:seen', id)
  },
  users: { list: () => ipcRenderer.invoke('users:list'), get: (name) => ipcRenderer.invoke('users:get', name), set: (q) => ipcRenderer.invoke('users:set', q), folders: (q) => ipcRenderer.invoke('users:folders', q) },
  logError: (e) => ipcRenderer.invoke('log:error', e),
  identify: (q) => ipcRenderer.invoke('meta:identify', q),
  getPosters: (id) => ipcRenderer.invoke('meta:posters', id),
  setPoster: (id, poster) => ipcRenderer.invoke('meta:setPoster', { id, poster }),
  setTags: (id, tags) => ipcRenderer.invoke('meta:setTags', { id, tags }),
  setVersions: (id, q) => ipcRenderer.invoke('meta:setVersions', { id, ...q }),
  play: (q) => ipcRenderer.invoke('play', q),
  mediaInfo: (id) => ipcRenderer.invoke('media:info', id),
  markProgress: (q) => ipcRenderer.invoke('progress:mark', q),
  toggleFavorite: (id) => ipcRenderer.invoke('favorites:toggle', id),
  lists: { op: (q) => ipcRenderer.invoke('lists:op', q), image: (q) => ipcRenderer.invoke('lists:image', q) },
  profile: {
    people: () => ipcRenderer.invoke('profile:people'),
    get: (name) => ipcRenderer.invoke('profile:get', name),
    ranking: (name) => ipcRenderer.invoke('profile:ranking', name),
    map: (name) => ipcRenderer.invoke('profile:map', name),
    set: (q) => ipcRenderer.invoke('profile:set', q),
    image: (q) => ipcRenderer.invoke('profile:image', q),
    goal: (q) => ipcRenderer.invoke('profile:goal', q)
  },
  social: { people: () => ipcRenderer.invoke('social:people'), op: (q) => ipcRenderer.invoke('social:op', q) },
  hideContinue: (q) => ipcRenderer.invoke('continue:hide', q),
  hideTitles: (q) => ipcRenderer.invoke('titles:hide', q),
  rate: (q) => ipcRenderer.invoke('ratings:set', q),
  collections: { op: (q) => ipcRenderer.invoke('collections:op', q), seen: () => ipcRenderer.invoke('collections:seen'), image: (q) => ipcRenderer.invoke('collections:image', q) },
  toggleFullscreen: () => ipcRenderer.invoke('window:toggleFullscreen'),
  setFullscreen: (v) => ipcRenderer.invoke('window:setFullscreen', v),
  isFullscreen: () => ipcRenderer.invoke('window:isFullscreen'),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  pickMpv: () => ipcRenderer.invoke('dialog:pickMpv'),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  showInFolder: (p) => ipcRenderer.invoke('shell:showItem', p),
  copy: (text) => ipcRenderer.invoke('clipboard:write', text),
  copyImage: (dataUrl) => ipcRenderer.invoke('clipboard:image', dataUrl),
  // descargas con el aMule del servidor (sólo administradores)
  emule: {
    get: () => ipcRenderer.invoke('downloads:get'),
    refresh: () => ipcRenderer.invoke('downloads:get'),
    folders: (dir) => ipcRenderer.invoke('downloads:folders', dir),
    call: (action, q) => ipcRenderer.invoke('downloads:call', { action, q }),
    onUpdate: on('emule:update')
  },
  letterboxd: {
    get: () => ipcRenderer.invoke('letterboxd:get'),
    sync: (full = true) => ipcRenderer.invoke('letterboxd:sync', full),
    importZip: () => ipcRenderer.invoke('letterboxd:import'),
    clear: () => ipcRenderer.invoke('letterboxd:clear'),
    onUpdate: on('letterboxd:update'),
    onStatus: on('letterboxd:status')
  },
  discord: {
    status: () => ipcRenderer.invoke('discord:status'),
    test: (clientId) => ipcRenderer.invoke('discord:test', clientId),
    onStatus: on('discord:status')
  },
  update: {
    status: () => ipcRenderer.invoke('update:status'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    openRelease: () => ipcRenderer.invoke('update:open'),
    onStatus: on('update:status')
  },
  onLibrary: on('library:updated'),
  onMetaProgress: on('meta:progress'),
  onProgress: on('progress:updated'),
  onPlayerClosed: on('player:closed'),
  onFullscreen: on('window:fullscreen'),
  onToast: on('toast'),
  onNewItems: on('library:new'),
  onRequests: on('requests:updated'),
  onOpenItem: on('open-item')
});
