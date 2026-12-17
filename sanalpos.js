// ==UserScript==
// @name         Sanal POS: 3D'siz seç + Kart Ekle
// @version      1.0
// @description  ssoasos Ödemeler (Sanal POS) ekranında "3D'siz Tahsilat" kutusunu seçer, sonra "Kart Ekle" düğmesine basar. Ödemeyi ONAYLAMAZ, poliçeyi KESMEZ.
// @match        https://ssoasos.anadolusigorta.com.tr/*
// @run-at       document_idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';
    if (window.__sanalPosKurulu) return;
    window.__sanalPosKurulu = 1;

    const AKTIF = true;      // false yaparsan hiçbir şey yapmaz
    const SURE = 2000;       // ekrandaki yazının görünme süresi (ms)
    const SAYFA = /afsExternalPayment\.do/i;

    const bekle = ms => new Promise(r => setTimeout(r, ms));
    const fold = s => String(s || '').replace(/[İIı]/g, 'i').toLowerCase().replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();

    function ustBelge() { try { return window.top.document; } catch (e) { return document; } }

    // Ekranın ortasında koyu kutuda yazı
    function mesaj(yazi) {
        try {
            const d = ustBelge();
            let m = d.getElementById('sp-mesaj');
            if (!m) {
                m = d.createElement('div'); m.id = 'sp-mesaj';
                m.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483647;background:#0f172a;color:#fff;font:800 22px/1.35 "Segoe UI",Arial,sans-serif;padding:22px 34px;border-radius:16px;border:2px solid #2dd4bf;box-shadow:0 14px 44px rgba(0,0,0,.5);text-align:center;max-width:86vw;pointer-events:none;';
                (d.body || d.documentElement).appendChild(m);
            }
            m.textContent = yazi; m.style.display = 'block';
            clearTimeout(m.__z); m.__z = setTimeout(() => { m.style.display = 'none'; }, SURE);
        } catch (e) { /* sessizce geç */ }
    }

    // Aynı siteden olan tüm çerçevelerin belgelerini topla
    function belgeler(win, out, derin) {
        try {
            if (!win || derin > 6) return;
            out.push(win.document);
            for (let i = 0; i < win.frames.length; i++) belgeler(win.frames[i], out, derin + 1);
        } catch (e) { /* başka siteden çerçeve: atla */ }
    }

    function hedefBul() {
        const l = []; belgeler(window.top, l, 0);
        for (const d of l) {
            try {
                if (!SAYFA.test(d.location.href)) continue;
                const btn = d.getElementById('addAfsNewCreditCard');
                if (!btn) continue;
                let cb = null, lbl = null;
                d.querySelectorAll('.checkbox-container').forEach(c => {
                    const t = fold(c.textContent);
                    if (!cb && /^3d ?siz tahsilat$/.test(t)) { cb = c.querySelector('input[type=checkbox]'); lbl = c.querySelector('label'); }
                });
                if (cb) return { d, btn, cb, lbl };
            } catch (e) { /* sessizce geç */ }
        }
        return null;
    }

    // Aynı işlem (alt oturum) için yalnız bir kere çalış: Kart Ekle sayfayı yeniler, tekrar tekrar basmasın
    function anahtar(d) {
        try { const i = d.querySelector('input[name="com.idit.web.subSessionId"]'); if (i && i.value) return String(i.value); } catch (e) { /* yedek */ }
        return 'tek';
    }
    function yapildiMi(k) { try { const o = JSON.parse(window.top.sessionStorage.getItem('sanalpos_yapildi') || '{}'); const t = o[k]; return !!t && (k !== 'tek' || Date.now() - t < 180000); } catch (e) { return false; } }
    function yapildiYaz(k) { try { const o = JSON.parse(window.top.sessionStorage.getItem('sanalpos_yapildi') || '{}'); o[k] = Date.now(); const ks = Object.keys(o); if (ks.length > 30) delete o[ks[0]]; window.top.sessionStorage.setItem('sanalpos_yapildi', JSON.stringify(o)); } catch (e) { /* sessizce geç */ } }

    let calisiyor = false;
    async function akis(h) {
        const k = anahtar(h.d);
        yapildiYaz(k);   // önce işaretle: yarıda kalsa bile sayfa yenilenince döngüye girmesin
        // 1) 3D'siz Tahsilat
        if (!h.cb.checked) {
            mesaj("3D'siz tahsilatı seçiyorum");
            await bekle(SURE);
            try { h.cb.click(); } catch (e) { /* aşağıda dene */ }
            await bekle(400);
            if (!h.cb.checked && h.lbl) { try { h.lbl.click(); } catch (e) { /* sessizce geç */ } }
            for (let i = 0; i < 10 && !h.cb.checked; i++) await bekle(300);
            if (!h.cb.checked) return;   // seçilemediyse Kart Ekle'ye BASMA
        }
        // 2) Kart Ekle
        for (let i = 0; i < 10 && h.btn.getAttribute('disabled') && h.btn.getAttribute('disabled') !== 'false'; i++) await bekle(300);
        mesaj("Kart Ekle'ye bastım. Kartı ekle ve poliçeyi kes, bye \uD83D\uDC4B");
        await bekle(300);
        try { h.btn.click(); } catch (e) { /* sessizce geç */ }
    }

    if (!AKTIF) return;
    let deneme = 0;
    const t = setInterval(() => {
        if (calisiyor) return;
        if (++deneme > 400) { clearInterval(t); return; }   // ~4 dk sonra vazgeç
        try {
            const h = hedefBul();
            if (!h) return;
            if (yapildiMi(anahtar(h.d))) return;
            calisiyor = true;
            akis(h).catch(() => { }).then(() => { calisiyor = false; });
        } catch (e) { /* sessizce geç */ }
    }, 600);
})();
