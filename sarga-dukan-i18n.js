/* ============================================================================
 * SARGA DÜKKAN — 3 DİLLİ KURUMSAL ÇEVİRİ MOTORU (TR / RU / TK)
 * WeakMap tabanlı geri dönüşlü DOM + Modal + Fiş/PDF çevirisi
 * ============================================================================ */
(function (global) {
  'use strict';

  const DICT = {};
  const PATTERNS = [];
  const ORIG_TEXT = new WeakMap();
  const LAST_TEXT = new WeakMap();
  const ORIG_ATTR = new WeakMap();
  const LAST_ATTR = new WeakMap();

  function registerDict(entries) {
    Object.keys(entries).forEach(k => { DICT[k] = entries[k]; });
  }
  function registerPatterns(list) {
    list.forEach(p => PATTERNS.push(p));
  }

  registerDict({
    // Ana Sekmeler & Gezinme
    'Siparişler':                           { tr: 'Siparişler',                         ru: 'Заказы',                                  tk: 'Sargytlar' },
    'Sipariş ve Dağıtım Yönetimi':          { tr: 'Sipariş ve Dağıtım Yönetimi',        ru: 'Управление заказами и доставкой',         tk: 'Sargyt we eltip bermek dolandyryşy' },
    'Kasa ve Satış':                        { tr: 'Kasa ve Satış',                      ru: 'Касса и продажи',                         tk: 'Kassa we satuw' },
    'Satış Noktası ve Kasa Terminali':      { tr: 'Satış Noktası ve Kasa Terminali',    ru: 'Кассовый терминал (POS)',                 tk: 'Kassa terminaly' },
    'Ürünler ve Stok':                      { tr: 'Ürünler ve Stok',                    ru: 'Товары и склад',                          tk: 'Harytlar we gor' },
    'Ürün Kataloğu, Stok ve Tedarik Yönetimi': { tr: 'Ürün Kataloğu, Stok ve Tedarik',  ru: 'Каталог товаров, склад и поставки',       tk: 'Haryt katalogy, gor we üpjünçilik' },
    'Müşteri İlişkileri':                   { tr: 'Müşteri İlişkileri',                 ru: 'Клиентская база',                         tk: 'Müşderiler' },
    'Müşteri İlişkileri ve Sadakat Yönetimi': { tr: 'Müşteri İlişkileri ve Sadakat',    ru: 'Клиенты и программа лояльности',          tk: 'Müşderiler we wepalylyk ulgamy' },
    'Kampanyalar':                          { tr: 'Kampanyalar',                        ru: 'Акции и купоны',                          tk: 'Aksiýalar we kuponlar' },
    'İndirim Kuponları ve Kampanya Yönetimi': { tr: 'Kuponlar ve Kampanyalar',          ru: 'Управление купонами и акциями',           tk: 'Kuponlar we aksiýalar dolandyryşy' },
    'Değerlendirmeler':                     { tr: 'Değerlendirmeler',                   ru: 'Отзывы и обращения',                      tk: 'Teswirler we ýüzlenmeler' },
    'Müşteri Değerlendirmeleri ve Talepler': { tr: 'Değerlendirmeler ve Talepler',      ru: 'Отзывы клиентов и обращения',             tk: 'Müşderi teswirleri we ýüzlenmeler' },
    'Finans ve Muhasebe':                   { tr: 'Finans ve Muhasebe',                 ru: 'Финансы и учёт',                          tk: 'Maliýe we hasabat' },
    'Finans, Muhasebe ve Cari Hesaplar':    { tr: 'Finans, Muhasebe ve Cari Hesaplar',  ru: 'Финансы, учёт и взаиморасчёты',           tk: 'Maliýe, hasabat we hasaplaşyklar' },
    'Raporlar ve Analiz':                   { tr: 'Raporlar ve Analiz',                 ru: 'Отчёты и аналитика',                      tk: 'Hasabatlar we analitika' },
    'İşletme Analitiği ve Performans Raporları': { tr: 'İşletme Analitiği ve Raporlar', ru: 'Аналитика и показатели бизнеса',          tk: 'Kärhana analitikasy we hasabatlar' },
    'Personel Yönetimi':                    { tr: 'Personel Yönetimi',                  ru: 'Персонал и смены',                        tk: 'Işgärler we çalşyklar' },
    'Personel, Vardiya ve Yetki Yönetimi':  { tr: 'Personel, Vardiya ve Yetkiler',      ru: 'Персонал, смены и права доступа',         tk: 'Işgärler, çalşyklar we ygtyýarlyklar' },
    'Sistem Ayarları':                      { tr: 'Sistem Ayarları',                    ru: 'Настройки системы',                       tk: 'Ulgam sazlamalary' },
    'İşletme ve Sistem Yapılandırması':     { tr: 'İşletme ve Sistem Ayarları',         ru: 'Настройки предприятия и системы',         tk: 'Kärhana we ulgam sazlamalary' },
    'Hakedişlerim ve Ödeme Takvimi':        { tr: 'Hakedişler ve Ödeme Takvimi',        ru: 'Выплаты и график расчётов',               tk: 'Hasaplaşyk we töleg tertibi' },

    // Durumlar & Üst Çubuk
    'İşletme Açık':                         { tr: 'İşletme Açık',                       ru: 'Предприятие открыто',                     tk: 'Dükan açyk' },
    'İşletme Kapalı':                       { tr: 'İşletme Kapalı',                     ru: 'Предприятие закрыто',                     tk: 'Dükan ýapyk' },
    'Yeni Sipariş':                         { tr: 'Yeni Sipariş',                       ru: 'Новый заказ',                             tk: 'Täze sargyt' },
    'Onaylandı':                            { tr: 'Onaylandı',                          ru: 'Подтверждён',                             tk: 'Tassyklandy' },
    'Hazırlanıyor':                         { tr: 'Hazırlanıyor',                       ru: 'Готовится',                               tk: 'Taýýarlanýar' },
    'Paketleniyor':                         { tr: 'Paketleniyor',                       ru: 'Собирается',                              tk: 'Gaplanýar' },
    'Teslimatta':                           { tr: 'Teslimatta',                         ru: 'В доставке',                              tk: 'Ýolda' },
    'Teslim Edildi':                        { tr: 'Teslim Edildi',                      ru: 'Доставлен',                               tk: 'Gowşuryldy' },
    'Adreste Ulaşılamadı':                  { tr: 'Adreste Ulaşılamadı',                ru: 'Не удалось связаться',                    tk: 'Salgyda tapylmady' },
    'İptal Edildi':                         { tr: 'İptal Edildi',                       ru: 'Отменён',                                 tk: 'Ýatyryldy' },
    'Kabul Et ve Hazırla':                  { tr: 'Kabul Et ve Hazırla',                ru: 'Принять и готовить',                      tk: 'Kabul et we taýýarla' },
    'Kuryeye Teslim Et':                    { tr: 'Kuryeye Teslim Et',                  ru: 'Передать курьеру',                        tk: 'Kurýere ber' },
    'Oturumu Kapat':                        { tr: 'Oturumu Kapat',                      ru: 'Выйти',                                   tk: 'Çykyş' },
    'Yardım Merkezi':                       { tr: 'Yardım Merkezi',                     ru: 'Справочный центр',                        tk: 'Kömek merkezi' },
    'Hesap Makinesi':                       { tr: 'Hesap Makinesi',                     ru: 'Калькулятор',                             tk: 'Hasaplaýjy' },
    'Kopyala':                              { tr: 'Kopyala',                            ru: 'Копировать',                              tk: 'Göçürmek' },
    'Kaydet':                               { tr: 'Kaydet',                             ru: 'Сохранить',                               tk: 'Saklamak' },
    'İptal':                                { tr: 'İptal',                              ru: 'Отмена',                                  tk: 'Ýatyrmak' },
    'Vazgeç':                               { tr: 'Vazgeç',                             ru: 'Отмена',                                  tk: 'Ýüz öwürmek' },
    'Kapat':                                { tr: 'Kapat',                              ru: 'Закрыть',                                 tk: 'Ýapmak' },
    'Sil':                                  { tr: 'Sil',                                ru: 'Удалить',                                 tk: 'Pozmak' },
    'Düzenle':                              { tr: 'Düzenle',                            ru: 'Изменить',                                tk: 'Üýtgetmek' },
    'Eşitle':                               { tr: 'Eşitle',                             ru: 'Синхронизировать',                        tk: 'Deňleşdirmek' },
    'Okudum':                               { tr: 'Okudum',                             ru: 'Прочитано',                               tk: 'Okadym' },
    'Aktif':                                { tr: 'Aktif',                              ru: 'Активно',                                 tk: 'Işjeň' },
    'Pasif':                                { tr: 'Pasif',                              ru: 'Неактивно',                               tk: 'Işjeň däl' },
    'Pasife Al':                            { tr: 'Pasife Al',                          ru: 'Приостановить',                           tk: 'Togtatmak' },
    'Aktifleştir':                          { tr: 'Aktifleştir',                        ru: 'Активировать',                            tk: 'Işjeňleşdirmek' },
    'Süresi Doldu':                         { tr: 'Süresi Doldu',                       ru: 'Истёк срок',                              tk: 'Möhleti gutardy' },

    // Ödeme & Finans & Kupon
    'Nakit':                                { tr: 'Nakit',                              ru: 'Наличные',                                tk: 'Nagt' },
    'Kart':                                 { tr: 'Kart',                               ru: 'Карта',                                   tk: 'Kart' },
    'Alacak':                               { tr: 'Alacak',                             ru: 'В долг',                                  tk: 'Bergi' },
    'Adrese Teslimat':                      { tr: 'Adrese Teslimat',                    ru: 'Доставка по адресу',                      tk: 'Salga eltip bermek' },
    'Gel-Al':                               { tr: 'Gel-Al',                             ru: 'Самовывоз',                               tk: 'Özüň alyp gitmek' },
    'Yeni Dükkan Kuponu':                   { tr: 'Yeni İşletme Kuponu',                ru: 'Новый купон предприятия',                 tk: 'Täze dükan kupony' },
    '+ Yeni Kupon':                         { tr: '+ Yeni Kupon',                       ru: '+ Новый купон',                           tk: '+ Täze kupon' },
    'Kuponu Oluştur':                       { tr: 'Kuponu Oluştur',                     ru: 'Создать купон',                           tk: 'Kupon döretmek' },
    'Sarga Platform Kampanyaları':          { tr: 'Sarga Platform Kampanyaları',        ru: 'Акции платформы Sarga',                   tk: 'Sarga platforma aksiýalary' },
    'Platform Kampanyaları':                { tr: 'Platform Kampanyaları',              ru: 'Акции платформы',                         tk: 'Platforma aksiýalary' },
    'Tek Tıkla Katıl':                      { tr: 'Katıl',                              ru: 'Участвовать',                             tk: 'Goşulmak' },
    'Katılımdan Ayrıl':                     { tr: 'Katılımı Sonlandır',                 ru: 'Отменить участие',                        tk: 'Çykmak' },
    'Onayla & Yayına Al':                   { tr: 'Onayla ve Yayına Al',                ru: 'Подтвердить и запустить',                 tk: 'Tassyklamak we goýbermek' },
    'Reddet':                               { tr: 'Reddet',                             ru: 'Отклонить',                               tk: 'Ret etmek' },
    'Yeni Komisyon Oranı Onayı':            { tr: 'Yeni Komisyon Oranı Onayı',          ru: 'Подтверждение новой ставки комиссии',     tk: 'Täze komissiýa derejesini tassyklamak' },
    'Zorunlu Onay':                         { tr: 'Zorunlu Onay',                       ru: 'Обязательное подтверждение',              tk: 'Hökmany tassyklama' },
    'Mevcut Oran':                          { tr: 'Mevcut Oran',                        ru: 'Текущая ставка',                          tk: 'Häzirki dereje' },
    'Yeni Oran':                            { tr: 'Yeni Oran',                          ru: 'Новая ставка',                            tk: 'Täze dereje' },
    'Sarga Merkez Kupon Teklifleri (Onayınızı Bekliyor)': {
      tr: 'Sarga Merkez Kupon Teklifleri (Onayınızı Bekliyor)',
      ru: 'Предложения купонов от Sarga (ожидают подтверждения)',
      tk: 'Sarga merkeziniň kupon teklipleri (tassyklama garaşýar)'
    },
    'Mağaza Hesabı Askıya Alındı':          { tr: 'İşletme Hesabı Askıya Alındı',       ru: 'Учётная запись предприятия приостановлена', tk: 'Dükan hasaby wagtlaýyn togtadyldy' },
    'Planlı Sistem Bakımı':                 { tr: 'Planlı Sistem Bakımı',               ru: 'Плановое техническое обслуживание',       tk: 'Meýilleşdirilen tehniki hyzmat' },
    'Sarga Merkez Duyurusu':                { tr: 'Sarga Merkez Duyurusu',              ru: 'Объявление центра Sarga',                 tk: 'Sarga merkeziniň bildirişi' },
    'Sarga Merkez Mesajı':                  { tr: 'Sarga Merkez Mesajı',                ru: 'Сообщение от центра Sarga',               tk: 'Sarga merkezinden hat' },

    // Modallar & Çekmeceler
    'Yeni Ürün Ekle':                       { tr: 'Yeni Ürün Ekle',                     ru: 'Добавить товар',                          tk: 'Täze haryt goşmak' },
    'Siparişi İptal Et':                    { tr: 'Siparişi İptal Et',                  ru: 'Отменить заказ',                          tk: 'Sargydy ýatyrmak' },
    'Sipariş İade İşlemi':                  { tr: 'Sipariş İade İşlemi',                ru: 'Оформление возврата',                     tk: 'Sargyt gaýtarymy' },
    'Günlük İşletme Özeti':                 { tr: 'Günlük İşletme Özeti',               ru: 'Ежедневная сводка предприятия',           tk: 'Gündelik kärhana gysgaçasy' },
    'Çalışmaya Başla':                      { tr: 'Çalışmaya Başla',                    ru: 'Начать работу',                           tk: 'Işe başlamak' },
    'Telefon Siparişi Hızlı Kaydı':         { tr: 'Telefon Siparişi Kaydı',             ru: 'Регистрация заказа по телефону',          tk: 'Telefon sargydyny girizmek' },
    'Yeni Dükkan Kuryesi Ekle':             { tr: 'Yeni İşletme Kuryesi Ekle',          ru: 'Добавить курьера предприятия',            tk: 'Täze dükan kurýerini goşmak' },
    'Kurye Düzenle':                        { tr: 'Kurye Düzenle',                      ru: 'Редактировать курьера',                   tk: 'Kurýeri üýtgetmek' },
    'Yeni Tedarikçi':                       { tr: 'Yeni Tedarikçi',                     ru: 'Новый поставщик',                         tk: 'Täze üpjün ediji' },
    'Yeni Fire / Zayi Kaydı':               { tr: 'Yeni Fire / Zayi Kaydı',             ru: 'Новая запись о списании',                 tk: 'Täze zaýa / ýitgi ýazgysy' },
    'Yeni Müşteri Ekle':                    { tr: 'Yeni Müşteri Ekle',                  ru: 'Добавить клиента',                        tk: 'Täze müşderi goşmak' },
    'Yeni Gider Kaydı':                     { tr: 'Yeni Gider Kaydı',                   ru: 'Новая запись о расходе',                  tk: 'Täze çykdajy ýazgysy' },
    'Kasa Nakit Hareketi':                  { tr: 'Kasa Nakit Hareketi',                ru: 'Движение наличных в кассе',               tk: 'Kassa nagt hereketi' },
    'Yeni Müşteri Alacağı':                 { tr: 'Yeni Müşteri Alacağı',               ru: 'Новая задолженность клиента',             tk: 'Täze müşderi bergisi' },
    'Yeni Tedarikçi Borcu':                 { tr: 'Yeni Tedarikçi Borcu',               ru: 'Новый долг поставщику',                   tk: 'Täze üpjün ediji bergisi' },
    'Yeni Sabit Gider':                     { tr: 'Yeni Sabit Gider',                   ru: 'Новый постоянный расход',                 tk: 'Täze hemişelik çykdajy' },
    'Yeni Sabit Maliyet Kalemi':            { tr: 'Yeni Sabit Maliyet Kalemi',          ru: 'Новая статья постоянных затрат',          tk: 'Täze hemişelik çykdajy görnüşi' },
    'Süreli Ürün İndirimi':                 { tr: 'Süreli Ürün İndirimi',               ru: 'Срочная скидка на товар',                 tk: 'Möhletli haryt arzanladyşy' },
    'Hızlı Arama ve Komut Penceresi':       { tr: 'Hızlı Arama ve Komutlar',            ru: 'Быстрый поиск и команды',                 tk: 'Çalt gözleg we buýruklar' },
    'Yeni Sipariş Geldi':                   { tr: 'Yeni Sipariş Geldi',                 ru: 'Поступил новый заказ',                    tk: 'Täze sargyt geldi' },
    'Onay için kalan süre':                 { tr: 'Onay için kalan süre',               ru: 'Время на подтверждение',                  tk: 'Tassyklamak üçin galan wagt' },
    'Çevrimdışı Mod — Kasa Terminali Yerel Olarak Çalışmaktadır': {
      tr: 'Çevrimdışı Mod — Kasa Terminali Yerel Olarak Çalışmaktadır',
      ru: 'Автономный режим — касса работает локально',
      tk: 'Awtonom tertip — kassa ýerli ýatda işleýär'
    }
  });

  // Dinamik sayısal/parametrik kalıplar
  registerPatterns([
    { re: /^Yeni Oranı \(%([0-9.,]+)\) Okudum & Onaylıyorum$/, fn: (m, l) => l === 'ru' ? 'Принять новую ставку (' + m[1] + '%)' : (l === 'tk' ? 'Täze derejäni (%' + m[1] + ') tassyklaýaryn' : m[0]) },
    { re: /^Kuponlar \((\d+)\)$/,            fn: (m, l) => l === 'ru' ? 'Купоны (' + m[1] + ')' : (l === 'tk' ? 'Kuponlar (' + m[1] + ')' : m[0]) },
    { re: /^Platform Kampanyaları \((\d+)\/(\d+)\)$/, fn: (m, l) => l === 'ru' ? 'Акции платформы (' + m[1] + '/' + m[2] + ')' : (l === 'tk' ? 'Platforma aksiýalary (' + m[1] + '/' + m[2] + ')' : m[0]) },
    { re: /^(\d+)\s*\/\s*(\d+)\s*aktif kupon$/, fn: (m, l) => l === 'ru' ? 'Активно купонов: ' + m[1] + '/' + m[2] : (l === 'tk' ? m[1] + '/' + m[2] + ' işjeň kupon' : m[0]) },
    { re: /^Katılınan:\s*(\d+)\s*\/\s*(\d+)$/, fn: (m, l) => l === 'ru' ? 'Участие: ' + m[1] + ' / ' + m[2] : (l === 'tk' ? 'Goşulan: ' + m[1] + ' / ' + m[2] : m[0]) },
    { re: /^(\d+)\s*teklif$/,                fn: (m, l) => l === 'ru' ? 'Предложений: ' + m[1] : (l === 'tk' ? m[1] + ' teklip' : m[0]) },
    { re: /^(\d+)\s*adet$/,                  fn: (m, l) => l === 'ru' ? m[1] + ' шт.' : (l === 'tk' ? m[1] + ' sany' : m[0]) },
    { re: /^(\d+)\s*gün$/,                   fn: (m, l) => l === 'ru' ? m[1] + ' дн.' : (l === 'tk' ? m[1] + ' gün' : m[0]) },
    { re: /^(\d+)\s*sipariş$/,               fn: (m, l) => l === 'ru' ? 'Заказов: ' + m[1] : (l === 'tk' ? m[1] + ' sargyt' : m[0]) }
  ]);

  function translateText(raw, lang, legacyFn) {
    if (!raw) return raw;
    const orig = String(raw);
    const l = (lang === 'ru' || lang === 'tk') ? lang : 'tr';
    const lead = (orig.match(/^\s*/) || [''])[0];
    const trail = (orig.match(/\s*$/) || [''])[0];
    const core = orig.trim();
    if (!core) return orig;

    if (DICT[core] && DICT[core][l]) return lead + DICT[core][l] + trail;
    for (let i = 0; i < PATTERNS.length; i++) {
      const m = core.match(PATTERNS[i].re);
      if (m) return lead + PATTERNS[i].fn(m, l) + trail;
    }
    if (l === 'tk') {
      // Dukan içindeki mevcut TR -> TK yaygın kelime dönüşümleri
      return lead + core
        .replace(/\bSiparişler\b/g, 'Sargytlar').replace(/\bSipariş\b/g, 'Sargyt')
        .replace(/\bMüşteriler\b/g, 'Müşderiler').replace(/\bMüşteri\b/g, 'Müşderi')
        .replace(/\bÜrünler\b/g, 'Harytlar').replace(/\bÜrün\b/g, 'Haryt')
        .replace(/\bKuryeler\b/g, 'Kurýerler').replace(/\bKurye\b/g, 'Kurýer')
        .replace(/\bDükkan\b/g, 'Dükan').replace(/\bİşletme\b/g, 'Kärhana')
        .replace(/\bTedarikçi\b/g, 'Üpjün ediji').replace(/\bGiderler\b/g, 'Çykdajylar')
        .replace(/\bGider\b/g, 'Çykdajy').replace(/\bGelir\b/g, 'Girdeji')
        .replace(/\bKaydet\b/g, 'Saklamak').replace(/\bİptal\b/g, 'Ýatyrmak')
        .replace(/\bToplam\b/g, 'Jemi').replace(/\bTarih\b/g, 'Sene') + trail;
    }
    if (typeof legacyFn === 'function') return legacyFn(orig, l);
    return orig;
  }

  function translateTree(rootEl, lang, legacyFn) {
    if (!rootEl) return;
    const l = (lang === 'ru' || lang === 'tk') ? lang : 'tr';
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const p = node.parentElement;
      if (!p || ['SCRIPT','STYLE','TEXTAREA'].includes(p.tagName) || p.closest('[data-no-tr]')) continue;
      if (!ORIG_TEXT.has(node) || LAST_TEXT.get(node) !== node.nodeValue) {
        ORIG_TEXT.set(node, node.nodeValue);
      }
      const base = ORIG_TEXT.get(node);
      if (!base || !/[A-Za-zÇçĞğİıÖöŞşÜüÝýÄäŇňА-Яа-яЁё]/.test(base)) {
        LAST_TEXT.set(node, node.nodeValue);
        continue;
      }
      const trn = translateText(base, l, legacyFn);
      if (node.nodeValue !== trn) node.nodeValue = trn;
      LAST_TEXT.set(node, node.nodeValue);
    }
    rootEl.querySelectorAll('[placeholder],[title]').forEach(el => {
      if (el.closest('[data-no-tr]')) return;
      const curPh = el.getAttribute('placeholder') || '';
      const curTi = el.getAttribute('title') || '';
      let saved = ORIG_ATTR.get(el);
      const last = LAST_ATTR.get(el);
      if (!saved) {
        saved = { placeholder: curPh, title: curTi };
        ORIG_ATTR.set(el, saved);
      } else {
        if (last && curPh !== last.placeholder) saved.placeholder = curPh;
        if (last && curTi !== last.title) saved.title = curTi;
      }
      if (saved.placeholder) {
        const np = translateText(saved.placeholder, l, legacyFn);
        if (el.placeholder !== np) el.placeholder = np;
      }
      if (saved.title) {
        const nt = translateText(saved.title, l, legacyFn);
        if (el.title !== nt) el.title = nt;
      }
      LAST_ATTR.set(el, { placeholder: el.getAttribute('placeholder') || '', title: el.getAttribute('title') || '' });
    });
  }

  function formatMoney(v, lang) {
    const n = Number(v || 0);
    if (lang === 'ru') return n.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ман.';
    return n.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) + ' m.';
  }

  global.SARGA_DUKAN_I18N = {
    t: translateText,
    tree: translateTree,
    formatMoney,
    registerDict,
    registerPatterns
  };
})(window);
