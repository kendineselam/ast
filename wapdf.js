// ==UserScript==
// @name         WhatsApp Web - PDF Önizleme + Numara Kopyalama + Sorunları Çöz
// @namespace    http://tampermonkey.net/
// @version      7.6
// @description  WhatsApp Web: PDF'e tıklayınca kendi önizlememiz (PDF.js: seç/kopyala, ara, yazdır, indir) + +90 numaralarını tıkla-kopyala (+90 hariç) + WhatsApp menüsünün en üstüne "Sorunları çöz" (komple yenileme) + boş alana sağ tık menüsü.
// @author       Yasinjo Remix
// @match        https://web.whatsapp.com/*
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    function isPdfDownload(anchor) {
        try {
            if (!anchor || !anchor.href) return false;
            if (!anchor.href.startsWith('blob:')) return false;
            const name = anchor.download || '';
            return /\.pdf$/i.test(name);
        } catch (e) {
            return false;
        }
    }

    // ============================================================
    // PDF.js kurulumu (Worker CSP'ye takılmasın diye ana iş parçacığında çalışır)
    // ============================================================
    function getPdfjs() {
        return window.pdfjsLib || window['pdfjs-dist/build/pdf'] || null;
    }
    try {
        const w = window['pdfjs-dist/build/pdf.worker'];
        if (w && !window.pdfjsWorker) window.pdfjsWorker = w;
        const lib = getPdfjs();
        if (lib && lib.GlobalWorkerOptions) {
            lib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';
        }
    } catch (e) {
        console.log('[WA-PDF-OPEN] PDF.js kurulum hatası:', e);
    }

    // ============================================================
    // KENDİ PDF ÖNİZLEMEMİZ
    // ============================================================
    let viewerEl = null;
    let viewerPages = null;
    let viewerTitle = null;
    let viewerMsg = null;
    let currentUrl = null;       // application/pdf tipli blob adresi
    let currentOrigHref = null;  // WhatsApp'ın verdiği orijinal blob adresi
    let currentName = 'dosya.pdf';
    let renderToken = 0;         // Eski render işlemlerini iptal etmek için
    let pdfReady = false;        // En az bir sayfa çizildi mi?
    let imageMode = false;       // Resim önizleme modu (PDF yerine fotoğraf)
    let viewerSearchBox = null, viewerCopyBtn = null, viewerZoomBox = null;
    let imgEl = null;            // önizlemedeki resim
    let imgZoom = 'fit';         // 'fit' ya da sayı (1 = %100)

    // Arama durumu
    let searchInput = null;
    let searchCount = null;
    let searchTimer = null;
    let searchPages = [];        // [{ divs: [], texts: [] }] her sayfa için metin katmanı
    let searchMatches = [];      // [{ parts: [{ div, text, from, to }] }]
    let searchIndex = -1;
    let highlighted = [];        // işaretlenen div'ler (temizlemek için)

    function makeBtn(label, bg, onClick) {
        const b = document.createElement('button');
        b.textContent = label;
        Object.assign(b.style, {
            padding: '8px 16px',
            background: bg,
            color: '#fff',
            border: 'none',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 'bold',
            cursor: 'pointer',
            marginLeft: '8px',
            whiteSpace: 'nowrap'
        });
        b.addEventListener('click', onClick);
        return b;
    }

    let textLayerError = null;   // metin katmanı hatası (teşhis için)
    let toastTimer = null;

    function toast(msg, ms) {
        if (!viewerEl) return;
        let t = document.getElementById('wa-pdf-toast');
        if (!t) {
            t = document.createElement('div');
            t.id = 'wa-pdf-toast';
            Object.assign(t.style, {
                position: 'absolute', left: '50%', bottom: '24px', transform: 'translateX(-50%)',
                background: '#111b21', color: '#e9edef', padding: '10px 18px', borderRadius: '10px',
                fontSize: '14px', fontFamily: 'sans-serif', boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
                zIndex: 5, maxWidth: '80%', textAlign: 'center', pointerEvents: 'none'
            });
            viewerEl.appendChild(t);
        }
        t.textContent = msg;
        t.style.display = 'block';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { t.style.display = 'none'; }, ms || 4000);
    }

    function getAllText() {
        return searchPages
            .map(p => p.texts.filter(t => t.trim()).join('\n'))
            .join('\n\n').replace(/\x00/g, '').trim();
    }

    // Seçmeye gerek kalmadan tüm PDF metnini panoya al
    function copyAllText() {
        let text = getAllText();
        const lib = getPdfjs();
        if (lib && typeof lib.normalizeUnicode === 'function') text = lib.normalizeUnicode(text);
        if (!text) {
            toast(textLayerError
                ? 'Metin okunamadı: ' + textLayerError
                : 'Bu PDF\'te metin bulunamadı (resim/taranmış PDF olabilir) ya da henüz yükleniyor.', 6000);
            return;
        }
        const done = () => toast('✅ ' + text.length + ' karakter panoya kopyalandı', 3000);
        const fallback = () => {
            const ta = document.createElement('textarea');
            ta.value = text;
            Object.assign(ta.style, { position: 'fixed', left: '-9999px', top: '0' });
            viewerEl.appendChild(ta);
            ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e) {}
            ta.remove();
            if (ok) done(); else toast('Kopyalanamadı (tarayıcı panoya izin vermedi)', 5000);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done, fallback);
        } else {
            fallback();
        }
    }

    function buildViewer() {
        if (viewerEl && document.body && document.body.contains(viewerEl)) return;

        if (!document.getElementById('wa-pdf-print-style')) {
            const st = document.createElement('style');
            st.id = 'wa-pdf-print-style';
            st.textContent = `
                /* Metin katmanı (seçme + arama) */
                #wa-pdf-pages { user-select: none !important; -webkit-user-select: none !important; }
                .wa-selrect { position: absolute; background: rgba(0, 90, 255, 0.35); border-radius: 2px; pointer-events: none; }
                .wa-textlayer { position: absolute; text-align: initial; left: 0; top: 0; right: 0; bottom: 0; overflow: hidden; line-height: 1; text-size-adjust: none; -webkit-text-size-adjust: none; forced-color-adjust: none; transform-origin: 0 0; z-index: 2; user-select: none !important; -webkit-user-select: none !important; }
                .wa-textlayer :is(span, br) { color: transparent; position: absolute; white-space: pre; cursor: text; transform-origin: 0% 0%; user-select: none !important; -webkit-user-select: none !important; }
                .wa-textlayer span.markedContent { top: 0; height: 0; }
                .wa-textlayer ::selection { background: rgba(0, 90, 255, 0.35); color: transparent; }
                .wa-textlayer br::selection { background: transparent; }
                .wa-textlayer mark { background: rgba(255, 213, 0, 0.55); color: transparent; padding: 0; margin: 0; border-radius: 2px; }
                .wa-textlayer mark.wa-cur { background: rgba(255, 120, 0, 0.75); }
                .wa-textlayer .endOfContent { display: block; position: absolute; left: 0; top: 100%; right: 0; bottom: 0; z-index: -1; cursor: default; user-select: none; -webkit-user-select: none; }
                .wa-textlayer .endOfContent.active { top: 0; }

                /* Yazdırırken sadece PDF sayfaları çıksın */
                @page { margin: 0; }
                @media print {
                    html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
                    html body > *:not(#wa-pdf-viewer):not(#wa-pdf-viewer) { display: none !important; }
                    html body > #wa-pdf-viewer#wa-pdf-viewer { position: static !important; display: block !important; background: #fff !important; }
                    #wa-pdf-bar { display: none !important; }
                    #wa-pdf-body { position: static !important; padding: 0 !important; overflow: visible !important; }
                    #wa-pdf-pages { position: static !important; overflow: visible !important; height: auto !important; padding: 0 !important; background: #fff !important; }
                    #wa-pdf-pages .wa-page { position: relative !important; display: block !important; width: 100% !important; height: auto !important; margin: 0 !important; box-shadow: none !important; border-radius: 0 !important; break-after: page; page-break-after: always; }
                    #wa-pdf-pages .wa-page canvas { display: block !important; width: 100% !important; height: auto !important; }
                    .wa-textlayer { display: none !important; }
                    #wa-pdf-pages .wa-page img { display: block !important; width: 100% !important; height: auto !important; max-width: 100% !important; max-height: none !important; }
                }
            `;
            (document.head || document.documentElement).appendChild(st);
        }

        viewerEl = document.createElement('div');
        viewerEl.id = 'wa-pdf-viewer';
        Object.assign(viewerEl.style, {
            position: 'fixed',
            top: '0', left: '0', right: '0', bottom: '0',
            zIndex: 1000000,
            background: 'rgba(20,20,20,0.95)',
            display: 'none',
            flexDirection: 'column'
        });

        // WhatsApp'ın kendi klavye/kopyala dinleyicileri bizim kutuya karışmasın
        ['keydown', 'keyup', 'keypress', 'copy', 'cut', 'paste'].forEach(t => {
            viewerEl.addEventListener(t, ev => ev.stopPropagation());
        });

        const bar = document.createElement('div');
        bar.id = 'wa-pdf-bar';
        Object.assign(bar.style, {
            display: 'flex',
            alignItems: 'center',
            padding: '10px 16px',
            background: '#202c33',
            boxShadow: '0 2px 10px rgba(0,0,0,0.4)'
        });

        viewerTitle = document.createElement('div');
        Object.assign(viewerTitle.style, {
            flex: '1',
            color: '#e9edef',
            fontSize: '14px',
            fontWeight: 'bold',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontFamily: 'sans-serif'
        });
        bar.appendChild(viewerTitle);

        // ---- Arama kutusu ----
        const searchBox = document.createElement('div');
        Object.assign(searchBox.style, {
            display: 'flex',
            alignItems: 'center',
            marginLeft: '8px'
        });

        searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = 'PDF içinde ara (Ctrl+F)';
        searchInput.autocomplete = 'off';
        searchInput.spellcheck = false;
        Object.assign(searchInput.style, {
            width: '200px',
            padding: '7px 10px',
            background: '#2a3942',
            color: '#e9edef',
            border: '1px solid #3b4a54',
            borderRadius: '8px',
            fontSize: '13px',
            outline: 'none',
            fontFamily: 'sans-serif'
        });
        searchInput.addEventListener('input', function () {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => runSearch({ scroll: true }), 150);
        });
        searchInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                clearTimeout(searchTimer);
                // Arama henüz çalışmadıysa önce çalıştır
                if (searchIndex < 0 && searchInput.value.trim()) {
                    runSearch({ scroll: true });
                } else {
                    gotoMatch(e.shiftKey ? -1 : 1);
                }
            }
        });

        searchCount = document.createElement('span');
        Object.assign(searchCount.style, {
            color: '#aebac1',
            fontSize: '12px',
            fontFamily: 'sans-serif',
            minWidth: '58px',
            textAlign: 'center',
            whiteSpace: 'nowrap'
        });

        const prevBtn = makeBtn('▲', '#2a3942', () => gotoMatch(-1));
        const nextBtn = makeBtn('▼', '#2a3942', () => gotoMatch(1));
        [prevBtn, nextBtn].forEach(b => {
            b.title = b === prevBtn ? 'Önceki sonuç (Shift+Enter)' : 'Sonraki sonuç (Enter)';
            Object.assign(b.style, { padding: '7px 10px', marginLeft: '4px' });
        });

        searchBox.appendChild(searchInput);
        searchBox.appendChild(searchCount);
        searchBox.appendChild(prevBtn);
        searchBox.appendChild(nextBtn);
        bar.appendChild(searchBox);
        viewerSearchBox = searchBox;

        viewerCopyBtn = makeBtn('📋 Metni Kopyala', '#6c5ce7', copyAllText);
        bar.appendChild(viewerCopyBtn);

        // Yakınlaştırma kutusu (sadece resim modunda görünür)
        viewerZoomBox = document.createElement('div');
        Object.assign(viewerZoomBox.style, { display: 'none', alignItems: 'center' });
        const zOut = makeBtn('−', '#2a3942', () => zoomBy(1 / 1.25));
        const zLbl = document.createElement('span');
        zLbl.id = 'wa-zoom-label';
        Object.assign(zLbl.style, { color: '#aebac1', fontSize: '12px', fontFamily: 'sans-serif', minWidth: '48px', textAlign: 'center', marginLeft: '6px' });
        const zIn = makeBtn('+', '#2a3942', () => zoomBy(1.25));
        const zFit = makeBtn('Sığdır', '#2a3942', () => { imgZoom = 'fit'; applyZoom(); updateZoomLabel(); });
        const z100 = makeBtn('100%', '#2a3942', () => setZoom(1));
        [zOut, zIn, zFit, z100].forEach(b => { b.style.marginLeft = '4px'; });
        viewerZoomBox.appendChild(zOut);
        viewerZoomBox.appendChild(zLbl);
        viewerZoomBox.appendChild(zIn);
        viewerZoomBox.appendChild(zFit);
        viewerZoomBox.appendChild(z100);
        bar.appendChild(viewerZoomBox);
        bar.appendChild(makeBtn('🖨️ Yazdır', '#25D366', printPdf));
        bar.appendChild(makeBtn('💾 İndir', '#128C7E', downloadPdf));
        bar.appendChild(makeBtn('↗ Yeni Sekmede Aç', '#34657b', openInTab));
        bar.appendChild(makeBtn('✕ Kapat', '#c0392b', hideViewer));

        const body = document.createElement('div');
        body.id = 'wa-pdf-body';
        Object.assign(body.style, {
            flex: '1',
            position: 'relative',
            minHeight: '0'
        });

        viewerPages = document.createElement('div');
        viewerPages.id = 'wa-pdf-pages';
        Object.assign(viewerPages.style, {
            position: 'absolute',
            top: '0', left: '0', right: '0', bottom: '0',
            overflowY: 'auto',
            padding: '16px',
            boxSizing: 'border-box',
            background: '#3b4a54'
        });

        viewerMsg = document.createElement('div');
        Object.assign(viewerMsg.style, {
            position: 'absolute',
            top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            color: '#e9edef',
            fontSize: '16px',
            fontFamily: 'sans-serif',
            pointerEvents: 'none',
            textAlign: 'center'
        });
        viewerMsg.textContent = 'PDF yükleniyor...';

        body.appendChild(viewerPages);
        body.appendChild(viewerMsg);
        viewerEl.appendChild(bar);
        viewerEl.appendChild(body);
        document.body.appendChild(viewerEl);
    }

    // ============================================================
    // ARAMA
    // ============================================================

    // Büyük/küçük harf ve Türkçe I/İ/ı farkını yok sayan normalleştirme (uzunluk korunur)
    function norm(s) {
        let o = '';
        for (let i = 0; i < s.length; i++) {
            const l = s[i].toLocaleLowerCase('tr');
            if (l.length !== 1) { o += s[i]; continue; }
            o += (l === 'ı') ? 'i' : l;
        }
        return o;
    }

    function clearHighlights() {
        for (const h of highlighted) {
            try { h.div.textContent = h.text; } catch (e) {}
        }
        highlighted = [];
    }

    function resetSearch(clearInput) {
        clearTimeout(searchTimer);
        clearHighlights();
        searchPages = [];
        searchMatches = [];
        searchIndex = -1;
        if (clearInput && searchInput) searchInput.value = '';
        updateCount();
    }

    function updateCount() {
        if (!searchCount || !searchInput) return;
        const has = searchInput.value.trim();
        if (!has) searchCount.textContent = '';
        else if (searchMatches.length) searchCount.textContent = (searchIndex + 1) + '/' + searchMatches.length;
        else searchCount.textContent = 'Sonuç yok';
    }

    function applyHighlights() {
        const byDiv = new Map();
        searchMatches.forEach((m, mi) => {
            m.parts.forEach(p => {
                let arr = byDiv.get(p.div);
                if (!arr) { arr = []; byDiv.set(p.div, arr); }
                arr.push({ from: p.from, to: p.to, mi: mi, text: p.text });
            });
        });
        byDiv.forEach((arr, div) => {
            const text = arr[0].text;
            div.textContent = '';
            let pos = 0;
            arr.forEach(r => {
                if (r.from > pos) div.appendChild(document.createTextNode(text.slice(pos, r.from)));
                const mk = document.createElement('mark');
                mk.dataset.m = String(r.mi);
                mk.textContent = text.slice(r.from, r.to);
                div.appendChild(mk);
                pos = r.to;
            });
            if (pos < text.length) div.appendChild(document.createTextNode(text.slice(pos)));
            highlighted.push({ div: div, text: text });
        });
    }

    function setCurrent(scroll) {
        if (!viewerPages) return;
        viewerPages.querySelectorAll('mark.wa-cur').forEach(m => m.classList.remove('wa-cur'));
        const marks = viewerPages.querySelectorAll('mark[data-m="' + searchIndex + '"]');
        marks.forEach(m => m.classList.add('wa-cur'));
        if (scroll && marks[0]) {
            const r = marks[0].getBoundingClientRect();
            const c = viewerPages.getBoundingClientRect();
            viewerPages.scrollTop += (r.top - c.top) - c.height / 2 + r.height / 2;
        }
        updateCount();
    }

    function gotoMatch(dir) {
        if (!searchMatches.length) return;
        searchIndex = (searchIndex + dir + searchMatches.length) % searchMatches.length;
        setCurrent(true);
    }

    function runSearch(opts) {
        opts = opts || {};
        clearHighlights();
        const prevIndex = searchIndex;
        searchMatches = [];
        searchIndex = -1;

        const raw = searchInput ? searchInput.value.replace(/\s+/g, ' ').trim() : '';
        const q = norm(raw);

        if (q) {
            for (const pg of searchPages) {
                const texts = pg.texts;
                // Parçaları aralarında boşluk yoksa tek boşlukla birleştir (kelimeler arası aramaya izin verir)
                const starts = [];
                let full = '';
                for (let j = 0; j < texts.length; j++) {
                    if (j > 0) {
                        const prev = texts[j - 1];
                        const cur = texts[j];
                        if (!(/\s$/.test(prev) || /^\s/.test(cur))) full += ' ';
                    }
                    starts.push(full.length);
                    full += texts[j];
                }
                const nf = norm(full);
                let idx = 0;
                let j0 = 0;
                while ((idx = nf.indexOf(q, idx)) !== -1) {
                    const end = idx + q.length;
                    const parts = [];
                    // Eşleşmenin başladığı parçayı bul (ilerleyen imleç)
                    while (j0 < texts.length - 1 && starts[j0 + 1] <= idx) j0++;
                    for (let j = j0; j < texts.length; j++) {
                        const s = starts[j];
                        const e = s + texts[j].length;
                        if (s >= end) break;
                        if (e <= idx) continue;
                        const from = Math.max(idx, s) - s;
                        const to = Math.min(end, e) - s;
                        if (to > from) parts.push({ div: pg.divs[j], text: texts[j], from: from, to: to });
                    }
                    if (parts.length) searchMatches.push({ parts: parts });
                    idx = end;
                }
            }
        }

        if (searchMatches.length) {
            applyHighlights();
            searchIndex = (opts.keep && prevIndex >= 0) ? Math.min(prevIndex, searchMatches.length - 1) : 0;
            setCurrent(!!opts.scroll);
        } else {
            updateCount();
        }
    }

    // Yükleniyor ekranını hemen göster (WhatsApp önizlemesinin üstünü kapatır)
    function showLoading() {
        if (!document.body) return;
        buildViewer();
        setImageMode(false);
        textLayerError = null;
        clearSel();
        viewerTitle.textContent = 'PDF yükleniyor...';
        viewerMsg.textContent = 'PDF yükleniyor...';
        viewerMsg.style.display = 'block';
        viewerPages.textContent = '';
        resetSearch(true);
        pdfReady = false;
        viewerEl.style.display = 'flex';
    }

    function revokeCurrent() {
        if (currentUrl) {
            try { URL.revokeObjectURL(currentUrl); } catch (e) {}
        }
        currentUrl = null;
    }

    function hideViewer() {
        if (!viewerEl) return;
        renderToken++;
        viewerEl.style.display = 'none';
        clearSel();
        if (viewerPages) viewerPages.textContent = '';
        resetSearch(true);
        pdfReady = false;
        imgEl = null;
        if (printRestore) printRestore();
        revokeCurrent();
        currentOrigHref = null;
        // WhatsApp'ın arkada açık kalan kendi PDF önizlemesini de kapat
        if (typeof window.__waPdfCloseAfterOurClose === 'function') window.__waPdfCloseAfterOurClose();
        // PDF Roket (pr-pdf-viewer) gibi başka bir script'in aynı anda açtığı önizlemeyi de kapat
        closeOtherViewers();
    }

    // Başka script'lerin PDF önizleme pencereleri (şu an: PDF Roket = #pr-pdf-viewer)
    let otherCloseTimer = null;
    function closeOtherViewers() {
        clearInterval(otherCloseTimer);
        let tick = 0;
        const run = () => {
            let any = false;
            document.querySelectorAll('#pr-pdf-viewer').forEach(pr => {
                if (getComputedStyle(pr).display === 'none') return;
                any = true;
                // Önce kendi Kapat düğmesini kullan (kendi durumunu doğru sıfırlasın)
                const cands = pr.querySelectorAll('#pr-pdf-bar button, #pr-pdf-bar [role="button"], #pr-pdf-bar div, #pr-pdf-bar span');
                let btn = null;
                for (const c of cands) {
                    if (c.children.length > 1) continue;
                    const t = (c.textContent || '').trim();
                    if (/kapat|close|^[✕✖×xX]$/.test(t) || /✕|✖|×/.test(t) && t.length < 12) { btn = c; break; }
                }
                if (btn) { try { btn.click(); } catch (e) {} }
                if (tick >= 3 && getComputedStyle(pr).display !== 'none') pr.style.display = 'none';   // kapanmadıysa gizle
            });
            if (++tick > 10 || (!any && tick > 3)) clearInterval(otherCloseTimer);
        };
        run();
        otherCloseTimer = setInterval(run, 300);
    }

    function isViewerOpen() {
        return viewerEl && viewerEl.style.display !== 'none';
    }

    // Bir sayfanın seçilebilir metin katmanını oluştur (hata verirse sayfa yine görünür kalır)
    async function addTextLayer(page, cssViewport, wrap) {
        try {
            const lib = getPdfjs();
            if (!lib || typeof lib.renderTextLayer !== 'function') return null;

            const layer = document.createElement('div');
            layer.className = 'wa-textlayer';
            layer.style.setProperty('--scale-factor', String(cssViewport.scale));
            wrap.appendChild(layer);

            const textContent = await page.getTextContent();
            const divs = [];
            await lib.renderTextLayer({
                textContentSource: textContent,
                container: layer,
                viewport: cssViewport,
                textDivs: divs
            }).promise;

            layer.__waSpans = null;   // metin parçaları değişti: önbelleği yenile

            return { divs: divs, texts: divs.map(d => d.textContent || '') };
        } catch (e) {
            console.log('[WA-PDF-OPEN] Metin katmanı hatası:', e);
            textLayerError = (e && e.message) ? e.message : String(e);
            return null;
        }
    }

    // ============================================================
    // ÖZEL SEÇİM MOTORU
    // Tarayıcının kendi metin seçimi WhatsApp tarafından bozulabiliyor ya da görünmez
    // yapılabiliyor. Bu yüzden seçimi (sürükleme, vurgu, kopyalama) kendimiz yönetiriz.
    // Olaylar "window + capture" ile WhatsApp'tan ÖNCE yakalanır (script document-start'ta yüklenir).
    // ============================================================
    let cs = null;               // { a: {span, off}, b: {span, off} }
    let csDrag = false;
    let csClickCount = 0, csLastT = 0, csLastX = 0, csLastY = 0;
    let csAutoTimer = null;
    let csLastMouse = null;
    let csPop = null;
    const WORD_RE = /[\p{L}\p{N}_]/u;

    function targetEl(ev) {
        return ev.target && ev.target.nodeType === 3 ? ev.target.parentNode : ev.target;
    }

    function spanTextNodes(span) {
        const w = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
        const a = [];
        let n;
        while ((n = w.nextNode())) a.push(n);
        return a;
    }

    // span içindeki karakter konumunu (node, offset) çiftine çevir
    function locate(span, off) {
        const nodes = spanTextNodes(span);
        let acc = 0;
        for (const n of nodes) {
            if (off <= acc + n.length) return { node: n, offset: off - acc };
            acc += n.length;
        }
        const last = nodes[nodes.length - 1];
        return last ? { node: last, offset: last.length } : null;
    }

    function charRect(span, i) {
        const p = locate(span, i), q = locate(span, i + 1);
        if (!p || !q) return null;
        const r = document.createRange();
        r.setStart(p.node, p.offset);
        r.setEnd(q.node, q.offset);
        return r.getBoundingClientRect();
    }

    function layerSpans(layer) {
        if (!layer.__waSpans) {
            layer.__waSpans = Array.from(layer.querySelectorAll('span:not(.markedContent)')).filter(s => s.textContent.trim());
        }
        return layer.__waSpans;
    }

    function allSpans() {
        const out = [];
        if (!viewerPages) return out;
        viewerPages.querySelectorAll('.wa-textlayer').forEach(l => layerSpans(l).forEach(s => out.push(s)));
        return out;
    }

    // Noktaya en yakın metin parçası (önce satır/dikey eşleşme)
    function nearestSpan(x, y) {
        const wraps = viewerPages.querySelectorAll('.wa-page');
        let best = null, bestD = Infinity;
        for (const w of wraps) {
            const layer = w.querySelector('.wa-textlayer');
            if (!layer || !layerSpans(layer).length) continue;
            const r = w.getBoundingClientRect();
            const d = y < r.top ? r.top - y : (y > r.bottom ? y - r.bottom : 0);
            if (d < bestD) { bestD = d; best = layer; }
        }
        if (!best) return null;
        let bs = null, br = null, bd = Infinity;
        for (const s of layerSpans(best)) {
            const r = s.getBoundingClientRect();
            const dx = x < r.left ? r.left - x : (x > r.right ? x - r.right : 0);
            const dy = y < r.top ? r.top - y : (y > r.bottom ? y - r.bottom : 0);
            const d = dy * 4 + dx;
            if (d < bd) { bd = d; bs = s; br = r; }
        }
        return bs ? { span: bs, rect: br } : null;
    }

    // Parça içinde x konumuna en yakın karakter sınırı
    function offsetInSpan(span, rect, x) {
        const len = span.textContent.length;
        if (x <= rect.left) return 0;
        if (x >= rect.right) return len;
        let lo = 0, hi = len;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            const r = charRect(span, mid);
            if (!r) break;
            if (x < r.left + r.width / 2) hi = mid; else lo = mid + 1;
        }
        return lo;
    }

    function posFromPoint(x, y) {
        const ns = nearestSpan(x, y);
        if (!ns) return null;
        return { span: ns.span, off: offsetInSpan(ns.span, ns.rect, x) };
    }

    function orderedSel() {
        if (!cs) return null;
        const spans = allSpans();
        const idx = new Map();
        spans.forEach((s, i) => idx.set(s, i));
        const ia = idx.get(cs.a.span), ib = idx.get(cs.b.span);
        if (ia === undefined || ib === undefined) return null;
        let s = { i: ia, off: cs.a.off }, e = { i: ib, off: cs.b.off };
        if (s.i > e.i || (s.i === e.i && s.off > e.off)) { const t = s; s = e; e = t; }
        return { spans: spans, s: s, e: e };
    }

    function isCollapsed() {
        return !cs || (cs.a.span === cs.b.span && cs.a.off === cs.b.off);
    }

    function clearSelRects() {
        if (viewerPages) viewerPages.querySelectorAll('.wa-selrect').forEach(el => el.remove());
    }

    function renderSel() {
        clearSelRects();
        const o = orderedSel();
        if (!o) return;
        for (let i = o.s.i; i <= o.e.i; i++) {
            const sp = o.spans[i];
            const len = sp.textContent.length;
            const from = i === o.s.i ? o.s.off : 0;
            const to = i === o.e.i ? o.e.off : len;
            if (to <= from) continue;
            const p = locate(sp, from), q = locate(sp, to);
            const layer = sp.closest('.wa-textlayer');
            if (!p || !q || !layer) continue;
            const rg = document.createRange();
            rg.setStart(p.node, p.offset);
            rg.setEnd(q.node, q.offset);
            const lr = layer.getBoundingClientRect();
            Array.from(rg.getClientRects()).forEach(r => {
                if (r.width < 0.5) return;
                const d = document.createElement('div');
                d.className = 'wa-selrect';
                d.style.left = (r.left - lr.left) + 'px';
                d.style.top = (r.top - lr.top) + 'px';
                d.style.width = r.width + 'px';
                d.style.height = r.height + 'px';
                layer.insertBefore(d, layer.firstChild);
            });
        }
    }

    function selText() {
        const o = orderedSel();
        if (!o) return '';
        let out = '', prev = null;
        for (let i = o.s.i; i <= o.e.i; i++) {
            const sp = o.spans[i];
            const t = sp.textContent;
            const from = i === o.s.i ? o.s.off : 0;
            const to = i === o.e.i ? o.e.off : t.length;
            const slice = t.slice(from, to);
            if (!slice) continue;
            const r = sp.getBoundingClientRect();
            if (out) {
                const same = prev && Math.abs((r.top + r.bottom) / 2 - (prev.top + prev.bottom) / 2) < Math.min(r.height, prev.height) * 0.6;
                out += same ? ((/\s$/.test(out) || /^\s/.test(slice)) ? '' : ' ') : '\n';
            }
            out += slice;
            prev = r;
        }
        out = out.replace(/\x00/g, '');
        const lib = getPdfjs();
        if (lib && typeof lib.normalizeUnicode === 'function') out = lib.normalizeUnicode(out);
        return out;
    }

    function clearSel() {
        cs = null;
        csDrag = false;
        stopAuto();
        clearSelRects();
        hideCopyPop();
    }

    function selectAllText() {
        const spans = allSpans();
        if (!spans.length) return;
        const last = spans[spans.length - 1];
        cs = { a: { span: spans[0], off: 0 }, b: { span: last, off: last.textContent.length } };
        renderSel();
    }

    function selectWordAt(pos) {
        const t = pos.span.textContent;
        let k = Math.min(pos.off, Math.max(0, t.length - 1));
        if (!(t[k] && WORD_RE.test(t[k])) && k > 0 && WORD_RE.test(t[k - 1])) k--;
        let a = k, b = k + 1;
        if (t[k] && WORD_RE.test(t[k])) {
            while (a > 0 && WORD_RE.test(t[a - 1])) a--;
            b = k;
            while (b < t.length && WORD_RE.test(t[b])) b++;
        }
        cs = { a: { span: pos.span, off: a }, b: { span: pos.span, off: b } };
    }

    function writeClipboard(text, ok, fail) {
        const fb = () => {
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                Object.assign(ta.style, { position: 'fixed', left: '-9999px', top: '0' });
                viewerEl.appendChild(ta);
                ta.select();
                const r = document.execCommand('copy');
                ta.remove();
                (r ? ok : fail)();
            } catch (e) { fail(); }
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fb);
        else fb();
    }

    function copySelection() {
        const t = selText();
        if (!t) { toast('Önce metin seç', 2000); return; }
        writeClipboard(t, () => toast('✅ Kopyalandı', 1500), () => toast('Kopyalanamadı (tarayıcı panoya izin vermedi)', 4000));
    }

    function hideCopyPop() {
        if (csPop) csPop.style.display = 'none';
    }

    function showCopyPop(x, y) {
        if (!viewerEl) return;
        if (!csPop) {
            csPop = document.createElement('button');
            csPop.id = 'wa-pdf-copypop';
            csPop.textContent = '📋 Kopyala';
            Object.assign(csPop.style, {
                position: 'fixed', zIndex: 6, padding: '6px 12px', background: '#25D366', color: '#fff',
                border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer',
                boxShadow: '0 2px 10px rgba(0,0,0,0.4)', fontFamily: 'sans-serif'
            });
            csPop.addEventListener('mousedown', e => e.preventDefault());
            csPop.addEventListener('click', () => { copySelection(); hideCopyPop(); });
            viewerEl.appendChild(csPop);
        }
        csPop.style.left = Math.max(8, Math.min(x + 10, window.innerWidth - 120)) + 'px';
        csPop.style.top = Math.max(8, Math.min(y + 14, window.innerHeight - 44)) + 'px';
        csPop.style.display = 'block';
    }

    function updateDragSel() {
        if (!csDrag || !csLastMouse || !cs) return;
        const pos = posFromPoint(csLastMouse.x, csLastMouse.y);
        if (!pos) return;
        if (pos.span !== cs.b.span || pos.off !== cs.b.off) {
            cs.b = pos;
            renderSel();
        }
    }

    function startAuto() {
        stopAuto();
        csAutoTimer = setInterval(() => {
            if (!csDrag || !csLastMouse || !viewerPages) return;
            const r = viewerPages.getBoundingClientRect();
            const y = csLastMouse.y, zone = 40;
            if (y < r.top + zone) viewerPages.scrollTop -= Math.min(40, (r.top + zone - y) / 2 + 6);
            else if (y > r.bottom - zone) viewerPages.scrollTop += Math.min(40, (y - (r.bottom - zone)) / 2 + 6);
            updateDragSel();
        }, 40);
    }

    function stopAuto() {
        if (csAutoTimer) clearInterval(csAutoTimer);
        csAutoTimer = null;
    }

    function endDrag() {
        csDrag = false;
        stopAuto();
    }

    window.addEventListener('mousedown', function (ev) {
        if (imageMode) return;          // resim modunda kendi kaydırma/yakınlaştırma çalışır
        const n = targetEl(ev);
        if (!viewerEl || !viewerPages || !n || !viewerPages.contains(n)) return;
        if (ev.button !== 0) return;
        // Kaydırma çubuğuna basıldıysa dokunma
        const pr = viewerPages.getBoundingClientRect();
        if (ev.clientX >= pr.left + viewerPages.clientWidth || ev.clientY >= pr.top + viewerPages.clientHeight) return;

        ev.preventDefault();             // tarayıcının kendi seçimi başlamasın
        ev.stopImmediatePropagation();   // WhatsApp görmesin
        hideCopyPop();
        if (searchInput && document.activeElement === searchInput) searchInput.blur();

        const now = Date.now();
        if (now - csLastT < 450 && Math.hypot(ev.clientX - csLastX, ev.clientY - csLastY) < 6) csClickCount++;
        else csClickCount = 1;
        csLastT = now; csLastX = ev.clientX; csLastY = ev.clientY;

        const pos = posFromPoint(ev.clientX, ev.clientY);
        if (!pos) { clearSel(); return; }
        csLastMouse = { x: ev.clientX, y: ev.clientY };
        if (csClickCount === 2) {                 // çift tık: kelime
            selectWordAt(pos);
            endDrag();
            showCopyPop(ev.clientX, ev.clientY);
        } else if (csClickCount >= 3) {           // üç tık: satır/parça
            cs = { a: { span: pos.span, off: 0 }, b: { span: pos.span, off: pos.span.textContent.length } };
            endDrag();
            showCopyPop(ev.clientX, ev.clientY);
        } else {
            cs = { a: pos, b: pos };
            csDrag = true;
            startAuto();
        }
        renderSel();
    }, true);

    window.addEventListener('mousemove', function (ev) {
        if (!csDrag) return;
        if (!(ev.buttons & 1)) { endDrag(); return; }
        csLastMouse = { x: ev.clientX, y: ev.clientY };
        updateDragSel();
        ev.preventDefault();
    }, true);

    window.addEventListener('mouseup', function (ev) {
        if (imageMode) return;
        const n = targetEl(ev);
        const inViewer = !!(viewerEl && n && viewerEl.contains(n));
        if (csDrag) {
            csLastMouse = { x: ev.clientX, y: ev.clientY };
            updateDragSel();
            endDrag();
            if (isCollapsed()) clearSel();
            else showCopyPop(ev.clientX, ev.clientY);
        }
        if (inViewer) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    }, true);

    // Diğer olaylar: önizleme içindeyken WhatsApp'a ulaşmasın
    ['pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'selectstart', 'dragstart'].forEach(type => {
        window.addEventListener(type, function (ev) {
            const n = targetEl(ev);
            if (!viewerEl || !n || !viewerEl.contains(n)) return;
            if (viewerPages && viewerPages.contains(n)) {
                if (type === 'selectstart') ev.preventDefault();
                if (type === 'contextmenu' && !isCollapsed()) {   // sağ tık: Kopyala düğmesini göster
                    ev.preventDefault();
                    showCopyPop(ev.clientX, ev.clientY);
                }
            }
            ev.stopImmediatePropagation();
        }, true);
    });

    // ============================================================
    // RESİM ÖNİZLEME (fotoğrafa tıklayınca WhatsApp'ın görüntüleyicisi yerine bizimki)
    // ============================================================
    const WA_VIEWER_SKIP = '#main, #side, #pane-side, #wa-pdf-viewer, #pr-pdf-viewer, #wa-fix-kit, #wa-fix-menu, #wa-fix-confirm, #wa-fix-pill';
    let panInit = false, pan = null, lastImgClickT = 0, imgPendingOpen = false;

    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    function setImageMode(on) {
        imageMode = !!on;
        if (viewerSearchBox) viewerSearchBox.style.display = on ? 'none' : 'flex';
        if (viewerCopyBtn) viewerCopyBtn.style.display = on ? 'none' : '';
        if (viewerZoomBox) viewerZoomBox.style.display = on ? 'flex' : 'none';
        if (viewerPages) viewerPages.style.cursor = on ? 'grab' : '';
        if (on) initPan();
    }

    function currentScale() {
        if (!imgEl || !imgEl.naturalWidth) return 1;
        return imgEl.getBoundingClientRect().width / imgEl.naturalWidth;
    }

    function updateZoomLabel() {
        const l = document.getElementById('wa-zoom-label');
        if (l) l.textContent = Math.round(currentScale() * 100) + '%';
    }

    function applyZoom() {
        if (!imgEl || !viewerPages) return;
        if (imgZoom === 'fit') {
            const aw = Math.max(100, viewerPages.clientWidth - 32), ah = Math.max(100, viewerPages.clientHeight - 32);
            if (imgEl.naturalWidth && imgEl.naturalWidth < 500) {   // küçük önizleme: ekrana sığacak kadar büyüt
                const k = Math.min(aw / imgEl.naturalWidth, ah / imgEl.naturalHeight, 6);
                imgEl.style.width = (imgEl.naturalWidth * k) + 'px';
            } else imgEl.style.width = 'auto';
            imgEl.style.height = 'auto';
            imgEl.style.maxWidth = aw + 'px';
            imgEl.style.maxHeight = Math.max(100, viewerPages.clientHeight - 32) + 'px';
        } else {
            imgEl.style.maxWidth = 'none';
            imgEl.style.maxHeight = 'none';
            imgEl.style.width = (imgEl.naturalWidth * imgZoom) + 'px';
            imgEl.style.height = 'auto';
        }
    }

    function setZoom(z, cx, cy) {
        if (!imgEl || !viewerPages) return;
        z = Math.max(0.05, Math.min(16, z));
        const pr = viewerPages.getBoundingClientRect();
        const px = cx === undefined ? pr.left + pr.width / 2 : cx;
        const py = cy === undefined ? pr.top + pr.height / 2 : cy;
        const b = imgEl.getBoundingClientRect();
        const rx = b.width ? (px - b.left) / b.width : 0.5;
        const ry = b.height ? (py - b.top) / b.height : 0.5;
        imgZoom = z;
        applyZoom();
        const a = imgEl.getBoundingClientRect();
        viewerPages.scrollLeft += (a.left + rx * a.width) - px;
        viewerPages.scrollTop += (a.top + ry * a.height) - py;
        updateZoomLabel();
    }

    function zoomBy(f, cx, cy) { setZoom(currentScale() * f, cx, cy); }

    function initPan() {
        if (panInit || !viewerPages) return;
        panInit = true;
        viewerPages.addEventListener('mousedown', e => {
            if (!imageMode || e.button !== 0) return;
            const pr = viewerPages.getBoundingClientRect();
            if (e.clientX >= pr.left + viewerPages.clientWidth || e.clientY >= pr.top + viewerPages.clientHeight) return;
            e.preventDefault();
            const now = Date.now();
            if (now - lastImgClickT < 350) {                   // çift tık: sığdır <-> %100
                lastImgClickT = 0;
                if (imgZoom === 'fit') setZoom(1, e.clientX, e.clientY);
                else { imgZoom = 'fit'; applyZoom(); updateZoomLabel(); }
                return;
            }
            lastImgClickT = now;
            pan = { x: e.clientX, y: e.clientY, sl: viewerPages.scrollLeft, st: viewerPages.scrollTop };
            viewerPages.style.cursor = 'grabbing';
        });
        window.addEventListener('mousemove', e => {
            if (!pan) return;
            viewerPages.scrollLeft = pan.sl - (e.clientX - pan.x);
            viewerPages.scrollTop = pan.st - (e.clientY - pan.y);
        });
        window.addEventListener('mouseup', () => {
            pan = null;
            if (viewerPages) viewerPages.style.cursor = imageMode ? 'grab' : '';
        });
        viewerPages.addEventListener('wheel', e => {
            if (!imageMode) return;
            e.preventDefault();
            zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
        }, { passive: false });
        window.addEventListener('resize', () => { if (imageMode && imgZoom === 'fit') { applyZoom(); updateZoomLabel(); } });
    }

    // WhatsApp'ın kendi görüntüleyicisindeki (sohbetin dışındaki) en büyük resim
    function waViewerImage() {
        let best = null, bs = -1;
        document.querySelectorAll('img').forEach(i => {
            if (i.closest(WA_VIEWER_SKIP) || !i.src) return;
            const r = i.getBoundingClientRect();
            if (r.width < 100 || r.height < 80) return;
            // gerçek (doğal) çözünürlüğü en yüksek olan: bulanık önizleme ekrana gerilmiş olsa da büyük görünür
            const nat = (i.complete && i.naturalWidth) ? i.naturalWidth * i.naturalHeight : 0;
            const sc = nat * 1000 + r.width * r.height / 1000;
            if (sc > bs) { bs = sc; best = i; }
        });
        return best;
    }

    // WhatsApp görüntüleyicisinde video var mı? (varsa dokunma)
    function waViewerHasVideo() {
        for (const v of document.querySelectorAll('video')) {
            if (!v.closest(WA_VIEWER_SKIP) && v.getBoundingClientRect().width >= 200) return true;
        }
        for (const el of document.querySelectorAll('[data-icon*="play"], [aria-label*="Oynat"], [aria-label*="Play"]')) {
            if (!el.closest(WA_VIEWER_SKIP)) return true;
        }
        return false;
    }

    function abortImageOpen() {
        renderToken++;
        if (viewerEl) viewerEl.style.display = 'none';
        if (viewerPages) viewerPages.textContent = '';
        setImageMode(false);
        pdfReady = false;
        imgEl = null;
    }

    function extFromType(t) {
        if (/jpe?g/i.test(t)) return 'jpg';
        if (/png/i.test(t)) return 'png';
        if (/webp/i.test(t)) return 'webp';
        if (/gif/i.test(t)) return 'gif';
        return 'jpg';
    }

    async function openImageFromViewer() {
        showLoading();
        setImageMode(true);
        const token = ++renderToken;
        viewerTitle.textContent = '🖼️ Resim yükleniyor...';
        viewerMsg.textContent = 'Resim yükleniyor...';
        try {
            // En yüksek çözünürlüklü hâli bekle (WhatsApp önce küçük, sonra büyüğünü koyar)
            let best = null, stable = 0;
            for (let i = 0; i < 90; i++) {
                if (token !== renderToken) return;
                if (waViewerHasVideo()) { abortImageOpen(); return; }
                const im = waViewerImage();
                if (im && im.complete && im.naturalWidth > 0) {
                    if (!best || im.naturalWidth * im.naturalHeight > best.w * best.h) {
                        best = { src: im.currentSrc || im.src, w: im.naturalWidth, h: im.naturalHeight };
                        stable = 0;
                    } else stable++;
                    // küçük (önizleme) resimse tam çözünürlüğü daha uzun bekle
                    if (stable >= (best.w < 700 ? 40 : 4)) break;
                }
                await sleep(100);
            }
            if (!best) { abortImageOpen(); return; }
            const blob = await (await fetch(best.src)).blob();
            if (token !== renderToken) return;
            const type = blob.type || 'image/jpeg';
            const shown = new Blob([blob], { type: type });
            revokeCurrent();
            currentUrl = URL.createObjectURL(shown);
            currentOrigHref = null;
            const d = new Date();
            const pad = n => (n < 10 ? '0' : '') + n;
            currentName = 'WhatsApp Image ' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
                ' ' + pad(d.getHours()) + '.' + pad(d.getMinutes()) + '.' + pad(d.getSeconds()) + '.' + extFromType(type);

            // WhatsApp'ın kendi görüntüleyicisini kapat (resmi aldık)
            if (typeof window.__waPdfClosePreview === 'function') window.__waPdfClosePreview();

            viewerPages.textContent = '';
            const wrap = document.createElement('div');
            wrap.className = 'wa-page';
            Object.assign(wrap.style, {
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                minWidth: '100%', minHeight: '100%', width: 'max-content', boxSizing: 'border-box'
            });
            const im = new Image();
            im.draggable = false;
            Object.assign(im.style, { display: 'block', userSelect: 'none', boxShadow: '0 2px 12px rgba(0,0,0,0.6)', background: '#fff0' });
            imgEl = im;
            imgZoom = 'fit';
            im.onload = () => {
                if (token !== renderToken) return;
                applyZoom();
                updateZoomLabel();
                viewerMsg.style.display = 'none';
                viewerTitle.textContent = '🖼️ ' + currentName;
                pdfReady = true;
            };
            im.src = currentUrl;
            wrap.appendChild(im);
            viewerPages.appendChild(wrap);
        } catch (err) {
            console.log('[WA-PDF-OPEN] Resim önizleme hatası:', err);
            if (token === renderToken) abortImageOpen();
        }
    }

    // Sohbetteki bir fotoğrafa tıklandı mı?
    function isImageMessageClick(e) {
        const t = e.target;
        if (!t || !t.closest) return false;
        if (t.closest('#wa-pdf-viewer, #pr-pdf-viewer, #wa-fix-kit, #wa-fix-menu, #wa-fix-confirm, #wa-fix-pill')) return false;
        if (!t.closest('#main')) return false;
        if (t.closest('[data-testid*="document"], footer, header, [contenteditable="true"]')) return false;
        const lab = t.closest('[aria-label]');
        if (lab && (lab.getAttribute('aria-label') || '').length < 30 && /^(ilet|forward|yanıtla|reply|tepki|react)/i.test((lab.getAttribute('aria-label') || '').trim())) return false;
        const row = t.closest('[data-id], [role="row"], [data-testid="msg-container"]') || t.parentElement;
        if (!row) return false;
        // Mesajda büyük bir resim varsa (açıklamalı / albüm / farklı yapılar dahil) tıklamayı sahiplen:
        // WhatsApp gerçekten resim görüntüleyicisini açarsa startImageOpen devreye girer, açmazsa 2.5 sn sonra vazgeçer.
        for (const im of row.querySelectorAll('img, canvas')) {
            const r = im.getBoundingClientRect();
            if (r.width < 90 || r.height < 60) continue;           // avatar / küçük simge
            if (im.dataset && im.dataset.waOrig && Math.max(r.width, r.height) < 210) continue;   // dondurulmuş çıkartma (fotoğraflar çıkartma değildir)
            return true;
        }
        return false;
    }

    // Hata ayıklama: WhatsApp'ın resim görüntüleyicisinde ne gördüğümüzü kısaca özetle
    function viewerDebugInfo() {
        const cb = findWaCloseBtn();
        const out = ['kapat=' + (cb ? (cb.getAttribute('aria-label') || cb.tagName) : 'YOK')];
        const all = [];
        document.querySelectorAll('img, canvas, video').forEach(i => {
            const r = i.getBoundingClientRect();
            if (r.width < 150 || r.height < 100) return;
            all.push(i.tagName + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + (i.closest('#main') ? ' [#main]' : '') + (i.closest('#side') ? ' [#side]' : '') + ' ' + String(i.src || '').slice(0, 10));
        });
        out.push('büyük medya (' + all.length + '): ' + all.slice(0, 6).join(' | '));
        const dlg = Array.from(document.querySelectorAll('[role="dialog"], [data-testid*="viewer"], [data-animate-media-viewer], [data-animate-modal-body]')).slice(0, 4).map(e => e.tagName + ':' + (e.getAttribute('data-testid') || e.getAttribute('role') || ''));
        out.push('pencere öğeleri: ' + (dlg.join(', ') || 'YOK'));
        const btns = Array.from(document.querySelectorAll('button[aria-label], [role="button"][aria-label]')).filter(b => { const r = b.getBoundingClientRect(); return r.top < 140 && r.width > 0 && !b.closest('#main, #side, header'); }).slice(0, 8).map(b => b.getAttribute('aria-label'));
        out.push('üstteki düğmeler: ' + (btns.join(', ') || 'YOK'));
        return out.join('\n');
    }
    function dbgToast(text) {
        let d = document.getElementById('wa-dbg-toast');
        if (!d) { d = document.createElement('div'); d.id = 'wa-dbg-toast'; d.style.cssText = 'position:fixed;left:12px;bottom:12px;max-width:420px;z-index:2147483600;background:#3a1d1d;color:#ffb4ab;font:12px/1.4 sans-serif;padding:10px 12px;border-radius:8px;white-space:pre-wrap;box-shadow:0 4px 16px rgba(0,0,0,.6)'; document.body.appendChild(d); }
        d.textContent = text; d.style.display = 'block';
        clearTimeout(d._t); d._t = setTimeout(() => { d.style.display = 'none'; }, 15000);
    }

    function startImageOpen() {
        if (imgPendingOpen || autoPending || findWaCloseBtn()) return;
        imgPendingOpen = true;
        const t0 = Date.now();
        const iv = setInterval(() => {
            if (Date.now() - t0 > 2500) { clearInterval(iv); imgPendingOpen = false; try { console.log('[WA-PDF-OPEN] Resim önizleme: WhatsApp görüntüleyicisi açılmadı (ekranda yazı gösterilmez)\n' + viewerDebugInfo()); } catch (e) {} return; }   // açılmadı: karışma
            if (!findWaCloseBtn() || !waViewerImage()) return;
            clearInterval(iv);
            imgPendingOpen = false;
            if (waViewerHasVideo()) return;                         // video: WhatsApp kendi açsın
            openImageFromViewer();
        }, 80);
    }

    // PDF'in tüm sayfalarını canvas olarak çiz
    // Bozuk PDF onarımı: bazı PDF düzenleyiciler (ör. iLovePDF) dosyanın iç adres tablosunu bozuyor.
    // Chrome bunu sessizce düzeltir, PDF.js ise sayfayı yarıda keser. Böyle bir durum görürsek
    // dosyayı pdf-lib ile temizleyip (yalnız ekranda gösterilen kopya) bir kez daha çizeriz.
    // Normal PDF'lerde hiçbir şey değişmez. Kütüphane yoksa/onarım olmazsa eski davranış sürer.
    async function renderPdf(arrayBuffer, token) {
        let yedekKopya = null;
        try { yedekKopya = arrayBuffer.slice(0); } catch (e) {}
        let kesildi = false;
        const ilkLog = console.log;
        console.log = function () {
            try { if (typeof arguments[0] === 'string' && arguments[0].indexOf('getOperatorList - ignoring errors') >= 0) kesildi = true; } catch (e) {}
            return ilkLog.apply(this, arguments);
        };
        try {
            await renderPdfIc(arrayBuffer, token);
        } finally {
            console.log = ilkLog;
        }
        if (!kesildi || token !== renderToken || !yedekKopya || !window.PDFLib) return;
        try {
            const doc = await window.PDFLib.PDFDocument.load(yedekKopya, { ignoreEncryption: true, throwOnInvalidObject: false, updateMetadata: false });
            const duzgun = await doc.save({ useObjectStreams: false });
            if (token !== renderToken) return;
            viewerPages.textContent = '';
            resetSearch(true);
            pdfReady = false;
            await renderPdfIc(duzgun.buffer.slice(duzgun.byteOffset, duzgun.byteOffset + duzgun.byteLength), token);
        } catch (e) {
            console.log('[WA-PDF-OPEN] PDF onarılamadı:', e);
        }
    }

    async function renderPdfIc(arrayBuffer, token) {
        const lib = getPdfjs();
        if (!lib) throw new Error('PDF.js yüklenemedi');

        const loadingTask = lib.getDocument({ data: arrayBuffer });
        const pdf = await loadingTask.promise;
        if (token !== renderToken) return;

        const cssWidth = Math.max(300, Math.min(1000, viewerPages.clientWidth - 32));
        const outputScale = Math.max(window.devicePixelRatio || 1, 1.5);

        // 1) Önce tüm sayfaların boş çerçevelerini (doğru boyutta) oluştur:
        //    yerleşim sabit kalır, metin katmanı hemen eklenebilir.
        const items = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            if (token !== renderToken) return;
            const page = await pdf.getPage(i);
            const base = page.getViewport({ scale: 1 });
            const scale = cssWidth / base.width;
            const viewport = page.getViewport({ scale: scale * outputScale }); // canvas için (keskin)
            const cssViewport = page.getViewport({ scale: scale });             // metin katmanı için

            const wrap = document.createElement('div');
            wrap.className = 'wa-page';
            Object.assign(wrap.style, {
                position: 'relative',
                width: cssWidth + 'px',
                height: cssViewport.height + 'px',
                margin: '0 auto 16px auto',
                background: '#fff',
                boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
                borderRadius: '2px'
            });

            const canvas = document.createElement('canvas');
            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);
            Object.assign(canvas.style, {
                display: 'block',
                width: '100%',
                height: '100%'
            });
            wrap.appendChild(canvas);

            if (token !== renderToken) return;
            viewerPages.appendChild(wrap);
            items.push({ page, viewport, cssViewport, wrap, canvas });
            if (i === 1) viewerMsg.style.display = 'none';
        }

        // 2) Metin katmanları canvas çiziminden BAĞIMSIZ ve hızlı üretilir:
        //    seçme/arama, görüntü çizilmeden hemen çalışır.
        const textPass = (async () => {
            for (const it of items) {
                if (token !== renderToken) return;
                const tl = await addTextLayer(it.page, it.cssViewport, it.wrap);
                if (token !== renderToken) return;
                if (tl) {
                    searchPages.push(tl);
                    // Arama kutusunda yazı varsa yeni gelen sayfaları da kapsa
                    if (searchInput && searchInput.value.trim()) {
                        clearTimeout(searchTimer);
                        searchTimer = setTimeout(() => runSearch({ keep: true, scroll: false }), 200);
                    }
                }
            }
        })();

        // 3) Görüntüler (canvas) sırayla çizilir
        for (let k = 0; k < items.length; k++) {
            if (token !== renderToken) return;
            const it = items[k];
            await it.page.render({ canvasContext: it.canvas.getContext('2d'), viewport: it.viewport }).promise;
            if (k === 0) pdfReady = true;
        }
        pdfReady = true;

        await textPass;
        if (token === renderToken) {
            const total = searchPages.reduce((n, p) => n + p.texts.join('').trim().length, 0);
            if (textLayerError) {
                toast('⚠️ Metin katmanı hatası: ' + textLayerError + ' (F12 > Konsol)', 8000);
            } else if (total === 0) {
                toast('ℹ️ Bu PDF\'te seçilebilir metin yok (resim/taranmış PDF). Seçme ve arama çalışmaz.', 8000);
            }
        }
        // Her şey bitti: arama kutusunda yazı varsa, tüm sayfalar dahil yeniden ara
        if (token === renderToken && searchInput && searchInput.value.trim()) {
            runSearch({ keep: true, scroll: false });
        }
    }

    // WhatsApp'tan gelen blob'u alıp kendi önizlememizde göster
    function openInViewer(href, name) {
        showLoading();
        const token = ++renderToken;
        currentOrigHref = href;
        currentName = name || 'dosya.pdf';
        viewerTitle.textContent = '📄 ' + currentName;

        fetch(href)
            .then(r => r.blob())
            .then(b => {
                const pdfBlob = new Blob([b], { type: 'application/pdf' });
                revokeCurrent();
                currentUrl = URL.createObjectURL(pdfBlob);
                return pdfBlob.arrayBuffer();
            })
            .then(buf => renderPdf(buf, token))
            .catch(err => {
                console.log('[WA-PDF-OPEN] Önizleme hatası:', err);
                if (token === renderToken) {
                    viewerMsg.style.display = 'block';
                    viewerMsg.textContent = 'PDF gösterilemedi. "Yeni Sekmede Aç" ile deneyin.';
                }
            });
    }

    // Yazdırma sırasında: başka script'lerin/WhatsApp'ın stilleri ne derse desin sadece bizim önizleme görünsün.
    // (satır içi !important, sayfadaki hiçbir stil dosyası tarafından ezilemez)
    let printRestore = null;
    function printWithGuard() {
        if (!viewerEl) return;
        if (printRestore) printRestore();
        const saved = [];
        Array.from(document.body.children).forEach(el => {
            if (el === viewerEl) return;
            saved.push([el, el.style.getPropertyValue('display'), el.style.getPropertyPriority('display')]);
            el.style.setProperty('display', 'none', 'important');
        });
        const vs = ['display', 'position', 'background'].map(k => [k, viewerEl.style.getPropertyValue(k), viewerEl.style.getPropertyPriority(k)]);
        viewerEl.style.setProperty('display', 'block', 'important');
        viewerEl.style.setProperty('position', 'static', 'important');
        viewerEl.style.setProperty('background', '#fff', 'important');
        const restore = () => {
            window.removeEventListener('afterprint', restore);
            printRestore = null;
            saved.forEach(x => { if (x[1]) x[0].style.setProperty('display', x[1], x[2]); else x[0].style.removeProperty('display'); });
            vs.forEach(x => { if (x[1]) viewerEl.style.setProperty(x[0], x[1], x[2]); else viewerEl.style.removeProperty(x[0]); });
        };
        printRestore = restore;
        window.addEventListener('afterprint', restore);
        window.print();
    }

    // Temiz yazdırma: WhatsApp'ın koca sayfasını değil, yalnız PDF sayfalarının resimlerini içeren küçük görünmez çerçeveyi yazdırır.
    // (Büyük/resimli PDF'lerde Chrome koca sayfanın önizlemesini çıkaramayıp "Yazdırma önizleme başarısız oldu" diyordu)
    let printFrame = null;
    function printViaFrame(onFail) {
        const canvases = Array.from(document.querySelectorAll('#wa-pdf-pages .wa-page canvas')).filter(c => c.width > 0 && c.height > 0);
        if (!canvases.length) { onFail(); return; }
        if (printFrame) { try { printFrame.remove(); } catch (e) { /* sessizce geç */ } printFrame = null; }
        const urls = [];
        const temizle = () => {
            urls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { /* sessizce geç */ } });
            if (printFrame) { try { printFrame.remove(); } catch (e) { /* sessizce geç */ } printFrame = null; }
        };
        let bitti = false;
        const basarisiz = () => { if (bitti) return; bitti = true; temizle(); onFail(); };
        Promise.all(canvases.map(c => new Promise((res, rej) => {
            try { c.toBlob(b => { if (!b) rej(new Error('blob')); else { const u = URL.createObjectURL(b); urls.push(u); res(u); } }, 'image/jpeg', 0.95); } catch (e) { rej(e); }
        }))).then(list => {
            const fr = document.createElement('iframe');
            fr.setAttribute('aria-hidden', 'true');
            fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
            printFrame = fr;
            document.body.appendChild(fr);
            const doc = fr.contentDocument;
            doc.open();
            doc.write('<!doctype html><html><head><meta charset="utf-8"><style>@page{margin:0}html,body{margin:0;padding:0;background:#fff}img{display:block;width:100%;height:auto;max-height:100vh;object-fit:contain;break-after:page;page-break-after:always;break-inside:avoid}img:last-child{break-after:auto;page-break-after:auto}</style></head><body></body></html>');
            doc.close();
            let kalan = list.length, bozuk = false;
            const hazir = () => {
                if (bitti) return;
                if (bozuk) { basarisiz(); return; }
                bitti = true;
                const w = fr.contentWindow;
                const son = () => { try { w.removeEventListener('afterprint', son); } catch (e) { /* sessizce geç */ } setTimeout(temizle, 500); };
                try { w.addEventListener('afterprint', son); } catch (e) { /* sessizce geç */ }
                setTimeout(temizle, 10 * 60 * 1000);   // yedek temizlik
                // Çerçeveden yazdırma bazı ortamlarda (ör. eklenti) sessizce hiçbir şey yapmayabiliyor:
                // 2 sn içinde yazdırma başlamadıysa çalıştığı bilinen eski yönteme (sayfa içi yazdırma) geç.
                let basladi = false;
                const ob = () => { basladi = true; };
                try { w.addEventListener('beforeprint', ob); window.addEventListener('beforeprint', ob); } catch (e) { /* sessizce geç */ }
                setTimeout(() => {
                    try { w.removeEventListener('beforeprint', ob); window.removeEventListener('beforeprint', ob); } catch (e) { /* sessizce geç */ }
                    if (!basladi) { temizle(); onFail(); }
                }, 2000);
                try { w.focus(); w.print(); } catch (e) { basladi = true; temizle(); onFail(); }
            };
            list.forEach(u => {
                const im = doc.createElement('img');
                im.onload = () => { if (--kalan === 0) hazir(); };
                im.onerror = () => { bozuk = true; if (--kalan === 0) hazir(); };
                im.src = u;
                doc.body.appendChild(im);
            });
        }).catch(basarisiz);
    }

    let printBusy = false;
    function printPdf() {
        if (printBusy) return;                       // üst üste basılırsa ikinci yazdırmayı engelle
        printBusy = true;
        setTimeout(() => { printBusy = false; }, 3000);
        if (pdfReady) {
            const n = document.querySelectorAll('#wa-pdf-pages .wa-page canvas').length;
            // Normal PDF'ler: anında, çalıştığı bilinen yöntemle yazdır.
            // Çok sayfalı (büyük) PDF'ler: temiz çerçeveyle dene, olmazsa aynı yönteme geç.
            if (n > 12) printViaFrame(printWithGuard);
            else printWithGuard();
        } else if (currentUrl) {
            window.open(currentUrl, '_blank');
        }
    }

    function downloadPdf() {
        const url = currentUrl || currentOrigHref;
        if (!url) return;
        const a = document.createElement('a');
        a.href = url;
        a.download = currentName;
        a.style.display = 'none';
        document.body.appendChild(a);
        // Orijinal click: bizim yakalamamıza takılmadan gerçekten indirir
        origClick.call(a);
        setTimeout(() => a.remove(), 1000);
    }

    function openInTab() {
        const url = currentUrl || currentOrigHref;
        if (url) window.open(url, '_blank');
    }

    // Klavye: Ctrl+F -> PDF içinde ara, Esc -> aramayı temizle / önizlemeyi kapat
    // (sadece gerçek kullanıcı tuşu)
    window.addEventListener('keydown', function (e) {
        if (!e.isTrusted) return;
        if (!isViewerOpen()) return;

        if (imageMode && !e.ctrlKey && !e.metaKey && !e.altKey) {
            if (e.key === '+' || e.key === '=') { e.preventDefault(); e.stopPropagation(); zoomBy(1.25); return; }
            if (e.key === '-' || e.key === '_') { e.preventDefault(); e.stopPropagation(); zoomBy(1 / 1.25); return; }
            if (e.key === '0') { e.preventDefault(); e.stopPropagation(); imgZoom = 'fit'; applyZoom(); updateZoomLabel(); return; }
        }

        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyF' || (e.key || '').toLowerCase() === 'f')) {
            e.stopPropagation();
            e.preventDefault();
            if (searchInput) {
                searchInput.focus();
                searchInput.select();
            }
            return;
        }

        // Ctrl+A: arama kutusunda değilsek sadece PDF metnini seç (WhatsApp sayfasını değil)
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyA' && document.activeElement !== searchInput) {
            e.stopPropagation();
            e.preventDefault();
            selectAllText();
            return;
        }

        // Ctrl+C: seçili PDF metnini kopyala (arama kutusundayken normal davranış)
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyC' && document.activeElement !== searchInput && !isCollapsed()) {
            e.stopPropagation();
            e.preventDefault();
            copySelection();
            return;
        }

        if (e.key === 'Escape') {
            e.stopPropagation();
            e.preventDefault();
            // Seçim varsa önce seçimi kaldır
            if (cs && document.activeElement !== searchInput) {
                clearSel();
                return;
            }
            // Arama kutusundayken ve yazı varsa önce aramayı temizle
            if (searchInput && document.activeElement === searchInput && searchInput.value) {
                searchInput.value = '';
                runSearch({});
                return;
            }
            hideViewer();
        }
    }, true);

    // ============================================================
    // İNDİRME YAKALAMA (mevcut mantık korunuyor)
    // ============================================================
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
        if (isPdfDownload(this)) {
            console.log('[WA-PDF-OPEN] PDF indirme yakalandı, önizlemede açılıyor:', this.download);
            openInViewer(this.href, this.download);
            // WhatsApp'ın kendi önizlemesini kapat
            if (typeof window.__waPdfClosePreview === 'function') {
                setTimeout(window.__waPdfClosePreview, 150);
            }
            return;
        }
        return origClick.apply(this, arguments);
    };

    const origDispatch = HTMLAnchorElement.prototype.dispatchEvent;
    HTMLAnchorElement.prototype.dispatchEvent = function (event) {
        if (event && event.type === 'click' && isPdfDownload(this)) {
            console.log('[WA-PDF-OPEN] PDF indirme (dispatchEvent) yakalandı, önizlemede açılıyor:', this.download);
            openInViewer(this.href, this.download);
            if (typeof window.__waPdfClosePreview === 'function') {
                setTimeout(window.__waPdfClosePreview, 150);
            }
            return true;
        }
        return origDispatch.apply(this, arguments);
    };

    console.log('[WA-PDF-OPEN] Aktif: PDF\'e tıklayınca kendi önizlememiz açılacak.');

    // ============================================================
    // WhatsApp önizlemesindeki İndir butonunu bul
    // ============================================================
    function findDownloadButton() {
        return document.querySelector('button[aria-label="İndir"]')
            || document.querySelector('[data-icon="ic-download"]')?.closest('button')
            || document.querySelector('[aria-label*="ndir"]');
    }

    // ============================================================
    // Sohbette PDF baloncuğuna direkt tıklayınca otomatik aç
    // ============================================================
    let autoPending = false;
    let autoTimer = null;

    // WhatsApp'ın kendi önizlemesinin Kapat düğmesini bul (bizim önizlememizdekini hariç tut)
    function findWaCloseBtn() {
        const sels = [
            '[data-icon="x-viewer"]',
            'button[aria-label="Kapat"]', '[role="button"][aria-label="Kapat"]',
            'button[aria-label="Close"]', '[role="button"][aria-label="Close"]'
        ];
        for (const sel of sels) {
            for (const el of document.querySelectorAll(sel)) {
                if (el.closest('#wa-pdf-viewer')) continue;
                return el.closest('button, [role="button"]') || el;
            }
        }
        return null;
    }

    let waCloseTimer = null;

    // Gerçek fare tıklamasını taklit et (bazı düğmeler sadece click() ile kapanmaz)
    function realClick(el) {
        const r = el.getBoundingClientRect();
        const o = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
        try { el.dispatchEvent(new PointerEvent('pointerdown', o)); } catch (e) {}
        el.dispatchEvent(new MouseEvent('mousedown', o));
        try { el.dispatchEvent(new PointerEvent('pointerup', o)); } catch (e) {}
        el.dispatchEvent(new MouseEvent('mouseup', o));
        el.dispatchEvent(new MouseEvent('click', o));
    }

    function sendEscape() {
        const ev = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
        [document.activeElement, document.body, document, window].forEach(t => {
            try { if (t) { t.dispatchEvent(new KeyboardEvent('keydown', ev)); t.dispatchEvent(new KeyboardEvent('keyup', ev)); } } catch (e) {}
        });
    }

    // WhatsApp önizlemesini kapat: kapanana kadar (~4 sn) sırayla dener:
    //   1-3. deneme: düğmeye click(), 4-6: gerçek fare olayları, 7+: Escape (önizleme hâlâ açıkken)
    // force=true ise (önizleme kesin açık) düğme bulunamazsa da bir kez Escape gönderir.
    function closePreviewUntilGone(force) {
        clearInterval(waCloseTimer);
        let n = 0;
        const attempt = () => {
            const btn = findWaCloseBtn();
            if (!btn) return false;
            n++;
            if (n <= 3) btn.click();
            else if (n <= 6) realClick(btn);
            else { realClick(btn); sendEscape(); }
            return true;
        };
        if (!attempt() && force === true) sendEscape();
        let tick = 0;
        waCloseTimer = setInterval(() => {
            if (++tick > 20 || !findWaCloseBtn()) { clearInterval(waCloseTimer); return; }
            attempt();
        }, 200);
    }
    // PDF'i yakalayınca (önizleme kesin açık) force ile, bizim Kapat'ımızda force'suz çağrılır
    window.__waPdfClosePreview = function () { closePreviewUntilGone(true); };
    window.__waPdfCloseAfterOurClose = function () { closePreviewUntilGone(false); };

    // Tıklanan öğe SADECE PDF kartının (document-thumb) içindeyse true.
    // İlet butonu ("Medyayı ilet") balonun dışında olduğu için hiçbir zaman eşleşmez.
    function isPdfBubble(target) {
        if (!target || !target.closest) return false;
        if (target.closest('#wa-pdf-viewer')) return false;

        // Güvenlik: etiketinde "ilet / forward" geçen her şeyi ele
        const labelled = target.closest('[aria-label]');
        if (labelled && /ilet|forward/i.test(labelled.getAttribute('aria-label') || '')) return false;

        // Sadece PDF kartının kendisi
        const thumb = target.closest('[data-testid="document-thumb"]');
        if (!thumb) return false;

        // Bu kart gerçekten PDF mi?
        const title = thumb.getAttribute('title') || '';
        if (/\.pdf/i.test(title)) return true;
        if (thumb.querySelector('[data-icon="document-PDF-icon"], [data-icon*="pdf" i]')) return true;
        const nameEl = thumb.querySelector('span[dir="auto"]');
        if (nameEl && /\.pdf\s*$/i.test(nameEl.textContent || '')) return true;
        return false;
    }

    // Önizleme açılana kadar bekle, İndir butonuna bas
    function startAutoOpen() {
        if (autoPending) return;
        autoPending = true;
        const startedAt = Date.now();
        console.log('[WA-PDF-OPEN] PDF baloncuğuna tıklandı, önizlemedeki İndir butonu bekleniyor...');

        // Kendi yükleniyor ekranımızı hemen göster; WhatsApp önizlemesi görünmesin
        showLoading();

        clearInterval(autoTimer);
        autoTimer = setInterval(() => {
            if (Date.now() - startedAt > 10000) {
                clearInterval(autoTimer);
                autoPending = false;
                console.log('[WA-PDF-OPEN] Zaman aşımı: İndir butonu bulunamadı.');
                // Hiçbir şey yakalanmadıysa yükleniyor ekranını kaldır
                if (!currentUrl) hideViewer();
                return;
            }
            const dl = findDownloadButton();
            const previewOpen = document.querySelector('[data-icon="x-viewer"]')
                || document.querySelector('button[aria-label="Kapat"]')
                || document.querySelector('button[aria-label="Close"]');
            if (dl && previewOpen) {
                clearInterval(autoTimer);
                setTimeout(() => {
                    dl.click();      // -> yakalama kendi önizlememizi açar
                    autoPending = false;
                }, 150);
            }
        }, 150);
    }

    document.addEventListener('click', function (e) {
        if (!e.isTrusted || e.shiftKey) return;   // Shift+tık = Özetle için mesaj seçme
        if (isPdfBubble(e.target)) startAutoOpen();
        else if (isImageMessageClick(e)) startImageOpen();
    }, true);

    // ============================================================
    // +90 NUMARA KOPYALAMA (ayrı blok; document-start'ta body hazır olunca başlar)
    // ============================================================
    (function () {
        function init() {
            // Stil
            const style = document.createElement('style');
            style.textContent = `
                .tm-numara-btn {
                    display:inline-block;
                    background:#e7f1ff;
                    border:1px solid #bcd3ff;
                    padding:3px 6px;
                    border-radius:6px;
                    cursor:pointer;
                    margin:1px 2px;
                    font-weight:500;
                    color:#075E54;
                    user-select:none;
                }

                .tm-numara-btn:hover {
                    background:#d0e6ff;
                }
            `;
            document.head.appendChild(style);

            const PHONE_SPLIT = /(\+90\s*\d[\d\s-]{8,})/g;   // split için (capture group)
            const PHONE_TEST  = /\+90\s*\d[\d\s-]{8,}/;      // test için (global değil, lastIndex sorunu yok)

            // Dokunulmaması gereken alanlar
            const SKIP_SELECTOR = [
                '.tm-numara-btn',
                '#wa-pdf-viewer',            // PDF önizlemesinin metin katmanına dokunma
                '#wa-fix-menu',
                '#wa-notes-panel',           // kayıtlı notlardaki +90'lar düğmeye dönüşmesin
                'script',
                'style',
                'textarea',
                'input',
                '[contenteditable="true"]', // mesaj yazma kutusu
                '#pane-side'                // sol sohbet listesi (tıklayınca sohbet açılsın diye)
            ].join(',');

            function processNode(root) {
                if (!root || root.nodeType !== 1) return;

                const walker = document.createTreeWalker(
                    root,
                    NodeFilter.SHOW_TEXT,
                    {
                        acceptNode(n) {
                            if (!n.nodeValue || n.nodeValue.indexOf('+90') === -1) {
                                return NodeFilter.FILTER_REJECT;
                            }
                            if (!PHONE_TEST.test(n.nodeValue)) {
                                return NodeFilter.FILTER_REJECT;
                            }
                            const parent = n.parentElement;
                            if (!parent || parent.closest(SKIP_SELECTOR)) {
                                return NodeFilter.FILTER_REJECT;
                            }
                            return NodeFilter.FILTER_ACCEPT;
                        }
                    }
                );

                const textNodes = [];
                let node;
                while ((node = walker.nextNode())) {
                    textNodes.push(node);
                }

                textNodes.forEach(textNode => {
                    if (!textNode.parentNode) return;

                    const fragment = document.createDocumentFragment();
                    const parts = textNode.nodeValue.split(PHONE_SPLIT);

                    parts.forEach(part => {
                        if (!part) return;

                        if (PHONE_TEST.test(part)) {
                            const btn = document.createElement('span');
                            btn.className = 'tm-numara-btn';

                            // +90 kaldırılır, boşluklar korunur
                            const copyNumber = part
                                .replace(/^\+90\s*/, '')
                                .trim();

                            btn.dataset.copy = copyNumber;
                            btn.dataset.original = part;
                            btn.textContent = part;

                            fragment.appendChild(btn);
                        } else {
                            fragment.appendChild(document.createTextNode(part));
                        }
                    });

                    textNode.parentNode.replaceChild(fragment, textNode);
                });
            }

            // Çok sık tetiklenmesin diye toplu işleme
            const pending = new Set();
            let scheduled = false;

            function schedule(node) {
                pending.add(node);
                if (scheduled) return;
                scheduled = true;
                setTimeout(() => {
                    scheduled = false;
                    const nodes = Array.from(pending);
                    pending.clear();
                    nodes.forEach(n => {
                        if (n.isConnected) processNode(n);
                    });
                }, 150);
            }

            // İlk yükleme
            processNode(document.body);

            // Yeni içerikleri izle (mesaj, başlık, kişi paneli vb.)
            const observer = new MutationObserver(mutations => {
                for (const mutation of mutations) {

                    mutation.addedNodes.forEach(node => {
                        if (node.nodeType === 1) {
                            if (node.classList && node.classList.contains('tm-numara-btn')) return;
                            schedule(node);
                        } else if (node.nodeType === 3 && node.parentElement) {
                            schedule(node.parentElement);
                        }
                    });

                    // Mevcut metin değişirse (ör. başlık güncellenirse)
                    if (mutation.type === 'characterData' && mutation.target.parentElement) {
                        schedule(mutation.target.parentElement);
                    }
                }
            });

            observer.observe(document.body, {
                childList: true,
                subtree: true,
                characterData: true
            });

            // Tıklayınca kopyala
            document.addEventListener('click', async e => {

                const btn = e.target.closest('.tm-numara-btn');
                if (!btn) return;

                e.preventDefault();
                e.stopPropagation();

                const copyText = btn.dataset.copy;

                try {

                    await navigator.clipboard.writeText(copyText);

                    const originalText = btn.dataset.original;

                    btn.textContent = `✓ ${copyText}`;
                    btn.style.background = '#c8f7c5';

                    setTimeout(() => {
                        btn.textContent = originalText;
                        btn.style.background = '#e7f1ff';
                    }, 1500);

                } catch (err) {
                    alert('Kopyalama başarısız!');
                }
            }, true);


        }
        if (document.body) init();
        else document.addEventListener('DOMContentLoaded', init, { once: true });
    })();

    // ============================================================
    // SAĞ TIK > SORUNLARI ÇÖZ (komple kökten yenileme)
    // Service worker + Cache Storage temizlenir, sonra sayfa yeniden yüklenir.
    // Oturum (giriş/sohbetler) silinmez. Shift+sağ tık = normal tarayıcı menüsü.
    // WhatsApp'ın kendi sağ tık menüsünü açtığı yerlerde (mesaj/sohbet) karışmaz.
    // ============================================================
    (function () {
        let menu = null;

        let pill = null;
        function hideMenu() { if (menu) menu.style.display = 'none'; if (pill) pill.style.display = 'none'; }

        async function cleanup() {
            try {
                if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    await Promise.all(regs.map(r => r.unregister().catch(() => {})));
                }
            } catch (e) {}
            try {
                if (window.caches && caches.keys) {
                    const keys = await caches.keys();
                    await Promise.all(keys.map(k => caches.delete(k).catch(() => {})));
                }
            } catch (e) {}
        }

        async function hardReload(label) {
            if (label) label.textContent = '⏳ Temizleniyor...';
            await Promise.race([cleanup(), new Promise(r => setTimeout(r, 3000))]);
            location.reload();
        }

        function makeItem(text, onClick) {
            const it = document.createElement('div');
            it.textContent = text;
            Object.assign(it.style, {
                padding: '9px 16px', cursor: 'pointer', whiteSpace: 'nowrap',
                color: '#e9edef', fontSize: '14px', fontFamily: 'sans-serif'
            });
            it.addEventListener('mouseenter', () => { it.style.background = '#2a3942'; });
            it.addEventListener('mouseleave', () => { it.style.background = 'transparent'; });
            it.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); onClick(it); });
            return it;
        }

        function buildMenu() {
            menu = document.createElement('div');
            menu.id = 'wa-fix-menu';
            Object.assign(menu.style, {
                position: 'fixed', zIndex: 2147483647, display: 'none', minWidth: '230px',
                background: '#233138', border: '1px solid #3b4a54', borderRadius: '10px',
                boxShadow: '0 6px 24px rgba(0,0,0,0.5)', padding: '6px 0', overflow: 'hidden'
            });
            menu.addEventListener('mousedown', e => e.preventDefault());
            menu.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
            menu.appendChild(makeItem('🛠️ Sorunları Çöz (Komple Yenile)', () => { hideMenu(); confirmHardReload(); }));
            menu.appendChild(makeItem('🔄 Normal Yenile (F5)', () => location.reload()));
            document.body.appendChild(menu);
        }

        function isEditable(n) {
            return !!(n && n.closest && n.closest('input, textarea, [contenteditable="true"], [contenteditable=""]'));
        }

        // Sohbet içinde (mesaj üstü dahil) HER sağ tıkta çalışır:
        //  - WhatsApp kendi menüsünü açtıysa (veya olayı yuttuysa): imlecin yanında küçük "Sorunları çöz" düğmesi
        //  - Açmadıysa: kendi menümüz (Sorunları Çöz / Normal Yenile)
        function showPill(x, y) {
            if (!document.body) return;
            if (!pill || !document.body.contains(pill)) {
                pill = document.createElement('div');
                pill.id = 'wa-fix-pill';
                pill.textContent = '🛠️ Sorunları çöz';
                Object.assign(pill.style, {
                    position: 'fixed', zIndex: 2147483647, display: 'none', padding: '9px 14px',
                    background: '#233138', color: '#e9edef', border: '1px solid #3b4a54', borderRadius: '10px',
                    boxShadow: '0 6px 24px rgba(0,0,0,0.5)', cursor: 'pointer', fontSize: '14px',
                    fontFamily: 'sans-serif', whiteSpace: 'nowrap', userSelect: 'none'
                });
                pill.addEventListener('mousedown', e => e.preventDefault());
                pill.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
                pill.addEventListener('mouseenter', () => { pill.style.background = '#2a3942'; });
                pill.addEventListener('mouseleave', () => { pill.style.background = '#233138'; });
                pill.addEventListener('click', e => {
                    e.preventDefault(); e.stopPropagation();
                    hideMenu();
                    confirmHardReload();
                });
                document.body.appendChild(pill);
            }
            pill.textContent = '🛠️ Sorunları çöz';
            pill.style.display = 'block';
            const w = pill.offsetWidth, h = pill.offsetHeight;
            let left = x - w - 10, top = y;
            if (left < 4) { left = x; top = y - h - 10; }          // solda yer yoksa imlecin üstüne
            pill.style.left = Math.max(4, Math.min(left, window.innerWidth - w - 4)) + 'px';
            pill.style.top = Math.max(4, Math.min(top, window.innerHeight - h - 4)) + 'px';
            clearTimeout(showPill._t);
            showPill._t = setTimeout(() => { if (pill) pill.style.display = 'none'; }, 8000);
        }

        function showOwnMenu(x, y) {
            if (!menu || !document.body.contains(menu)) buildMenu();
            menu.style.display = 'block';
            const w = menu.offsetWidth, h = menu.offsetHeight;
            menu.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 4)) + 'px';
            menu.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 4)) + 'px';
        }


        window.addEventListener('mousedown', function (e) {
            if (menu && menu.contains(e.target)) return;
            if (pill && pill.contains(e.target)) return;
            hideMenu();
        }, true);
        window.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideMenu(); }, true);
        window.addEventListener('blur', hideMenu);
        window.addEventListener('resize', hideMenu);
        window.addEventListener('wheel', hideMenu, { passive: true, capture: true });

        // ---- Genel onay penceresi ----
        function askConfirm(title, text, yesLabel, yesBg, onYes) {
            if (document.getElementById('wa-fix-confirm') || !document.body) return;
            const ov = document.createElement('div');
            ov.id = 'wa-fix-confirm';
            Object.assign(ov.style, {
                position: 'fixed', top: '0', left: '0', right: '0', bottom: '0', zIndex: 2147483647,
                background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: 'sans-serif'
            });
            const box = document.createElement('div');
            Object.assign(box.style, {
                background: '#233138', color: '#e9edef', borderRadius: '14px', padding: '22px 24px',
                width: '420px', maxWidth: '90%', boxShadow: '0 10px 40px rgba(0,0,0,0.6)', border: '1px solid #3b4a54'
            });
            const h = document.createElement('div');
            h.textContent = title;
            Object.assign(h.style, { fontSize: '16px', fontWeight: 'bold', marginBottom: '10px' });
            const t = document.createElement('div');
            t.textContent = text;
            Object.assign(t.style, { fontSize: '14px', lineHeight: '1.55', color: '#aebac1', marginBottom: '18px', whiteSpace: 'pre-line' });
            const row = document.createElement('div');
            Object.assign(row.style, { display: 'flex', justifyContent: 'flex-end', gap: '8px' });
            function mk(label, bg) {
                const x = document.createElement('button');
                x.textContent = label;
                Object.assign(x.style, {
                    padding: '9px 16px', background: bg, color: '#fff', border: 'none', borderRadius: '8px',
                    fontSize: '13px', fontWeight: 'bold', cursor: 'pointer'
                });
                return x;
            }
            const no = mk('Vazgeç', '#2a3942');
            const yes = mk(yesLabel, yesBg);
            function close() { ov.remove(); document.removeEventListener('keydown', onKey, true); }
            function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }
            no.addEventListener('click', close);
            yes.addEventListener('click', () => onYes(yes, close, no));
            ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
            ov.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
            document.addEventListener('keydown', onKey, true);
            row.appendChild(no); row.appendChild(yes);
            box.appendChild(h); box.appendChild(t); box.appendChild(row);
            ov.appendChild(box);
            document.body.appendChild(ov);
        }

        function confirmHardReload() {
            askConfirm('🛠️ Sayfa kökten yenilenecek, emin misin?',
                'Açık sohbetinde yarım kalan işler gidebilir (yazdığın ama göndermediğin mesaj, seçili dosya vb.). Önbellek temizlenip WhatsApp baştan yüklenecek. Giriş ve sohbetlerin silinmez.',
                'Evet, yenile', '#c0392b',
                (yes, close, no) => { yes.textContent = '⏳ Yenileniyor...'; yes.disabled = true; no.disabled = true; hardReload(null); });
        }

        // ---- HAFİF MOD: animasyon/geçiş/bulanıklık efektlerini kapatır (kasmayı azaltır) ----
        const PERF_CSS = '*,*::before,*::after{animation-duration:.001s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:.001s!important;transition-delay:0s!important;scroll-behavior:auto!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}#main [role="row"]{content-visibility:auto;contain-intrinsic-size:auto 70px}*:not(:focus):not(:focus-visible):not(:focus-within){box-shadow:none!important;text-shadow:none!important}[data-asset-chat-background-dark],[data-asset-chat-background-light]{background-image:none!important}[data-asset-chat-background-dark]::before,[data-asset-chat-background-light]::before{display:none!important}';

        function perfOn() {
            try { return localStorage.getItem('wa_perf2') !== '0'; } catch (e) { return true; }   // varsayılan: AÇIK (⚡ ile kapatılabilir)
        }

        function applyPerf() {
            let st = document.getElementById('wa-perf-style');
            if (perfOn()) {
                if (!st) {
                    st = document.createElement('style');
                    st.id = 'wa-perf-style';
                    st.textContent = PERF_CSS;
                    (document.head || document.documentElement).appendChild(st);
                }
            } else if (st) {
                st.remove();
            }
            if (!perfOn()) {
                document.querySelectorAll('[data-wa-svgfrozen]').forEach(c => c.remove());
                document.querySelectorAll('svg[data-wa-svg]').forEach(sv => { sv.style.removeProperty('display'); delete sv.dataset.waSvg; delete sv.dataset.waSvgT; });
                document.querySelectorAll('[data-wa-hid]').forEach(el => { el.style.visibility = ''; delete el.dataset.waHid; });
                document.querySelectorAll('[data-wa-bg-orig]').forEach(el => { el.style.backgroundImage = el.dataset.waBgOrig; delete el.dataset.waBgOrig; delete el.dataset.waBg; });
                document.querySelectorAll('img[data-wa-orig]').forEach(i => { i.src = i.dataset.waOrig; delete i.dataset.waOrig; delete i.dataset.waChk; });
            }
            const pb = document.getElementById('wa-fix-perf');
            if (pb) {
                pb.style.opacity = perfOn() ? '1' : '0.45';
                pb.title = perfOn() ? 'Hafif mod AÇIK: animasyonlar kapalı, GIF/çıkartmalar donuk (tıkla: kapat)' : 'Hafif mod KAPALI (tıkla: aç)';
            }
        }

        function fixToast(msg, ms) {
            if (!document.body) return;
            let t = document.getElementById('wa-fix-toast');
            if (!t) {
                t = document.createElement('div');
                t.id = 'wa-fix-toast';
                Object.assign(t.style, {
                    position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)',
                    background: '#111b21', color: '#e9edef', padding: '12px 18px', borderRadius: '12px',
                    fontSize: '14px', lineHeight: '1.5', fontFamily: 'sans-serif', textAlign: 'center', whiteSpace: 'pre-line',
                    boxShadow: '0 6px 24px rgba(0,0,0,0.6)', border: '1px solid #3b4a54',
                    zIndex: 2147483647, maxWidth: '420px', pointerEvents: 'none'
                });
                document.body.appendChild(t);
            }
            t.textContent = msg;
            t.style.display = 'block';
            clearTimeout(fixToast._t);
            fixToast._t = setTimeout(() => { t.style.display = 'none'; }, ms || 6000);
        }

        function togglePerf() {
            if (perfOn()) {
                try { localStorage.setItem('wa_perf2', '0'); } catch (e) {}
                applyPerf();
                fixToast('⚡ Hafif Mod KAPALI\nAnimasyonlar ve GIF\'ler WhatsApp\'ın normal haline döndü. (Durmuş GIF\'ler sohbeti yeniden açınca düzelir.)', 7000);
                return;
            }
            askConfirm('⚡ Hafif Mod açılsın mı?',
                'Bu olacak:\n• Animasyonlar, geçiş ve bulanıklık efektleri kapanır (WhatsApp daha az kasar)\n• Sohbetteki GIF, animasyonlu çıkartma ve otomatik oynayan videolar oynamaz, görünür ama donuk kalır\n• GIF\'e tıklayıp büyük görüntüleyiciyi açarsan oynar\n• Sesli videolar ve sesli mesajlar etkilenmez\n• İstediğin zaman ⚡\'a tekrar tıklayıp kapatabilirsin',
                'Evet, aç', '#25D366',
                (yes, close) => {
                    try { localStorage.setItem('wa_perf2', '1'); } catch (e) {}
                    applyPerf();
                    close();
                    fixToast('⚡ Hafif Mod AÇIK\nGIF ve animasyonlu çıkartmalar artık görünür ama hareket etmez, efektler kapalı. Kapatmak için ⚡\'a tekrar tıkla.', 6000);
                });
        }

        // GIF'ler WhatsApp'ta aslında sessiz, otomatik oynayan <video>'dur. Sohbetteki bu "GIF video"ları
        // hiç oynatmıyoruz (donuk kalır). Tıklayıp büyük görüntüleyiciyi açınca normal oynar.
        function isViewerVideo(v) {
            let el = v.parentElement, d = 0;
            while (el && d++ < 15) {
                if (el.id === 'app' || el === document.body) break;
                if (el.id === 'main' || el.id === 'side') return false;   // sohbet alanındayız: görüntüleyici değil
                const r = el.getBoundingClientRect();
                if (r.width >= window.innerWidth * 0.9 && r.height >= window.innerHeight * 0.9 &&
                    !el.querySelector('#main, #pane-side, #side')) return true;     // tam ekran görüntüleyici
                el = el.parentElement;
            }
            return false;
        }

        function shouldStop(v) {
            try {
                if (!perfOn() || !v || v.tagName !== 'VIDEO') return false;
                if (v.controls) return false;
                return !isViewerVideo(v);
            } catch (e) { return false; }
        }

        function stopGif(v) {
            try {
                if (!shouldStop(v)) return;
                v.autoplay = false; v.loop = false;
                v.removeAttribute('autoplay'); v.removeAttribute('loop');
                if (!v.paused) v.pause();
            } catch (e) {}
        }

        // 1) Kaynağında engelle: sessiz GIF-video için play() hiçbir şey yapmasın
        try {
            const origPlay = HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play = function () {
                if (shouldStop(this)) return Promise.resolve();
                return origPlay.apply(this, arguments);
            };
        } catch (e) {}
        // 2) autoplay özelliğiyle başlayanları yakala
        window.addEventListener('play', e => stopGif(e.target), true);
        // 3) Zaten oynayanları süpür
        setInterval(() => { if (!document.hidden && perfOn()) document.querySelectorAll('video').forEach(stopGif); }, 1500);

        // ---- Animasyonlu resimler (GIF / animasyonlu çıkartma / APNG): o anki kareyi donuk resme çevir ----
        async function isAnimatedSrc(src) {
            try {
                const res = await fetch(src);
                const reader = res.body.getReader();
                const r = await reader.read();
                try { reader.cancel(); } catch (e) {}
                if (!r.value) return false;
                const b = r.value.subarray(0, Math.min(r.value.length, 512));
                let str = '';
                for (let i = 0; i < b.length; i++) str += String.fromCharCode(b[i]);
                if (str.startsWith('GIF8')) return true;
                if (str.startsWith('RIFF') && str.substr(8, 4) === 'WEBP') return str.includes('ANIM');
                if (str.startsWith('\x89PNG')) return str.includes('acTL');
                return false;
            } catch (e) { return null; }      // okunamadı: bilinmiyor
        }

        function freezeImg(img) {
            try {
                if (!img.naturalWidth) return;
                const c = document.createElement('canvas');
                c.width = img.naturalWidth; c.height = img.naturalHeight;
                c.getContext('2d').drawImage(img, 0, 0);
                const url = c.toDataURL('image/png');
                img.dataset.waOrig = img.src;
                img.dataset.waChk = url;
                img.src = url;
            } catch (e) {}
        }

        // Bazı çıkartma/GIF'ler <img> yerine CSS arka plan resmi olarak gösterilebilir
        function freezeBgEl(el, src) {
            return new Promise(resolve => {
                try {
                    const im = new Image();
                    im.onload = () => {
                        try {
                            const c = document.createElement('canvas');
                            c.width = im.naturalWidth; c.height = im.naturalHeight;
                            c.getContext('2d').drawImage(im, 0, 0);
                            const url = c.toDataURL('image/png');
                            el.dataset.waBgOrig = el.style.backgroundImage || '';
                            el.style.setProperty('background-image', 'url("' + url + '")', 'important');
                            el.dataset.waBg = url;
                        } catch (e) {}
                        resolve();
                    };
                    im.onerror = () => resolve();
                    im.src = src;
                } catch (e) { resolve(); }
            });
        }

        const bgSeen = new WeakSet();
        async function scanBgs(root) {
            let budget = 300;                              // her turda en fazla 300 yeni öğe
            for (const el of root.querySelectorAll('div, span')) {
                if (!perfOn() || budget <= 0) break;
                if (bgSeen.has(el)) continue;
                bgSeen.add(el); budget--;
                if (el.closest('[data-testid*="document"]')) continue;     // PDF/belge kartlarına dokunma
                let bi = '';
                try { bi = getComputedStyle(el).backgroundImage; } catch (e) { continue; }
                if (!bi || bi === 'none') continue;
                const m = /url\(["']?([^"')]+)["']?\)/.exec(bi);
                if (!m) continue;
                const src = m[1];
                if (src.startsWith('data:')) continue;
                if ((await isAnimatedSrc(src)) === true) await freezeBgEl(el, src);
            }
        }

        let imgBusy = false;
        async function scanImgs() {
            if (imgBusy || !perfOn()) return;
            const root = document.querySelector('#main');
            if (!root) return;
            imgBusy = true;
            try {
                for (const img of root.querySelectorAll('img[src]')) {
                    if (!perfOn()) break;
                    const src = img.src;
                    if (img.closest('[data-testid*="document"]')) continue;    // PDF/belge kartlarına dokunma
                    if (!src || src.startsWith('data:') || img.dataset.waChk === src) continue;
                    if (!img.complete || !img.naturalWidth) continue;
                    img.dataset.waChk = src;
                    if (img.naturalWidth > 1200) continue;            // büyük fotoğrafları atla
                    { const br = img.getBoundingClientRect(); if (Math.max(br.width, br.height) >= 210) continue; }   // çıkartmalar bu kadar büyük olmaz: fotoğraf / açıklamalı resim, dokunma
                    const an = await isAnimatedSrc(src);
                    if (img.src !== src) continue;
                    if (an === true || (an === null && img.naturalWidth <= 600)) freezeImg(img);
                }
                await scanBgs(root);
            } finally { imgBusy = false; }
        }
        setInterval(() => { if (!document.hidden) scanImgs(); }, 600);

        // ---- Hareketli SVG çıkartmalar (Lottie tarzı): o anki kareyi statik bir kopyayla değiştir ----
        function freezeSvg(sv) {
            const clone = sv.cloneNode(true);
            const all = [clone].concat(Array.from(clone.querySelectorAll('*')));
            // Kopyanın id'lerini değiştir (clip-path / mask / gradient referansları çakışmasın)
            const idMap = {};
            all.forEach(el => { if (el.id) { idMap[el.id] = el.id + '-wf'; } });
            all.forEach(el => { if (el.id && idMap[el.id]) el.id = idMap[el.id]; });
            all.forEach(el => {
                Array.from(el.attributes).forEach(at => {
                    let v = at.value;
                    if (v.indexOf('#') === -1) return;
                    for (const o in idMap) {
                        v = v.split('#' + o + ')').join('#' + idMap[o] + ')');
                        if (v === '#' + o) v = '#' + idMap[o];
                    }
                    if (v !== at.value) el.setAttribute(at.name, v);
                });
            });
            clone.querySelectorAll('animate, animateTransform, animateMotion, set').forEach(a => a.remove());
            clone.setAttribute('data-wa-svgfrozen', '1');
            clone.dataset.waSvg = '1';
            sv.dataset.waSvg = '1';
            sv.parentNode.insertBefore(clone, sv.nextSibling);
            sv.style.setProperty('display', 'none', 'important');
        }

        function freezeSvgStickers() {
            const root = document.querySelector('#main');
            if (!root) return;
            root.querySelectorAll('svg').forEach(sv => {
                try {
                    if (sv.dataset.waSvg || sv.closest('#wa-fix-kit, #wa-pdf-viewer, [data-testid*="document"]')) return;
                    const r = sv.getBoundingClientRect();
                    if (r.width === 0 || r.height === 0) return;                         // henüz yerleşmemiş
                    if (r.width < 100 || r.height < 100 || r.width > 420 || r.height > 420) { sv.dataset.waSvg = 's'; return; }  // simge vb.
                    if (!sv.querySelector('path[d]:not([d=""]), rect, circle, ellipse, polygon')) return;  // ilk kare henüz çizilmemiş
                    freezeSvg(sv);                                                       // çizilir çizilmez hemen dondur
                } catch (e) {}
            });
        }

        // Sonsuz dönen CSS / Web Animations ve SVG animasyonlarını durdur
        function pauseLoopingAnimations() {
            if (!perfOn()) return;
            try { freezeSvgStickers(); } catch (x) {}
            try {
                if (document.getAnimations) {
                    document.getAnimations().forEach(a => {
                        try {
                            const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : null;
                            if (a.playState === 'running' && t && t.iterations === Infinity) a.pause();
                        } catch (x) {}
                    });
                }
            } catch (x) {}
            try {
                document.querySelectorAll('#main svg').forEach(v => { try { v.pauseAnimations(); } catch (x) {} });
            } catch (x) {}
        }
        setInterval(() => { if (!document.hidden) pauseLoopingAnimations(); }, 700);

        // Kaydırınca yeni gelen çıkartmalar da ilk çizimde (ekrana basılmadan) donsun
        setInterval(() => { if (!document.hidden && perfOn()) { try { freezeSvgStickers(); } catch (x) {} } }, 150);
        let svgRaf = false;
        function startSvgWatch() {
            new MutationObserver(() => {
                if (svgRaf || !perfOn()) return;
                svgRaf = true;
                requestAnimationFrame(() => { svgRaf = false; try { freezeSvgStickers(); } catch (x) {} });   // boyamadan önce
            }).observe(document.body, { childList: true, subtree: true });
        }
        if (document.body) startSvgWatch();
        else document.addEventListener('DOMContentLoaded', startSvgWatch, { once: true });


        // Teşhis: Alt + sağ tık = imlecin altındaki öğelerin bilgisini göster ve panoya kopyala
        window.addEventListener('contextmenu', function (e) {
            if (!e.altKey || !e.isTrusted) return;
            e.preventDefault(); e.stopImmediatePropagation();
            let info = document.elementsFromPoint(e.clientX, e.clientY).slice(0, 18).map(el => {
                let t = el.tagName.toLowerCase();
                if (el.id) t += '#' + el.id;
                if (el.className && typeof el.className === 'string') t += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
                if (el.tagName === 'VIDEO') t += '[muted=' + el.muted + ',loop=' + el.loop + ',paused=' + el.paused + ',controls=' + el.controls + ',autoplay=' + el.autoplay + ']';
                if (el.tagName === 'IMG') t += '[src=' + String(el.src || '').slice(0, 40) + ']';
                if (el.tagName === 'CANVAS') t += '[canvas ' + el.width + 'x' + el.height + ']';
                try { const bi = getComputedStyle(el).backgroundImage; if (bi && bi !== 'none') t += '[bg=' + bi.slice(0, 40) + ']'; } catch (x) {}
                return t;
            }).join('\n');
            // İçlerindeki (tıklamayı geçirmeyen) medya öğelerini de bul
            const seen = new Set();
            const media = [];
            document.elementsFromPoint(e.clientX, e.clientY).slice(0, 14).forEach(host => {
                host.querySelectorAll('img, video, canvas, svg, picture, object, embed').forEach(m => {
                    if (seen.has(m) || media.length >= 8) return;
                    seen.add(m);
                    const r = m.getBoundingClientRect();
                    // imlecin altında olanlar
                    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
                    let t = m.tagName.toLowerCase() + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
                    try { t += ' pe=' + getComputedStyle(m).pointerEvents; } catch (x) {}
                    if (m.tagName === 'IMG') t += ' src=' + String(m.currentSrc || m.src || '').slice(0, 36) + ' complete=' + m.complete + ' frozen=' + !!m.dataset.waOrig;
                    if (m.tagName === 'VIDEO') t += ' paused=' + m.paused + ' loop=' + m.loop + ' muted=' + m.muted + ' autoplay=' + m.autoplay;
                    if (m.tagName === 'CANVAS') t += ' ' + m.width + 'x' + m.height;
                    media.push(t);
                });
            });
            info += '\n--- medya ---\n' + (media.length ? media.join('\n') : '(imlecin altında img/video/canvas/svg yok)');
            try { navigator.clipboard.writeText(info); } catch (x) {}
            fixToast('Teşhis v3 (panoya kopyalandı):\n' + info, 12000);
        }, true);

        // ---- RAM gözcüsü: WhatsApp'ın JS belleği sınırı geçerse köşede "Yenile" uyarısı çıkar ----
        const RAM_LIMIT_MB = 1000;
        let ramSnooze = 0, ramBox = null;
        function ramCheck() {
            try {
                if (document.hidden || Date.now() < ramSnooze || !document.body) return;
                const m = performance.memory;
                if (!m) return;
                const mb = Math.round(m.usedJSHeapSize / 1048576);
                if (mb < RAM_LIMIT_MB) { if (ramBox) ramBox.style.display = 'none'; return; }
                if (document.getElementById('wa-fix-confirm')) return;
                if (!ramBox || !document.body.contains(ramBox)) {
                    ramBox = nEl('div', {
                        position: 'fixed', right: '16px', bottom: '16px', zIndex: 2147483000, display: 'flex', alignItems: 'center',
                        gap: '8px', background: '#233138', color: '#e9edef', border: '1px solid #3b4a54', borderRadius: '12px',
                        padding: '10px 12px', fontFamily: 'sans-serif', fontSize: '13px'
                    });
                    ramBox.id = 'wa-fix-ram';
                    ramBox.appendChild(nEl('span', { marginRight: '4px' }, ''));
                    ramBox.appendChild(nBtn('🛠️ Yenile', '#c0392b', 'Sayfayı kökten yenile', () => { ramBox.style.display = 'none'; confirmHardReload(); }));
                    ramBox.appendChild(nBtn('Sonra', '#2a3942', '1 saat sus', () => { ramSnooze = Date.now() + 60 * 60 * 1000; ramBox.style.display = 'none'; }));
                    document.body.appendChild(ramBox);
                }
                ramBox.firstChild.textContent = '⚠️ WhatsApp ' + mb + ' MB bellek kullanıyor';
                ramBox.style.display = 'flex';
            } catch (e) {}
        }
        setInterval(ramCheck, 30000);

        applyPerf();

        // ---- Sol üst başlıktaki (⋮ menü / yeni sohbet) yanına "hafif mod + tamir kiti" butonları ----
        const KIT_SKIP = '#wa-pdf-viewer, #wa-fix-menu, #wa-fix-confirm, #wa-fix-pill, #wa-fix-kit, #wa-fix-ver, [data-testid^="navbar"], [data-testid="navbar-primary-section"], [data-testid="navbar-footer-section"]';

        // Sol üst başlıktaki (ekranın sol yarısı, üst şerit) küçük düğmeler, soldan sağa
        function headerButtons() {
            const out = [];
            document.querySelectorAll('button, [role="button"]').forEach(el => {
                if (el.closest(KIT_SKIP)) return;
                const r = el.getBoundingClientRect();
                if (r.width < 24 || r.width > 64 || r.height < 24 || r.height > 64) return;
                if (r.top < 0 || r.bottom > 96 || r.left > window.innerWidth * 0.45) return;
                if ((el.textContent || '').trim().length > 1) return;   // yazılı düğme = filtre çipi (Tümü, Okunmamış...), başlık simgesi değil
                out.push({ el: el, r: r });
            });
            out.sort((x, y) => x.r.left - y.r.left);
            return out;
        }

        function findSideMenuBtn() {
            const sel = 'button[aria-label="Menü"], [role="button"][aria-label="Menü"], button[aria-label="Menu"], [role="button"][aria-label="Menu"], [data-icon="menu"], [data-icon="more-refreshed"], [data-icon="menu-refreshed"], [data-icon="more"]';
            for (const el of document.querySelectorAll(sel)) {
                if (el.closest(KIT_SKIP)) continue;
                const r = el.getBoundingClientRect();
                if (r.top < 0 || r.bottom > 110 || r.left > window.innerWidth * 0.45) continue;   // sol üst başlık
                return el.closest('button, [role="button"]') || el;
            }
            const list = headerButtons();
            if (list.length >= 2) return list[list.length - 2].el;
            if (list.length === 1) return list[0].el;
            return null;
        }

        function styleKit(kit, fixed) {
            Object.assign(kit.style, { display: 'inline-flex', alignItems: 'center', flex: '0 0 auto' });
            if (fixed) {
                const side = document.querySelector('#side, #pane-side');
                const sr = side ? side.getBoundingClientRect() : null;
                Object.assign(kit.style, {
                    position: 'fixed', top: '12px', zIndex: 1000,
                    left: Math.max(150, (sr && sr.width > 100 ? sr.right : 380) - 190) + 'px',
                    background: 'rgba(32,44,51,0.9)', borderRadius: '20px'
                });
            }
        }

        function makeKit() {
            const kit = document.createElement('div');
            kit.id = 'wa-fix-kit';
            function mk(id, emoji, title, onClick) {
                const b = document.createElement('div');
                if (id) b.id = id;
                b.setAttribute('role', 'button');
                b.title = title;
                b.textContent = emoji;
                Object.assign(b.style, {
                    width: '40px', height: '40px', borderRadius: '50%', display: 'inline-flex',
                    alignItems: 'center', justifyContent: 'center', fontSize: '20px', cursor: 'pointer',
                    userSelect: 'none', flex: '0 0 auto'
                });
                b.addEventListener('mouseenter', () => { b.style.background = 'rgba(255,255,255,0.1)'; });
                b.addEventListener('mouseleave', () => { b.style.background = 'transparent'; });
                b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); onClick(); });
                return b;
            }
            kit.appendChild(mk('wa-fix-perf', '⚡', 'Hafif mod', togglePerf));
            kit.appendChild(mk(null, '🛠️', 'Tamir kiti (sayfayı kökten yenile)', confirmHardReload));
            return kit;
        }

        const CIP_RE = /(Okunmamış|Favoriler|Gruplar|Unread|Favorites|Groups)/;
        let kitTick = 0;
        function injectKit() {
            if (!document.body) return;
            let ex = document.getElementById('wa-fix-kit');
            if (ex && ex.closest('[data-testid^="navbar"], #wa-fix-ver')) { ex.remove(); ex = null; }   // sol şeride kaçmışsa geri al
            if (ex && ex.parentElement && CIP_RE.test(ex.parentElement.textContent || '')) { ex.remove(); ex = null; }   // filtre çipleri şeridine kaymışsa geri al
            // Zaten yerinde ve bağlıysa hiçbir şey yapma (ucuz çıkış)
            if (ex && ex.isConnected && ex.parentElement && ex.parentElement.isConnected) {
                if (ex.dataset.mode === 'inline') return;
                if ((++kitTick) % 6 !== 0) return;      // sabit modda 6 turda bir yeniden dene
            }
            const btn = findSideMenuBtn();
            let anchor0 = null, parent0 = null;
            if (btn) {
                anchor0 = btn; let d0 = 0;
                while (anchor0.parentElement && anchor0.parentElement.children.length === 1 && d0 < 4) { anchor0 = anchor0.parentElement; d0++; }
                parent0 = anchor0.parentElement;
                if (parent0 && CIP_RE.test(parent0.textContent || '')) { anchor0 = null; parent0 = null; }   // filtre çipleri şeridi: buraya koyma, sabit moda geç
            }
            if (btn && anchor0 && parent0) {
                const anchor = anchor0, parent = parent0;
                if (ex) ex.remove();
                const kit = makeKit();
                kit.dataset.mode = 'inline';
                styleKit(kit, false);
                parent.insertBefore(kit, anchor);
                applyPerf();
                return;
            }
            if (document.querySelector('#pane-side') && (!ex || !ex.isConnected)) {
                const kit = makeKit();
                kit.dataset.mode = 'fixed';
                styleKit(kit, true);
                document.body.appendChild(kit);
                applyPerf();
            }
        }
        setInterval(() => { if (document.hidden) return; try { injectKit(); } catch (e) {} }, 3000);

        // --- WhatsApp'ın kendi menüsünün (Kişi bilgisi / Ara / ...) EN ÜSTÜNE "Sorunları çöz" ekle ---
        const INFO_TEXTS = ['Kişi bilgisi', 'Grup bilgisi', 'Topluluk bilgisi', 'Contact info', 'Group info', 'Community info'];

        function injectIntoMenu() {
            if (!document.body) return;
            const cands = document.querySelectorAll('li, [role="menuitem"], [role="button"]');
            for (const item of cands) {
                if (item.closest('#wa-pdf-viewer') || item.hasAttribute('data-wa-fix')) continue;
                if (item.children.length > 4) continue;   // büyük kutuları (sohbet satırı vb.) atla
                const txt = (item.textContent || '').trim();
                if (!INFO_TEXTS.includes(txt)) continue;
                const list = item.parentElement;
                if (!list || list.children.length < 4) continue;
                if (list.querySelector(':scope > [data-wa-fix]')) continue;

                const clone = item.cloneNode(true);
                clone.setAttribute('data-wa-fix', '1');
                clone.removeAttribute('id');
                clone.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));

                const tw = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
                const tn = [];
                let x;
                while ((x = tw.nextNode())) if (x.nodeValue.trim()) tn.push(x);
                if (tn.length) {
                    tn[0].nodeValue = 'Sorunları çöz';
                    tn.slice(1).forEach(y => { y.nodeValue = ''; });
                }
                const ic = clone.querySelector('svg, [data-icon]');
                if (ic) {
                    const em = document.createElement('span');
                    em.textContent = '🛠️';
                    em.style.cssText = 'display:inline-flex;width:24px;justify-content:center;font-size:16px;line-height:1';
                    ic.replaceWith(em);
                }
                const label = tn[0] || clone;
                clone.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    confirmHardReload();
                }, true);
                list.insertBefore(clone, item);
            }
        }

        // ---- Sol şeritteki "Meta AI" düğmesini kaldır; yerine 📝 Kayıtlı notlarım + küçük yazı ----
        const SCRIPT_LABEL = 'Yasin Ç';
        const CREDIT_TEXT = 'Hazırlayan Yasin Çelik';
        const NOTES_KEY = 'wa_notes';

        function loadNotes() {
            try {
                const a = JSON.parse(localStorage.getItem(NOTES_KEY) || '[]');
                return Array.isArray(a) ? a.filter(n => n && typeof n.text === 'string') : [];
            } catch (e) { return []; }
        }
        function saveNotes(a) {
            try { localStorage.setItem(NOTES_KEY, JSON.stringify(a)); return true; } catch (e) { return false; }
        }

        function nEl(tag, css, text) {
            const e = document.createElement(tag);
            if (css) Object.assign(e.style, css);
            if (text !== undefined) e.textContent = text;
            return e;
        }
        function nBtn(label, bg, title, onClick) {
            const b = nEl('button', {
                padding: '5px 9px', background: bg, color: '#fff', border: 'none', borderRadius: '7px',
                fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', fontFamily: 'sans-serif', whiteSpace: 'nowrap'
            }, label);
            b.type = 'button';
            if (title) b.title = title;
            b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); onClick(e); });
            return b;
        }
        function copyPlain(text, ok, fail) {
            const fb = () => {
                try {
                    const ta = document.createElement('textarea');
                    ta.value = text;
                    Object.assign(ta.style, { position: 'fixed', left: '-9999px', top: '0' });
                    document.body.appendChild(ta);
                    ta.select();
                    const r = document.execCommand('copy');
                    ta.remove();
                    (r ? ok : fail)();
                } catch (e) { fail(); }
            };
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fb);
            else fb();
        }

        // Açık sohbetin mesaj kutusuna yaz (göndermez). Olmazsa false döner.
        async function insertIntoChat(text) {
            const ed = document.querySelector('#main footer [contenteditable="true"]') || document.querySelector('footer [contenteditable="true"]');
            if (!ed) return false;
            const before = ed.textContent;
            ed.focus();
            try {
                const dt = new DataTransfer();
                dt.setData('text/plain', text);
                ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
            } catch (e) {}
            await sleep(140);
            if (ed.textContent !== before) return true;
            try { document.execCommand('insertText', false, text); } catch (e) {}
            await sleep(100);
            return ed.textContent !== before;
        }

        let notesPanel = null, notesList = null, notesForm = null, notesTitleIn = null, notesTextIn = null;
        let notesSearch = null, notesAddBtn = null, notesEditId = null;

        function closeNotes() { if (notesPanel) notesPanel.style.display = 'none'; }
        function notesOpen() { return !!(notesPanel && notesPanel.style.display !== 'none'); }

        function doCopy(n) {
            copyPlain(n.text, () => fixToast('✅ Kopyalandı', 1500), () => fixToast('Kopyalanamadı (tarayıcı panoya izin vermedi)', 4000));
        }
        async function doInsert(n) {
            const ok = await insertIntoChat(n.text);
            if (ok) { closeNotes(); fixToast('⌨️ Mesaj kutusuna yazıldı (göndermedi)', 2200); return; }
            copyPlain(n.text,
                () => fixToast('Mesaj kutusuna yazamadım (sohbet açık değil olabilir).\nPanoya kopyaladım, Ctrl+V ile yapıştır.', 5000),
                () => fixToast('Mesaj kutusuna yazılamadı', 4000));
        }
        function delNote(n) {
            askConfirm('🗑️ Not silinsin mi?', n.title || n.text.slice(0, 80), 'Evet, sil', '#c0392b', (yes, close) => {
                saveNotes(loadNotes().filter(x => x.id !== n.id));
                close();
                renderNotes();
            });
        }

        function openNotesForm(n) {
            notesEditId = n ? n.id : null;
            notesTitleIn.value = n ? (n.title || '') : '';
            notesTextIn.value = n ? n.text : '';
            notesForm.style.display = 'block';
            notesAddBtn.style.display = 'none';
            notesTextIn.focus();
        }
        function closeNotesForm() {
            if (!notesForm) return;
            notesForm.style.display = 'none';
            notesAddBtn.style.display = '';
            notesEditId = null;
        }
        function submitNote() {
            const text = notesTextIn.value.replace(/\s+$/, '');
            if (!text.trim()) { fixToast('Not metni boş olamaz', 2000); return; }
            const title = notesTitleIn.value.trim();
            const all = loadNotes();
            const ex = notesEditId ? all.find(y => y.id === notesEditId) : null;
            if (ex) { ex.title = title; ex.text = text; }
            else all.unshift({ id: String(Date.now()) + Math.random().toString(36).slice(2, 6), title: title, text: text });
            if (!saveNotes(all)) { fixToast('Kaydedilemedi (tarayıcı depolamaya izin vermedi)', 4000); return; }
            closeNotesForm();
            renderNotes();
        }

        function exportNotes() {
            try {
                const blob = new Blob([JSON.stringify(loadNotes(), null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url; a.download = 'WhatsApp-notlarim.json'; a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
            } catch (e) { fixToast('Yedek alınamadı', 3000); }
        }
        function importNotes(file) {
            const rd = new FileReader();
            rd.onload = () => {
                try {
                    const inc = JSON.parse(String(rd.result));
                    if (!Array.isArray(inc)) throw new Error('bad');
                    const all = loadNotes();
                    let added = 0;
                    inc.forEach(n => {
                        if (!n || typeof n.text !== 'string' || !n.text.trim()) return;
                        if (all.some(x => x.text === n.text && (x.title || '') === (n.title || ''))) return;
                        all.push({ id: String(Date.now()) + Math.random().toString(36).slice(2, 6), title: String(n.title || ''), text: n.text });
                        added++;
                    });
                    saveNotes(all);
                    renderNotes();
                    fixToast('⬆ ' + added + ' not eklendi', 2500);
                } catch (e) { fixToast('Yedek dosyası okunamadı', 3500); }
            };
            rd.readAsText(file);
        }

        function renderNotes() {
            if (!notesList) return;
            const q = (notesSearch.value || '').trim().toLocaleLowerCase('tr');
            const all = loadNotes();
            const list = q ? all.filter(n => ((n.title || '') + '\n' + n.text).toLocaleLowerCase('tr').includes(q)) : all;
            notesList.textContent = '';
            if (!list.length) {
                const em = nEl('div', { padding: '22px 14px', textAlign: 'center', color: '#8696a0', fontSize: '13px', lineHeight: '1.5', whiteSpace: 'pre-line' },
                    all.length ? 'Aramaya uyan not yok.' : 'Henüz not yok.\nAşağıdaki "＋ Yeni not" ile hazır yazılarını ekle.');
                notesList.appendChild(em);
                return;
            }
            list.forEach(n => {
                const item = nEl('div', { padding: '10px 14px', borderBottom: '1px solid #2a3942', cursor: 'pointer' });
                item.title = 'Tıkla: kopyala';
                item.addEventListener('mouseenter', () => { item.style.background = '#2a3942'; });
                item.addEventListener('mouseleave', () => { item.style.background = 'transparent'; });
                const title = n.title || (n.text.split('\n')[0] || '').slice(0, 40);
                const tl = nEl('div', { fontWeight: 'bold', fontSize: '14px', marginBottom: '3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title);
                if (n.title) tl.appendChild(nEl('span', { marginLeft: '8px', fontSize: '11px', color: '#25D366', fontWeight: 'normal' }, '/' + slashKey(n.title)));
                item.appendChild(tl);
                item.appendChild(nEl('div', { fontSize: '13px', color: '#aebac1', whiteSpace: 'pre-wrap', maxHeight: '58px', overflow: 'hidden', wordBreak: 'break-word', lineHeight: '1.4' }, n.text));
                const row = nEl('div', { display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' });
                row.appendChild(nBtn('📋 Kopyala', '#6c5ce7', '', () => doCopy(n)));
                row.appendChild(nBtn('⌨️ Mesaja yaz', '#128C7E', 'Açık sohbetin mesaj kutusuna yazar (göndermez)', () => doInsert(n)));
                row.appendChild(nBtn('✏️', '#2a3942', 'Düzenle', () => openNotesForm(n)));
                row.appendChild(nBtn('🗑️', '#c0392b', 'Sil', () => delNote(n)));
                item.appendChild(row);
                item.addEventListener('click', () => doCopy(n));
                notesList.appendChild(item);
            });
        }

        function buildNotes() {
            notesPanel = nEl('div', {
                position: 'fixed', zIndex: 2147483000, display: 'none', flexDirection: 'column', width: '380px', maxWidth: '92vw',
                maxHeight: 'min(78vh, 640px)', background: '#233138', color: '#e9edef', border: '1px solid #3b4a54',
                borderRadius: '12px', boxShadow: '0 8px 32px rgba(0,0,0,0.55)', fontFamily: 'sans-serif', overflow: 'hidden'
            });
            notesPanel.id = 'wa-notes-panel';
            // WhatsApp'ın klavye/fare dinleyicileri panele karışmasın
            ['keydown', 'keyup', 'keypress', 'copy', 'cut', 'paste', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu']
                .forEach(t => notesPanel.addEventListener(t, ev => ev.stopPropagation()));

            const head = nEl('div', { display: 'flex', alignItems: 'center', gap: '6px', padding: '12px 14px 8px' });
            head.appendChild(nEl('div', { flex: '1', fontSize: '15px', fontWeight: 'bold' }, '📝 Kayıtlı notlarım'));
            head.appendChild(nBtn('⬇', '#2a3942', 'Notları yedekle (dosya olarak indir)', exportNotes));
            const fileIn = nEl('input', { display: 'none' });
            fileIn.type = 'file'; fileIn.accept = '.json,application/json';
            fileIn.addEventListener('change', () => { if (fileIn.files && fileIn.files[0]) importNotes(fileIn.files[0]); fileIn.value = ''; });
            head.appendChild(nBtn('⬆', '#2a3942', 'Yedekten notları yükle', () => fileIn.click()));
            head.appendChild(fileIn);
            head.appendChild(nBtn('✕', '#c0392b', 'Kapat (Esc)', closeNotes));
            notesPanel.appendChild(head);

            notesSearch = nEl('input', {
                margin: '0 14px 8px', padding: '8px 10px', background: '#2a3942', color: '#e9edef', border: '1px solid #3b4a54',
                borderRadius: '8px', fontSize: '13px', outline: 'none', fontFamily: 'sans-serif'
            });
            notesSearch.type = 'text'; notesSearch.placeholder = 'Notlarda ara'; notesSearch.autocomplete = 'off';
            notesSearch.addEventListener('input', renderNotes);
            notesPanel.appendChild(notesSearch);

            notesList = nEl('div', { flex: '1', overflowY: 'auto', minHeight: '60px', borderTop: '1px solid #2a3942' });
            notesPanel.appendChild(notesList);

            const foot = nEl('div', { padding: '10px 14px', borderTop: '1px solid #2a3942' });
            notesAddBtn = nBtn('＋ Yeni not', '#25D366', '', () => openNotesForm(null));
            notesAddBtn.style.width = '100%'; notesAddBtn.style.padding = '9px';
            foot.appendChild(notesAddBtn);

            notesForm = nEl('div', { display: 'none' });
            const inCss = {
                width: '100%', boxSizing: 'border-box', padding: '8px 10px', background: '#2a3942', color: '#e9edef',
                border: '1px solid #3b4a54', borderRadius: '8px', fontSize: '13px', outline: 'none', fontFamily: 'sans-serif', marginBottom: '8px'
            };
            notesTitleIn = nEl('input', inCss);
            notesTitleIn.type = 'text'; notesTitleIn.placeholder = 'Başlık = kısayol (örn. iban → mesajda /iban yaz)'; notesTitleIn.autocomplete = 'off';
            notesTextIn = nEl('textarea', Object.assign({ resize: 'vertical', height: '110px', display: 'block' }, inCss));
            notesTextIn.placeholder = 'Hazır yazı...';
            const frow = nEl('div', { display: 'flex', gap: '8px', justifyContent: 'flex-end' });
            frow.appendChild(nBtn('Vazgeç', '#2a3942', '', closeNotesForm));
            frow.appendChild(nBtn('Kaydet', '#25D366', '', submitNote));
            notesForm.appendChild(notesTitleIn);
            notesForm.appendChild(notesTextIn);
            notesForm.appendChild(frow);
            foot.appendChild(notesForm);
            notesPanel.appendChild(foot);

            document.body.appendChild(notesPanel);
        }

        function toggleNotes(anchorEl) {
            if (!notesPanel || !document.body.contains(notesPanel)) buildNotes();
            if (notesOpen()) { closeNotes(); return; }
            notesSearch.value = '';
            closeNotesForm();
            renderNotes();
            notesPanel.style.display = 'flex';
            const r = anchorEl.getBoundingClientRect();
            const h = notesPanel.offsetHeight, w = notesPanel.offsetWidth;
            notesPanel.style.left = Math.max(6, Math.min(r.right + 10, window.innerWidth - w - 6)) + 'px';
            notesPanel.style.top = Math.max(8, Math.min(r.top - 10, window.innerHeight - h - 8)) + 'px';
        }

        // Esc: önce formu, sonra paneli kapat (onay penceresi ya da bizim PDF önizlemesi açıkken karışma)
        window.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape' || !notesOpen() || document.getElementById('wa-fix-confirm') || isViewerOpen()) return;
            e.preventDefault(); e.stopPropagation();
            if (notesForm && notesForm.style.display !== 'none') closeNotesForm(); else closeNotes();
        }, true);

        // ---- Kısayol: mesaj kutusuna /iban yazıp Boşluk ya da Enter'a basınca, başlığı "iban" olan not o yere yazılır ----
        // (Enter ilk basışta sadece yazıyı yerleştirir, GÖNDERMEZ; yanlış kişiye gitmesin diye göndermek için tekrar Enter)
        function slashKey(t) { return norm(String(t || '').replace(/^\/+/, '').trim()); }
        let slashBusy = false;
        async function expandSlash(node, from, to, text) {
            const ed = node.parentElement && node.parentElement.closest('[contenteditable="true"]');
            if (!ed) return;
            const sel = window.getSelection();
            const r = document.createRange();
            r.setStart(node, from); r.setEnd(node, to);
            sel.removeAllRanges(); sel.addRange(r);
            const before = ed.textContent;
            try {
                const dt = new DataTransfer();
                dt.setData('text/plain', text);
                ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
            } catch (e) {}
            await sleep(140);
            if (ed.textContent === before) { try { document.execCommand('insertText', false, text); } catch (e) {} }
        }
        window.addEventListener('keydown', function (e) {
            if (!e.isTrusted || slashBusy || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key !== ' ' && e.key !== 'Enter') return;
            const t = e.target;
            if (!t || !t.closest || !t.closest('footer') || !t.closest('[contenteditable="true"]')) return;
            const sel = window.getSelection();
            if (!sel || !sel.rangeCount || !sel.isCollapsed) return;
            const an = sel.anchorNode;
            if (!an || an.nodeType !== 3) return;
            const upto = sel.anchorOffset;
            const m = /(?:^|\s)\/(\S+)$/.exec(an.nodeValue.slice(0, upto));
            if (!m) return;
            const key = norm(m[1]);
            const note = loadNotes().find(n => n.title && slashKey(n.title) === key);
            if (!note) return;
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            slashBusy = true;
            expandSlash(an, upto - (m[1].length + 1), upto, note.text).then(() => { slashBusy = false; }, () => { slashBusy = false; });
        }, true);

        // ---- Sol şeritte kullanılmayan bölümleri GİZLE (silmez, sadece görünmez): Durum, Kanallar, Topluluklar, Katalog, Reklam ----
        // Geri açmak için konsolda: localStorage.setItem('wa_hide_strip','0') yazıp sayfayı yenile
        const STRIP_HIDE = /^(durum|status|kanallar|channels|topluluklar|communities|katalog|catalog|reklam|advertis|işletme|isletme|business|mağaza|magaza|store|shop|ürün|urun|product|araçlar|araclar|tools)/i;
        const STRIP_ICON = /store|shop|catalog|business|megaphone|advert|ads|status|channel|communit/i;
        function hideStrip() {
            try { if (localStorage.getItem('wa_hide_strip') === '0') return; } catch (e) {}
            const SEC = '[data-testid^="navbar-"]:not([data-testid="navbar-footer-section"])';
            document.querySelectorAll(SEC + ' [aria-label], ' + SEC + ' [data-icon]').forEach(b => {
                if (b.closest('#wa-fix-ver')) return;
                const lab = (b.getAttribute('aria-label') || '').trim();
                const ic = b.getAttribute('data-icon') || '';
                if (!(lab && STRIP_HIDE.test(lab)) && !(ic && STRIP_ICON.test(ic))) return;
                const item = b.closest(SEC.split(',')[0] + ' > div > div');
                if (item && !item.dataset.waStrip) { item.dataset.waStrip = '1'; item.style.setProperty('display', 'none', 'important'); }
            });
        }

        function replaceMetaAI() {
            const btn = document.querySelector('button[aria-label="Meta AI"]') || document.querySelector('#wa-fix-ver') && document.querySelector('button[data-wa-metaai]');
            let item, hideItem = true;
            if (btn) {
                // WhatsApp ipucu balonunu bu etiketten okuyorsa "Meta AI" yerine bizim yazı çıksın
                btn.setAttribute('data-wa-metaai', '1');
                btn.setAttribute('aria-label', CREDIT_TEXT);
                // Şeritteki Meta AI satırının tamamı (div > span > div > button): hepsini gizle, bizimki satırın DIŞINA gelsin
                item = btn.closest('[data-testid="navbar-primary-section"] > div > div') || (btn.parentElement && btn.parentElement.parentElement && btn.parentElement.parentElement.parentElement);
            } else {
                // WhatsApp Business: Meta AI yok. Soldaki şeridin (Reklam ver vb.) en altına ekle, hiçbir şeyi gizleme.
                // birden fazla şerit olabilir: ekranda görünen (boyutu olan) ilk şeridi seç
                let col = null;
                document.querySelectorAll('[data-testid="navbar-primary-section"]').forEach(sec => {
                    if (col) return;
                    const r = sec.getBoundingClientRect();
                    if (r.width > 0 && r.height > 0) col = sec.firstElementChild;
                });
                if (!col) {
                    // yedek: alt bölüm (Medya / Ayarlar / Profil) görünürse onun en üstüne koy
                    const foot = Array.from(document.querySelectorAll('[data-testid="navbar-footer-section"]')).find(f => f.getBoundingClientRect().width > 0);
                    if (!foot || !foot.firstElementChild) return;
                    col = foot.firstElementChild;
                    const k0 = Array.from(col.children).filter(c => c.id !== 'wa-fix-ver')[0];
                    if (!k0) return;
                    item = { parentElement: col, nextSibling: k0.previousSibling, _before: k0 };
                    hideItem = false;
                } else {
                    const kids = Array.from(col.children).filter(c => c.id !== 'wa-fix-ver');
                    item = kids[kids.length - 1];
                    hideItem = false;
                }
            }
            if (!item || !item.parentElement) return;
            const old = document.getElementById('wa-fix-ver');
            if (old && item && old.previousElementSibling === item) { if (hideItem) item.style.setProperty('display', 'none', 'important'); return; }
            if (old) old.remove();
            const ver = document.createElement('div');
            ver.id = 'wa-fix-ver';
            Object.assign(ver.style, {
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%',
                gap: '12px', margin: '14px 0 8px', userSelect: 'none', cursor: 'default'
            });
            // WhatsApp'ın "Meta AI" ipucu balonu bu şeritteki fare olaylarından çıkıyor: bizim öğelerden yukarı gitmesin
            ['mouseover', 'mouseenter', 'mousemove', 'mouseout', 'mouseleave', 'pointerover', 'pointerenter', 'pointermove', 'pointerout', 'pointerleave', 'focusin']
                .forEach(t => ver.addEventListener(t, e => e.stopPropagation()));
            const nb = document.createElement('div');
            nb.setAttribute('role', 'button');
            nb.title = 'Kayıtlı notlarım';
            nb.textContent = '📝';
            Object.assign(nb.style, {
                width: '40px', height: '40px', borderRadius: '50%', display: 'flex', alignItems: 'center',
                justifyContent: 'center', fontSize: '20px', cursor: 'pointer'
            });
            nb.addEventListener('mouseenter', () => { nb.style.background = 'rgba(255,255,255,0.1)'; });
            nb.addEventListener('mouseleave', () => { nb.style.background = 'transparent'; });
            nb.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); toggleNotes(nb); });
            const lb = document.createElement('div');
            lb.textContent = SCRIPT_LABEL;
            lb.title = CREDIT_TEXT;
            Object.assign(lb.style, { fontSize: '10px', fontFamily: 'sans-serif', fontWeight: 'bold', color: '#8696a0', whiteSpace: 'nowrap', textAlign: 'center' });
            ver.appendChild(nb);
            ver.appendChild(lb);
            if (item._before) item.parentElement.insertBefore(ver, item._before); else item.parentElement.insertBefore(ver, item.nextSibling);
            if (hideItem) item.style.setProperty('display', 'none', 'important');
        }
        setInterval(() => { if (document.hidden) return; try { replaceMetaAI(); } catch (e) {} try { hideStrip(); } catch (e) {} }, 3000);

        let injectScheduled = false;
        function startMenuWatch() {
            new MutationObserver(records => {
                if (injectScheduled) return;
                let added = false;
                for (const r of records) {
                    for (const nd of r.addedNodes) { if (nd.nodeType === 1) { added = true; break; } }
                    if (added) break;
                }
                if (!added) return;
                injectScheduled = true;
                setTimeout(() => { injectScheduled = false; try { injectIntoMenu(); } catch (e) {} try { injectKit(); } catch (e) {} try { replaceMetaAI(); } catch (e) {} try { hideStrip(); } catch (e) {} try { scanImgs(); } catch (e) {} try { if (perfOn()) document.querySelectorAll('video').forEach(stopGif); } catch (e) {} }, 150);
            }).observe(document.body, { childList: true, subtree: true });
        }
        if (document.body) startMenuWatch();
        else document.addEventListener('DOMContentLoaded', startMenuWatch, { once: true });
    })();
})();