// ==UserScript==
// @name         Sanal POS: 3D'siz seç + Kart Ekle
// @version      1.5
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
    function mesaj(yazi, ms) {
        try {
            const d = ustBelge();
            let m = d.getElementById('sp-mesaj');
            if (!m) {
                m = d.createElement('div'); m.id = 'sp-mesaj';
                m.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483647;background:#0f172a;color:#fff;font:800 22px/1.35 "Segoe UI",Arial,sans-serif;padding:22px 34px;border-radius:16px;border:2px solid #2dd4bf;box-shadow:0 14px 44px rgba(0,0,0,.5);text-align:center;max-width:86vw;pointer-events:none;';
                (d.body || d.documentElement).appendChild(m);
            }
            m.textContent = yazi; m.style.display = 'block';
            clearTimeout(m.__z); m.__z = setTimeout(() => { m.style.display = 'none'; }, ms || SURE);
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

    // Kutunun görünüşünün "parmak izi": gerçekten işaretlenince değişir (sadece girdinin içi değişip arayüz değişmezse değişmez)
    function imza(lab) {
        try {
            const w = lab.ownerDocument.defaultView;
            const g = e => { const c = w.getComputedStyle(lab, e); return [c.backgroundColor, c.backgroundImage, c.backgroundPosition, c.borderColor, c.color, c.content, c.width, c.height, c.opacity].join('|'); };
            const ust = lab.parentElement;
            return [g(null), g('::before'), g('::after'), lab.title, lab.className, ust ? ust.className : '', ust ? ust.innerHTML.length : 0].join('#');
        } catch (e) { return ''; }
    }

    // Gerçek fare gibi: üstüne gel, bas, bırak, tıkla (sayfa sadece "click" değil basma/bırakma olaylarını da bekliyor olabilir)
    function gercekTik(el) {
        const d = el.ownerDocument, w = d.defaultView;
        try { el.scrollIntoView({ block: 'center' }); } catch (e) { /* sessizce geç */ }
        const r = el.getBoundingClientRect();
        const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
        const o = { bubbles: true, cancelable: true, composed: true, view: w, clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: 1, detail: 1 };
        const at = (T, t, ex) => { try { el.dispatchEvent(new T(t, Object.assign({}, o, ex || {}))); } catch (e) { /* sessizce geç */ } };
        const P = w.PointerEvent, M = w.MouseEvent;
        at(M, 'mouseover', { buttons: 0 }); at(M, 'mousemove', { buttons: 0 });
        if (P) at(P, 'pointerdown', { pointerId: 1, pointerType: 'mouse', isPrimary: true });
        at(M, 'mousedown');
        try { el.focus && el.focus(); } catch (e) { /* sessizce geç */ }
        if (P) at(P, 'pointerup', { pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 });
        at(M, 'mouseup', { buttons: 0 });
        at(M, 'click', { buttons: 0 });
    }

    const KUTU_ID = 'IDITForm@afsPaymentRulesVO@isNot3DPayment';   // 3D'siz Tahsilat kutusunun gerçek adı (sayfadan yakalandı)

    function hedefBul() {
        const l = []; belgeler(window, l, 0);
        try { if (window.top !== window) belgeler(window.top, l, 0); } catch (e) { /* üst sayfa başka siteden */ }
        const tek = Array.from(new Set(l));
        let sayfaVar = false;
        for (const d of tek) {
            try {
                if (!SAYFA.test(d.location.href)) continue;
                const btn = d.getElementById('addAfsNewCreditCard');
                if (!btn) continue;
                sayfaVar = true;
                // 1) kutuyu gerçek adıyla bul: etiket (küçük 20x14 kutu) + girdi
                const lab = d.querySelector('label[for="' + KUTU_ID + '"]');
                const inp = d.getElementById(KUTU_ID) || d.querySelector('[name="' + KUTU_ID + '"]');
                let c = (lab && lab.parentElement) || (inp && inp.parentElement) || null;
                // 2) bulunamazsa yazısına göre ara
                if (!lab && !inp) {
                    d.querySelectorAll('.checkbox-container').forEach(x => { if (!c && /^3d ?siz tahsilat$/.test(fold(x.textContent))) c = x; });
                    if (!c) continue;
                }
                const cb = (inp && /^(checkbox|radio)$/i.test(inp.type)) ? inp : (c && c.querySelector('input[type=checkbox]'));
                const hid = (inp && !cb) ? inp : null;
                const ilk = lab ? imza(lab) : '';
                // Etiket varsa karar etiketin görünüşüne/başlığına göre; yoksa girdiye göre
                const secili = lab
                    ? () => /^true$/i.test(lab.title || '') || imza(lab) !== ilk
                    : () => cb ? cb.checked : (hid ? /^true$/i.test(String(hid.value)) : false);
                const yontemler = lab
                    ? [() => gercekTik(lab), () => lab.click(), () => { if (cb) gercekTik(cb); }]
                    : [() => { if (cb) { gercekTik(cb); } }, () => { if (cb) cb.click(); }, () => { if (c) gercekTik(c); }];
                return { d, btn, c, cb, hid, lab, secili, yontemler, sayfaVar: true };
            } catch (e) { /* sessizce geç */ }
        }
        return sayfaVar ? { sayfaVar: true } : null;
    }

    // Aynı işlem (alt oturum) için yalnız bir kere çalış: Kart Ekle sayfayı yeniler, tekrar tekrar basmasın
    function anahtar(d) {
        try { const m = /subSessionId=(-?\d+)/.exec(d.location.href); if (m) return m[1]; } catch (e) { /* aşağıdaki yedek */ }
        try { const i = d.querySelector('input[name="com.idit.web.subSessionId"]'); if (i && i.value) return String(i.value); } catch (e) { /* yedek */ }
        return 'tek';
    }
    function yapildiMi(k) { try { const o = JSON.parse(window.top.sessionStorage.getItem('sanalpos_yapildi') || '{}'); const t = o[k]; return !!t && (k !== 'tek' || Date.now() - t < 180000); } catch (e) { return false; } }
    function yapildiYaz(k) { try { const o = JSON.parse(window.top.sessionStorage.getItem('sanalpos_yapildi') || '{}'); o[k] = Date.now(); const ks = Object.keys(o); if (ks.length > 30) delete o[ks[0]]; window.top.sessionStorage.setItem('sanalpos_yapildi', JSON.stringify(o)); } catch (e) { /* sessizce geç */ } }

    let calisiyor = false;
    async function akis(h) {
        const k = anahtar(h.d);
        yapildiYaz(k);   // önce işaretle: yarıda kalsa bile sayfa yenilenince döngüye girmesin
        let btn = h.btn;
        // 1) 3D'siz Tahsilat
        if (!h.secili()) {
            mesaj("3D'siz tahsilatı seçiyorum");
            await bekle(SURE);
            for (const yap of h.yontemler) {
                if (h.secili()) break;
                try { yap(); } catch (e) { /* sıradaki yöntemi dene */ }
                for (let i = 0; i < 8 && !h.secili(); i++) await bekle(250);   // sayfa kutuyu güncelleyene kadar bekle (en çok 2 sn)
            }
            await bekle(300);
            if (!h.secili()) {
                // Seçemedi: kullanıcı kendi işaretlesin, işaretleyince Kart Ekle'ye biz basarız (en çok 2 dk bekle)
                mesaj("İşaretleyemedim. Sen işaretle, ben Kart Ekle'ye basarım", 5000);
                let tamam = false, elle = false;
                // Kullanıcının GERÇEK fare tıklamasını (isTrusted) ayrıca dinle: sayfa görünüşü değişmese bile yakalar
                const dinle = e => {
                    try {
                        if (!e.isTrusted || !e.target || !e.target.closest) return;
                        const k2 = e.target.closest('.checkbox-container');
                        if (e.target.closest('label[for="' + KUTU_ID + '"]') || (k2 && /3d ?siz tahsilat/.test(fold(k2.textContent)))) elle = true;
                    } catch (er) { /* sessizce geç */ }
                };
                try { h.d.addEventListener('mouseup', dinle, true); h.d.addEventListener('click', dinle, true); } catch (er) { /* sessizce geç */ }
                for (let i = 0; i < 240 && !tamam; i++) {
                    await bekle(500);
                    if (elle) { tamam = true; await bekle(700); const y = hedefBul(); if (y && y.btn) btn = y.btn; break; }
                    if (h.secili()) { tamam = true; break; }
                    const x = hedefBul();   // sayfa kutuyu yeniden çizmiş olabilir: taze bak
                    if (x && x.lab && /^true$/i.test(x.lab.title || '')) { tamam = true; if (x.btn) btn = x.btn; }
                    else if (x && x.btn) btn = x.btn;
                }
                try { h.d.removeEventListener('mouseup', dinle, true); h.d.removeEventListener('click', dinle, true); } catch (er) { /* sessizce geç */ }
                if (!tamam) return;   // işaretlenmedi: Kart Ekle'ye BASMA
                await bekle(600);
            }
        }
        // 2) Kart Ekle
        for (let i = 0; i < 10 && btn.getAttribute('disabled') && btn.getAttribute('disabled') !== 'false'; i++) await bekle(300);
        mesaj("Kart Ekle'ye bastım. Kartı ekle ve poliçeyi kes, bye \uD83D\uDC4B");
        await bekle(300);
        try { btn.click(); } catch (e) { /* sessizce geç */ }
    }

    if (!AKTIF) return;
    let deneme = 0, gorulen = 0, uyarildi = false;
    const t = setInterval(() => {
        if (calisiyor) return;
        ++deneme;
        try {
            const h = hedefBul();
            if (!h) return;
            if (!h.c) {   // sayfa var ama kutu bulunamadı: 8 sn sonra ekranda söyle (bir kere)
                gorulen++;
                if (gorulen > 10 && !uyarildi) { uyarildi = true; mesaj("Sanal POS: 3D'siz kutusunu bulamadım"); }
                return;
            }
            if (yapildiMi(anahtar(h.d))) return;
            calisiyor = true;
            akis(h).catch(() => { }).then(() => { calisiyor = false; });
        } catch (e) { /* sessizce geç */ }
    }, 800);
})();
