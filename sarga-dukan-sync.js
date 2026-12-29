/* ============================================================================
 * SARGA DÜKKAN — ADMIN CANLI SENKRONİZASYON, KOMİSYON ONAYI & PROMO PAYLAŞIM MODÜLÜ
 * Dukan.html ile aynı klasörde ./sarga-dukan-sync.js olarak kaydedilir.
 * ============================================================================ */
(function (global) {
  'use strict';

  const getCtx = () => global.__DUKAN || null;
  const getCfg = (key, fb) => {
    try {
      if (global.SARGA_BRIDGE && typeof global.SARGA_BRIDGE.getConfig === 'function') {
        const v = global.SARGA_BRIDGE.getConfig(key);
        if (v !== undefined && v !== null) return v;
      }
      const raw = localStorage.getItem('sarga_bridge_cfg_' + key);
      if (raw) return JSON.parse(raw);
    } catch {}
    return fb;
  };

  async function publishCfg(key, val) {
    try {
      if (global.SARGA_BRIDGE && typeof global.SARGA_BRIDGE.publishConfig === 'function') {
        return await global.SARGA_BRIDGE.publishConfig(key, val);
      }
      const ctx = getCtx();
      if (ctx && ctx.sb && navigator.onLine) {
        await ctx.sb.from('sarga_config').upsert([{ key, value: val, updated_at: new Date().toISOString() }]);
      }
    } catch {}
  }

  function getPromoPolicy() {
    return {
      maxStoreReqSargaPct: 50,
      maxStoreDiscountPct: 50,
      requireStoreConsent: true,
      autoApproveZeroSarga: true,
      ...(getCfg('promo_policy', {}) || {})
    };
  }

  function calcSplit(pct, sargaPct, sample) {
    const base = Number(sample || 100);
    const p = Math.max(0, Math.min(100, Number(pct || 0)));
    const sp = Math.max(0, Math.min(100, Number(sargaPct || 0)));
    const stp = 100 - sp;
    const disc = +(base * p / 100).toFixed(2);
    const sargaAmt = +(disc * sp / 100).toFixed(2);
    return { disc, sargaPct: sp, storePct: stp, sargaAmt, storeAmt: +(disc - sargaAmt).toFixed(2) };
  }

  function getCouponMeta(c) {
    const map = getCfg('coupon_meta', {}) || {};
    const m = (c && (map[String(c.id)] || map[String(c.code || '').toUpperCase()])) || {};
    const sp = m.sargaSharePct !== undefined ? Number(m.sargaSharePct)
      : (c && c.sargaSharePct !== undefined ? Number(c.sargaSharePct) : 0);
    const clamped = Math.max(0, Math.min(100, sp));
    return {
      sargaSharePct: clamped,
      storeSharePct: 100 - clamped,
      approvalStatus: m.approvalStatus || (c && c.approvalStatus) || 'approved',
      createdBy: m.createdBy || (c && c.createdBy) || 'store'
    };
  }

  function getPlatCampMeta(pc) {
    const map = getCfg('plat_camp_meta', {}) || {};
    const m = (pc && map[String(pc.id)]) || {};
    const sp = m.sargaSharePct !== undefined ? Number(m.sargaSharePct)
      : (pc && pc.sargaSharePct !== undefined ? Number(pc.sargaSharePct) : 30);
    const clamped = Math.max(0, Math.min(100, sp));
    return { sargaSharePct: clamped, storeSharePct: 100 - clamped };
  }

  /* -------------------------------------------------------------------------
   * 1. CANLI SİNYAL (HEARTBEAT) — Admin'de "Çevrimiçi" + Hayalet Mağaza Koruması
   * ------------------------------------------------------------------------- */
  async function sendStoreHeartbeat() {
    const ctx = getCtx();
    if (!ctx || !ctx.sb || !navigator.onLine || !ctx.state.session) return;
    const id = ctx.sid();
    if (!id) return;
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const netTxt = conn && conn.effectiveType ? conn.effectiveType.toUpperCase() : 'ONLINE';
    try {
      await ctx.sb.from('stores').update({
        last_ping_at: new Date().toISOString(),
        net_status: netTxt
      }).eq('id', id);
    } catch {}
  }

  /* -------------------------------------------------------------------------
   * 2. UZAKTAN KOMUTLAR (Önbellek Sıfırla / Zorla Çıkış)
   * ------------------------------------------------------------------------- */
  function handleRemoteCommand() {
    const ctx = getCtx();
    if (!ctx || !ctx.state.session) return;
    const cmd = getCfg('remote_cmd', null);
    if (!cmd || !cmd.id) return;
    if (cmd.targetPortal !== 'store' && cmd.targetPortal !== 'all') return;
    if (cmd.targetId && cmd.targetId !== 'ALL' && cmd.targetId !== ctx.sid()) return;
    const seenKey = 'sm_seen_rcmd_' + cmd.id;
    if (localStorage.getItem(seenKey)) return;
    localStorage.setItem(seenKey, '1');

    if (cmd.action === 'clear_cache') {
      ctx.toast('Merkez yönetimi önbelleği yeniliyor...');
      setTimeout(() => location.reload(), 900);
    } else if (cmd.action === 'force_logout') {
      localStorage.removeItem(ctx.K.SESSION);
      ctx.state.session = null;
      ctx.toast('Oturumunuz Sarga Merkez tarafından sonlandırıldı.');
      setTimeout(() => location.reload(), 900);
    }
  }

  /* -------------------------------------------------------------------------
   * 3. ÜST CANLI ŞERİTLER (Duyuru + Tekil Mesaj + Bakım Modu + Askıya Alma)
   * ------------------------------------------------------------------------- */
  function ensureOverlays() {
    const ctx = getCtx();
    if (!ctx || !ctx.state.session) return;
    const id = ctx.sid(), main = document.querySelector('.content-wrap');

    // A) Tam ekran Bakım veya Askıya Alma kilidi
    let lockEl = document.getElementById('sargaHardLockOverlay');
    const maint = getCfg('maintenance', null);
    const maintApplies = !!(maint && maint.enabled && (!Array.isArray(maint.portals) || maint.portals.includes('store')));
    const stMap = getCfg('store_status', {}) || {};
    const suspObj = stMap[id];
    const isSusp = !!(suspObj && suspObj.suspended);

    if ((maintApplies && maint.blocking) || isSusp) {
      if (!lockEl) {
        lockEl = document.createElement('div');
        lockEl.id = 'sargaHardLockOverlay';
        lockEl.style.cssText = 'position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.92);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:24px;';
        document.body.appendChild(lockEl);
      }
      lockEl.innerHTML =
        '<div style="max-width:460px;width:100%;background:var(--card,#fff);color:var(--ink,#0f172a);border-radius:18px;padding:26px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.4);">' +
          '<h2 style="font-size:20px;font-weight:800;margin-bottom:8px;color:' + (isSusp ? '#dc2626' : '#d97706') + ';">' +
            (isSusp ? 'Mağaza Hesabı Askıya Alındı' : 'Planlı Sistem Bakımı') +
          '</h2>' +
          '<p style="font-size:13.5px;line-height:1.55;color:var(--ink2,#334155);margin-bottom:14px;">' +
            ctx.esc(isSusp ? (suspObj.reason || suspObj.text || 'Mağazanız Sarga Yönetimi tarafından geçici olarak askıya alınmıştır.') : (maint.message || 'Sistem güncellemesi yapılmaktadır. Kısa süre içinde tekrar açılacaktır.')) +
          '</p>' +
          (!isSusp && maint.eta ? '<div style="font-size:12px;font-weight:700;color:var(--sub);">Tahmini Bitiş: ' + ctx.esc(maint.eta) + '</div>' : '') +
        '</div>';
    } else if (lockEl) {
      lockEl.remove();
    }

    // B) Zorunlu Komisyon Onayı (comm_approvals)
    let commEl = document.getElementById('sargaCommApproveOverlay');
    const commMap = getCfg('comm_approvals', {}) || {};
    const pendComm = commMap[id];
    if (pendComm && pendComm.status === 'pending') {
      if (!commEl) {
        commEl = document.createElement('div');
        commEl.id = 'sargaCommApproveOverlay';
        commEl.style.cssText = 'position:fixed;inset:0;z-index:9997;background:rgba(15,23,42,.82);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:20px;';
        document.body.appendChild(commEl);
      }
      commEl.innerHTML =
        '<div style="max-width:480px;width:100%;background:var(--card,#fff);color:var(--ink,#0f172a);border-radius:18px;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,.35);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
            '<h3 style="font-size:17px;font-weight:800;">Yeni Komisyon Oranı Onayı</h3>' +
            '<span class="stock-pill stock-low">Zorunlu Onay</span>' +
          '</div>' +
          '<p style="font-size:13px;color:var(--ink2);line-height:1.55;margin-bottom:12px;">' +
            'Sarga Yönetimi mağazanız için yeni komisyon oranını iletti. Devam etmek için yeni oranı inceleyip onaylamanız gerekmektedir.' +
          '</p>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">' +
            '<div style="padding:12px;border-radius:12px;background:var(--surface);border:1px solid var(--border);text-align:center;">' +
              '<div style="font-size:11px;color:var(--sub);font-weight:700;">Mevcut Oran</div>' +
              '<div style="font-size:22px;font-weight:800;">%' + Number(pendComm.oldRate || 0) + '</div>' +
            '</div>' +
            '<div style="padding:12px;border-radius:12px;background:rgba(16,185,129,.1);border:1.5px solid #10b981;text-align:center;">' +
              '<div style="font-size:11px;color:#047857;font-weight:700;">Yeni Oran</div>' +
              '<div style="font-size:22px;font-weight:800;color:#047857;">%' + Number(pendComm.newRate || 0) + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="padding:10px 12px;border-radius:10px;background:var(--surface);font-size:12px;color:var(--ink2);line-height:1.45;margin-bottom:14px;">' +
            '<b>Güvence:</b> Onayladığınız yeni oran yalnızca <b>bu andan sonraki yeni siparişlerde</b> geçerli olur. Geçmiş ve teslim edilmiş siparişleriniz kesinlikle etkilenmez.' +
            (pendComm.reason ? '<div style="margin-top:4px;color:var(--sub);">Gerekçe: ' + ctx.esc(pendComm.reason) + '</div>' : '') +
          '</div>' +
          '<button type="button" class="btn-primary" id="sargaAcceptCommBtn" style="margin-top:0;">Yeni Oranı (%' + Number(pendComm.newRate || 0) + ') Okudum &amp; Onaylıyorum</button>' +
        '</div>';
      const btn = document.getElementById('sargaAcceptCommBtn');
      if (btn && !btn.__bound) {
        btn.__bound = true;
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          const now = Date.now();
          const nextMap = { ...commMap };
          nextMap[id] = { ...pendComm, status: 'approved', approvedAt: now, effectiveFrom: now };
          await publishCfg('comm_approvals', nextMap);
          await ctx.saveStoreFields({ commissionRate: Number(pendComm.newRate) });
          if (ctx.sb && navigator.onLine) {
            await ctx.sb.from('stores').update({ commission_rate: Number(pendComm.newRate) }).eq('id', id).catch(() => {});
          }
          commEl.remove();
          ctx.toast('Yeni komisyon oranı (%' + Number(pendComm.newRate) + ') onaylandı.');
          ctx.render();
        });
      }
      if (global.SARGA_DUKAN_I18N) global.SARGA_DUKAN_I18N.tree(commEl, ctx.state.lang);
    } else if (commEl) {
      commEl.remove();
    }

    // C) Üst Duyuru / Tekil Mesaj / Bloklamayan Bakım Şeridi
    if (!main) return;
    let stripHost = document.getElementById('sargaAdminNoticesHost');
    if (!stripHost) {
      stripHost = document.createElement('div');
      stripHost.id = 'sargaAdminNoticesHost';
      main.insertBefore(stripHost, main.firstChild);
    }
    const banners = [];
    if (maintApplies && !maint.blocking) {
      banners.push({
        key: 'maint_' + (maint.ts || 1), tone: 'warn', title: 'Planlı Bakım Bildirimi',
        text: (maint.message || 'Planlı sistem bakımı yapılacaktır.') + (maint.eta ? (' • Tahmini Bitiş: ' + maint.eta) : ''),
        dismissible: false
      });
    }
    const cms = getCfg('cms', {}) || {};
    const exp = Number(cms.noticeExpiresAt || 0);
    if (cms.storeNotice && (!exp || Date.now() < exp)) {
      const k = 'cms_' + cms.storeNotice.slice(0, 24);
      if (!sessionStorage.getItem('sm_ack_' + k)) {
        banners.push({ key: k, tone: 'info', title: 'Sarga Merkez Duyurusu', text: cms.storeNotice, dismissible: true });
      }
    }
    const dnMap = getCfg('direct_notice', {}) || {};
    const dn = dnMap[id];
    if (dn && dn.active !== false && dn.text) {
      const k = 'dn_' + (dn.id || dn.ts || '1');
      if (!localStorage.getItem('sm_ack_' + k)) {
        banners.push({ key: k, tone: dn.tone || 'info', title: dn.title || 'Sarga Merkez Mesajı', text: dn.text, dismissible: true, persist: true });
      }
    }

    const toneCss = {
      info:   'background:rgba(37,99,235,.10);border:1px solid rgba(37,99,235,.32);color:var(--ink);',
      ok:     'background:rgba(5,150,105,.10);border:1px solid rgba(5,150,105,.32);color:var(--ink);',
      warn:   'background:rgba(217,119,6,.12);border:1px solid rgba(217,119,6,.38);color:var(--ink);',
      danger: 'background:rgba(220,38,38,.12);border:1px solid rgba(220,38,38,.38);color:var(--ink);'
    };
    stripHost.innerHTML = banners.map(b =>
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 14px;border-radius:12px;margin-bottom:10px;font-size:12.5px;' + (toneCss[b.tone] || toneCss.info) + '">' +
        '<div><b>' + ctx.esc(b.title) + ':</b> ' + ctx.esc(b.text) + '</div>' +
        (b.dismissible ? '<button type="button" class="ico-btn ok" data-ack-banner="' + ctx.esc(b.key) + '" data-ack-persist="' + (b.persist ? '1' : '0') + '">Okudum</button>' : '') +
      '</div>'
    ).join('');
    stripHost.querySelectorAll('[data-ack-banner]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-ack-banner');
        if (btn.getAttribute('data-ack-persist') === '1') localStorage.setItem('sm_ack_' + k, '1');
        else sessionStorage.setItem('sm_ack_' + k, '1');
        ensureOverlays();
      });
    });
    if (global.SARGA_DUKAN_I18N && banners.length) global.SARGA_DUKAN_I18N.tree(stripHost, ctx.state.lang);
  }

  /* -------------------------------------------------------------------------
   * 4. KUPON ÇEKMECESİ — ŞEFFAF MALİYET PAYLAŞIMI (SARGA DESTEK TALEBİ)
   * ------------------------------------------------------------------------- */
  function enhanceCouponDrawer() {
    const ctx = getCtx();
    const form = document.getElementById('couponDrawerForm');
    if (!ctx || !form) return;
    const pol = getPromoPolicy();
    let wrap = document.getElementById('cdPromoSplitWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'cdPromoSplitWrap';
      wrap.style.cssText = 'margin-top:11px;padding:11px 12px;border-radius:11px;background:var(--surface);border:1px solid var(--border);';
      const subBtn = form.querySelector('button[type="submit"]');
      form.insertBefore(wrap, subBtn);
    }
    const maxSarga = Number(pol.maxStoreReqSargaPct ?? 50);
    const curVal = document.getElementById('cdSargaShareInp') ? Number(document.getElementById('cdSargaShareInp').value || 0) : 0;
    if (!wrap.dataset.built) {
      wrap.dataset.built = '1';
      wrap.innerHTML =
        '<div class="form-2" style="gap:9px;">' +
          '<div class="field" style="margin-top:0;"><label>Sarga Destek Payı Talebi (% — Maks. %' + maxSarga + ')</label>' +
            '<input id="cdSargaShareInp" type="number" min="0" max="' + maxSarga + '" step="5" value="' + Math.min(maxSarga, curVal) + '" /></div>' +
          '<div class="field" style="margin-top:0;"><label>Dükkan Payı (Otomatik)</label>' +
            '<div id="cdStoreShareLbl" style="height:38px;display:flex;align-items:center;padding:0 11px;border-radius:8px;background:var(--card);border:1px solid var(--border);font-weight:800;">%100</div></div>' +
        '</div>' +
        '<div id="cdSplitPreview" style="margin-top:8px;font-size:12px;color:var(--ink2);line-height:1.45;"></div>';
      const upd = () => {
        const pct = Math.max(1, Math.min(90, Number(document.getElementById('cdCpPct')?.value || 15)));
        const spInp = document.getElementById('cdSargaShareInp');
        const reqS = Math.max(0, Math.min(maxSarga, Number(spInp?.value || 0)));
        if (spInp && Number(spInp.value) > maxSarga) spInp.value = String(maxSarga);
        const sp = calcSplit(pct, reqS, 100);
        const lbl = document.getElementById('cdStoreShareLbl');
        if (lbl) lbl.textContent = '%' + sp.storePct;
        const box = document.getElementById('cdSplitPreview');
        if (!box) return;
        box.innerHTML =
          '<b>100 m. sepette ' + ctx.fmt(sp.disc) + ' indirim:</b> Sarga <b style="color:#2563eb;">' + ctx.fmt(sp.sargaAmt) + '</b> · Dükkan <b style="color:#d97706;">' + ctx.fmt(sp.storeAmt) + '</b>' +
          (reqS > 0
            ? '<div style="margin-top:4px;color:#b45309;font-weight:700;">Sarga katkısı istendiği için kupon Admin onayına gönderilir (onay sonrası aktifleşir).</div>'
            : '<div style="margin-top:4px;color:#059669;font-weight:700;">%100 dükkan karşıladığı için kupon anında aktif olur.</div>');
        if (global.SARGA_DUKAN_I18N) global.SARGA_DUKAN_I18N.tree(wrap, ctx.state.lang);
      };
      document.getElementById('cdSargaShareInp')?.addEventListener('input', upd);
      document.getElementById('cdCpPct')?.addEventListener('input', upd);
      upd();
    }
  }

  /* -------------------------------------------------------------------------
   * 5. KUPONLAR & PLATFORM KAMPANYALARI EKRANINA ŞEFFAF PAYLAŞIM + ADMIN TEKLİF ONAYI
   * ------------------------------------------------------------------------- */
  function enhanceCouponsTab() {
    const ctx = getCtx();
    if (!ctx || !ctx.state.session || ctx.state.tab !== 'coupons') return;
    const main = document.querySelector('.content-wrap');
    if (!main) return;

    // A) Admin'den gelen dükkan onayı bekleyen kupon teklifleri (pending_store)
    const offers = ctx.myCoupons().filter(c => getCouponMeta(c).approvalStatus === 'pending_store');
    let offerHost = document.getElementById('sargaCouponOffersHost');
    if (offers.length) {
      if (!offerHost) {
        offerHost = document.createElement('div');
        offerHost.id = 'sargaCouponOffersHost';
        const firstCard = main.querySelector('.card');
        if (firstCard) firstCard.parentNode.insertBefore(offerHost, firstCard);
      }
      offerHost.innerHTML =
        '<div class="card" style="border:1.5px solid rgba(217,119,6,.45);background:rgba(245,158,11,.06);">' +
          '<div class="card-head"><div><div class="card-title">Sarga Merkez Kupon Teklifleri (Onayınızı Bekliyor)</div>' +
          '<div class="k-s">Onaylamadan hiçbir kupon mağazanızda aktif edilmez ve maliyet yansıtılmaz.</div></div>' +
          '<span class="stock-pill stock-low">' + offers.length + ' teklif</span></div>' +
          offers.map(c => {
            const cm = getCouponMeta(c);
            const sp = calcSplit(c.percent, cm.sargaSharePct, 100);
            return '<div class="z-row" style="gap:10px;flex-wrap:wrap;">' +
              '<div><b>' + ctx.esc(c.code) + '</b> <span class="stock-pill stock-ok">-%' + Number(c.percent || 0) + '</span> ' +
                '<span class="stock-pill" style="background:rgba(37,99,235,.12);color:#2563eb;">Sarga %' + cm.sargaSharePct + '</span> ' +
                '<span class="stock-pill stock-low">Dükkan %' + cm.storeSharePct + '</span>' +
                '<div style="font-size:11.5px;color:var(--sub);margin-top:3px;">100 m. sepette ' + ctx.fmt(sp.disc) + ' indirim: Sarga <b>' + ctx.fmt(sp.sargaAmt) + '</b> · Dükkan <b>' + ctx.fmt(sp.storeAmt) + '</b> • Min: ' + ctx.fmt(c.minOrder || 0) + '</div></div>' +
              '<div style="display:flex;gap:6px;">' +
                '<button type="button" class="pill-btn open" data-store-app-cp="' + ctx.esc(c.id) + '">Onayla &amp; Yayına Al</button>' +
                '<button type="button" class="pill-btn closed" data-store-rej-cp="' + ctx.esc(c.id) + '">Reddet</button>' +
              '</div></div>';
          }).join('') +
        '</div>';
      offerHost.querySelectorAll('[data-store-app-cp],[data-store-rej-cp]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const isApp = btn.hasAttribute('data-store-app-cp');
          const cid = btn.getAttribute(isApp ? 'data-store-app-cp' : 'data-store-rej-cp');
          const cp = ctx.state.coupons.find(x => String(x.id) === String(cid));
          if (!cp) return;
          const cm = getCouponMeta(cp);
          const nextSt = isApp ? 'approved' : 'rejected';
          cp.active = isApp; cp.approvalStatus = nextSt;
          ctx.saveJSON(ctx.K.COUPONS, ctx.state.coupons);
          const metaMap = { ...(getCfg('coupon_meta', {}) || {}) };
          const rec = { ...cm, approvalStatus: nextSt, updatedAt: Date.now() };
          metaMap[String(cp.id)] = rec;
          if (cp.code) metaMap[String(cp.code).toUpperCase()] = rec;
          await publishCfg('coupon_meta', metaMap);
          if (ctx.sb && navigator.onLine) {
            const r = await ctx.sb.from('coupons').update({ active: isApp, approval_status: nextSt }).eq('id', cp.id);
            if (r && r.error) await ctx.sb.from('coupons').update({ active: isApp }).eq('id', cp.id).catch(() => {});
          }
          ctx.toast(isApp ? ('Kupon onaylandı ve yayına alındı: ' + cp.code) : ('Kupon teklifi reddedildi: ' + cp.code));
          ctx.render();
        });
      });
      if (global.SARGA_DUKAN_I18N) global.SARGA_DUKAN_I18N.tree(offerHost, ctx.state.lang);
    } else if (offerHost) {
      offerHost.remove();
    }

    // B) Platform Kampanyalarında Şeffaf Paylaşım Notu
    if (ctx.state.cpSubTab === 'platform') {
      const platList = ctx.getActivePlatCamps();
      main.querySelectorAll('[data-toggle-plat-camp]').forEach(btn => {
        const cid = btn.getAttribute('data-toggle-plat-camp');
        const tr = btn.closest('tr');
        const pc = platList.find(x => String(x.id) === String(cid));
        if (!tr || !pc || tr.dataset.splitDone) return;
        tr.dataset.splitDone = '1';
        const pm = getPlatCampMeta(pc);
        const sp = calcSplit(pc.discountPct, pm.sargaSharePct, 100);
        const td = tr.children[2];
        if (td) {
          const note = document.createElement('div');
          note.style.cssText = 'font-size:11px;color:var(--sub);margin-top:4px;';
          note.innerHTML = '<b>Sarga %' + pm.sargaSharePct + ' / Dükkan %' + pm.storeSharePct + '</b> (100 m.\'de: ' + ctx.fmt(sp.sargaAmt) + ' / ' + ctx.fmt(sp.storeAmt) + ')';
          td.appendChild(note);
        }
      });
    }
  }

  /* -------------------------------------------------------------------------
   * 6. İPTAL MODALI — DÜKKAN İPTAL ÜCRETİ UYARISI (pricing.storeCancelFee)
   * ------------------------------------------------------------------------- */
  function enhanceCancelModal() {
    const ctx = getCtx();
    const modal = document.getElementById('cancelModal');
    if (!ctx || !modal) return;
    const pr = getCfg('pricing', {}) || {};
    const fee = Math.max(0, Number(pr.storeCancelFee || 0));
    let warnEl = document.getElementById('sargaStoreCancelFeeWarn');
    if (fee > 0) {
      if (!warnEl) {
        warnEl = document.createElement('div');
        warnEl.id = 'sargaStoreCancelFeeWarn';
        warnEl.style.cssText = 'margin-top:9px;padding:8px 10px;border-radius:9px;background:rgba(220,38,38,.10);border:1px solid rgba(220,38,38,.32);color:#b91c1c;font-size:11.5px;font-weight:700;';
        const btn = document.getElementById('confirmCancelBtn');
        if (btn) btn.parentNode.insertBefore(warnEl, btn);
      }
      warnEl.textContent = 'Bilgi: İşletme kaynaklı iptallerde ' + ctx.fmt(fee) + ' iptal hizmet bedeli hakedişinize yansıtılır.';
    } else if (warnEl) {
      warnEl.remove();
    }
  }

/* -------------------------------------------------------------------------
   * 6.5. ADMIN <-> DÜKKAN CANLI SOHBET (live_chats Çift Yönlü Senkron)
   * ------------------------------------------------------------------------- */
  function renderLiveChatWidget() {
    const ctx = getCtx();
    if (!ctx || !ctx.state.session) return;
    const chatCfg = getCfg('chat_cfg', { store: true, courier: true, customer: false }) || {};
    if (chatCfg.store === false) {
      const oldBtn = document.getElementById('sargaLiveChatFab');
      const oldBox = document.getElementById('sargaLiveChatBox');
      if (oldBtn) oldBtn.remove();
      if (oldBox) oldBox.remove();
      return;
    }

    const id = ctx.sid();
    const chats = Array.isArray(getCfg('live_chats', [])) ? getCfg('live_chats', []) : [];
    const myChat = chats.find(c => c && (c.storeId === id || c.targetId === id) && c.role === 'store');
    const msgs = (myChat && Array.isArray(myChat.msgs)) ? myChat.msgs : [];
    const lastAdminMsg = [...msgs].reverse().find(m => m.from === 'me');
    const seenTs = Number(localStorage.getItem('sm_chat_seen_' + id) || 0);
    const hasUnread = !!(lastAdminMsg && Number(lastAdminMsg.ts || 0) > seenTs);

    let fab = document.getElementById('sargaLiveChatFab');
    if (!fab) {
      fab = document.createElement('button');
      fab.id = 'sargaLiveChatFab';
      fab.type = 'button';
      fab.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:130;height:42px;padding:0 15px;border-radius:999px;border:none;background:var(--grad);color:#fff;font-size:12.5px;font-weight:800;cursor:pointer;box-shadow:0 10px 26px rgba(15,118,110,.32);display:inline-flex;align-items:center;gap:7px;';
      document.body.appendChild(fab);
      fab.addEventListener('click', () => {
        const box = document.getElementById('sargaLiveChatBox');
        if (!box) return;
        const open = box.style.display !== 'flex';
        box.style.display = open ? 'flex' : 'none';
        if (open) {
          localStorage.setItem('sm_chat_seen_' + id, String(Date.now()));
          renderLiveChatWidget();
        }
      });
    }
    fab.innerHTML = '<span>Merkez Sohbet</span>' + (hasUnread ? '<span style="background:#ef4444;color:#fff;border-radius:999px;padding:1px 6px;font-size:10px;">Yeni</span>' : '');

    let box = document.getElementById('sargaLiveChatBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'sargaLiveChatBox';
      box.style.cssText = 'position:fixed;right:20px;bottom:70px;z-index:131;width:330px;max-width:calc(100vw - 28px);height:410px;background:var(--card,#fff);border:1px solid var(--border-hi);border-radius:16px;box-shadow:0 18px 44px rgba(15,23,42,.24);display:none;flex-direction:column;overflow:hidden;';
      document.body.appendChild(box);
    }

    const bodyHtml = msgs.length
      ? msgs.map(m => {
          const isStore = m.from === 'them';
          return '<div style="align-self:' + (isStore ? 'flex-end' : 'flex-start') + ';max-width:84%;padding:8px 11px;border-radius:11px;font-size:12.5px;line-height:1.45;background:' + (isStore ? 'var(--accent,#059669);color:#fff' : 'var(--surface,#f1f5f9);color:var(--ink,#0f172a)') + ';">' +
            ctx.esc(m.text) +
            '<div style="font-size:9.5px;opacity:.72;margin-top:3px;">' + (m.ts ? new Date(m.ts).toLocaleTimeString('tr-TR', { hour:'2-digit', minute:'2-digit' }) : '') + '</div>' +
          '</div>';
        }).join('')
      : '<div style="text-align:center;color:var(--sub);font-size:12px;margin:auto;">Sarga Merkez ile canlı sohbet başlatmak için aşağıdan yazabilirsiniz.</div>';

    box.innerHTML =
      '<div style="padding:11px 13px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;background:var(--surface);">' +
        '<div><b style="font-size:13px;">Sarga Merkez Canlı Sohbet</b><div style="font-size:11px;color:var(--sub);">Anlık destek ve çözüm hattı</div></div>' +
        '<button type="button" id="sargaChatCloseBtn" class="modal-close" style="width:26px;height:26px;font-size:11px;">✕</button>' +
      '</div>' +
      '<div id="sargaChatMsgs" style="flex:1;overflow-y:auto;padding:11px;display:flex;flex-direction:column;gap:7px;">' + bodyHtml + '</div>' +
      '<form id="sargaChatForm" style="padding:9px;border-top:1px solid var(--border);display:flex;gap:6px;background:var(--card);">' +
        '<input id="sargaChatInp" class="search-inp" style="flex:1;min-width:0;height:34px;" placeholder="Mesajınızı yazın..." autocomplete="off" />' +
        '<button type="submit" class="pill-btn primary" style="height:34px;">Gönder</button>' +
      '</form>';

    const msgBox = document.getElementById('sargaChatMsgs');
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;

    document.getElementById('sargaChatCloseBtn')?.addEventListener('click', () => { box.style.display = 'none'; });
    document.getElementById('sargaChatForm')?.addEventListener('submit', async ev => {
      ev.preventDefault();
      const inp = document.getElementById('sargaChatInp');
      const txt = (inp?.value || '').trim();
      if (!txt) return;
      const list = Array.isArray(getCfg('live_chats', [])) ? [...getCfg('live_chats', [])] : [];
      let rec = list.find(c => c && (c.storeId === id || c.targetId === id) && c.role === 'store');
      const storeName = (ctx.currentStore() && ctx.currentStore().name) || id;
      if (!rec) {
        rec = { id: 'ch_' + Date.now(), who: storeName + ' (Dükkan)', role: 'store', storeId: id, targetId: id, unread: 0, msgs: [] };
        list.unshift(rec);
      }
      rec.msgs = Array.isArray(rec.msgs) ? rec.msgs : [];
      rec.msgs.push({ from: 'them', text: txt, ts: Date.now() });
      rec.unread = Number(rec.unread || 0) + 1;
      localStorage.setItem('sm_chat_seen_' + id, String(Date.now()));
      if (inp) inp.value = '';
      await publishCfg('live_chats', list);
      renderLiveChatWidget();
    });
  }
  /* -------------------------------------------------------------------------
   * 7. DIŞARIYA AÇILAN YARDIMCILAR + YAŞAM DÖNGÜSÜ
   * ------------------------------------------------------------------------- */
  global.SARGA_DUKAN_SYNC = {
    getPromoPolicy,
    getCouponMeta,
    getPlatCampMeta,
    calcSplit,
    publishCfg,
    getCfg,
    afterRender() {
      handleRemoteCommand();
      ensureOverlays();
      enhanceCouponDrawer();
      enhanceCouponsTab();
      enhanceCancelModal();
      renderLiveChatWidget();
    },
    onCouponCreated(c, reqSargaPct) {
      const ctx = getCtx();
      if (!ctx || !c) return null;
      const pol = getPromoPolicy();
      const sp = Math.max(0, Math.min(Number(pol.maxStoreReqSargaPct ?? 50), Number(reqSargaPct || 0)));
      const needsAdmin = sp > 0 || !pol.autoApproveZeroSarga;
      const approvalStatus = needsAdmin ? 'pending_admin' : 'approved';
      const metaMap = { ...(getCfg('coupon_meta', {}) || {}) };
      const rec = { sargaSharePct: sp, storeSharePct: 100 - sp, approvalStatus, createdBy: 'store', updatedAt: Date.now() };
      metaMap[String(c.id)] = rec;
      if (c.code) metaMap[String(c.code).toUpperCase()] = rec;
      publishCfg('coupon_meta', metaMap);
      return { sargaSharePct: sp, storeSharePct: 100 - sp, approvalStatus, active: !needsAdmin };
    }
  };

  window.addEventListener('sarga:config-updated', () => {
    const ctx = getCtx();
    if (ctx && typeof ctx.render === 'function') ctx.render();
  });

  setTimeout(sendStoreHeartbeat, 4000);
  setInterval(sendStoreHeartbeat, 90000);
})(window);
