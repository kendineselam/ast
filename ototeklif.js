// ==UserScript==
// @name         Astra Oto Teklif (numara listesiyle)
// @version      1.0
// @description  Poliçe numaralarını yapıştırırsın; her biri için yenileme, İLERİ, Seç, SBM OTO, İLERİ x3, Sanal POS ve TEKLİF KAYIT adımlarını sırayla yapar. Poliçeyi kesmez, ödeme onaylamaz.
// @match        https://astra.anadolusigorta.com.tr/*
// @run-at       document_idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';
    if (window.__otoTeklif) return;
    window.__otoTeklif = 1;

    const CREATE_RE = /\/WebInsurance\.Live\/Production\/Create/i;
    const CREATE_URL = '/WebInsurance.Live/Production/Create';
    const KEY = 'otoTeklifDurum';
    const ADIM_MAX = 60000;      // bir adım en çok bu kadar beklenir
    const bekle = ms => new Promise(r => setTimeout(r, ms));
    const jq = () => window.jQuery || window.$;
    const gorunur = e => !!(e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length));

    // ---------- kayıt (sekme kapansa da kalsın) ----------
    function oku() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } }
    function yaz(d) { try { d.ts = Date.now(); localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* sessizce geç */ } return d; }
    let D = oku() || { liste: [], i: 0, sonuc: [], calis: false, deneme: 0 };
    const kaydet = () => yaz(D);

    // ---------- yardımcılar ----------
    async function bul(sel, ms, ok) {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) {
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
            if (!D.calis) throw new Error('durduruldu');
            if (Date.now() - t0 > ADIM_MAX) throw new Error('"İşleminiz yapılıyor" kapanmadı');
            await bekle(200);
        }
        await jqBosta(300, 10000);
    }
    async function tikla(sel, ms, ok) {
        const e = await bul(sel, ms || 20000, x => gorunur(x) && !x.disabled && (!ok || ok(x)));
        e.click(); return e;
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

    // ---------- tek numara için akış ----------
    async function birNumara(no) {
        // 1) numara + yenileme
        const g = await bul('#inputPolicyNo', 30000, gorunur);
        degerYaz(g, no);
        await bekle(300);
        const yen = await bul('a[onclick*="ClickedRenewal"]', 10000, gorunur);
        yen.click();
        await bekle(5000);                      // sen 5-10 sn dedin
        await islemBitsin();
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
        // 3) İLERİ
        await tikla('#mainInfoPolicySubmitBtn', 20000);
        await islemBitsin();
        // 4) açılan pencerede Seç (varsa). "Yok"a ASLA basılmaz.
        const secBul = () => {
            const l = Array.from(document.querySelectorAll('button[onclick*="CreatePolicyYenileme.Actions.Update"]')).filter(b => gorunur(b) && /^\s*Seç\s*$/i.test(b.textContent));
            return l.find(b => (b.getAttribute('onclick') || '').indexOf("'" + no + "'") > -1) || l[0] || null;
        };
        const tm = Date.now();
        while (Date.now() - tm < 15000 && !secBul() && !(document.getElementById('astra-sbm-oto') && gorunur(document.getElementById('astra-sbm-oto')))) await bekle(250);
        const sec = secBul();
        if (sec) { sec.click(); await islemBitsin(); }
        // 5) SBM OTO
        await tikla('#astra-sbm-oto', 30000);
        await islemBitsin();
        await bekle(2000);                      // kutu dolsun
        // 6) üç İLERİ
        await tikla('#policyBenefitSubmitBtn', 30000);
        await islemBitsin();
        await tikla('#policyBenefitTeminatSubmitBtn', 30000);
        await islemBitsin();
        await tikla('#policyBenefitDetailSubmitBtn', 30000);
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
        // 8) TEKLİF KAYIT
        await tikla('#btn_TeklifKayit', 30000);
        await islemBitsin();
        await bekle(1500);
        return { ad, not: bildirimMetni() };
    }

    // ---------- döngü ----------
    let kosuyor = false;
    async function dongu() {
        if (kosuyor) return; kosuyor = true;
        try {
            while (D.calis && D.i < D.liste.length) {
                if (!CREATE_RE.test(location.pathname)) { kaydet(); location.href = CREATE_URL; return; }
                const no = D.liste[D.i];
                D.deneme = (D.deneme || 0) + 1; kaydet(); panelYenile();
                let s;
                if (D.deneme > 2) s = { no, ad: no, durum: 'HATA: sayfa sürekli yenilendi' };
                else {
                    try { const r = await birNumara(no); s = { no, ad: r.ad, durum: 'KAYDEDİLDİ', not: r.not }; }
                    catch (e) {
                        if (!D.calis) { s = null; break; }
                        s = { no, ad: no, durum: 'HATA: ' + (e && e.message || e) };
                    }
                }
                if (!s) break;
                D.sonuc.push(s); D.i++; D.deneme = 0;
                const art = D.sonuc.slice(-3).every(x => /^HATA/.test(x.durum)) && D.sonuc.length >= 3;
                if (art) { D.calis = false; D.sebep = 'Üst üste 3 hata, durdum.'; }
                kaydet(); panelYenile();
                if (D.calis && D.i < D.liste.length) { await bekle(1000); location.href = CREATE_URL; return; }
            }
            if (D.calis && D.i >= D.liste.length) { D.calis = false; D.sebep = 'Bitti.'; kaydet(); }
        } finally { kosuyor = false; panelYenile(); }
    }

    // ---------- panel ----------
    let P = null, tab = null, acik = false;
    function el(tag, css, txt) { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; }
    function tabKur() {
        if (tab && document.body.contains(tab)) return;
        tab = el('button', 'position:fixed;left:0;bottom:90px;z-index:2147483645;padding:8px 10px;border:0;border-radius:0 10px 10px 0;background:#0f766e;color:#fff;font:700 12px "Segoe UI",Arial,sans-serif;cursor:pointer;opacity:.85', '📋 Oto Teklif');
        tab.type = 'button'; tab.id = 'oto-teklif-tab';
        tab.onclick = () => { acik = !acik; panelYenile(); };
        document.body.appendChild(tab);
    }
    function panelYenile() {
        tabKur();
        if (!acik && !(D.calis)) { if (P) { P.remove(); P = null; } return; }
        if (!P || !document.body.contains(P)) {
            P = el('div', 'position:fixed;left:12px;bottom:130px;z-index:2147483646;width:380px;max-height:70vh;overflow:auto;background:#0f172a;color:#fff;border:2px solid #2dd4bf;border-radius:14px;padding:12px 14px;font:13px/1.45 "Segoe UI",Arial,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.5)');
            P.id = 'oto-teklif-panel'; document.body.appendChild(P);
        }
        P.textContent = '';
        P.appendChild(el('div', 'font-weight:800;font-size:15px;margin-bottom:6px', '📋 Oto Teklif'));
        const calisiyor = !!D.calis;
        if (!calisiyor) {
            const ta = el('textarea', 'width:100%;box-sizing:border-box;height:90px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;padding:6px 8px;font:600 13px Consolas,monospace');
            ta.placeholder = 'Poliçe numaralarını yapıştır (her satıra bir tane)'; ta.id = 'oto-teklif-liste';
            P.appendChild(ta);
            const sat = el('div', 'display:flex;gap:8px;margin-top:8px');
            const b = el('button', 'flex:1;padding:9px;border:0;border-radius:9px;background:#16a34a;color:#fff;font:700 13px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Başlat');
            b.type = 'button'; b.id = 'oto-teklif-basla';
            b.onclick = () => {
                const l = Array.from(new Set((ta.value.match(/\d{6,}/g) || [])));
                if (!l.length) { ta.style.borderColor = '#ef4444'; return; }
                D = { liste: l, i: 0, sonuc: [], calis: true, deneme: 0 }; kaydet(); panelYenile(); dongu();
            };
            sat.appendChild(b);
            if (D.sonuc.length) {
                const k = el('button', 'flex:1;padding:9px;border:0;border-radius:9px;background:#2563eb;color:#fff;font:700 13px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Sonucu kopyala');
                k.type = 'button';
                k.onclick = () => {
                    const m = D.sonuc.map(s => [s.no, s.ad, s.durum, s.not || ''].join('\t')).join('\n');
                    const bitti = () => { k.textContent = '✔ Kopyalandı'; setTimeout(() => { k.textContent = 'Sonucu kopyala'; }, 1800); };
                    (navigator.clipboard ? navigator.clipboard.writeText(m) : Promise.reject()).then(bitti).catch(() => { const t = el('textarea'); t.value = m; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e) { /* geç */ } t.remove(); bitti(); });
                };
                sat.appendChild(k);
            }
            P.appendChild(sat);
        } else {
            P.appendChild(el('div', 'color:#5eead4;font-weight:700', 'Çalışıyor: ' + Math.min(D.i + 1, D.liste.length) + ' / ' + D.liste.length + ' → ' + D.liste[D.i]));
            const d = el('button', 'margin-top:8px;padding:9px;width:100%;border:0;border-radius:9px;background:#dc2626;color:#fff;font:700 13px "Segoe UI",Arial,sans-serif;cursor:pointer', 'Durdur');
            d.type = 'button'; d.id = 'oto-teklif-durdur';
            d.onclick = () => { D.calis = false; D.sebep = 'Durdurdun.'; kaydet(); panelYenile(); };
            P.appendChild(d);
        }
        if (!calisiyor && D.sebep) P.appendChild(el('div', 'margin-top:8px;color:#fbbf24;font-weight:700', D.sebep));
        if (D.sonuc.length) {
            const t = el('div', 'margin-top:8px;border-top:1px solid #334155;padding-top:6px');
            D.sonuc.forEach(s => {
                const ok = s.durum === 'KAYDEDİLDİ';
                t.appendChild(el('div', 'padding:2px 0;color:' + (ok ? '#86efac' : '#fca5a5'), (ok ? '✔ ' : '✖ ') + s.no + ' · ' + s.ad + (ok ? '' : ' · ' + s.durum) + (s.not ? ' · ' + s.not : '')));
            });
            P.appendChild(t);
        }
        P.appendChild(el('div', 'margin-top:8px;color:#94a3b8;font-size:11px', 'Poliçe kesmez, ödeme onaylamaz. Teklifi kaydedip sonrakine geçer.'));
    }

    // ---------- açılış ----------
    function basla() {
        if (!document.body) { setTimeout(basla, 200); return; }
        tabKur();
        const taze = D.calis && Date.now() - (D.ts || 0) < 3 * 60 * 1000;
        if (D.calis && !taze) { D.calis = false; D.sebep = 'Yarıda kalmıştı, durdu.'; kaydet(); }
        if (D.calis) { acik = true; panelYenile(); dongu(); } else panelYenile();
    }
    basla();
})();
