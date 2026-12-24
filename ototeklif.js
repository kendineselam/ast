// ==UserScript==
// @name         Astra Oto Teklif (numara listesiyle)
// @version      7.8
// @description  Poliçe numaralarını yapıştırırsın; her biri için yenileme, İLERİ, Seç, SBM OTO, İLERİ x3, Sanal POS ve TEKLİF KAYIT adımlarını sırayla yapar. Poliçeyi kesmez, ödeme onaylamaz.
// @match        https://astra.anadolusigorta.com.tr/*
// @run-at       document_idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';
    if (window.__otoTeklif) return;
    window.__otoTeklif = 1;

    const CREATE_RE = /\/WebInsurance\.Live\/Production\/Create\/?$/i;   // tam olarak Create sayfası (CreatePolicyView değil)
    const VIEW_RE = /\/Production\/CreatePolicyView/i;           // teklif oluşunca Astra'nın açtığı sayfa
    const CREATE_URL = '/WebInsurance.Live/Production/Create';
    const MOLA_MS = 8000;
    const TAMAM_BEKLE_MS = 2000;   // her numara bitince sıradakine geçmeden önce mola (Astra'yı yormamak için)
    const HOME_URL = '/WebInsurance.Live/home/index';   // her sonraki numarada önce buraya, sonra Create'e
    const KEY = 'otoTeklifDurum';
    const ADIM_MAX = 60000;      // bir adım en çok bu kadar beklenir
    const bekle = ms => new Promise(r => setTimeout(r, ms));
    const jq = () => window.jQuery || window.$;
    const gorunur = e => !!(e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length));

    // ---------- kayıt (sekme kapansa da kalsın) ----------
    const BEAT_KEY = 'otoTeklifBeat';
    const YEDEK_ESIK = (+localStorage.getItem('otoYedekEsik')) || 75000;   // çalışan sekme bu kadar süre sessiz kalırsa yedek sekme devralır
    const TAB = (() => { try { let t = sessionStorage.getItem('otoTabId'); if (!t) { t = Math.random().toString(36).slice(2, 10); sessionStorage.setItem('otoTabId', t); } return t; } catch (e) { return 'x' + Math.random().toString(36).slice(2, 8); } })();
    let devredildi = false;   // bu sekmenin işini başka sekme devraldıysa true
    function oku() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } }
    function beatOku() { try { return JSON.parse(localStorage.getItem(BEAT_KEY)) || null; } catch (e) { return null; } }
    function beatYaz() { try { localStorage.setItem(BEAT_KEY, JSON.stringify({ tab: TAB, t: Date.now() })); } catch (e) { /* geç */ } }
    function devret() {   // başka sekme devraldı: bu sekme hemen durur, kaydı ezmez
        if (devredildi) return;
        devredildi = true; D.calis = false;
        D.sebep = 'Başka sekme devraldı, bu sekme durdu (artık yedek).';
        try { sessionStorage.setItem('otoYedek', '1'); } catch (e) { /* geç */ }
        setTimeout(() => { try { panelYenile(); } catch (e) { /* geç */ } }, 0);
    }
    function yaz(d, zorla) {
        try {
            if (!zorla && d.sahip && d.sahip === TAB) { const st = oku(); if (st && st.sahip && st.sahip !== TAB) { devret(); return d; } }
            d.ts = Date.now(); localStorage.setItem(KEY, JSON.stringify(d));
        } catch (e) { /* sessizce geç */ }
        return d;
    }
    let D = oku() || { liste: [], i: 0, sonuc: [], calis: false, deneme: 0 };
    const kaydet = () => yaz(D);

    // Astra'nın tarayıcı uyarı kutusu (alert) sayfayı dondurur ve tamam'a basılana kadar script'i de durdurur:
    // çalışırken bunları kendimiz kapatıp günlüğe yazarız (elle kullanımda dokunmayız)
    const asilAlert = window.alert ? window.alert.bind(window) : null;
    let sonAlert = '';
    window.alert = function (m) {
        if (D.calis && D.sahip === TAB && !devredildi) {
            sonAlert = String(m == null ? '' : m);
            try { adim('Astra uyarı kutusu (alert) otomatik kapatıldı: ' + sonAlert.replace(/\s+/g, ' ').slice(0, 110)); } catch (e) { /* geç */ }
            return;
        }
        return asilAlert ? asilAlert(m) : undefined;
    };

    // ---------- teklif PDF'lerinin ineceği klasör (panelden seçilir, tarayıcıda hatırlanır) ----------
    let kh = null, kMesaj = '', kIzin = false;   // window.__otoKlasor yalnız Oto Teklif indirirken açılır: elle indirmeleri etkilemez
    const idbAc = () => new Promise((res, rej) => { const r = indexedDB.open('otoTeklifKlasor', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    async function klasorOku() { try { const db = await idbAc(); return await new Promise(res => { const q = db.transaction('k').objectStore('k').get('dir'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch (e) { return null; } }
    async function klasorYaz(h) { try { const db = await idbAc(); await new Promise(res => { const tx = db.transaction('k', 'readwrite'); if (h) tx.objectStore('k').put(h, 'dir'); else tx.objectStore('k').delete('dir'); tx.oncomplete = () => res(); tx.onerror = () => res(); }); } catch (e) { /* geç */ } }
    async function klasorIzin(iste) {
        window.__otoKlasor = null; kIzin = false;
        if (!kh) return false;
        try {
            let p = await kh.queryPermission({ mode: 'readwrite' });
            if (p !== 'granted' && iste) p = await kh.requestPermission({ mode: 'readwrite' });
            kIzin = p === 'granted';
            return kIzin;
        } catch (e) { return false; }
    }
    async function klasorSec() {
        try {
            const h = await window.showDirectoryPicker({ mode: 'readwrite', id: 'oto-teklif-klasor' });
            kh = h; await klasorYaz(h); await klasorIzin(true); kMesaj = '';
        } catch (e) {
            if (e && e.name !== 'AbortError') kMesaj = 'Bu klasörü Chrome kabul etmedi. İçinde yeni bir klasör aç (örn. Teklifler) onu seç.';
        }
        panelYenile();
    }
    async function klasorKaldir() { kh = null; kIzin = false; window.__otoKlasor = null; await klasorYaz(null); kMesaj = ''; panelYenile(); }
    async function klasorYukle() { kh = await klasorOku(); await klasorIzin(false); panelYenile(); }

    // ---------- yardımcılar ----------
    async function bul(sel, ms, ok) {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) {
            pencereIzle();
            const e = document.querySelector(sel);
            if (e && (!ok || ok(e))) return e;
            if (!D.calis) throw new Error('durduruldu');
            await bekle(150);
        }
        throw new Error('bulunamadı: ' + sel);
    }
    async function jqBosta(minMs, maxMs) {
        const t0 = Date.now(); await bekle(minMs); let sakin = 0;
        while (Date.now() - t0 < maxMs) {
            const j = jq(); const a = (j && typeof j.active === 'number') ? j.active : 0;
            if (a === 0) { if (++sakin >= 3) return; } else sakin = 0;
            await bekle(200);
        }
    }
    // "İşleminiz yapılıyor..." yazısı çıkıp kaybolana kadar bekler
    async function islemBitsin() {
        const gor = () => { const p = document.getElementById('divprogress'); return !!(p && gorunur(p) && /işleminiz|yapılıyor/i.test(p.textContent)); };
        let t0 = Date.now();
        while (Date.now() - t0 < 1800 && !gor()) await bekle(100);      // çıkmasını bekle (çıkmayabilir)
        t0 = Date.now();
        while (gor()) {
            pencereIzle();
            if (!D.calis) throw new Error('durduruldu');
            if (Date.now() - t0 > ADIM_MAX) throw new Error('"İşleminiz yapılıyor" kapanmadı');
            await bekle(200);
        }
        await jqBosta(300, 10000);
    }
    // "İşleminiz yapılıyor..." (#divprogress) görünürken hiçbir şeye basma / sonrakine geçme
    async function progBitsin() {
        const gor = () => { const p = document.getElementById('divprogress'); return !!(p && gorunur(p)); };
        const t0 = Date.now();
        while (gor()) {
            pencereIzle();
            if (!D.calis) throw new Error('durduruldu');
            if (Date.now() - t0 > ADIM_MAX) throw new Error('"İşleminiz yapılıyor" kapanmadı');
            await bekle(150);
        }
    }
    async function tikla(sel, ms, ok) {
        await progBitsin();   // önceki işlem bitmeden basma
        const e = await bul(sel, ms || 20000, x => gorunur(x) && !x.disabled && (!ok || ok(x)));
        await progBitsin();
        e.click();
        await bekle(350);     // yazının çıkması için kısa süre, sonra bitmesini bekle
        await progBitsin();
        return e;
    }
    function degerYaz(e, v) {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        e.focus(); set.call(e, v);
        e.dispatchEvent(new Event('input', { bubbles: true }));
        e.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const temiz = s => (s || '').replace(/\s+/g, ' ').trim();
    function bildirimMetni() {
        const s = document.querySelector('.swal2-popup, .swal-modal, .toast-message, .toast-error, .bootbox-body, .alert-danger, .alert-success');
        return s && gorunur(s) ? temiz(s.textContent).slice(0, 160) : '';
    }

    // Astra'nın hata/uyarı penceresi (bootbox): TAMAM'a basar, pencere metnini döndürür
    function bootboxKapat(once) {
        const m = Array.from(document.querySelectorAll('.bootbox.modal, .bootbox')).find(gorunur);
        if (!m) return '';
        const metin = temiz((m.querySelector('.bootbox-body') || m).textContent);
        const b = m.querySelector('button[data-bb-handler="ok"]') || m.querySelector('.modal-footer button');
        if (once) { try { once(metin); } catch (e) { /* geç */ } }   // TAMAM sayfayı değiştirebilir: durumu önce kaydet
        if (b) b.click();
        return metin || 'uyarı penceresi';
    }

    // canlı işlem günlüğü (panelde görünür)
    function adim(m) {
        const d = new Date(), z = n => String(n).padStart(2, '0');
        (D.gunluk = D.gunluk || []).push(z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()) + '  ' + m);
        if (D.gunluk.length > 40) D.gunluk = D.gunluk.slice(-40);
        kaydet(); panelYenile();
    }

    // Dosya adı: "AD SOYAD TIBBİ TEKLİF.pdf" (müşteri adı yoksa anatema kendi adını verir)
    function dosyaAdi(ad, urun, no) {
        if (!ad || /\*/.test(ad)) ad = no || '';   // isim yok ya da yıldızlı (gizli) ise poliçe numarası
        if (!ad) return '';
        return [ad, urun, 'TEKLİF'].filter(Boolean).join(' ').toLocaleUpperCase('tr').replace(/[\\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() + '.pdf';
    }

    // "Lütfen bekleyin" / "İşleminiz yapılıyor" gibi yükleme göstergeleri bitene kadar bekler
    function yukleniyor() {
        const p = document.getElementById('divprogress');
        if (p && gorunur(p)) return true;
        if (Array.from(document.querySelectorAll('.blockUI, .blockMsg, .blockOverlay, .loading-overlay, .loader, .spinner')).some(gorunur)) return true;
        return (document.body.innerText || '').split('\n').some(l => /^\s*lütfen bekleyin(iz)?\s*\.*\s*$/i.test(l));
    }
    async function yuklemeBitsin(maxMs) {
        const t0 = Date.now(); let sakin = 0;
        while (Date.now() - t0 < (maxMs || 60000)) {
            if (!D.calis) throw new Error('durduruldu');
            if (yukleniyor()) sakin = 0; else if (++sakin >= 4) return true;
            await bekle(250);
        }
        return false;
    }

    // Sayfanın en altındaki son 130 satırda "Teklif" (evrak) yazısı var mı? Varsa PDF hazır demektir
    function altaTeklifVar() {
        const satirlar = (document.body.innerText || '').split('\n').slice(-130);
        return satirlar.some(l => l.split('\t').some(h => h.trim().toLocaleLowerCase('tr') === 'teklif'));
    }

    // Teklif oluştuktan sonra: sol alttaki "📄 Teklif" düğmesi → pencerede İNDİR (adı anatema.js kendi verir: müşteri adı + ürün + TEKLİF)
    // Teklifler tablosunda (Poliçe No / Teklif No ... İncele) dolu satır var mı; en az 1 sn kararlı görünsün
    async function tabloBekle(maxMs) {
        const var_ = () => Array.from(document.querySelectorAll('#DataTableTeklifler tbody tr')).some(x => !x.classList.contains('dataTables_empty') && (/İncele/i.test(x.textContent) || /\d{8,}\/\d+/.test(x.textContent)));
        const t0 = Date.now(); let ilk = 0;
        while (Date.now() - t0 < maxMs) {
            if (!D.calis) throw new Error('durduruldu');
            if (var_()) { if (!ilk) ilk = Date.now(); else if (Date.now() - ilk > 1000) return true; } else ilk = 0;
            await bekle(250);
        }
        return false;
    }
    async function teklifIndirBir(hizli) {
        if (typeof D.gor !== 'number') D.gor = 0;
        izle = false;   // bu aşamada çıkan pencereleri aşağıda kendimiz işliyoruz
        // Teklif tablosu (Teklif No ... İncele) gelmeden Teklif düğmesine basma
        adim('Sayfadaki "Lütfen bekleyin" göstergesi bitsin diye bekleniyor');
        await yuklemeBitsin(60000);
        adim('Teklif tablosu (İncele satırı) bekleniyor');
        let tabloVar = false;
        const tt = Date.now();
        while (Date.now() - tt < 60000) {
            const r = Array.from(document.querySelectorAll('#DataTableTeklifler tbody tr')).find(x => !x.classList.contains('dataTables_empty') && (/İncele/i.test(x.textContent) || /\d{8,}\/\d+/.test(x.textContent)));
            if (r) { tabloVar = true; break; }
            if (!D.calis) throw new Error('durduruldu');
            await bekle(300);
        }
        adim(tabloVar ? 'Teklif tablosu geldi' : 'Tablo 60 sn içinde gelmedi, yine de deniyorum');
        let acildi = false;
        for (let deneme = 1; deneme <= 25 && !acildi; deneme++) {
            const fab = await bul('#astra-fab', 30000, gorunur).catch(e => { if (/durduruldu/.test(e.message)) throw e; return null; });
            if (!fab && (D.yenileme || 0) < 2) {   // elle arayınca düğme geliyor: sayfayı yenileyip tekrar dene
                D.yenileme = (D.yenileme || 0) + 1; kaydet();
                adim('Teklif düğmesi çıkmadı → sayfayı yenileyip tekrar deneyeceğim (' + D.yenileme + '/2)');
                await bekle(500); location.reload();
                await new Promise(() => {});
            }
            if (!fab) { adim('Teklif düğmesi henüz çıkmadı (Evrak listesinde Teklif yok), bekliyorum (' + deneme + '/25)'); continue; }
            adim(deneme === 1 ? (hizli ? 'Teklif düğmesine hemen basacağım' : 'Teklif sayfası hazır: 8 sn → GÖRÜNTÜLE → 5 sn → Teklif düğmesi → 4 sn → İNDİR') : 'PDF henüz hazır değil, GÖRÜNTÜLE\'den sonra hemen tekrar basacağım (' + deneme + '/25)');
            // "PDF devam ediyor" dedikten sonra: önce GÖRÜNTÜLE'ye bas (elle aramadaki gibi sayfa verisini yeniler), sonra Teklif düğmesi
            if (deneme > 1 && D.gor < 4) {
                const gb = document.querySelector('button[onclick*="CreatePolicyView.Actions.PolicyView"]') ||
                    Array.from(document.querySelectorAll('button, a.btn, input[type=button]')).find(x => /görüntüle/i.test(temiz(x.textContent || x.value)));
                if (gb) {
                    D.gor++; kaydet();
                    adim('GÖRÜNTÜLE\'ye basıyorum (sayfa verisi yenilensin)');
                    try { gb.click(); } catch (e) { /* geç */ }
                    await islemBitsin().catch(e => { if (/durduruldu/.test(e.message)) throw e; });
                    await bekle(2500);
                } else {
                    adim('GÖRÜNTÜLE düğmesi bulunamadı, sayfanın kendi fonksiyonunu çağırıyorum');
                    try { const w = window.CreatePolicyView || (typeof unsafeWindow !== 'undefined' && unsafeWindow.CreatePolicyView); w.Actions.PolicyView(); D.gor++; kaydet(); await islemBitsin().catch(() => {}); await bekle(2500); } catch (e) { adim('GÖRÜNTÜLE çağrılamadı: ' + (e && e.message)); }
                }
            }
            // İlk basışta liste henüz açılmamış olur (düğme açar); TAMAM'dan sonraki basışlarda TEKLİF kartı görünmeden basma
            const kartVar = () => !!document.querySelector('#carouselImages li.astra-doc-teklif .thumbnail > a');
            const tk = Date.now();
            while (deneme > 1 && !kartVar() && Date.now() - tk < 60000) { if (!D.calis) throw new Error('durduruldu'); await bekle(300); }
            if (deneme > 1) adim(kartVar() ? 'Evrak listesinde TEKLİF kartı var' : 'TEKLİF kartı 60 sn içinde gelmedi, yine de basıyorum');
            if (deneme === 1 && !hizli) {   // teklif sayfası açılınca: 5 sn bekle, GÖRÜNTÜLE'ye bas, sonra Teklif düğmesine
                adim('GÖRÜNTÜLE\'ye basmadan önce 8 sn bekleniyor');
                await bekle(8000);
                await goruntuleBas();
                adim('GÖRÜNTÜLE sonrası Teklifler tablosu (Teklif No / İncele satırı) bekleniyor');
                adim((await tabloBekle(60000)) ? 'Teklifler tablosu yenilendi' : 'Tablo 60 sn içinde gelmedi, yine de devam ediyorum');
                adim('Teklif düğmesine basmadan önce 5 sn bekleniyor');
                await bekle(5000);
                await bul('#astra-fab', 20000, gorunur).catch(e => { if (/durduruldu/.test(e.message)) throw e; return null; });
            } else await bekle(deneme === 1 ? 1000 : 800);
            await yuklemeBitsin(60000);   // "Lütfen bekleyin" varken basma
            sonAlert = '';
            (document.getElementById('astra-fab') || fab).click();
            adim('📄 Teklif düğmesine bastım, teklif hazırlanıyor');
            const t1 = Date.now();
            while (Date.now() - t1 < 60000) {
                if (sonAlert) { const am = sonAlert; sonAlert = ''; adim('Astra alert uyarısı (' + am.replace(/\s+/g, ' ').slice(0, 60) + ') → tekrar deneyeceğim'); break; }
                const m = bootboxKapat();
                if (m) {
                    if (/oluşturma işlemi devam|tekrar kontrol|beklenmedik hata|Yardım Masası/i.test(m)) { adim('Astra: ' + (/beklenmedik|Yardım/i.test(m) ? '"beklenmedik hata" (çok erken basılmış)' : '"PDF oluşturma işlemi devam ediyor"') + ' → TAMAM, tekrar deneyeceğim'); break; }
                    throw new Error(m.replace(/^Hata\s*:\s*/i, ''));
                }
                const d0 = document.querySelector('a[data-dl]');
                if (d0 && gorunur(d0)) { acildi = true; break; }
                if (!D.calis) throw new Error('durduruldu');
                await bekle(300);
            }
            if (!acildi) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await bekle(800); }
        }
        if (!acildi) throw new Error('Teklif PDF\'i hazır olmadı (25 denemede)');
        const dl = await bul('a[data-dl]', 60000, gorunur);
        const tDl = Date.now();   // Teklif penceresi açıldı
        const t0 = Date.now();
        const ovMetin = () => { const vb = document.querySelector('#astra-pdf-viewer [data-body]'); if (vb) return vb.innerText || ''; let o = dl; while (o.parentElement && o.parentElement !== document.body) o = o.parentElement; return o.innerText || ''; };   // yalnız Teklif penceresinin yazısı
        while (/hazırlan[ıi]yor/i.test(ovMetin()) || yukleniyor()) {
            if (Date.now() - t0 > 60000) throw new Error('teklif PDF\'i hazırlanmadı');
            if (!D.calis) throw new Error('durduruldu');
            await bekle(300);
        }
        // Önizleme (PDF) yüklenmeden İNDİR'e basma: pencerede PDF çerçevesi tamamen yüklensin
        adim('PDF önizlemesinin yüklenmesi bekleniyor');
        const tp = Date.now();
        while (Date.now() - tp < 15000) {
            const f = document.querySelector('iframe[src^="blob:"]');
            let hazir = false;
            try { hazir = !!(f && f.contentDocument && f.contentDocument.readyState === 'complete' && f.contentDocument.body && f.contentDocument.body.children.length); } catch (e) { hazir = !!f; }
            if (hazir) break;
            if (!D.calis) throw new Error('durduruldu');
            await bekle(250);
        }
        adim('PDF geldi, İNDİR\'e basmadan önce 4 sn bekleniyor');
        await bekle(4000);   // PDF görününce 4 sn sonra İNDİR
        // İNDİR "isim sor" modundaysa pencere açmasın: kayıt penceresini kapat, soru gelirse hazır adı kabul et
        if (kh && !kIzin) await klasorIzin(false);
        if (kh && kIzin) window.__otoKlasor = kh;   // yalnız bu indirme için
        adim(window.__otoKlasor ? 'İndirme klasörü: ' + kh.name : 'Klasör seçili değil/izin yok, normal indirme ayarı kullanılacak');
        const eskiPrompt = window.prompt, sakli = Object.prototype.hasOwnProperty.call(window, 'showSaveFilePicker') ? window.showSaveFilePicker : null;
        if (!D.faz_urun) { const uk = ((document.getElementById('lbl_URUN_AD') || {}).textContent || '').trim().slice(0, 3); D.faz_urun = uk === '439' ? 'TIBBİ' : uk === '429' ? 'HEKİM' : ''; }   // Seç çıkmadıysa ürün sayfadan
        window.__otoAd = dosyaAdi(D.faz_ad, D.faz_urun, D.faz_no) || null;
        if (window.__otoAd) adim('Dosya adı: ' + window.__otoAd);
        window.prompt = (m, d) => d;
        try { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true, writable: true }); } catch (e) { /* geç */ }
        let dosya = '';
        try {
            await yuklemeBitsin(30000);   // "hazırlanıyor, lütfen bekleyin" varken basma
            dl.click();
            adim('İNDİR\'e bastım, indirme bekleniyor');
            const ti = Date.now();
            while (Date.now() - ti < 40000) {
                const m = /(?:İndirildi|Kaydedildi)[^\n]*\n\s*([^\n]+\.pdf)/i.exec(document.body.innerText);
                if (m) { dosya = m[1].trim(); break; }
                if (!D.calis) throw new Error('durduruldu');
                await bekle(150);
            }
        } finally {
            window.__otoKlasor = null;   // elle yapılan indirmeler eskisi gibi
            window.__otoAd = null;
            window.prompt = eskiPrompt;
            try { delete window.showSaveFilePicker; if (sakli) window.showSaveFilePicker = sakli; } catch (e) { /* geç */ }
        }
        if (!dosya) throw new Error('indirme onayı görülmedi');
        adim('✔ PDF indirildi: ' + dosya);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));   // pencereyi kapat
        await bekle(600);
        return dosya;
    }

    async function goruntuleBas() {
        const gb = document.querySelector('button[onclick*="CreatePolicyView.Actions.PolicyView"]') ||
            Array.from(document.querySelectorAll('button, a.btn, input[type=button]')).find(x => /görüntüle/i.test(temiz(x.textContent || x.value)));
        adim('GÖRÜNTÜLE\'ye basıyorum');
        try { if (gb) gb.click(); else (window.CreatePolicyView).Actions.PolicyView(); } catch (e) { adim('GÖRÜNTÜLE basılamadı: ' + (e && e.message)); }
        await islemBitsin().catch(e => { if (/durduruldu/.test(e.message)) throw e; });
        await bekle(1500);
    }
    // İndirme olmazsa: GÖRÜNTÜLE'ye bas, hemen Teklif düğmesine tekrar bas (en fazla 2 kez daha)
    async function teklifIndir() {
        let son;
        for (let tur = 1; tur <= 3; tur++) {
            try { return await teklifIndirBir(tur > 1); }
            catch (e) {
                son = e;
                if (!D.calis || tur === 3 || !/indirme onayı görülmedi|hazırlanmadı/i.test(String(e && e.message))) throw e;
                adim('İndirme olmadı → GÖRÜNTÜLE, sonra Teklif düğmesine tekrar (' + tur + '/2)');
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
                await bekle(600);
                await goruntuleBas();
            }
        }
        throw son;
    }

    let okunan = { no: '', ad: '' };   // hata olsa bile okunan müşteri adı kaybolmasın

    // Akışın herhangi bir yerinde Astra'nın Hata/Bilgi penceresi açılırsa: TAMAM'a bas, bu numarayı bırak, sıradakine geç
    let izle = true;
    function pencereIzle() {
        if (!izle) return;
        const m = Array.from(document.querySelectorAll('.bootbox.modal, .bootbox')).find(gorunur);
        if (!m) return;
        const hata = !!m.querySelector('.sp-error, .btn-danger');
        const metin = bootboxKapat();
        adim((hata ? 'Hata' : 'Bilgi') + ' penceresi: ' + metin.slice(0, 90) + ' → TAMAM, bu numara bırakılıyor');
        const e = new Error(metin.replace(/^Hata\s*:\s*/i, '')); e.hata = hata; throw e;
    }

    // ---------- tek numara için akış ----------
    async function birNumara(no) {
        izle = true;
        // 1) numara + yenileme
        adim('Create sayfası açıldı, poliçe no kutusu bekleniyor');
        const g = await bul('#inputPolicyNo', 30000, gorunur);
        degerYaz(g, no);
        adim('Poliçe no yazıldı: ' + no);
        await bekle(300);
        const yen = await bul('a[onclick*="ClickedRenewal"]', 10000, gorunur);
        yen.click();
        adim('🔄 yenilemeye bastım, 5 sn bekliyorum');
        // bu sırada "Bilgi" penceresi çıkarsa (örn. "son 30 gün kala yenileme yapılabilir") TAMAM'a bas, numarayı atla
        const bilgiKontrol = pencereIzle;
        for (let k = 0; k < 17; k++) { bilgiKontrol(); await bekle(300); }   // ~5 sn
        await islemBitsin();
        bilgiKontrol(); await bekle(1200); bilgiKontrol();
        // 2) müşteri adı (tablo asla boş kalmaz; yine de boşsa numara)
        let ad = '';
        const t0 = Date.now();
        while (Date.now() - t0 < 10000) {
            const sat = document.querySelector('#SigortaliCustomerDataTable tbody tr:not(.dataTables_empty)');
            const td = sat && sat.querySelectorAll('td');
            if (td && td.length >= 3 && temiz(td[2].textContent)) { ad = temiz(td[2].textContent); break; }
            await bekle(300);
        }
        if (!ad) ad = no;
        okunan = { no, ad };
        adim('Müşteri adı okundu: ' + ad);
        // 3) İLERİ
        await tikla('#mainInfoPolicySubmitBtn', 20000);
        adim('İLERİ\'ye bastım, Seç penceresi bekleniyor');
        await islemBitsin();
        // 4) açılan pencerede Seç (varsa). "Yok"a ASLA basılmaz.
        const secBul = () => {
            const l = Array.from(new Set(Array.from(document.querySelectorAll('button[onclick*="CreatePolicyYenileme.Actions.Update"], #DataTableTaraflar button, #popup-frame button')))).filter(b => gorunur(b) && /^\s*Seç\s*$/i.test(b.textContent));
            return l.find(b => (b.getAttribute('onclick') || '').indexOf("'" + no + "'") > -1) || l[0] || null;
        };
        // Seç penceresi mutlaka gelmeli; gelmeden hiçbir sonraki adıma geçilmez
        // (SBM OTO düğmesi sayfada baştan görünür olabilir, ona bakılmaz)
        let sec = null, atla = false, atla0 = 0;
        const tm = Date.now();
        while (Date.now() - tm < 40000) {
            pencereIzle();
            sec = secBul();
            if (sec) break;
            // Seç penceresi hiç çıkmadan sayfa bir sonraki ekrana geçtiyse (ilk ekranın İLERİ'si artık görünmüyor) Seç'siz devam et
            const mb = document.getElementById('mainInfoPolicySubmitBtn');
            if ((!mb || !gorunur(mb)) && !document.querySelector('#modal.remodal-is-opened')) { if (!atla0) atla0 = Date.now(); else if (Date.now() - atla0 > 3000) { atla = true; break; } } else atla0 = 0;
            if (!D.calis) throw new Error('durduruldu');
            await bekle(250);
        }
        if (!sec && !atla) throw new Error('Seç penceresi gelmedi');
        if (atla) { adim('Seç penceresi çıkmadı, sayfa direkt ilerledi → Seç\'siz devam ediyorum'); D.faz_urun = ''; }
        else {
        adim('Seç penceresi geldi, Seç\'e basıyorum');
        try { const kod = temiz(sec.closest('tr').querySelectorAll('td')[2].textContent); D.faz_urun = kod === '439' ? 'TIBBİ' : kod === '429' ? 'HEKİM' : ''; } catch (e) { D.faz_urun = ''; }
        adim('Seç penceresi geldi, 3 sn sonra Seç\'e basacağım');
        await bekle(3000);                      // pencere tam otursun
        // Seç'e bas; pencere kapanmazsa sırayla daha güçlü yöntemler dene
        const hedef = secBul() || sec;
        const kapandi = async ms => { const t = Date.now(); while (Date.now() - t < ms) { if (!secBul()) return true; await bekle(200); } return false; };
        hedef.scrollIntoView({ block: 'center' });
        hedef.click();
        await islemBitsin();
        // pencere kapanana kadar bekle
        const tk = Date.now(); let tekrar = false;
        while (secBul() || document.querySelector('#modal.remodal-is-opened')) {
            pencereIzle();
            if (!tekrar && Date.now() - tk > 30000 && secBul()) {   // 30 sn sonra hâlâ açıksa Seç'e tekrar bas
                tekrar = true; adim('Seç penceresi 30 sn kapanmadı, Seç\'e tekrar basıyorum');
                const b2 = secBul();
                try { b2.click(); } catch (e) { /* geç */ }
                ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(t => { try { b2.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })); } catch (e) { /* geç */ } });
            }
            if (Date.now() - tk > 70000) throw new Error('Seç penceresi kapanmadı (70 sn)');
            if (!D.calis) throw new Error('durduruldu');
            await bekle(250);
        }
        await bekle(500);
        adim('Seç\'e basıldı, pencere kapandı');
        }
        // 5) SBM OTO
        await tikla('#astra-sbm-oto', 30000);
        adim('⚡ SBM OTO\'ya bastım, kutu doluyor');
        await islemBitsin();
        await bekle(2000);                      // kutu dolsun
        // 6) üç İLERİ
        await tikla('#policyBenefitSubmitBtn', 30000);
        adim('İLERİ 1/3 basıldı');
        await islemBitsin();
        await tikla('#policyBenefitTeminatSubmitBtn', 30000);
        adim('İLERİ 2/3 basıldı');
        await islemBitsin();
        await tikla('#policyBenefitDetailSubmitBtn', 30000);
        adim('İLERİ 3/3 basıldı, ödeme ekranı bekleniyor');
        await islemBitsin();
        // 7) Ödeme tipi → Sanal POS (değer 4)
        const sel = await bul('#select_as_afs_collectionmethod', 30000);
        const j = jq();
        if (String(sel.value) !== '4') {
            if (j) j(sel).val('4').trigger('change');
            else { sel.value = '4'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            await islemBitsin();
        }
        if (String(sel.value) !== '4') throw new Error('Sanal POS seçilemedi');
        adim('Ödeme tipi Sanal POS seçildi');
        // 8) TEKLİF KAYIT
        izle = false;   // bundan sonra çıkan pencereler sonuç penceresidir, aşağıda ayrıca işlenir
        D.yenileme = 0; D.gor = 0; D.faz = 'kayit'; D.faz_no = no; D.faz_ad = ad; D.tekNo = ''; kaydet();   // sayfa değişirse kaldığımız yerden devam
        await tikla('#btn_TeklifKayit', 30000);
        adim('TEKLİF KAYIT\'a bastım, sonuç bekleniyor');
        await islemBitsin();
        // kayıt sonrası açılan pencere: "Teklifiniz başarıyla oluşturulmuştur" (Bilgi) ya da Hata. İkisinde de TAMAM'a basılır.
        let basari = '';
        const hatalar = [];
        const tu = Date.now(); let son = 0;
        let sabrettim = false;
        while (Date.now() - tu < 9000) {
            if (!sabrettim) {   // Astra PDF'i arka planda hazırlıyor: başarı penceresinde hemen TAMAM'a basma
                const bb = Array.from(document.querySelectorAll('.bootbox.modal, .bootbox')).find(gorunur);
                if (bb && /başarıyla oluşturulmuştur/i.test(bb.textContent)) { sabrettim = true; adim('Teklif oluştu penceresi çıktı, ' + (TAMAM_BEKLE_MS / 1000) + ' sn bekleyip TAMAM\'a basacağım'); await bekle(TAMAM_BEKLE_MS); }
            }
            const m = bootboxKapat(t => {
                if (/başarıyla oluşturulmuştur/i.test(t)) { D.faz = 'indir'; D.tekNo = ((/Teklif No:\s*([\d\/]+)/i.exec(t) || [])[1]) || ''; kaydet(); }
            });
            if (m) {
                son = Date.now();
                if (/başarıyla oluşturulmuştur/i.test(m)) { basari = m; adim('Bilgi penceresi: teklif oluştu, TAMAM\'a bastım'); }
                else { hatalar.push(m); adim('Hata penceresi çıktı, TAMAM\'a bastım'); }
                await bekle(900); await islemBitsin(); continue;
            }
            if (son && Date.now() - son > 2000) break;
            await bekle(300);
        }
        let tekNo = '', pdf = '';
        if (basari) {
            tekNo = ((/Teklif No:\s*([\d\/]+)/i.exec(basari) || [])[1]) || '';
            try { pdf = await teklifIndir(); }
            catch (e) { if (!D.calis) throw e; pdf = 'PDF indirilemedi: ' + (e && e.message || e); adim('⚠ ' + pdf); }
        }
        return { ad, basari: !!basari, tekNo, pdf, hata: hatalar.join(' | ') };
    }

    // ---------- Excel (.xlsx) raporu: A = müşteri adı, B = poliçe no, C = ne olduğu ----------
    const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
    function zipSakla(dosyalar) {
        const enc = new TextEncoder(), parcalar = [], merkez = []; let ofs = 0;
        const u16 = v => [v & 255, (v >> 8) & 255], u32 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
        dosyalar.forEach(f => {
            const ad = enc.encode(f[0]), veri = enc.encode(f[1]), crc = crc32(veri);
            const yerel = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(veri.length), ...u32(veri.length), ...u16(ad.length), ...u16(0)]);
            parcalar.push(yerel, ad, veri);
            merkez.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(veri.length), ...u32(veri.length), ...u16(ad.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(ofs)]), ad);
            ofs += yerel.length + ad.length + veri.length;
        });
        let mb = 0; merkez.forEach(x => { mb += x.length; });
        const son = new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(dosyalar.length), ...u16(dosyalar.length), ...u32(mb), ...u32(ofs), ...u16(0)]);
        return new Blob([...parcalar, ...merkez, son], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }
    const xk = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    function excelIndir() {
        if (!D.sonuc || !D.sonuc.length) return;
        const satirlar = [['Müşteri Adı', 'Poliçe No', 'Durum']].concat(D.sonuc.map(x => [x.ad, x.no,
            x.durum + ' – ' + (x.ac || '')]));
        const harf = ['A', 'B', 'C'];
        const sat = satirlar.map((r, i) => '<row r="' + (i + 1) + '">' + r.map((v, j) => '<c r="' + harf[j] + (i + 1) + '" t="inlineStr"' + (i === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + xk(v) + '</t></is></c>').join('') + '</row>').join('');
        const f = [
            ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
            ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
            ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Oto Teklif" sheetId="1" r:id="rId1"/></sheets></workbook>'],
            ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
            ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>'],
            ['xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="34" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/><col min="3" max="3" width="70" customWidth="1"/></cols><sheetData>' + sat + '</sheetData></worksheet>']
        ];
        const d = new Date(), z = n => String(n).padStart(2, '0');
        const ad = 'Oto_Teklif_' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '_' + z(d.getHours()) + z(d.getMinutes()) + '.xlsx';
        const url = URL.createObjectURL(zipSakla(f));
        const a = document.createElement('a'); a.href = url; a.download = ad; a.style.display = 'none';
        document.body.appendChild(a); a.click();
        setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
    }

    // Teklif oluşunca Astra sayfayı CreatePolicyView'a götürür; kaldığımız yerden PDF'i indirip numarayı bitirir
    async function devamEt(no) {
        const ad = D.faz_ad || no;
        const tekNo = D.tekNo || (new URLSearchParams(location.search).get('teklif_no') || '');
        adim('Teklif sayfası açıldı (Teklif No: ' + (tekNo || '?') + '), Teklif düğmesi bekleniyor');
        let pdf = '';
        try { pdf = await teklifIndir(); }
        catch (e) { if (!D.calis) throw e; pdf = 'PDF indirilemedi: ' + (e && e.message || e); adim('⚠ ' + pdf); }
        return { no, ad, durum: 'TEKLİF OLDU', ac: 'Teklif oluştu' + (tekNo ? ' · Teklif No: ' + tekNo : '') + ' · ' + (/^PDF indirilemedi/.test(pdf) ? pdf : 'PDF indirildi: ' + pdf) };
    }

    // ---------- döngü ----------
    let kosuyor = false;
    async function dongu() {
        if (kosuyor) return; kosuyor = true;
        try {
            while (D.calis && D.i < D.liste.length) {
                const no0 = D.liste[D.i];
                let s;
                if (D.faz && D.faz_no === no0 && VIEW_RE.test(location.pathname)) {
                    // teklif kaydedilmişti, sayfa değişti: PDF indirme aşaması
                    try { s = await devamEt(no0); } catch (e) { if (!D.calis) break; s = { no: no0, ad: D.faz_ad || no0, durum: 'TEKLİF OLDU', ac: 'Teklif oluştu · PDF indirilemedi: ' + (e && e.message || e) }; }
                    D.faz = null;
                    D.sonuc.push(s); D.i++; D.deneme = 0; kaydet();
                    adim('✔ ' + no0 + ' → ' + s.durum);
                    if (D.calis && D.i < D.liste.length) { const mola = (D.i % 10 === 0) ? 25000 : MOLA_MS; adim('Sıradaki numara için ' + (mola / 1000) + ' sn mola' + (mola > MOLA_MS ? ' (her 10 numarada uzun mola, Astra dinlensin)' : '') + ', sonra ana sayfaya gidiyorum'); await bekle(mola); location.href = HOME_URL; return; }
                    continue;
                }
                if (!CREATE_RE.test(location.pathname)) { adim('Ana sayfadayım, Create sayfasını açıyorum'); await bekle(2500); if (D.calis) location.href = CREATE_URL; return; }   // ana sayfadan taze açılış
                const no = no0;
                D.faz = null; D.deneme = (D.deneme || 0) + 1; kaydet(); panelYenile();
                const adOku = () => okunan.no === no ? okunan.ad : no;
                if (D.deneme > 2) s = { no, ad: adOku(), durum: 'ATLANDI', ac: 'Sayfa sürekli yenilendi, bu numara atlandı' };
                else {
                    try {
                        const r = await birNumara(no);
                        if (r.basari) s = { no, ad: r.ad, durum: 'TEKLİF OLDU', ac: 'Teklif oluştu' + (r.tekNo ? ' · Teklif No: ' + r.tekNo : '') + (r.pdf ? ' · ' + (/^PDF indirilemedi/.test(r.pdf) ? r.pdf : 'PDF indirildi: ' + r.pdf) : '') };
                        else if (r.hata) s = { no, ad: r.ad, durum: 'HATA', ac: r.hata.replace(/^Hata\s*:\s*/i, '').slice(0, 220) };
                        else s = { no, ad: r.ad, durum: 'ATLANDI', ac: 'TEKLİF KAYIT sonrası ne başarı ne hata penceresi çıktı, sonucu kontrol et' };
                    }
                    catch (e) {
                        if (!D.calis) { s = null; break; }
                        s = e && e.hata ? { no, ad: adOku(), durum: 'HATA', ac: String(e.message || '').slice(0, 220) } : { no, ad: adOku(), durum: 'ATLANDI', ac: String(e && e.message || e) };
                    }
                }
                if (!s) break;
                D.sonuc.push(s); D.i++; D.deneme = 0;
                adim((s.durum === 'TEKLİF OLDU' ? '✔ ' : s.durum === 'HATA' ? '⚠ ' : '✖ ') + no + ' → ' + s.durum);
                kaydet(); panelYenile();
                if (D.calis && D.i < D.liste.length) { const mola = (D.i % 10 === 0) ? 25000 : MOLA_MS; adim('Sıradaki numara için ' + (mola / 1000) + ' sn mola' + (mola > MOLA_MS ? ' (her 10 numarada uzun mola, Astra dinlensin)' : '') + ', sonra ana sayfaya gidiyorum'); await bekle(mola); location.href = HOME_URL; return; }   // sonraki numara: Astra'nın başından, taze
            }
            if (D.calis && D.i >= D.liste.length) { D.calis = false; D.sebep = 'Bitti. Excel indirildi.'; kaydet(); excelIndir(); }
        } finally { kosuyor = false; panelYenile(); }
    }

    // ================= OTO POLİÇE (teklif no → ⚡ hızlı poliçelendir → İLERİ → ödeme → senin onayınla POLİÇELENDİR) =================
    const PKEY = 'otoPolDurum';
    let PD = (() => { try { return JSON.parse(localStorage.getItem(PKEY)) || null; } catch (e) { return null; } })() || { calis: false, liste: [], i: 0, sonuc: [], gunluk: [], sebep: '', basildi: '', yeni: false };
    const pKaydet = () => { PD.ts = Date.now(); try { localStorage.setItem(PKEY, JSON.stringify(PD)); } catch (e) { /* geç */ } };
    let pPanel = null, pAcik = false, pKosuyor = false, pSoruNo = '', pKarar = null;
    function pAdim(m) {
        const d = new Date(), z = n => String(n).padStart(2, '0');
        (PD.gunluk = PD.gunluk || []).push(z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()) + '  ' + m);
        if (PD.gunluk.length > 30) PD.gunluk = PD.gunluk.slice(-30);
        pKaydet(); pYenile();
    }
    const pDur = () => { if (!PD.calis) throw new Error('durduruldu'); };
    async function pBul(sel, ms, ok) {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) { pDur(); const e = document.querySelector(sel); if (e && (!ok || ok(e))) return e; await bekle(150); }
        throw new Error('bulunamadı: ' + sel);
    }
    async function pIslem() {   // "İşleminiz yapılıyor" bitsin + jQuery istekleri bitsin
        const gor = () => { const x = document.getElementById('divprogress'); return !!(x && gorunur(x)); };
        let t0 = Date.now();
        while (Date.now() - t0 < 1200 && !gor()) await bekle(100);
        t0 = Date.now();
        while (gor()) { pDur(); if (Date.now() - t0 > ADIM_MAX) throw new Error('"İşleminiz yapılıyor" kapanmadı'); await bekle(200); }
        await jqBosta(300, 10000);
    }
    function pPencere() {   // görünen Astra penceresi (bootbox): metin + düğmeler
        const m = Array.from(document.querySelectorAll('.bootbox.modal, .bootbox')).find(gorunur);
        if (!m) return null;
        const dugmeler = Array.from(m.querySelectorAll('.modal-footer button')).filter(gorunur);
        return { metin: temiz((m.querySelector('.bootbox-body') || m).textContent), dugmeler };
    }
    const pOdeme = () => {
        const t = id => { const e = document.getElementById(id); if (!e) return '?'; const o = e.options && e.options[e.selectedIndex]; return temiz(o ? o.textContent : e.value) || '?'; };
        return t('select_as_afs_collectionmethod') + ' · ' + t('select_as_afs_paymentterm');
    };
    function pSor(no) {   // ekranda onay sorusu; Evet → true, Hayır → false
        return new Promise(res => { pSoruNo = no; pKarar = v => { pSoruNo = ''; pKarar = null; pYenile(); res(v); }; pAcik = true; pYenile(); });
    }
    // Başta seçtiğin ödeme tipini (Sanal POS / Nakit) ve 1 Taksit'i ödeme ekranında seçer
    async function pSelSec(id, re, ad) {
        const sel = await pBul('#' + id, 20000);
        let opt = null; const t0 = Date.now();
        while (Date.now() - t0 < 15000 && !opt) { pDur(); opt = Array.from(sel.options).find(o => re.test(o.textContent)) || null; if (!opt) await bekle(300); }
        if (!opt) throw new Error('"' + ad + '" seçeneğini bulamadım, sen seç');
        if (sel.value !== opt.value) {
            const j = jq();
            if (j) j(sel).val(opt.value).trigger('change'); else { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            await bekle(700); await pIslem();
        }
    }
    async function pOdemeAyarla() {
        const nakit = PD.odeme === 'nakit';
        pAdim('4) Ödeme ekranı geldi, ' + (nakit ? 'Nakit' : 'Sanal POS') + ' + 1 Taksit seçiyorum');
        await pSelSec('select_as_afs_collectionmethod', nakit ? /nakit/i : /sanal\s*pos/i, nakit ? 'Nakit' : 'Sanal POS');
        await pSelSec('select_as_afs_paymentterm', /^\s*1\s*taksit/i, '1 Taksit');
        await bekle(500); pDur();
    }
    // Başlat'a basınca ekranın ortasında: ödeme tipi sorusu (Sanal POS 1 / Nakit 1)
    function pTipSor() {
        return new Promise(res => {
            const eski = document.getElementById('oto-pol-tip'); if (eski) eski.remove();
            const o = el('div', 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.55)');
            o.id = 'oto-pol-tip';
            const q = el('div', 'width:min(440px,90vw);padding:20px 22px;border:3px solid #fbbf24;border-radius:16px;background:#1c1917;color:#fff;box-shadow:0 10px 40px rgba(0,0,0,.6);font:15px/1.5 "Segoe UI",Arial,sans-serif;text-align:center');
            q.appendChild(el('div', 'font-weight:800;font-size:18px;margin-bottom:6px;color:#fde68a', '💳 Bu teklifler nasıl poliçelendirilsin?'));
            q.appendChild(el('div', 'margin-bottom:14px;color:#e7e5e4', 'Seçtiğin ödeme tipi ve 1 Taksit, ödeme ekranında kendiliğinden seçilir.'));
            const bitir = v => { o.remove(); res(v); };
            const sat = el('div', 'display:flex;gap:12px');
            const b1 = el('button', 'flex:1;padding:14px;border:0;border-radius:10px;background:#2563eb;color:#fff;font:800 15px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Sanal POS 1'); b1.type = 'button'; b1.onclick = () => bitir('sanal');
            const b2 = el('button', 'flex:1;padding:14px;border:0;border-radius:10px;background:#0d9488;color:#fff;font:800 15px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Nakit 1'); b2.type = 'button'; b2.onclick = () => bitir('nakit');
            sat.appendChild(b1); sat.appendChild(b2); q.appendChild(sat);
            const ip = el('button', 'margin-top:12px;border:0;background:transparent;color:#a8a29e;font:700 13px "Segoe UI",Arial,sans-serif;cursor:pointer;text-decoration:underline', 'Vazgeç'); ip.type = 'button'; ip.onclick = () => bitir(null);
            q.appendChild(ip); o.appendChild(q); document.body.appendChild(o);
        });
    }
    async function pNumara(no) {
        pAdim('1) Numara geldi: ' + no);
        const g = await pBul('#inputPolicyNo', 30000, gorunur);
        degerYaz(g, no); await bekle(500);
        const sim = await pBul('#HizliPoliceButton a', 10000, gorunur);
        await pIslem(); sim.click();
        pAdim('2) ⚡ Hızlı poliçelendire bastım');
        const t0 = Date.now(); let son = 0, sonPencere = '';
        while (true) {
            pDur();
            if (Date.now() - t0 > 90000) return { durum: 'ATLANDI', ac: 'Ödeme ekranı 90 sn içinde gelmedi' + (sonPencere ? ' · Astra: ' + sonPencere.slice(0, 160) : '') };
            const w = pPencere();
            if (w) {   // yalnız tek düğmeli bilgi penceresine (TAMAM) basılır; metni not edilir
                sonPencere = w.metin;
                if (w.dugmeler.length === 1) { pAdim('Astra penceresi: ' + w.metin.slice(0, 100)); w.dugmeler[0].click(); await bekle(900); continue; }
                throw new Error('Astra soru penceresi açtı, sen karar ver: ' + w.metin.slice(0, 120));
            }
            const pol = document.getElementById('btn_Policelestir');
            if (pol && gorunur(pol) && !pol.disabled) break;
            if (Date.now() - son > 4000) {
                for (const id of ['policyBenefitSubmitBtn', 'policyBenefitTeminatSubmitBtn', 'policyBenefitDetailSubmitBtn']) {
                    const e = document.getElementById(id);
                    if (e && gorunur(e) && !e.disabled) { await pIslem(); e.click(); son = Date.now(); pAdim('3) İLERİ\'ye bastım'); await bekle(800); await pIslem(); break; }
                }
            }
            await bekle(300);
        }
        await pIslem(); await bekle(1200);
        await pOdemeAyarla();
        pAdim('5) Senin onayını bekliyorum (' + pOdeme() + ')');
        const onay = await pSor(no);
        if (!onay) return { durum: 'ATLANDI', ac: 'Poliçelendirmeyi onaylamadın (' + pOdeme() + ')' };
        pDur();
        const odeme = pOdeme();
        const pol2 = document.getElementById('btn_Policelestir');
        if (!pol2 || !gorunur(pol2) || pol2.disabled) throw new Error('POLİÇELENDİR düğmesi kayboldu, basmadım');
        PD.basildi = no; pKaydet();   // sayfa değişirse aynı numaraya ikinci kez basılmasın
        pol2.click();
        pAdim('6) ✅ POLİÇELENDİR\'e bastım (' + odeme + ')');
        await bekle(8000);
        const w2 = pPencere();
        if (w2) { PD.calis = false; PD.basildi = ''; PD.sebep = 'Astra pencere açtı, ben basmadım: ' + w2.metin.slice(0, 160); pKaydet(); return { durum: 'POLİÇELENDİR BASILDI', ac: odeme + ' · Astra: ' + w2.metin.slice(0, 160) + ' (pencereye sen bak)' }; }
        PD.basildi = '';
        return { durum: 'POLİÇELENDİR BASILDI', ac: odeme + ' · sonucu kontrol et' };
    }
    async function pDongu() {
        if (pKosuyor) return; pKosuyor = true;
        try {
            while (PD.calis && PD.i < PD.liste.length) {
                const no = PD.liste[PD.i];
                if (PD.basildi === no) { PD.sonuc.push({ no, durum: 'POLİÇELENDİR BASILDI', ac: 'Sayfa değişti, sonucu kontrol et' }); PD.basildi = ''; PD.i++; PD.yeni = true; pKaydet(); continue; }
                if (!CREATE_RE.test(location.pathname)) { pAdim('Create sayfasını açıyorum'); await bekle(2000); if (PD.calis) location.href = CREATE_URL; return; }
                if (PD.yeni) { PD.yeni = false; pKaydet(); }
                let s;
                try { s = await pNumara(no); }
                catch (e) {
                    if (!PD.calis) break;
                    s = { no, durum: 'ATLANDI', ac: String(e && e.message || e).slice(0, 200) };
                }
                s.no = no; PD.sonuc.push(s); PD.i++; PD.yeni = true; pKaydet();
                pAdim((s.durum === 'POLİÇELENDİR BASILDI' ? '✔ ' : '✖ ') + no + ' → ' + s.durum);
                if (!PD.calis) break;
                if (PD.i < PD.liste.length) { await bekle(3000); if (PD.calis) { location.href = CREATE_URL; return; } }
            }
            if (PD.calis && PD.i >= PD.liste.length) { PD.calis = false; PD.sebep = 'Bitti.'; pKaydet(); }
        } finally { pKosuyor = false; pYenile(); }
    }
    async function pBaslat(txt) {
        if (D.calis) { PD.sebep = 'Oto Teklif çalışıyor, önce onu durdur.'; pYenile(); return; }
        const liste = Array.from(new Set(String(txt || '').split(/[\s,;]+/).filter(x => /^\d{6,}$/.test(x))));
        if (!liste.length) { PD.sebep = 'Geçerli teklif numarası bulamadım.'; pYenile(); return; }
        const tip = await pTipSor();
        if (!tip) return;
        PD = { calis: true, liste, i: 0, sonuc: [], gunluk: [], sebep: '', basildi: '', yeni: false, sahip: TAB, odeme: tip };
        pKaydet(); pAcik = true; acik = false; gizli = true; panelYenile(); pYenile(); pDongu();
    }
    function pDurdur() { PD.calis = false; PD.sebep = 'Durduruldu.'; pKaydet(); if (pKarar) pKarar(false); pYenile(); }
    // Onay sorusu: ekranın tam ortasında (arka plan tıklanabilir kalır, ödeme tipini değiştirebilirsin)
    function pSoruKutusu() {
        let o = document.getElementById('oto-pol-soru');
        if (!pSoruNo) { if (o) o.remove(); return; }
        if (!document.body) return;
        if (o) return;   // zaten açık: yazı aralıklı güncellenir, düğmeler yeniden kurulmaz
        o = el('div', 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.35);pointer-events:none');
        o.id = 'oto-pol-soru';
        const q = el('div', 'pointer-events:auto;width:min(440px,90vw);padding:20px 22px;border:3px solid #fbbf24;border-radius:16px;background:#1c1917;color:#fff;box-shadow:0 10px 40px rgba(0,0,0,.6);font:15px/1.5 "Segoe UI",Arial,sans-serif;text-align:center');
        q.appendChild(el('div', 'font-weight:800;font-size:18px;margin-bottom:8px;color:#fde68a', '⚠ Poliçe kesilsin mi?'));
        const m = el('div', 'margin-bottom:14px');
        const sp = el('b', 'color:#fde68a;font-size:17px', pOdeme()); sp.id = 'oto-pol-odeme';
        m.appendChild(sp); m.appendChild(document.createTextNode(' seçildi.')); m.appendChild(document.createElement('br'));
        m.appendChild(document.createTextNode('Teklif ' + pSoruNo + ' POLİÇELENDİRİLECEK.'));
        q.appendChild(m);
        const sat = el('div', 'display:flex;gap:12px');
        const ev = el('button', 'flex:1;padding:12px;border:0;border-radius:10px;background:#16a34a;color:#fff;font:800 15px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Evet, kes'); ev.type = 'button'; ev.onclick = () => { if (pKarar) pKarar(true); };
        const ha = el('button', 'flex:1;padding:12px;border:0;border-radius:10px;background:#475569;color:#fff;font:800 15px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Hayır, atla'); ha.type = 'button'; ha.onclick = () => { if (pKarar) pKarar(false); };
        sat.appendChild(ev); sat.appendChild(ha); q.appendChild(sat);
        q.appendChild(el('div', 'margin-top:10px;color:#fcd34d;font-size:12px', 'Ödeme tipini/taksiti değiştireceksen şimdi sayfadan değiştir, yazı güncellenir.'));
        o.appendChild(q); document.body.appendChild(o);
    }
    // Panel sol üst köşede açılır; başlığından tutup sürüklenir, yeri hatırlanır
    let pElle = null;
    function pKonumUygula() {
        if (!pPanel) return;
        pPanel.style.maxHeight = (window.innerHeight - 16) + 'px';
        const w = pPanel.offsetWidth || 250, h = pPanel.offsetHeight || 200;
        let x, y;
        if (pElle) { x = pElle.x; y = pElle.y; }
        else {
            // varsayılan: Oto Poliçe düğmesinin yanında, alt kenarı düğmeyle hizalı; ekrana sığmazsa yukarı kayar
            const t = document.getElementById('oto-pol-tab'), r = t ? t.getBoundingClientRect() : null;
            x = r ? r.right + 8 : 8;
            y = r ? r.bottom - h : 8;
        }
        x = Math.max(0, Math.min(x, window.innerWidth - Math.min(w, 120)));
        y = Math.max(8, Math.min(y, window.innerHeight - h - 8));
        pPanel.style.left = x + 'px'; pPanel.style.top = y + 'px';
    }
    function pSurukle(tutamac) {
        tutamac.style.cursor = 'move'; tutamac.title = 'Sürükleyerek taşı';
        tutamac.addEventListener('mousedown', ev => {
            if (ev.button !== 0 || ev.target.tagName === 'BUTTON') return;
            ev.preventDefault();
            const r = pPanel.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
            const mv = e => {
                const x = Math.max(0, Math.min(e.clientX - dx, window.innerWidth - 60)), y = Math.max(0, Math.min(e.clientY - dy, window.innerHeight - 40));
                pPanel.style.left = x + 'px'; pPanel.style.top = y + 'px';
            };
            const up = () => {
                document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
                { const r2 = pPanel.getBoundingClientRect(); pElle = { x: Math.round(r2.left), y: Math.round(r2.top) }; }
                pKonumUygula();
            };
            document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
        });
    }
    function pYenile() {
        pSoruKutusu();
        if (!pAcik && !PD.calis) { if (pPanel) { pPanel.remove(); pPanel = null; } return; }
        if (!document.body) return;
        if (!pPanel || !document.body.contains(pPanel)) {
            pPanel = el('div', 'position:fixed;left:8px;top:8px;z-index:2147483646;width:250px;box-sizing:border-box;overflow:auto;background:#0f172a;color:#fff;border:2px solid #f59e0b;border-radius:12px;padding:9px 11px;font:12px/1.4 "Segoe UI",Arial,sans-serif');
            pPanel.id = 'oto-pol-panel'; document.body.appendChild(pPanel);
        }
        pKonumUygula();
        const eskiKay = pPanel.scrollTop;
        const eskiMetin = (pPanel.querySelector('textarea') || {}).value;
        pPanel.textContent = '';
        const bas = el('div', 'display:flex;justify-content:space-between;align-items:center;margin-bottom:4px');
        bas.appendChild(el('div', 'font-weight:800;font-size:13px', '📄 Oto Poliçe'));
        const kp = el('button', 'border:0;background:transparent;color:#94a3b8;font:700 14px Arial;cursor:pointer;padding:0 4px', '×'); kp.type = 'button';
        kp.onclick = () => { if (PD.calis) { pAcik = false; if (pPanel) { pPanel.remove(); pPanel = null; } } else { pAcik = false; pYenile(); } };
        bas.appendChild(kp); pPanel.appendChild(bas); pSurukle(bas);
        if (!PD.calis) {
            const ta = el('textarea', 'width:100%;box-sizing:border-box;height:70px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;padding:6px;font:12px Consolas,monospace'); ta.placeholder = 'Teklif numaralarını alt alta yapıştır'; ta.value = eskiMetin || '';
            pPanel.appendChild(ta);
            const bt = el('button', 'margin-top:6px;width:100%;padding:8px;border:0;border-radius:8px;background:#f59e0b;color:#111;font:800 13px "Segoe UI",Arial,sans-serif;cursor:pointer', '▶ Başlat (onayına kadar götürür)'); bt.type = 'button';
            bt.onclick = () => pBaslat(ta.value); pPanel.appendChild(bt);
            const sf = el('button', 'margin-top:6px;width:100%;padding:6px;border:0;border-radius:8px;background:#475569;color:#fff;font:700 12px "Segoe UI",Arial,sans-serif;cursor:pointer', '🗑 Sıfırla (listeyi ve kayıtları temizle)'); sf.type = 'button';
            sf.onclick = () => { PD = { calis: false, liste: [], i: 0, sonuc: [], gunluk: [], sebep: '', basildi: '', yeni: false, sahip: TAB, odeme: '' }; pKaydet(); ta.value = ''; pYenile(); };
            pPanel.appendChild(sf);
            if (PD.sebep) pPanel.appendChild(el('div', 'margin-top:5px;color:#fcd34d', PD.sebep));
        } else {
            pPanel.appendChild(el('div', 'color:#cbd5e1', (PD.odeme === 'nakit' ? 'Nakit 1' : 'Sanal POS 1') + ' · Sıra: ' + Math.min(PD.i + 1, PD.liste.length) + ' / ' + PD.liste.length + (PD.liste[PD.i] ? ' · ' + PD.liste[PD.i] : '')));
            const son = (PD.gunluk || [])[PD.gunluk.length - 1] || '';
            pPanel.appendChild(el('div', 'margin:6px 0 2px;padding:7px 8px;border-radius:8px;background:#1e293b;color:#fde68a;font-weight:700', '▶ ' + (son.replace(/^\d\d:\d\d:\d\d\s+/, '') || 'Başlıyor…')));
            const db = el('button', 'margin:6px 0;width:100%;padding:7px;border:0;border-radius:8px;background:#b91c1c;color:#fff;font:800 12px "Segoe UI",Arial,sans-serif;cursor:pointer', '■ Durdur'); db.type = 'button'; db.onclick = pDurdur; pPanel.appendChild(db);
        }
        pSoruKutusu();
        if ((PD.gunluk || []).length) { const lg = el('div', 'margin-top:6px;color:#94a3b8;font-size:11px;white-space:pre-wrap'); lg.textContent = PD.gunluk.slice(-10).join('\n'); pPanel.appendChild(lg); }
        if ((PD.sonuc || []).length) {
            pPanel.appendChild(el('div', 'margin-top:6px;font-weight:700', 'Sonuçlar (yeni üstte)'));
            PD.sonuc.slice().reverse().forEach(r => pPanel.appendChild(el('div', 'padding:3px 0;border-top:1px solid #1e293b;color:' + (r.durum === 'POLİÇELENDİR BASILDI' ? '#86efac' : '#fca5a5'), r.no + ' · ' + r.durum + (r.ac ? ' · ' + r.ac : ''))));
        }
        pKonumUygula();   // içerik kurulduktan sonra boyuna göre yeniden yerleştir
        pPanel.scrollTop = eskiKay;
    }
    setInterval(() => { const e = document.getElementById('oto-pol-odeme'); if (e && pSoruNo) e.textContent = pOdeme(); }, 500);

    // ---------- panel ----------
    let P = null, tab = null, acik = false, gizli = false;
    function el(tag, css, txt) { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; }
    function tabKur() {
        pTabKur();
        if (tab && document.body.contains(tab)) return;
        tab = el('button', 'position:fixed;left:0;bottom:90px;z-index:2147483645;padding:5px 8px;border:0;border-radius:0 8px 8px 0;background:#0f766e;color:#fff;font:700 11px "Segoe UI",Arial,sans-serif;cursor:pointer;opacity:.85', '📋 Oto Teklif');
        tab.type = 'button'; tab.id = 'oto-teklif-tab';
        tab.onclick = () => { acik = !acik; gizli = false; panelYenile(); };
        document.body.appendChild(tab);
    }
    // Oto Poliçe sekmesi: 😉 düğmesinin biraz altında, kenarda
    function pTabKur() {
        if (!document.body) return;
        let t = document.getElementById('oto-pol-tab');
        if (!t) {
            t = el('button', 'position:fixed;left:0;top:calc(60% + 105px);z-index:2147483645;padding:5px 8px;border:0;border-radius:0 8px 8px 0;background:#d97706;color:#fff;font:700 11px "Segoe UI",Arial,sans-serif;cursor:pointer;opacity:.9', '📄 Oto Poliçe');
            t.type = 'button'; t.id = 'oto-pol-tab';
            t.onclick = () => { pAcik = !pAcik; pYenile(); };
            document.body.appendChild(t);
        }
    }
    function panelYenile() {
        tabKur();
        if (gizli || (!acik && !(D.calis))) { if (P) { P.remove(); P = null; } return; }
        if (!P || !document.body.contains(P)) {
            P = el('div', 'position:fixed;left:10px;bottom:125px;z-index:2147483646;width:285px;max-height:62vh;overflow:auto;background:#0f172a;color:#fff;border:2px solid #2dd4bf;border-radius:12px;padding:9px 11px;font:12px/1.4 "Segoe UI",Arial,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.5)');
            P.id = 'oto-teklif-panel'; document.body.appendChild(P);
        }
        const eskiKay = P.scrollTop;
        P.textContent = '';
        const bas = el('div', 'display:flex;justify-content:space-between;align-items:center;margin-bottom:4px');
        bas.appendChild(el('div', 'font-weight:800;font-size:13px', '📋 Oto Teklif'));
        const kp = el('button', 'border:0;background:transparent;color:#94a3b8;font:700 14px Arial;cursor:pointer;padding:0 4px', '–'); kp.type = 'button'; kp.title = 'Küçült (çalışmayı durdurmaz)';
        kp.onclick = () => { acik = false; gizli = true; if (P) { P.remove(); P = null; } }; bas.appendChild(kp);
        P.appendChild(bas);
        const calisiyor = !!D.calis;
        const kSat = el('div', 'margin:2px 0 6px;display:flex;gap:5px;align-items:center;flex-wrap:wrap;color:#cbd5e1;font-size:11px');
        kSat.appendChild(el('span', 'flex:1;min-width:120px', kh ? ('📁 Teklifler: ' + kh.name + (kIzin ? '' : ' (izin istenecek)')) : '📁 Klasör seçilmedi (normal indirme ayarı kullanılır)'));
        if (!calisiyor) {
            const kb = el('button', 'padding:4px 7px;border:0;border-radius:7px;background:#0ea5e9;color:#fff;font:700 11px "Segoe UI",Arial,sans-serif;cursor:pointer', kh ? 'Değiştir' : 'Klasör seç');
            kb.type = 'button'; kb.id = 'oto-teklif-klasor'; kb.onclick = klasorSec; kSat.appendChild(kb);
            if (kh) { const kk = el('button', 'padding:4px 7px;border:0;border-radius:7px;background:#475569;color:#fff;font:700 11px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Kaldır'); kk.type = 'button'; kk.onclick = klasorKaldir; kSat.appendChild(kk); }
        }
        P.appendChild(kSat);
        if (!(D.calis && D.sahip === TAB && !devredildi)) {   // çalıştıran sekmede gerekmez
            const yOn = (() => { try { return sessionStorage.getItem('otoYedek') === '1'; } catch (e) { return false; } })();
            const yb = el('button', 'margin:0 0 6px;padding:4px 7px;border:0;border-radius:7px;width:100%;background:' + (yOn ? '#7c3aed' : '#475569') + ';color:#fff;font:700 11px "Segoe UI",Arial,sans-serif;cursor:pointer', yOn ? '👁 Yedek sekme: AÇIK (kapatmak için bas)' : '👁 Bu sekmeyi yedek yap');
            yb.type = 'button'; yb.id = 'oto-teklif-yedek';
            yb.onclick = () => { try { sessionStorage.setItem('otoYedek', yOn ? '0' : '1'); } catch (e) { /* geç */ } panelYenile(); };
            P.appendChild(yb);
            if (yOn) P.appendChild(el('div', 'color:#c4b5fd;font-size:10.5px;margin:-3px 0 6px', 'Çalışan sekme ' + Math.round(YEDEK_ESIK / 1000) + ' sn yanıt vermezse bu sekme devralır; takılan numarayı baştan yapıp sıradakilerle devam eder.'));
        }
        if (kMesaj) P.appendChild(el('div', 'color:#fbbf24;font-size:12px;margin-bottom:6px', kMesaj));
        if (!calisiyor) {
            const ta = el('textarea', 'width:100%;box-sizing:border-box;height:52px;border-radius:7px;border:1px solid #334155;background:#1e293b;color:#fff;padding:4px 6px;font:600 12px Consolas,monospace');
            ta.placeholder = 'Poliçe numaralarını yapıştır (her satıra bir tane)'; ta.id = 'oto-teklif-liste';
            P.appendChild(ta);
            const sat = el('div', 'display:flex;gap:5px;margin-top:6px');
            const b = el('button', 'flex:1;padding:6px 4px;border:0;border-radius:8px;background:#16a34a;color:#fff;font:700 12px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Başlat');
            b.type = 'button'; b.id = 'oto-teklif-basla';
            b.onclick = async () => {
                if (kh) await Promise.race([klasorIzin(true), new Promise(r => setTimeout(r, 8000))]);   // izin sorusu tıklama anında çıksın; 8 sn cevap gelmezse beklemeden başla
                const l = Array.from(new Set((ta.value.match(/\d{6,}/g) || [])));
                if (!l.length) { ta.style.borderColor = '#ef4444'; return; }
                gizli = false; devredildi = false; D = { liste: l, i: 0, sonuc: [], calis: true, deneme: 0, sahip: TAB }; kaydet(); beatYaz(); panelYenile(); dongu();
            };
            sat.appendChild(b);
            if (D.sonuc.length) {
                const k = el('button', 'flex:1;padding:6px 4px;border:0;border-radius:8px;background:#2563eb;color:#fff;font:700 11px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Kopyala');
                k.type = 'button';
                k.onclick = () => {
                    const m = D.sonuc.map(s => [s.ad, s.no, s.durum + ' – ' + (s.ac || '')].join('\t')).join('\n');
                    const bitti = () => { k.textContent = '✔ Kopyalandı'; setTimeout(() => { k.textContent = 'Kopyala'; }, 1800); };
                    (navigator.clipboard ? navigator.clipboard.writeText(m) : Promise.reject()).then(bitti).catch(() => { const t = el('textarea'); t.value = m; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e) { /* geç */ } t.remove(); bitti(); });
                };
                sat.appendChild(k);
                const xb = el('button', 'flex:1;padding:6px 4px;border:0;border-radius:8px;background:#7c3aed;color:#fff;font:700 11px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Excel indir');
                xb.type = 'button'; xb.id = 'oto-teklif-excel'; xb.onclick = excelIndir; sat.appendChild(xb);
            }
            P.appendChild(sat);
            if (D.sonuc.length || (D.gunluk && D.gunluk.length) || D.sebep) {
                const tm = el('button', 'margin-top:5px;padding:4px 8px;border:0;border-radius:7px;background:#475569;color:#fff;font:700 11px "Segoe UI",Arial,sans-serif;cursor:pointer;width:100%', '🗑 Temizle (günlük + sonuçlar)');
                tm.type = 'button'; tm.id = 'oto-teklif-temizle';
                tm.onclick = () => { D = { liste: [], i: 0, sonuc: [], calis: false, deneme: 0 }; kaydet(); panelYenile(); };
                P.appendChild(tm);
            }
        } else {
            P.appendChild(el('div', 'color:#5eead4;font-weight:700', 'Çalışıyor: ' + Math.min(D.i + 1, D.liste.length) + ' / ' + D.liste.length + ' → ' + D.liste[D.i]));
            const d = el('button', 'margin-top:6px;padding:6px;width:100%;border:0;border-radius:8px;background:#dc2626;color:#fff;font:700 12px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Durdur');
            d.type = 'button'; d.id = 'oto-teklif-durdur';
            d.onclick = () => { D.calis = false; D.sebep = 'Durdurdun.'; kaydet(); panelYenile(); };
            P.appendChild(d);
        }
        if (D.gunluk && D.gunluk.length) {
            const g = el('div', 'margin-top:8px;max-height:84px;overflow:auto;background:#020617;border:1px solid #1e293b;border-radius:7px;padding:4px 6px;font:10.5px/1.4 Consolas,monospace;color:#cbd5e1');
            g.id = 'oto-teklif-gunluk';
            D.gunluk.slice(-8).forEach(x => g.appendChild(el('div', '', x)));
            P.appendChild(g); g.scrollTop = g.scrollHeight;
        }
        if (!calisiyor && D.sebep) P.appendChild(el('div', 'margin-top:8px;color:#fbbf24;font-weight:700', D.sebep));
        if (D.sonuc.length) {
            const t = el('div', 'margin-top:6px;border-top:1px solid #334155;padding-top:4px;max-height:90px;overflow:auto;font-size:11px');
            D.sonuc.slice().reverse().forEach(s => {   // en yeni sonuç en üstte
                const ok = s.durum === 'TEKLİF OLDU', uy = s.durum === 'HATA';
                t.appendChild(el('div', 'padding:2px 0;color:' + (ok ? '#86efac' : uy ? '#fcd34d' : '#fca5a5'), (ok ? '✔ ' : uy ? '⚠ ' : '✖ ') + s.no + ' · ' + s.ad + ' · ' + s.durum + ' – ' + (s.ac || '')));
            });
            P.appendChild(t);
        }
        P.appendChild(el('div', 'margin-top:5px;color:#64748b;font-size:10px', 'Poliçe kesmez, ödeme onaylamaz.'));
        P.scrollTop = eskiKay;
    }

    // ---------- yedek sekme (takılan sekmenin yerine geçer) ----------
    function yedekKontrol() {
        try {
            if (sessionStorage.getItem('otoYedek') !== '1') return;
            if (D.calis && D.sahip === TAB && !devredildi) return;   // zaten çalıştıran sekme
            if (kosuyor) return;
            const st = oku(); if (!st) return;
            const b = beatOku();
            if (st.calis && st.sahip && st.sahip !== TAB && b && Date.now() - b.t > YEDEK_ESIK) {
                const sn = Math.round((Date.now() - b.t) / 1000), no = st.liste[st.i];
                st.sahip = TAB; st.faz = null; st.deneme = 0; st.tekNo = '';
                (st.gunluk = st.gunluk || []).push('⚠ Diğer sekme ' + sn + ' sn yanıt vermedi → bu sekme devraldı, ' + no + ' baştan yapılacak');
                D = st; devredildi = false;
                try { sessionStorage.setItem('otoYedek', '0'); } catch (e) { /* geç */ }
                yaz(D, true); beatYaz(); acik = true; panelYenile();
                location.href = location.origin + HOME_URL;
                return;
            }
            if (JSON.stringify(st) !== JSON.stringify(D)) { D = st; acik = true; panelYenile(); }
        } catch (e) { /* geç */ }
    }

    // ---------- açılış ----------
    function basla() {
        if (!document.body) { setTimeout(basla, 200); return; }
        tabKur(); klasorYukle();
        const b = beatOku();
        const son = Math.max(D.ts || 0, (b && b.t) || 0);
        const taze = D.calis && Date.now() - son < 3 * 60 * 1000;
        if (D.calis && !taze) { D.calis = false; D.sebep = 'Yarıda kalmıştı, durdu.'; kaydet(); }
        // çalışma sırasında: kalp atışı (donan sekme atamaz), başka sekme devralırsa dur
        setInterval(() => {
            try {
                if (D.calis && D.sahip === TAB && !devredildi) {
                    beatYaz();
                    const st = oku();
                    if (st && st.sahip && st.sahip !== TAB) devret();
                    else if (st && st.sahip === TAB && !st.calis) { D.calis = false; panelYenile(); }   // başka sekmeden Durdur'a basıldı
                }
            } catch (e) { /* geç */ }
        }, 3000);
        window.addEventListener('storage', e => {
            if (e.key !== KEY || !(D.sahip === TAB) || devredildi) return;
            try { const st = JSON.parse(e.newValue); if (st && st.sahip && st.sahip !== TAB) devret(); } catch (x) { /* geç */ }
        });
        setInterval(yedekKontrol, 5000);
        if (PD.calis) {   // Oto Poliçe yarıda kaldıysa: taze ise kaldığı yerden, eskiyse dur
            if (Date.now() - (PD.ts || 0) < 3 * 60 * 1000 && !D.calis) { pAcik = true; pYenile(); pDongu(); }
            else { PD.calis = false; PD.sebep = 'Yarıda kalmıştı, durdu.'; pKaydet(); }
        }
        if (D.calis && D.sahip && D.sahip !== TAB) { acik = true; panelYenile(); return; }   // başka sekme çalıştırıyor: bu sekme karışmaz
        if (D.calis) { D.sahip = TAB; kaydet(); beatYaz(); acik = true; panelYenile(); dongu(); } else panelYenile();
    }
    basla();
})();
