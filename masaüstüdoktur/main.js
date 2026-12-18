// Ozetle: dosyaya sag tik > "Ozetle". Doktor Bilgi Bankasi / mezun belgesi (PDF veya resim) okunur,
// ozet Astra'daki "yapistir" kutusuna (eklenti koprusu uzerinden) ve bu kucuk pencereye gelir.
const { app, BrowserWindow, Tray, Menu, nativeImage, clipboard, screen, ipcMain, globalShortcut } = require('electron');
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), cp = require('child_process'), vm = require('vm'), os = require('os');

const PORT = 47831;
const EXT = /\.(pdf|png|jpe?g|webp|bmp)$/i;
const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp' };
const RAW_DOK = 'https://raw.githubusercontent.com/kendineselam/ast/HEAD/dok.js';

let ui = null, engine = null, tray = null, son = null, kuyruk = [], zaman = null, calisiyor = false, engineHazir = false;

// ---------- tek kopya ----------
if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.on('second-instance', (e, argv) => dosyaEkle(argv));
app.on('window-all-closed', () => { /* tepside kalsin */ });
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch (e) { /* gec */ } });

// ---------- dok.js (okuma motoru): once GitHub'daki guncel kopya, olmazsa paketteki ----------
function motorYolu() { return path.join(app.getPath('userData'), 'dokengine.cache.js'); }
function surumSayi(t) { const m = /@version\s+([\d.]+)/.exec(t || ''); return m ? m[1].split('.').map(Number) : [0]; }
function yeniMi(a, b) { for (let i = 0; i < Math.max(a.length, b.length); i++) { const x = a[i] || 0, y = b[i] || 0; if (x !== y) return x > y; } return false; }
function motorMetni() {   // paketteki ile GitHub'dan inen kopyadan SÜRÜMÜ YÜKSEK olan kullanılır
  const paket = fs.readFileSync(path.join(__dirname, 'dokengine.js'), 'utf8');
  try {
    const t = fs.readFileSync(motorYolu(), 'utf8');
    if (t.indexOf('__waSummarizeInPage') > 0 && yeniMi(surumSayi(t), surumSayi(paket))) return t;
  } catch (e) { /* paketteki */ }
  return paket;
}
function motorGuncelle() {
  try {
    https.get(RAW_DOK + '?t=' + Date.now(), { timeout: 6000 }, res => {
      if (res.statusCode !== 200) { res.resume(); return; }
      const parts = []; res.on('data', c => parts.push(c));
      res.on('end', () => {
        try {
          const t = Buffer.concat(parts).toString('utf8');
          if (t.indexOf('__waSummarizeInPage') < 0 || t.length < 50000) return;
          new vm.Script(t);   // sozdizimi bozuksa kaydetme
          fs.writeFileSync(motorYolu(), t);
        } catch (e) { /* sessizce gec */ }
      });
    }).on('error', () => { }).on('timeout', function () { this.destroy(); });
  } catch (e) { /* sessizce gec */ }
}

// ---------- yerel sunucu: motor sayfasi + eklentinin soracagi /son ----------
function sunucu() {
  http.createServer((req, res) => {
    try {
      if (!/^(127\.0\.0\.1|localhost):\d+$/.test(String(req.headers.host || ''))) { res.writeHead(403); res.end(); return; }   // baska siteler okuyamasin
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/engine.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(path.join(__dirname, 'engine.html'))); return; }
      if (u.pathname === '/dokengine.js') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }); res.end(motorMetni()); return; }
      if (u.pathname === '/son') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        const cevap = {};
        if (son && son.id !== u.searchParams.get('son')) {
          son.teslim = true;
          cevap.id = son.id; cevap.t = son.t; cevap.yas = Date.now() - son.ts;
        }
        // pencerede "Evet, ilerlet" denmisse: plan Astra'ya BIR KEZ verilir (ilk soran sekme alir)
        if (son && son.plan && !son.plan.teslim && Date.now() - son.plan.ts < 180000) {
          son.plan.teslim = true;
          cevap.plan = { tc: son.plan.tc, tur: son.plan.tur, uz: son.plan.uz };
          uiGonder('plan', 'tamam');
          setTimeout(() => { if (ui && !ui.isDestroyed()) ui.hide(); }, 3000);
        }
        res.end(JSON.stringify(cevap));
        return;
      }
      res.writeHead(404); res.end();
    } catch (e) { try { res.writeHead(500); res.end(); } catch (x) { /* gec */ } }
  }).on('error', () => { }).listen(PORT, '127.0.0.1');
}

// ---------- pencere (durum + sonuc) ----------
function uiAc() {
  if (ui && !ui.isDestroyed()) return ui;
  const wa = screen.getPrimaryDisplay().workArea;
  ui = new BrowserWindow({
    width: 380, height: 540, x: wa.x + wa.width - 400, y: wa.y + 20, show: false, title: 'ÖzetleDoktor', autoHideMenuBar: true,
    alwaysOnTop: true, skipTaskbar: false, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  });
  ui.setMenu(null);
  try { ui.setAlwaysOnTop(true, 'screen-saver'); } catch (e) { /* gec */ }
  ui.loadFile(path.join(__dirname, 'ozet.html'));
  ui.on('close', e => { if (!app.__cik) { e.preventDefault(); ui.hide(); } });
  return ui;
}
function uiGonder(kanal, veri) {
  const w = uiAc();
  const yolla = () => { try { w.webContents.send(kanal, veri); } catch (e) { /* gec */ } };
  if (w.webContents.isLoading()) w.webContents.once('did-finish-load', yolla); else yolla();
}
function goster() { const w = uiAc(); if (!w.isVisible()) w.showInactive(); }

// ---------- motor penceresi ----------
async function motorHazirla() {
  if (engine && !engine.isDestroyed() && engineHazir) return;
  engineHazir = false;
  engine = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, nodeIntegration: false, contextIsolation: true } });
  await engine.loadURL('http://127.0.0.1:' + PORT + '/engine.html');
  for (let i = 0; i < 80; i++) {
    const ok = await engine.webContents.executeJavaScript("typeof window.__waSummarizeInPage==='function'").catch(() => false);
    if (ok) { engineHazir = true; return; }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('Okuma motoru açılmadı (internet var mı?)');
}

// ---------- dosya kuyrugu ----------
function dosyaEkle(argv) {
  const list = (argv || []).slice(1).filter(a => { try { return EXT.test(a) && fs.statSync(a).isFile(); } catch (e) { return false; } });
  if (!list.length) { goster(); return; }
  list.forEach(f => { if (kuyruk.indexOf(f) < 0) kuyruk.push(f); });
  goster(); uiGonder('durum', { t: 'Dosyalar alındı…', r: '#aebac1' });
  clearTimeout(zaman); zaman = setTimeout(sirayla, 1300);   // Explorer coklu secimde dosyalari tek tek yollar: biraz bekle, toplu oku
}
async function sirayla() {
  if (calisiyor) { zaman = setTimeout(sirayla, 800); return; }
  const files = kuyruk.splice(0); if (!files.length) return;
  calisiyor = true;
  try { await oku(files); }
  catch (e) { uiGonder('sonuc', { hata: String((e && e.message) || e) }); }
  calisiyor = false;
  if (kuyruk.length) zaman = setTimeout(sirayla, 500);
}
async function oku(files) {
  uiGonder('durum', { t: 'Okuma motoru hazırlanıyor… (ilk seferde biraz sürer)', r: '#aebac1' });
  await motorHazirla();
  const list = files.map(f => ({ name: path.basename(f), type: MIME[path.extname(f).slice(1).toLowerCase()] || '', b64: fs.readFileSync(f).toString('base64') }));
  const js = '(()=>{window.__durum="";window.__bitti=false;window.__sonuc=null;' +
    'const fs=' + JSON.stringify(list) + '.map(o=>{const b=atob(o.b64),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return {name:o.name,type:o.type,blob:new Blob([u],{type:o.type})}});' +
    'window.__waSummarizeInPage(fs,s=>{window.__durum=s}).then(r=>{window.__sonuc=JSON.stringify(r);window.__bitti=true}).catch(e=>{window.__sonuc=JSON.stringify({ok:false,error:String(e&&e.message||e)});window.__bitti=true});return 1})()';
  await engine.webContents.executeJavaScript(js);
  let sonuc = null, son_d = '';
  for (let i = 0; i < 1200 && !sonuc; i++) {   // en cok ~10 dk
    await new Promise(r => setTimeout(r, 500));
    const d = await engine.webContents.executeJavaScript('JSON.stringify([window.__durum,window.__bitti,window.__sonuc])').catch(() => null);
    if (!d) continue;
    const [dur, bitti, snc] = JSON.parse(d);
    if (dur && dur !== son_d) { son_d = dur; uiGonder('durum', { t: dur, r: '#aebac1' }); }
    if (bitti && snc) sonuc = JSON.parse(snc);
  }
  if (!sonuc) throw new Error('Zaman aşımı');
  if (sonuc.ok === false) throw new Error(sonuc.error || 'Okunamadı');
  const persons = (sonuc.persons || []).filter(p => p.lines && p.lines.length);
  const ozet = p => p.lines.map(i => i.head ? '\n' + i.head : i.l + ': ' + i.v).join('\n').trim();
  const t = persons.map(ozet).join('\n\n');
  if (t) {
    son = { id: Date.now().toString(36), t: t, ts: Date.now(), teslim: false };
    try { clipboard.writeText(t); } catch (e) { /* gec */ }
    const id = son.id;
    setTimeout(() => {   // 3 sn sonra Astra ozeti almadiysa sari uyari; pencere kendiliginden kapanmaz (soru panelinden Evet/Hayir bekler)
      if (!son || son.id !== id) return;
      if (!son.teslim) uiGonder('teslim', false);
    }, 3000);
  }
  uiGonder('sonuc', { persons: persons, errors: sonuc.errors || [], kopyalandi: !!t });
}

// ---------- pencereden gelenler: surukle-birak dosya, soru paneli (Evet/Hayir) ----------
const TMP_EK = path.join(os.tmpdir(), 'ozetle-ekler');
function eskiEkleriTemizle() { try { fs.readdirSync(TMP_EK).forEach(f => { const y = path.join(TMP_EK, f); if (Date.now() - fs.statSync(y).mtimeMs > 86400000) fs.unlinkSync(y); }); } catch (e) { /* yok */ } }
ipcMain.on('dosyalar', (e, d) => {
  const liste = [];
  ((d && d.yol) || []).forEach(p => { if (EXT.test(p)) liste.push(p); });
  ((d && d.bl) || []).forEach((b, i) => {   // Outlook eki gibi gercek yolu olmayan dosyalar gecici klasore yazilir
    try {
      fs.mkdirSync(TMP_EK, { recursive: true });
      let ad = String(b.name || 'ek').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'ek';
      if (!EXT.test(ad)) ad += /pdf/i.test(b.type || '') ? '.pdf' : /png/i.test(b.type || '') ? '.png' : /webp/i.test(b.type || '') ? '.webp' : '.jpg';
      const f = path.join(TMP_EK, Date.now() + '_' + i + '_' + ad);
      fs.writeFileSync(f, Buffer.from(b.b64 || '', 'base64')); liste.push(f);
    } catch (x) { /* gec */ }
  });
  if (liste.length) dosyaEkle(['x'].concat(liste));
  else { goster(); uiGonder('durum', { t: 'Dosya alınamadı. Kaydedip yeniden dene.', r: '#f2c94c' }); }
});
ipcMain.on('plan', (e, p) => {
  if (!son) return;
  const tc = String((p && p.tc) || '').replace(/\D/g, '').slice(0, 11);
  if (tc.length !== 11) return;
  son.plan = { tc: tc, tur: '439', uz: String((p && p.uz) || '').slice(0, 80), ts: Date.now(), teslim: false };
  const id = son.plan.ts;
  setTimeout(() => { if (son && son.plan && son.plan.ts === id && !son.plan.teslim) uiGonder('plan', 'bekle'); }, 4000);
});
ipcMain.on('kapat', () => { if (ui && !ui.isDestroyed()) ui.hide(); });
function pencereAc() {   // en ustte, sagda sabit: Outlook tam ekran olsa bile uzerinde kalir
  const w = uiAc();
  if (!calisiyor && !kuyruk.length) uiGonder('sifirla');   // okuma sirasinda degilse eski sonuclar silinsin
  try { if (w.isMinimized()) w.restore(); } catch (e) { /* gec */ }
  try { w.setAlwaysOnTop(true, 'screen-saver'); } catch (e) { /* gec */ }
  try { const wa = screen.getPrimaryDisplay().workArea; w.setBounds({ x: wa.x + wa.width - 400, y: wa.y + 20, width: 380, height: Math.min(540, wa.height - 40) }); } catch (e) { /* gec */ }
  w.show(); w.focus(); try { w.moveTop(); } catch (e) { /* gec */ }
}

// ---------- sag tik adi (Turkce harf icin) ----------
function menuAdi() {
  if (process.platform !== 'win32') return;
  ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.bmp'].forEach(x => {
    try { cp.spawn('reg', ['add', 'HKCU\\Software\\Classes\\SystemFileAssociations\\' + x + '\\shell\\Ozetle', '/ve', '/d', 'Özetle', '/f'], { windowsHide: true, stdio: 'ignore' }); } catch (e) { /* gec */ }
  });
}


// ---------- kendini GitHub'dan guncelle: kendineselam/ast / masaüstüdoktur / (main.js, ozet.html, engine.html) ----------
// Bozuk dosya inerse eski kopya geri yuklenir: indirilmeden once yedek alinir, yeni.isaret dosyasi ile baslat.js denetler.
const GH_TABAN = 'https://raw.githubusercontent.com/kendineselam/ast/HEAD/';
const GH_KLASORLER = ['masaüstüdoktur', 'masaustudoktur'];   // ikincisi: Turkce harfsiz yazilmis olursa
const ISARET = path.join(__dirname, 'yeni.isaret');
const GH_DOSYA = {
  'main.js': t => t.length > 3000 && /app\.whenReady/.test(t) && /require\('electron'\)/.test(t) && !!new vm.Script('(function(){' + t + '\n})'),
  'ozet.html': t => t.length > 1000 && /<\/html>/i.test(t) && /ipcRenderer/.test(t),
  'engine.html': t => t.length > 200 && /<html/i.test(t)
};
function ghBir(klasor, ad) {
  return new Promise(res => {
    try {
      const rq = https.get(GH_TABAN + encodeURIComponent(klasor.normalize('NFC')) + '/' + ad + '?t=' + Date.now(), { timeout: 8000 }, r => {
        if (r.statusCode !== 200) { r.resume(); return res(null); }
        const p = []; r.on('data', c => p.push(c)); r.on('end', () => res(Buffer.concat(p).toString('utf8'))); r.on('error', () => res(null));
      });
      rq.on('error', () => res(null)); rq.on('timeout', () => { rq.destroy(); res(null); });
    } catch (e) { res(null); }
  });
}
async function ghIndir(ad) {
  for (const k of GH_KLASORLER) { const t = await ghBir(k, ad); if (t) return t; }
  return null;
}
async function kendiniGuncelle(elle) {
  const bildir = (t) => { if (!elle) return; goster(); uiGonder('durum', { t: t, r: '#aebac1' }); };
  try {
    const yeni = {};
    let ulasti = false;
    for (const ad of Object.keys(GH_DOSYA)) {
      let t = await ghIndir(ad); if (!t) continue; ulasti = true;
      t = t.replace(/^\uFEFF/, '');
      let ok = false; try { ok = !!GH_DOSYA[ad](t); } catch (e) { ok = false; }
      if (!ok) continue;
      let eski = ''; try { eski = fs.readFileSync(path.join(__dirname, ad), 'utf8'); } catch (e) { /* yok */ }
      if (t !== eski) yeni[ad] = t;
    }
    const adlar = Object.keys(yeni);
    if (!adlar.length) { bildir(ulasti ? 'Program güncel (yeni sürüm yok).' : 'GitHub\'a ulaşılamadı, mevcut sürüm kullanılıyor.'); return; }
    const Y = path.join(__dirname, 'yedek'); fs.mkdirSync(Y, { recursive: true });
    adlar.forEach(ad => { try { fs.copyFileSync(path.join(__dirname, ad), path.join(Y, ad)); } catch (e) { /* yedeksiz gec */ } });
    fs.writeFileSync(ISARET, '0');
    adlar.forEach(ad => fs.writeFileSync(path.join(__dirname, ad), yeni[ad]));
    if (adlar.indexOf('main.js') >= 0 || adlar.indexOf('engine.html') >= 0) {
      const f = path.join(app.getPath('userData'), 'son-yeniden.txt');
      let son_ = 0; try { son_ = +fs.readFileSync(f, 'utf8') || 0; } catch (e) { /* yok */ }
      if (Date.now() - son_ > 90000) { fs.writeFileSync(f, String(Date.now())); app.__cik = true; app.relaunch(); app.exit(0); return; }
    } else if (ui && !ui.isDestroyed()) { ui.webContents.reloadIgnoringCache(); }
    bildir('Güncellendi: ' + adlar.join(', '));
  } catch (e) { /* sessizce gec */ }
}

app.whenReady().then(() => {
  app.setName('OzetleDoktor'); app.setAppUserModelId('OzetleDoktor');
  sunucu(); motorGuncelle(); menuAdi(); uiAc();
  eskiEkleriTemizle();
  try { globalShortcut.register('CommandOrControl+Shift+7', pencereAc); } catch (e) { /* baska program kullaniyorsa sessizce gec */ }
  setTimeout(() => { try { fs.unlinkSync(ISARET); } catch (e) { /* yok */ } }, 25000);   // 25 sn sorunsuz acik kaldiysa yeni dosyalar saglam
  setTimeout(() => kendiniGuncelle(false), 4000);
  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 }));
    tray.setToolTip('ÖzetleDoktor');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Aç (Ctrl+Shift+7)', click: () => pencereAc() },
      { label: 'Güncellemeyi denetle', click: () => kendiniGuncelle(true) },
      { label: 'Çıkış', click: () => { app.__cik = true; app.quit(); } }
    ]));
    tray.on('click', () => pencereAc());
    tray.on('double-click', () => pencereAc());
  } catch (e) { /* tepsi olmasa da calisir */ }
  dosyaEkle(process.argv);
});
