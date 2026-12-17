// ==UserScript==
// @name         Özetle köprüsü (Astra)
// @version      1.0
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
    let son = '', ilk = true, sorgu = false;
    try { son = sessionStorage.getItem('ozet_son') || ''; } catch (e) { /* sessizce geç */ }

    function sor() {
        if (sorgu || document.visibilityState !== 'visible') return;
        sorgu = true;
        try {
            GM_xmlhttpRequest({
                method: 'GET', url: ADRES + '?son=' + encodeURIComponent(son),
                onload: r => {
                    sorgu = false;
                    try {
                        const j = JSON.parse(r.responseText || '{}');
                        if (j && j.id && j.t) {
                            if (ilk && !son && j.yas > 120000) { son = j.id; }   // sayfa yeni açıldı, eski özet gelmesin
                            else if (j.id !== son) { son = j.id; GM_setValue(OZET, JSON.stringify({ t: j.t, ts: Date.now() })); }
                            try { sessionStorage.setItem('ozet_son', son); } catch (e) { /* sessizce geç */ }
                        }
                    } catch (e) { /* program kapalı / bozuk cevap: sessiz */ }
                    ilk = false;
                },
                onerror: () => { sorgu = false; ilk = false; }
            });
        } catch (e) { sorgu = false; }
    }
    setInterval(sor, 2000);
})();
