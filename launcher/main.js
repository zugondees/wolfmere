const { app, BrowserWindow, ipcMain, protocol, shell, screen, net, session, Menu } = require('electron');
const fs = require('fs'), path = require('path'), crypto = require('crypto');

// the number of the page on GitHub never changes, whatever its owner is called; the name is the spare
const SOURCES = process.env.WOLFMERE_SOURCE ? [[process.env.WOLFMERE_SOURCE, {}]] : [
  ['https://api.github.com/repositories/1519551083/contents/', { Accept: 'application/vnd.github.raw+json' }],
  ['https://raw.githubusercontent.com/zugondees/wolfmere/main/', {}],
];

if (!app.requestSingleInstanceLock()) app.quit();
protocol.registerSchemesAsPrivileged([{ scheme: 'wolfmere', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const dir = app.getPath('userData'), gameDir = path.join(dir, 'game');
const at = { set: path.join(dir, 'settings.json'), ver: path.join(gameDir, 'version.json'), html: path.join(gameDir, 'index.html') };
const readJson = (f, or) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return or; } };
const settings = { mode: 'win', bounds: null, max: false, ...readJson(at.set, {}) };
if (!['win', 'less', 'full'].includes(settings.mode)) settings.mode = 'win';
const saveSettings = () => { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(at.set, JSON.stringify(settings)); } catch {} };
const installed = () => (fs.existsSync(at.html) ? readJson(at.ver, null) : null);

let launcher = null, game = null, swapping = false, busy = null, state = { step: 'check', text: 'Looking for updates' };
const tell = (s) => { state = s; if (launcher && !launcher.isDestroyed()) launcher.webContents.send('state', info()); };
const info = () => { const v = installed(); return { ...state, version: v ? v.version : null, news: (state.news || (v && v.news) || []), mode: settings.mode, app: app.getVersion(), canPlay: !!v && state.step !== 'load' }; };

async function get(file, onPart) {
  let last;
  for (const [base, headers] of SOURCES) {
    const stop = new AbortController(); let timer = setTimeout(() => stop.abort(), 20000);
    try {
      const r = await net.fetch(base + file + (base.includes('raw.') ? `?t=${Date.now()}` : ''), { headers, cache: 'no-store', signal: stop.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const all = [], total = +r.headers.get('content-length') || 0; let n = 0;
      for await (const part of r.body) { all.push(Buffer.from(part)); n += part.length; clearTimeout(timer); timer = setTimeout(() => stop.abort(), 20000); if (onPart) onPart(n, total); }
      return Buffer.concat(all);
    } catch (e) { last = e; } finally { clearTimeout(timer); }
  }
  throw last;
}

// look for a newer game; a download only replaces the old game when it is complete and correct
function update() {
  return (busy ||= (async () => {
    const have = installed();
    tell({ step: 'check', text: 'Looking for updates' });
    let next;
    try { next = JSON.parse((await get('version.json')).toString('utf8')); if (!next.sha256 || !next.version) throw new Error('bad version file'); }
    catch { return tell(have ? { step: 'ready', text: 'Could not look for updates. You can play the version you have.', warn: true } : { step: 'fail', text: 'The game could not be downloaded. Check your internet and try again.' }); }
    if (have && have.sha256 === next.sha256) { fs.writeFileSync(at.ver, JSON.stringify(next)); return tell({ step: 'ready', text: 'You have the newest version.' }); }
    try {
      tell({ step: 'load', text: have ? 'Downloading the update' : 'Downloading the game', part: 0, news: next.news });
      let shown = 0;
      const data = await get('game/index.html', (n, total) => { const k = Math.min(1, n / (next.size || total || 1)); if (k - shown > 0.01 || k === 1) { shown = k; tell({ ...state, part: k }); } });
      if (crypto.createHash('sha256').update(data).digest('hex') !== next.sha256) throw new Error('incomplete download');
      fs.mkdirSync(gameDir, { recursive: true });
      fs.writeFileSync(at.html + '.new', data);
      fs.renameSync(at.html + '.new', at.html);
      fs.writeFileSync(at.ver, JSON.stringify(next));
      tell({ step: 'ready', text: have ? 'The game is updated.' : 'The game is ready.', fresh: true });
    } catch { tell(have ? { step: 'ready', text: 'The update did not download. You can play the version you have.', warn: true } : { step: 'fail', text: 'The download stopped. Check your internet and try again.' }); }
  })().finally(() => { busy = null; }));
}

const locked = (w, own) => {
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(own)) e.preventDefault(); });
};
const icon = path.join(__dirname, 'ui', 'icon.png');

function openLauncher() {
  if (launcher && !launcher.isDestroyed()) return launcher.show();
  launcher = new BrowserWindow({ width: 1040, height: 640, resizable: false, maximizable: false, frame: false, show: false, backgroundColor: '#14100c', icon, title: 'Wolfmere', webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true } });
  locked(launcher, 'file:');
  launcher.loadFile(path.join(__dirname, 'ui', 'index.html'));
  launcher.once('ready-to-show', () => launcher.show());
  launcher.on('closed', () => { launcher = null; });
}

function openGame() {
  if (!installed()) return;
  if (game && !game.isDestroyed()) return game.focus();
  const mode = settings.mode, d = screen.getDisplayMatching(settings.bounds || screen.getPrimaryDisplay().bounds);
  const o = { show: false, backgroundColor: '#141c17', icon, title: 'Wolfmere', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'game-preload.js'), sandbox: true, backgroundThrottling: false, additionalArguments: ['--wolfmere-mode=' + mode] } };
  if (mode === 'win') { const w = d.workArea, b = settings.bounds; Object.assign(o, b || { width: Math.min(1440, Math.round(w.width * 0.86)), height: Math.min(900, Math.round(w.height * 0.88)) }, { minWidth: 640, minHeight: 480, center: !b }); }
  if (mode === 'less') Object.assign(o, d.bounds, { frame: false, resizable: false, movable: false, roundedCorners: false, thickFrame: false });
  if (mode === 'full') Object.assign(o, d.bounds, { fullscreen: true });
  const w = (game = new BrowserWindow(o));
  w.setMenu(null);
  locked(w, 'wolfmere://game/');
  w.loadURL('wolfmere://game/index.html');
  w.on('page-title-updated', (e) => e.preventDefault());
  w.once('ready-to-show', () => { if (mode === 'win' && settings.max) w.maximize(); w.show(); if (launcher) launcher.hide(); });
  const keep = () => { if (mode !== 'win' || w.isDestroyed()) return; settings.max = w.isMaximized(); if (!settings.max && !w.isMinimized()) settings.bounds = w.getBounds(); };
  w.on('resize', keep); w.on('move', keep);
  w.on('close', () => { keep(); saveSettings(); });
  w.on('closed', () => { if (game === w) game = null; if (swapping) { swapping = false; return openGame(); } if (launcher) { launcher.show(); update(); } else openLauncher(); });
}

ipcMain.handle('info', () => info());
ipcMain.on('play', () => openGame());
ipcMain.on('again', () => update());
ipcMain.on('mode', (e, m) => { if (['win', 'less', 'full'].includes(m)) { settings.mode = m; saveSettings(); tell(state); } });
ipcMain.on('small', () => launcher && launcher.minimize());
ipcMain.on('quit', () => app.quit());
// from the menu in the game: the window opens again in the new shape, after the game saved itself
ipcMain.on('game-mode', (e, m) => { if (!game || e.sender !== game.webContents || !['win', 'less', 'full'].includes(m) || m === settings.mode) return; settings.mode = m; saveSettings(); swapping = true; game.close(); });

app.on('second-instance', () => { const w = game || launcher; if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } });
app.on('window-all-closed', () => { if (!swapping) app.quit(); });
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((w, p, done) => done(['fullscreen', 'pointerLock', 'keyboardLock'].includes(p)));
  protocol.handle('wolfmere', (q) => {
    const p = new URL(q.url).pathname, head = (type) => ({ headers: { 'content-type': type, 'cache-control': 'no-store' } });
    if (p === '/three.min.js') return new Response(fs.readFileSync(path.join(__dirname, 'bundle', 'three.min.js')), head('text/javascript; charset=utf-8'));
    // the 3D library comes with the launcher, so the game also works without internet
    if (p === '/' || p === '/index.html') return new Response(fs.readFileSync(at.html, 'utf8').replace(/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/three\.js\/r128\/three\.min\.js/g, 'wolfmere://game/three.min.js'), head('text/html; charset=utf-8'));
    return new Response('', { status: 404 });
  });
  openLauncher();
  update();
});
