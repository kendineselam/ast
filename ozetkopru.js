// ==UserScript==
// @name         Özetle köprüsü (Astra)
// @version      1.2
// @description  Bilgisayardaki "Özetle" mini programının (dosyaya sağ tık > Özetle) çıkardığı doktor özetini Astra'daki "yapıştır" kutusuna taşır.
// @match        https://astra.anadolusigorta.com.tr/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// ==/UserScript==

(function () {
    'use strict';
    if (window.__ozetKopru) return;
    window.__ozetKopru = 1;

    const ADRES = 'http://127.0.0.1:47831/son';
    const OZET = 'astraDoktorOzet';   // Astra Köprüsü (whatsap.js) bu değeri izler, "yapıştır" kutusuna iletir
    const KOK = document.documentElement;
    let son = '', ilk = true, sorgu = false, sorguT = 0;
    // Astra'daki "yapıştır" kutusu özeti sayfa kökündeki bu öznitelikten alır (sayfa neresi olursa olsun, kutu açılınca okur)
    const koy = j => { try { KOK.setAttribute('data-astra-doktor', JSON.stringify(j)); } catch (e) { /* sessizce geç */ } };
    // Özeti Ana Sayfa'dayken (kutu yokken) yaptıysan, soru sayfası açılınca da hazır olsun: 5 dk içindeki özet yeniden konur
    try { const k = JSON.parse(GM_getValue(OZET, 'null') || 'null'); if (k && k.t && Date.now() - (k.ts || 0) < 5 * 60000) koy(k); } catch (e) { /* sessizce geç */ }
    try { son = sessionStorage.getItem('ozet_son') || ''; } catch (e) { /* sessizce geç */ }

    function sor() {
        if (sorgu && Date.now() - sorguT > 6000) sorgu = false;   // cevap hiç gelmediyse takılı kalma
        if (sorgu) return;
        sorgu = true; sorguT = Date.now();
        try {
            GM_xmlhttpRequest({
                method: 'GET', url: ADRES + '?son=' + encodeURIComponent(son),
                onload: r => {
                    sorgu = false;
                    try {
                        const j = JSON.parse(r.responseText || '{}');
                        if (j && j.id && j.t) {
                            if (ilk && !son && j.yas > 120000) { son = j.id; }   // sayfa yeni açıldı, eski özet gelmesin
                            else if (j.id !== son) { son = j.id; const k = { t: j.t, ts: Date.now(), k: 'masa' }; GM_setValue(OZET, JSON.stringify(k)); koy(k); }   // k:'masa' = masaüstü penceresi soruyu kendisi soruyor
                            try { sessionStorage.setItem('ozet_son', son); } catch (e) { /* sessizce geç */ }
                        }
                        // masaüstü penceresinde "Evet, ilerlet" denmişse plan buradan Astra'ya geçer (otoilerle.js ilerletir)
                        if (j && j.plan && j.plan.tc) { try { KOK.setAttribute('data-astra-oto', JSON.stringify({ tc: j.plan.tc, tur: j.plan.tur, uz: j.plan.uz, ts: Date.now() })); } catch (e) { /* sessiz */ } }
                    } catch (e) { /* program kapalı / bozuk cevap: sessiz */ }
                    ilk = false;
                },
                onerror: () => { sorgu = false; ilk = false; }
            });
        } catch (e) { sorgu = false; }
    }
    setInterval(sor, 2000);
})();
