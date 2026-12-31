// Sarga Release Pack (2026-12-30)
/* ============================================================================
 * SARGA DÜKKAN — İŞ MANTIĞI SENKRONİZASYON MODÜLÜ v2.0 (sarga-dukan-sync.js)
 * Sorumluluklar:
 *  - Zorunlu komisyon oranı onay penceresi (comm_approvals)
 *  - Kupon maliyet paylaşımı UI & Admin teklif onayı (promo_policy, coupon_meta)
 *  - Platform kampanyası maliyet dağılımı (plat_camp_meta)
 *  - İşletme iptal bedeli uyarısı (pricing.storeCancelFee)
 * Not: Heartbeat, uzaktan komut, bakım/askı kilidi ve duyuru şeritleri
 *      tek kaynak olarak sarga-bridge.js tarafından; canlı sohbet ise
 *      sarga-panel-chat.js tarafından yönetilir (çakışma yok).
 * ============================================================================ */
(function (global) {
  'use strict';

  const BRIDGE_CACHE_KEY = 'sarga_bridge_cfg_cache_v3';

  const getCtx = () => global.__DUKAN || null;

  function getCfg(key, fb) {
    try {
      if (global.SARGA_BRIDGE && typeof global.SARGA_BRIDGE.getConfig === 'function') {
        const v = global.SARGA_BRIDGE.getConfig(key);
        if (v !== undefined && v !== null) return v;
      }
      const cacheRaw = localStorage.getItem(BRIDGE_CACHE_KEY);
      if (cacheRaw) {
        const parsed = JSON.parse(cacheRaw);
        if (parsed && parsed[key] !== undefined && parsed[key] !== null) return parsed[key];
      }
    } catch {}
    return fb;
  }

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
    return null;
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
   * 1. ZORUNLU KOMİSYON ORANI ONAYI (comm_approvals)
   * ------------------------------------------------------------------------- */
  function ensureCommissionApprovalModal() {
    const ctx = getCtx();
    if (!ctx || !ctx.state.session) return;
    const id = ctx.sid();
    if (!id) return;

    let commEl = document.getElementById('sargaCommApproveOverlay');
    const commMap = getCfg('comm_approvals', {}) || {};
    const pendComm = commMap[id];

    if (pendComm && pendComm.status === 'pending') {
      const oldRate = Number(pendComm.oldRate || 0);
      const newRate = Number(pendComm.newRate || 0);
      if (!commEl) {
        commEl = document.createElement('div');
        commEl.id = 'sargaCommApproveOverlay';
        commEl.style.cssText = 'position:fixed;inset:0;z-index:9996;background:rgba(15,23,42,.82);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:20px;';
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
              '<div style="font-size:22px;font-weight:800;">%' + oldRate + '</div>' +
            '</div>' +
            '<div style="padding:12px;border-radius:12px;background:rgba(16,185,129,.1);border:1.5px solid #10b981;text-align:center;">' +
              '<div style="font-size:11px;color:#047857;font-weight:700;">Yeni Oran</div>' +
              '<div style="font-size:22px;font-weight:800;color:#047857;">%' + newRate + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="padding:10px 12px;border-radius:10px;background:var(--surface);font-size:12px;color:var(--ink2);line-height:1.45;margin-bottom:14px;">' +
            '<b>Güvence:</b> Onayladığınız yeni oran yalnızca <b>bu andan sonraki yeni siparişlerde</b> geçerli olur. Geçmiş ve teslim edilmiş siparişleriniz kesinlikle etkilenmez.' +
            (pendComm.reason ? '<div style="margin-top:4px;color:var(--sub);">Gerekçe: ' + ctx.esc(pendComm.reason) + '</div>' : '') +
          '</div>' +
          '<button type="button" class="btn-primary" id="sargaAcceptCommBtn" style="margin-top:0;">Yeni Oranı (%' + newRate + ') Okudum &amp; Onaylıyorum</button>' +
        '</div>';

      const btn = document.getElementById('sargaAcceptCommBtn');
      if (btn) {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          const now = Date.now();
          const freshMap = { ...(getCfg('comm_approvals', {}) || {}) };
          freshMap[id] = { ...pendComm, status: 'approved', approvedAt: now, effectiveFrom: now };
          await publishCfg('comm_approvals', freshMap);
          await ctx.saveStoreFields({ commissionRate: newRate });
          if (ctx.sb && navigator.onLine) {
            await ctx.sb.from('stores').update({ commission_rate: newRate }).eq('id', id).catch(() => {});
          }
          if (commEl) commEl.remove();
          ctx.toast('Yeni komisyon oranı (%' + newRate + ') onaylandı.');
          ctx.render();
        }, { once: true });
      }
      if (global.SARGA_DUKAN_I18N) global.SARGA_DUKAN_I18N.tree(commEl, ctx.state.lang);
    } else if (commEl) {
      commEl.remove();
    }
  }

  /* -------------------------------------------------------------------------
   * 2. KUPON ÇEKMECESİ — ŞEFFAF MALİYET PAYLAŞIMI (SARGA DESTEK TALEBİ)
   * ------------------------------------------------------------------------- */
  function enhanceCouponDrawer() {
    const ctx = getCtx();
    const form = document.getElementById('couponDrawerForm');
    if (!ctx || !form) return;
    const pol = getPromoPolicy();
    const maxSarga = Math.max(0, Math.min(100, Number(pol.maxStoreReqSargaPct ?? 50)));

    let wrap = document.getElementById('cdPromoSplitWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'cdPromoSplitWrap';
      wrap.style.cssText = 'margin-top:11px;padding:11px 12px;border-radius:11px;background:var(--surface);border:1px solid var(--border);';
      const subBtn = form.querySelector('button[type="submit"]');
      form.insertBefore(wrap, subBtn);
    }

    const curVal = document.getElementById('cdSargaShareInp') ? Number(document.getElementById('cdSargaShareInp').value || 0) : 0;
    if (!wrap.dataset.built) {
      wrap.dataset.built = '1';
      wrap.innerHTML =
        '<div class="form-2" style="gap:9px;">' +
          '<div class="field" style="margin-top:0;"><label id="cdSargaShareLbl">Sarga Destek Payı Talebi (% — Maks. %' + maxSarga + ')</label>' +
            '<input id="cdSargaShareInp" type="number" min="0" max="' + maxSarga + '" step="5" value="' + Math.min(maxSarga, curVal) + '" /></div>' +
          '<div class="field" style="margin-top:0;"><label>Dükkan Payı (Otomatik)</label>' +
            '<div id="cdStoreShareLbl" style="height:38px;display:flex;align-items:center;padding:0 11px;border-radius:8px;background:var(--card);border:1px solid var(--border);font-weight:800;">%100</div></div>' +
        '</div>' +
        '<div id="cdSplitPreview" style="margin-top:8px;font-size:12px;color:var(--ink2);line-height:1.45;"></div>';

      const upd = () => {
        const curPol = getPromoPolicy();
        const curMax = Math.max(0, Math.min(100, Number(curPol.maxStoreReqSargaPct ?? 50)));
        const pct = Math.max(1, Math.min(90, Number(document.getElementById('cdCpPct')?.value || 15)));
        const spInp = document.getElementById('cdSargaShareInp');
        if (spInp) {
          spInp.max = String(curMax);
          if (Number(spInp.value) > curMax) spInp.value = String(curMax);
          if (Number(spInp.value) < 0) spInp.value = '0';
        }
        const lblMax = document.getElementById('cdSargaShareLbl');
        if (lblMax) lblMax.textContent = 'Sarga Destek Payı Talebi (% — Maks. %' + curMax + ')';
        const reqS = Math.max(0, Math.min(curMax, Number(spInp?.value || 0)));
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
   * 3. KUPONLAR & PLATFORM KAMPANYALARI — TEKLİF ONAYI + PAYLAŞIM NOTU
   * ------------------------------------------------------------------------- */
  function enhanceCouponsTab() {
    const ctx = getCtx();
    if (!ctx || !ctx.state.session || ctx.state.tab !== 'coupons') return;
    const main = document.querySelector('.content-wrap');
    if (!main) return;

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
          cp.active = isApp;
          cp.approvalStatus = nextSt;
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
   * 4. İPTAL MODALI — DÜKKAN İPTAL ÜCRETİ UYARISI (pricing.storeCancelFee)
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
   * 5. DIŞARIYA AÇILAN YARDIMCILAR + YAŞAM DÖNGÜSÜ
   * ------------------------------------------------------------------------- */
  global.SARGA_DUKAN_SYNC = {
    version: '2.0',
    getPromoPolicy,
    getCouponMeta,
    getPlatCampMeta,
    calcSplit,
    publishCfg,
    getCfg,
    afterRender() {
      ensureCommissionApprovalModal();
      enhanceCouponDrawer();
      enhanceCouponsTab();
      enhanceCancelModal();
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

  window.addEventListener('sarga:config-updated', ev => {
    const k = ev && ev.detail && ev.detail.key;
    if (!k || ['comm_approvals', 'promo_policy', 'coupon_meta', 'plat_camp_meta', 'pricing'].includes(k)) {
      const ctx = getCtx();
      if (ctx && typeof ctx.render === 'function') ctx.render();
    }
  });
})(window);