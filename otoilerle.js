// ==UserScript==
// @name         Astra Oto İlerlet (Özetle sonrası)
// @version      1.9
// @description  Doktor özeti gelince panel sorar: TC + TIBBİ/HEKİM. "Evet" dersen Astra'da ürünü (275) seçer, TC'yi yazar, EKLE, İLERİ, TIBBİ/HEKİM ve DOLDUR'a basar. Alanlar dolunca onay sorar: SBM OTO, İLERİ x3, Sanal POS, 1 Taksit, TEKLİF KAYIT. Poliçeyi kesmez, ödeme yapmaz. "Hayır" dersen hiçbir şeye dokunmaz.
// @match        https://astra.anadolusigorta.com.tr/*
// @match        https://web.whatsapp.com/*
// @match        https://document.anadolusigorta.com.tr/*
// @run-at       document_idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';
    if (window.__otoIlerle) return;
    window.__otoIlerle = 1;
    const WA = location.hostname === 'web.whatsapp.com' || location.hostname === 'document.anadolusigorta.com.tr';   // soru bu sayfada sorulur, iş Astra'da yapılır

    const CREATE_RE = /\/WebInsurance\.Live\/Production\/Create/i;
    const CREATE_URL = '/WebInsurance.Live/Production/Create';
    const URUN_ARA = '27', URUN_KOD = '275';
    const K_PLAN = 'otoPlan', K_GOR = 'otoGor';
    const HEKIM_GOSTER = false;   // şimdilik gizli; true yaparsan HEKİM düğmesi geri gelir
    const bekle = ms => new Promise(r => setTimeout(r, ms));
    const jq = () => window.jQuery || window.$;
    const gorunur = e => !!(e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length));
    async function bul(sel, ms, ok) {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) { const e = document.querySelector(sel); if (e && (!ok || ok(e))) return e; await bekle(150); }
        return null;
    }
    // Sayfadaki jQuery istekleri bitene kadar bekler (en az minMs, en çok maxMs)
    async function bosta(minMs, maxMs) {
        const t0 = Date.now(); await bekle(minMs); let sakin = 0;
        while (Date.now() - t0 < maxMs) {
            const j = jq(); const aktif = (j && typeof j.active === 'number') ? j.active : 0;
            if (aktif === 0) { if (++sakin >= 3) return true; } else sakin = 0;
            await bekle(200);
        }
        return false;
    }
    const ss = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* sessizce geç */ } return null; };

    // ---------- panel ----------
    let kutu = null, iptal = false;
    function el(tag, css, txt) { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; }
    function kutuAc() {
        if (kutu && document.body.contains(kutu)) return kutu;
        kutu = el('div', 'position:fixed;top:14px;right:14px;z-index:2147483646;width:330px;background:#0f172a;color:#fff;border:2px solid #2dd4bf;border-radius:14px;padding:14px 16px;font:14px/1.45 "Segoe UI",Arial,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.45)');
        kutu.id = 'oto-panel';
        document.body.appendChild(kutu);
        return kutu;
    }
    function kapat() { if (kutu) { kutu.remove(); kutu = null; } }
    function btn(yazi, bg, f) { const b = el('button', 'flex:1;padding:9px 10px;border:0;border-radius:9px;background:' + bg + ';color:#fff;font:700 13px "Segoe UI",Arial,sans-serif;cursor:pointer', yazi); b.type = 'button'; b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); f(); }); return b; }

    function ozetten(t) {
        const ad = (/^Ad Soyad:\s*(.+)$/m.exec(t) || [])[1] || '';
        const tc = (/(?:T\.C\. Kimlik No|Yabancı Kimlik No):\s*(\d{11})/.exec(t) || [])[1] || '';
        return { ad, tc };
    }
    function soruPaneli(g) {
        const o = ozetten(g.t);
        const k = kutuAc(); k.textContent = '';
        k.appendChild(el('div', 'font-weight:800;font-size:15px;margin-bottom:2px', '🩺 Özet geldi'));
        if (o.ad) k.appendChild(el('div', 'color:#94a3b8;font-size:12px;margin-bottom:8px', o.ad));
        k.appendChild(el('div', 'margin:6px 0 4px;font-weight:700', 'Otomatik ilerletilsin mi? TC + tür:'));
        const gi = el('input', 'width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;font:700 15px "Segoe UI",Arial,sans-serif;letter-spacing:1px');
        gi.type = 'text'; gi.maxLength = 11; gi.placeholder = 'TC / Yabancı Kimlik No'; gi.value = o.tc; gi.setAttribute('inputmode', 'numeric');
        gi.addEventListener('input', () => { gi.value = gi.value.replace(/\D/g, '').slice(0, 11); uy.textContent = ''; });
        k.appendChild(gi);
        let tur = '';
        const turSat = el('div', 'display:flex;gap:8px;margin-top:8px');
        const turB = {};
        const turYap = (ad, kod, renk) => {
            const b = btn(ad, renk, () => { tur = kod; Object.keys(turB).forEach(x => { turB[x].style.outline = (x === kod) ? '3px solid #fff' : 'none'; turB[x].style.opacity = (x === kod) ? '1' : '.55'; }); uy.textContent = ''; });
            turB[kod] = b; turSat.appendChild(b);
        };
        turYap('TIBBİ', '439', '#2563eb'); if (HEKIM_GOSTER) turYap('HEKİM', '429', '#ea580c');
        k.appendChild(turSat);
        const uzG = el('input', 'width:100%;box-sizing:border-box;margin-top:8px;padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;font:600 14px "Segoe UI",Arial,sans-serif');
        uzG.type = 'text'; uzG.placeholder = 'Uzmanlık alanı (örn: iç hastalıkları) boşsa dokunmaz';
        k.appendChild(uzG);
        const uy = el('div', 'color:#fca5a5;font-size:12px;min-height:16px;margin:4px 0');
        k.appendChild(uy);
        if (!HEKIM_GOSTER) turB['439'].click();   // tek seçenek: hazır seçili gelir
        const sat = el('div', 'display:flex;gap:8px;margin-top:4px');
        sat.appendChild(btn('Evet, ilerlet', '#16a34a', () => {
            if (!/^\d{11}$/.test(gi.value)) { uy.textContent = 'TC 11 haneli olmalı'; gi.focus(); return; }
            if (!tur) { uy.textContent = 'TIBBİ mi HEKİM mi seç'; return; }
            const uz = uzG.value.trim();
            if (WA) waEvet(gi.value, g.ts, tur, uz); else baslat({ tc: gi.value, ts: g.ts, tur: tur, uz: uz });
        }));
        sat.appendChild(btn('Hayır', '#475569', () => { kapat(); }));
        k.appendChild(sat);
        setTimeout(() => gi.focus(), 50);
    }
    function ilerlemePaneli() {
        const k = kutuAc(); k.textContent = '';
        k.appendChild(el('div', 'font-weight:800;font-size:15px;margin-bottom:6px', '⚙️ Oto ilerletiyorum'));
        const d = el('div', 'color:#cbd5e1;min-height:20px', 'Başlıyorum…'); d.id = 'oto-durum'; k.appendChild(d);
        const sat = el('div', 'display:flex;gap:8px;margin-top:10px');
        sat.appendChild(btn('Durdur', '#b91c1c', () => { iptal = true; d.textContent = 'Durduruldu. Gerisini sen yap.'; setTimeout(kapat, 2500); }));
        k.appendChild(sat);
        return t => { const x = document.getElementById('oto-durum'); if (x) x.textContent = t; };
    }

    // ---------- akış ----------
    const dur = () => { if (iptal) throw new Error('__iptal'); };
    const urunSatiri = li => { const t = (li.textContent || '').replace(/\s+/g, ' ').trim(); return /DOKTOR\s+S[İIiı]GORTASI/i.test(t) && /275\s*\)?$/.test(t); };
    async function urunSec(durum) {
        const u = await bul('#inputProductCode', 15000, gorunur);
        if (!u) throw new Error('Ürün kutusunu bulamadım');
        if (u.getAttribute('data-code') === URUN_KOD) return;
        durum('Ürün seçiyorum (27 yazıyorum)…');
        for (let deneme = 0; deneme < 3; deneme++) {
            dur();
            u.focus(); u.value = URUN_ARA;
            const j = jq();
            try { if (j && j.fn && j.fn.autocomplete) j(u).autocomplete('search', URUN_ARA); } catch (e) { /* olaylarla dene */ }
            u.dispatchEvent(new Event('input', { bubbles: true }));
            u.dispatchEvent(new KeyboardEvent('keydown', { key: '7', bubbles: true }));
            u.dispatchEvent(new KeyboardEvent('keyup', { key: '7', bubbles: true }));
            let satir = null; const t0 = Date.now();
            while (Date.now() - t0 < 7000 && !satir) {
                dur();
                document.querySelectorAll('ul.ui-autocomplete li').forEach(li => { if (!satir && gorunur(li) && urunSatiri(li)) satir = li; });
                if (!satir) await bekle(200);
            }
            if (!satir) continue;
            const hedef = satir.querySelector('div,a') || satir;
            ['mouseover', 'mousemove', 'mousedown', 'mouseup', 'click'].forEach(t => hedef.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
            let t1 = Date.now();
            while (Date.now() - t1 < 2500) { if (u.getAttribute('data-code') === URUN_KOD) return; await bekle(150); }
            // fare olayları tutmadıysa jQuery UI'ın kendi menüsünden seç
            try {
                const j2 = jq(); const ac = j2 && j2(u).data('ui-autocomplete');
                if (ac && ac.menu) { ac.menu.focus(null, j2(satir)); ac.menu.select(); }
            } catch (e) { /* olmadı */ }
            t1 = Date.now();
            while (Date.now() - t1 < 3000) { if (u.getAttribute('data-code') === URUN_KOD) return; await bekle(150); }
        }
        throw new Error('Ürünü (275) seçemedim');
    }
    async function akis(plan, durum) {
        await urunSec(durum); dur();
        await bosta(700, 10000); dur();
        durum('TC yazıyorum…');
        const tc = await bul('#inputSigortaliIdentityNo', 15000, gorunur);
        if (!tc) throw new Error('TC kutusunu bulamadım');
        tc.focus(); tc.value = plan.tc;
        tc.dispatchEvent(new Event('input', { bubbles: true }));
        tc.dispatchEvent(new Event('change', { bubbles: true }));   // sayfanın "müşteriyi bul" kodu bunu bekliyor
        try { tc.blur(); } catch (e) { /* gec */ }
        durum('Müşteri aranıyor…');
        await bosta(1200, 12000); dur();
        durum('EKLE\'ye basıyorum…');
        const ekle = await bul('#btn_add_sigortali', 8000, e => gorunur(e) && !e.disabled);
        if (!ekle) throw new Error('EKLE düğmesini bulamadım');
        ekle.click();
        await bosta(1200, 12000); dur();
        durum('İLERİ\'ye basıyorum…');
        const ileri = await bul('#mainInfoPolicySubmitBtn', 8000, e => gorunur(e) && !e.disabled);
        if (!ileri) throw new Error('İLERİ düğmesini bulamadım');
        ileri.click();
        await bosta(800, 8000); dur();
        await sonra(plan, durum);
    }
    async function sonra(plan, durum) {
        const kod = (HEKIM_GOSTER && plan.tur === '429') ? '429' : '439', ad = kod === '429' ? 'HEKİM' : 'TIBBİ';   // HEKİM gizliyken hep TIBBİ
        durum(ad + ' seçiyorum…');
        const b = await bul('button[title="ÜRÜN ADI: ' + kod + '"]', 25000, gorunur);
        if (!b) throw new Error(ad + ' düğmesini bulamadım (soru sayfası açılmadı)');
        await bosta(800, 8000); dur();
        b.click();
        let son = ''; const t0 = Date.now();
        while (Date.now() - t0 < 12000) { son = b.textContent; if (son === '✔' || son === '✖') break; await bekle(150); dur(); }
        if (son !== '✔') throw new Error(ad + ' seçilemedi');
        await bosta(1500, 15000); dur(); await bekle(800);
        durum('DOLDUR\'a basıyorum…');
        const ta = await bul('#ap-yapistir', 12000);
        const t1 = Date.now();
        while (ta && !ta.value.trim() && Date.now() - t1 < 6000) await bekle(200);
        if (!ta || !ta.value.trim()) throw new Error('Özet kutusu boş');
        const bt = await bul('#ap-doldur', 8000, e => !e.classList.contains('ap-bos'));
        if (!bt) throw new Error('DOLDUR düğmesini bulamadım');
        bt.click();
        await bekle(1500); await bosta(1500, 20000); dur();
        dur();
        await kurumHayir(durum);
        if (plan.uz) await uzmanlikSec(plan.uz, durum);
    }
    // "BİRDEN ÇOK KURUMDA ÇALIŞIYOR MU?" sorusu hep Hayır gelsin (Evet'se sen değiştirirsin)
    async function kurumHayir(durum) {
        const t = document.getElementById('productQuestionsTable'); if (!t) return;
        const td = [].slice.call(t.querySelectorAll('td.col-question-name')).find(x => /birden\s+cok\s+kurum/.test(TRF(x.textContent)));
        if (!td) { notlar.push('Birden çok kurum sorusunu bulamadım'); return; }
        durum('Birden çok kurum: Hayır…');
        const tr = td.closest('tr') || td.parentElement;
        let h = tr.querySelector('input[type="radio"][value="H"]');
        if (!h) { let n = td.nextElementSibling; while (n && !h) { h = n.matches && n.matches('input[type="radio"][value="H"]') ? n : (n.querySelector && n.querySelector('input[type="radio"][value="H"]')); n = n.nextElementSibling; } }
        if (!h) { notlar.push('Birden çok kurum: Hayır düğmesini bulamadım'); return; }
        if (!h.checked) { h.click(); await bekle(500); await bosta(800, 8000); }
    }
    const notlar = [];
    const TRF = x => String(x || '').replace(/[İIı]/g, 'i').toLowerCase().replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/\s+/g, ' ').trim();
    function uzSelect() {   // UZMANLIK ALANI satırındaki select2 (yoksa "PRATİSYEN HEKİM" seçeneği olan)
        const t = document.getElementById('productQuestionsTable'); if (!t) return null;
        const sat = [].slice.call(t.querySelectorAll('tr.question-row'));
        for (const tr of sat) {
            const td = tr.querySelector('td.col-question-name'); if (!td) continue;
            if (/uzmanl[ıi]k/.test(TRF(td.textContent))) { const s = tr.querySelector('select'); if (s) return s; }
        }
        for (const s of t.querySelectorAll('select')) { if ([].some.call(s.options, o => /pratisyen/.test(TRF(o.textContent)))) return s; }
        return null;
    }
    async function uzmanlikSec(yazi, durum) {
        durum('Uzmanlık alanı: ' + yazi + '…');
        const sel = uzSelect();
        const j = jq();
        if (!sel || !j || !j(sel).data('select2')) throw new Error('Uzmanlık alanı kutusunu bulamadım');
        const $s = j(sel), inst = $s.data('select2'), ara = TRF(yazi);
        $s.select2('open');
        const sf = inst.$dropdown[0].querySelector('.select2-search__field');
        if (sf) { sf.value = yazi; sf.dispatchEvent(new Event('input', { bubbles: true })); sf.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true })); }
        let li = null; const t0 = Date.now();
        while (Date.now() - t0 < 6000 && !li) {
            dur();
            const lis = [].slice.call(inst.$dropdown[0].querySelectorAll('.select2-results__option')).filter(x => x.hasAttribute('aria-selected'));
            li = lis.find(x => TRF(x.textContent) === ara) || lis.find(x => TRF(x.textContent).indexOf(ara) === 0) || lis.find(x => TRF(x.textContent).indexOf(ara) >= 0) || null;
            if (!li) await bekle(250);
        }
        if (!li) { try { $s.select2('close'); } catch (e) { /* kapanmadı */ } throw new Error('Uzmanlık alanında "' + yazi + '" yok, sen seç'); }
        li.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
        try { $s.select2('close'); } catch (e) { /* kapanmış */ }
        await bekle(600); await bosta(800, 8000);
    }
    // ---------- doldurulduktan sonra: sorular tamamen dolunca İLERİ x3 → Sanal POS → 1 Taksit → TEKLİF KAYIT ----------
    // Zorunlu (kırmızı yıldızlı) sorular dolu mu? Hastane vb. alanları sen doldurursun; hepsi dolunca devam edilir.
    function zorunluBos() {
        const t = document.getElementById('productQuestionsTable'); if (!t) return ['soru tablosu yok'];
        const bos = [];
        t.querySelectorAll('tr.question-row').forEach(tr => {
            const td = tr.querySelector('td.col-question-name'); if (!td || !td.querySelector('.required-field')) return;
            const ad = (td.textContent || '').replace(/\s+/g, ' ').replace('*', '').trim();
            const rad = [].slice.call(tr.querySelectorAll('input[type="radio"]'));
            if (rad.length) { if (!rad.some(r => r.checked)) bos.push(ad); return; }
            const alan = [].slice.call(tr.querySelectorAll('select,input,textarea')).filter(x => x.type !== 'hidden' && x.type !== 'button' && x.type !== 'checkbox' && !x.classList.contains('select2-search__field'));
            if (!alan.length) return;
            if (!alan.some(x => String(x.value || '').trim() !== '' && String(x.value) !== '-1')) bos.push(ad);
        });
        return bos;
    }
    async function devam(durum) {
        // 1) her şey dolana kadar bekle (en çok 20 dk); dolu hali 2 sn sabit kalmalı
        const t0 = Date.now(); let dolu = 0;
        while (true) {
            dur();
            if (Date.now() - t0 > 20 * 60000) throw new Error('Alanlar 20 dakikada dolmadı, ilerletmedim');
            const b = zorunluBos();
            if (!b.length) { if (++dolu >= 4) break; } else { dolu = 0; durum('Hastane vb. alanları doldur. Boş: ' + b.slice(0, 3).join(', ') + (b.length > 3 ? ' +' + (b.length - 3) : '')); }
            await bekle(500);
        }
        await bosta(500, 6000); dur();
        // 1b) alanlar dolu: yanlış hastane vb. seçilmiş olabilir, sor
        const cevap = await new Promise(res => {
            const k = kutuAc(); k.textContent = '';
            k.appendChild(el('div', 'font-weight:800;font-size:15px;margin-bottom:6px', '✅ Alanlar dolu'));
            k.appendChild(el('div', 'color:#cbd5e1;margin-bottom:10px', 'Hastane, uzmanlık vb. doğru mu? Oto ilerleyeyim mi? (SBM OTO, İLERİ x3, Sanal POS, 1 Taksit, TEKLİF KAYIT)'));
            const sat = el('div', 'display:flex;gap:8px');
            sat.appendChild(btn('Evet, ilerle', '#16a34a', () => res(true)));
            sat.appendChild(btn('Hayır', '#b91c1c', () => res(false)));
            k.appendChild(sat);
        });
        if (!cevap) { iptal = true; throw new Error('__iptal'); }
        ilerlemePaneli(); durum('SBM OTO\'ya basıyorum…');
        const sbm = await bul('#astra-sbm-oto', 20000, x => gorunur(x) && !x.disabled);
        if (!sbm) throw new Error('SBM OTO düğmesini bulamadım, sen bas');
        await bosta(800, 10000); dur();
        sbm.click();
        await bekle(1000); await bosta(2000, 30000); await bekle(2000); dur();   // kutu dolsun
        durum('İLERİ\'lere basıyorum…');
        // 2) üç İLERİ
        const adimlar = [['#policyBenefitSubmitBtn', 'İLERİ 1/3'], ['#policyBenefitTeminatSubmitBtn', 'İLERİ 2/3'], ['#policyBenefitDetailSubmitBtn', 'İLERİ 3/3']];
        for (const [sel, ad] of adimlar) {
            durum(ad + '…');
            const e = await bul(sel, 30000, x => gorunur(x) && !x.disabled);
            if (!e) throw new Error(ad + ' düğmesini bulamadım');
            await bosta(800, 10000); dur();
            e.click();
            await bekle(800); await bosta(1500, 20000); dur();
        }
        // 3) Sanal POS (değer 4)
        durum('Sanal POS seçiyorum…');
        const sel = await bul('#select_as_afs_collectionmethod', 30000);
        if (!sel) throw new Error('Ödeme tipi kutusunu bulamadım');
        await bosta(800, 8000); dur();
        const j = jq();
        if (String(sel.value) !== '4') {
            if (j) j(sel).val('4').trigger('change'); else { sel.value = '4'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            await bekle(600); await bosta(1500, 15000);
        }
        if (String(sel.value) !== '4') throw new Error('Sanal POS seçilemedi');
        dur();
        // 4) 1 Taksit
        durum('1 Taksit seçiyorum…');
        const tk = await bul('#select_as_afs_paymentterm', 20000);
        if (!tk) throw new Error('Taksit kutusunu bulamadım');
        let opt = null; const t1 = Date.now();
        while (Date.now() - t1 < 15000 && !opt) { dur(); opt = [].slice.call(tk.options).find(o => /^\s*1\s*taksit/i.test(o.textContent)) || null; if (!opt) await bekle(300); }
        if (!opt) throw new Error('"1 Taksit" seçeneğini bulamadım, sen seç');
        if (tk.value !== opt.value) {
            if (j) j(tk).val(opt.value).trigger('change'); else { tk.value = opt.value; tk.dispatchEvent(new Event('change', { bubbles: true })); }
            await bekle(600); await bosta(1000, 10000);
        }
        dur();
        // 5) TEKLİF KAYIT (yalnız teklifi kaydeder; poliçe kesmez, ödeme almaz)
        durum('TEKLİF KAYIT\'a basıyorum…');
        const kayit = await bul('#btn_TeklifKayit', 20000, x => gorunur(x) && !x.disabled);
        if (!kayit) throw new Error('TEKLİF KAYIT düğmesini bulamadım');
        dur();
        kayit.click();
        await bekle(800); await bosta(1500, 20000);
    }
    async function baslat(plan) {
        iptal = false;
        if (!CREATE_RE.test(location.pathname)) {   // önce Teklif/Poliçe Girişi sayfasına git, orada devam eder
            ss(K_PLAN, JSON.stringify({ tc: plan.tc, tur: plan.tur, uz: plan.uz, ts: Date.now() }));
            ilerlemePaneli()('Poliçe giriş sayfasına gidiyorum…');
            location.href = CREATE_URL;
            return;
        }
        await yurut(plan);
    }
    async function yurut(plan) {
        const durum = ilerlemePaneli();
        try {
            await akis(plan, durum);
            await devam(durum);
            durum('✅ Teklif kaydedildi. Poliçe kesilmedi, ödeme alınmadı. Kontrol et.' + (notlar.length ? ' ⚠ ' + notlar.join('; ') : ''));
            setTimeout(kapat, notlar.length ? 12000 : 8000);
        } catch (e) {
            if (String(e && e.message) === '__iptal') { if (kutu) { const x = document.getElementById('oto-durum'); if (x) x.textContent = 'Durduruldu. Gerisini sen yap.'; else { kutu.textContent = ''; kutu.appendChild(el('div', 'font-weight:700', 'Durduruldu. Gerisini sen yap.')); } setTimeout(kapat, 3000); } return; }
            durum('⚠ ' + ((e && e.message) || e) + '. Gerisini sen yap.');
            setTimeout(kapat, 9000);
        }
    }

    // ---------- WhatsApp tarafı: soru burada sorulur, iş Astra'da yapılır ----------
    function waEvet(tc, ts, tur, uz) {
        const k = kutuAc(); k.textContent = '';
        k.appendChild(el('div', 'font-weight:800;font-size:15px;margin-bottom:6px', '✅ Tamam'));
        k.appendChild(el('div', 'color:#cbd5e1', 'Astra sekmesine geç, orada ilerletiyorum.'));
        window.dispatchEvent(new CustomEvent('astra-oto-evet', { detail: { tc: tc, ts: ts, tur: tur, uz: uz } }));
        setTimeout(kapat, 3500);
    }
    if (WA) {
        window.addEventListener('astra-oto-ozet', e => {
            const d = e.detail || {};
            if (!d.t) return;
            soruPaneli({ t: d.t, ts: d.ts });   // özet paneli kapandığı anda, onun yerine gelir
            if (kutu && typeof d.x === 'number') { kutu.style.right = 'auto'; kutu.style.left = Math.max(0, d.x) + 'px'; kutu.style.top = Math.max(0, d.y) + 'px'; }
        });
        return;
    }

    // ---------- Astra: WhatsApp'tan "Evet" geldi mi? ----------
    function planOku() { try { return JSON.parse(document.documentElement.getAttribute('data-astra-oto') || 'null'); } catch (e) { return null; } }
    function planKontrol() {
        const p = planOku();
        if (!p || !p.tc || !p.ts || Date.now() - p.ts > 3 * 60000) return;
        if (ss('otoYap') === String(p.ts)) return;
        ss('otoYap', String(p.ts));
        baslat({ tc: p.tc, ts: p.ts, tur: p.tur, uz: p.uz });
    }
    new MutationObserver(planKontrol).observe(document.documentElement, { attributes: true, attributeFilter: ['data-astra-oto'] });

    // ---------- tetikleyici: özet geldi mi? ----------
    function oku() { try { return JSON.parse(document.documentElement.getAttribute('data-astra-doktor') || 'null'); } catch (e) { return null; } }
    function kontrol() {
        const g = oku();
        if (!g || !g.t || !g.ts) return;
        if (Date.now() - g.ts > 5 * 60000) return;
        if (g.k === 'wa' || g.k === 'masa') return;   // WhatsApp'tan ya da masaüstü penceresinden geldiyse soru orada sorulur
        if (ss(K_GOR) === String(g.ts)) return;
        ss(K_GOR, String(g.ts));
        soruPaneli(g);
    }
    new MutationObserver(kontrol).observe(document.documentElement, { attributes: true, attributeFilter: ['data-astra-doktor'] });

    // Başka sayfadan yönlendirildiysek kaldığı yerden devam
    try {
        const p = JSON.parse(ss(K_PLAN) || 'null');
        if (p && p.tc && Date.now() - p.ts < 3 * 60000 && CREATE_RE.test(location.pathname)) { ss(K_PLAN, null); yurut(p); return; }
        ss(K_PLAN, null);
    } catch (e) { /* sessizce geç */ }
    setTimeout(kontrol, 1500);
    setTimeout(planKontrol, 1200);   // Evet daha önce verilmişse   // sayfa açılırken özet zaten gelmişse
})();
