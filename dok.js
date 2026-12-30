// ==UserScript==
// @name         WhatsApp Özetle (Doktor Bilgi Okuyucu köprüsü)
// @namespace    http://tampermonkey.net/
// @version      6.4
// @description  WhatsApp Web: PDF / resim mesajına sağ tık > "Özetle". Doktor Bilgi Okuyucu gömülü; arka planda otomatik açılır, özet WhatsApp'ın içinde çıkar.
// @author       Yasinjo Remix
// @match        https://web.whatsapp.com/*
// @match        https://example.com/*
// @match        https://document.anadolusigorta.com.tr/*
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js
// @require      https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js
// @connect      cdn.jsdelivr.net
// @connect      cdnjs.cloudflare.com
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_openInTab
// @grant        unsafeWindow
// @run-at       document-idle
// ==/UserScript==

/*
 * NASIL ÇALIŞIR
 *  - Bu script İKİ yerde çalışır:
 *      1) web.whatsapp.com  : sağ tık menüsüne "Özetle" ekler, dosyaları WhatsApp'tan alır, sonucu gösterir.
 *      2) Doktor Bilgi Okuyucu HTML sayfası (file://...) : gelen dosyaları aracın kendi OCR/PDF motoruyla okutur.
 *    İkisi Tampermonkey'in ortak depolamasıyla (GM_setValue) haberleşir. Okuma işi WhatsApp'ta değil
 *    aracın sekmesinde yapılır (WhatsApp, OCR kütüphanesinin yüklenmesine izin vermiyor).
 *  - Aracın sekmesi açık olmalı. Chrome'da Tampermonkey için "Dosya URL'lerine erişime izin ver" açık olmalı.
 *  - Mevcut "PDF Önizleme + Numara Kopyalama" scriptine dokunmaz; ayrı çalışır.
 */

(function () {
    'use strict';
    const TOOL_HTML = "<!DOCTYPE html>\n<html lang=\"tr\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>Doktor Bilgi Bankası Okuyucu</title>\n<style>\n:root{\n  --bg:#f3f5f9; --card:#fff; --ink:#1b2430; --mut:#6b7686; --line:#e1e6ee;\n  --pri:#1f5fbf; --pri2:#e8f0fc; --ok:#1c8a4b; --okbg:#e6f6ec; --warn:#b36b00; --warnbg:#fff4de;\n  --bad:#c0392b; --badbg:#fdeaea; --edit:#5b4bd6; --editbg:#eeebff;\n}\n*{box-sizing:border-box}\nbody{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 \"Segoe UI\",system-ui,-apple-system,Roboto,Arial,sans-serif}\nheader{background:#14233b;color:#fff;padding:14px 22px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}\nheader h1{font-size:18px;margin:0;font-weight:600}\nheader .sub{color:#9fb3d1;font-size:13px}\nheader .sp{flex:1}\nbutton{font:inherit;cursor:pointer}\n.btn{border:1px solid var(--line);background:#fff;color:var(--ink);padding:6px 12px;border-radius:8px}\n.btn:hover{background:#f0f3f8}\n.btn.pri{background:var(--pri);color:#fff;border-color:var(--pri)}\n.btn.pri:hover{background:#184f9f}\nheader .btn{background:transparent;color:#fff;border-color:#3b5073}\nheader .btn:hover{background:#22365a}\nmain{max-width:1180px;margin:0 auto;padding:18px}\n#drop{border:2px dashed #9db4d6;background:#fff;border-radius:14px;padding:30px 18px;text-align:center;color:var(--mut);transition:.15s}\n#drop.over{border-color:var(--pri);background:var(--pri2);color:var(--pri)}\n#drop b{color:var(--ink);font-size:17px;display:block;margin-bottom:4px}\n#drop small{display:block;margin-top:6px}\n#queue{margin:12px 0;display:flex;flex-direction:column;gap:6px}\n.qi{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid var(--line);border-radius:8px;padding:6px 10px;font-size:13px}\n.qi .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.qi .bar{width:140px;height:6px;background:#e6ebf3;border-radius:4px;overflow:hidden}\n.qi .bar i{display:block;height:100%;background:var(--pri);width:0}\n.qi .stt{color:var(--mut);min-width:110px;text-align:right}\n.qi.err .stt{color:var(--bad)}\n.qi.done .stt{color:var(--ok)}\n#msg{margin:10px 0;padding:10px 14px;border-radius:8px;background:var(--warnbg);color:var(--warn);display:none}\n.person{background:var(--card);border:1px solid var(--line);border-radius:14px;margin:16px 0;overflow:hidden;box-shadow:0 1px 3px rgba(20,35,59,.05)}\n.ph{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;background:#f8fafd;border-bottom:1px solid var(--line)}\n.ph h2{margin:0;font-size:18px}\n.ph .tc{color:var(--mut);font-variant-numeric:tabular-nums}\n.ph .sp{flex:1}\n.badge{font-size:12px;padding:2px 9px;border-radius:20px;background:var(--okbg);color:var(--ok);font-weight:600}\n.badge.w{background:var(--warnbg);color:var(--warn)}\n.thumbs{display:flex;gap:8px;padding:10px 16px;border-bottom:1px solid var(--line);flex-wrap:wrap;align-items:flex-start}\n.th{width:74px;cursor:zoom-in;text-align:center;font-size:10.5px;color:var(--mut)}\n.th img,.th .pdfi{width:74px;height:100px;object-fit:cover;object-position:top;border:1px solid var(--line);border-radius:6px;background:#eee;display:flex;align-items:center;justify-content:center}\n.th span{display:block;margin-top:2px;line-height:1.2}\n.body{display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:0}\n.sec{padding:12px 16px;border-right:1px solid var(--line);border-bottom:1px solid var(--line)}\n.sec h3{margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--mut);display:flex;gap:8px;align-items:center}\n.row{display:grid;grid-template-columns:140px 1fr auto auto;gap:6px;align-items:center;padding:3px 0}\n.row>label{color:var(--mut);font-size:13px}\n.row input{width:100%;font:inherit;font-weight:600;padding:5px 8px;border:1px solid var(--line);border-radius:7px;background:#fff;color:var(--ink)}\n.row input:focus{outline:2px solid var(--pri2);border-color:var(--pri)}\n.row.s-ok input{background:var(--okbg);border-color:#bfe5cd}\n.row.s-warn input{background:var(--warnbg);border-color:#f2d59a}\n.row.s-bad input{background:var(--badbg);border-color:#efb8b2}\n.row.s-edit input{background:var(--editbg);border-color:#cfc8ff}\n.chip{font-size:11px;padding:1px 7px;border-radius:12px;white-space:nowrap;background:#eef1f6;color:var(--mut)}\n.s-ok .chip{background:var(--okbg);color:var(--ok)}\n.s-warn .chip{background:var(--warnbg);color:var(--warn)}\n.s-bad .chip{background:var(--badbg);color:var(--bad)}\n.s-edit .chip{background:var(--editbg);color:var(--edit)}\n.cp{border:1px solid var(--line);background:#fff;border-radius:6px;padding:2px 8px;font-size:12px;color:var(--mut)}\n.cp:hover{background:var(--pri2);color:var(--pri)}\n.cp.ok{background:var(--okbg);color:var(--ok);border-color:#bfe5cd}\n.note{grid-column:2/5;font-size:12px;color:var(--warn);margin:-2px 0 4px}\n.note.bad{color:var(--bad)}\n.note button{border:1px dashed #d6b273;background:#fff;border-radius:6px;padding:0 7px;margin:0 3px;font-size:12px;color:var(--warn)}\n.edu{border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-bottom:10px;background:#fcfdff}\n.edu h4{margin:0 0 4px;font-size:14px;color:var(--pri)}\n.sert{font-size:13px;color:var(--mut);padding-top:6px}\n.sum{padding:12px 16px;background:#f1f6ff;border-top:1px solid var(--line)}\n.sum .sh{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;color:var(--pri)}\n.slist{max-width:560px}\n.sline{display:grid;grid-template-columns:150px 1fr auto;gap:8px;align-items:center;padding:5px 10px;border-bottom:1px solid #dbe6f7;cursor:pointer;border-radius:6px}\n.sline:hover{background:var(--pri2)}\n.sline span{color:var(--mut);font-size:13px}\n.sline b{font-size:15.5px}\n.sline em{font-style:normal;font-size:11px;color:var(--mut);opacity:0}\n.sline:hover em{opacity:1}\n.sline.hot span{color:#b3261e;font-weight:800}\n.sline.hot b{color:#d00000;font-weight:900;font-size:18px}\n.sline.ok{background:var(--okbg)}\n.sline.ok em{opacity:1;color:var(--ok)}\n.sline.head{display:block;cursor:default;font-weight:600;color:var(--pri);margin-top:8px;border-bottom:2px solid #c9d9f3;font-size:13px}\n.sline.head:hover{background:none}\n.pf{display:flex;gap:8px;padding:10px 16px;align-items:center;flex-wrap:wrap}\n.pf select{font:inherit;padding:5px;border-radius:8px;border:1px solid var(--line)}\ndetails.raw{padding:0 16px 12px}\ndetails.raw summary{cursor:pointer;color:var(--mut);font-size:12.5px}\ndetails.raw pre{background:#0f1a2c;color:#cfe0ff;padding:10px;border-radius:8px;overflow:auto;font-size:12px;max-height:260px;white-space:pre-wrap}\n#lb{position:fixed;inset:0;background:rgba(10,18,32,.86);display:none;align-items:center;justify-content:center;z-index:50;padding:20px}\n#lb img{max-height:94vh;max-width:94vw;border-radius:8px;background:#fff}\n.empty{color:var(--mut);text-align:center;padding:34px 10px}\nfooter{max-width:1180px;margin:10px auto 40px;padding:0 18px;color:var(--mut);font-size:12.5px}\n@media(max-width:560px){.row{grid-template-columns:1fr auto auto}.row>label{grid-column:1/4}.row input{grid-column:1/2}}\n</style>\n</head>\n<body>\n<header>\n  <div><h1>Doktor Bilgi Bankası Okuyucu</h1><div class=\"sub\">Ekran görüntüsü / mezun belgesi / PDF sürükle &rarr; bilgiler hazır</div></div>\n  <div class=\"sp\"></div>\n  <button class=\"btn\" id=\"pick\">Dosya seç</button>\n  <button class=\"btn\" id=\"clearAll\">Hepsini temizle</button>\n  <input type=\"file\" id=\"file\" accept=\"image/*,application/pdf\" multiple hidden>\n</header>\n<main>\n  <div id=\"drop\">\n    <b>Görselleri buraya sürükleyin (veya Ctrl+V ile yapıştırın)</b>\n    Doktor Bilgi Bankası ekran görüntüleri, YÖK Mezun Belgesi, e-Devlet PDF çıktısı &mdash; aynı kişinin görsellerini birlikte atarsanız otomatik birleştirir ve birbiriyle doğrular.\n    <small id=\"engineNote\">İlk kullanımda OCR motoru ve Türkçe dil verisi (~15 MB) internetten bir kez indirilir; görselleriniz bilgisayarınızdan dışarı çıkmaz.</small>\n  </div>\n  <div id=\"msg\"></div>\n  <div id=\"queue\"></div>\n  <div id=\"people\"><div class=\"empty\">Henüz görsel eklenmedi.</div></div>\n</main>\n<footer>\n  Yeşil &#10003; = iki farklı kaynakta aynı okundu / sağlaması tuttu. Sarı &#9888; = OCR emin değil, görselle karşılaştırıp düzeltin (kutular düzenlenebilir). Küçük resme tıklayınca büyür.\n  T.C. kimlik numarası resmi sağlama algoritmasıyla, tarihler takvimle, kaynaklar birbiriyle doğrulanır.\n</footer>\n<div id=\"lb\"><img alt=\"\"></div>\n\n<script src=\"https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js\"></script>\n<script src=\"https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js\"></script>\n<script id=\"core\">\n/* ===================== YARDIMCILAR ===================== */\nconst TRMAP={'ı':'i','İ':'i','I':'i','ç':'c','Ç':'c','ğ':'g','Ğ':'g','ö':'o','Ö':'o','ş':'s','Ş':'s','ü':'u','Ü':'u'};\nconst fold1=s=>(s||'').replace(/[ıİIçÇğĞöÖşŞüÜ]/g,c=>TRMAP[c]).toLowerCase();\nconst fold=s=>fold1(s).normalize('NFD').replace(/[̀-ͯ]/g,'');\nconst nkey=s=>fold(s).replace(/[^a-z0-9]/g,'');\nconst upTR=s=>(s||'').toLocaleUpperCase('tr-TR');\nconst esc=s=>String(s==null?'':s).replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c]));\nfunction lev(a,b){\n  if(a===b)return 0; if(!a.length)return b.length; if(!b.length)return a.length;\n  let prev=Array.from({length:b.length+1},(_,i)=>i);\n  for(let i=1;i<=a.length;i++){\n    const cur=[i];\n    for(let j=1;j<=b.length;j++){\n      cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));\n    }\n    prev=cur;\n  }\n  return prev[b.length];\n}\nconst NOW_YEAR=new Date().getFullYear();\n\n/* ===================== ETİKETLER ===================== */\nconst LABEL_DEFS=[\n  ['tc kimlik no','tc'],['yabanci kimlik no','tc'],['yabanci kimlik numarasi','tc'],['adi soyadi','adsoyad'],['baba adi','baba'],['anne adi','anne'],\n  ['dogum tarihi','dogumTarihi'],['dogum yeri','dogumYeri'],\n  ['mezuniyet tarihi','mezuniyetTarihi'],['mezuniyet yili','mezuniyetTarihi'],['diploma numarasi','diplomaNo'],['diploma no','diplomaNo'],['diploma notu','diplomaNotu'],\n  ['tescil tarihi','tescilTarihi'],['tescil numarasi','tescilNo'],['iptal sebebi','iptalSebebi'],['iptal tarihi','iptalTarihi'],\n  ['egitim adi','egitimAdi'],['universite','universite'],['fakulte','fakulte'],['program','program'],['brans','brans'],\n  ['cinsiyeti','cinsiyet'],['uyrugu','uyruk'],['durumu','durumu',0],['durum','mezunDurum',0],['soyadi','soyad'],['adi','ad',0]\n];\nconst LBL=LABEL_DEFS.map(([l,k,mt])=>({l,k,n:l.split(' ').length,\n  maxTol: mt!==undefined?mt:(l.length>=11?3:l.length>=7?2:l.length>=5?1:0)}))\n  .sort((a,b)=>b.n-a.n||b.l.length-a.l.length);\nfunction matchLabel(tokens){\n  for(let tol=0;tol<=3;tol++){\n    for(const L of LBL){\n      if(tol>L.maxTol||tokens.length<L.n)continue;\n      const cand=fold(tokens.slice(0,L.n).join(' ')).replace(/[^a-z0-9 ]/g,'').replace(/\\s+/g,' ').trim();\n      if(lev(cand,L.l)<=tol)return{k:L.k,n:L.n};\n    }\n  }\n  return null;\n}\nconst NOISE=['anasayfa','hizmetler','profilim','uyari','sertifikali','bilgileriniz','bilgilendirme','bulunmamakta','kisisel','e-devlet','mezun belgesi','ilgili makama','yuksekogretim'];\nconst isNoise=t=>{const f=fold(t);return f.replace(/[^a-z]/g,'').length<3||NOISE.some(n=>f.includes(n));};\nconst upperRatio=t=>{const l=t.replace(/[^A-Za-zÇĞİÖŞÜçğıöşüıİ]/g,'');if(!l)return 0;return l.replace(/[^A-ZÇĞİÖŞÜ]/g,'').length/l.length;};\n\nconst EDU_NAMES=['Yük.Öğr.(6 YIL)','Yük.Öğr.(4 YIL)','Yük.Öğr.(5 YIL)','Yük.Öğr.(3 YIL)','Yük.Öğr.(2 YIL)','TIPTA UZMANLIK','DİŞ HEKİMLİĞİNDE UZMANLIK','YANDAL UZMANLIK','Lisans','Önlisans','Yüksek Lisans','Doktora','UZMANLIK'];\nfunction snapEdu(v){\n  const k=nkey(v);\n  for(const n of EDU_NAMES){const nk=nkey(n);if(lev(k,nk)<=(nk.length>=8?1:0))return n;}\n  return null;\n}\n\n/* ===================== DEĞER ÇÖZÜMLEYİCİLER ===================== */\nconst fixDigits=s=>s.replace(/[Oo]/g,'0').replace(/[lI|]/g,'1');\nfunction tcValid(d){\n  if(!/^[1-9]\\d{10}$/.test(d))return false;\n  const n=d.split('').map(Number);\n  const o=n[0]+n[2]+n[4]+n[6]+n[8],e=n[1]+n[3]+n[5]+n[7];\n  if(((o*7-e)%10+10)%10!==n[9])return false;\n  return n.slice(0,10).reduce((a,b)=>a+b,0)%10===n[10];\n}\nfunction parseTC(raw){\n  const d=fixDigits(raw||'').replace(/\\D/g,'');\n  for(let i=0;i+11<=d.length;i++){const w=d.slice(i,i+11);if(tcValid(w))return{v:w,ok:true};}\n  return{v:d,ok:false,why:`T.C. kimlik no ${d.length} hane ve sağlaması tutmuyor`};\n}\nfunction validDate(d,m,y){\n  if(y<1900||y>2100||m<1||m>12||d<1)return false;\n  const dim=new Date(y,m,0).getDate();return d<=dim;\n}\nfunction parseDate(raw){\n  const s=fixDigits(raw||'');\n  if(/^\\s*(19|20)\\d{2}\\s*$/.test(s))return{v:s.trim(),ok:true};   /* yalnız yıl (poliçedeki Mezuniyet Yılı) */\n  let m=s.match(/(\\d{1,2})\\D{1,3}(\\d{1,2})\\D{1,3}(\\d{4})/);\n  if(!m){const d=s.replace(/\\D/g,'');if(d.length===8)m=[0,d.slice(0,2),d.slice(2,4),d.slice(4)];}\n  if(!m)return{v:(raw||'').trim(),ok:false,why:'Tarih biçimi okunamadı'};\n  const dd=+m[1],mm=+m[2],yy=+m[3];\n  const v=String(dd).padStart(2,'0')+'.'+String(mm).padStart(2,'0')+'.'+yy;\n  if(!validDate(dd,mm,yy))return{v,ok:false,why:'Geçersiz tarih'};\n  return{v,ok:true};\n}\nfunction parseNotu(raw){\n  const s=(raw||'').replace(/[lI|]/g,'1').replace(/O/g,'0');\n  let m=s.match(/(\\d)\\s*[.,]?\\s*(\\d{2})\\s*\\/\\s*4/);\n  if(!m)m=s.match(/(\\d)\\s*[.,]\\s*(\\d{1,2})/);\n  if(!m)return{v:(raw||'').trim(),ok:false,why:'Not okunamadı'};\n  const g=+(m[1]+'.'+m[2]);\n  const v=m[1]+'.'+m[2].padEnd(2,'0')+' / 4';\n  if(g>4)return{v,ok:false,why:'Not 4’ten büyük olamaz'};\n  return{v,ok:true};\n}\nfunction parseNum(raw){\n  let v=(raw||'').toUpperCase().replace(/\\s+/g,'').replace(/^[^A-Z0-9]+/,'').replace(/[^A-Z0-9]+$/,'');\n  if(/^[0-9OIL|.\\/-]+$/.test(v)&&/\\d/.test(v))v=v.replace(/O/g,'0').replace(/[IL|]/g,'1');\n  return{v,ok:v.length>0,why:'Boş'};\n}\nconst NUMTYPE={uyruk:'uyruk',tc:'tc',dogumTarihi:'date',mezuniyetTarihi:'date',tescilTarihi:'date',iptalTarihi:'date',diplomaNotu:'notu',diplomaNo:'num',tescilNo:'num'};\nfunction parseUyruk(raw){\n  const f=(raw||'').replace(/\\s/g,'');\n  if(/^t\\.?[ce]\\.?$/i.test(f)||/^t\\.?c\\.?$/i.test(f))return{v:'T.C.',ok:true};\n  const letters=f.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g,'');\n  if(letters.length>=5)return{v:upTR(raw.trim()),ok:true};\n  if(letters.length<=4&&/^[Tt]/.test(letters))return{v:'T.C.',ok:false,why:'Uyruk net okunamadı, T.C. varsayıldı (kontrol edin)'};\n  return{v:upTR((raw||'').trim()),ok:false,why:'Uyruk net okunamadı'};\n}\nconst PARSERS={uyruk:parseUyruk,tc:parseTC,date:parseDate,notu:parseNotu,num:parseNum};\nconst WHITELIST={uyruk:'TC.',tc:'0123456789',date:'0123456789./-',notu:'0123456789.,/',num:'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ./-'};\n\nfunction plausibility(key,v){\n  const m=/^(\\d\\d)\\.(\\d\\d)\\.(\\d{4})$/.exec(v);if(!m)return null;\n  const y=+m[3];\n  if(key==='dogumTarihi'&&(y<1930||y>NOW_YEAR-20))return'Doğum yılı olağan dışı';\n  if((key==='mezuniyetTarihi'||key==='tescilTarihi')&&(y<1950||y>NOW_YEAR+1))return'Yıl olağan dışı';\n  return null;\n}\n\n/* Ad/metin temizliği */\nfunction cleanName(v){\n  const raw=v;\n  let s=v.replace(/[^A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû \\-'.]/g,' ').replace(/\\s+/g,' ').trim();\n  const warn=[];\n  if(/\\d/.test(raw))warn.push('Adda rakam/simge okundu');\n  return{v:upTR(s),warn};\n}\n\n/* ===================== METİN → ALANLAR ===================== */\nconst CONT_KEYS=new Set(['universite','fakulte','brans','program','iptalSebebi']);\nconst EDU_KEYS=new Set(['egitimAdi','universite','fakulte','program','diplomaNo','diplomaNotu','mezuniyetTarihi','tescilTarihi','tescilNo','brans','iptalSebebi','iptalTarihi','mezunDurum','bolum']);\nfunction pct(arr,p){const a=[...arr].sort((x,y)=>x-y);return a[Math.min(a.length-1,Math.floor(p*(a.length-1)+0.5))];}\n\nfunction newCands(){return{};}\nfunction addCand(c,key,v,doc,conf,warn){\n  const o={v,doc:doc.id,src:doc.label,conf:conf==null?99:conf,warn:warn&&warn.length?[].concat(warn):[]};\n  (c[key]=c[key]||[]).push(o);return o;\n}\n\nfunction parseLines(lines,doc){\n  const person=newCands(),edus=[],tasks=[];\n  let cur=null,sert=null,nameTitle=null;\n  const xs=[];\n  const eduSet=(key,v,conf,warn)=>{\n    if(key==='egitimAdi'){\n      if(cur&&Object.keys(cur).length)edus.push(cur);\n      cur=newCands();\n    }else{\n      if(!cur)cur=newCands();\n      if(cur[key]){edus.push(cur);cur=newCands();}\n    }\n    return addCand(cur,key,v,doc,conf,warn);\n  };\n  for(let i=0;i<lines.length;i++){\n    const L=lines[i];\n    const toks=L.words.map(w=>w.text);\n    const full=toks.join(' ');\n    const ff=fold(full);\n    if(/sertifika\\w*\\s+egitim\\w*\\s+kayd\\w*\\s+bulunma/.test(ff)||/egitim\\w*\\s+kayd\\w*\\s+bulunmamakta/.test(ff)){sert='Sertifikalı eğitim kaydı bulunmamakta';continue;}\n    {\n      const two=full+' '+(lines[i+1]?lines[i+1].words.map(w=>w.text).join(' '):'');\n      const f1=fold1(two);const mm=/bildirilen\\s+(.+?)\\s+yukar/.exec(f1);\n      if(mm&&!nameTitle){nameTitle=two.slice(mm.index+mm[0].indexOf(mm[1]),mm.index+mm[0].indexOf(mm[1])+mm[1].length).trim();}\n    }\n    const m=matchLabel(toks);if(!m)continue;\n    const key=m.k;\n    let vw=L.words.slice(m.n).map(w=>({...w}));\n    let glued=false;\n    while(vw.length){\n      const t=vw[0].text;\n      const s=t.replace(/^[^A-Za-zÇĞİÖŞÜçğıöşü0-9\\-]+/,'');\n      if(!s){vw.shift();continue;}\n      if(s!==t){glued=true;vw[0].text=s;}\n      break;\n    }\n    while(vw.length>1){\n      const t=vw[vw.length-1].text;\n      if(t.length===1&&/[a-zçğıöşü]|[^A-Za-zÇĞİÖŞÜ0-9\\-]/.test(t))vw.pop();else break;\n    }\n    let v=vw.map(w=>w.text).join(' ').trim();\n    const conf=L.conf==null?99:L.conf;\n    if(vw.length&&!glued&&vw[0].x0!=null&&!NUMTYPE[key])xs.push(vw[0].x0);\n\n    /* sayısal / doğrulanabilir alanlar */\n    if(NUMTYPE[key]){\n      const type=NUMTYPE[key];\n      if(key==='iptalTarihi'&&v&&v!=='-'&&!/\\d/.test(v)){eduSet(key,'-',conf,['Boş (-) kabul edildi, kontrol edin']);continue;}\n      if(!v||v==='-'){ if(key!=='tc'&&key!=='dogumTarihi'&&key!=='diplomaNo'){ if(EDU_KEYS.has(key))eduSet(key,'-',conf);} continue; }\n      const p=PARSERS[type](v);\n      const warn=[];\n      if(!p.ok)warn.push(p.why||'Doğrulanamadı');\n      const pl=p.ok&&plausibility(key,p.v);if(pl)warn.push(pl);\n      let cand;\n      if(EDU_KEYS.has(key))cand=eduSet(key,p.v,conf,warn);else cand=addCand(person,key,p.v,doc,conf,warn);\n      if(vw.length&&vw[0].x0!=null){\n        tasks.push({cand,key,type,first:v,line:L,\n          lastX:Math.max(...vw.map(w=>w.x1)),y0:L.y0,y1:L.y1,firstX:vw[0].x0});\n      }\n      continue;\n    }\n\n    /* eğitim adı */\n    if(key==='egitimAdi'){\n      let val=v;\n      if(val.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g,'').length<4){\n        const nx=lines[i+1];\n        if(nx&&!matchLabel(nx.words.map(w=>w.text))&&!isNoise(nx.words.map(w=>w.text).join(' '))){\n          val=nx.words.map(w=>w.text).join(' ');i++;\n        }else val='';\n      }\n      const snap=val?snapEdu(val):null;\n      if(snap)eduSet('egitimAdi',snap,conf);\n      else if(val){\n        // anlamsız/kesik okuma: yeni kayıt açma, ama diğer alanlar gelirse kayıt zaten açılır\n        const c=eduSet('egitimAdi',val,conf,['Eğitim adı net okunamadı']);\n        c._unsure=true;\n      }else{ if(cur&&Object.keys(cur).length)edus.push(cur);cur=newCands(); }\n      continue;\n    }\n\n    /* çok satırlı edu metinleri */\n    if(CONT_KEYS.has(key)){\n      let j=i+1,add=0;\n      while(j<lines.length&&add<3){\n        const nt=lines[j].words.map(w=>w.text);\n        const nf=nt.join(' ');\n        const mm=matchLabel(nt);\n        if((mm&&!(mm.k===key&&nt.length===1))||isNoise(nf)||upperRatio(nf)<0.6)break;\n        v+=' '+nf.replace(/\\s+[a-zçğıöşü]$/,'');j++;add++;\n      }\n      i=j-1;\n      v=v.replace(/\\s+/g,' ').trim();\n      if(!v)continue;\n      if(key==='program'){ handleProgram(v,doc,conf,eduSet);continue; }\n      if(v==='-'||!v){eduSet(key,'-',conf);continue;}\n      if((key==='brans'||key==='iptalSebebi')&&v.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü0-9]/g,'').length<=2){eduSet(key,'-',conf,['Boş (-) kabul edildi, kontrol edin']);continue;}\n      const nm=fixUni(upTR(v));\n      eduSet(key,nm,conf);\n      continue;\n    }\n\n    if(key==='mezunDurum'){eduSet(key,upTR(v),conf);continue;}\n\n    /* kişisel metin alanları */\n    if(key==='ad'||key==='soyad'||key==='baba'||key==='anne'||key==='dogumYeri'){\n      const n=cleanName(v);if(!n.v)continue;\n      const w=[...n.warn];if(conf<60)w.push('Düşük OCR güveni');\n      addCand(person,key,n.v,doc,conf,w);continue;\n    }\n    if(key==='adsoyad'){\n      const n=cleanName(v);if(!n.v)continue;\n      addCand(person,'adsoyad',n.v,doc,conf,n.warn);continue;\n    }\n    if(key==='cinsiyet'){\n      const f=nkey(v);let g=null;\n      if(lev(f,'erkek')<=1)g='ERKEK';else if(lev(f,'kadin')<=1)g='KADIN';\n      addCand(person,'cinsiyet',g||upTR(v),doc,conf,g?[]:['Cinsiyet okunamadı']);continue;\n    }\n    if(key==='durumu'){addCand(person,'durumu',v,doc,conf,[]);continue;}\n  }\n  if(cur&&Object.keys(cur).length)edus.push(cur);\n  if(nameTitle)addCand(person,'adsoyadTitle',nameTitle,doc,99);\n  // anlamsız tek başına kalan eğitim kayıtlarını ele\n  const keep=edus.filter(e=>{\n    const ks=Object.keys(e);\n    if(ks.length===1&&ks[0]==='egitimAdi'&&e.egitimAdi[0]._unsure)return false;\n    return ks.length>0;\n  });\n  keep.forEach(e=>{if(e.egitimAdi&&e.egitimAdi[0]._unsure&&Object.keys(e).length>1){}});\n  // rescan crop için değer sütunu\n  const valueX=xs.length>=2?pct(xs,0.75):null;\n  return{person,edus:keep,tasks,sert,valueX};\n}\n\nfunction fixUni(s){const L='(?<![A-Za-zÇĞİÖŞÜ])',R='(?![A-Za-zÇĞİÖŞÜ])';return s.replace(new RegExp(L+'UN[İI]VERS[İI]TES[İI]'+R,'g'),'ÜNİVERSİTESİ').replace(new RegExp(L+'FAK[UÜ]LTES[İI]'+R,'g'),'FAKÜLTESİ');}\nfunction handleProgram(v,doc,conf,eduSet){\n  // \"YEDİTEPE ÜNİVERSİTESİ/TIP FAKÜLTESİ/TIP (İNGİLİZCE)\"\n  const f=fold1(v);\n  let uni=null,fak=null,bol=null;\n  const mu=/universitesi/.exec(f);\n  if(mu){\n    const e1=mu.index+mu[0].length;\n    uni=v.slice(0,e1);\n    const rest=v.slice(e1);const rf=fold1(rest);\n    const mf=/fakultesi/.exec(rf);\n    if(mf){const e2=mf.index+mf[0].length;fak=rest.slice(0,e2).replace(/^[^A-Za-zÇĞİÖŞÜçğıöşü0-9]+/,'');bol=rest.slice(e2).replace(/^[^A-Za-zÇĞİÖŞÜçğıöşü0-9]+/,'');}\n    else{bol=rest.replace(/^[^A-Za-zÇĞİÖŞÜçğıöşü0-9]+/,'');}\n  }\n  const addAny=(k,val)=>{if(val&&val.trim())eduSet(k,fixUni(upTR(val.replace(/\\s+/g,' ').trim())),conf);};\n  if(uni){addAny('universite',uni);addAny('fakulte',fak);addAny('bolum',bol);}\n  else{\n    const parts=v.split(/\\s*[\\/|]\\s*/);\n    if(parts.length>=3){addAny('universite',parts[0]);addAny('fakulte',parts[1]);addAny('bolum',parts.slice(2).join(' / '));}\n    else eduSet('bolum',fixUni(upTR(v)),conf);\n  }\n}\n\n/* ===================== PDF METİN KATMANI ===================== */\nfunction pdfGroupLines(items,tolY=3){\n  const its=items.filter(i=>i.str&&i.str.trim()).map(i=>({s:i.str,x:i.transform[4],y:i.transform[5],w:i.width}));\n  its.sort((a,b)=>b.y-a.y||a.x-b.x);\n  const rows=[];\n  for(const it of its){\n    const r=rows.find(r=>Math.abs(r.y-it.y)<=tolY);\n    if(r){r.items.push(it);}else rows.push({y:it.y,items:[it]});\n  }\n  rows.sort((a,b)=>b.y-a.y);\n  return rows.map(r=>{\n    r.items.sort((a,b)=>a.x-b.x);\n    let s='',end=null;\n    for(const it of r.items){\n      if(end!==null&&!s.endsWith(' ')&&!it.s.startsWith(' ')&&it.x-end>1.5)s+=' ';\n      s+=it.s;end=it.x+it.w;\n    }\n    return{y:r.y,text:s.replace(/\\s+/g,' ').trim(),items:r.items};\n  });\n}\nfunction pdfJoinCell(lines){\n  let out='';\n  for(const l of lines){\n    if(!out)out=l;else if(/[-.]$/.test(out)&&/^[A-Za-z0-9]/.test(l)&&/^[0-9A-Za-z.\\-\\/]+$/.test(out+l)&&!/\\s/.test(out+l))out+=l;else out+=' '+l;\n  }\n  return out;\n}\nconst HDR_KEYS=[['egitim','egitimAdi'],['universite','universite'],['fakulte','fakulte'],['mezuniyet','mezuniyetTarihi'],['diploma','diplomaNo'],\n  ['tescil|tarihi','tescilTarihi'],['tescil|numara','tescilNo'],['brans','brans'],['iptal|sebebi','iptalSebebi'],['iptal|tarihi','iptalTarihi']];\nfunction pdfTable(items){\n  const rows=pdfGroupLines(items);\n  const hdr=rows.find(r=>{const f=fold(r.text);return f.includes('universite')&&f.includes('fakulte');});\n  if(!hdr)return null;\n  const yb=hdr.y;\n  const hi=items.filter(i=>i.str&&i.str.trim()&&Math.abs(i.transform[5]-yb)<=14).map(i=>({s:i.str,x:i.transform[4],y:i.transform[5],w:i.width}));\n  hi.sort((a,b)=>a.x-b.x);\n  const clusters=[];\n  for(const it of hi){\n    const c=clusters.find(c=>it.x<=c.maxEnd+3&&it.x>=c.minX-3);\n    if(c){c.items.push(it);c.maxEnd=Math.max(c.maxEnd,it.x+it.w);c.minX=Math.min(c.minX,it.x);}\n    else clusters.push({items:[it],minX:it.x,maxEnd:it.x+it.w});\n  }\n  clusters.sort((a,b)=>a.minX-b.minX);\n  const cols=[];\n  for(const c of clusters){\n    const lines=pdfGroupLines(c.items.map(i=>({str:i.s,transform:[0,0,0,0,i.x,i.y],width:i.w})));\n    const txt=fold(lines.map(l=>l.text).join(' '));\n    let key=null;\n    for(const [pat,k] of HDR_KEYS){if(pat.split('|').every(p=>txt.includes(p))){key=k;break;}}\n    if(key)cols.push({key,minX:c.minX});\n  }\n  if(cols.length<5)return null;\n  const body=items.filter(i=>i.str&&i.str.trim()&&i.transform[5]<yb-14);\n  const colCells=cols.map((c,ci)=>{\n    const x0=c.minX-3,x1=ci+1<cols.length?cols[ci+1].minX-3:1e9;\n    const its=body.filter(i=>i.transform[4]>=x0&&i.transform[4]<x1);\n    const ls=pdfGroupLines(its);\n    const cells=[];let prevY=null,curc=null;\n    for(const l of ls){\n      if(prevY===null||prevY-l.y>18){curc=[];cells.push(curc);}\n      curc.push(l.text);prevY=l.y;\n    }\n    return cells.map(pdfJoinCell);\n  });\n  const n=Math.max(...colCells.map(c=>c.length));\n  const edus=[];\n  for(let r=0;r<n;r++){\n    const rec={};\n    cols.forEach((c,ci)=>{rec[c.key]=(colCells[ci][r]||'').trim();});\n    edus.push(rec);\n  }\n  return{edus,zoneY:yb+14};\n}\n/* Doktor Bilgi Bankası gibi web sayfası PDF'lerinde \"Kişisel Bilgileriniz\" başlığının üstü (e-Devlet açıklamaları vb.) gereksizdir: okunmasın */\nfunction pdfCropPersonal(items){\n  const rows=pdfGroupLines(items);\n  const k=rows.find(r=>fold(r.text).startsWith('kisisel bilgileriniz'));\n  if(!k)return items;\n  // tablonun altındaki e-Devlet açıklaması / telif / adres satırları da gereksiz\n  const alt=rows.find(r=>r.y<k.y&&/^(e.devlet kapisi|\\S?2\\d{3} tum haklari|https?:)/.test(fold(r.text)));\n  const ust=alt?alt.y+3:-1e9;\n  return items.filter(i=>!(i.str&&i.str.trim())||(i.transform[5]<=k.y+3&&i.transform[5]>ust));\n}\n/* iki sütunlu satır (\"Adı HATİCE Doğum Tarihi 01/07/1990\") → iki ayrı satır */\nconst COL2=/\\s+(?=(?:Doğum\\s+Tarihi|Doğum\\s+Yeri|Cinsiyeti|Durumu)(?:\\s|$))/i;\nfunction pdfSplitCols(text){\n  const m=COL2.exec(text);\n  if(!m||m.index===0)return [text];\n  return [text.slice(0,m.index),text.slice(m.index).trim()];\n}\nfunction parsePdfPage(items,doc,pageLines){\n  items=pdfCropPersonal(items);\n  const tbl=pdfTable(items);\n  const rest=tbl?items.filter(i=>!(i.str&&i.str.trim())||i.transform[5]>tbl.zoneY):items;\n  const rows=pdfGroupLines(rest);\n  const lines=[];rows.forEach(r=>pdfSplitCols(r.text).forEach(t=>lines.push({text:t,y:r.y,words:t.split(/\\s+/).filter(Boolean).map(x=>({text:x})),conf:99})));\n  const res=parseLines(lines,doc);\n  if(tbl){\n    for(const rec of tbl.edus){\n      const e={};\n      for(const [k,vRaw] of Object.entries(rec)){\n        let v=vRaw;\n        if(!v)continue;\n        if(NUMTYPE[k]){\n          if(v==='-'){addCand(e,k,'-',doc,99);continue;}\n          const p=PARSERS[NUMTYPE[k]](v);const w=[];if(!p.ok)w.push(p.why);\n          addCand(e,k,p.v,doc,99,w);\n        }else if(k==='egitimAdi'){\n          const sn=snapEdu(v);addCand(e,k,sn||v,doc,99);\n        }else addCand(e,k,v==='-'?'-':upTR(v),doc,99);\n      }\n      res.edus.push(e);\n    }\n  }\n  res.lines=lines;\n  return res;\n}\nfunction pdfSertList(pagesLines){\n  for(const pl of pagesLines){\n    const idx=pl.findIndex(l=>fold(l.text).startsWith('sertifikali egitimleriniz'));\n    if(idx<0)continue;\n    const out=[];let prev=pl[idx].y;\n    for(let i=idx+1;i<pl.length;i++){\n      if(prev-pl[i].y>32)break;\n      out.push(pl[i].text);prev=pl[i].y;\n    }\n    return out;\n  }\n  return null;\n}\n\n/* ===================== YENİDEN OKUMA (sayılar) ===================== */\nfunction mergeNumeric(task,p2raw,conf2){\n  const c=task.cand;\n  const P=PARSERS[task.type];\n  const p1=P(task.first),p2=p2raw?P(p2raw):null;\n  const warn=[];\n  let v,ok;\n  if(p2&&p2.ok&&(!p1.ok||p1.v===p2.v)){v=p2.v;ok=true;}\n  else if(p2&&p2.ok&&p1.ok&&p1.v!==p2.v){\n    v=p2.v;ok=true;\n    const colonArtifact=task.type==='num'&&p1.v.endsWith(p2.v)&&p1.v.length-p2.v.length<=2;\n    if(!colonArtifact)warn.push(`İki okuma farklı: ${p1.v} / ${p2.v}`);\n  }else if(p1.ok){v=p1.v;ok=true;}\n  else{v=(p2&&p2.v)||p1.v;ok=false;warn.push((p2&&p2.why)||p1.why||'Doğrulanamadı');}\n  if(task.type==='num'||task.type==='notu'){\n    if(conf2!=null&&conf2<55&&!warn.length)warn.push('Düşük OCR güveni');\n  }\n  const pl=ok&&plausibility(task.key,v);if(pl)warn.push(pl);\n  c.v=v;c.warn=warn;\n}\n\n/* ===================== KİŞİ / BELGE MODELİ ===================== */\nlet PID=0,DID=0;\nconst people=[];\nfunction mkPerson(){return{id:++PID,docs:[],c:{},edus:[],sert:null,ovr:{}};}\n\nfunction mergeCands(a,b){for(const k of Object.keys(b)){(a[k]=a[k]||[]).push(...b[k]);}}\nfunction firstV(c,k){return c[k]&&c[k][0]?c[k][0].v:null;}\nfunction bestV(c,k){const r=resolveList(c[k],k);return r?r.value:null;}\nfunction eduCompat(a,b){return nkey(a)&&nkey(b)&&(nkey(a).startsWith(nkey(b))||nkey(b).startsWith(nkey(a))||lev(nkey(a),nkey(b))<=2);}\nfunction eduMatch(a,b){\n  const g=(e,k)=>{const r=resolveList(e[k],k);return r&&nkey(r.value)?r.value:null;};\n  const dn=[g(a,'diplomaNo'),g(b,'diplomaNo')],mz=[g(a,'mezuniyetTarihi'),g(b,'mezuniyetTarihi')],en=[g(a,'egitimAdi'),g(b,'egitimAdi')],un=[g(a,'universite'),g(b,'universite')];\n  let anchor=false;\n  if(dn[0]&&dn[1]){if(nkey(dn[0])!==nkey(dn[1]))return false;anchor=true;}\n  if(mz[0]&&mz[1]){if(nkey(mz[0])!==nkey(mz[1]))return false;anchor=true;}\n  if(en[0]&&en[1]){if(nkey(en[0])!==nkey(en[1]))return false;anchor=true;}\n  if(un[0]&&un[1]){if(!eduCompat(un[0],un[1]))return false;anchor=true;}\n  return anchor;\n}\nfunction nameKeyOf(p){\n  const ad=bestV(p.c,'ad'),so=bestV(p.c,'soyad');\n  if(ad&&so)return nkey(ad+so);\n  const as=firstV(p.c,'adsoyad');return as?nkey(as):null;\n}\nfunction personsMatch(a,b){\n  const tcA=bestV(a.c,'tc'),tcB=bestV(b.c,'tc');\n  if(tcA&&tcB&&tcA===tcB)return true;\n  const nA=nameKeyOf(a),nB=nameKeyOf(b);\n  const dA=bestV(a.c,'dogumTarihi'),dB=bestV(b.c,'dogumTarihi');\n  const nameSim=nA&&nB&&nA.length>=6&&nB.length>=6&&lev(nA,nB)<=Math.max(2,Math.round(Math.max(nA.length,nB.length)*0.12));\n  if(nA&&nB&&!nameSim)return false;\n  if(dA&&dB&&nkey(dA)!==nkey(dB))return false;\n  if(tcA&&tcB&&tcA!==tcB)return false;\n  const bA=bestV(a.c,'baba'),bB=bestV(b.c,'baba');\n  if(bA&&bB&&lev(nkey(bA),nkey(bB))>2)return false;\n  if(nameSim&&(dA&&dB))return true;\n  if(nameSim&&!(dA&&dB))return true;\n  // eğitim kaydı üzerinden eşleşme (ör. yalnızca eğitim ekranı)\n  for(const ea of a.edus)for(const eb of b.edus){\n    const d1=bestV(ea,'diplomaNo'),d2=bestV(eb,'diplomaNo'),m1=bestV(ea,'mezuniyetTarihi'),m2=bestV(eb,'mezuniyetTarihi');\n    if(d1&&d2&&m1&&m2&&nkey(d1)===nkey(d2)&&nkey(m1)===nkey(m2))return true;\n  }\n  return false;\n}\nfunction mergePersons(a,b){\n  a.docs.push(...b.docs);\n  mergeCands(a.c,b.c);\n  if(b.sert&&!a.sert)a.sert=b.sert;\n  for(const eb of b.edus){\n    const hit=a.edus.find(ea=>eduMatch(ea,eb));\n    if(hit)mergeCands(hit,eb);else a.edus.push(eb);\n  }\n  // kullanıcı düzenlemeleri\n  Object.assign(a.ovr,b.ovr);\n  // edu birleştirme tekrarı\n  let changed=true;\n  while(changed){\n    changed=false;\n    outer:for(let i=0;i<a.edus.length;i++)for(let j=i+1;j<a.edus.length;j++){\n      if(eduMatch(a.edus[i],a.edus[j])){mergeCands(a.edus[i],a.edus[j]);a.edus.splice(j,1);changed=true;break outer;}\n    }\n  }\n}\nfunction consolidate(){\n  let again=true;\n  while(again){\n    again=false;\n    outer:for(let i=0;i<people.length;i++)for(let j=i+1;j<people.length;j++){\n      if(personsMatch(people[i],people[j])){mergePersons(people[i],people[j]);people.splice(j,1);again=true;break outer;}\n    }\n  }\n}\n\n/* ===================== ÇÖZÜMLEME (çapraz doğrulama) ===================== */\nconst PREFIX_OK=new Set(['universite','fakulte','bolum','brans','egitimAdi']);\nfunction resolveList(list,fieldKey){\n  if(!list||!list.length)return null;\n  const groups=new Map();\n  for(const c of list){\n    const k=nkey(c.v);\n    if(!groups.has(k))groups.set(k,[]);\n    groups.get(k).push(c);\n  }\n  if(PREFIX_OK.has(fieldKey)){\n    const ks=[...groups.keys()].sort((a,b)=>b.length-a.length);\n    for(let i=0;i<ks.length;i++)for(let j=i+1;j<ks.length;j++){\n      const a=ks[i],b=ks[j];\n      if(groups.has(a)&&groups.has(b)&&b.length>=4&&a.startsWith(b)){groups.get(a).push(...groups.get(b));groups.delete(b);}\n    }\n  }\n  const arr=[...groups.entries()].map(([k,items])=>({k,items,docs:new Set(items.map(i=>i.doc)).size,conf:Math.max(...items.map(i=>i.conf)),warns:items.some(i=>i.warn.length)}));\n  arr.sort((a,b)=>b.docs-a.docs||(a.warns-b.warns)||b.conf-a.conf);\n  const best=arr[0];\n  const rep=[...best.items].sort((a,b)=>(a.warn.length-b.warn.length)||(PREFIX_OK.has(fieldKey)?b.v.length-a.v.length:0)||b.conf-a.conf)[0];\n  const alts=arr.slice(1).map(g=>({v:g.items[0].v,src:g.items.map(i=>i.src).join(', ')}));\n  let status,note=null;\n  const warns=[...new Set(best.items.flatMap(i=>i.warn))];\n  if(arr.length>1){status='bad';note='Kaynaklar farklı okundu';}\n  else if(best.docs>=2){status=warns.length?'warn':'ok';note=warns.join('; ')||null;}\n  else if(warns.length){status='warn';note=warns.join('; ');}\n  else if(fieldKey==='tc'){status='ok';note=null;}\n  else if(best.conf<65){status='warn';note='Düşük OCR güveni';}\n  else status='single';\n  return{value:rep.v,status,note,alts,docs:best.docs,srcs:best.items.map(i=>i.src)};\n}\nfunction derivedNames(p){\n  const out={};\n  const bel=(p.c.adsoyad||[])[0];if(!bel)return out;\n  const title=(p.c.adsoyadTitle||[])[0];\n  let words=bel.v.split(/\\s+/).filter(Boolean);\n  const warn=[];\n  if(title&&lev(nkey(title.v),nkey(bel.v))<=2)words=upTR(title.v).split(/\\s+/).filter(Boolean);\n  else if(words.length>=3)warn.push('Ad/soyad ayrımı belgeden tahmin edildi');\n  if(words.length>=2){\n    const soy=words[words.length-1],ad=words.slice(0,-1).join(' ');\n    const w2=[...warn,...bel.warn];\n    out.ad=[{v:ad,doc:bel.doc,src:bel.src,conf:bel.conf,warn:w2}];\n    out.soyad=[{v:soy,doc:bel.doc,src:bel.src,conf:bel.conf,warn:w2}];\n  }else if(words.length===1){\n    out.soyad=[{v:words[0],doc:bel.doc,src:bel.src,conf:bel.conf,warn:['Ad ve soyad ayrılamadı']}];\n  }\n  return out;\n}\nconst P_FIELDS=[['ad','Adı'],['soyad','Soyadı'],['tc','T.C. Kimlik No'],['baba','Baba Adı'],['anne','Anne Adı'],['dogumTarihi','Doğum Tarihi'],['dogumYeri','Doğum Yeri'],['cinsiyet','Cinsiyeti'],['uyruk','Uyruğu'],['durumu','Durumu (Sağlık Bak.)']];\nconst E_FIELDS=[['egitimAdi','Eğitim Adı'],['universite','Üniversite'],['fakulte','Fakülte'],['bolum','Program / Bölüm'],['diplomaNo','Diploma No'],['diplomaNotu','Diploma Notu'],['mezuniyetTarihi','Mezuniyet Tarihi'],['mezunDurum','Mezuniyet Durumu'],['tescilTarihi','Tescil Tarihi'],['tescilNo','Tescil No'],['brans','Branş'],['iptalSebebi','İptal Sebebi'],['iptalTarihi','İptal Tarihi']];\nfunction personView(p){\n  const d=derivedNames(p);\n  const get=k=>{\n    let list=(p.c[k]||[]).slice();\n    if(d[k])list=list.concat(d[k]);\n    return resolveList(list,k);\n  };\n  const flds=P_FIELDS.map(([k,l])=>({k,l,r:get(k),scope:'p'}));\n  // belge + banka ad/soyad çapraz kontrol\n  return{flds,edus:p.edus.map(e=>E_FIELDS.map(([k,l])=>({k,l,r:resolveList(e[k],k),scope:'e'})))};\n}\n</script>\n\n<script id=\"app\">\n/* ===================== OCR MOTORU ===================== */\nlet workerP=null;\nconst TUR_LANGPATH='https://cdn.jsdelivr.net/npm/@tesseract.js-data/tur@1.0.0/4.0.0_best_int';\nasync function getWorker(setStatus){\n  if(workerP)return workerP;\n  workerP=(async()=>{\n    if(typeof Tesseract==='undefined')throw new Error('OCR kütüphanesi yüklenemedi (internet bağlantısını kontrol edin).');\n    const mk=async(opts)=>Tesseract.createWorker('tur',1,Object.assign({logger:m=>{if(m.status&&setStatus&&m.progress!=null)setStatus(m.status,m.progress);}},opts));\n    try{return await mk({langPath:TUR_LANGPATH,gzip:true});}\n    catch(e){console.warn('best_int dil verisi alınamadı, varsayılana düşülüyor',e);return await mk({});}\n  })();\n  workerP.catch(()=>{workerP=null;});\n  return workerP;\n}\nfunction wordsFromData(data){\n  const out=[];\n  const blocks=data.blocks||[];\n  for(const b of blocks)for(const p of b.paragraphs||[])for(const l of p.lines||[]){\n    const words=(l.words||[]).map(w=>({text:(w.text||'').trim(),conf:w.confidence,x0:w.bbox.x0,y0:w.bbox.y0,x1:w.bbox.x1,y1:w.bbox.y1})).filter(w=>w.text);\n    if(!words.length)continue;\n    out.push({text:words.map(w=>w.text).join(' '),conf:l.confidence,words,y0:l.bbox.y0,y1:l.bbox.y1,x0:l.bbox.x0,x1:l.bbox.x1});\n  }\n  out.sort((a,b)=>a.y0-b.y0);\n  return out;\n}\nasync function toCanvas(bitmap){\n  const scale=Math.min(3,Math.max(1,1800/bitmap.width));\n  let w=Math.round(bitmap.width*scale),h=Math.round(bitmap.height*scale);\n  if(h>9000){const k=9000/h;w=Math.round(w*k);h=9000;}\n  const c=document.createElement('canvas');c.width=w;c.height=h;\n  const ctx=c.getContext('2d');\n  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);\n  ctx.imageSmoothingQuality='high';\n  try{ctx.filter='grayscale(1)';}catch(e){}\n  ctx.drawImage(bitmap,0,0,w,h);\n  return c;\n}\nasync function recognizeCanvas(worker,canvas,psm,wl){\n  await worker.setParameters({tessedit_pageseg_mode:String(psm),tessedit_char_whitelist:wl||''});\n  return worker.recognize(canvas,{},{blocks:true,text:true});\n}\nasync function rescanTasks(worker,canvas,res){\n  if(!res.tasks.length)return;\n  for(const t of res.tasks){\n    const vx=res.valueX!=null?res.valueX:t.firstX;\n    const x0=Math.max(0,Math.min(vx,t.firstX+40)-5);\n    const x1=Math.min(canvas.width,Math.max(t.lastX,x0+60)+14);\n    const y0=Math.max(0,t.y0-4),y1=Math.min(canvas.height,t.y1+4);\n    if(x1-x0<20||y1-y0<8)continue;\n    const pad=24,c=document.createElement('canvas');\n    c.width=(x1-x0)+pad*2;c.height=(y1-y0)+pad*2;\n    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);\n    ctx.drawImage(canvas,x0,y0,x1-x0,y1-y0,pad,pad,x1-x0,y1-y0);\n    try{\n      const r=await recognizeCanvas(worker,c,7,WHITELIST[t.type]);\n      const txt=(r.data.text||'').trim();\n      mergeNumeric(t,txt,r.data.confidence);\n    }catch(e){mergeNumeric(t,null,null);}\n  }\n  await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});\n}\n\n/* ===================== DOSYA İŞLEME ===================== */\nconst queueEl=document.getElementById('queue'),peopleEl=document.getElementById('people'),msgEl=document.getElementById('msg');\nconst tasksQ=[];let running=false;let lastDocId=null;\nfunction scrollToSummary(){\n  const p=people.find(x=>x.docs.some(d=>d.id===lastDocId));if(!p)return;\n  const el=document.querySelector('.person[data-pid=\"'+p.id+'\"] .sum');\n  if(el){el.scrollIntoView({behavior:'smooth',block:'end'});el.style.outline='3px solid #1f5fbf';setTimeout(()=>{el.style.outline='';},1800);}\n}\nfunction showMsg(t){msgEl.textContent=t;msgEl.style.display=t?'block':'none';}\nfunction addQueueItem(name){\n  const d=document.createElement('div');d.className='qi';\n  d.innerHTML=`<span class=\"nm\">${esc(name)}</span><span class=\"bar\"><i></i></span><span class=\"stt\">sırada</span>`;\n  queueEl.appendChild(d);\n  return{set:(st,p)=>{d.querySelector('.stt').textContent=st;if(p!=null)d.querySelector('.bar i').style.width=Math.round(p*100)+'%';},\n    done:()=>{d.className='qi done';d.querySelector('.stt').textContent='tamamlandı';d.querySelector('.bar i').style.width='100%';setTimeout(()=>d.remove(),2500);},\n    err:m=>{d.className='qi err';d.querySelector('.stt').textContent=m;}};\n}\nfunction handleFiles(files){\n  for(const f of files){\n    if(!/^image\\//.test(f.type)&&!/pdf$/i.test(f.type)&&!/\\.(pdf|png|jpe?g|webp|bmp|heic)$/i.test(f.name))continue;\n    tasksQ.push({file:f,ui:addQueueItem(f.name||'yapıştırılan görsel')});\n  }\n  runQueue();\n}\nasync function runQueue(){\n  if(running)return;running=true;\n  while(tasksQ.length){\n    const t=tasksQ.shift();\n    try{await processFile(t.file,t.ui);t.ui.done();}\n    catch(e){console.error(e);t.ui.err('hata: '+(e.message||e));showMsg('Bir dosya okunamadı: '+(e.message||e));}\n  }\n  running=false;\n  setTimeout(scrollToSummary,150);\n}\nfunction finishDoc(doc,res,rawText){\n  const p=mkPerson();\n  doc.raw=rawText;\n  p.docs.push(doc);\n  p.c=res.person;p.edus=res.edus;p.sert=res.sert;\n  const found=Object.keys(res.person).length+res.edus.length;\n  doc.kind=(res.person.tc||res.person.adsoyad)?'Mezun Belgesi':'Doktor Bilgi Bankası';\n  if(!found){showMsg(`\"${doc.name}\" içinde tanınan alan bulunamadı. Doğru ekran görüntüsü mü?`);}\n  people.push(p);\n  consolidate();\n  render();\n  lastDocId=doc.id;\n}\nasync function processFile(file,ui){\n  const doc={id:++DID,name:file.name||'yapıştırılan görsel',label:'',url:null,raw:''};\n  const isPdf=/pdf/i.test(file.type)||/\\.pdf$/i.test(file.name);\n  doc.label=`Görsel ${doc.id}`;\n  if(isPdf){\n    ui.set('PDF okunuyor');\n    if(typeof pdfjsLib==='undefined')throw new Error('PDF kütüphanesi yüklenemedi');\n    pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';\n    const buf=new Uint8Array(await file.arrayBuffer());\n    const pdf=await pdfjsLib.getDocument({data:buf}).promise;\n    const merged={person:{},edus:[],tasks:[],sert:null};\n    const pagesLines=[];let raw='';let textItems=0;\n    for(let pn=1;pn<=pdf.numPages;pn++){\n      const page=await pdf.getPage(pn);\n      const tc=await page.getTextContent();\n      textItems+=tc.items.length;\n      if(pn===1){\n        try{const vp=page.getViewport({scale:0.5});const c=document.createElement('canvas');c.width=vp.width;c.height=vp.height;await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;doc.url=c.toDataURL('image/jpeg',0.8);}catch(e){}\n      }\n      const r=parsePdfPage(tc.items,doc);\n      pagesLines.push(pdfGroupLines(tc.items));\n      raw+=r.lines.map(l=>l.text).join('\\n')+'\\n';\n      mergeCands(merged.person,r.person);merged.edus.push(...r.edus);if(r.sert)merged.sert=r.sert;\n    }\n    const sl=pdfSertList(pagesLines);\n    if(sl&&sl.length)merged.sert='Sertifikalı eğitim: '+sl.join('; ');\n    if(textItems<20)throw new Error('PDF’de metin katmanı yok (taranmış). Sayfayı ekran görüntüsü olarak ekleyin.');\n    doc.label=`PDF ${doc.id}`;\n    ui.set('çözümleniyor',0.9);\n    finishDoc(doc,merged,raw);\n    return;\n  }\n  doc.url=URL.createObjectURL(file);\n  ui.set('OCR motoru hazırlanıyor',0.05);\n  const worker=await getWorker((s,p)=>ui.set(s.includes('loading')||s.includes('init')?'dil verisi yükleniyor':'okunuyor',0.05+p*0.5));\n  ui.set('görsel hazırlanıyor',0.1);\n  const bmp=await createImageBitmap(file);\n  const canvas=await toCanvas(bmp);\n  ui.set('okunuyor',0.2);\n  const r=await recognizeCanvas(worker,canvas,6,'');\n  const lines=wordsFromData(r.data);\n  const res=parseLines(lines,doc);\n  ui.set('sayılar doğrulanıyor',0.8);\n  await rescanTasks(worker,canvas,res);\n  doc.label=`Görsel ${doc.id}`;\n  finishDoc(doc,res,r.data.text||'');\n}\n\n/* ===================== ARAYÜZ ===================== */\nconst dropEl=document.getElementById('drop'),fileEl=document.getElementById('file');\n['dragenter','dragover'].forEach(e=>document.addEventListener(e,ev=>{ev.preventDefault();dropEl.classList.add('over');}));\n['dragleave','drop'].forEach(e=>document.addEventListener(e,ev=>{ev.preventDefault();if(e==='dragleave'&&ev.relatedTarget)return;dropEl.classList.remove('over');}));\ndocument.addEventListener('drop',ev=>{ev.preventDefault();dropEl.classList.remove('over');handleFiles([...ev.dataTransfer.files]);});\ndocument.addEventListener('paste',ev=>{const fs=[...(ev.clipboardData?ev.clipboardData.files:[])];if(fs.length)handleFiles(fs);});\ndocument.getElementById('pick').onclick=()=>fileEl.click();\ndropEl.onclick=()=>fileEl.click();\nfileEl.onchange=()=>{handleFiles([...fileEl.files]);fileEl.value='';};\ndocument.getElementById('clearAll').onclick=()=>{if(!people.length||confirm('Tüm kişiler silinsin mi?')){people.length=0;showMsg('');render();}};\nconst lb=document.getElementById('lb');\nlb.onclick=()=>{lb.style.display='none';};\n\nfunction valOf(p,scope,e,k,r){\n  const key=(scope==='p'?'p:':'e'+p.edus.indexOf(e)+':')+k;\n  return key in p.ovr?p.ovr[key]:(r?r.value:'');\n}\nfunction statusMeta(r,edited){\n  if(edited)return{cls:'s-edit',chip:'düzenlendi'};\n  if(!r)return{cls:'',chip:'—'};\n  if(r.status==='ok')return{cls:'s-ok',chip:'✓ doğrulandı'};\n  if(r.status==='bad')return{cls:'s-bad',chip:'⚠ farklı okundu'};\n  if(r.status==='warn')return{cls:'s-warn',chip:'⚠ kontrol et'};\n  return{cls:'',chip:'tek kaynak'};\n}\nfunction rowHTML(p,scope,eIdx,f,view){\n  const e=scope==='e'?p.edus[eIdx]:null;\n  const ovrKey=(scope==='p'?'p:':'e'+eIdx+':')+f.k;\n  const edited=ovrKey in p.ovr;\n  const r=f.r;\n  const val=edited?p.ovr[ovrKey]:(r?r.value:'');\n  const sm=statusMeta(r,edited);\n  let note='';\n  if(!edited&&r){\n    const parts=[];\n    if(r.note)parts.push(esc(r.note));\n    if(r.alts&&r.alts.length)parts.push('Diğer okuma: '+r.alts.map(a=>`<button data-alt=\"${esc(a.v)}\" title=\"${esc(a.src)}\">${esc(a.v)}</button>`).join(' '));\n    if(parts.length)note=`<div class=\"note ${r.status==='bad'?'bad':''}\">${parts.join(' &nbsp;')}</div>`;\n  }\n  return `<div class=\"row ${sm.cls}\" data-pid=\"${p.id}\" data-scope=\"${scope}\" data-e=\"${eIdx}\" data-k=\"${f.k}\" data-ovr=\"${esc(ovrKey)}\">\n    <label>${esc(f.l)}</label>\n    <input value=\"${esc(val)}\" spellcheck=\"false\">\n    <span class=\"chip\" title=\"${esc(r?r.srcs.join(', '):'')}\">${sm.chip}</span>\n    <button class=\"cp\" title=\"Kopyala\">Kopyala</button>\n    ${note}</div>`;\n}\nfunction personText(p){\n  const v=personView(p);\n  const L=[];\n  const g=(scope,eIdx,f)=>{const ok=(scope==='p'?'p:':'e'+eIdx+':')+f.k;return ok in p.ovr?p.ovr[ok]:(f.r?f.r.value:'');};\n  const ad=g('p',0,v.flds[0]),so=g('p',0,v.flds[1]);\n  L.push('KİŞİSEL BİLGİLER');\n  L.push(`Ad Soyad: ${ad} ${so}`.trim());\n  v.flds.slice(2).forEach(f=>{const x=g('p',0,f);if(x)L.push(`${f.l}: ${x}`);});\n  v.edus.forEach((fl,i)=>{\n    L.push('');L.push(`EĞİTİM ${i+1}`);\n    fl.forEach(f=>{const x=g('e',i,f);if(x&&x!=='-')L.push(`${f.l}: ${x}`);});\n  });\n  if(p.sert){L.push('');L.push(p.sert);}\n  return L.join('\\n');\n}\nfunction summaryItems(p){\n  const v=personView(p);\n  const g=(pre,f)=>{const ok=pre+f.k;return ok in p.ovr?p.ovr[ok]:(f.r?f.r.value:'');};\n  const P={};v.flds.forEach(f=>{P[f.k]=g('p:',f);});\n  const out=[];\n  const ok=x=>x&&x!=='-';\n  const add=(l,val)=>{if(ok(val))out.push({l,v:val});};\n  add('Ad Soyad',`${P.ad||''} ${P.soyad||''}`.trim());\n  add('T.C. Kimlik No',P.tc);\n  add('Doğum Tarihi',P.dogumTarihi);\n  add('Doğum Yeri',P.dogumYeri);\n  add('Baba Adı',P.baba);\n  add('Anne Adı',P.anne);\n  v.edus.forEach((fl,i)=>{\n    const m={};fl.forEach(f=>{m[f.k]=g('e'+i+':',f);});\n    if(v.edus.length>1||ok(m.egitimAdi)){out.push({head:ok(m.egitimAdi)?m.egitimAdi:('Eğitim '+(i+1))});}\n    add('Üniversite',m.universite);\n    add('Fakülte',m.fakulte);\n    add('Diploma No',m.diplomaNo);\n    add('Diploma Notu',m.diplomaNotu);\n    add('Mezuniyet Tarihi',m.mezuniyetTarihi);\n    add('Tescil No',m.tescilNo);\n    add('Tescil Tarihi',m.tescilTarihi);\n    add('Branş',m.brans);\n  });\n  return out;\n}\nfunction summaryText(p){return summaryItems(p).map(i=>i.head?`\\n${i.head}`:`${i.l}: ${i.v}`).join('\\n').trim();}\nfunction summaryHTML(p){\n  return summaryItems(p).map(i=>i.head?`<div class=\"sline head\">${esc(i.head)}</div>`:`<div class=\"sline${/^(Diploma No|Mezuniyet Tarihi|Uzmanlığını Aldığı Tarih)$/.test(i.l)?' hot':''}\" data-copy=\"${esc(i.v)}\" title=\"Kopyalamak için tıkla\"><span>${esc(i.l)}</span><b>${esc(i.v)}</b><em>kopyala</em></div>`).join('');\n}\nfunction personHTML(p){\n  const v=personView(p);\n  const warnCount=(()=>{let n=0;const cnt=(f,pre)=>{if(f.r&&(f.r.status==='warn'||f.r.status==='bad')&&!((pre+f.k) in p.ovr))n++;};v.flds.forEach(f=>cnt(f,'p:'));v.edus.forEach((fl,i)=>fl.forEach(f=>cnt(f,'e'+i+':')));return n;})();\n  const ad=(v.flds[0].r||{}).value||'',so=(v.flds[1].r||{}).value||'';\n  const title=(ad||so)?`${esc(ad)} ${esc(so)}`:'(isim okunamadı)';\n  const tc=v.flds[2].r?v.flds[2].r.value:'';\n  const others=people.filter(x=>x.id!==p.id);\n  const thumbs=p.docs.map(d=>`<div class=\"th\" data-url=\"${d.url?esc(d.url):''}\"><${d.url?`img src=\"${esc(d.url)}\"`:'div class=\"pdfi\"'}>${d.url?'':'</div>'}<span>${esc(d.kind||'')}<br>${esc(d.label)}</span></div>`).join('');\n  const personRows=v.flds.filter(f=>f.r||f.k==='tc').map(f=>f.r?rowHTML(p,'p',0,f,v):`<div class=\"row\" ><label>${esc(f.l)}</label><input value=\"\" placeholder=\"Mezun belgesi görseli ekleyin\" data-empty=\"1\" disabled><span class=\"chip\">yok</span><span></span></div>`).join('');\n  const eduHTML=v.edus.map((fl,i)=>`<div class=\"edu\"><h4>Eğitim ${i+1}${(fl[0].r?' – '+esc(fl[0].r.value):'')}</h4>${fl.filter(f=>f.r).map(f=>rowHTML(p,'e',i,f,v)).join('')}</div>`).join('')||'<div class=\"sert\">Eğitim bilgisi bulunamadı (ör. “Eğitim Bilgileriniz” bölümü görseli ekleyin).</div>';\n  return `<div class=\"person\" data-pid=\"${p.id}\">\n    <div class=\"ph\"><h2>${title}</h2><span class=\"tc\">${esc(tc)}</span>\n      <span class=\"badge ${warnCount?'w':''}\">${warnCount?`⚠ ${warnCount} alan kontrol edilmeli`:'✓ tüm alanlar tutarlı'}</span>\n      <span class=\"sp\"></span>\n      <button class=\"btn pri\" data-act=\"copyall\">Hepsini kopyala</button>\n      <button class=\"btn\" data-act=\"del\">Sil</button></div>\n    <div class=\"thumbs\">${thumbs}</div>\n    <div class=\"body\">\n      <div class=\"sec\"><h3>Kişisel bilgiler</h3>${personRows}</div>\n      <div class=\"sec\"><h3>Eğitim bilgileri</h3>${eduHTML}${p.sert?`<div class=\"sert\">${esc(p.sert)}</div>`:''}</div>\n    </div>\n    <div class=\"sum\"><div class=\"sh\"><b>ÖZET <small style=\"font-weight:400;color:var(--mut)\">(satıra tıkla = kopyala)</small></b><button class=\"btn\" data-act=\"copysum\">Hepsini kopyala</button></div><div class=\"slist\">${summaryHTML(p)}</div></div>\n    ${others.length?`<div class=\"pf\">Başka karttaki görseli bu kişiye ekle: <select data-act=\"merge\"><option value=\"\">— seç —</option>${others.map(o=>{const n=nameKeyOf(o);const nm=(bestV(o.c,'ad')||'')+' '+(bestV(o.c,'soyad')||firstV(o.c,'adsoyad')||'');return `<option value=\"${o.id}\">${esc(nm.trim()||('Kart '+o.id))} (${o.docs.length} görsel)</option>`;}).join('')}</select></div>`:''}\n    <details class=\"raw\"><summary>Ham OCR metni (kontrol için)</summary><pre>${esc(p.docs.map(d=>`--- ${d.label}: ${d.name} ---\\n${d.raw||''}`).join('\\n'))}</pre></details>\n  </div>`;\n}\nfunction render(){\n  if(!people.length){peopleEl.innerHTML='<div class=\"empty\">Henüz görsel eklenmedi.</div>';return;}\n  peopleEl.innerHTML=people.map(personHTML).join('');\n}\nfunction copyText(txt,btn){\n  const done=()=>{if(btn){const o=btn.textContent;btn.textContent='Kopyalandı';btn.classList.add('ok');setTimeout(()=>{btn.textContent=o;btn.classList.remove('ok');},1100);}};\n  if(navigator.clipboard&&window.isSecureContext!==false){navigator.clipboard.writeText(txt).then(done,()=>fallback());}else fallback();\n  function fallback(){const t=document.createElement('textarea');t.value=txt;document.body.appendChild(t);t.select();try{document.execCommand('copy');}catch(e){}t.remove();done();}\n}\npeopleEl.addEventListener('click',ev=>{\n  const t=ev.target;\n  const card=t.closest('.person');if(!card)return;\n  const p=people.find(x=>x.id==card.dataset.pid);if(!p)return;\n  if(t.closest('.th')){const u=t.closest('.th').dataset.url;if(u){lb.querySelector('img').src=u;lb.style.display='flex';}return;}\n  if(t.dataset.act==='del'){people.splice(people.indexOf(p),1);render();return;}\n  const cc=t.closest('.sline[data-copy]');\n  if(cc){copyText(cc.dataset.copy,null);cc.classList.add('ok');setTimeout(()=>cc.classList.remove('ok'),900);return;}\n  if(t.dataset.act==='copysum'){copyText(summaryText(p),t);return;}\n  if(t.dataset.act==='copyall'){copyText(personText(p),t);return;}\n  if(t.classList.contains('cp')){const row=t.closest('.row');copyText(row.querySelector('input').value,t);return;}\n  if(t.dataset.alt!==undefined){const row=t.closest('.row');p.ovr[row.dataset.ovr]=t.dataset.alt;render();return;}\n});\npeopleEl.addEventListener('input',ev=>{\n  const row=ev.target.closest('.row');if(!row)return;\n  const card=ev.target.closest('.person');const p=people.find(x=>x.id==card.dataset.pid);\n  p.ovr[row.dataset.ovr]=ev.target.value;\n  row.className='row s-edit';row.querySelector('.chip').textContent='düzenlendi';\n  const nt=row.querySelector('.note');if(nt)nt.remove();\n});\npeopleEl.addEventListener('change',ev=>{\n  const t=ev.target;\n  if(t.dataset.act==='merge'&&t.value){\n    const card=t.closest('.person');const a=people.find(x=>x.id==card.dataset.pid),b=people.find(x=>x.id==t.value);\n    if(a&&b){mergePersons(a,b);people.splice(people.indexOf(b),1);render();}\n  }\n});\n</script>\n</body>\n</html>\n";

    const KEY_REQ = 'okuyucu_req', KEY_ACK = 'okuyucu_ack', KEY_PROG = 'okuyucu_prog', KEY_RES = 'okuyucu_res', KEY_URL = 'okuyucu_url';
    const W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    const TOOL_HASH = '#okuyucu-arac';

    // ======================================================================
    // GÖMÜLÜ OKUYUCU MOTORU (WhatsApp sayfasının İÇİNDE çalışır)
    // ======================================================================
    let ENG = null;
    // WhatsApp'ın CSP'si eval / new Function'a izin vermiyor ama blob: script'e veriyor.
    // Bu yüzden aracın çekirdeği blob script olarak sayfaya eklenir.
    async function engine() {
        if (ENG) return ENG;
        const m = /<script id="core">([\s\S]*?)<\/script>/.exec(TOOL_HTML);
        if (!m) throw new Error('Gömülü araç çekirdeği bulunamadı');
        const code = '(function(){\n' + m[1] + '\nwindow.__okuyucuCore={parseLines,parsePdfPage,pdfGroupLines,pdfSertList,mergeCands,mergeNumeric,mkPerson,consolidate,personView,people,PARSERS,WHITELIST};\n})();';
        const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript;charset=utf-8' }));
        await new Promise((res, rej) => {
            const sc = document.createElement('script');
            sc.src = url;
            sc.onload = () => { sc.remove(); res(); };
            sc.onerror = () => { sc.remove(); rej(new Error('Çekirdek betiği yüklenemedi (sayfa güvenlik ayarı)')); };
            document.documentElement.appendChild(sc);
        });
        const C = W.__okuyucuCore;
        if (!C) throw new Error('Çekirdek hazır değil');
        ENG = C; ENG.did = 0;
        return ENG;
    }
    function describePerson(p, personView) {
        const v = personView(p);
        const getv = (pre, f) => { const k = pre + f.k; return k in p.ovr ? p.ovr[k] : (f.r ? f.r.value : ''); };
        const warnOf = (pre, f) => {
            if ((pre + f.k) in p.ovr) return null;
            const r = f.r; if (!r) return null;
            if (r.status === 'bad') return r.note || 'Kaynaklar farklı okundu';
            if (r.status === 'warn') return r.note || 'Kontrol et';
            return null;
        };
        const P = {}, PW = {};
        v.flds.forEach(f => { P[f.k] = getv('p:', f); PW[f.k] = warnOf('p:', f); });
        const lines = [];
        const ok = x => x && x !== '-';
        const add = (l, val, w) => { if (ok(val)) lines.push({ l: l, v: val, w: w || null }); };
        const full = ((P.ad || '') + ' ' + (P.soyad || '')).trim();
        add('Ad Soyad', full, PW.ad || PW.soyad);
        add(/^99\d{9}$/.test(P.tc || '') ? 'Yabancı Kimlik No' : 'T.C. Kimlik No', P.tc, PW.tc);
        
        
        
        
        const gecerliMi = (fl, i) => {
            const g = {}; fl.forEach(f => { g[f.k] = getv('e' + i + ':', f); });
            const TR = /^\d{2}[.\/-]\d{2}[.\/-]\d{4}$/;
            return [/\d/.test(g.diplomaNo || '') && String(g.diplomaNo).length <= 25, TR.test(g.mezuniyetTarihi || '') || /^\d{4}$/.test(g.mezuniyetTarihi || ''), /^\d{4,10}$/.test(g.tescilNo || ''), TR.test(g.tescilTarihi || '')].filter(Boolean).length >= 2;   // e-Devlet yazıları gibi çöp satırlar eğitim sayılmaz
        };
        const nGec = v.edus.filter((fl, i) => gecerliMi(fl, i)).length;
        // birden çok eğitim varsa en yenisi (tescil tarihi, yoksa mezuniyet) en üstte gelsin
        const tkey = (fl, i) => {
            const g = {}; fl.forEach(f => { g[f.k] = getv('e' + i + ':', f); });
            const pd = x => { const m = /^(\d{2})[.\/-](\d{2})[.\/-](\d{4})$/.exec(String(x || '').trim()); if (m) return +m[3] * 10000 + +m[2] * 100 + +m[1]; const y = /^(\d{4})$/.exec(String(x || '').trim()); return y ? +y[1] * 10000 : 0; };
            return Math.max(pd(g.tescilTarihi), pd(g.mezuniyetTarihi));
        };
        const sira = v.edus.map((fl, i) => i).sort((a, b) => (tkey(v.edus[b], b) - tkey(v.edus[a], a)) || (a - b));
        let ilkEdu = true;
        sira.forEach(i => {
            const fl = v.edus[i];
            if (!gecerliMi(fl, i)) return;
            const m = {}, mw = {};
            fl.forEach(f => { m[f.k] = getv('e' + i + ':', f); mw[f.k] = warnOf('e' + i + ':', f); });
            const enYeni = nGec > 1 && ilkEdu; ilkEdu = false;
            if (nGec > 1 || ok(m.egitimAdi)) lines.push({ head: (ok(m.egitimAdi) ? m.egitimAdi : ('Eğitim ' + (i + 1))) + (enYeni ? ' (en yeni)' : '') });
            add('Üniversite', m.universite, mw.universite);
            add('Fakülte', m.fakulte, mw.fakulte);
            add('Diploma No', m.diplomaNo, mw.diplomaNo);
            add('Diploma Notu', m.diplomaNotu, mw.diplomaNotu);
            add((!m.diplomaNo && /UZMANLIK/i.test(m.egitimAdi || '')) ? 'Uzmanlığını Aldığı Tarih' : 'Mezuniyet Tarihi', m.mezuniyetTarihi, mw.mezuniyetTarihi);
            add('Tescil No', m.tescilNo, mw.tescilNo);
            add('Tescil Tarihi', m.tescilTarihi, mw.tescilTarihi);
            add('Branş', m.brans, mw.brans);
        });
        return { name: full, tc: P.tc || '', lines: lines, warnCount: lines.filter(x => x.w).length, docs: p.docs.map(d => d.label), sert: p.sert || null };
    }

    function gmGet(url) {
        return new Promise((res, rej) => {
            GM_xmlhttpRequest({
                method: 'GET', url: url, responseType: 'arraybuffer', timeout: 240000,
                onload: r => (r.status >= 200 && r.status < 400 && r.response) ? res(r.response) : rej(new Error('İndirilemedi (HTTP ' + r.status + '): ' + url.split('/').pop())),
                onerror: () => rej(new Error('İndirilemedi: ' + url.split('/').pop())),
                ontimeout: () => rej(new Error('Zaman aşımı: ' + url.split('/').pop()))
            });
        });
    }
    function idbPut(dbName, storeName, key, value) {
        return new Promise((res, rej) => {
            const rq = indexedDB.open(dbName);
            rq.onupgradeneeded = () => { try { rq.result.createObjectStore(storeName); } catch (e) {} };
            rq.onerror = () => rej(rq.error);
            rq.onsuccess = () => {
                const db = rq.result;
                if (!db.objectStoreNames.contains(storeName)) { db.close(); return rej(new Error('IDB deposu yok')); }
                const tx = db.transaction(storeName, 'readwrite');
                tx.objectStore(storeName).put(value, key);
                tx.oncomplete = () => { db.close(); res(); };
                tx.onerror = () => { db.close(); rej(tx.error); };
            };
        });
    }
    const CDN_WORKER = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js';
    const CDN_CORE = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/tesseract-core-simd-lstm.wasm.js';
    const CDN_LANG = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/tur@1.0.0/4.0.0_best_int/tur.traineddata.gz';
    let workerP = null;
    // WhatsApp'ın CSP'si "worker-src" ile blob: işçilerini (Web Worker) engelliyor. Bu yüzden Tesseract'ın işçi kodunu
    // görünmez bir iframe'in içinde (ana iş parçacığında) çalıştırıp sahte bir Worker ile konuşturuyoruz.
    // (blob: betikleri script-src ile serbest.) OCR sırasında sayfa birkaç saniye donabilir.
    function loadBlobScript(win, blob, name) {
        return new Promise((res, rej) => {
            const url = URL.createObjectURL(blob);
            const sc = win.document.createElement('script');
            sc.onload = () => res();
            sc.onerror = () => rej(new Error(name + ' yüklenemedi (sayfa güvenlik ayarı)'));
            sc.src = url;
            win.document.documentElement.appendChild(sc);
        });
    }
    function getOcrWorker(onStatus) {
        if (workerP) return workerP;
        workerP = (async () => {
            if (typeof Tesseract === 'undefined') throw new Error('OCR kütüphanesi yüklenemedi');
            onStatus('OCR motoru indiriliyor (ilk seferde ~6 MB)…');
            const [wjs, core, lang] = await Promise.all([gmGet(CDN_WORKER), gmGet(CDN_CORE), gmGet(CDN_LANG)]);
            try { await idbPut('keyval-store', 'keyval', './tur.traineddata', new Uint8Array(lang)); } catch (e) { throw new Error('Dil verisi kaydedilemedi: ' + e.message); }
            onStatus('OCR motoru başlatılıyor…');
            // görünmez iframe
            const fr = document.createElement('iframe');
            fr.id = 'wa-sum-ocr';
            fr.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;border:0;visibility:hidden';
            document.body.appendChild(fr);
            const iw = fr.contentWindow;
            let fake = null;
            class FakeWorker {
                constructor() { fake = this; this.onmessage = null; this.onerror = null; }
                postMessage(data) { setTimeout(() => { try { iw.dispatchEvent(new iw.MessageEvent('message', { data: data })); } catch (e) { if (this.onerror) this.onerror({ message: String(e && e.message || e) }); } }, 0); }
                terminate() {}
            }
            // işçi kodu cevabını postMessage ile verir: iframe içinde bunu bizim sahte işçiye yönlendir
            iw.postMessage = obj => { setTimeout(() => { if (fake && fake.onmessage) fake.onmessage({ data: obj }); }, 0); };
            await loadBlobScript(iw, new Blob([core], { type: 'text/javascript;charset=utf-8' }), 'OCR çekirdeği');   // TesseractCore globali (importScripts gerekmez)
            await loadBlobScript(iw, new Blob([wjs], { type: 'text/javascript;charset=utf-8' }), 'OCR işçisi');
            const OrigWorker = window.Worker;
            window.Worker = FakeWorker;
            try {
                return await Tesseract.createWorker('tur', 1, { workerPath: 'about:blank', workerBlobURL: false, logger: () => {}, errorHandler: () => {} });
            } catch (err) {
                throw new Error('OCR motoru başlatılamadı: ' + ((err && (err.message || String(err))) || 'ayrıntı yok'));
            } finally { window.Worker = OrigWorker; }
        })();
        workerP.catch(() => { workerP = null; });
        return workerP;
    }
    function wordsFromData(data) {
        const out = [];
        for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
            const words = (l.words || []).map(w => ({ text: (w.text || '').trim(), conf: w.confidence, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 })).filter(w => w.text);
            if (!words.length) continue;
            out.push({ text: words.map(w => w.text).join(' '), conf: l.confidence, words: words, y0: l.bbox.y0, y1: l.bbox.y1, x0: l.bbox.x0, x1: l.bbox.x1 });
        }
        out.sort((a, b) => a.y0 - b.y0);
        return out;
    }
    function toCanvas(bitmap) {
        const scale = Math.min(3, Math.max(1, 1800 / bitmap.width));
        let w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
        if (h > 9000) { const k = 9000 / h; w = Math.round(w * k); h = 9000; }
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingQuality = 'high';
        try { ctx.filter = 'grayscale(1)'; } catch (e) {}
        ctx.drawImage(bitmap, 0, 0, w, h);
        return c;
    }
    async function recognizeCanvas(worker, canvas, psm, wl) {
        await worker.setParameters({ tessedit_pageseg_mode: String(psm), tessedit_char_whitelist: wl || '' });
        return worker.recognize(canvas, {}, { blocks: true, text: true });
    }
    async function rescanTasks(E, worker, canvas, res) {
        if (!res.tasks.length) return;
        for (const t of res.tasks) {
            const vx = res.valueX != null ? res.valueX : t.firstX;
            const x0 = Math.max(0, Math.min(vx, t.firstX + 40) - 5);
            const x1 = Math.min(canvas.width, Math.max(t.lastX, x0 + 60) + 14);
            const y0 = Math.max(0, t.y0 - 4), y1 = Math.min(canvas.height, t.y1 + 4);
            if (x1 - x0 < 20 || y1 - y0 < 8) continue;
            const pad = 24, c = document.createElement('canvas');
            c.width = (x1 - x0) + pad * 2; c.height = (y1 - y0) + pad * 2;
            const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(canvas, x0, y0, x1 - x0, y1 - y0, pad, pad, x1 - x0, y1 - y0);
            try {
                const r = await recognizeCanvas(worker, c, 7, E.WHITELIST[t.type]);
                E.mergeNumeric(t, (r.data.text || '').trim(), r.data.confidence);
            } catch (e) { E.mergeNumeric(t, null, null); }
        }
        await worker.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' });
    }
    function finishDoc(E, doc, res, raw) {
        const p = E.mkPerson();
        doc.raw = raw; p.docs.push(doc);
        p.c = res.person; p.edus = res.edus; p.sert = res.sert;
        E.people.push(p);
        E.consolidate();
    }

    // ---------- Sağlık Bakanlığı "EĞİTİM VE TESCİL BİLGİLERİ" (uzmanlık tescil) belgesi ----------
    const TS_DATE = /\b(\d{2}\.\d{2}\.\d{4})\b/;
    const trUp = x => String(x || '').toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ').trim();
    function isTescilLayout(text) { return /K[İIiı]ML[İIiı]K\s+B[İIiı]LG/i.test(text) && /TESC[İIiı]L/i.test(text); }
    function tescilCand(doc, v, ok, why) { return { v: v, doc: doc.id, src: doc.label, conf: 99, warn: ok ? [] : [why || 'Doğrulanamadı'] }; }
    function tescilPerson(E, doc, lines) {
        const person = {};
        const put = (k, v, kind) => {
            v = String(v || '').trim(); if (!v) return;
            let ok = true, why = '';
            if (kind === 'tc') { const r = E.PARSERS.tc(v); v = r.v; ok = r.ok; why = r.why; }
            else if (kind === 'date') { const r = E.PARSERS.date(v); v = r.v; ok = r.ok; why = r.why; }
            else v = trUp(v.replace(/[^A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû \-'.]/g, ' '));
            if (!v) return;
            (person[k] = person[k] || []).push(tescilCand(doc, v, ok, why));
        };
        const rules = [
            [/^T\.?C\.?\s*K[İIiı]ML[İIiı]K\s*NO\s*[:：]?\s*(.+)$/i, 'tc', 'tc'],
            [/^SOYAD[IİiıI]?\s*[:：]\s*(.+)$/i, 'soyad'],
            [/^ANNE\s*AD[IİiıI]\s*[:：]\s*(.+)$/i, 'anne'],
            [/^BABA\s*AD[IİiıI]\s*[:：]\s*(.+)$/i, 'baba'],
            [/^DO[ĞGğg]UM\s*TAR[İIiı]H[İIiı]\s*[:：]\s*(.+)$/i, 'dogumTarihi', 'date'],
            [/^DO[ĞGğg]UM\s*YER[İIiı]\s*[:：]\s*(.+)$/i, 'dogumYeri'],
            [/^AD\s*[:：]\s*(.+)$/i, 'ad']
        ];
        for (const ln of lines) {
            const t = ln.trim();
            for (const r of rules) { const m = r[0].exec(t); if (m) { put(r[1], m[1], r[2]); break; } }
        }
        return person;
    }
    function tescilEdu(E, doc, kurum, dates, no) {
        const e = {};
        const add = (k, v, ok, why) => { if (v) e[k] = [tescilCand(doc, v, ok, why)]; };
        add('egitimAdi', 'TIPTA UZMANLIK', true);
        if (kurum) {
            let k = trUp(kurum);
            k = k.replace(/(ÜNİVERSİTE)\s+(Sİ)\b/g, '$1$2').replace(/(HASTALIKL)\s+(ARI)\b/g, '$1$2');
            const i = k.lastIndexOf(' - ');
            let uni = k, brans = '';
            if (i > 0) { uni = k.slice(0, i).trim(); brans = k.slice(i + 3).trim(); }
            add('universite', uni, true); if (brans) add('brans', brans, true);
        }
        const d = dates.map(x => E.PARSERS.date(x));
        const grad = d[2] || d[1];
        if (grad) add('mezuniyetTarihi', grad.v, grad.ok, grad.why);
        if (d.length >= 4) { const t = d[d.length - 1]; add('tescilTarihi', t.v, t.ok, t.why); }
        if (no) add('tescilNo', no, true);
        return e;
    }
    // PDF: konumlu metin parçalarından tablo satırını ve kurum hücresini çıkar
    function tescilFromItems(E, doc, items, lines) {
        const its = items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5] }));
        const dateIts = its.filter(i => /^\d{2}\.\d{2}\.\d{4}$/.test(i.s));
        const hdr = its.find(i => /^Kurum\/Kayn/i.test(i.s));
        if (!hdr || dateIts.length < 3) return null;
        const row = dateIts.filter(i => i.y < hdr.y && i.y > hdr.y - 250);
        if (row.length < 3) return null;
        const ry = row[0].y;
        const rowIts = its.filter(i => Math.abs(i.y - ry) < 4 && i.x >= row[0].x - 3).sort((a, b) => a.x - b.x);
        const dates = rowIts.filter(i => /^\d{2}\.\d{2}\.\d{4}$/.test(i.s)).map(i => i.s);
        const noIt = rowIts.find(i => /^\d{4,9}$/.test(i.s));
        // kurum hücresi: ilk sütun, başlığın altı
        const cell = its.filter(i => i.x < row[0].x - 8 && i.y < hdr.y - 30 && i.y > ry - 140).sort((a, b) => b.y - a.y || a.x - b.x);
        const parts = [];
        cell.forEach(c => {
            const prev = parts[parts.length - 1];
            if (prev && !/\s/.test(prev) && !/\s/.test(c.s) && c.s.length <= 3 && prev.length >= 6) parts[parts.length - 1] = prev + c.s;   // satır sonunda bölünmüş sözcük
            else parts.push(c.s);
        });
        const edu = tescilEdu(E, doc, parts.join(' '), dates, noIt ? noIt.s : '');
        return { person: tescilPerson(E, doc, lines), edu: edu };
    }
    // Resim (OCR) metni: kimlik satırları + tarih/no satırı (kurum satırları OCR'da karışır, kurumu okumaya çalışma)
    // OCR kelime kutularından kurum hücresini çıkar (ilk sütun, başlığın altı)
    function tescilKurumFromWords(wl, wantRect) {
        try {
            const words = []; (wl || []).forEach(l => l.words.forEach(w => words.push(w)));
            const isD = w => /^\d{2}\.\d{2}\.\d{4}$/.test(w.text);
            let dline = null;
            for (const l of wl) { if (l.words.filter(isD).length >= 3) { dline = l; break; } }
            if (!dline) return '';
            const dx = Math.min.apply(null, dline.words.filter(isD).map(w => w.x0));
            const hdr = words.find(w => /^Kurum/i.test(w.text) && w.y0 < dline.y0);
            if (!hdr) return '';
            const col = words.filter(w => w.x1 < dx - 4 && w.y0 >= hdr.y0 - 2 && w.y0 < dline.y1 + 700);
            // satırlara böl
            col.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
            const rows = [];
            col.forEach(w => { const r = rows[rows.length - 1]; if (r && Math.abs(r.y - w.y0) < (w.y1 - w.y0) * 0.6) r.w.push(w); else rows.push({ y: w.y0, h: w.y1 - w.y0, w: [w] }); });
            const upr = t => { const l = t.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, ''); return l ? l.replace(/[^A-ZÇĞİÖŞÜ]/g, '').length / l.length : 0; };
            let st = rows.findIndex(r => r.w.some(w => w.text.length >= 3 && upr(w.text) >= 0.8));
            if (st < 0) return '';
            const out = []; let prev = null;
            for (let i = st; i < rows.length; i++) {
                const r = rows[i];
                if (prev && r.y - prev.y > prev.h * 2.6) break;
                const toks = r.w.map(w => w.text);
                if (out.length && toks[0].length <= 3 && !/^(VE|DR|İÇ|IC|BİR|ÇOK)$/i.test(toks[0].replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '')) && out[out.length - 1].length >= 6 && /[A-Za-zÇĞİÖŞÜçğıöşü]$/.test(out[out.length - 1]) && upr(toks[0]) >= 0.8) out[out.length - 1] += toks.shift();
                toks.forEach(t => out.push(t)); prev = r;
            }
            if (wantRect) {
                const used = rows.slice(st, st + out.length + 6);
                const lastRow = rows.slice(st).filter(r => { return true; });
                let bot = rows[st].y + rows[st].h, p2 = rows[st];
                for (let i = st; i < rows.length; i++) { if (rows[i].y - p2.y > p2.h * 2.6) break; bot = rows[i].y + rows[i].h; p2 = rows[i]; }
                const left = Math.min.apply(null, rows.slice(st).map(r => r.w[0].x0));
                const sym = dline.y1 + (dline.y0 - rows[st].y) + 6;   // tarih satırı hücrenin ortasında
                return { x0: Math.max(0, hdr.x0 - 14), x1: dx - 6, y0: rows[st].y - 8, y1: Math.max(bot + 8, sym) };
            }
            return out.join(' ');
        } catch (e) { return ''; }
    }
    function joinWrapped(lines) {
        const out = [];
        lines.forEach(line => {
            const toks = line.split(/\s+/).filter(Boolean); if (!toks.length) return;
            const up = t => { const l = t.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, ''); return l ? l.replace(/[^A-ZÇĞİÖŞÜ]/g, '').length / l.length : 0; };
            if (out.length && toks[0].length <= 3 && !/^(VE|DR|İÇ|IC|BİR|ÇOK)$/i.test(toks[0].replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '')) && out[out.length - 1].length >= 6 && /[A-Za-zÇĞİÖŞÜçğıöşü]$/.test(out[out.length - 1]) && up(toks[0]) >= 0.8) out[out.length - 1] += toks.shift();
            toks.forEach(t => out.push(t));
        });
        return out.join(' ');
    }
    // kurum hücresini kırpıp tek başına yeniden oku (dar sütunda sayfa okuması karışıyor)
    async function tescilKurumOcr(worker, canvas, wl) {
        try {
            const R = tescilKurumFromWords(wl, true);
            if (!R || typeof R !== 'object' || R.x1 - R.x0 < 40 || R.y1 - R.y0 < 20) return '';
            const k = 2;
            const c = document.createElement('canvas');
            c.width = Math.round((R.x1 - R.x0) * k); c.height = Math.round((R.y1 - R.y0) * k);
            const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(canvas, R.x0, R.y0, R.x1 - R.x0, R.y1 - R.y0, 0, 0, c.width, c.height);
            const r = await recognizeCanvas(worker, c, 6, '');
            const lines = String(r.data.text || '').split(/\n+/).map(x => x.replace(/[|_]/g, ' ').trim()).filter(x => x.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '').length >= 2);
            return joinWrapped(lines);
        } catch (e) { return ''; }
    }
    function tescilFromText(E, doc, text, wordLines, kurumOverride) {
        const lines = String(text || '').split(/\n+/);
        const person = tescilPerson(E, doc, lines);
        let edu = null;
        const m = /(\d{2}\.\d{2}\.\d{4})\s+(\d{2}\.\d{2}\.\d{4})\s+(\d{2}\.\d{2}\.\d{4})\s+(\d{4,9})\s+(\d{2}\.\d{2}\.\d{4})/.exec(text);
        if (m) edu = tescilEdu(E, doc, kurumOverride || tescilKurumFromWords(wordLines), [m[1], m[2], m[3], m[5]], m[4]);
        return { person: person, edu: edu };
    }

    // ---- e-Devlet "Doktor Bilgi Bankası" sayfası (iki sütunlu "Kişisel Bilgileriniz" + "Eğitim Bilgileriniz" tablosu) ----
    // Genel okuyucu bu düzende Ad ile "Doğum Tarihi"ni birleştirip eğitim tablosunu hiç çıkaramıyordu. Burada kelime konumlarından okunur.
    // Yalnız bu başlıklar varsa ve sonuç sağlam çıkarsa devreye girer; olmazsa eski okuma aynen kalır.
    const dbbF = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    function isDbbLayout(text) { const f = dbbF(text); return f.indexOf('KISISEL BILGILERINIZ') >= 0 && (f.indexOf('EGITIM BILGILERINIZ') >= 0 || (f.indexOf('DIPLOMA') >= 0 && f.indexOf('TESCIL') >= 0 && f.indexOf('IPTAL') >= 0)); }   // "Eğitim Bilgileriniz" başlığı kırpılmış ekran görüntülerinde de tanı
    function dbbFromWords(E, doc, ws) {
        // tablo çizgilerinden doğan OCR kirini at: harf/rakam içermeyen ya da güveni çok düşük kısa parçalar
        ws = ws.filter(w => w && w.t && /[A-Za-zÇĞİÖŞÜçğıöşü0-9]/.test(w.t) && !(w.c != null && w.c < 40 && !/\d{2}/.test(w.t)));
        if (ws.length < 20) return null;
        const hs = ws.map(w => w.y1 - w.y0).sort((a, b) => a - b), H = hs[Math.floor(hs.length / 2)] || 12;
        const tol = H * 0.5;
        const rowsOf = list => {
            const s = list.slice().sort((a, b) => a.yc - b.yc || a.x0 - b.x0), rows = [];
            s.forEach(w => { const r = rows[rows.length - 1]; if (r && Math.abs(w.yc - r.yc) <= tol) { r.w.push(w); r.yc = (r.yc * (r.w.length - 1) + w.yc) / r.w.length; } else rows.push({ yc: w.yc, w: [w] }); });
            rows.forEach(r => r.w.sort((a, b) => a.x0 - b.x0));
            return rows;
        };
        const rows = rowsOf(ws);
        const rowF = r => dbbF(r.w.map(w => w.t).join(' '));
        const rk = rows.find(r => rowF(r).indexOf('KISISEL BILGILERINIZ') === 0);
        let re = rows.find(r => rowF(r).indexOf('EGITIM BILGILERINIZ') === 0);
        if (!re) {   // başlık ekranda yoksa (kaydırılmış / kırpılmış görüntü) tablo başlığı satırından türet
            const hr = rows.find(r => { const f = rowF(r); return f.indexOf('DIPLOMA') >= 0 && f.indexOf('TESCIL') >= 0; });
            if (hr) re = { yc: hr.yc - H * 2 };
        }
        if (!rk || !re || re.yc <= rk.yc) return null;
        // ---- kişisel bilgiler ----
        const person = {};
        const put = (k, v, kind) => {
            v = String(v || '').trim(); if (!v || v === '-') return;
            let ok = true, why = '';
            if (kind === 'date') { const r = E.PARSERS.date(v); v = r.v; ok = r.ok; why = r.why; }
            else { v = trUp(v.replace(/[^A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû \-'.]/g, ' ')); }
            if (!v) return;
            (person[k] = person[k] || []).push(tescilCand(doc, v, ok, why));
        };
        const RIGHT = { DOGUM: 1, CINSIYETI: 1, CINSIYET: 1, DURUMU: 1, DURUM: 1 };
        rows.filter(r => r.yc > rk.yc + tol && r.yc < re.yc - tol).forEach(r => {
            const w = r.w; let ri = -1;
            for (let i = 1; i < w.length; i++) { if (RIGHT[dbbF(w[i].t)]) { ri = i; break; } }
            const left = ri < 0 ? w : w.slice(0, ri), right = ri < 0 ? [] : w.slice(ri);
            const f0 = left.length ? dbbF(left[0].t) : '', f1 = left.length > 1 ? dbbF(left[1].t) : '';
            let key = null, skip = 1;
            if (f0 === 'ADI') key = 'ad'; else if (f0 === 'SOYADI') key = 'soyad'; else if (f0 === 'BABA' && f1 === 'ADI') { key = 'baba'; skip = 2; } else if (f0 === 'ANNE' && f1 === 'ADI') { key = 'anne'; skip = 2; }
            if (key) put(key, left.slice(skip).map(x => x.t).join(' '));
            if (right.length) {
                const g0 = dbbF(right[0].t), g1 = right.length > 1 ? dbbF(right[1].t) : '';
                if (g0 === 'DOGUM' && g1 === 'TARIHI') put('dogumTarihi', right.slice(2).map(x => x.t).join(' '), 'date');
                else if (g0 === 'DOGUM' && g1 === 'YERI') put('dogumYeri', right.slice(2).map(x => x.t).join(' '));
            }
        });
        if (!person.ad || !person.soyad) return null;
        // ---- eğitim tablosu ----
        const zone = ws.filter(w => w.yc > re.yc + tol);
        const first = fn => zone.filter(w => fn(dbbF(w.t))).sort((a, b) => a.x0 - b.x0);
        const col = [], defY = [];
        const one = (i, list, n) => { if (list.length > n) { col[i] = list[n].x0; defY[i] = list[n].yc; } };
        const tes = first(f => f === 'TESCIL'), ipt = first(f => f === 'IPTAL');
        one(0, first(f => f === 'EGITIM'), 0); one(1, first(f => f === 'UNIVERSITE'), 0); one(2, first(f => f === 'FAKULTE'), 0);
        one(3, first(f => f === 'MEZUNIYET'), 0); one(4, first(f => f === 'DIPLOMA'), 0); one(5, tes, 0); one(6, tes, 1);
        one(7, first(f => f === 'BRANS'), 0); one(8, ipt, 0); one(9, ipt, 1);
        // sol sütunlar (Eğitim/Üniversite/Fakülte/Mezuniyet) ekranda kesilmişse yalnız Diploma + Tescil sütunlarını oku
        const kismi = col[4] != null && col[5] != null && col[6] != null && [0, 1, 2, 3].some(i => col[i] == null);
        const has = i => col[i] != null;
        if (!kismi) for (let i = 0; i < 8; i++) if (col[i] == null) return null;
        let onceki = -1e9; for (let i = 0; i < 8; i++) { if (col[i] == null) continue; if (col[i] <= onceki) return null; onceki = col[i]; }
        let hdrBottom = Math.max.apply(null, defY.filter(y => y != null));
        zone.forEach(w => {   // başlığın ikinci satırı (Tarihi / Numarası / Sebebi)
            const f = dbbF(w.t); if (f !== 'TARIHI' && f !== 'NUMARASI' && f !== 'SEBEBI') return;
            for (let i = 0; i < col.length; i++) if (col[i] != null && Math.abs(w.x0 - col[i]) <= tol * 1.5 && w.yc > defY[i] && w.yc < defY[i] + H * 2.6) hdrBottom = Math.max(hdrBottom, w.yc);
        });
        // tablo gövdesi: başlığın altı, ilk büyük boşluğa (altbilgi) kadar
        const body0 = zone.filter(w => w.yc > hdrBottom + tol).sort((a, b) => a.yc - b.yc);
        const body = []; let prevY = null;
        for (const w of body0) { if (prevY != null && w.yc - prevY > H * 4) break; body.push(w); prevY = w.yc; }
        if (!body.length) return null;
        const colOf = w => { let c = 0; for (let i = 0; i < col.length; i++) { if (col[i] != null && w.x0 >= col[i] - tol) c = i; } return c; };
        // satır dayanakları: tarih/numara sütunları (3-6) tek satırlıdır
        const anch = rowsOf(body.filter(w => { const c = colOf(w); return c >= 3 && c <= 6; })).map(r => r.yc);
        if (!anch.length) return null;
        const bands = anch.map(() => []);
        const nearest = (arr, y) => { let b = 0, d = 1e9; arr.forEach((v, i) => { const dd = Math.abs(y - v); if (dd < d) { d = dd; b = i; } }); return b; };
        // Hücreler dikeyde ortalı: çok satırlı hücrelerin satırlarını, her grubun ortası kendi dayanağına en yakın olacak biçimde böl
        const TXT = { 0: 1, 1: 1, 2: 1, 7: 1, 8: 1, 9: 1 };
        const lns = rowsOf(body.filter(w => TXT[colOf(w)])).map(r => r.yc), n = anch.length, m = lns.length;
        let grp = null;
        if (n > 1 && m >= n) {
            const INF = 1e12, dp = [], bk = [];
            for (let a = 0; a <= n; a++) { dp.push(new Array(m + 1).fill(INF)); bk.push(new Array(m + 1).fill(0)); }
            dp[0][0] = 0;
            for (let a = 1; a <= n; a++) for (let j = a; j <= m; j++) for (let i = a - 1; i < j; i++) {
                if (dp[a - 1][i] >= INF) continue;
                const c = dp[a - 1][i] + Math.abs((lns[i] + lns[j - 1]) / 2 - anch[a - 1]);
                if (c < dp[a][j]) { dp[a][j] = c; bk[a][j] = i; }
            }
            if (dp[n][m] < INF) { grp = new Array(m); let j = m; for (let a = n; a >= 1; a--) { const i = bk[a][j]; for (let k = i; k < j; k++) grp[k] = a - 1; j = i; } }
        }
        body.forEach(w => {
            const c = colOf(w);
            if (TXT[c] && grp) bands[grp[nearest(lns, w.yc)]].push(w);
            else bands[nearest(anch, w.yc)].push(w);
        });
        const edus = [];
        bands.forEach(bw => {
            const cell = ci => {
                const lines = rowsOf(bw.filter(w => colOf(w) === ci)).map(r => r.w.map(x => x.t).join(' '));
                const v = lines.join(' ').replace(/\s+/g, ' ').trim(); return v === '-' ? '' : v;
            };
            const e = {};
            const add = (k, v, ok, why) => { if (v) e[k] = [tescilCand(doc, v, ok, why)]; };
            const eg = has(0) ? cell(0) : '';
            const egf = dbbF(eg), ym = /^Y\S*\s*OGR\S*\s*(\d)\s*YIL/.exec(egf.replace(/\./g, ' ').replace(/\s+/g, ' '));
            if (ym) add('egitimAdi', 'Yük.Öğr.(' + ym[1] + ' YIL)', true);
            else if (/DIS HEK\w*\s+UZMAN/.test(egf)) add('egitimAdi', 'DİŞ HEKİMLİĞİNDE UZMANLIK', true);
            else if (/YANDAL/.test(egf)) add('egitimAdi', 'YANDAL UZMANLIK', true);
            else if (/UZMAN/.test(egf)) add('egitimAdi', 'TIPTA UZMANLIK', true);
            else if (eg) add('egitimAdi', eg, true);
            const fixU = s => trUp(s).replace(/(ÜNİVERSİTE)\s+(Sİ)\b/g, '$1$2');
            if (has(1)) add('universite', fixU(cell(1)), true); if (has(2)) add('fakulte', fixU(cell(2)), true);
            const mz = has(3) ? cell(3) : ''; if (mz) { const r = E.PARSERS.date(mz); add('mezuniyetTarihi', r.v, r.ok, r.why); }
            const dn = cell(4).replace(/\s+/g, ''); if (dn) { const r = E.PARSERS.num(dn); add('diplomaNo', r.v, r.ok, r.why); }
            const tt = cell(5); if (tt) { const r = E.PARSERS.date(tt); add('tescilTarihi', r.v, r.ok, r.why); }
            const tn = cell(6).replace(/\s+/g, ''); if (tn) { const r = E.PARSERS.num(tn); add('tescilNo', r.v, r.ok, r.why); }
            if (has(7)) add('brans', trUp(cell(7)), true);
            if (Object.keys(e).length >= 3 && (e.mezuniyetTarihi || e.tescilTarihi || e.diplomaNo || e.tescilNo)) edus.push(e);
        });
        if (!edus.length) return null;
        return { person: person, edus: edus };
    }
    function dbbWordsFromLines(wl) { const a = []; (wl || []).forEach(l => (l.words || []).forEach(w => a.push({ t: w.text, c: w.conf, x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1, yc: (w.y0 + w.y1) / 2 }))); return a; }
    function dbbApply(E, doc, text, wl, res) {   // res = {person, edus, tasks}: sağlam okunursa yerine geçer
        try {
            if (!isDbbLayout(text)) return false;
            const T = dbbFromWords(E, doc, dbbWordsFromLines(wl));
            if (!T) return false;
            Object.keys(res.person || {}).forEach(k => { delete res.person[k]; });
            E.mergeCands(res.person, T.person);
            res.edus.length = 0; T.edus.forEach(x => res.edus.push(x));
            if (res.tasks) res.tasks.length = 0;
            return true;
        } catch (e) { return false; }
    }
    // Anadolu "Tıbbi Kötü Uygulama" poliçesi (RİSK BİLGİLERİ): Diploma No / Mezuniyet Yılı / Tescil Tarihi / Tescil No aynı satırda yan yana durur
    function policeApply(E, doc, text, res) {
        const f = dbbF(text);
        if (f.indexOf('RISK BILGILERI') < 0 || f.indexOf('DIPLOMA NO') < 0) {
            // Poliçe EKİ sayfası: risk bilgisi yoksa yalnız "Adı Soyadı/Unvanı" okunur
            const mm = /AD[İIiı]\s*SOYAD[İIiı]\s*\/\s*UNVAN[İIiı]\s*:\s*([^\n]+)/i.exec(text);
            if (!mm || f.indexOf('POLICE') < 0) return false;
            const w0 = trUp(mm[1].replace(/\s+/g, ' ').trim()).split(' ').filter(Boolean);
            if (w0.length < 2) return false;
            ['ad', 'soyad', 'adsoyad', 'tc'].forEach(x => { delete res.person[x]; });
            res.person.ad = [tescilCand(doc, w0.slice(0, -1).join(' '), true)];
            res.person.soyad = [tescilCand(doc, w0[w0.length - 1], true)];
            return true;
        }
        const i0 = text.search(/R[İIiı]SK\s+B[İIiı]LG[İIiı]LER[İIiı]/i);
        const blk = (i0 >= 0 ? text.slice(i0) : text).split(/PR[İIiı]M\s+B[İIiı]LG[İIiı]LER[İIiı]/i)[0].replace(/[ \t]+/g, ' ');
        const g = re => { const m = re.exec(blk); return m ? m[1].trim() : ''; };
        const dn = g(/D[İIiı]PLOMA\s+NO\s*:\s*([0-9A-Za-z.\/-]+)/i);
        const mz = g(/MEZUN[İIiı]YET\s+Y[İIiı]L[İIiı]\s*:\s*((?:19|20)\d{2})/i);
        const td = g(/TESC[İIiı]L\s+TAR[İIiı]H[İIiı]\s*:\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/i);
        const tn = g(/TESC[İIiı]L\s+NO\s*:\s*(\d+)/i);
        if (!dn && !mz && !td && !tn) return false;
        const e = {};
        const add = (k, v, ok, why) => { if (v) e[k] = [tescilCand(doc, v, ok, why)]; };
        if (dn) { const r = E.PARSERS.num(dn); add('diplomaNo', r.v, r.ok, r.why); }
        if (mz) add('mezuniyetTarihi', mz, true);
        if (td) { const r = E.PARSERS.date(td); add('tescilTarihi', r.v, r.ok, r.why); }
        if (tn) add('tescilNo', tn, true);
        res.edus.length = 0; res.edus.push(e);
        // sigortalı adı (TC maskeli olduğundan yalnız ad/soyad)
        const lines = text.split('\n');
        const k = lines.findIndex(l => /S[İIiı]GORTALI\s+B[İIiı]LG[İIiı]LER[İIiı]/i.test(l));
        if (k >= 0) {
            const nl = (lines.slice(k + 1, k + 5).find(l => /\*{3,}/.test(l)) || '').replace(/\*+\d*/g, '').trim();
            const w = trUp(nl).split(' ').filter(Boolean);
            if (w.length >= 2) {
                ['ad', 'soyad', 'adsoyad', 'tc'].forEach(x => { delete res.person[x]; });
                res.person.ad = [tescilCand(doc, w.slice(0, -1).join(' '), true)];
                res.person.soyad = [tescilCand(doc, w[w.length - 1], true)];
            }
        }
        return true;
    }
    // Metin katmanı olan PDF (e-Devlet "Doktor Bilgi Bankası"): pdf.js parçalarını kelimelere bölüp aynı tablo okuyucusuna verir
    function dbbItemsToWl(items) {
        const words = [];
        (items || []).forEach(it => {
            const s = it.str; if (!s || !it.transform) return;
            const x = it.transform[4], yb = -it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10, w = it.width || 0, n = s.length;
            const re = /\S+/g; let m; const parts = [];
            while ((m = re.exec(s))) {
                const a = x + (n ? w * m.index / n : 0), b = x + (n ? w * (m.index + m[0].length) / n : w);
                parts.push({ text: m[0], conf: null, x0: a, x1: b, y0: yb - h, y1: yb, h: h, ilk: m.index === 0, son: m.index + m[0].length === n });
            }
            parts.forEach(p => words.push(p));
        });
        // PDF, ş ğ İ gibi harflerde kelimeyi parçalara bölebilir ("Ki" "ş" "isel"): yan yana değen ve boşlukla ayrılmamış parçaları birleştir
        const sirali = words.slice().sort((a, b) => (a.y1 - b.y1) || (a.x0 - b.x0));
        const out = [];
        sirali.forEach(p => {
            const q = out[out.length - 1];
            if (q && q.son && p.ilk && Math.abs(p.y1 - q.y1) <= q.h * 0.3 && p.x0 - q.x1 <= q.h * 0.25 && p.x0 - q.x1 >= -q.h * 0.4) {
                q.text += p.text; q.x1 = Math.max(q.x1, p.x1); q.son = p.son; q.y0 = Math.min(q.y0, p.y0); q.y1 = Math.max(q.y1, p.y1);
            } else out.push(Object.assign({}, p));
        });
        return [{ words: out }];
    }
    async function readPdf(E, f, doc, onStatus) {
        if (typeof pdfjsLib === 'undefined') throw new Error('PDF kütüphanesi yüklenemedi');
        try { pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; } catch (e) {}
        const buf = new Uint8Array(await f.blob.arrayBuffer());
        const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        const merged = { person: {}, edus: [], tasks: [], sert: null };
        const pagesLines = [], pageItems = []; let raw = '', textItems = 0;
        for (let pn = 1; pn <= pdf.numPages; pn++) {
            const page = await pdf.getPage(pn);
            const tc = await page.getTextContent();
            textItems += tc.items.length; pageItems.push(tc.items);
            const r = E.parsePdfPage(tc.items, doc);
            pagesLines.push(E.pdfGroupLines(tc.items));
            raw += r.lines.map(l => l.text).join('\n') + '\n';
            E.mergeCands(merged.person, r.person); merged.edus.push(...r.edus); if (r.sert) merged.sert = r.sert;
        }
        try {
            const allText = pagesLines.map(pl => pl.map(l => l.text).join('\n')).join('\n');
            if (isTescilLayout(allText) && pageItems.length) {
                const T = tescilFromItems(E, doc, pageItems[0], pagesLines[0].map(l => l.text));
                if (T) { E.mergeCands(merged.person, T.person); merged.edus.length = 0; merged.edus.push(T.edu); }
            }
        } catch (e) { /* özel biçim okunamazsa genel okuma yeter */ }
        try {   // e-Devlet "Doktor Bilgi Bankası" sayfası: kişisel + eğitim tablosunu konumlara göre oku
            const allText2 = pagesLines.map(pl => pl.map(l => l.text).join('\n')).join('\n');
            if (pageItems.length) dbbApply(E, doc, allText2, dbbItemsToWl(pageItems[0]), merged);
        } catch (e) { /* okunamazsa genel okuma yeter */ }
        try { policeApply(E, doc, pagesLines.map(pl => pl.map(l => l.text).join('\n')).join('\n'), merged); } catch (e) { /* okunamazsa genel okuma yeter */ }
        const sl = E.pdfSertList(pagesLines);
        if (sl && sl.length) merged.sert = 'Sertifikalı eğitim: ' + sl.join('; ');
        if (textItems < 20) { await readScannedPdf(E, pdf, doc, onStatus || (() => {})); return; }   // taranmış PDF: sayfayı resme çevirip OCR
        doc.label = 'PDF ' + doc.id;
        finishDoc(E, doc, merged, raw);
    }
    async function readScannedPdf(E, pdf, doc, onStatus) {
        onStatus('taranmış PDF, resim olarak okunuyor…');
        const worker = await getOcrWorker(onStatus);
        const merged = { person: {}, edus: [], tasks: [], sert: null };
        let raw = '';
        const n = Math.min(pdf.numPages, 3);
        for (let pn = 1; pn <= n; pn++) {
            onStatus('sayfa ' + pn + '/' + n + ' okunuyor…');
            const page = await pdf.getPage(pn);
            const v1 = page.getViewport({ scale: 1 });
            const vp = page.getViewport({ scale: Math.min(3.2, Math.max(1.5, 1700 / v1.width)) });
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport: vp }).promise;
            const r = await recognizeCanvas(worker, canvas, 6, '');
            const res = E.parseLines(wordsFromData(r.data), doc);
            onStatus('sayılar doğrulanıyor…');
            await rescanTasks(E, worker, canvas, res);
            try {
                if (isTescilLayout(r.data.text || '')) {
                    const wl = wordsFromData(r.data); const kur = await tescilKurumOcr(worker, canvas, wl);
                const T = tescilFromText(E, doc, r.data.text, wl, kur);
                    E.mergeCands(res.person, T.person); res.edus.length = 0; if (T.edu) res.edus.push(T.edu);   // bu belgede diploma no/not yok: genel okumanın uydurduğu kayıtları at
                }
            } catch (e) {}
            dbbApply(E, doc, r.data.text || '', wordsFromData(r.data), res);   // e-Devlet Doktor Bilgi Bankası sayfası
            E.mergeCands(merged.person, res.person); merged.edus.push(...res.edus);
            raw += (r.data.text || '') + '\n';
        }
        doc.label = 'PDF ' + doc.id;
        finishDoc(E, doc, merged, raw);
    }
    async function readImage(E, f, doc, onStatus) {
        const worker = await getOcrWorker(onStatus);
        onStatus('okunuyor…');
        const bmp = await createImageBitmap(f.blob);
        const canvas = toCanvas(bmp);
        const r = await recognizeCanvas(worker, canvas, 6, '');
        const res = E.parseLines(wordsFromData(r.data), doc);
        onStatus('sayılar doğrulanıyor…');
        await rescanTasks(E, worker, canvas, res);
        try {
            if (isTescilLayout(r.data.text || '')) {
                const wl = wordsFromData(r.data); const kur = await tescilKurumOcr(worker, canvas, wl);
                const T = tescilFromText(E, doc, r.data.text, wl, kur);
                E.mergeCands(res.person, T.person); res.edus.length = 0; if (T.edu) res.edus.push(T.edu);   // bu belgede diploma no/not yok: genel okumanın uydurduğu kayıtları at
            }
        } catch (e) {}
        dbbApply(E, doc, r.data.text || '', wordsFromData(r.data), res);   // e-Devlet Doktor Bilgi Bankası sayfası
        doc.label = 'Görsel ' + doc.id;
        finishDoc(E, doc, res, r.data.text || '');
    }
    async function summarizeInPage(files, onStatus) {
        const E = await engine();
        E.people.length = 0;
        const errors = [];
        for (let i = 0; i < files.length; i++) {
            const f = files[i];
            const doc = { id: ++E.did, name: f.name, label: '', url: null, raw: '' };
            const isPdf = /pdf/i.test(f.type) || /\.pdf$/i.test(f.name);
            const pre = (i + 1) + '/' + files.length + ' ' + f.name + ': ';
            try {
                if (isPdf) { onStatus(pre + 'PDF okunuyor…'); await readPdf(E, f, doc, st => onStatus(pre + st)); }
                else await readImage(E, f, doc, st => onStatus(pre + st));
            } catch (e) { errors.push({ name: f.name, msg: String((e && e.message) || e) }); }
        }
        return { ok: true, persons: E.people.map(p => describePerson(p, E.personView)), errors: errors };
    }
    W.__waSummarizeInPage = summarizeInPage;
    // otoilerle.js "Evet" derse planı Astra sekmesine GM üzerinden taşı
    try { W.addEventListener('astra-oto-evet', e => { const x = e.detail || {}; if (x.tc) { try { GM_setValue('astraOtoPlan', JSON.stringify({ tc: String(x.tc), tur: String(x.tur || ''), uz: String(x.uz || ''), ts: Date.now() })); } catch (er) {} } }); } catch (e) {}

    if (location.hostname === 'example.com') { if (location.hash === TOOL_HASH) toolSide(); }
    else if (location.hostname === 'web.whatsapp.com' || location.hostname === 'document.anadolusigorta.com.tr') waSide();

    // ======================================================================
    // 2) DOKTOR BİLGİ OKUYUCU SAYFASI TARAFI
    // ======================================================================
    function toolSide() {
        document.open();
        document.write(TOOL_HTML);
        document.close();
        let tries = 0;
        (function wait() {
            if (typeof W.processFile === 'function' && typeof W.personView === 'function') return toolInit();
            if (++tries > 100) { console.log('[Özetle] gömülü araç yüklenemedi'); return; }
            setTimeout(wait, 100);
        })();
    }
    function toolInit() {
        // Sayfa gerçekten Doktor Bilgi Okuyucu mu?
        if (typeof W.processFile !== 'function' || typeof W.personView !== 'function') {
            const b = document.createElement('div');
            b.textContent = '🩺 Özetle: araç fonksiyonları bulunamadı';
            b.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;background:#4a1d1d;color:#ff8a80;font:12px sans-serif;padding:5px 10px;border-radius:8px';
            document.body.appendChild(b);
            console.log('[Özetle] Bu sayfa Doktor Bilgi Okuyucu değil, köprü kurulmadı.');
            return;
        }

        // Sayfanın kendi dünyasında çalışacak köprü (const/let ile tanımlı people, DID gibi değişkenlere erişmek için)
        function pageBridge() {
            window.__okuyucuBridge = {
                describe: function (p) {
                    const v = personView(p);
                    const getv = (pre, f) => { const k = pre + f.k; return k in p.ovr ? p.ovr[k] : (f.r ? f.r.value : ''); };
                    const warnOf = (pre, f) => {
                        if ((pre + f.k) in p.ovr) return null;
                        const r = f.r; if (!r) return null;
                        if (r.status === 'bad') return r.note || 'Kaynaklar farklı okundu';
                        if (r.status === 'warn') return r.note || 'Kontrol et';
                        return null;
                    };
                    const P = {}, PW = {};
                    v.flds.forEach(f => { P[f.k] = getv('p:', f); PW[f.k] = warnOf('p:', f); });
                    const lines = [];
                    const ok = x => x && x !== '-';
                    const add = (l, val, w) => { if (ok(val)) lines.push({ l: l, v: val, w: w || null }); };
                    add('Ad Soyad', ((P.ad || '') + ' ' + (P.soyad || '')).trim(), PW.ad || PW.soyad);
                    add(/^99\d{9}$/.test(P.tc || '') ? 'Yabancı Kimlik No' : 'T.C. Kimlik No', P.tc, PW.tc);
                    
                    
                    
                    
                    const gecerliMi = (fl, i) => {
            const g = {}; fl.forEach(f => { g[f.k] = getv('e' + i + ':', f); });
            const TR = /^\d{2}[.\/-]\d{2}[.\/-]\d{4}$/;
            return [/\d/.test(g.diplomaNo || '') && String(g.diplomaNo).length <= 25, TR.test(g.mezuniyetTarihi || '') || /^\d{4}$/.test(g.mezuniyetTarihi || ''), /^\d{4,10}$/.test(g.tescilNo || ''), TR.test(g.tescilTarihi || '')].filter(Boolean).length >= 2;   // e-Devlet yazıları gibi çöp satırlar eğitim sayılmaz
        };
        const nGec = v.edus.filter((fl, i) => gecerliMi(fl, i)).length;
        // birden çok eğitim varsa en yenisi (tescil tarihi, yoksa mezuniyet) en üstte gelsin
        const tkey = (fl, i) => {
            const g = {}; fl.forEach(f => { g[f.k] = getv('e' + i + ':', f); });
            const pd = x => { const m = /^(\d{2})[.\/-](\d{2})[.\/-](\d{4})$/.exec(String(x || '').trim()); if (m) return +m[3] * 10000 + +m[2] * 100 + +m[1]; const y = /^(\d{4})$/.exec(String(x || '').trim()); return y ? +y[1] * 10000 : 0; };
            return Math.max(pd(g.tescilTarihi), pd(g.mezuniyetTarihi));
        };
        const sira = v.edus.map((fl, i) => i).sort((a, b) => (tkey(v.edus[b], b) - tkey(v.edus[a], a)) || (a - b));
        let ilkEdu = true;
        sira.forEach(i => {
            const fl = v.edus[i];
            if (!gecerliMi(fl, i)) return;
                        const m = {}, mw = {};
                        fl.forEach(f => { m[f.k] = getv('e' + i + ':', f); mw[f.k] = warnOf('e' + i + ':', f); });
                        const enYeni = nGec > 1 && ilkEdu; ilkEdu = false;
                        if (nGec > 1 || ok(m.egitimAdi)) lines.push({ head: (ok(m.egitimAdi) ? m.egitimAdi : ('Eğitim ' + (i + 1))) + (enYeni ? ' (en yeni)' : '') });
                        add('Üniversite', m.universite, mw.universite);
                        add('Fakülte', m.fakulte, mw.fakulte);
                        add('Diploma No', m.diplomaNo, mw.diplomaNo);
                        add('Diploma Notu', m.diplomaNotu, mw.diplomaNotu);
                        add((!m.diplomaNo && /UZMANLIK/i.test(m.egitimAdi || '')) ? 'Uzmanlığını Aldığı Tarih' : 'Mezuniyet Tarihi', m.mezuniyetTarihi, mw.mezuniyetTarihi);
                        add('Tescil No', m.tescilNo, mw.tescilNo);
                        add('Tescil Tarihi', m.tescilTarihi, mw.tescilTarihi);
                        add('Branş', m.brans, mw.brans);
                    });
                    return {
                        name: (((P.ad || '') + ' ' + (P.soyad || '')).trim()) || '',
                        tc: P.tc || '',
                        lines: lines,
                        warnCount: lines.filter(x => x.w).length,
                        docs: p.docs.map(d => d.label),
                        sert: p.sert || null
                    };
                },
                run: async function (files, onProg) {
                    const startDid = DID, errors = [];
                    for (let i = 0; i < files.length; i++) {
                        const nm = files[i].name;
                        try {
                            if (onProg) onProg(i, files.length, nm, 'okunuyor');
                            await processFile(files[i], {
                                set: function (st) { if (onProg) onProg(i, files.length, nm, st); },
                                done: function () {}, err: function () {}
                            });
                        } catch (e) { errors.push({ name: nm, msg: String((e && e.message) || e) }); }
                    }
                    const persons = [];
                    for (const p of people) {
                        if (!p.docs.some(d => d.id > startDid)) continue;
                        persons.push(window.__okuyucuBridge.describe(p));
                    }
                    return { persons: persons, errors: errors };
                }
            };
        }
        const badge = document.createElement('div');
        badge.textContent = '🩺 Özetle köprüsü hazır';
        badge.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;background:#16382a;color:#4cd98a;font:12px sans-serif;padding:5px 10px;border-radius:8px;opacity:.9;pointer-events:none';
        document.body.appendChild(badge);
        setTimeout(() => badge.remove(), 6000);
        const s = document.createElement('script');
        s.textContent = '(' + pageBridge.toString() + ')();';
        document.documentElement.appendChild(s);
        s.remove();

        const handled = new Set();
        function b64ToFile(o) {
            const bin = atob(o.b64), u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            return new File([u8], o.name, { type: o.type });
        }
        async function handle(req) {
            if (!req || handled.has(req.id)) return;
            handled.add(req.id);
            GM_setValue(KEY_ACK, { id: req.id, t: Date.now() });
            try {
                const files = req.files.map(b64ToFile);
                const out = await W.__okuyucuBridge.run(files, (i, n, name, st) => {
                    GM_setValue(KEY_PROG, { id: req.id, i: i, n: n, name: name, st: String(st || '') });
                });
                GM_setValue(KEY_RES, { id: req.id, ok: true, persons: JSON.parse(JSON.stringify(out.persons)), errors: out.errors });
            } catch (e) {
                GM_setValue(KEY_RES, { id: req.id, ok: false, error: String((e && e.message) || e) });
            }
            try { GM_deleteValue(KEY_REQ); } catch (e) {}
        }

        GM_setValue(KEY_URL, 'https://example.com/' + TOOL_HASH);
        GM_addValueChangeListener(KEY_REQ, function (name, oldV, newV, remote) { if (remote && newV) handle(newV); });
        // Araç sekmesi sonradan açıldıysa bekleyen istek varsa hemen al (10 dk içindeki)
        const pend = GM_getValue(KEY_REQ), done = GM_getValue(KEY_RES);
        if (pend && Date.now() - pend.t < 10 * 60 * 1000 && !(done && done.id === pend.id)) handle(pend);
        console.log('[Özetle] Doktor Bilgi Okuyucu köprüsü hazır.');
    }

    // ======================================================================
    // 1) WHATSAPP TARAFI
    // ======================================================================
    function waSide() {
        const MENU_WORDS = ['yanıtla', 'cevapla', 'ifade bırak', 'iletildi', 'reply', 'ilet', 'forward', 'yıldızla', 'star', 'sil', 'delete', 'mesaj bilgisi', 'message info',
            'kopyala', 'copy', 'tepki ver', 'react', 'sabitle', 'pin', 'indir', 'download', 'kaydet'];
        const VIEWER_SKIP = '#main, #side, #pane-side, #wa-sum-panel, #wa-sum-pill, #wa-pdf-viewer, #pr-pdf-viewer, #wa-fix-kit, #wa-fix-menu, #wa-fix-confirm, #wa-notes-panel';
        const lc = s => String(s || '').trim().toLocaleLowerCase('tr');

        // ---------- hangi mesaja tıklandı ----------
        let lastRow = null, lastT = 0, busy = false;
        const rowOf = el => (el && el.closest) ? el.closest('#main [data-id]') : null;
        ['mousedown', 'contextmenu'].forEach(t => window.addEventListener(t, e => {
            const r = rowOf(e.target);
            if (r) { lastRow = r; lastT = Date.now(); }
        }, true));

        // ---------- Shift+tık ile birden çok mesaj seç ----------
        const sel = new Set();                       // seçilen mesajların data-id'leri
        let selBadge = null;
        const rowById = id => { try { return document.querySelector('#main [data-id="' + String(id).replace(/"/g, '\\"') + '"]'); } catch (e) { return null; } };
        function paintSel() {
            document.querySelectorAll('#main [data-id]').forEach(r => { if (r.dataset.waSel) { r.style.outline = ''; r.style.background = ''; delete r.dataset.waSel; } });
            sel.forEach(id => { const r = rowById(id); if (r) { r.dataset.waSel = '1'; r.style.outline = '3px solid #25d366'; r.style.outlineOffset = '-3px'; r.style.background = 'rgba(37,211,102,.16)'; } });
            if (!sel.size) { if (selBadge) selBadge.style.display = 'none'; return; }
            if (!selBadge) {
                selBadge = document.createElement('div');
                selBadge.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:2147483000;background:#0b141a;color:#e9edef;border:2px solid #25d366;border-radius:20px;padding:8px 16px;font:600 13px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.5);cursor:pointer';
                selBadge.title = 'Seçimi temizle';
                selBadge.addEventListener('click', () => { sel.clear(); paintSel(); });
                document.body.appendChild(selBadge);
            }
            selBadge.textContent = '✅ ' + sel.size + ' mesaj seçildi → sağ tık → Özetle   (temizlemek için buraya tıkla)';
            selBadge.style.display = 'block';
        }
        function selItems() {
            const rows = Array.from(sel).map(rowById).filter(Boolean);
            rows.sort((a, b) => (a.compareDocumentPosition(b) & 4) ? -1 : 1);
            const items = [];
            rows.forEach(r => rowMedia(r).forEach(m => items.push(m)));
            return items.slice(0, 15);
        }
        window.addEventListener('mousedown', e => {
            if (!e.shiftKey || e.button !== 0) return;
            const r = rowOf(e.target); if (r && rowMedia(r).length) e.preventDefault();   // metin seçimi başlamasın
        }, true);
        window.addEventListener('click', e => {
            if (!e.shiftKey || e.button !== 0) return;
            const r = rowOf(e.target);
            if (!r || !rowMedia(r).length) return;
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            const id = r.getAttribute('data-id');
            if (sel.has(id)) sel.delete(id); else sel.add(id);
            paintSel();
        }, true);
        window.addEventListener('keydown', e => { if (e.key === 'Escape' && sel.size) { sel.clear(); paintSel(); } }, true);

        function isPdfThumb(t) {
            const title = t.getAttribute('title') || '';
            if (/\.pdf/i.test(title)) return true;
            if (t.querySelector('[data-icon="document-PDF-icon"], [data-icon*="pdf" i]')) return true;
            const nameEl = t.querySelector('span[dir="auto"]');
            return !!(nameEl && /\.pdf\s*$/i.test(nameEl.textContent || ''));
        }
        // Bir mesajdaki PDF'ler ve resimler (DOM sırasıyla)
        function rowMedia(row) {
            const cand = [];
            row.querySelectorAll('[data-testid="document-thumb"]').forEach(t => { if (isPdfThumb(t)) cand.push({ kind: 'pdf', el: t }); });
            if (row.querySelector('video, [data-icon*="play"]')) return cand;          // video mesajı: resim sayma
            row.querySelectorAll('img, canvas').forEach(im => {
                if ((im.tagName === 'IMG' && !im.src) || im.closest('[data-testid*="document"]')) return;
                if (im.tagName === 'IMG' && im.closest('a[href]') && !im.closest('[role="button"]')) return;
                if (im.closest('[data-testid="quoted-message"]')) return;   // alıntı
                const cs = getComputedStyle(im);
                if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) return;
                const r = im.getBoundingClientRect();
                if (r.width < 140 || r.height < 100) return;                           // avatar, çıkartma, simge
                cand.push({ kind: 'img', el: im });
            });
            // aynı yerde üst üste duran kopyaları ele (bulanık arka plan, önizleme vb.): büyükten küçüğe, çakışanı at
            const rect = c => c.el.getBoundingClientRect();
            cand.sort((a, b) => { const ra = rect(a), rb = rect(b); return rb.width * rb.height - ra.width * ra.height; });
            const out = [];
            cand.forEach(c => {
                const r = rect(c);
                const dup = out.some(o => {
                    const q = rect(o);
                    const ix = Math.max(0, Math.min(r.right, q.right) - Math.max(r.left, q.left));
                    const iy = Math.max(0, Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top));
                    return ix * iy > 0.5 * r.width * r.height || (c.el.tagName === 'IMG' && c.el.src && o.el.src === c.el.src);
                });
                if (!dup) out.push(c);
            });
            // ekrandaki sıraya göre (soldan sağa, yukarıdan aşağıya)
            out.sort((a, b) => { const ra = rect(a), rb = rect(b); return (ra.top - rb.top) || (ra.left - rb.left); });
            return out;
        }
        const dirOf = r => (r.getAttribute('data-id') || '').split('_')[0];
        function allRows() {
            return Array.from(document.querySelectorAll('#main [data-id]')).filter(el => !(el.parentElement && el.parentElement.closest('[data-id]')));
        }
        // Seçilen mesaj. Albüm ayrı satırlara bölünmüşse, görsel olarak bitişik (aralarında boşluk yok) olanlar da alınır.
        // Sohbetteki alakasız diğer resimler alınmaz.
        function mediaBox(row) {
            const ms = rowMedia(row);
            if (!ms.length) return null;
            let top = Infinity, bottom = -Infinity;
            ms.forEach(m => { const r = m.el.getBoundingClientRect(); top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom); });
            return { top: top, bottom: bottom };
        }
        function gather(row, single) {
            const rows = allRows();
            const idx = rows.indexOf(row);
            if (idx < 0) return rowMedia(row);
            let a = idx, b = idx;
            if (!single) {
                const GAP = 70; // açıklamalı/ayrı mesajlar da birleşsin
                let box = mediaBox(row);
                while (box && a > 0 && dirOf(rows[a - 1]) === dirOf(row)) {
                    const nb = mediaBox(rows[a - 1]);
                    if (!nb || box.top - nb.bottom > GAP) break;
                    a--; box = { top: nb.top, bottom: box.bottom };
                }
                box = mediaBox(row);
                while (box && b < rows.length - 1 && dirOf(rows[b + 1]) === dirOf(row)) {
                    const nb = mediaBox(rows[b + 1]);
                    if (!nb || nb.top - box.bottom > GAP) break;
                    b++; box = { top: box.top, bottom: nb.bottom };
                }
            }
            const items = [];
            for (let i = a; i <= b; i++) rowMedia(rows[i]).forEach(m => items.push(m));
            return items.slice(0, 15);
        }

        // ---------- WhatsApp'ın görüntüleyicisinden dosyayı al ----------
        function realClick(el) {
            const r = el.getBoundingClientRect();
            const o = { bubbles: true, cancelable: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
            try { el.dispatchEvent(new PointerEvent('pointerdown', o)); } catch (e) {}
            el.dispatchEvent(new MouseEvent('mousedown', o));
            try { el.dispatchEvent(new PointerEvent('pointerup', o)); } catch (e) {}
            el.dispatchEvent(new MouseEvent('mouseup', o));
            el.dispatchEvent(new MouseEvent('click', o));
        }
        function sendEscape() {
            const ev = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
            [document.activeElement, document.body, document].forEach(t => {
                try { if (t) { t.dispatchEvent(new KeyboardEvent('keydown', ev)); t.dispatchEvent(new KeyboardEvent('keyup', ev)); } } catch (e) {}
            });
        }
        function findWaClose() {
            const sels = ['[data-icon="x-viewer"]', 'button[aria-label="Kapat"]', '[role="button"][aria-label="Kapat"]', 'button[aria-label="Close"]', '[role="button"][aria-label="Close"]'];
            for (const sel of sels) {
                for (const el of document.querySelectorAll(sel)) {
                    if (el.closest('#wa-pdf-viewer, #wa-sum-panel')) continue;
                    return el.closest('button, [role="button"]') || el;
                }
            }
            return null;
        }
        function waViewerImage() {
            let best = null, bs = -1;
            document.querySelectorAll('img').forEach(i => {
                if (i.closest(VIEWER_SKIP) || !i.src) return;
                const r = i.getBoundingClientRect();
                if (r.width < 100 || r.height < 80) return;
                // doğal çözünürlüğü en yüksek olan: bulanık önizleme gerilmiş olsa da büyük görünür
                const nat = (i.complete && i.naturalWidth) ? i.naturalWidth * i.naturalHeight : 0;
                const sc = nat * 1000 + r.width * r.height / 1000;
                if (sc > bs) { bs = sc; best = i; }
            });
            return best;
        }
        function waViewerHasVideo() {
            for (const v of document.querySelectorAll('video')) if (!v.closest(VIEWER_SKIP) && v.getBoundingClientRect().width >= 200) return true;
            for (const el of document.querySelectorAll('[data-icon*="play"], [aria-label*="Oynat"], [aria-label*="Play"]')) if (!el.closest(VIEWER_SKIP)) return true;
            return false;
        }
        function findDownloadButton() {
            return document.querySelector('button[aria-label="İndir"]')
                || (document.querySelector('[data-icon="ic-download"]') && document.querySelector('[data-icon="ic-download"]').closest('button'))
                || document.querySelector('[aria-label*="ndir"]');
        }
        async function closeWaViewer() {
            if (!findWaClose()) return;
            if (typeof W.__waPdfClosePreview === 'function') W.__waPdfClosePreview();     // PDF Önizleme scripti varsa onun kapatıcısı
            else { const b = findWaClose(); if (b) { try { b.click(); } catch (e) {} } }
            for (let i = 0; i < 40; i++) {
                if (!findWaClose()) return;
                if (i === 12) { const b = findWaClose(); if (b) realClick(b); }
                if (i === 24) sendEscape();
                await sleep(100);
            }
        }
        function extOf(t) { return /png/i.test(t) ? 'png' : /webp/i.test(t) ? 'webp' : /gif/i.test(t) ? 'gif' : 'jpg'; }

        async function fetchImage(el, n) {
            if (findWaClose()) await closeWaViewer();
            realClick(el);
            let opened = false;
            for (let t0 = Date.now(); Date.now() - t0 < 4500;) {
                await sleep(80);
                if (findWaClose() && waViewerImage()) { opened = true; break; }
            }
            if (!opened) {
                const imgs = [];
                document.querySelectorAll('img, canvas, video').forEach(i => {
                    if (i.closest(VIEWER_SKIP)) return;
                    const r = i.getBoundingClientRect();
                    if (r.width < 80 || r.height < 60) return;
                    imgs.push(i.tagName + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + String(i.src || '').slice(0, 14));
                });
                throw new Error('Resim görüntüleyicisi açılmadı [kapat=' + (findWaClose() ? 'var' : 'YOK') + '; büyük öğe: ' + (imgs.slice(0, 4).join(' | ') || 'YOK') + ']');
            }
            if (waViewerHasVideo()) { await closeWaViewer(); return null; }
            let best = null, stable = 0;
            for (let i = 0; i < 90; i++) {                       // en yüksek çözünürlüğü bekle
                const im = waViewerImage();
                if (im && im.complete && im.naturalWidth > 0) {
                    if (!best || im.naturalWidth * im.naturalHeight > best.w * best.h) { best = { src: im.currentSrc || im.src, w: im.naturalWidth, h: im.naturalHeight }; stable = 0; }
                    else stable++;
                    if (stable >= (best.w < 700 ? 40 : 4)) break;
                }
                await sleep(100);
            }
            if (!best) { await closeWaViewer(); throw new Error('Resim alınamadı'); }
            let blob;
            try { blob = await (await fetch(best.src)).blob(); } finally { await closeWaViewer(); }
            const type = blob.type || 'image/jpeg';
            return { blob: blob, type: type, name: 'WhatsApp Image ' + (n + 1) + '.' + extOf(type) };
        }

        async function fetchPdf(thumb) {
            let active = true, resolveCap;
            const cap = new Promise(r => { resolveCap = r; });
            const proto = W.HTMLAnchorElement.prototype;
            const prevClick = proto.click, prevDisp = proto.dispatchEvent;
            const isPdfA = a => { try { return a && a.href && a.href.startsWith('blob:') && /\.pdf$/i.test(a.download || ''); } catch (e) { return false; } };
            const ourClick = function () {
                if (active && isPdfA(this)) { resolveCap({ href: this.href, name: this.download }); return; }
                return prevClick.apply(this, arguments);
            };
            const ourDisp = function (ev) {
                if (active && ev && ev.type === 'click' && isPdfA(this)) { resolveCap({ href: this.href, name: this.download }); return true; }
                return prevDisp.apply(this, arguments);
            };
            proto.click = ourClick; proto.dispatchEvent = ourDisp;
            try {
                if (findWaClose()) await closeWaViewer();
                realClick(thumb);
                let got = null, clicked = false;
                for (let t0 = Date.now(); Date.now() - t0 < 14000;) {
                    await sleep(150);
                    const dl = findDownloadButton();
                    if (dl && findWaClose() && !clicked) { clicked = true; await sleep(150); dl.click(); }
                    got = await Promise.race([cap, sleep(1).then(() => null)]);
                    if (got) break;
                }
                if (!got) throw new Error('PDF indirilemedi (WhatsApp önizlemesi açılmadı)');
                let blob;
                try { blob = await (await fetch(got.href)).blob(); } finally { await closeWaViewer(); }
                return { blob: new Blob([blob], { type: 'application/pdf' }), type: 'application/pdf', name: got.name || 'dosya.pdf' };
            } finally {
                active = false;
                if (proto.click === ourClick) proto.click = prevClick;
                if (proto.dispatchEvent === ourDisp) proto.dispatchEvent = prevDisp;
            }
        }

        function toB64(f) {
            return new Promise((res, rej) => {
                const fr = new FileReader();
                fr.onload = () => res({ name: f.name, type: f.type, b64: String(fr.result).split(',')[1] || '' });
                fr.onerror = () => rej(fr.error);
                fr.readAsDataURL(f.blob);
            });
        }

        // ---------- sonuç paneli ----------
        let panel = null, statusEl = null, bodyEl = null, footEl = null, lastText = '';
        function el(tag, css, text) {
            const e = document.createElement(tag);
            if (css) Object.assign(e.style, css);
            if (text !== undefined) e.textContent = text;
            return e;
        }
        function btn(label, bg, onClick) {
            const b = el('button', { padding: '6px 11px', background: bg, color: '#fff', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', fontFamily: 'sans-serif', whiteSpace: 'nowrap' }, label);
            b.type = 'button';
            b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); onClick(e); });
            return b;
        }
        function copy(text, ok) {
            const done = () => { if (ok) ok(); };
            const fb = () => {
                try {
                    const ta = document.createElement('textarea');
                    ta.value = text; Object.assign(ta.style, { position: 'fixed', left: '-9999px', top: '0' });
                    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done();
                } catch (e) {}
            };
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fb); else fb();
        }
        function setMin(m) {
            if (!panel) return;
            panel._min = m;
            [statusEl, bodyEl, footEl].forEach(x => { if (x) x.style.display = m ? 'none' : (x === statusEl ? (x.textContent ? 'block' : 'none') : (x === footEl ? 'flex' : 'block')); });
            panel.style.width = m ? '190px' : '440px';
            panel.style.maxHeight = m ? 'none' : '82vh';
        }
        function setStatus(t, color) { if (statusEl) { statusEl.textContent = t; statusEl.style.color = color || '#aebac1'; statusEl.style.display = (t && !(panel && panel._min)) ? 'block' : 'none'; } }
        function closePanel() { if (panel) panel.style.display = 'none'; }
        function openPanel() {
            if (!panel || !document.body.contains(panel)) {
                panel = el('div', {
                    position: 'fixed', top: '0px', left: '0px', width: '440px', maxWidth: '94vw', maxHeight: '82vh', zIndex: 2147483000,
                    display: 'none', flexDirection: 'column', background: '#233138', color: '#e9edef', border: '1px solid #3b4a54',
                    borderRadius: '12px', boxShadow: '0 8px 32px rgba(0,0,0,0.55)', fontFamily: 'sans-serif', overflow: 'hidden'
                });
                panel.id = 'wa-sum-panel';
                ['keydown', 'keyup', 'keypress', 'copy', 'cut', 'paste', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu']
                    .forEach(t => panel.addEventListener(t, ev => ev.stopPropagation()));
                const head = el('div', { display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 14px 6px' });
                head.style.cursor = 'move';
                head.title = 'Sürükleyerek taşı';
                head.appendChild(el('div', { flex: '1', fontSize: '15px', fontWeight: 'bold' }, '🩺 Özet'));
                try { const sp = JSON.parse(localStorage.getItem('wa_sum_pos2') || 'null'); if (sp) { panel.style.left = Math.max(0, Math.min(sp.x, window.innerWidth - 120)) + 'px'; panel.style.top = Math.max(0, Math.min(sp.y, window.innerHeight - 60)) + 'px'; } } catch (e) {}
                head.addEventListener('mousedown', ev => {
                    if (ev.target.closest('button')) return;
                    const r = panel.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
                    const mv = e2 => { panel.style.left = Math.max(0, Math.min(e2.clientX - dx, window.innerWidth - 120)) + 'px'; panel.style.top = Math.max(0, Math.min(e2.clientY - dy, window.innerHeight - 60)) + 'px'; };
                    const up = () => { document.removeEventListener('mousemove', mv, true); document.removeEventListener('mouseup', up, true); try { localStorage.setItem('wa_sum_pos2', JSON.stringify({ x: parseInt(panel.style.left, 10), y: parseInt(panel.style.top, 10) })); } catch (e) {} };
                    document.addEventListener('mousemove', mv, true); document.addEventListener('mouseup', up, true);
                    ev.preventDefault();
                });
                const minB = btn('−', '#2a3942', () => setMin(!panel._min));
                minB.title = 'Küçült / büyüt';
                head.appendChild(minB);
                head.appendChild(btn('✕', '#c0392b', closePanel));
                panel.appendChild(head);
                statusEl = el('div', { padding: '0 14px 8px', fontSize: '13px', color: '#aebac1', lineHeight: '1.45', whiteSpace: 'pre-line' });
                panel.appendChild(statusEl);
                bodyEl = el('div', { flex: '1', overflowY: 'auto', borderTop: '1px solid #2a3942' });
                panel.appendChild(bodyEl);
                footEl = el('div', { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', padding: '10px 14px', borderTop: '1px solid #2a3942' });
                panel.appendChild(footEl);
                document.body.appendChild(panel);
            }
            panel.style.display = 'flex';
            if (panel._min) setMin(false);
        }
        function setFoot(buttons, hint) {
            footEl.textContent = '';
            buttons.forEach(b => footEl.appendChild(b));
            if (hint) footEl.appendChild(el('div', { fontSize: '11px', color: '#8696a0', flexBasis: '100%' }, hint));
        }
        function openToolTab() {
            try { GM_openInTab('https://example.com/' + TOOL_HASH, { active: false, insert: true }); setStatus('Okuyucu arka planda açıldı, bekleyen istek otomatik işlenecek…'); }
            catch (e) { setStatus('Okuyucu sekmesi açılamadı: ' + e.message, '#ff8a80'); }
        }
        function summaryText(p) {
            return p.lines.map(i => i.head ? '\n' + i.head : i.l + ': ' + i.v).join('\n').trim();
        }
        // Özet panoya sessizce konur; sayfa o an odakta değilse (araç sekmesi öndeyse) odağa dönünce / ilk tıklamada tekrar dener
        let bekleyenKopya = '';
        function denemeKopya() {
            if (!bekleyenKopya) return; const t = bekleyenKopya;
            try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { if (bekleyenKopya === t) bekleyenKopya = ''; }, function () {}); } catch (e) {}
        }
        window.addEventListener('focus', denemeKopya);
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') denemeKopya(); });
        document.addEventListener('pointerdown', denemeKopya, true);
        function render(res, fileCount) {
            if (panel && panel._min) setMin(false);
            bodyEl.textContent = '';
            const persons = (res.persons || []).filter(p => p.lines && p.lines.length);
            if (!persons.length) {
                bodyEl.appendChild(el('div', { padding: '18px 14px', fontSize: '13px', color: '#f2c94c', lineHeight: '1.5' },
                    'Dosyalardan tanınan bilgi çıkmadı. Doğru belge / ekran görüntüsü mü? Ayrıntı için Doktor Bilgi Okuyucu sekmesine bak.'));
            }
            persons.forEach(p => {
                const card = el('div', { padding: '10px 14px 12px', borderBottom: '1px solid #2a3942' });
                const h = el('div', { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' });
                h.appendChild(el('div', { flex: '1', fontWeight: 'bold', fontSize: '15px' }, p.name || '(isim okunamadı)'));
                if (p.warnCount) h.appendChild(el('div', { fontSize: '11px', padding: '2px 8px', borderRadius: '10px', background: '#4a3b12', color: '#f2c94c' }, '⚠ ' + p.warnCount + ' alan kontrol'));
                else h.appendChild(el('div', { fontSize: '11px', padding: '2px 8px', borderRadius: '10px', background: '#16382a', color: '#4cd98a' }, '✓ tutarlı'));
                card.appendChild(h);
                card.appendChild(el('div', { fontSize: '11px', color: '#8696a0', marginBottom: '6px' }, (p.docs ? p.docs.length : fileCount) + ' kaynak: ' + (p.docs || []).join(', ')));
                p.lines.forEach(i => {
                    if (i.head) { card.appendChild(el('div', { fontWeight: 'bold', fontSize: '12px', color: '#53bdeb', marginTop: '8px', paddingBottom: '2px', borderBottom: '1px solid #2a3942' }, i.head)); return; }
                    const hot = /^(Diploma No|Mezuniyet Tarihi|Uzmanlığını Aldığı Tarih)$/.test(i.l);
                    const row = el('div', {
                        display: 'grid', gridTemplateColumns: '130px 1fr auto', gap: '8px', alignItems: 'center', padding: '4px 6px', borderRadius: '6px',
                        cursor: 'pointer', background: i.w ? '#3a3216' : 'transparent'
                    });
                    row.title = (i.w ? '⚠ ' + i.w + '\n' : '') + 'Tıkla: kopyala';
                    row.addEventListener('mouseenter', () => { row.style.background = '#2a3942'; });
                    row.addEventListener('mouseleave', () => { row.style.background = i.w ? '#3a3216' : 'transparent'; });
                    row.appendChild(el('span', { fontSize: '12px', color: hot ? '#ff8a80' : '#8696a0', fontWeight: hot ? '800' : 'normal' }, i.l));
                    row.appendChild(el('b', { fontSize: hot ? '15px' : '14px', color: hot ? '#ff5252' : '#e9edef', wordBreak: 'break-word' }, i.v));
                    row.appendChild(el('span', { fontSize: '12px' }, i.w ? '⚠' : ''));
                    const cv = ((i.l === 'Mezuniyet Tarihi' || i.l === 'Uzmanlığını Aldığı Tarih') && /(\d{4})\s*$/.test(i.v)) ? /(\d{4})\s*$/.exec(i.v)[1] : i.v;
                    if (cv !== i.v) row.title = (i.w ? '⚠ ' + i.w + '\n' : '') + 'Tıkla: sadece yılı kopyalar (' + cv + ')';
                    row.addEventListener('click', () => copy(cv, () => setStatus('✅ Kopyalandı: ' + cv, '#4cd98a')));
                    card.appendChild(row);
                });
                bodyEl.appendChild(card);
            });
            if (res.errors && res.errors.length) {
                bodyEl.appendChild(el('div', { padding: '10px 14px', fontSize: '12px', color: '#ff8a80', lineHeight: '1.5', whiteSpace: 'pre-line' },
                    'Okunamayan dosyalar:\n' + res.errors.map(e => '• ' + e.name + ': ' + e.msg).join('\n')));
            }
            lastText = persons.map(summaryText).join('\n\n');
            // Astra'daki "yapıştır" kutusu panodan okusun diye özeti sessizce panoya koyar (odağı almaz; izin yoksa sessizce geçer)
            if (lastText) { bekleyenKopya = lastText; denemeKopya(); }
            // Astra sekmesine anında geçsin: köprü (whatsap.js) bu değeri Astra tarafına taşır
            if (lastText) {
                const ozTs = Date.now();
                try { GM_setValue('astraDoktorOzet', JSON.stringify({ t: lastText, ts: ozTs, k: 'wa' })); } catch (e) {}
                // 2 sn "Astra'dan DOLDUR'a bas" yazıp kapanır, aynı yere "Oto ilerlet" sorusu (otoilerle.js) gelir
                setStatus('✅ Bilgileri aldım. Astra\'dan DOLDUR\'a bas', '#4cd98a');
                let konum = { x: 0, y: 0 };
                try { const r = panel.getBoundingClientRect(); konum = { x: Math.round(r.left), y: Math.round(r.top) }; } catch (e) {}
                setTimeout(() => {
                    closePanel();
                    try { W.dispatchEvent(new CustomEvent('astra-oto-ozet', { detail: { t: lastText, ts: ozTs, x: konum.x, y: konum.y } })); } catch (e) {}
                }, 2000);
            }
            const bs = [];
            if (lastText) bs.push(btn('Hepsini kopyala', '#6c5ce7', () => copy(lastText, () => setStatus('✅ Özet panoya kopyalandı', '#4cd98a'))));
            setFoot(bs, '⚠ işaretli satırlar OCR emin değil: görselle karşılaştır. Satıra tıklayınca kopyalar.');
        }

        // ---------- özetleme akışı ----------
        let cur = null;     // { id, resolve }
        GM_addValueChangeListener(KEY_ACK, (n, o, v, remote) => { if (remote && cur && v && v.id === cur.id) { cur.acked = true; setStatus('Araç isteği aldı, okuyor…'); } });
        GM_addValueChangeListener(KEY_PROG, (n, o, v, remote) => {
            if (!remote || !cur || !v || v.id !== cur.id) return;
            setStatus('Araç okuyor: ' + (v.i + 1) + '/' + v.n + '  ' + v.name + (v.st ? '  (' + v.st + ')' : ''));
        });
        GM_addValueChangeListener(KEY_RES, (n, o, v, remote) => {
            if (!remote || !cur || !v || v.id !== cur.id) return;
            const c = cur; cur = null; busy = false;
            try { GM_deleteValue(KEY_REQ); } catch (e) {}
            if (!v.ok) { setStatus('Araçta hata: ' + (v.error || 'bilinmiyor'), '#ff8a80'); setFoot([btn('Aracı aç', '#2a3942', openToolTab)]); return; }
            setStatus('');
            render(v, c.count);
        });

        // Aracı WhatsApp sekmesinin içinde, görünmeyen bir iframe'de çalıştır (sekme açmaz, arka planda yavaşlamaz).
        // WhatsApp iframe'e izin vermezse (CSP) veya araç yanıt vermezse yedek olarak arka plan sekmesi açılır.
        let toolFrame = null, tabFallbackDone = false;
        function fallbackTab() {
            if (tabFallbackDone) return;
            tabFallbackDone = true;
            openToolTab();
        }
        function openToolHidden(id) {
            if (!toolFrame || !document.body.contains(toolFrame)) {
                const onV = e => {
                    const d = String(e.effectiveDirective || e.violatedDirective || '');
                    if (/frame|child/i.test(d) && /example\.com/.test(String(e.blockedURI || ''))) { document.removeEventListener('securitypolicyviolation', onV, true); fallbackTab(); }
                };
                document.addEventListener('securitypolicyviolation', onV, true);
                toolFrame = document.createElement('iframe');
                toolFrame.id = 'wa-sum-frame';
                toolFrame.src = 'https://example.com/' + TOOL_HASH;
                toolFrame.style.cssText = 'position:fixed;left:-9999px;top:0;width:1200px;height:800px;border:0;opacity:0;pointer-events:none';
                document.body.appendChild(toolFrame);
            }
            setTimeout(() => { if (cur && cur.id === id && !cur.acked) fallbackTab(); }, 9000);
        }

        async function summarize(row, single) {
            if (busy) { openPanel(); setStatus('Zaten bir özet hazırlanıyor, bekle…', '#f2c94c'); return; }
            let items;
            if (sel.size) { items = selItems(); sel.clear(); paintSel(); } else items = gather(row, single);
            openPanel();
            bodyEl.textContent = '';
            setFoot([btn('İptal', '#c0392b', () => { cur = null; busy = false; setStatus('İptal edildi.'); })]);
            if (!items.length) { setStatus('Bu mesajda PDF ya da resim bulamadım.', '#f2c94c'); return; }
            busy = true;
            const id = String(Date.now());
            const files = [], failed = [];
            for (let i = 0; i < items.length; i++) {
                if (!busy) return;                                          // iptal
                setStatus('WhatsApp\'tan alınıyor: ' + (i + 1) + '/' + items.length + (items[i].kind === 'pdf' ? '  (PDF)' : '  (resim)'));
                try {
                    const f = items[i].kind === 'pdf' ? await fetchPdf(items[i].el) : await fetchImage(items[i].el, i);
                    if (f) files.push(f);
                } catch (e) { failed.push((i + 1) + '. dosya: ' + ((e && e.message) || e)); }
            }
            if (!busy) return;
            if (!files.length) { busy = false; setStatus('Dosyalar WhatsApp\'tan alınamadı.\n' + failed.join('\n'), '#ff8a80'); return; }
            const failNote = failed.length ? '\n⚠ Alınamayan: ' + failed.join('; ') : '';
            setStatus('Okunuyor…' + failNote);
            let out;
            try {
                out = await summarizeInPage(files, st => { if (busy) setStatus(st + failNote); });
            } catch (e) {
                busy = false;
                setStatus('Okuma hatası: ' + ((e && e.message) || e) + '\nWhatsApp sayfası resim okuma motoruna izin vermiyor olabilir.', '#ff8a80');
                setFoot([btn('Yedek: arka plan sekmesinde oku', '#2a3942', () => bridgeSend(files)), btn('Kapat', '#c0392b', closePanel)]);
                return;
            }
            if (!busy) return;
            busy = false;
            setStatus(failNote.trim(), '#f2c94c');
            render(out, files.length);
            if (out.errors.length && !out.persons.some(p => p.lines.length)) {
                setFoot([btn('Yedek: arka plan sekmesinde oku', '#2a3942', () => bridgeSend(files))], 'Sayfa içi okuma sonuç vermedi.');
            }
        }

        // Yedek yol: dosyaları arka plan sekmesindeki araca gönder (sadece düğmeye basılırsa)
        async function bridgeSend(files) {
            busy = true;
            let payload;
            try { payload = await Promise.all(files.map(toB64)); } catch (e) { busy = false; setStatus('Dosyalar hazırlanamadı.', '#ff8a80'); return; }
            const id = String(Date.now());
            cur = { id: id, count: files.length, acked: false };
            GM_setValue(KEY_REQ, { id: id, t: Date.now(), files: payload });
            setStatus('Yedek yol: araç sekmesine gönderildi, sekme açılıyor…');
            openToolTab();
        }

        // ---------- sağ tık menüsüne "Özetle" ekle ----------
        function injectSum() {
            if (!lastRow || Date.now() - lastT > 8000) return;
            if (!rowMedia(lastRow).length) return;
            const cands = document.querySelectorAll('li, [role="menuitem"], [role="button"]');
            for (const item of cands) {
                if (item.hasAttribute('data-wa-sum') || item.closest('#wa-sum-panel, #wa-sum-pill, #wa-notes-panel')) continue;
                if (item.children.length > 4) continue;
                if (!MENU_WORDS.includes(lc(item.textContent))) continue;
                const list = item.parentElement;
                if (!list || list.children.length < 3) continue;
                if (list.querySelector(':scope > [data-wa-sum]')) return;
                let known = 0;
                for (const c of list.children) if (MENU_WORDS.includes(lc(c.textContent))) known++;
                if (known < 2) continue;

                const clone = item.cloneNode(true);
                clone.setAttribute('data-wa-sum', '1');
                clone.removeAttribute('id');
                clone.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
                const tw = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
                const tn = [];
                let x;
                while ((x = tw.nextNode())) if (x.nodeValue.trim()) tn.push(x);
                if (tn.length) { tn[0].nodeValue = 'Özetle'; tn.slice(1).forEach(y => { y.nodeValue = ''; }); }
                const ic = clone.querySelector('svg, [data-icon]');
                if (ic) {
                    const em = document.createElement('span');
                    em.textContent = '🩺';
                    Object.assign(em.style, { display: 'inline-flex', width: '24px', justifyContent: 'center', fontSize: '16px', lineHeight: '1' });
                    ic.replaceWith(em);
                }
                const row = lastRow;
                clone.addEventListener('click', function (e) {
                    e.preventDefault(); e.stopPropagation();
                    sendEscape();                                           // WhatsApp menüsünü kapat
                    summarize(row, !!e.shiftKey);
                }, true);
                list.insertBefore(clone, list.firstElementChild);
                return;
            }
        }
        let injSched = false;
        new MutationObserver(recs => {
            if (injSched || !lastRow || Date.now() - lastT > 8000) return;
            let added = false;
            for (const r of recs) { for (const nd of r.addedNodes) { if (nd.nodeType === 1) { added = true; break; } } if (added) break; }
            if (!added) return;
            injSched = true;
            setTimeout(() => { injSched = false; try { injectSum(); } catch (e) {} }, 80);
        }).observe(document.body, { childList: true, subtree: true });

        // WhatsApp'ın menüsüne eklenemezse yedek: imlecin yanında küçük "Özetle" düğmesi
        let pill = null, pillT = null;
        function hidePill() { if (pill) pill.style.display = 'none'; clearTimeout(pillT); }
        function findMenuRect() {
            for (const item of document.querySelectorAll('li, [role="menuitem"], [role="button"]')) {
                if (item.closest('#wa-sum-panel, #wa-sum-pill, #wa-notes-panel')) continue;
                if (!MENU_WORDS.includes(lc(item.textContent))) continue;
                const list = item.parentElement;
                if (!list || list.children.length < 3) continue;
                let known = 0;
                for (const c of list.children) if (MENU_WORDS.includes(lc(c.textContent))) known++;
                if (known < 2) continue;
                const r = (list.closest('[role="application"], ul, div') || list).getBoundingClientRect();
                const lr = list.getBoundingClientRect();
                return lr.width ? lr : r;
            }
            return null;
        }
        function showPill(x, y, row, single) {
            if (!pill || !document.body.contains(pill)) {
                pill = el('div', {
                    position: 'fixed', zIndex: 2147483000, display: 'none', padding: '11px 20px', background: '#00a884', color: '#fff',
                    border: '2px solid #06cf9c', borderRadius: '12px', boxShadow: '0 6px 24px rgba(0,0,0,0.6)', cursor: 'pointer',
                    fontSize: '16px', fontWeight: 'bold', fontFamily: 'sans-serif', whiteSpace: 'nowrap', userSelect: 'none'
                }, '🩺 ÖZETLE');
                pill.id = 'wa-sum-pill';
                pill.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
                document.body.appendChild(pill);
            }
            pill.onclick = e => { e.preventDefault(); e.stopPropagation(); hidePill(); summarize(row, single || !!e.shiftKey); };
            pill.style.display = 'block';
            const w = pill.offsetWidth, h = pill.offsetHeight;
            const mr = findMenuRect();
            let left, top;
            if (mr) {                                   // menünün yanına, menünün ilk satırı hizasına
                top = mr.top + 4;
                left = mr.left - w - 10;                // önce solda
                if (left < 4) left = mr.right + 10;     // yer yoksa sağda
            } else { left = x + 14; top = y; }
            pill.style.left = Math.max(4, Math.min(left, window.innerWidth - w - 4)) + 'px';
            pill.style.top = Math.max(4, Math.min(top, window.innerHeight - h - 4)) + 'px';
            clearTimeout(pillT); pillT = setTimeout(hidePill, 9000);
        }
        window.addEventListener('contextmenu', e => {
            if (!e.isTrusted || e.altKey) return;
            const r = rowOf(e.target);
            if (!r || !rowMedia(r).length) return;
            const x = e.clientX, y = e.clientY, sh = e.shiftKey;
            setTimeout(() => { if (!document.querySelector('[data-wa-sum]')) showPill(x, y, r, sh); }, 450);
        }, true);
        window.addEventListener('mousedown', e => { if (pill && !pill.contains(e.target)) hidePill(); }, true);
        window.addEventListener('keydown', e => {
            if (e.key === 'Escape' && panel && panel.style.display !== 'none' && !document.getElementById('wa-fix-confirm') && !document.getElementById('wa-pdf-viewer') ) { /* panel açıkken Esc paneli kapatmaz: kasıtlı */ }
        }, true);

        // ---------- Anadolu belge sayfası (müşterinin eski poliçe PDF'i): yüzen "Özetle" düğmesi ----------
        if (location.hostname === 'document.anadolusigorta.com.tr') {
            const pdfSayfasi = () => document.contentType === 'application/pdf' || /\.pdf(\?|#|$)/i.test(location.href) || !!document.querySelector('embed[type="application/pdf"]');
            async function belgeOzetle() {
                if (busy) { openPanel(); setStatus('Zaten bir özet hazırlanıyor, bekle…', '#f2c94c'); return; }
                openPanel();
                bodyEl.textContent = '';
                setFoot([btn('İptal', '#c0392b', () => { cur = null; busy = false; setStatus('İptal edildi.'); })]);
                busy = true;
                setStatus('PDF alınıyor…');
                let f = null;
                try {
                    const r = await fetch(location.href, { credentials: 'include' });
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    const blob = await r.blob();
                    let ad = 'police.pdf';
                    try { ad = decodeURIComponent((location.pathname.split('/').pop() || ad)); } catch (e) { /* geç */ }
                    f = { name: /\.pdf$/i.test(ad) ? ad : ad + '.pdf', type: 'application/pdf', blob: new Blob([blob], { type: 'application/pdf' }) };
                } catch (e) { busy = false; setStatus('PDF alınamadı: ' + ((e && e.message) || e), '#ff8a80'); setFoot([btn('Kapat', '#c0392b', closePanel)]); return; }
                if (!busy) return;
                setStatus('Okunuyor…');
                let out;
                try { out = await summarizeInPage([f], st => { if (busy) setStatus(st); }); }
                catch (e) {
                    busy = false;
                    setStatus('Okuma hatası: ' + ((e && e.message) || e), '#ff8a80');
                    setFoot([btn('Yedek: arka plan sekmesinde oku', '#2a3942', () => bridgeSend([f])), btn('Kapat', '#c0392b', closePanel)]);
                    return;
                }
                if (!busy) return;
                busy = false;
                setStatus('');
                render(out, 1);
                if (out.errors.length && !out.persons.some(p => p.lines.length)) {
                    setFoot([btn('Yedek: arka plan sekmesinde oku', '#2a3942', () => bridgeSend([f]))], 'Sayfa içi okuma sonuç vermedi.');
                }
            }
            const dugmeKur = () => {
                if (!document.body || document.getElementById('belge-ozet-btn') || !pdfSayfasi()) return;
                const b = document.createElement('button');
                b.id = 'belge-ozet-btn'; b.type = 'button'; b.textContent = '📋 Özetle';
                b.style.cssText = 'position:fixed;left:18px;top:78px;z-index:2147483600;padding:11px 18px;border:0;border-radius:999px;background:#128c7e;color:#fff;font:800 14px "Segoe UI",Arial,sans-serif;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.45)';
                b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); belgeOzetle(); });
                document.body.appendChild(b);
            };
            dugmeKur(); setInterval(dugmeKur, 2000);
        }

        // test / hata ayıklama için dışarı aç
        W.__waSummarize = { gather: gather, rowMedia: rowMedia, summarize: summarize };
        console.log('[Özetle] WhatsApp tarafı hazır.');
    }
})();
