'use strict';

// ─── Tray Icon & Status Sync ──────────────────────────────────────────────────
const trayIconCache = {};
let baseTrayLogoImg = null;
let trayMenuIconsCache = null;
let lastSentTrayIconStatus = null;
let sentMenuIconsToMain = false;

if (typeof Image !== 'undefined') {
  baseTrayLogoImg = new Image();
  baseTrayLogoImg.onload = () => {
    lastSentTrayIconStatus = null;
    syncTrayStatus();
  };
  baseTrayLogoImg.src = 'icon.png';
}

function buildTrayStatusIconDataUrl(status) {
  if (trayIconCache[status]) return trayIconCache[status];
  if (!baseTrayLogoImg || !baseTrayLogoImg.complete || !baseTrayLogoImg.naturalWidth || typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(baseTrayLogoImg, 0, 0, 32, 32);

  if (status === 'running' || status === 'paused') {
    const cx = 23;
    const cy = 23;
    const r = 8.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#0d1117';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = status === 'running' ? '#00ffa3' : '#ffaa00';
    ctx.fill();

    ctx.fillStyle = '#0d1117';
    if (status === 'running') {
      ctx.beginPath();
      ctx.moveTo(cx - 2.4, cy - 4.2);
      ctx.lineTo(cx + 4.4, cy);
      ctx.lineTo(cx - 2.4, cy + 4.2);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(cx - 3.6, cy - 4, 2.5, 8);
      ctx.fillRect(cx + 1.1, cy - 4, 2.5, 8);
    }
  }

  const url = canvas.toDataURL('image/png');
  trayIconCache[status] = url;
  return url;
}

function renderSvgToMenuPng(svgStr) {
  return new Promise(resolve => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return resolve(null);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, 16, 16);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
  });
}

async function ensureTrayMenuIcons() {
  if (trayMenuIconsCache) return trayMenuIconsCache;
  const svgs = {
    running: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="#00ffa3"><polygon points="6,4 20,12 6,20"/></svg>',
    paused: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="#ffaa00"><rect x="6" y="4" width="4.5" height="16" rx="1"/><rect x="13.5" y="4" width="4.5" height="16" rx="1"/></svg>',
    open: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#c9d1d9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 15l6-6"/><path d="M10 9h5v5"/></svg>',
    exit: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ff5e6c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>'
  };
  const [running, paused, open, exit] = await Promise.all([
    renderSvgToMenuPng(svgs.running),
    renderSvgToMenuPng(svgs.paused),
    renderSvgToMenuPng(svgs.open),
    renderSvgToMenuPng(svgs.exit)
  ]);
  trayMenuIconsCache = { running, paused, open, exit };
  sentMenuIconsToMain = false;
  syncTrayStatus();
  return trayMenuIconsCache;
}

if (isElectron && typeof window !== 'undefined') {
  ensureTrayMenuIcons();
}

let lastOverlayStateKey = '';

function formatOverlayGameTitle(g) {
  if (!g || !g.name) return '';
  const activeDlc = (g.activeDlcId && Array.isArray(g.dlcs))
    ? g.dlcs.find(d => d.id === g.activeDlcId)
    : null;
  if (activeDlc && activeDlc.name) {
    if (activeDlc.name.toLowerCase().includes(g.name.toLowerCase())) {
      return activeDlc.name;
    }
    return `${g.name} • ${activeDlc.name}`;
  }
  return g.name;
}

function getOverlayDisplayDurationMs(g, mode) {
  const sessionMs = activeState ? activeState.runningMs : 0;
  if (mode === 'total') {
    if (!g) return sessionMs;
    const target = g.activeDlcId || null;
    if (typeof getDlcTotalMs === 'function') {
      return getDlcTotalMs(g, target);
    }
    return totalMs(g) + (activeGameId === g.id && activeState ? activeState.runningMs : 0);
  }
  return sessionMs;
}

if (typeof window !== 'undefined') {
  window.formatOverlayGameTitle = formatOverlayGameTitle;
  window.getOverlayDisplayDurationMs = getOverlayDisplayDurationMs;
}

function syncOverlayStatus() {
  if (!isElectron || !window.electronAPI?.updateOverlayState) return;
  let g = (activeState && activeGameId) ? gameById(activeGameId) : null;
  if (!g && typeof selectedId !== 'undefined' && selectedId) {
    g = gameById(selectedId);
  }
  let status = 'idle';
  let pauseReason = null;
  if (activeState && activeGameId) {
    if (activeState.isPaused || activeState.isAutoPaused) {
      status = 'paused';
      pauseReason = activeState.isPaused ? 'manual' : (activeState.autoPauseReason || 'afk');
    } else {
      status = 'running';
    }
  }
  const timerMode = (settings && settings.overlay && settings.overlay.timerMode) || 'session';
  const gameName = formatOverlayGameTitle(g);
  const timeText = fmtShort(getOverlayDisplayDurationMs(g, timerMode));
  const lang = (settings && settings.lang) || 'tr';
  const stateKey = `${status}|${pauseReason || ''}|${gameName}|${timeText}|${lang}`;
  if (stateKey === lastOverlayStateKey) return;
  lastOverlayStateKey = stateKey;
  window.electronAPI.updateOverlayState({ status, pauseReason, gameName, timeText, lang });
}

function syncTrayStatus() {
  syncOverlayStatus();
  if (!isElectron || !window.electronAPI?.updateTray) return;
  const g = activeGameId ? gameById(activeGameId) : null;
  let status = 'idle';
  if (activeState && activeGameId) {
    status = (activeState.isPaused || activeState.isAutoPaused) ? 'paused' : 'running';
  }
  const payload = {
    status,
    gameName: g?.name || 'Game',
    timeText: activeState ? fmtShort(activeState.runningMs) : ''
  };
  if (status !== lastSentTrayIconStatus) {
    const iconDataUrl = buildTrayStatusIconDataUrl(status);
    if (iconDataUrl) {
      payload.iconDataUrl = iconDataUrl;
      lastSentTrayIconStatus = status;
    }
  }
  if (trayMenuIconsCache && !sentMenuIconsToMain) {
    payload.menuIcons = trayMenuIconsCache;
    sentMenuIconsToMain = true;
  }
  window.electronAPI.updateTray(payload);
}

// ─── Timer Engine ─────────────────────────────────────────────────────────────
function startTicking() {
  if(timerInterval) return;
  if (activeState && !activeState.lastTickTs) {
    activeState.lastTickTs = Date.now();
  }
  timerInterval = setInterval(()=>{
    if(activeState && !activeState.isPaused && !activeState.isAutoPaused) {
      const now = Date.now();
      const delta = now - (activeState.lastTickTs || now);
      if (delta > 0 && delta <= 10000) {
        activeState.runningMs += delta;
        activeState.lastActiveTs = new Date(now).toISOString();
      } else if (delta > 10000) {
        activeState.runningMs += 500;
        activeState.lastActiveTs = new Date((activeState.lastTickTs || now) + 500).toISOString();
        doAutoPause();
      }
      activeState.lastTickTs = now;
    }
    if(selectedId===activeGameId) renderTimer();
    renderSidebar();
    if (isElectron && activeGameId && activeState) {
      syncTrayStatus();
    }
    saveState();
  }, 500);
}
function stopTicking() { clearInterval(timerInterval); timerInterval=null; }

// ─── Inactivity bar ────────────────────────────────────────────────────────────
function clearInact() {
  $('inactWrap').classList.remove('on');
  $('inactBar').style.setProperty('--p', '100%');
}

function updateInact(show, pct, label) {
  if (selectedId !== activeGameId) {
    clearInact();
    return;
  }
  if (show) {
    $('inactWrap').classList.add('on');
    if (pct !== undefined) $('inactBar').style.setProperty('--p', pct + '%');
    if (label !== undefined) $('inactivityLabel').textContent = label;
  } else {
    clearInact();
  }
}

function doAutoPause(rollbackMs = 0, reason = null) {
  if (!activeState || activeState.isPaused || activeState.isAutoPaused) return;
  if (rollbackMs > 0 && activeState.runningMs > 0) {
    const deduct = Math.min(activeState.runningMs, Math.floor(rollbackMs));
    activeState.runningMs = Math.max(0, activeState.runningMs - deduct);
    const startMs = activeState.startTs ? new Date(activeState.startTs).getTime() : 0;
    const adjustedTs = Math.max(startMs, Date.now() - deduct);
    activeState.lastActiveTs = new Date(adjustedTs).toISOString();
  }
  activeState.isAutoPaused = true;
  activeState.autoPauseReason = reason;
  activeState.lastTickTs = null;
  clearInact(); renderControls(); renderTimer(); renderStatusPill(); renderSidebar();
  syncTrayStatus();
  saveState();
}

// ─── Window Status Handler ─────────────────────────────────────────────────
// İki bağımsız kural:
//  1) Oyun foreground + N saniye input yok  → AFK pause
//  2) Oyun alt-tab'da N saniye              → alt-tab pause (tolerans süresi geri düşülür)
function onWinStatus({ procName, idleMs }) {
  const fgNorm = (procName || '').toLowerCase();
  lastForegroundProcName = fgNorm;

  // Dual-path instant detection: if a tracked game is in the foreground and no session is active, start it immediately
  if (appInitialized && !activeState && fgNorm) {
    const matchedGame = games.find(x => x.exe && x.exe.toLowerCase().replace(/\.exe$/, '') === fgNorm);
    if (matchedGame) {
      const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
      startSession(matchedGame.id);
      if (activeState) activeState.detected = true;
      toast(dict.toast_game_opened.replace('NAME', matchedGame.name));
      return;
    }
  }

  if (!activeState || activeState.isPaused) return;

  const g = gameById(activeGameId);
  // Oyun henüz hiç açılmadıysa (tolerans süresindeyken) alt-tab/AFK kontrollerini yapma
  if (g && g.exe && !activeState.detected) {
    updateInact(false);
    return;
  }
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;

  // ─ Manual mode (EXE yok) ─────────────────────────────────────────────
  if (!g || !g.exe) {
    const th = settings.afkTimeout * 1000;
    if (!th) { updateInact(false); return; }
    if (idleMs >= th) {
      if (!activeState.isAutoPaused) { doAutoPause(0, 'afk'); toast(dict.toast_afk_paused); }
    } else {
      if (activeState.isAutoPaused) resumeSession();
      const pct = Math.max(0, 100 - (idleMs / th) * 100);
      updateInact(true, pct.toFixed(1), dict.inact_afk_tolerance);
    }
    return;
  }

  // ─ EXE mode ──────────────────────────────────────────────────────────
  const exeBase = g.exe.toLowerCase().replace(/\.exe$/, '');
  const gameFg  = procName === exeBase;

  // Manuel başlatılan session (detected=false): process eşleşmesi güvenilmez
  // olabilir (korsan/crack oyunlar vs.), sadece AFK kontrolü yap.
  // Otomatik algılanan session (detected=true): hem AFK hem alt-tab kontrolü yap.
  const isAutoSession = !!activeState.detected || (g && !!g.path);
  const altTabEnabled = settings.altTabEnabled !== undefined
    ? !!settings.altTabEnabled
    : (settings.altTabTimeout > 0);
  const altTh = Math.max(0, (Number(settings.altTabTimeout) || 0) * 1000);
  const afkTh = Math.max(0, (Number(settings.afkTimeout) || 0) * 1000);
  const isAfkNow = afkTh > 0 && idleMs >= afkTh;

  // Handle resuming from auto-pause, or early exit if still paused/AFK
  if (activeState.isAutoPaused) {
    if (gameFg && !isAfkNow) {
      lastGameFocusedMs = Date.now();
      runningMsAtLastFocus = activeState.runningMs;
      resumeSession();
      toast(dict.toast_returned_resumed);
    } else if ((!isAutoSession || !altTabEnabled) && !isAfkNow && activeState.autoPauseReason !== 'alttab') {
      resumeSession();
    } else {
      updateInact(false);
      return;
    }
  }

  if (gameFg) {
    // Oyun ön planda — alt-tab timer'ını ve referans süresini sıfırla
    lastGameFocusedMs = Date.now();
    runningMsAtLastFocus = activeState.runningMs;

    // Kural 1: Oyun içi AFK (input yoksa)
    if (isAfkNow) {
      doAutoPause(0, 'afk');
      toast(dict.toast_ingame_afk_paused);
    } else if (afkTh > 0) {
      const pct = Math.max(0, 100 - (idleMs / afkTh) * 100);
      updateInact(true, pct.toFixed(1), dict.inact_ingame_afk);
    } else {
      updateInact(false);
    }
  } else if (!isAutoSession || !altTabEnabled) {
    // Manuel session veya Alt-Tab duraklatması kapalı → arka planda sadece AFK kontrolü
    lastGameFocusedMs = Date.now();
    runningMsAtLastFocus = activeState.runningMs;
    if (isAfkNow) {
      doAutoPause(0, 'afk');
      toast(dict.toast_afk_paused);
    } else if (afkTh > 0) {
      const pct = Math.max(0, 100 - (idleMs / afkTh) * 100);
      updateInact(true, pct.toFixed(1), dict.inact_afk_tolerance);
    } else {
      updateInact(false);
    }
  } else {
    // Otomatik session + Alt-Tab duraklatması açık + oyun arka planda
    const outMs = Date.now() - lastGameFocusedMs;

    if (altTh === 0 || outMs >= altTh) {
      const addedWhileBg = Math.max(0, activeState.runningMs - runningMsAtLastFocus);
      const maxRollback = altTh + 1500;
      const rollbackMs = Math.min(addedWhileBg, outMs, maxRollback);
      doAutoPause(rollbackMs, 'alttab');
      toast(dict.toast_alttab_paused);
    } else if (isAfkNow) {
      doAutoPause(0, 'afk');
      toast(dict.toast_afk_paused);
    } else {
      const pct = Math.max(0, 100 - (outMs / altTh) * 100);
      updateInact(true, pct.toFixed(1), dict.inact_alttab_time);
    }
  }
}

if (isElectron) window.electronAPI.onWinStatus(onWinStatus);

async function checkAndFetchIcon(g) {
  if (!isElectron || !g || !g.exe || g.icon || g.iconAttempted) return;
  g.iconAttempted = true;
  try {
    const path = await window.electronAPI.findProcessPath(g.exe);
    if (path) {
      g.path = path;
      const iconDataUrl = await window.electronAPI.getFileIcon(path);
      if (iconDataUrl) {
        g.icon = iconDataUrl;
        saveGames();
        if (typeof syncGameCoverColor === 'function') {
          syncGameCoverColor(g.id);
        }
        renderSidebar();
        if (selectedId === g.id) {
          renderGameHeader();
        }
      } else {
        saveGames();
      }
    }
  } catch (e) {
    console.error('Failed to dynamically fetch icon for', g.name, e);
  }
}

// ─── Session Logic ────────────────────────────────────────────────────────────
function startSession(gameId) {
  if(activeState) return;
  const g = gameById(gameId); if(!g) return;
  let dlcTargetChanged = false;
  if (g.activeDlcId === undefined || g.activeDlcId === 'overall') {
    g.activeDlcId = null;
    dlcTargetChanged = true;
    saveGames();
  }
  activeGameId = gameId;
  activeState  = { startTs: new Date().toISOString(), lastActiveTs: new Date().toISOString(), runningMs:0, isPaused:false, isAutoPaused:false, autoPauseReason:null, lastTickTs: Date.now() };
  lastGameFocusedMs = Date.now();
  runningMsAtLastFocus = 0;
  startTicking();
  if (dlcTargetChanged && selectedId === gameId) renderDlcSection();
  renderControls(); renderTimer(); renderStatusPill(); renderGameHeader();
  renderSidebar(); saveState();
  syncTrayStatus();
  if (g.exe) {
    checkAndFetchIcon(g);
  }
}
function pauseSession() {
  if(!activeState||activeState.isPaused) return;
  activeState.isPaused=true; activeState.autoPauseReason=null; activeState.lastTickTs=null;
  clearInact(); renderControls(); renderTimer(); renderStatusPill();
  syncTrayStatus();
  saveState();
}
function resumeSession() {
  if(!activeState||(!activeState.isPaused&&!activeState.isAutoPaused)) return;
  activeState.isPaused=false; activeState.isAutoPaused=false; activeState.autoPauseReason=null; activeState.pausedByClose=false; activeState.lastTickTs=Date.now();
  activeState.lastActiveTs = new Date().toISOString();
  lastGameFocusedMs = Date.now();
  runningMsAtLastFocus = activeState.runningMs;
  renderControls(); renderTimer(); renderStatusPill();
  syncTrayStatus();
  saveState();
}
async function stopSession() {
  if(!activeState) return false;
  const g = gameById(activeGameId); if(!g) return false;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  
  const minDurationMs = getMinSessionDurationMs();
  const isTooShort = activeState.runningMs <= 0 || (minDurationMs > 0 && activeState.runningMs < minDurationMs);
  if (!isTooShort) {
    const endTs = (activeState.isPaused || activeState.isAutoPaused) && activeState.lastActiveTs
      ? activeState.lastActiveTs
      : new Date().toISOString();
    const startD = new Date(activeState.startTs);
    g.sessions.unshift({
      id: genId(), startTs: activeState.startTs, endTs: endTs,
      durationMs: activeState.runningMs, dateKey: toLocalDateKey(startD),
      dlcId: g.activeDlcId || null
    });
    saveGames();
  }
  
  activeState=null; activeGameId=null;
  stopTicking(); clearInact();
  await saveState();
  renderControls(); renderTimer(); renderStatusPill(); renderGameHeader();
  renderSessionList(); renderStats(); renderSidebar();
  if (typeof window.refreshStatsPageIfOpen === 'function') window.refreshStatsPageIfOpen();
  
  if (!isTooShort) {
    toast(dict.toast_session_saved);
  } else if (minDurationMs > 0) {
    const minLabel = fmtCompactDuration(minDurationMs);
    const tpl = dict.toast_session_too_short || (settings.lang === 'tr' ? "⚠️ Oturum minimum süreden (DURATION) kısa olduğu için kaydedilmedi" : "⚠️ Session shorter than minimum duration (DURATION) — not saved");
    toast(tpl.replace('DURATION', minLabel));
  }
  syncTrayStatus();
  return !isTooShort;
}

if (isElectron && window.electronAPI.onPowerEvent) {
  window.electronAPI.onPowerEvent(async (type) => {
    console.log('[PowerEvent] Received:', type);
    if (!activeState) return;
    
    if (type === 'shutdown' || type === 'quit') {
      await stopSession();
    } else if (type === 'suspend' || type === 'lock-screen') {
      doAutoPause();
    }
  });
}

window.addEventListener('beforeunload', () => {
  if (activeState && activeGameId) {
    if (settings.autoSaveOnClose) {
      stopSession();
    } else {
      pauseSession();
    }
  }
});
