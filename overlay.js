'use strict';

(() => {
  const hudRoot = document.getElementById('hudRoot');
  const hudCard = document.getElementById('hudCard');
  const hudIndicator = document.getElementById('hudIndicator');
  const hudGameName = document.getElementById('hudGameName');
  const hudGameTrack = document.getElementById('hudGameTrack');
  const hudGameCopyA = document.getElementById('hudGameCopyA');
  const hudTime = document.getElementById('hudTime');
  const hudStatusBadge = document.getElementById('hudStatusBadge');
  const hudLockBtn = document.getElementById('hudLockBtn');

  let currentConfig = typeof normalizeOverlaySettings === 'function'
    ? normalizeOverlaySettings({})
    : {
        scale: 1,
        opacity: 0.9,
        bgOpacity: 0.7,
        textColor: '#ffffff',
        runningColor: '#00ffa3',
        pausedColor: '#ffaa00',
        fontFamily: 'Orbitron',
        hudStyle: 'classic',
        showStatusText: true,
        showGameName: true
      };

  let currentState = {
    status: 'idle',
    pauseReason: null,
    gameName: '',
    timeText: '00:00:00',
    lang: 'tr'
  };

  let isEditMode = false;
  let lastReportedW = 0;
  let lastReportedH = 0;
  let lastMarqueeKey = '';

  function resolveFontStack(fontFamily) {
    switch (fontFamily) {
      case 'Orbitron':
        return "'Orbitron', monospace";
      case 'Chakra Petch':
        return "'Chakra Petch', sans-serif";
      case 'Rajdhani':
        return "'Rajdhani', sans-serif";
      case 'Inter':
        return "'Inter', sans-serif";
      case 'Consolas':
        return "'Consolas', 'Courier New', monospace";
      case 'Segoe UI':
        return "'Segoe UI', sans-serif";
      default:
        return "'Orbitron', monospace";
    }
  }

  function getStatusLabel(status, pauseReason, lang) {
    const isTr = (lang || 'tr') === 'tr';
    if (status === 'running') {
      return isTr ? 'DEVAM' : 'LIVE';
    }
    if (status === 'paused') {
      if (pauseReason === 'afk') return 'AFK';
      if (pauseReason === 'alttab') return 'ALT-TAB';
      return isTr ? 'DURAKLATILDI' : 'PAUSED';
    }
    return isTr ? 'DURDU' : 'STOPPED';
  }

  function getIndicatorSvg(status, hudStyle) {
    if (hudStyle === 'orbital') {
      if (status === 'running') {
        return '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true">' +
          '<circle cx="18" cy="18" r="14.5" stroke="currentColor" stroke-opacity="0.2" stroke-width="1.2"/>' +
          '<ellipse cx="18" cy="18" rx="10.2" ry="5.2" transform="rotate(-32 18 18)" stroke="currentColor" stroke-opacity="0.48" stroke-width="1"/>' +
          '<g class="hud-orbit-spin">' +
            '<path d="M 5.44 25.25 A 14.5 14.5 0 1 1 30.56 25.25" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
            '<circle cx="30.56" cy="25.25" r="2.1" fill="currentColor"/>' +
          '</g>' +
          '<circle cx="18" cy="18" r="5.5" fill="currentColor" fill-opacity="0.18"/>' +
          '<circle class="hud-dot-core" cx="18" cy="18" r="2.8" fill="currentColor"/>' +
          '</svg>';
      }
      if (status === 'paused') {
        return '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true">' +
          '<circle cx="18" cy="18" r="14.5" stroke="currentColor" stroke-opacity="0.34" stroke-width="1.4" stroke-dasharray="4 3"/>' +
          '<rect x="13" y="12" width="3.4" height="12" rx="1.2" fill="currentColor"/>' +
          '<rect x="19.6" y="12" width="3.4" height="12" rx="1.2" fill="currentColor"/>' +
          '</svg>';
      }
      return '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true">' +
        '<circle cx="18" cy="18" r="14.5" stroke="currentColor" stroke-opacity="0.28" stroke-width="1.2"/>' +
        '<rect x="13.5" y="13.5" width="9" height="9" rx="1.8" fill="currentColor"/>' +
        '</svg>';
    }
    if (hudStyle === 'motorsport') {
      if (status === 'running') {
        return '<svg viewBox="0 0 10 10" aria-hidden="true"><polygon points="1,0.5 9,5 1,9.5" fill="currentColor"/></svg>';
      }
      if (status === 'paused') {
        return '<svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1" y="0.5" width="2.8" height="9" fill="currentColor"/><rect x="6.2" y="0.5" width="2.8" height="9" fill="currentColor"/></svg>';
      }
      return '<svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1.5" y="1.5" width="7" height="7" fill="currentColor"/></svg>';
    }
    if (hudStyle === 'editorial') {
      if (status === 'running') {
        return '<svg viewBox="0 0 10 10" aria-hidden="true"><rect x="2" y="2" width="6" height="6" fill="currentColor"/></svg>';
      }
      return '<svg viewBox="0 0 10 10" fill="none" aria-hidden="true"><rect x="2" y="2" width="6" height="6" stroke="currentColor" stroke-width="1.5"/></svg>';
    }
    if (hudStyle === 'tactical') {
      if (status === 'running') {
        return '<svg viewBox="0 0 16 16" aria-hidden="true"><polygon points="4,2.5 13.5,8 4,13.5" fill="currentColor"/></svg>';
      }
      if (status === 'paused') {
        return '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2.5" width="3.6" height="11" rx="0.6" fill="currentColor"/><rect x="9.4" y="2.5" width="3.6" height="11" rx="0.6" fill="currentColor"/></svg>';
      }
      return '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" rx="0.8" fill="currentColor"/></svg>';
    }
    if (hudStyle === 'broadcast' && status === 'running') {
      return '<svg viewBox="0 0 24 14" fill="none" aria-hidden="true">' +
        '<circle class="hud-dot-core" cx="4" cy="7" r="3" fill="currentColor"/>' +
        '<path d="M9.5 7h2.8l1.7-4.5 2.4 9 1.8-4.5H22" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>';
    }
    if (status === 'running') {
      return '<svg viewBox="0 0 16 16" aria-hidden="true">' +
        '<circle cx="8" cy="8" r="6.5" fill="currentColor" opacity="0.22"></circle>' +
        '<circle class="hud-dot-core" cx="8" cy="8" r="4" fill="currentColor"></circle>' +
        '</svg>';
    }
    if (status === 'paused') {
      return '<svg viewBox="0 0 16 16" aria-hidden="true">' +
        '<rect x="3" y="2.5" width="3.6" height="11" rx="1.1" fill="currentColor"></rect>' +
        '<rect x="9.4" y="2.5" width="3.6" height="11" rx="1.1" fill="currentColor"></rect>' +
        '</svg>';
    }
    return '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<rect x="3.5" y="3.5" width="9" height="9" rx="1.6" fill="currentColor"></rect>' +
      '</svg>';
  }

  function reportMeasuredSize() {
    if (!hudRoot || !window.overlayAPI?.reportSize) return;
    const rect = hudRoot.getBoundingClientRect();
    const w = Math.ceil(rect.width);
    const h = Math.ceil(rect.height);
    if (w <= 0 || h <= 0) return;
    if (Math.abs(w - lastReportedW) >= 2 || Math.abs(h - lastReportedH) >= 2) {
      lastReportedW = w;
      lastReportedH = h;
      window.overlayAPI.reportSize(w, h);
    }
  }

  function updateGameNameMarquee(forceRecalc = false) {
    if (!hudGameName || !hudGameTrack || !hudGameCopyA || hudGameName.classList.contains('hidden')) {
      if (hudGameName) {
        hudGameName.classList.remove('is-marquee');
        hudGameTrack?.style.removeProperty('--marquee-distance');
        hudGameTrack?.style.removeProperty('--marquee-duration');
      }
      lastMarqueeKey = '';
      return;
    }

    const key = [
      hudGameCopyA.textContent || '',
      currentConfig.scale,
      currentConfig.fontFamily,
      currentConfig.hudStyle,
      currentConfig.showStatusText,
      isEditMode,
      hudStatusBadge.textContent || '',
      (hudTime.textContent || '').length
    ].join('|');

    if (!forceRecalc && key === lastMarqueeKey) return;
    lastMarqueeKey = key;

    hudGameName.classList.remove('is-marquee');
    hudGameTrack.style.removeProperty('--marquee-distance');
    hudGameTrack.style.removeProperty('--marquee-duration');

    const containerWidth = hudGameName.clientWidth;
    const textWidth = hudGameCopyA.getBoundingClientRect().width;
    const overflow = textWidth - containerWidth;
    if (containerWidth > 0 && overflow > 2) {
      const shift = Math.ceil(overflow + 2);
      const scrollSec = Math.max(1.2, Math.min(3.2, overflow / 55));
      const totalDuration = Math.max(7.0, Math.min(13.0, scrollSec / 0.17));
      hudGameTrack.style.setProperty('--marquee-distance', `-${shift}px`);
      hudGameTrack.style.setProperty('--marquee-duration', `${totalDuration.toFixed(2)}s`);
      hudGameName.classList.add('is-marquee');
    }
  }

  function scheduleMeasure(forceMarquee = false) {
    requestAnimationFrame(() => {
      updateGameNameMarquee(forceMarquee);
      reportMeasuredSize();
    });
  }

  function render() {
    const cfg = currentConfig;
    const st = currentState;
    const status = st.status === 'running' || st.status === 'paused' ? st.status : 'idle';

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--hud-scale', String(cfg.scale));
    rootStyle.setProperty('--hud-opacity', String(cfg.opacity));
    rootStyle.setProperty('--hud-bg-opacity', String(cfg.bgOpacity));
    rootStyle.setProperty('--hud-text-color', cfg.textColor);
    rootStyle.setProperty('--hud-running-color', cfg.runningColor);
    rootStyle.setProperty('--hud-paused-color', cfg.pausedColor);
    rootStyle.setProperty('--hud-font', resolveFontStack(cfg.fontFamily));

    const hudStyle = cfg.hudStyle || 'classic';
    hudCard.dataset.hudStyle = hudStyle;
    hudCard.classList.remove('status-running', 'status-paused', 'status-idle');
    hudCard.classList.add(`status-${status}`);
    hudCard.classList.toggle('is-frameless', cfg.bgOpacity <= 0.05 && !isEditMode);
    hudCard.classList.toggle('is-edit-mode', isEditMode);

    hudIndicator.innerHTML = getIndicatorSvg(status, hudStyle);
    hudTime.textContent = st.timeText || '00:00:00';

    if (cfg.showStatusText) {
      hudStatusBadge.textContent = getStatusLabel(status, st.pauseReason, st.lang);
      hudStatusBadge.classList.remove('hidden');
    } else {
      hudStatusBadge.classList.add('hidden');
    }

    const cleanGameName = (st.gameName || '').trim();
    if (cfg.showGameName && cleanGameName) {
      if (hudGameCopyA && hudGameCopyA.textContent !== cleanGameName) {
        hudGameCopyA.textContent = cleanGameName;
      }
      hudGameName.classList.remove('hidden');
    } else {
      hudGameName.classList.add('hidden');
    }

    hudLockBtn.classList.toggle('hidden', !isEditMode);
    hudLockBtn.title = (st.lang || 'tr') === 'tr' ? 'Konumu Kilitle' : 'Lock Position';

    scheduleMeasure();
  }

  // Pointer drag support when in edit mode
  let isDragging = false;
  let dragPointerId = null;

  hudCard.addEventListener('pointerdown', (e) => {
    if (!isEditMode || e.button !== 0) return;
    if (e.target === hudLockBtn || hudLockBtn.contains(e.target)) return;
    isDragging = true;
    dragPointerId = e.pointerId;
    try {
      hudCard.setPointerCapture(e.pointerId);
    } catch {}
    window.overlayAPI?.dragStart();
    e.preventDefault();
  });

  hudCard.addEventListener('pointermove', (e) => {
    if (!isDragging || e.pointerId !== dragPointerId) return;
    window.overlayAPI?.dragMove();
  });

  function stopDrag(e) {
    if (!isDragging) return;
    if (e && dragPointerId !== null && e.pointerId !== dragPointerId) return;
    isDragging = false;
    try {
      if (dragPointerId !== null) hudCard.releasePointerCapture(dragPointerId);
    } catch {}
    dragPointerId = null;
    window.overlayAPI?.dragEnd();
  }

  hudCard.addEventListener('pointerup', stopDrag);
  hudCard.addEventListener('pointercancel', stopDrag);

  hudLockBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    window.overlayAPI?.finishEditMode();
  });

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      reportMeasuredSize();
    });
    observer.observe(hudRoot);
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      scheduleMeasure(true);
    });
  }

  if (window.overlayAPI) {
    window.overlayAPI.onConfig((cfg) => {
      currentConfig = typeof normalizeOverlaySettings === 'function'
        ? normalizeOverlaySettings(cfg)
        : { ...currentConfig, ...cfg };
      render();
    });

    window.overlayAPI.onState((st) => {
      if (st && typeof st === 'object') {
        currentState = { ...currentState, ...st };
        render();
      }
    });

    window.overlayAPI.onEditMode((enabled) => {
      isEditMode = !!enabled;
      if (!isEditMode && isDragging) {
        stopDrag();
      }
      render();
    });
  }

  render();
})();
