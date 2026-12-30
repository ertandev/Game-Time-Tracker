'use strict';

// ─── EXE Process Monitor ──────────────────────────────────────────────────────
const IGNORED_CHILD_EXES = new Set([
  'conhost.exe', 'cmd.exe', 'powershell.exe', 'bash.exe', 'wsl.exe',
  'steam.exe', 'steamwebhelper.exe', 'goggalaxy.exe', 'epicgameslauncher.exe', 'galaxyclient.exe',
  'origin.exe', 'ea.exe', 'uplay.exe', 'connect.exe', 'lesta.exe', 'battlenet.exe',
  'crashreporter.exe', 'crashreportclient.exe', 'unitycrashhandler64.exe', 'unitycrashhandler32.exe', 'werfault.exe',
  'cefsharp.browsersubprocess.exe', 'chrome.exe', 'firefox.exe', 'msedge.exe',
  'epicwebhelper.exe', 'eadesktop.exe', 'eabackgroundservice.exe', 'ealink.exe',
  'gamedisplaywnd', 'gameoverlayui.exe', 'socialclubhelper.exe', 'rockstarservice.exe', 'rockstarerrorhandler.exe',
  'unins000.exe', 'uninstall.exe', 'setup.exe'
]);

const IGNORED_HELPER_PATTERN = /(crash|bugsplat|webhelper|cefsharp|cefprocess|webengine|anticheat|battleye|beservice|bedaisy|redist|dxsetup|updater|overlay|socialclub|errorhandler|unins)/i;

function isIgnoredHelperExe(exeName) {
  if (!exeName) return true;
  const lower = exeName.toLowerCase();
  return IGNORED_CHILD_EXES.has(lower) || IGNORED_HELPER_PATTERN.test(lower);
}

let lastChildDetectionTs = 0;
let isProcessingProcessList = false;
let pendingProcessList = null;
let activeGameMissCount = 0;

async function autoDetectChildExe(g) {
  const now = Date.now();
  if (now - lastChildDetectionTs < 10000) return;
  lastChildDetectionTs = now;

  // Never overwrite an already-resolved engine shipping binary with a helper child
  if (g.exe && /-shipping\.exe$/i.test(g.exe)) return;

  try {
    const children = await window.electronAPI.getChildProcesses(g.exe);
    if (!children || children.length === 0) return;

    const parentPathNorm = g.path.toLowerCase().replace(/\//g, '\\');
    const parentDir = parentPathNorm.substring(0, parentPathNorm.lastIndexOf('\\') + 1);

    for (const child of children) {
      if (!child.name || !child.path) continue;
      if (child.hasWindow === false) continue;
      const childNameLower = child.name.toLowerCase();

      if (childNameLower === g.exe.toLowerCase()) continue;
      if (isIgnoredHelperExe(childNameLower)) continue;

      const childPathNorm = child.path.toLowerCase().replace(/\//g, '\\');
      if (childPathNorm.startsWith(parentDir)) {
        console.log(`Auto-detected real game process child: ${childNameLower} under ${g.name}`);
        g.exe = childNameLower;
        g.iconAttempted = false;
        await saveGames();
        
        const msg = settings.lang === 'tr' 
          ? `🎮 Oyun süreci otomatik olarak algılandı: ${child.name}` 
          : `🎮 Game process auto-detected: ${child.name}`;
        toast(msg);
        
        renderSidebar();
        renderGameHeader();
        break;
      }
    }
  } catch (e) {
    console.error('Failed to auto-detect child process:', e);
  }
}

async function onProcessList(procs) {
  if (!appInitialized) return;
  if (isProcessingProcessList) {
    pendingProcessList = procs;
    return;
  }
  isProcessingProcessList = true;
  try {
    await processIncomingProcessList(procs);
  } finally {
    isProcessingProcessList = false;
    if (pendingProcessList) {
      const next = pendingProcessList;
      pendingProcessList = null;
      onProcessList(next);
    }
  }
}

async function processIncomingProcessList(procs) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const fgProc = typeof lastForegroundProcName === 'string' ? lastForegroundProcName : '';

  for (const g of games) {
    if(!g.exe) continue;
    const exeLower = g.exe.toLowerCase();
    const exeKey = exeLower.replace(/\.exe$/,'');
    let running = procs.some(p => p === exeLower || p.replace(/\.exe$/,'') === exeKey)
      || (fgProc !== '' && fgProc === exeKey);
    const myActive = activeGameId===g.id && activeState;
    if (running && !g.icon && !g.iconAttempted) {
      checkAndFetchIcon(g);
    }
    if (running && myActive) {
      activeGameMissCount = 0;
      activeState.detected = true;
      if (activeState.isPaused && activeState.pausedByClose) {
        activeState.pausedByClose = false;
        resumeSession();
        toast(dict.toast_game_opened.replace('NAME', g.name));
      }
      if (isElectron && g.path) {
        autoDetectChildExe(g);
      }
    }
    
    // If not running by name, check if any process is running in the game's directory
    if (!running && myActive && isElectron && g.path) {
      try {
        const checkResult = await window.electronAPI.checkGameRunning({ exeName: g.exe, gamePath: g.path });
        if (checkResult && checkResult.running) {
          running = true;
          activeGameMissCount = 0;
          if (myActive && activeState) {
            activeState.detected = true;
            autoDetectChildExe(g);
          }
          // Auto-update exe name if it's different (e.g. loader vs actual game exe)
          if (
            checkResult.exeName &&
            checkResult.exeName.toLowerCase() !== g.exe.toLowerCase() &&
            !isIgnoredHelperExe(checkResult.exeName)
          ) {
            console.log(`Auto-updated game exe from folder check: ${g.exe} -> ${checkResult.exeName}`);
            g.exe = checkResult.exeName.toLowerCase();
            g.iconAttempted = false;
            await saveGames();
            renderSidebar();
            if (selectedId === g.id) {
              renderGameHeader();
            }
          }
        }
      } catch (e) {
        console.error('Failed folder-based process check:', e);
      }
    }
    
    if(running && !myActive && !activeState) {
      activeGameMissCount = 0;
      startSession(g.id);
      if (activeState) activeState.detected = true;
      toast(dict.toast_game_opened.replace('NAME', g.name));
    } else if(!running && myActive && activeState) {
      // Sadece otomatik algılanan veya klasör takipli (g.path tanımlı) session'lar process kapandığında kapatılır.
      if (!activeState.detected) {
        const elapsedMs = Date.now() - new Date(activeState.startTs).getTime();
        const gracePeriodMs = 5000;
        console.log(`[onProcessList] Grace check: elapsed=${Math.round(elapsedMs/1000)}s, limit=${gracePeriodMs/1000}s, path=${g.path}, isPaused=${activeState?.isPaused}, isAutoPaused=${activeState?.isAutoPaused}`);
        if (elapsedMs < gracePeriodMs) continue;

        // Tolerans süresi bitti ve oyun hala açılmadıysa otomatik duraklat
        if (!g.path) {
          console.log(`[onProcessList] No path for ${g.name}, ignoring.`);
          continue;
        }
        
        if (activeState && !activeState.isAutoPaused && !activeState.isPaused) {
          console.log(`[onProcessList] Grace period expired! Calling stopSession for ${g.name}...`);
          stopSession();
          toast(dict.toast_game_not_running_cancelled);
        }
        continue;
      }

      // Require 2 consecutive missed polls (~6s) to avoid false stops from transient tasklist glitches
      activeGameMissCount++;
      if (activeGameMissCount < 2) continue;
      activeGameMissCount = 0;

      if (settings.autoSaveOnClose) {
        stopSession().then(saved => {
          if (saved) {
            toast(dict.toast_game_closed_saved.replace('NAME', g.name));
          }
        });
      } else if (activeState && !activeState.isPaused) {
        pauseSession();
        if (activeState) activeState.pausedByClose = true;
        toast(dict.toast_game_closed_paused.replace('NAME', g.name));
      }
    }
  }
  // Update auto-status dot for selected game
  if(selectedId) {
    const g = gameById(selectedId);
    if(g&&g.exe) {
      const exeLower = g.exe.toLowerCase();
      const exeKey = exeLower.replace(/\.exe$/,'');
      const running = procs.some(p => p === exeLower || p.replace(/\.exe$/,'') === exeKey)
        || (fgProc !== '' && fgProc === exeKey);
      const dot = $('autoStatusDot'), txt = $('autoStatusText');
      dot.className='auto-dot'+(running?' active':g.exe?' watching':'');
      txt.textContent=running?dict.exe_running.replace('NAME', g.name):g.exe?dict.exe_waiting:dict.exe_none;
      if ($('gameAutoStatus')) {
        $('gameAutoStatus').className = 'game-auto-status' + (running ? ' is-active' : (g.exe ? ' is-watching' : ''));
      }
    }
  }
}
if(isElectron) window.electronAPI.onProcessList(onProcessList);

// ─── Render ───────────────────────────────────────────────────────────────────
let sessionFilterTab = 'overall';
let sessionSortMode = 'date-desc';
let sessionDateFilter = 'all';
let sessionDurationFilter = 'all';
let sessionNotesOnly = false;
let isMultiSelectMode = false;

function hasActiveSessionFilters() {
  return sessionSortMode !== 'date-desc' ||
    sessionDateFilter !== 'all' ||
    sessionDurationFilter !== 'all' ||
    sessionNotesOnly;
}

function syncSessionFilterBarUI(totalTabSessions) {
  const bar = $('sessionsFilterBar');
  if (!bar) return;
  bar.classList.toggle('hidden', totalTabSessions === 0 && !hasActiveSessionFilters());
  const sortEl = $('sessionSortSelect');
  const dateEl = $('sessionDateFilterSelect');
  const durEl = $('sessionDurationFilterSelect');
  const notesBtn = $('sessionNotesOnlyBtn');
  const resetBtn = $('sessionFilterResetBtn');
  if (sortEl && sortEl.value !== sessionSortMode) sortEl.value = sessionSortMode;
  if (dateEl && dateEl.value !== sessionDateFilter) dateEl.value = sessionDateFilter;
  if (durEl && durEl.value !== sessionDurationFilter) durEl.value = sessionDurationFilter;
  if (notesBtn) {
    notesBtn.classList.toggle('active', sessionNotesOnly);
    notesBtn.setAttribute('aria-pressed', String(sessionNotesOnly));
  }
  if (resetBtn) {
    resetBtn.classList.toggle('hidden', !hasActiveSessionFilters());
  }
}

function getFilteredAndSortedSessions(g) {
  if (!g || !Array.isArray(g.sessions)) return { tabTotal: 0, list: [] };

  const tabSessions = g.sessions.filter(s => {
    if (sessionFilterTab === 'overall') return true;
    if (sessionFilterTab === null) return !s.dlcId;
    return s.dlcId === sessionFilterTab;
  });

  const nowMs = Date.now();
  const todayStr = todayKey();
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
  const MIN_30_MS = 30 * 60 * 1000;
  const TWO_HOURS_MS = 120 * 60 * 1000;

  let filtered = tabSessions.filter(s => {
    if (sessionDateFilter !== 'all') {
      const startMs = s.startTs ? new Date(s.startTs).getTime() : 0;
      if (sessionDateFilter === 'today') {
        const dKey = s.dateKey || (startMs ? toLocalDateKey(new Date(startMs)) : '');
        if (dKey !== todayStr) return false;
      } else if (sessionDateFilter === '7d') {
        if (!startMs || (nowMs - startMs) > SEVEN_DAYS_MS) return false;
      } else if (sessionDateFilter === '30d') {
        if (!startMs || (nowMs - startMs) > THIRTY_DAYS_MS) return false;
      }
    }

    if (sessionDurationFilter !== 'all') {
      const dur = Number(s.durationMs) || 0;
      if (sessionDurationFilter === 'under30' && dur >= MIN_30_MS) return false;
      if (sessionDurationFilter === '30to120' && (dur < MIN_30_MS || dur > TWO_HOURS_MS)) return false;
      if (sessionDurationFilter === 'over120' && dur < TWO_HOURS_MS) return false;
    }

    if (sessionNotesOnly) {
      if (!s.note || !String(s.note).trim()) return false;
    }

    return true;
  });

  filtered = filtered.slice().sort((a, b) => {
    const ta = a.startTs ? new Date(a.startTs).getTime() : 0;
    const tb = b.startTs ? new Date(b.startTs).getTime() : 0;
    const da = Number(a.durationMs) || 0;
    const db = Number(b.durationMs) || 0;
    switch (sessionSortMode) {
      case 'date-asc':
        return ta - tb;
      case 'dur-desc':
        return (db - da) || (tb - ta);
      case 'dur-asc':
        return (da - db) || (tb - ta);
      case 'date-desc':
      default:
        return tb - ta;
    }
  });

  return { tabTotal: tabSessions.length, list: filtered };
}
let selectedSessionIds = new Set();
let isDlcMultiSelectMode = false;
let selectedDlcIds = new Set();
function getGameIconUrl(g) {
  if (g.isCustomIcon && g.icon) return g.icon;
  if (g.hltbData && g.hltbData.image) {
    const img = g.hltbData.image;
    if (img.startsWith('http')) return img;
    if (img.startsWith('/')) return 'https://howlongtobeat.com' + img;
    return 'https://howlongtobeat.com/games/' + img;
  }
  if (g.icon) return g.icon;
  return null;
}

function attachImageWithRetry(imgEl, fallbackFn, maxRetries = 2) {
  let retries = 0;
  const originalSrc = imgEl.src;
  
  imgEl.onerror = () => {
    if (retries < maxRetries && originalSrc) {
      retries++;
      setTimeout(() => {
        const sep = originalSrc.includes('?') ? '&' : '?';
        imgEl.src = `${originalSrc}${sep}_r=${Date.now()}`;
      }, 500 * retries);
    } else {
      if (typeof fallbackFn === 'function') {
        fallbackFn();
      }
    }
  };
}

// ─── Cover-based accent color ───────────────────────────────────────────────────
const coverColorCache = new Map();
const pendingCoverColorSyncs = new Map();

async function extractCoverAccentColor(imageUrl) {
  if (!imageUrl) return null;
  const isHttp = imageUrl.startsWith('http');
  if (isHttp && coverColorCache.has(imageUrl)) return coverColorCache.get(imageUrl);

  let loadSrc = imageUrl;
  let useCors = false;
  if (!imageUrl.startsWith('data:')) {
    if (isElectron && window.electronAPI && window.electronAPI.fetchImageDataUrl) {
      loadSrc = await window.electronAPI.fetchImageDataUrl(imageUrl);
      if (!loadSrc) return null;
    } else {
      useCors = true;
    }
  }

  const img = await new Promise(resolve => {
    const im = new Image();
    const timer = setTimeout(() => resolve(null), 10000);
    if (useCors) im.crossOrigin = 'anonymous';
    im.onload = () => { clearTimeout(timer); resolve(im); };
    im.onerror = () => { clearTimeout(timer); resolve(null); };
    im.src = loadSrc;
  });
  if (!img) return null;

  let result = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, 48, 48);
    ctx.drawImage(img, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    result = extractAccentColorFromPixels(data, 48, 48);
  } catch (e) {
    console.warn('Cover color extraction failed:', e);
    return null;
  }
  if (result && isHttp) coverColorCache.set(imageUrl, result);
  return result;
}

function applyColorValueToUI(gameId, color) {
  if (!gameId || !color) return;
  const contrast = getContrastTextColor(color);
  const escapedId = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(gameId) : gameId;
  const sidebarItem = document.querySelector(`.sg-item[data-gid="${escapedId}"]`);
  if (sidebarItem) {
    sidebarItem.style.setProperty('--game-color', color);
    sidebarItem.style.setProperty('--game-color-contrast', contrast);
  }
  if (selectedId === gameId) {
    document.documentElement.style.setProperty('--game-color', color);
    document.documentElement.style.setProperty('--game-color-contrast', contrast);
    const av = $('gameAvatar');
    if (av) {
      av.style.background = '';
      av.style.boxShadow = '';
    }
  }
}

function applyGameColorToUI(g) {
  if (!g) return;
  applyColorValueToUI(g.id, g.color);
}

async function syncGameCoverColor(gameId, options = {}) {
  const g = gameById(gameId);
  if (!g) return false;
  const coverUrl = getGameIconUrl(g);
  if (!coverUrl) {
    if (options.resetIfNoCover) {
      delete g.coverColor;
      delete g.coverColorSource;
      if (!g.isCustomColor) {
        g.color = gameColor(Math.max(0, games.indexOf(g)));
        applyGameColorToUI(g);
      }
      if (!options.deferSave) await saveGames();
    }
    return false;
  }
  if (!options.force && g.coverColorSource === coverUrl && g.coverColor) {
    if (!g.isCustomColor && g.color !== g.coverColor) {
      g.color = g.coverColor;
      applyGameColorToUI(g);
      if (!options.deferSave) await saveGames();
      return true;
    }
    return false;
  }
  const key = `${gameId}|${coverUrl}`;
  let promise = pendingCoverColorSyncs.get(key);
  if (!promise) {
    promise = extractCoverAccentColor(coverUrl).finally(() => pendingCoverColorSyncs.delete(key));
    pendingCoverColorSyncs.set(key, promise);
  }
  const extracted = await promise;
  const latestGame = gameById(gameId);
  if (!latestGame || getGameIconUrl(latestGame) !== coverUrl) return false;
  if (!extracted) return false;
  latestGame.coverColor = extracted;
  latestGame.coverColorSource = coverUrl;
  if (!latestGame.isCustomColor) {
    latestGame.color = extracted;
    applyGameColorToUI(latestGame);
  }
  if (!options.deferSave) await saveGames();
  return true;
}

async function syncMissingCoverColors() {
  const queue = games.filter(g => {
    const url = getGameIconUrl(g);
    return url && (g.coverColorSource !== url || !g.coverColor);
  });
  if (!queue.length) return;
  const selIdx = queue.findIndex(g => g.id === selectedId);
  if (selIdx > 0) queue.unshift(queue.splice(selIdx, 1)[0]);
  const ids = queue.map(g => g.id);
  let first = null;
  if (selIdx >= 0) first = ids.shift();
  if (first) await syncGameCoverColor(first, { deferSave: false });
  let updated = false;
  let cursor = 0;
  const worker = async () => {
    while (cursor < ids.length) {
      const id = ids[cursor++];
      try {
        if (await syncGameCoverColor(id, { deferSave: true })) updated = true;
      } catch (e) {
        console.warn('Cover color sync failed:', e);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (updated) await saveGames();
}

// ─── Drag-and-Drop Manager (Smooth Spring-Physics) ──────────────────────────────
const DragManager = (() => {
  let isDragging = false;
  let isMouseDown = false;
  let dragItem = null;
  let dragGhost = null;
  let placeholder = null;
  let container = null;
  let startY = 0;
  let startX = 0;
  let offsetY = 0;
  let dragGameId = null;
  let scrollInterval = null;
  let rafId = null;
  let dropTimeoutId = null;

  // Spring-physics state for ghost
  let mouseY = 0;
  let ghostY = 0;
  let ghostVY = 0;
  let prevMouseY = 0;
  let mouseVelocity = 0;

  // Last mouse position
  let lastClientX = null;
  let lastClientY = null;

  // Source item animation
  let sourceHeight = 0;
  let sourceMargin = 0;

  const SPRING_STIFFNESS = 0.35;
  const SPRING_DAMPING = 0.72;
  const MAX_TILT = 3; // degrees

  function getTransformY(el) {
    const style = window.getComputedStyle(el);
    const transform = style.transform;
    if (!transform || transform === 'none') return 0;
    
    if (transform.startsWith('matrix3d(')) {
      const parts = transform.slice(9, -1).split(',');
      return parseFloat(parts[13]) || 0;
    } else if (transform.startsWith('matrix(')) {
      const parts = transform.slice(7, -1).split(',');
      return parseFloat(parts[5]) || 0;
    }
    return 0;
  }

  function init(itemEl, e) {
    if (e.button !== 0) return;

    container = document.getElementById('sidebarGames');
    if (!container) return;

    isMouseDown = true;
    dragItem = itemEl;
    dragGameId = itemEl.dataset.gid;
    startY = e.clientY;
    startX = e.clientX;

    const rect = itemEl.getBoundingClientRect();
    offsetY = e.clientY - rect.top;

    const onMouseMove = (ev) => {
      if (!isDragging && (Math.abs(ev.clientY - startY) > 5 || Math.abs(ev.clientX - startX) > 5)) {
        beginDrag(ev);
      }
      if (isDragging) {
        updateMousePosition(ev);
      }
    };

    const onMouseUp = (ev) => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      isMouseDown = false;
      if (isDragging) {
        endDrag(ev);
      }
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  function beginDrag(e) {
    isDragging = true;
    lastClientX = e.clientX;
    lastClientY = e.clientY;

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    container.classList.add('drag-active');

    // Prevent text selection glitches and escape key/blur cancellations
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onWindowBlur);
    container.addEventListener('scroll', onContainerScroll);

    const rect = dragItem.getBoundingClientRect();
    sourceHeight = rect.height;
    sourceMargin = 2; // margin-bottom from CSS

    // Create ghost element
    dragGhost = document.createElement('div');
    dragGhost.className = 'sg-drag-ghost';
    dragGhost.style.width = rect.width + 'px';
    dragGhost.style.left = rect.left + 'px';
    dragGhost.style.position = 'fixed';
    dragGhost.style.zIndex = '10000';
    dragGhost.style.pointerEvents = 'none';

    const clone = dragItem.cloneNode(true);
    clone.classList.remove('active');
    clone.style.width = '100%';
    clone.style.margin = '0';
    dragGhost.appendChild(clone);
    document.body.appendChild(dragGhost);

    // Initialize spring physics
    mouseY = e.clientY - offsetY;
    ghostY = mouseY;
    ghostVY = 0;
    prevMouseY = e.clientY;
    mouseVelocity = 0;

    dragGhost.style.top = ghostY + 'px';

    // Animate source item collapse (smooth height transition)
    dragItem.classList.add('drag-source');
    dragItem.style.height = sourceHeight + 'px';
    dragItem.style.transition = 'none';
    dragItem.getBoundingClientRect(); // force reflow
    dragItem.style.transition = 'height 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.2s ease, padding 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), margin 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)';
    dragItem.style.height = '0px';
    dragItem.style.padding = '0 10px';
    dragItem.style.margin = '0';
    dragItem.style.opacity = '0';
    dragItem.style.overflow = 'hidden';

    // Create placeholder
    placeholder = document.createElement('div');
    placeholder.className = 'sg-drop-placeholder';
    placeholder.style.height = '0px';
    placeholder.style.opacity = '0';
    dragItem.parentNode.insertBefore(placeholder, dragItem);

    // Animate placeholder expand
    requestAnimationFrame(() => {
      placeholder.style.transition = 'height 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.25s ease';
      placeholder.style.height = sourceHeight + 'px';
      placeholder.style.opacity = '1';
    });

    // Start animation loop
    startAnimationLoop();
  }

  function updateMousePosition(e) {
    lastClientX = e.clientX;
    lastClientY = e.clientY;

    mouseVelocity = e.clientY - prevMouseY;
    prevMouseY = e.clientY;
    mouseY = e.clientY - offsetY;

    // Edge scrolling with smooth acceleration
    const scrollZone = 50;
    const containerRect = container.getBoundingClientRect();
    if (e.clientY < containerRect.top + scrollZone) {
      const intensity = 1 - (e.clientY - containerRect.top) / scrollZone;
      startEdgeScroll(-1, Math.max(0.2, intensity));
    } else if (e.clientY > containerRect.bottom - scrollZone) {
      const intensity = 1 - (containerRect.bottom - e.clientY) / scrollZone;
      startEdgeScroll(1, Math.max(0.2, intensity));
    } else {
      stopEdgeScroll();
    }

    // Find insertion point
    const items = Array.from(container.querySelectorAll('.sg-item:not(.drag-source)'));
    let insertBefore = null;

    for (const item of items) {
      const r = item.getBoundingClientRect();
      const midY = r.top + r.height / 2;
      if (e.clientY < midY) {
        insertBefore = item;
        break;
      }
    }

    // Check if placeholder needs to move
    let nextVisible = placeholder.nextElementSibling;
    while (nextVisible && nextVisible.classList.contains('drag-source')) {
      nextVisible = nextVisible.nextElementSibling;
    }

    let needsMove = false;
    if (insertBefore) {
      needsMove = nextVisible !== insertBefore;
    } else {
      needsMove = nextVisible !== null;
    }

    if (needsMove) {
      // FLIP animation for sibling items
      const allItems = Array.from(container.querySelectorAll('.sg-item:not(.drag-source)'));
      const firstPositions = new Map();
      allItems.forEach(item => {
        firstPositions.set(item, item.offsetTop + getTransformY(item));
      });

      if (insertBefore) {
        container.insertBefore(placeholder, insertBefore);
      } else {
        container.appendChild(placeholder);
      }

      // Animate displaced items with spring-like FLIP
      allItems.forEach(item => {
        const firstTop = firstPositions.get(item);
        if (firstTop === undefined) return;
        const newTop = item.offsetTop;
        const dy = firstTop - newTop;
        if (Math.abs(dy) > 0.5) {
          if (item._transitionHandler) {
            item.removeEventListener('transitionend', item._transitionHandler);
            item.removeEventListener('transitioncancel', item._transitionHandler);
          }

          // Cancel any running animation
          item.style.transition = 'none';
          item.style.transform = `translateY(${dy}px)`;
          item.getBoundingClientRect(); // force reflow
          item.style.transition = 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)';
          item.style.transform = 'translateY(0)';
          
          const handler = (ev) => {
            if (item._transitionHandler !== handler) return;
            if (ev.propertyName === 'transform') {
              item.style.transition = '';
              item.style.transform = '';
              item.removeEventListener('transitionend', handler);
              item.removeEventListener('transitioncancel', handler);
              delete item._transitionHandler;
            }
          };
          item._transitionHandler = handler;
          item.addEventListener('transitionend', handler);
          item.addEventListener('transitioncancel', handler);
        }
      });
    }
  }

  function startAnimationLoop() {
    function tick() {
      if (!isDragging || !dragGhost) return;

      // Spring physics: smoothly interpolate ghost position toward mouse
      const targetY = mouseY;
      const springForce = (targetY - ghostY) * SPRING_STIFFNESS;
      ghostVY += springForce;
      ghostVY *= SPRING_DAMPING;
      ghostY += ghostVY;

      // Decay mouse velocity for smooth leveling when mouse stops
      mouseVelocity *= 0.8;

      // Apply position with tilt based on velocity
      const tilt = Math.max(-MAX_TILT, Math.min(MAX_TILT, mouseVelocity * 0.15));
      const scale = 1.03 + Math.abs(ghostVY) * 0.0005;
      dragGhost.style.top = ghostY + 'px';
      dragGhost.style.transform = `scale(${Math.min(scale, 1.08)}) rotate(${tilt}deg)`;

      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);
  }

  function endDrag(e) {
    stopEdgeScroll();

    // Stop animation loop
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    if (!dragGhost || !placeholder || !container) {
      cleanup();
      return;
    }

    // Animate ghost to placeholder position
    const placeholderRect = placeholder.getBoundingClientRect();

    dragGhost.style.transition = 'top 0.3s cubic-bezier(0.25, 1, 0.5, 1), transform 0.3s cubic-bezier(0.25, 1, 0.5, 1), opacity 0.3s ease, box-shadow 0.3s ease';
    dragGhost.style.top = placeholderRect.top + 'px';
    dragGhost.style.transform = 'scale(1) rotate(0deg)';
    dragGhost.style.boxShadow = '0 2px 8px rgba(0,0,0,0.2)';
    dragGhost.style.opacity = '0.85';

    let dropDone = false;
    const onDropEnd = () => {
      if (dropDone) return;
      dropDone = true;

      if (dropTimeoutId) {
        clearTimeout(dropTimeoutId);
        dropTimeoutId = null;
      }

      if (!dragItem || !container) {
        cleanup();
        return;
      }

      // Move item in DOM safely
      dragItem.classList.remove('drag-source');
      dragItem.style.transition = 'none';
      dragItem.style.height = '';
      dragItem.style.padding = '';
      dragItem.style.margin = '';
      dragItem.style.opacity = '';
      dragItem.style.overflow = '';
      dragItem.style.transform = '';

      if (placeholder && placeholder.parentNode === container) {
        container.insertBefore(dragItem, placeholder);
      } else {
        container.appendChild(dragItem);
      }

      if (placeholder) {
        placeholder.remove();
      }

      // Read new order
      const items = Array.from(container.querySelectorAll('.sg-item'));
      const newOrder = [];
      items.forEach(el => {
        const gid = el.dataset.gid;
        const game = games.find(g => g.id === gid);
        if (game) newOrder.push(game);
      });

      if (newOrder.length === games.length) {
        games = newOrder;
        saveGames();
      }

      // Remove ghost with a subtle fade
      if (dragGhost && dragGhost.parentNode) {
        dragGhost.parentNode.removeChild(dragGhost);
      }

      cleanup();
      // Re-render to sync state
      renderSidebar();
    };

    // Listen for the transition to finish
    dragGhost.addEventListener('transitionend', function handler(ev) {
      if (ev.propertyName === 'top') {
        dragGhost.removeEventListener('transitionend', handler);
        onDropEnd();
      }
    });

    // Fallback timeout in case transitionend doesn't fire
    dropTimeoutId = setTimeout(onDropEnd, 350);
  }

  function startEdgeScroll(direction, intensity) {
    stopEdgeScroll();
    const speed = 3 + intensity * 8;
    scrollInterval = setInterval(() => {
      if (container) {
        container.scrollTop += direction * speed;
        if (lastClientY !== null) {
          updateMousePosition({
            clientX: lastClientX,
            clientY: lastClientY
          });
        }
      }
    }, 16);
  }

  function stopEdgeScroll() {
    if (scrollInterval) {
      clearInterval(scrollInterval);
      scrollInterval = null;
    }
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      cancelDrag();
    }
  };

  const onWindowBlur = () => {
    cancelDrag();
  };

  const onContainerScroll = () => {
    if (isDragging && lastClientY !== null) {
      updateMousePosition({
        clientX: lastClientX,
        clientY: lastClientY
      });
    }
  };

  function cancelDrag() {
    if (!isDragging) return;

    stopEdgeScroll();

    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    if (dragItem) {
      dragItem.classList.remove('drag-source');
      dragItem.style.transition = 'none';
      dragItem.style.height = '';
      dragItem.style.padding = '';
      dragItem.style.margin = '';
      dragItem.style.opacity = '';
      dragItem.style.overflow = '';
      dragItem.style.transform = '';
    }

    cleanup();
    // Re-render sidebar to restore original DOM order and clean up any transforms on siblings
    renderSidebar();
  }

  function cleanup() {
    isDragging = false;
    isMouseDown = false;
    dragItem = null;
    dragGameId = null;
    mouseVelocity = 0;
    ghostVY = 0;
    lastClientX = null;
    lastClientY = null;
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    document.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('blur', onWindowBlur);
    if (container) {
      container.removeEventListener('scroll', onContainerScroll);
      container.classList.remove('drag-active');
    }
    if (dragGhost && dragGhost.parentNode) dragGhost.parentNode.removeChild(dragGhost);
    if (placeholder && placeholder.parentNode) placeholder.parentNode.removeChild(placeholder);
    dragGhost = null;
    placeholder = null;
    container = null;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (dropTimeoutId) {
      clearTimeout(dropTimeoutId);
      dropTimeoutId = null;
    }
    stopEdgeScroll();
  }

  return {
    init,
    isDragging: () => isDragging || isMouseDown
  };
})();


let hoveredSidebarGameId = null;
let hoveredSidebarAnchorRect = null;
let sidebarHoverBound = false;

function isSidebarIconOnly() {
  return document.body.classList.contains('sidebar-collapsed') || window.innerWidth <= 700;
}

function hideSidebarHoverTooltip() {
  hoveredSidebarGameId = null;
  hoveredSidebarAnchorRect = null;
  $('sidebarHoverTooltip')?.classList.remove('visible');
}
window.hideSidebarHoverTooltip = hideSidebarHoverTooltip;

function updateSidebarHoverTooltipContent(g) {
  const tip = $('sidebarHoverTooltip');
  const nameEl = $('shtName');
  const timeEl = $('shtTime');
  const statusEl = $('shtStatus');
  if (!tip || !nameEl || !timeEl || !statusEl || !g) return;

  tip.style.setProperty('--sht-color', g.color || 'var(--accent)');
  nameEl.textContent = g.name;

  const target = (selectedId === g.id) ? sessionFilterTab : 'overall';
  const ms = filteredTotalMs(g, target);
  timeEl.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg><span></span>`;
  const timeTextEl = timeEl.querySelector('span');
  if (timeTextEl) timeTextEl.textContent = fmtShort(ms);

  if (activeGameId === g.id && activeState) {
    const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
    const isPaused = activeState.isPaused || activeState.isAutoPaused;
    statusEl.className = 'sht-status ' + (isPaused ? 'is-paused' : 'is-running');
    statusEl.textContent = isPaused ? dict.status_paused : dict.status_running;
  } else {
    statusEl.className = 'sht-status';
    statusEl.textContent = '';
  }
}

function showSidebarHoverTooltip(gameId, itemEl) {
  if (!isSidebarIconOnly() || (typeof DragManager !== 'undefined' && DragManager.isDragging && DragManager.isDragging())) {
    hideSidebarHoverTooltip();
    return;
  }
  const g = gameById(gameId);
  const tip = $('sidebarHoverTooltip');
  if (!g || !itemEl || !tip) return;

  hoveredSidebarGameId = gameId;
  hoveredSidebarAnchorRect = itemEl.getBoundingClientRect();
  updateSidebarHoverTooltipContent(g);

  tip.classList.add('visible');
  const tipRect = tip.getBoundingClientRect();
  const left = hoveredSidebarAnchorRect.right + 12;
  let top = hoveredSidebarAnchorRect.top + (hoveredSidebarAnchorRect.height / 2) - (tipRect.height / 2);
  const maxTop = Math.max(46, window.innerHeight - tipRect.height - 10);
  if (top < 46) top = 46;
  if (top > maxTop) top = maxTop;

  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function refreshSidebarHoverTooltip() {
  if (!hoveredSidebarGameId) return;
  if (!isSidebarIconOnly()) {
    hideSidebarHoverTooltip();
    return;
  }
  const g = gameById(hoveredSidebarGameId);
  if (!g) {
    hideSidebarHoverTooltip();
    return;
  }
  updateSidebarHoverTooltipContent(g);
}

function initSidebarHoverTooltip() {
  if (sidebarHoverBound) return;
  const el = $('sidebarGames');
  if (!el) return;
  sidebarHoverBound = true;

  el.addEventListener('mouseover', (e) => {
    const item = e.target.closest('.sg-item');
    if (item && item.dataset.gid) {
      showSidebarHoverTooltip(item.dataset.gid, item);
    } else {
      hideSidebarHoverTooltip();
    }
  });
  el.addEventListener('mouseleave', hideSidebarHoverTooltip);
  el.addEventListener('mousedown', hideSidebarHoverTooltip);
  el.addEventListener('scroll', hideSidebarHoverTooltip);
  el.addEventListener('contextmenu', hideSidebarHoverTooltip);
}

function renderSidebar() {
  initSidebarHoverTooltip();
  if (typeof DragManager !== 'undefined' && DragManager.isDragging && DragManager.isDragging()) {
    return;
  }
  const el = $('sidebarGames');
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  el.textContent = ''; // clear existing
  if(!games.length) {
    hideSidebarHoverTooltip();
    const p = document.createElement('p');
    p.style.fontSize = '.72rem';
    p.style.color = 'var(--muted)';
    p.style.textAlign = 'center';
    p.style.padding = '14px 8px';
    p.textContent = dict.no_games_yet;
    el.appendChild(p);
    return;
  }

  games.forEach((g, i) => {
    const target = (selectedId === g.id) ? sessionFilterTab : 'overall';
    const ms = filteredTotalMs(g, target);
    const running = activeGameId===g.id&&activeState&&!activeState.isPaused&&!activeState.isAutoPaused;
    
    const item = document.createElement('div');
    const isStatsOpen = typeof window.isStatsPageOpen === 'function' && window.isStatsPageOpen();
    item.className = `sg-item${(!isStatsOpen && selectedId===g.id)?' active':''}`;
    item.dataset.gid = g.id;
    item.style.setProperty('--game-color', g.color);
    item.style.setProperty('--game-color-contrast', getContrastTextColor(g.color));
    
    // Custom drag-and-drop via DragManager (replaces HTML5 drag API)
    item.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      // Don't start drag if clicking on buttons or interactive elements
      if (e.target.closest('button')) return;
      e.preventDefault();
      DragManager.init(item, e);
    });
    item.addEventListener('dragstart', (e) => e.preventDefault());

    const iconUrl = getGameIconUrl(g);
    if (iconUrl) {
      const img = document.createElement('img');
      img.src = iconUrl;
      img.className = 'sg-avatar-img cover-fit';
      img.alt = g.name;
      img.draggable = false;
      item.appendChild(img);
    } else {
      const avatar = document.createElement('div');
      avatar.className = 'sg-avatar';
      avatar.textContent = initials(g.name);
      item.appendChild(avatar);
    }
    
    const info = document.createElement('div');
    info.className = 'sg-info';
    
    const name = document.createElement('div');
    name.className = 'sg-name';
    name.textContent = g.name;
    name.title = g.name;
    
    const total = document.createElement('div');
    total.className = 'sg-total';
    total.textContent = fmtShort(ms);
    
    info.appendChild(name);
    info.appendChild(total);
    item.appendChild(info);
    
    if (running) {
      const runningDot = document.createElement('div');
      runningDot.className = 'sg-running';
      item.appendChild(runningDot);
    }
    
    item.addEventListener('click', () => selectGame(g.id));
    item.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (isElectron) {
        showCustomContextMenu(e, g.id);
      }
    });
    el.appendChild(item);
  });
  refreshSidebarHoverTooltip();
}


function triggerGameSwitchAnimation(direction = 'down') {
  const page = $('gamePage');
  if (!page) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  page.classList.remove('switch-enter-down', 'switch-enter-up');
  void page.offsetWidth; // force reflow so rapid clicks restart cleanly
  page.classList.add(direction === 'up' ? 'switch-enter-up' : 'switch-enter-down');
}

function notifyOverlayTargetChanged() {
  if (typeof syncOverlayStatus === 'function') syncOverlayStatus();
  if (typeof window.refreshOverlayPreviewGame === 'function') window.refreshOverlayPreviewGame();
}

function selectGame(id, options = {}) {
  const prevId = selectedId;
  const pageEl = $('gamePage');
  const wasHidden = !pageEl || pageEl.classList.contains('hidden');
  const isSwitchingGame = prevId !== id || wasHidden;
  const prevIdx = prevId ? games.findIndex(x => x.id === prevId) : -1;
  const nextIdx = games.findIndex(x => x.id === id);
  const switchDir = (prevIdx >= 0 && nextIdx >= 0 && nextIdx < prevIdx) ? 'up' : 'down';

  selectedId = id;
  const g = gameById(id); if(!g) return;
  sessionFilterTab = 'overall';
  isMultiSelectMode = false;
  selectedSessionIds.clear();
  const editBar = $('sessionsEditBar');
  if (editBar) editBar.classList.remove('open');
  const selectBtn = $('selectSessionsBtn');
  if (selectBtn) {
    const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
    selectBtn.textContent = dict.select;
  }
  
  isDlcMultiSelectMode = false;
  selectedDlcIds.clear();
  const dlcEditBar = $('dlcsEditBar');
  if (dlcEditBar) dlcEditBar.classList.remove('open');
  const selectDlcBtn = $('selectDlcsBtn');
  if (selectDlcBtn) selectDlcBtn.classList.remove('hidden');

  document.documentElement.style.setProperty('--game-color',g.color);
  document.documentElement.style.setProperty('--game-color-contrast', getContrastTextColor(g.color));
  if (typeof window.closeStatsPage === 'function') window.closeStatsPage();
  $('welcomeScreen').classList.add('hidden');
  $('gamePage').classList.remove('hidden');
  renderGameHeader(); renderTimer(); renderControls(); renderStatusPill();
  if (typeof clearInact === 'function') clearInact();
  renderStats(); renderSessionList(); renderDlcSection(); renderHltbSection();
  renderSidebar();
  if (options.fromHistory) {
    const escapedId = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(id) : id;
    const activeSidebarItem = document.querySelector(`.sg-item[data-gid="${escapedId}"]`);
    if (activeSidebarItem) {
      activeSidebarItem.scrollIntoView({ block: 'nearest' });
    }
  } else if (window.appNavHistory) {
    window.appNavHistory.push({ type: 'game', gameId: id });
  }
  if (isSwitchingGame) {
    const mainEl = $('mainContent');
    if (mainEl) mainEl.scrollTop = 0;
    triggerGameSwitchAnimation(switchDir);
  }
  notifyOverlayTargetChanged();
}

function renderGameHeader() {
  const g = gameById(selectedId); if(!g) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const av = $('gameAvatar');
  const bg = $('gameHeaderBg');
  const iconUrl = getGameIconUrl(g);
  const isCoverPoster = Boolean(
    (g.isCustomIcon && g.icon) ||
    (g.hltbData && g.hltbData.image)
  );

  av.textContent = '';
  av.classList.remove('is-cover', 'is-exe-icon', 'is-fallback');
  av.style.background = '';
  av.style.boxShadow = '';

  const showFallback = () => {
    av.textContent = '';
    av.classList.remove('is-cover', 'is-exe-icon');
    av.classList.add('is-fallback');
    const span = document.createElement('span');
    span.className = 'game-avatar-initials';
    span.textContent = initials(g.name);
    av.appendChild(span);
    if (bg) {
      bg.innerHTML = '';
      bg.classList.remove('has-cover-art');
      delete bg.dataset.coverUrl;
    }
  };

  if (iconUrl) {
    av.classList.add(isCoverPoster ? 'is-cover' : 'is-exe-icon');
    const img = document.createElement('img');
    img.src = iconUrl;
    img.className = isCoverPoster ? 'game-avatar-img cover-fit' : 'game-avatar-img';
    img.alt = g.name;
    img.decoding = 'async';
    attachImageWithRetry(img, showFallback);
    av.appendChild(img);

    if (bg) {
      if (isCoverPoster) {
        if (bg.dataset.coverUrl !== iconUrl) {
          bg.dataset.coverUrl = iconUrl;
          bg.innerHTML = '';
          const bgImg = document.createElement('img');
          bgImg.className = 'game-header-bg-img';
          bgImg.src = iconUrl;
          bgImg.alt = '';
          bgImg.decoding = 'async';
          bgImg.onerror = () => {
            bgImg.remove();
            bg.classList.remove('has-cover-art');
            delete bg.dataset.coverUrl;
          };
          bg.appendChild(bgImg);
        }
        bg.classList.add('has-cover-art');
      } else {
        bg.innerHTML = '';
        bg.classList.remove('has-cover-art');
        delete bg.dataset.coverUrl;
      }
    }
  } else {
    showFallback();
  }

  document.documentElement.style.setProperty('--game-color', g.color);
  document.documentElement.style.setProperty('--game-color-contrast', getContrastTextColor(g.color));
  $('gameNameTitle').textContent = g.name;
  $('gameExeBadge').textContent  = g.exe || dict.exe_not_assigned;
  $('gameExeBadge').classList.toggle('has-exe', Boolean(g.exe));

  const dot = $('autoStatusDot'), txt = $('autoStatusText');
  dot.className='auto-dot'+(g.exe?' watching':'');
  txt.textContent = g.exe ? dict.exe_watching : dict.exe_manual_mode;
  if ($('gameAutoStatus')) {
    $('gameAutoStatus').className = 'game-auto-status' + (g.exe ? ' is-watching' : '');
  }
}

const SESSION_BADGE_SVGS = {
  waiting: '<svg class="session-badge-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 14"></polyline></svg>',
  paused: '<svg class="session-badge-icon" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4.5" height="16" rx="1.2"></rect><rect x="13.5" y="4" width="4.5" height="16" rx="1.2"></rect></svg>',
  running: '<svg class="session-badge-icon" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"></polygon></svg>'
};

function setSessionBadge(state, i18nKey, text) {
  const sessionBadge = $('sessionBadge');
  if (!sessionBadge) return;
  sessionBadge.innerHTML = `${SESSION_BADGE_SVGS[state] || SESSION_BADGE_SVGS.waiting}<span data-i18n="${i18nKey}"></span>`;
  const textEl = sessionBadge.querySelector('span');
  if (textEl) textEl.textContent = text;
  sessionBadge.className = 'session-badge' + (state === 'running' ? ' is-running' : state === 'paused' ? ' is-paused' : '');
}

function updateTimerActiveTarget() {
  const el = $('timerActiveTarget');
  if (!el) return;
  const g = gameById(selectedId);
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (!g) {
    el.textContent = dict.dlc_main_game || 'Ana Oyun';
    return;
  }
  const activeDlc = g.activeDlcId ? g.dlcs?.find(d => d.id === g.activeDlcId) : null;
  el.textContent = activeDlc ? activeDlc.name : (dict.dlc_main_game || 'Ana Oyun');
}

function updateTimerSecondStrip(sec, isActive) {
  const strip = $('timerSecondStrip');
  if (!strip) return;
  if (!strip.children.length) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 60; i++) {
      frag.appendChild(document.createElement('i'));
    }
    strip.appendChild(frag);
  }
  const marks = strip.children;
  const cur = isActive ? (sec % 60) : 0;
  for (let i = 0; i < marks.length; i++) {
    marks[i].className = isActive
      ? (i < cur ? 'past' : i === cur ? 'current' : '')
      : (i === 0 ? 'current' : '');
  }
}

function renderTimer() {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  updateTimerActiveTarget();
  if(selectedId!==activeGameId||!activeState) {
    $('th').textContent=$('tm').textContent=$('ts').textContent='00';
    $('timerDisplay').className='timer-display';
    document.querySelectorAll('.blink').forEach(c=>c.classList.remove('on'));
    setSessionBadge('waiting', 'badge_waiting', dict.badge_waiting);
    updateTimerSecondStrip(0, false);
    updateDlcTotals();
    updateHltbComparison();
    return;
  }
  const {h,m,s}=msToHMS(activeState.runningMs);
  $('th').textContent=pad(h); $('tm').textContent=pad(m); $('ts').textContent=pad(s);
  const st = activeState.isPaused||activeState.isAutoPaused;
  $('timerDisplay').className='timer-display '+(st?'paused':'running');
  document.querySelectorAll('.blink').forEach(c=>c.classList.toggle('on',!st));
  setSessionBadge(st ? 'paused' : 'running', st ? 'badge_paused' : 'badge_running', st ? dict.badge_paused : dict.badge_running);
  updateTimerSecondStrip(Math.floor((activeState.runningMs || 0) / 1000), true);
  if (typeof syncTrayStatus === 'function') syncTrayStatus();
  updateDlcTotals();
  updateHltbComparison();
}

function renderStatusPill() {
  const dot=$('statusDot'), txt=$('statusText'), pill=$('statusPill');
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  dot.className='status-dot';
  if (pill) pill.className='status-pill';
  if(!activeState||selectedId!==activeGameId) {
    txt.textContent=dict.status_ready; return;
  }
  if(activeState.isAutoPaused) { 
    dot.classList.add('autopaused'); 
    txt.textContent=dict.status_autopaused; 
    if (pill) pill.classList.add('is-autopaused');
  }
  else if(activeState.isPaused){ 
    dot.classList.add('paused');     
    txt.textContent=dict.status_paused; 
    if (pill) pill.classList.add('is-paused');
  }
  else { 
    dot.classList.add('running');    
    txt.textContent=dict.status_running; 
    if (pill) pill.classList.add('is-running');
  }
}

function renderControls() {
  const isThisGame = selectedId===activeGameId&&activeState;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  $('startBtn').disabled = !!activeState;
  $('stopBtn').disabled  = !isThisGame;
  $('pauseBtn').disabled = !isThisGame;
  if(isThisGame && (activeState.isPaused||activeState.isAutoPaused)) {
    $('pauseBtn').innerHTML=`<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg> <span data-i18n="resume">${dict.resume}</span>`;
  } else {
    $('pauseBtn').innerHTML=`<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg> <span data-i18n="pause">${dict.pause}</span>`;
  }
}

function applyDurationDisplay(el, ms, formatter, tooltipThresholdMs) {
  if (!el) return;
  const safeMs = Math.max(0, ms || 0);
  const text = formatter(safeMs);
  if (el.textContent !== text) {
    el.textContent = text;
  }
  if (safeMs >= tooltipThresholdMs) {
    const fullText = fmtDurFull(safeMs);
    if (el.dataset.tooltip !== fullText) {
      el.dataset.tooltip = fullText;
      if (typeof window.refreshActiveTooltip === 'function') {
        window.refreshActiveTooltip(el);
      }
    }
  } else if (el.dataset.tooltip) {
    delete el.dataset.tooltip;
    if (typeof window.refreshActiveTooltip === 'function') {
      window.refreshActiveTooltip(el);
    }
  }
}

function applyStatDurDisplay(el, ms) {
  applyDurationDisplay(el, ms, fmtDur, 3600000);
}

function renderStats() {
  const g = gameById(selectedId); if(!g) return;
  const target = sessionFilterTab;
  const ms = filteredTotalMs(g, target);
  const tod = filteredTodayMs(g, target);
  const best = filteredBestMs(g, target);
  const count = filteredSessionCount(g, target);
  applyStatDurDisplay($('statToday'), tod);
  applyStatDurDisplay($('statTotal'), ms);
  applyStatDurDisplay($('statBest'), best);
  $('statCount').textContent = count;
  updateDlcTotals();
  updateHltbComparison();
  if (typeof syncOverlayStatus === 'function') syncOverlayStatus();
}

function renderSessionTabs(g) {
  const bar = $('sessionsTabBar'); if(!bar) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  bar.textContent = '';

  if (!bar._wheelInit) {
    bar._wheelInit = true;
    bar.addEventListener('wheel', (e) => {
      // Touchpad horizontal gestures produce deltaX. Let the browser handle touchpad scrolling natively with full kinetic physics!
      if (Math.abs(e.deltaX) > 0) {
        return;
      }
      // If it's a discrete physical mouse wheel tick or Shift key is held, map deltaY to horizontal scroll
      const isMouseWheel = e.deltaMode !== 0 || Math.abs(e.deltaY) >= 30 || e.shiftKey;
      if (isMouseWheel && e.deltaY !== 0) {
        e.preventDefault();
        bar.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }

  const targets = [
    { id: 'overall', name: dict.dlc_overall },
    { id: null, name: dict.dlc_main_game }
  ];
  if (g.dlcs && g.dlcs.length) {
    g.dlcs.forEach(d => {
      targets.push({ id: d.id, name: d.name });
    });
  }

  targets.forEach(t => {
    const tab = document.createElement('button');
    tab.className = 'session-tab' + (sessionFilterTab === t.id ? ' active' : '');
    
    const count = g.sessions.filter(s => {
      if (t.id === 'overall') return true;
      if (t.id === null) return !s.dlcId;
      return s.dlcId === t.id;
    }).length;

    const labelSpan = document.createElement('span');
    labelSpan.className = 'session-tab-label';
    labelSpan.textContent = t.name;

    const countBadge = document.createElement('span');
    countBadge.className = 'session-tab-count';
    countBadge.textContent = String(count);

    tab.appendChild(labelSpan);
    tab.appendChild(countBadge);
    tab.addEventListener('click', () => {
      sessionFilterTab = t.id;
      renderSessionList();
      renderStats();
      renderSidebar();
    });
    bar.appendChild(tab);
  });
}

function updateSelectCount() {
  const countEl = $('selectCountText'); if (!countEl) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  countEl.textContent = dict.selected_count.replace('COUNT', selectedSessionIds.size);
  
  const selectAllCb = $('selectAllSessionsCheckbox');
  if (selectAllCb) {
    const g = gameById(selectedId);
    if (g) {
      const { list: sessionsToRender } = getFilteredAndSortedSessions(g);
      const allSelected = sessionsToRender.length > 0 && sessionsToRender.every(s => selectedSessionIds.has(s.id));
      selectAllCb.checked = allSelected;
    }
  }
}

function updateDlcSelectCount() {
  const countEl = $('selectDlcCountText'); if (!countEl) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  countEl.textContent = dict.selected_count.replace('COUNT', selectedDlcIds.size);
  
  const selectAllCb = $('selectAllDlcsCheckbox');
  if (selectAllCb) {
    const g = gameById(selectedId);
    if (g && g.dlcs) {
      const allSelected = g.dlcs.length > 0 && g.dlcs.every(d => selectedDlcIds.has(d.id));
      selectAllCb.checked = allSelected;
    } else {
      selectAllCb.checked = false;
    }
  }
}

function getSessionTimeParts(s) {
  if (!s.startTs) return { dateStr: '', startTime: '', endTime: null, endPrefix: null, startTimeFull: '', endTimeFull: null };
  const startD = new Date(s.startTs);
  const lang = settings.lang || 'tr';
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.tr;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  
  const startDateKey = toLocalDateKey(startD);
  const tKey = todayKey();
  const yKey = yesterdayKey();
  
  let dateStr = '';
  if (startDateKey === tKey) {
    const fullDate = startD.toLocaleDateString(locale, { day: 'numeric', month: 'long', weekday: 'short' });
    dateStr = `${dict.date_today} • ${fullDate}`;
  } else if (startDateKey === yKey) {
    const fullDate = startD.toLocaleDateString(locale, { day: 'numeric', month: 'long', weekday: 'short' });
    dateStr = `${dict.date_yesterday} • ${fullDate}`;
  } else {
    dateStr = startD.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', weekday: 'short' });
  }

  let endTs = s.endTs;
  if (!endTs && s.durationMs) {
    endTs = new Date(startD.getTime() + s.durationMs).toISOString();
  }
  const startTime = startD.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  
  const startTimeFull = startD.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  let endTime = null;
  let endTimeFull = null;
  let endPrefix = null;
  if (endTs) {
    const endD = new Date(endTs);
    endTime = endD.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    endTimeFull = endD.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const endDateKey = toLocalDateKey(endD);
    if (startDateKey !== endDateKey) {
      endPrefix = endD.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
    }
  }

  return { dateStr, startTime, endTime, endPrefix, startTimeFull, endTimeFull };
}

function renderSessionList() {
  const g = gameById(selectedId); if(!g) return;
  const el=$('sessionList');
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  el.textContent = '';

  renderSessionTabs(g);

  const { tabTotal, list: sessionsToRender } = getFilteredAndSortedSessions(g);
  syncSessionFilterBarUI(tabTotal);

  if(!sessionsToRender.length) {
    const emptyState = document.createElement('div');
    emptyState.className = 'empty-state';
    emptyState.id = 'emptyState';
    
    const emptyIcon = document.createElement('div');
    emptyIcon.className = 'empty-icon-wrapper glass-gray';
    emptyIcon.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline>
        <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path>
      </svg>`;
    
    const p = document.createElement('p');
    const isFilteredEmpty = tabTotal > 0 && hasActiveSessionFilters();
    p.dataset.i18n = isFilteredEmpty ? 'no_sessions_filtered' : 'no_sessions';
    p.textContent = isFilteredEmpty ? (dict.no_sessions_filtered || dict.no_sessions) : dict.no_sessions;
    
    emptyState.appendChild(emptyIcon);
    emptyState.appendChild(p);
    el.appendChild(emptyState);
    updateSelectCount();
    return;
  }
  
  sessionsToRender.forEach((s,i)=>{
    const div=document.createElement('div');
    div.className='session-item';
    if (isMultiSelectMode) {
      div.style.cursor = 'pointer';
    }
    
    const num = document.createElement('div');
    num.className = 's-num';
    num.textContent = sessionSortMode === 'date-desc' ? `#${sessionsToRender.length-i}` : `#${i+1}`;
    
    const info = document.createElement('div');
    info.className = 's-info';
    
    const timeParts = getSessionTimeParts(s);

    const dateRow = document.createElement('div');
    dateRow.className = 's-date-row';
    
    const dateTitle = document.createElement('span');
    dateTitle.className = 's-date-title';
    dateTitle.textContent = timeParts.dateStr;
    dateRow.appendChild(dateTitle);

    if (s.dlcId) {
      const dlc = g.dlcs && g.dlcs.find(d => d.id === s.dlcId);
      if (dlc) {
        const badge = document.createElement('span');
        badge.className = 's-dlc-badge';
        if (dlc.image) {
          const badgeImg = document.createElement('img');
          badgeImg.className = 's-dlc-badge-img';
          badgeImg.src = resolveHltbImage(dlc.image);
          badgeImg.alt = '';
          attachImageWithRetry(badgeImg, () => {
            badgeImg.style.display = 'none';
            if (!badge.querySelector('.s-dlc-badge-icon')) {
              const badgeIcon = document.createElement('span');
              badgeIcon.className = 's-dlc-badge-icon';
              badgeIcon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>`;
              badge.insertBefore(badgeIcon, badge.firstChild);
            }
          });
          badge.appendChild(badgeImg);
        } else {
          const badgeIcon = document.createElement('span');
          badgeIcon.className = 's-dlc-badge-icon';
          badgeIcon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>`;
          badge.appendChild(badgeIcon);
        }
        const badgeName = document.createElement('span');
        badgeName.className = 's-dlc-badge-name';
        badgeName.textContent = dlc.name;
        badge.appendChild(badgeName);
        dateRow.appendChild(badge);
      }
    } else if (g.dlcs && g.dlcs.length > 0 && sessionFilterTab === 'overall') {
      const badge = document.createElement('span');
      badge.className = 's-dlc-badge s-main-badge';
      const mainIconUrl = getGameIconUrl(g);
      if (mainIconUrl) {
        const badgeImg = document.createElement('img');
        badgeImg.className = 's-dlc-badge-img';
        badgeImg.src = mainIconUrl;
        badgeImg.alt = '';
        attachImageWithRetry(badgeImg, () => {
          badgeImg.style.display = 'none';
        });
        badge.appendChild(badgeImg);
      }
      const badgeName = document.createElement('span');
      badgeName.className = 's-dlc-badge-name';
      badgeName.textContent = dict.dlc_main_game;
      badge.appendChild(badgeName);
      dateRow.appendChild(badge);
    }
    info.appendChild(dateRow);

    const timeRow = document.createElement('div');
    timeRow.className = 's-time-row';
    let timeRangeInner = `<span class="s-time-val">${timeParts.startTime}</span>`;
    if (timeParts.endTime) {
      const endLabel = timeParts.endPrefix ? `${timeParts.endPrefix} ${timeParts.endTime}` : timeParts.endTime;
      timeRangeInner += `
        <span class="s-time-arrow">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="5" y1="12" x2="19" y2="12"></line>
            <polyline points="12 5 19 12 12 19"></polyline>
          </svg>
        </span>
        <span class="s-time-val">${endLabel}</span>
      `;
    }
    timeRow.innerHTML = `
      <svg class="s-time-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
      </svg>
      <div class="s-time-range">${timeRangeInner}</div>
    `;
    if (timeParts.startTimeFull) {
      if (timeParts.endTimeFull) {
        const endFullLabel = timeParts.endPrefix ? `${timeParts.endPrefix} ${timeParts.endTimeFull}` : timeParts.endTimeFull;
        timeRow.dataset.tooltip = `${timeParts.startTimeFull} → ${endFullLabel}`;
      } else {
        timeRow.dataset.tooltip = timeParts.startTimeFull;
      }
    }
    info.appendChild(timeRow);

    const sessionNotes = typeof getSessionNotes === 'function' ? getSessionNotes(s) : (s.note ? [{ id: 'legacy-note', text: s.note }] : []);
    if (sessionNotes.length > 0) {
      const notesList = document.createElement('div');
      notesList.className = 's-notes-list';
      sessionNotes.forEach(noteItem => {
        const noteRow = document.createElement('div');
        noteRow.className = 's-note-row';
        noteRow.dataset.tooltipKey = 'tt_session_note';
        noteRow.innerHTML = `
          <svg class="s-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
          </svg>`;
        const noteText = document.createElement('span');
        noteText.className = 's-note-text';
        noteText.textContent = noteItem.text;
        noteRow.appendChild(noteText);
        if (!isMultiSelectMode) {
          noteRow.addEventListener('click', e => {
            e.stopPropagation();
            if (typeof openSessionNoteModal === 'function') {
              openSessionNoteModal(s, noteItem.id);
            } else if (typeof window.openSessionNoteModal === 'function') {
              window.openSessionNoteModal(s, noteItem.id);
            }
          });
        }
        notesList.appendChild(noteRow);
      });
      info.appendChild(notesList);
    }
    
    const dur = document.createElement('div');
    dur.className = 's-dur';
    dur.textContent = fmtSessionDur(s.durationMs);
    if (Math.max(0, s.durationMs || 0) >= 60000) {
      dur.dataset.tooltip = fmtDurFull(s.durationMs);
    }
    
    const del = document.createElement('button');
    del.className = 's-del';
    del.dataset.sid = s.id;
    del.title = settings.lang==='tr'?'Sil':'Delete';
    del.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="3,6 5,6 21,6"/><path d="M19,6l-1,14H6L5,6"/>
        <path d="M10,11v6"/><path d="M14,11v6"/><path d="M9,6V4h6v2"/>
      </svg>`;
    
    del.addEventListener('click', e=>{
      e.stopPropagation();
      showConfirm(dict.confirm_delete_session_title, dict.confirm_delete_session_text, ()=>{
        const gi=games.findIndex(x=>x.id===selectedId);
        if(gi<0) return;
        const undoSnap = snapshotGames();
        games[gi].sessions=games[gi].sessions.filter(x=>x.id!==s.id);
        saveGames(); renderSessionList(); renderStats(); renderSidebar();
        showUndoToast(dict.toast_session_deleted, undoSnap);
      });
    });

    const noteBtn = document.createElement('button');
    noteBtn.className = 's-note-btn' + (sessionNotes.length > 0 ? ' has-note' : '');
    noteBtn.dataset.tooltipKey = 'tt_session_note';
    noteBtn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
        <polyline points="14 2 14 8 20 8"></polyline>
        <line x1="16" y1="13" x2="8" y2="13"></line>
        <line x1="16" y1="17" x2="8" y2="17"></line>
      </svg>`;
    if (sessionNotes.length > 1) {
      const countBadge = document.createElement('span');
      countBadge.className = 's-note-count';
      countBadge.textContent = String(sessionNotes.length);
      noteBtn.appendChild(countBadge);
    }
    noteBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (typeof openSessionNoteModal === 'function') {
        openSessionNoteModal(s);
      } else if (typeof window.openSessionNoteModal === 'function') {
        window.openSessionNoteModal(s);
      }
    });

    const edit = document.createElement('button');
    edit.className = 's-edit';
    edit.title = settings.lang === 'tr' ? 'Oturumu Düzenle' : 'Edit Session';
    edit.dataset.tooltipKey = 'tt_edit_session';
    edit.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
        <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4z"></path>
      </svg>`;
      
    edit.addEventListener('click', e => {
      e.stopPropagation();
      if (typeof openEditSessionModal === 'function') {
        openEditSessionModal(s);
      } else if (typeof window.openEditSessionModal === 'function') {
        window.openEditSessionModal(s);
      }
    });

    if (isMultiSelectMode) {
      const checkboxWrapper = document.createElement('div');
      checkboxWrapper.className = 'session-item-checkbox-wrapper';
      const checkbox = document.createElement('div');
      checkbox.className = 'session-item-checkbox' + (selectedSessionIds.has(s.id) ? ' checked' : '');
      checkboxWrapper.appendChild(checkbox);
      div.prepend(checkboxWrapper);

      div.addEventListener('click', e => {
        if (selectedSessionIds.has(s.id)) {
          selectedSessionIds.delete(s.id);
        } else {
          selectedSessionIds.add(s.id);
        }
        renderSessionList();
        updateSelectCount();
      });
    }
    
    div.appendChild(num);
    div.appendChild(info);
    div.appendChild(dur);
    if (!isMultiSelectMode) {
      const actions = document.createElement('div');
      actions.className = 's-actions';
      actions.appendChild(noteBtn);
      actions.appendChild(edit);
      actions.appendChild(del);
      div.appendChild(actions);
    }
    el.appendChild(div);
  });
  updateSelectCount();
}

function applyDlcTotalDisplay(totalEl, ms) {
  applyDurationDisplay(totalEl, ms, fmtSessionDur, 1);
}

function updateDlcTotals() {
  const g = gameById(selectedId); if (!g) return;
  const el = $('dlcList'); if (!el) return;
  const expectedCount = 1 + (g.dlcs ? g.dlcs.length : 0);
  const totalEls = el.querySelectorAll('.dlc-item-total[data-dlc-target]');
  if (el.dataset.gameId !== String(g.id) || totalEls.length !== expectedCount) {
    renderDlcSection();
    return;
  }
  totalEls.forEach(totalEl => {
    const targetKey = totalEl.dataset.dlcTarget;
    const dlcId = targetKey === '__main__' ? null : targetKey;
    applyDlcTotalDisplay(totalEl, filteredTotalMs(g, dlcId));
  });
}

function renderDlcSection() {
  const g = gameById(selectedId); if(!g) return;
  const el = $('dlcList'); if(!el) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  el.textContent = '';
  el.dataset.gameId = String(g.id);

  const activeDlc = g.activeDlcId || null;
  updateTimerActiveTarget();

  // 1. Main Game Target
  const mainItem = document.createElement('div');
  mainItem.className = 'dlc-item' + (activeDlc === null ? ' active' : '');
  
  if (isDlcMultiSelectMode) {
    mainItem.style.opacity = '0.5';
    mainItem.style.pointerEvents = 'none';
  }
  
  const mainRadio = document.createElement('div');
  mainRadio.className = 'dlc-item-radio';
  mainItem.appendChild(mainRadio);

  const mainCoverWrapper = document.createElement('div');
  mainCoverWrapper.className = 'dlc-item-cover-wrapper';
  const mainCoverUrl = getGameIconUrl(g);
  if (mainCoverUrl) {
    const mainImg = document.createElement('img');
    mainImg.className = 'dlc-item-cover';
    mainImg.src = mainCoverUrl;
    mainImg.alt = '';
    attachImageWithRetry(mainImg, () => {
      mainImg.style.display = 'none';
      const ph = mainCoverWrapper.querySelector('.dlc-item-cover-placeholder');
      if (ph) ph.style.display = 'flex';
    });
    mainCoverWrapper.appendChild(mainImg);
  }
  const mainPlaceholder = document.createElement('div');
  mainPlaceholder.className = 'dlc-item-cover-placeholder';
  if (mainCoverUrl) mainPlaceholder.style.display = 'none';
  mainPlaceholder.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 12h4m-2-2v4m10-2h.01"/></svg>`;
  mainCoverWrapper.appendChild(mainPlaceholder);
  mainItem.appendChild(mainCoverWrapper);

  const mainName = document.createElement('div');
  mainName.className = 'dlc-item-name';
  mainName.textContent = dict.dlc_main_game;
  mainItem.appendChild(mainName);

  const mainTotal = document.createElement('div');
  mainTotal.className = 'dlc-item-total';
  mainTotal.dataset.dlcTarget = '__main__';
  applyDlcTotalDisplay(mainTotal, filteredTotalMs(g, null));
  mainItem.appendChild(mainTotal);

  mainItem.addEventListener('click', async () => {
    if (activeGameId === g.id && activeState) {
      toast(settings.lang === 'tr' ? 'Oturum çalışırken hedef değiştirilemez!' : 'Cannot change target during a running session!');
      return;
    }
    await setActiveDlc(g.id, null);
    sessionFilterTab = null;
    renderDlcSection();
    renderSessionList();
    renderStats();
    renderSidebar();
    renderHltbSection();
    notifyOverlayTargetChanged();
  });

  el.appendChild(mainItem);

  // 2. Custom DLCs
  if (g.dlcs && g.dlcs.length) {
    g.dlcs.forEach(d => {
      const item = document.createElement('div');
      item.className = 'dlc-item' + (activeDlc === d.id ? ' active' : '');

      if (isDlcMultiSelectMode) {
        const checkboxWrapper = document.createElement('div');
        checkboxWrapper.className = 'session-item-checkbox-wrapper';
        checkboxWrapper.style.marginRight = '8px';
        const checkbox = document.createElement('div');
        checkbox.className = 'session-item-checkbox' + (selectedDlcIds.has(d.id) ? ' checked' : '');
        checkboxWrapper.appendChild(checkbox);
        item.appendChild(checkboxWrapper);
      } else {
        const radio = document.createElement('div');
        radio.className = 'dlc-item-radio';
        item.appendChild(radio);
      }

      const dlcCoverWrapper = document.createElement('div');
      dlcCoverWrapper.className = 'dlc-item-cover-wrapper';
      const dlcCoverUrl = d.image ? resolveHltbImage(d.image) : null;
      if (dlcCoverUrl) {
        const dlcImg = document.createElement('img');
        dlcImg.className = 'dlc-item-cover';
        dlcImg.src = dlcCoverUrl;
        dlcImg.alt = '';
        attachImageWithRetry(dlcImg, () => {
          dlcImg.style.display = 'none';
          const ph = dlcCoverWrapper.querySelector('.dlc-item-cover-placeholder');
          if (ph) ph.style.display = 'flex';
        });
        dlcCoverWrapper.appendChild(dlcImg);
      }
      const dlcPlaceholder = document.createElement('div');
      dlcPlaceholder.className = 'dlc-item-cover-placeholder';
      if (dlcCoverUrl) dlcPlaceholder.style.display = 'none';
      dlcPlaceholder.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>`;
      dlcCoverWrapper.appendChild(dlcPlaceholder);
      item.appendChild(dlcCoverWrapper);

      const name = document.createElement('div');
      name.className = 'dlc-item-name';
      name.textContent = d.name;
      item.appendChild(name);

      const total = document.createElement('div');
      total.className = 'dlc-item-total';
      total.dataset.dlcTarget = d.id;
      applyDlcTotalDisplay(total, filteredTotalMs(g, d.id));
      item.appendChild(total);

      if (!isDlcMultiSelectMode) {
        const del = document.createElement('button');
        del.className = 'dlc-item-del';
        del.title = dict.confirm_delete_dlc_title;
        del.innerHTML = `
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3,6 5,6 21,6"/><path d="M19,6l-1,14H6L5,6"/>
            <path d="M10,11v6"/><path d="M14,11v6"/><path d="M9,6V4h6v2"/>
          </svg>`;

        del.addEventListener('click', e => {
          e.stopPropagation();
          if (activeGameId === g.id && activeState) {
            toast(settings.lang === 'tr' ? 'Oturum çalışırken DLC silinemez!' : 'Cannot delete DLC during a running session!');
            return;
          }
          showConfirm(dict.confirm_delete_dlc_title, dict.confirm_delete_dlc_text, async () => {
            const undoSnap = snapshotGames();
            await deleteDlc(g.id, d.id);
            if (sessionFilterTab === d.id) {
              sessionFilterTab = 'overall';
            }
            renderDlcSection();
            renderSessionList();
            renderStats();
            renderSidebar();
            notifyOverlayTargetChanged();
            showUndoToast(dict.toast_dlc_deleted, undoSnap);
          });
        });
        item.appendChild(del);
      }

      if (isDlcMultiSelectMode) {
        item.addEventListener('click', () => {
          if (selectedDlcIds.has(d.id)) {
            selectedDlcIds.delete(d.id);
          } else {
            selectedDlcIds.add(d.id);
          }
          renderDlcSection();
          updateDlcSelectCount();
        });
      } else {
        item.addEventListener('click', async () => {
          if (activeGameId === g.id && activeState) {
            toast(settings.lang === 'tr' ? 'Oturum çalışırken hedef değiştirilemez!' : 'Cannot change target during a running session!');
            return;
          }
          await setActiveDlc(g.id, d.id);
          sessionFilterTab = d.id;
          renderDlcSection();
          renderSessionList();
          renderStats();
          renderSidebar();
          renderHltbSection();
          notifyOverlayTargetChanged();
        });
      }

      el.appendChild(item);
    });
  }

  // Auto-sync DLC cover images and HLTB data in background if missing
  if (g.hltbData && g.hltbData.id && g.dlcs && g.dlcs.length && window.electronAPI && window.electronAPI.fetchHltbDlcs) {
    const missingData = g.dlcs.some(d => !d.hltbUnlinked && (!d.image || !d.hltbData || !d.hltbData.main));
    if (missingData && !g._dlcSyncAttempted) {
      g._dlcSyncAttempted = true;
      window.electronAPI.fetchHltbDlcs(g.hltbData.id).then(async (dlcList) => {
        g._dlcSyncing = false;
        if (dlcList && dlcList.length) {
          let updated = false;
          dlcList.forEach(item => {
            const dlcName = (typeof item === 'string' ? item : item.name).trim().toLowerCase();
            const cleanItem = dlcName.replace(/[^a-z0-9]/g, '');
            const targetDlc = g.dlcs.find(d => {
              const nameLower = (d.name || '').trim().toLowerCase();
              if (nameLower === dlcName) return true;
              const cleanD = nameLower.replace(/[^a-z0-9]/g, '');
              return cleanD === cleanItem || cleanD.includes(cleanItem) || cleanItem.includes(cleanD);
            });
            if (targetDlc && !targetDlc.hltbUnlinked) {
              if (item.image && (!targetDlc.image || targetDlc.image !== item.image)) {
                targetDlc.image = item.image;
                updated = true;
              }
              if (item.comp_main || item.comp_plus || item.comp_100 || item.id) {
                if (!targetDlc.hltbData || !targetDlc.hltbData.main || !targetDlc.hltbData.id) {
                  targetDlc.hltbData = {
                    id: item.id,
                    name: item.name,
                    main: item.comp_main || 0,
                    plus: item.comp_plus || 0,
                    completionist: item.comp_100 || 0,
                    image: item.image || targetDlc.image,
                    rating: item.review_score || 0
                  };
                  updated = true;
                }
              }
            }
          });
          if (updated) {
            await saveGames();
            if (selectedId === g.id) {
              renderDlcSection();
              renderHltbSection();
            }
          }
        }
      }).catch(() => { g._dlcSyncing = false; });
    }
  }

  updateDlcSelectCount();
}

async function renderRatings(g) {
  const container = $('hltbRatingsContainer');
  if (!container) return;

  const mItem = $('ratingMetacritic');
  const iItem = $('ratingIgn');
  const ocItem = $('ratingOpencritic');
  
  const mVal = $('valMetacritic');
  const iVal = $('valIgn');
  const ocVal = $('valOpencritic');

  if (!g.hltbData) {
    container.style.display = 'none';
    return;
  }
  container.style.display = 'flex';

  const updateMetacriticBadge = (item, valEl, metascore, userscore) => {
    if ((metascore === null || metascore === undefined) && (userscore === null || userscore === undefined)) {
      item.style.display = 'none';
      return;
    }
    item.style.display = 'flex';
    
    let text = '';
    let scoreForColor = null;
    let isUserScoreForColor = false;
    
    if (metascore !== null && metascore !== undefined) {
      text += metascore;
      scoreForColor = metascore;
    }
    if (userscore !== null && userscore !== undefined) {
      if (text) text += ' / ';
      text += userscore.toFixed(1);
      if (scoreForColor === null) {
        scoreForColor = userscore;
        isUserScoreForColor = true;
      }
    }
    
    valEl.textContent = text;
    
    let percent = 0;
    if (scoreForColor !== null) {
      percent = isUserScoreForColor ? scoreForColor * 10 : scoreForColor;
    }
    
    item.style.borderColor = '';
    valEl.style.color = '';
  };

  const updateIgnBadge = (item, valEl, score) => {
    if (score === null || score === undefined) {
      item.style.display = 'none';
      return;
    }
    item.style.display = 'flex';
    valEl.textContent = score;
    item.style.borderColor = '';
    valEl.style.color = '';
  };

  const updateOpencriticBadge = (item, valEl, score, percent) => {
    if (score === null || score === undefined) {
      item.style.display = 'none';
      return;
    }
    item.style.display = 'flex';
    let text = score.toString();
    if (percent !== null && percent !== undefined) {
      text += ` / ${percent}%`;
    }
    valEl.textContent = text;
    item.style.borderColor = '';
    valEl.style.color = '';
  };

  mItem.onclick = () => {
    if (g.ratings && g.ratings.url) {
      if (isElectron) window.electronAPI.openExternal(g.ratings.url);
    } else {
      const url = `https://www.metacritic.com/search/game/${encodeURIComponent(g.hltbData.name || g.name)}/results`;
      if (isElectron) window.electronAPI.openExternal(url);
    }
  };
  
  iItem.onclick = () => {
    if (g.ratings && g.ratings.ignUrl) {
      if (isElectron) window.electronAPI.openExternal(g.ratings.ignUrl);
    } else {
      const url = `https://www.google.com/search?q=${encodeURIComponent((g.hltbData.name || g.name) + ' IGN review')}`;
      if (isElectron) window.electronAPI.openExternal(url);
    }
  };

  ocItem.onclick = () => {
    if (g.ratings && g.ratings.opencriticUrl) {
      if (isElectron) window.electronAPI.openExternal(g.ratings.opencriticUrl);
    } else {
      const url = `https://search.yahoo.com/search?q=site:opencritic.com/game+${encodeURIComponent(g.hltbData.name || g.name)}`;
      if (isElectron) window.electronAPI.openExternal(url);
    }
  };

  const hasSubdomainIgn = g.ratings && g.ratings.ignUrl && !/^https?:\/\/(?:www\.)?ign\.com/i.test(g.ratings.ignUrl);
  const hasOpencritic = g.ratings && (g.ratings.opencriticScore !== undefined || g.ratings.opencriticUrl !== undefined);

  if (g.ratings && !hasSubdomainIgn && hasOpencritic) {
    updateMetacriticBadge(mItem, mVal, g.ratings.metascore, g.ratings.userscore);
    updateIgnBadge(iItem, iVal, g.ratings.ignscore);
    updateOpencriticBadge(ocItem, ocVal, g.ratings.opencriticScore, g.ratings.opencriticPercent);
  } else {
    mItem.style.display = 'none';
    iItem.style.display = 'none';
    ocItem.style.display = 'none';

    if (g._fetchingRatings) return;
    g._fetchingRatings = true;

    try {
      const ratings = await window.electronAPI.fetchGameRatings(g.hltbData.name || g.name);
      g.ratings = ratings || { metascore: null, userscore: null, ignscore: null, url: null, ignUrl: null, opencriticScore: null, opencriticPercent: null, opencriticUrl: null };
      await saveGames();
      
      if (selectedId === g.id) {
        renderRatings(g);
      }
    } catch (e) {
      console.error('Failed to fetch ratings:', e);
    } finally {
      delete g._fetchingRatings;
    }
  }
}

let activeHltbGoal = 'main';

function formatHltbSecondsCompact(seconds, dict) {
  if (!seconds || seconds <= 0) return '--';
  const totalMins = Math.round(seconds / 60);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0 && mins > 0) return `${hours}${dict.dur_hour} ${mins}${dict.dur_min}`;
  if (hours > 0) return `${hours}${dict.dur_hour}`;
  return `${Math.max(1, mins)}${dict.dur_min}`;
}

function updateHltbComparison() {
  const g = gameById(selectedId);
  if (!g) return;
  const activeDlc = g.activeDlcId ? g.dlcs?.find(d => d.id === g.activeDlcId) : null;
  const currentHltb = activeDlc ? activeDlc.hltbData : g.hltbData;
  const container = $('hltbTimesContainer');
  const pctEl = $('hltbPct');
  const remEl = $('hltbRemaining');
  if (!currentHltb || !container) return;

  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const locale = (settings.lang || 'tr') === 'tr' ? 'tr-TR' : 'en-US';
  const playedSec = Math.floor(filteredTotalMs(g, activeDlc ? activeDlc.id : null) / 1000);

  const goals = [
    { key: 'main', seconds: Number(currentHltb.main) || 0, trackId: 'hltbMainTrack', fillId: 'hltbMainFill' },
    { key: 'plus', seconds: Number(currentHltb.plus) || 0, trackId: 'hltbPlusTrack', fillId: 'hltbPlusFill' },
    { key: 'completionist', seconds: Number(currentHltb.completionist) || 0, trackId: 'hltb100Track', fillId: 'hltb100Fill' }
  ];

  const maxGoalSec = Math.max(...goals.map(x => x.seconds), 0);
  let selectedGoal = goals.find(x => x.key === activeHltbGoal && x.seconds > 0) || goals.find(x => x.seconds > 0) || goals[0];
  activeHltbGoal = selectedGoal.key;

  goals.forEach(goal => {
    const btn = container.querySelector(`.hltb-time-card[data-hltb-goal="${goal.key}"]`);
    const track = $(goal.trackId);
    const fill = $(goal.fillId);
    const isPressed = goal.key === activeHltbGoal;
    if (btn) {
      btn.setAttribute('aria-pressed', String(isPressed));
      btn.disabled = goal.seconds <= 0;
    }
    if (track) {
      const widthPct = maxGoalSec > 0 && goal.seconds > 0 ? Math.max(12, (goal.seconds / maxGoalSec) * 100) : 100;
      track.style.setProperty('--track-width', `${widthPct.toFixed(2)}%`);
    }
    if (fill) {
      const ratio = goal.seconds > 0 ? Math.min(100, (playedSec / goal.seconds) * 100) : 0;
      fill.style.transform = `scaleX(${ratio / 100})`;
    }
  });

  if (pctEl && remEl) {
    if (selectedGoal.seconds > 0) {
      const pctVal = (playedSec / selectedGoal.seconds) * 100;
      const pctStr = pctVal.toLocaleString(locale, { maximumFractionDigits: 1 });
      pctEl.textContent = (settings.lang || 'tr') === 'tr' ? `%${pctStr}` : `${pctStr}%`;
      if (playedSec < selectedGoal.seconds) {
        const leftText = formatHltbSecondsCompact(selectedGoal.seconds - playedSec, dict);
        remEl.textContent = `${leftText} ${dict.hltb_remaining || 'kaldı'}`;
      } else if (playedSec === selectedGoal.seconds) {
        remEl.textContent = dict.hltb_goal_reached || 'Hedefe ulaşıldı';
      } else {
        const overText = formatHltbSecondsCompact(playedSec - selectedGoal.seconds, dict);
        remEl.textContent = `${overText} ${dict.hltb_exceeded || 'aşıldı'}`;
      }
    } else {
      pctEl.textContent = '--';
      remEl.textContent = '';
    }
  }
}

function initHltbGoalSelector() {
  const container = $('hltbTimesContainer');
  if (!container || container._goalSelectorInit) return;
  container._goalSelectorInit = true;
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('.hltb-time-card[data-hltb-goal]');
    if (!btn || btn.disabled) return;
    activeHltbGoal = btn.dataset.hltbGoal;
    updateHltbComparison();
  });
}

function renderHltbSection() {
  const g = gameById(selectedId); if(!g) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const compareWrap = $('hltbCompare');
  const container = $('hltbTimesContainer');
  const emptyState = $('hltbEmptyState');
  const unlinkBtn = $('hltbUnlinkBtn');
  const linkRule = $('hltbLinkRule');
  const titleEl = $('hltbGameTitle');
  const nameEl = $('hltbGameTitleName');
  const imgEl = $('hltbGameImage');
  const headerTitleEl = $('hltbHeaderTitle');
  const labelEl = titleEl ? titleEl.querySelector('.hltb-matched-label') : null;

  initHltbGoalSelector();

  const activeDlc = g.activeDlcId ? g.dlcs?.find(d => d.id === g.activeDlcId) : null;
  const currentHltb = activeDlc ? activeDlc.hltbData : g.hltbData;

  // Auto-resolve active DLC HLTB data in background if missing
  if (activeDlc && !activeDlc.hltbData && !activeDlc.hltbUnlinked && !activeDlc._hltbAttempted) {
    activeDlc._hltbAttempted = true;
    (async () => {
      try {
        let foundData = null;
        const imageIdMatch = activeDlc.image ? String(activeDlc.image).match(/^(\d+)_/) : null;
        const candidateId = activeDlc.hltbId || (imageIdMatch ? imageIdMatch[1] : null);
        if (candidateId && window.electronAPI && window.electronAPI.fetchHltbGameDetails) {
          foundData = await window.electronAPI.fetchHltbGameDetails(candidateId);
        }

        if (!foundData && g.hltbData && g.hltbData.id && window.electronAPI && window.electronAPI.fetchHltbDlcs) {
          const dlcList = await window.electronAPI.fetchHltbDlcs(g.hltbData.id);
          if (dlcList && dlcList.length) {
            const cleanDlcName = activeDlc.name.toLowerCase().replace(/[^a-z0-9]/g, '');
            const match = dlcList.find(x => {
              const cleanItem = x.name.toLowerCase().replace(/[^a-z0-9]/g, '');
              return cleanItem === cleanDlcName || cleanItem.includes(cleanDlcName) || cleanDlcName.includes(cleanItem);
            });
            if (match) {
              foundData = {
                id: match.id,
                name: match.name,
                main: match.comp_main || 0,
                plus: match.comp_plus || 0,
                completionist: match.comp_100 || 0,
                image: match.image || activeDlc.image,
                rating: match.review_score || 0
              };
            }
          }
        }

        if (!foundData && window.electronAPI && window.electronAPI.fetchHltbTime) {
          const searchResults = await window.electronAPI.fetchHltbTime(`${g.name} ${activeDlc.name}`);
          const resMatch = searchResults && searchResults.length ? searchResults[0] : null;
          if (resMatch) {
            foundData = {
              id: resMatch.game_id,
              name: resMatch.game_name,
              main: resMatch.comp_main || 0,
              plus: resMatch.comp_plus || 0,
              completionist: resMatch.comp_100 || 0,
              image: resMatch.game_image || activeDlc.image,
              rating: resMatch.review_score || 0
            };
          }
        }

        if (foundData) {
          activeDlc.hltbData = foundData;
          if (foundData.image && !activeDlc.image) {
            activeDlc.image = foundData.image;
          }
          await saveGames();
          if (selectedId === g.id && g.activeDlcId === activeDlc.id) {
            renderHltbSection();
            renderDlcSection();
          }
        }
      } catch (err) {
        console.warn('Could not auto-resolve DLC HLTB data:', err);
      } finally {
        delete activeDlc._resolvingHltb;
      }
    })();
  }

  if (currentHltb) {
    if (compareWrap) compareWrap.style.display = 'grid';
    container.style.display = 'grid';
    emptyState.style.display = 'none';
    unlinkBtn.style.display = 'inline-flex';
    if (linkRule) linkRule.style.display = 'inline-block';

    const hltbUrl = currentHltb.id ? 'https://howlongtobeat.com/game/' + currentHltb.id : 'https://howlongtobeat.com';
    const openHltb = () => {
      if (window.electronAPI && window.electronAPI.openExternal) {
        window.electronAPI.openExternal(hltbUrl);
      }
    };
    const openHltbMain = () => {
      if (window.electronAPI && window.electronAPI.openExternal) {
        window.electronAPI.openExternal('https://howlongtobeat.com');
      }
    };

    if (headerTitleEl) {
      headerTitleEl.style.cursor = 'pointer';
      headerTitleEl.onclick = openHltbMain;
    }
    if (imgEl) {
      imgEl.style.cursor = 'pointer';
      imgEl.onclick = openHltb;
    }
    if (nameEl) {
      nameEl.style.cursor = 'pointer';
      nameEl.onclick = openHltb;
    }

    if (titleEl) {
      titleEl.style.display = 'flex';
      if (labelEl) {
        labelEl.textContent = activeDlc 
          ? (dict.hltb_dlc_matched_label || (settings.lang === 'tr' ? 'DLC Eşleşmesi' : 'DLC Match'))
          : (dict.hltb_matched_label || (settings.lang === 'tr' ? 'HowLongToBeat Eşleşmesi' : 'HowLongToBeat Match'));
        labelEl.classList.toggle('is-dlc', Boolean(activeDlc));
      }
      if (nameEl) nameEl.textContent = currentHltb.name || (activeDlc ? activeDlc.name : g.name) || '';
      
      const ratingsContainer = $('hltbRatingsContainer');
      if (ratingsContainer) {
        if (activeDlc) {
          ratingsContainer.style.display = 'none';
        } else {
          renderRatings(g);
        }
      }
      
      const coverImage = currentHltb.image || (activeDlc ? activeDlc.image : null);
      if (imgEl) {
        if (coverImage) {
          let imageUrl = '';
          if (coverImage.startsWith('http')) {
            imageUrl = coverImage;
          } else if (coverImage.startsWith('/')) {
            imageUrl = 'https://howlongtobeat.com' + coverImage;
          } else {
            imageUrl = 'https://howlongtobeat.com/games/' + coverImage;
          }
          imgEl.src = imageUrl;
          imgEl.style.display = 'block';
        } else {
          imgEl.src = '';
          imgEl.style.display = 'none';
        }
      }
    }
    $('hltbLinkBtn').innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"></path>
      </svg>
      <span data-i18n="hltb_update">${dict.hltb_update || (settings.lang === 'tr' ? 'Güncelle' : 'Update')}</span>
    `;

    $('hltbMainTime').textContent = formatHltbSecondsCompact(currentHltb.main, dict);
    $('hltbPlusTime').textContent = formatHltbSecondsCompact(currentHltb.plus, dict);
    $('hltb100Time').textContent = formatHltbSecondsCompact(currentHltb.completionist, dict);
    updateHltbComparison();
  } else {
    if (compareWrap) compareWrap.style.display = 'none';
    container.style.display = 'none';
    emptyState.style.display = 'flex';
    unlinkBtn.style.display = 'none';
    if (linkRule) linkRule.style.display = 'none';
    if (titleEl) titleEl.style.display = 'none';
    const ratingsContainer = $('hltbRatingsContainer');
    if (ratingsContainer) ratingsContainer.style.display = 'none';

    if (headerTitleEl) {
      headerTitleEl.style.cursor = 'default';
      headerTitleEl.onclick = null;
    }
    if (imgEl) {
      imgEl.style.cursor = 'default';
      imgEl.onclick = null;
    }
    if (nameEl) {
      nameEl.style.cursor = 'default';
      nameEl.onclick = null;
    }

    $('hltbLinkBtn').innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
      </svg>
      <span data-i18n="hltb_link_manually">${dict.hltb_link_manually || (settings.lang === 'tr' ? 'HLTB Eşleştir' : 'Match HLTB')}</span>
    `;
  }
}

function renderHltbSearchResults(results) {
  const el = $('hltbResultList');
  el.textContent = '';
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;

  if (!results || !results.length) {
    const p = document.createElement('p');
    p.className = 'scan-hint';
    p.dataset.i18n = 'hltb_no_results';
    p.textContent = dict.hltb_no_results;
    el.appendChild(p);
    return;
  }

  const g = gameById(selectedId);
  const activeDlc = g?.activeDlcId ? g.dlcs?.find(d => d.id === g.activeDlcId) : null;
  const currentHltbId = activeDlc ? activeDlc.hltbData?.id : g?.hltbData?.id;

  results.forEach(res => {
    const item = document.createElement('div');
    const isSelected = currentHltbId && String(currentHltbId) === String(res.game_id);
    item.className = 'hltb-result-item' + (isSelected ? ' selected' : '');
    
    // Cover image thumbnail
    if (res.game_image) {
      const img = document.createElement('img');
      img.className = 'hltb-result-item-img';
      let imageUrl = '';
      if (res.game_image.startsWith('http')) {
        imageUrl = res.game_image;
      } else if (res.game_image.startsWith('/')) {
        imageUrl = 'https://howlongtobeat.com' + res.game_image;
      } else {
        imageUrl = 'https://howlongtobeat.com/games/' + res.game_image;
      }
      img.src = imageUrl;
      item.appendChild(img);
    }
    
    const info = document.createElement('div');
    info.className = 'hltb-result-info';
    
    const title = document.createElement('span');
    title.className = 'hltb-result-title';
    title.textContent = res.game_name;
    info.appendChild(title);
    
    const subtitle = document.createElement('span');
    subtitle.className = 'hltb-result-subtitle';
    const release = res.release_world ? `, ${res.release_world}` : '';
    const platform = res.profile_platform ? ` (${res.profile_platform})` : '';
    subtitle.textContent = `${res.game_type}${release}${platform}`;
    info.appendChild(subtitle);
    
    item.appendChild(info);
    
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hltb-result-btn' + (isSelected ? ' is-selected' : '');
    btn.innerHTML = isSelected 
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="12" height="12"><polyline points="20 6 9 17 4 12"/></svg> <span>${dict.selected || (settings.lang === 'tr' ? 'Seçildi' : 'Selected')}</span>`
      : `<span>${dict.select || (settings.lang === 'tr' ? 'Seç' : 'Select')}</span>`;
    item.appendChild(btn);
    
    item.addEventListener('click', async () => {
      // Immediate tactile feedback
      el.querySelectorAll('.hltb-result-item').forEach(x => {
        x.classList.remove('selected');
        const otherBtn = x.querySelector('.hltb-result-btn');
        if (otherBtn) {
          otherBtn.className = 'hltb-result-btn';
          otherBtn.innerHTML = `<span>${dict.select || (settings.lang === 'tr' ? 'Seç' : 'Select')}</span>`;
        }
      });
      item.classList.add('selected');
      btn.className = 'hltb-result-btn is-selected';
      btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="12" height="12"><polyline points="20 6 9 17 4 12"/></svg> <span>${dict.selected || (settings.lang === 'tr' ? 'Seçildi' : 'Selected')}</span>`;

      const hltbData = {
        id: res.game_id,
        name: res.game_name,
        main: res.comp_main,
        plus: res.comp_plus,
        completionist: res.comp_100,
        image: res.game_image,
        rating: res.review_score
      };

      if (activeDlc) {
        await updateDlcHltbData(selectedId, activeDlc.id, hltbData);
      } else {
        await updateGameHltbData(selectedId, hltbData);
        
        try {
          const dlcList = await window.electronAPI.fetchHltbDlcs(hltbData.id);
          if (dlcList && dlcList.length > 0) {
            const game = gameById(selectedId);
            if (game) {
              if (!game.dlcs) game.dlcs = [];
              let changedCount = 0;
              dlcList.forEach(item => {
                const dlcName = (typeof item === 'string' ? item : item.name).trim();
                const dlcImage = (typeof item === 'object' && item.image) ? item.image : null;
                const existing = game.dlcs.find(d => d.name.toLowerCase().trim() === dlcName.toLowerCase());
                if (!existing) {
                  game.dlcs.push({
                    id: genId(),
                    name: dlcName,
                    image: dlcImage,
                    hltbData: {
                      id: item.id,
                      name: dlcName,
                      main: item.comp_main || 0,
                      plus: item.comp_plus || 0,
                      completionist: item.comp_100 || 0,
                      image: dlcImage,
                      rating: item.review_score || 0
                    },
                    createdTs: new Date().toISOString()
                  });
                  changedCount++;
                } else {
                  let dlcUpdated = false;
                  if (!existing.image && dlcImage) {
                    existing.image = dlcImage;
                    dlcUpdated = true;
                  }
                  if (!existing.hltbData || !existing.hltbData.main) {
                    existing.hltbData = {
                      id: item.id,
                      name: dlcName,
                      main: item.comp_main || 0,
                      plus: item.comp_plus || 0,
                      completionist: item.comp_100 || 0,
                      image: dlcImage || existing.image,
                      rating: item.review_score || 0
                    };
                    dlcUpdated = true;
                  }
                  if (dlcUpdated) changedCount++;
                }
              });
              if (changedCount > 0) {
                await saveGames();
                renderDlcSection();
                renderSessionList();
              }
            }
          }
        } catch (e) {
          console.error('Failed to populate DLCs on manual link:', e);
        }
      }

      if (!activeDlc) syncGameCoverColor(selectedId);
      await new Promise(r => setTimeout(r, 220));
      closeHltbModal();
      renderDlcSection();
      renderHltbSection();
      renderSidebar();
      renderSessionList();
      renderGameHeader();
      toast(dict.toast_hltb_linked);
    });
    
    el.appendChild(item);
  });
  refreshSidebarHoverTooltip();
}

function renderScanList(procs) {
  const el = $('scanList');
  el.textContent = '';
  procs.forEach(p => {
    const item = document.createElement('div');
    item.className = 'scan-item';
    item.dataset.exe = p.name;
    item.dataset.name = p.name.replace(/\.exe$/i, '');
    item.dataset.path = p.path || '';
    
    const nameSpan = document.createElement('span');
    nameSpan.className = 'scan-item-name';
    nameSpan.textContent = p.title ? `${p.title} (${p.name})` : p.name;
    
    const pidSpan = document.createElement('span');
    pidSpan.className = 'scan-item-pid';
    pidSpan.textContent = `PID ${p.pid}`;
    
    item.appendChild(nameSpan);
    item.appendChild(pidSpan);
    
    item.addEventListener('click', () => {
      el.querySelectorAll('.scan-item').forEach(x => x.classList.remove('selected'));
      item.classList.add('selected');
      scanSelectedExe  = item.dataset.exe;
      scanSelectedName = item.dataset.name;
      scanSelectedPath = item.dataset.path;
      $('newGameName').value = p.title || formatProcessName(scanSelectedExe);
      $('newGameName').dispatchEvent(new Event('input'));
    });
    
    el.appendChild(item);
  });
  refreshSidebarHoverTooltip();
}

// ─── Custom Context Menu ──────────────────────────────────────────────────────
let currentContextMenuGameId = null;

function showCustomContextMenu(e, gameId) {
  currentContextMenuGameId = gameId;
  const menu = $('gameContextMenu');
  if (!menu) return;

  menu.classList.remove('hidden');
  
  // Position menu - dynamically measured
  const menuWidth = menu.offsetWidth || 230;
  const menuHeight = menu.offsetHeight || 380;
  let left = e.clientX;
  let top = e.clientY;
  
  if (left + menuWidth > window.innerWidth) {
    left = window.innerWidth - menuWidth - 10;
  }
  if (top + menuHeight > window.innerHeight) {
    top = window.innerHeight - menuHeight - 10;
  }
  
  if (left < 10) left = 10;
  if (top < 10) top = 10;
  
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  
  // Animation
  menu.style.opacity = '0';
  menu.style.transform = 'scale(0.95)';
  menu.style.pointerEvents = 'none';
  
  menu.offsetHeight; // trigger reflow
  
  menu.style.transition = 'transform 0.12s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.12s cubic-bezier(0.16, 1, 0.3, 1)';
  menu.style.opacity = '1';
  menu.style.transform = 'scale(1)';
  menu.style.pointerEvents = 'auto';
  
  e.stopPropagation();
}

function hideCustomContextMenu() {
  const menu = $('gameContextMenu');
  if (menu && !menu.classList.contains('hidden')) {
    menu.style.opacity = '0';
    menu.style.transform = 'scale(0.95)';
    menu.style.pointerEvents = 'none';
    setTimeout(() => {
      if (menu.style.opacity === '0') {
        menu.classList.add('hidden');
      }
    }, 120);
  }
}

// Bind custom context menu click actions
if (isElectron) {
  const menuEl = $('gameContextMenu');
  if (menuEl) {
    menuEl.querySelectorAll('.context-menu-item').forEach(item => {
      item.addEventListener('click', async (e) => {
        e.stopPropagation();
        const action = item.dataset.action;
        const gameId = currentContextMenuGameId;
        hideCustomContextMenu();
        if (!gameId) return;
        
        const g = gameById(gameId);
        if (!g) return;
        
        switch (action) {
          case 'launch':
            await handleLaunchGame(g);
            break;
          case 'open-location':
            await handleOpenLocation(g);
            break;
          case 'change-icon':
            await handleChangeIcon(g);
            break;
          case 'reset-icon':
            await handleResetIcon(g);
            break;
          case 'change-color':
            await handleChangeColor(g);
            break;
          case 'rename':
            await handleRenameGame(g);
            break;

          case 'clear-sessions':
            await handleClearSessions(g);
            break;
          case 'delete':
            await handleDeleteGame(g);
            break;
        }
      });
    });
    
    window.addEventListener('click', hideCustomContextMenu);
    window.addEventListener('blur', hideCustomContextMenu);
    window.addEventListener('resize', hideCustomContextMenu);
  }
}

async function handleLaunchGame(g) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (activeGameId === g.id) {
    toast(settings.lang === 'tr' ? 'Oyun zaten çalışıyor!' : 'Game is already running!');
    return;
  }
  let exePath = g.path;
  if (!exePath && g.exe) {
    exePath = await window.electronAPI.findProcessPath(g.exe);
    if (exePath) {
      g.path = exePath;
      await saveGames();
    }
  }
  if (!exePath) {
    toast(settings.lang === 'tr' ? 'Lütfen oyunun .exe dosyasını seçin' : 'Please select the game .exe file');
    const selectedPath = await window.electronAPI.selectExePath();
    if (selectedPath) {
      g.path = selectedPath;
      await saveGames();
      exePath = selectedPath;
    }
  }
  if (exePath) {
    const ok = await window.electronAPI.launchGame(exePath);
    if (ok) {
      toast(dict.toast_game_opened.replace('NAME', g.name));
    } else {
      toast(settings.lang === 'tr' ? 'Oyun başlatılamadı' : 'Failed to launch game');
    }
  }
}

async function handleOpenLocation(g) {
  let exePath = g.path;
  if (!exePath && g.exe) {
    exePath = await window.electronAPI.findProcessPath(g.exe);
    if (exePath) {
      g.path = exePath;
      await saveGames();
    }
  }
  if (!exePath) {
    toast(settings.lang === 'tr' ? 'Oyun dosya yolu bulunamadı' : 'Game file path not found');
    return;
  }
  const ok = await window.electronAPI.openFileLocation(exePath);
  if (!ok) {
    toast(settings.lang === 'tr' ? 'Klasör açılamadı' : 'Failed to open folder');
  }
}

async function handleChangeIcon(g) {
  const result = await window.electronAPI.selectCustomIcon();
  if (result && result.icon) {
    await updateGameIcon(g.id, result.icon, result.path, true);
    renderSidebar();
    if (selectedId === g.id) {
      renderGameHeader();
    }
    syncGameCoverColor(g.id);
    toast(settings.lang === 'tr' ? 'Simge güncellendi' : 'Icon updated');
  }
}

async function handleResetIcon(g) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  
  // If the path is an image file (corrupted by the custom icon bug), clear it
  if (g.path && /\.(png|jpg|jpeg|gif|ico|bmp|webp)$/i.test(g.path)) {
    g.path = '';
  }

  // 1. Delete custom icon flags to reset back to default
  delete g.isCustomIcon;
  delete g.icon;
  g.iconAttempted = false;

  // 2. Try fetching HLTB first and filling it
  let hltbSuccess = false;
  try {
    const results = await window.electronAPI.fetchHltbTime(g.name);
    if (results && results.length > 0) {
      const res = results[0];
      g.hltbData = {
        id: res.game_id,
        name: res.game_name,
        main: res.comp_main,
        plus: res.comp_plus,
        completionist: res.comp_100,
        image: res.game_image,
        rating: res.review_score
      };
      hltbSuccess = true;
      
      // Fetch DLCs in background
      try {
        const dlcList = await window.electronAPI.fetchHltbDlcs(res.game_id);
        if (dlcList && dlcList.length > 0) {
          if (!g.dlcs) g.dlcs = [];
          dlcList.forEach(item => {
            const dlcName = (typeof item === 'string' ? item : item.name).trim();
            const dlcImage = (typeof item === 'object' && item.image) ? item.image : null;
            const existing = g.dlcs.find(d => d.name.toLowerCase().trim() === dlcName.toLowerCase());
            if (!existing) {
              g.dlcs.push({
                id: genId(),
                name: dlcName,
                image: dlcImage,
                createdTs: new Date().toISOString()
              });
            } else if (!existing.image && dlcImage) {
              existing.image = dlcImage;
            }
          });
        }
      } catch (dlcErr) {
        console.error('Failed to fetch DLCs on icon reset:', dlcErr);
      }
    }
  } catch (err) {
    console.error('Failed to fetch HLTB data on icon reset:', err);
  }

  // 3. Fallback to extracting the EXE system icon if HLTB failed
  if (!hltbSuccess) {
    let exePath = g.path;
    if (!exePath && g.exe) {
      exePath = await window.electronAPI.findProcessPath(g.exe);
      if (exePath) {
        g.path = exePath;
      }
    }
    
    if (exePath && isElectron) {
      const iconDataUrl = await window.electronAPI.getFileIcon(exePath);
      if (iconDataUrl) {
        g.icon = iconDataUrl;
        g.iconAttempted = true;
      }
    }
  }

  await saveGames();
  
  renderSidebar();
  if (selectedId === g.id) {
    renderGameHeader();
    renderHltbSection();
    renderDlcSection();
    renderStats();
    renderSessionList();
  }
  
  syncGameCoverColor(g.id, { resetIfNoCover: true });
  toast(settings.lang === 'tr' ? 'Simge orijinal sistem simgesine sıfırlandı' : 'Icon reset to system icon');
}

const COLOR_WHEEL_SIZE = 216;
const COLOR_WHEEL_CENTER = 108;
const COLOR_WHEEL_RADIUS = 98;

let wheelBaseCanvas = null;
let wheelBaseDpr = 0;
let colorPickerEventsBound = false;
let colorPickerGameId = null;
let colorPickerCustomSession = null;
let colorPickerOriginalColor = '';
let colorPickerOriginalIsCustom = false;
let colorPickerUsingCoverAuto = false;
let colorPickerDragOffset = { x: 0, y: 0 };
let pickerHsv = { h: 162, s: 1, v: 1 };

function buildWheelBaseCanvas(dpr) {
  if (wheelBaseCanvas && wheelBaseDpr === dpr) return wheelBaseCanvas;
  const physSize = Math.round(COLOR_WHEEL_SIZE * dpr);
  const off = document.createElement('canvas');
  off.width = physSize;
  off.height = physSize;
  const ctx = off.getContext('2d');
  const imgData = ctx.createImageData(physSize, physSize);
  const data = imgData.data;

  for (let py = 0; py < physSize; py++) {
    const ly = py / dpr - COLOR_WHEEL_CENTER;
    for (let px = 0; px < physSize; px++) {
      const lx = px / dpr - COLOR_WHEEL_CENTER;
      const dist = Math.hypot(lx, ly);
      if (dist > COLOR_WHEEL_RADIUS + 0.75) continue;
      const sat = Math.min(1, dist / COLOR_WHEEL_RADIUS);
      let deg = (Math.atan2(ly, lx) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      const { r, g, b } = hsvToRgb(deg, sat, 1);
      const alpha = dist <= COLOR_WHEEL_RADIUS - 0.5
        ? 255
        : Math.max(0, Math.round((COLOR_WHEEL_RADIUS + 0.5 - dist) * 255));
      const idx = (py * physSize + px) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = alpha;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  wheelBaseCanvas = off;
  wheelBaseDpr = dpr;
  return off;
}

function renderColorWheel() {
  const canvas = $('colorWheelCanvas');
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const physSize = Math.round(COLOR_WHEEL_SIZE * dpr);
  if (canvas.width !== physSize || canvas.height !== physSize) {
    canvas.width = physSize;
    canvas.height = physSize;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, physSize, physSize);

  const base = buildWheelBaseCanvas(dpr);
  ctx.drawImage(base, 0, 0);

  if (pickerHsv.v < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(0, 0, 0, ${1 - pickerHsv.v})`;
    ctx.fillRect(0, 0, physSize, physSize);
    ctx.restore();
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.beginPath();
  ctx.arc(COLOR_WHEEL_CENTER, COLOR_WHEEL_CENTER, COLOR_WHEEL_RADIUS, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const rad = (pickerHsv.h * Math.PI) / 180;
  const rx = COLOR_WHEEL_CENTER + Math.cos(rad) * pickerHsv.s * COLOR_WHEEL_RADIUS;
  const ry = COLOR_WHEEL_CENTER + Math.sin(rad) * pickerHsv.s * COLOR_WHEEL_RADIUS;
  const { r, g, b } = hsvToRgb(pickerHsv.h, pickerHsv.s, pickerHsv.v);
  const hex = rgbToHex(r, g, b);

  ctx.beginPath();
  ctx.arc(rx, ry, 7.5, 0, Math.PI * 2);
  ctx.fillStyle = hex;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function syncColorPickerUI(skipField = null) {
  const { r, g, b } = hsvToRgb(pickerHsv.h, pickerHsv.s, pickerHsv.v);
  const hex = rgbToHex(r, g, b);
  const fullRgb = hsvToRgb(pickerHsv.h, pickerHsv.s, 1);
  const fullHex = rgbToHex(fullRgb.r, fullRgb.g, fullRgb.b);

  const track = $('colorBrightnessTrack');
  if (track) {
    track.style.background = `linear-gradient(90deg, #000000 0%, ${fullHex} 100%)`;
  }
  const thumb = $('colorBrightnessThumb');
  if (thumb) {
    thumb.style.left = `${(pickerHsv.v * 100).toFixed(2)}%`;
    thumb.style.background = hex;
  }
  const valEl = $('colorBrightnessVal');
  if (valEl && !valEl.querySelector('input')) {
    valEl.textContent = `${Math.round(pickerHsv.v * 100)}%`;
  }

  const liveSwatch = $('colorSwatchLive');
  if (liveSwatch) liveSwatch.style.background = hex;

  const box = $('colorPickerBox');
  if (box) {
    box.style.setProperty('--picker-color', hex);
    box.style.setProperty('--picker-contrast', getContrastTextColor(hex));
  }

  if (skipField !== 'hex') {
    const hexInput = $('colorHexInput');
    if (hexInput) hexInput.value = hex.toUpperCase();
  }
  if (skipField !== 'rgb') {
    if ($('colorInputR')) $('colorInputR').value = r;
    if ($('colorInputG')) $('colorInputG').value = g;
    if ($('colorInputB')) $('colorInputB').value = b;
  }

  const swatchesEl = $('colorPickerSwatches');
  if (swatchesEl) {
    swatchesEl.querySelectorAll('.color-preset-dot').forEach(btn => {
      const presetRgb = parseCssColorToRgb(btn.dataset.presetColor);
      const presetHex = presetRgb ? rgbToHex(presetRgb.r, presetRgb.g, presetRgb.b) : null;
      btn.classList.toggle('is-active', Boolean(!colorPickerUsingCoverAuto && presetHex && presetHex === hex));
    });
  }

  const autoBtn = $('colorPickerAutoBtn');
  if (autoBtn) {
    if (colorPickerCustomSession?.defaultColor) {
      const defRgb = parseCssColorToRgb(colorPickerCustomSession.defaultColor);
      const defHex = defRgb ? rgbToHex(defRgb.r, defRgb.g, defRgb.b) : null;
      autoBtn.classList.toggle('is-active', Boolean(defHex && defHex === hex));
    } else {
      const curGame = colorPickerGameId ? gameById(colorPickerGameId) : null;
      const coverRgb = curGame?.coverColor ? parseCssColorToRgb(curGame.coverColor) : null;
      const coverHex = coverRgb ? rgbToHex(coverRgb.r, coverRgb.g, coverRgb.b) : null;
      autoBtn.classList.toggle('is-active', Boolean(colorPickerUsingCoverAuto || (coverHex && coverHex === hex)));
    }
  }

  renderColorWheel();
  if (colorPickerGameId) {
    applyColorValueToUI(colorPickerGameId, hex);
  } else if (colorPickerCustomSession?.onChange) {
    colorPickerCustomSession.onChange(hex);
  }
}

function updateWheelFromPointer(e) {
  const canvas = $('colorWheelCanvas');
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const lx = (e.clientX - rect.left) * (COLOR_WHEEL_SIZE / rect.width) - COLOR_WHEEL_CENTER;
  const ly = (e.clientY - rect.top) * (COLOR_WHEEL_SIZE / rect.height) - COLOR_WHEEL_CENTER;
  const dist = Math.hypot(lx, ly);
  pickerHsv.s = Math.min(1, dist / COLOR_WHEEL_RADIUS);
  if (dist > 0.0001) {
    let deg = (Math.atan2(ly, lx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    pickerHsv.h = deg;
  }
  colorPickerUsingCoverAuto = false;
  syncColorPickerUI();
}

function updateBrightnessFromPointer(e) {
  const track = $('colorBrightnessTrack');
  if (!track) return;
  const rect = track.getBoundingClientRect();
  if (!rect.width) return;
  pickerHsv.v = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  colorPickerUsingCoverAuto = false;
  syncColorPickerUI();
}

function updateColorPickerAutoBtn(g) {
  const btn = $('colorPickerAutoBtn');
  if (!btn) return;
  const coverUrl = g ? getGameIconUrl(g) : null;
  if (!g || (!g.coverColor && !coverUrl)) {
    btn.style.display = 'none';
    return;
  }
  btn.style.display = 'flex';
  if (g.coverColor) {
    btn.style.setProperty('--auto-cover-color', g.coverColor);
  } else {
    btn.style.removeProperty('--auto-cover-color');
  }
}

function renderColorPickerSwatches(g) {
  const container = $('colorPickerSwatches');
  if (!container) return;
  container.textContent = '';

  PALETTE.forEach(pColor => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'color-preset-dot';
    dot.dataset.presetColor = pColor;
    dot.style.background = pColor;
    dot.addEventListener('click', () => {
      const rgb = parseCssColorToRgb(pColor);
      if (!rgb) return;
      pickerHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      colorPickerUsingCoverAuto = false;
      syncColorPickerUI();
    });
    container.appendChild(dot);
  });
}

async function saveColorPickerModal() {
  if (colorPickerCustomSession) {
    const { r, g: gr, b } = hsvToRgb(pickerHsv.h, pickerHsv.s, pickerHsv.v);
    const hex = rgbToHex(r, gr, b);
    const session = colorPickerCustomSession;
    colorPickerCustomSession = null;
    $('colorPickerOverlay')?.classList.remove('open');
    session.onSave?.(hex);
    return;
  }
  if (!colorPickerGameId) return;
  const targetId = colorPickerGameId;
  const g = gameById(targetId);
  const { r, g: gr, b } = hsvToRgb(pickerHsv.h, pickerHsv.s, pickerHsv.v);
  const currentHex = rgbToHex(r, gr, b);
  const useCoverAuto = !!(colorPickerUsingCoverAuto && g && g.coverColor);
  const finalColor = useCoverAuto ? g.coverColor : currentHex;

  colorPickerGameId = null;
  $('colorPickerOverlay')?.classList.remove('open');
  await setGameColor(targetId, finalColor, !useCoverAuto);
  applyColorValueToUI(targetId, finalColor);
}

function cancelColorPickerModal() {
  if (colorPickerCustomSession) {
    const session = colorPickerCustomSession;
    const orig = colorPickerOriginalColor;
    colorPickerCustomSession = null;
    $('colorPickerOverlay')?.classList.remove('open');
    session.onCancel?.(orig);
    return;
  }
  if (!colorPickerGameId) return;
  const targetId = colorPickerGameId;
  const origColor = colorPickerOriginalColor;
  colorPickerGameId = null;
  $('colorPickerOverlay')?.classList.remove('open');
  applyColorValueToUI(targetId, origColor);
}

function bindColorPickerEvents() {
  if (colorPickerEventsBound) return;
  colorPickerEventsBound = true;

  const canvas = $('colorWheelCanvas');
  if (canvas) {
    let draggingWheel = false;
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      draggingWheel = true;
      canvas.setPointerCapture(e.pointerId);
      updateWheelFromPointer(e);
    });
    canvas.addEventListener('pointermove', e => {
      if (draggingWheel) updateWheelFromPointer(e);
    });
    const stopWheel = e => {
      if (!draggingWheel) return;
      draggingWheel = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
    };
    canvas.addEventListener('pointerup', stopWheel);
    canvas.addEventListener('pointercancel', stopWheel);
  }

  const track = $('colorBrightnessTrack');
  if (track) {
    let draggingBright = false;
    track.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      draggingBright = true;
      track.setPointerCapture(e.pointerId);
      updateBrightnessFromPointer(e);
    });
    track.addEventListener('pointermove', e => {
      if (draggingBright) updateBrightnessFromPointer(e);
    });
    const stopBright = e => {
      if (!draggingBright) return;
      draggingBright = false;
      try { track.releasePointerCapture(e.pointerId); } catch {}
    };
    track.addEventListener('pointerup', stopBright);
    track.addEventListener('pointercancel', stopBright);
  }

  const brightValEl = $('colorBrightnessVal');
  if (brightValEl) {
    brightValEl.addEventListener('click', () => {
      if (brightValEl.querySelector('input')) return;
      const curPct = Math.round(pickerHsv.v * 100);
      const oldText = brightValEl.textContent;
      brightValEl.style.borderBottom = 'none';
      brightValEl.textContent = '';
      const input = document.createElement('input');
      input.type = 'number';
      input.className = 'setting-num-input';
      input.style.width = '54px';
      input.min = 0;
      input.max = 100;
      input.value = curPct;
      brightValEl.appendChild(input);
      input.focus();
      input.select();
      const saveBright = () => {
        input.removeEventListener('blur', saveBright);
        let pct = parseInt(input.value, 10);
        if (isNaN(pct)) pct = curPct;
        pct = Math.max(0, Math.min(100, pct));
        pickerHsv.v = pct / 100;
        brightValEl.innerHTML = '';
        brightValEl.textContent = `${pct}%`;
        brightValEl.style.borderBottom = '';
        syncColorPickerUI();
      };
      input.addEventListener('blur', saveBright);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveBright();
        else if (e.key === 'Escape') {
          input.removeEventListener('blur', saveBright);
          brightValEl.innerHTML = '';
          brightValEl.textContent = oldText;
          brightValEl.style.borderBottom = '';
        }
      });
      input.addEventListener('wheel', (e) => {
        e.preventDefault();
        let val = parseInt(input.value, 10);
        if (isNaN(val)) val = curPct;
        val = e.deltaY < 0 ? Math.min(100, val + 1) : Math.max(0, val - 1);
        input.value = val;
      }, { passive: false });
    });
  }

  const hexInput = $('colorHexInput');
  if (hexInput) {
    hexInput.addEventListener('input', () => {
      const raw = hexInput.value.trim();
      const norm = raw.startsWith('#') ? raw : '#' + raw;
      if (/^#[0-9a-f]{6}$/i.test(norm)) {
        const rgb = parseCssColorToRgb(norm);
        if (rgb) {
          pickerHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
          colorPickerUsingCoverAuto = false;
          syncColorPickerUI('hex');
        }
      }
    });
    const normalizeHex = () => {
      const raw = hexInput.value.trim();
      const norm = raw.startsWith('#') ? raw : '#' + raw;
      const rgb = parseCssColorToRgb(norm);
      if (rgb) {
        pickerHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        colorPickerUsingCoverAuto = false;
      }
      syncColorPickerUI();
    };
    hexInput.addEventListener('change', normalizeHex);
    hexInput.addEventListener('blur', normalizeHex);
    hexInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        normalizeHex();
        saveColorPickerModal();
      }
    });
  }

  const rgbInputs = [
    { el: $('colorInputR'), key: 'r' },
    { el: $('colorInputG'), key: 'g' },
    { el: $('colorInputB'), key: 'b' }
  ];
  rgbInputs.forEach(({ el }) => {
    if (!el) return;
    const applyRgb = (skipRgb) => {
      const clamp = v => Math.max(0, Math.min(255, Math.round(Number(v) || 0)));
      const r = clamp($('colorInputR')?.value);
      const g = clamp($('colorInputG')?.value);
      const b = clamp($('colorInputB')?.value);
      pickerHsv = rgbToHsv(r, g, b);
      colorPickerUsingCoverAuto = false;
      syncColorPickerUI(skipRgb ? 'rgb' : null);
    };
    el.addEventListener('input', () => applyRgb(true));
    el.addEventListener('blur', () => applyRgb(false));
    el.addEventListener('wheel', e => {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const cur = Math.max(0, Math.min(255, parseInt(el.value || '0', 10) || 0));
      el.value = Math.max(0, Math.min(255, cur + (e.deltaY < 0 ? step : -step)));
      applyRgb(true);
    }, { passive: false });
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyRgb(false);
        saveColorPickerModal();
      }
    });
  });

  $('colorSwatchOriginal')?.addEventListener('click', () => {
    const rgb = parseCssColorToRgb(colorPickerOriginalColor);
    if (!rgb) return;
    pickerHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    colorPickerUsingCoverAuto = !colorPickerOriginalIsCustom;
    syncColorPickerUI();
  });

  const header = $('colorPickerHeader');
  const box = $('colorPickerBox');
  if (header && box) {
    let draggingBox = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let baseOffsetX = 0;
    let baseOffsetY = 0;
    header.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      draggingBox = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      baseOffsetX = colorPickerDragOffset.x;
      baseOffsetY = colorPickerDragOffset.y;
      header.setPointerCapture(e.pointerId);
    });
    header.addEventListener('pointermove', e => {
      if (!draggingBox) return;
      colorPickerDragOffset = {
        x: baseOffsetX + (e.clientX - dragStartX),
        y: baseOffsetY + (e.clientY - dragStartY)
      };
      box.style.transform = `translate(${colorPickerDragOffset.x}px, ${colorPickerDragOffset.y}px)`;
    });
    const stopBox = e => {
      if (!draggingBox) return;
      draggingBox = false;
      try { header.releasePointerCapture(e.pointerId); } catch {}
    };
    header.addEventListener('pointerup', stopBox);
    header.addEventListener('pointercancel', stopBox);
  }

  $('colorPickerAutoBtn')?.addEventListener('click', async () => {
    if (colorPickerCustomSession?.defaultColor) {
      const rgb = parseCssColorToRgb(colorPickerCustomSession.defaultColor);
      if (!rgb) return;
      pickerHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      colorPickerUsingCoverAuto = false;
      syncColorPickerUI();
      return;
    }
    const btn = $('colorPickerAutoBtn');
    const g = colorPickerGameId ? gameById(colorPickerGameId) : null;
    if (!g) return;
    let autoColor = g.coverColor;
    if (!autoColor) {
      const coverUrl = getGameIconUrl(g);
      if (!coverUrl) return;
      if (btn) btn.disabled = true;
      try {
        autoColor = await extractCoverAccentColor(coverUrl);
        if (autoColor) {
          g.coverColor = autoColor;
          g.coverColorSource = coverUrl;
          updateColorPickerAutoBtn(g);
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    }
    if (!autoColor || colorPickerGameId !== g.id) return;
    const rgb = parseCssColorToRgb(autoColor);
    if (!rgb) return;
    pickerHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    colorPickerUsingCoverAuto = true;
    syncColorPickerUI();
  });

  $('colorPickerSave')?.addEventListener('click', saveColorPickerModal);
  $('colorPickerCancel')?.addEventListener('click', cancelColorPickerModal);
  $('colorPickerClose')?.addEventListener('click', cancelColorPickerModal);
  $('colorPickerOverlay')?.addEventListener('click', e => {
    if (e.target === $('colorPickerOverlay')) cancelColorPickerModal();
  });
}

function openColorPickerModal(g) {
  if (!g) return;
  bindColorPickerEvents();
  if (colorPickerCustomSession) cancelColorPickerModal();
  if (colorPickerGameId && colorPickerGameId !== g.id) {
    applyColorValueToUI(colorPickerGameId, colorPickerOriginalColor);
  }

  colorPickerCustomSession = null;
  colorPickerGameId = g.id;
  colorPickerOriginalColor = g.color || gameColor(Math.max(0, games.indexOf(g)));
  colorPickerOriginalIsCustom = !!g.isCustomColor;
  colorPickerUsingCoverAuto = !g.isCustomColor && !!g.coverColor && g.color === g.coverColor;
  colorPickerDragOffset = { x: 0, y: 0 };

  const box = $('colorPickerBox');
  if (box) box.style.transform = '';
  const nameEl = $('colorPickerGameName');
  if (nameEl) nameEl.textContent = g.name || '';
  const origSwatch = $('colorSwatchOriginal');
  if (origSwatch) origSwatch.style.background = colorPickerOriginalColor;
  const autoLabel = $('colorPickerAutoBtn')?.querySelector('.color-auto-reset-label');
  if (autoLabel) {
    const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
    autoLabel.textContent = dict.color_picker_reset_cover || 'Kapak Rengine Dön';
  }

  const rgb = parseCssColorToRgb(colorPickerOriginalColor);
  pickerHsv = rgb ? rgbToHsv(rgb.r, rgb.g, rgb.b) : { h: 162, s: 1, v: 1 };

  renderColorPickerSwatches(g);
  updateColorPickerAutoBtn(g);
  syncColorPickerUI();
  $('colorPickerOverlay')?.classList.add('open');
}

function openCustomColorPicker({ subtitle, initialColor, defaultColor, defaultLabel, onChange, onSave, onCancel }) {
  bindColorPickerEvents();
  if (colorPickerGameId || colorPickerCustomSession) {
    cancelColorPickerModal();
  }

  colorPickerGameId = null;
  colorPickerCustomSession = { defaultColor: defaultColor || null, onChange, onSave, onCancel };
  colorPickerOriginalColor = initialColor || '#ffffff';
  colorPickerOriginalIsCustom = true;
  colorPickerUsingCoverAuto = false;
  colorPickerDragOffset = { x: 0, y: 0 };

  const box = $('colorPickerBox');
  if (box) box.style.transform = '';
  const nameEl = $('colorPickerGameName');
  if (nameEl) nameEl.textContent = subtitle || '';
  const origSwatch = $('colorSwatchOriginal');
  if (origSwatch) origSwatch.style.background = colorPickerOriginalColor;

  const rgb = parseCssColorToRgb(colorPickerOriginalColor);
  pickerHsv = rgb ? rgbToHsv(rgb.r, rgb.g, rgb.b) : { h: 162, s: 1, v: 1 };

  renderColorPickerSwatches(null);

  const autoBtn = $('colorPickerAutoBtn');
  if (autoBtn) {
    if (defaultColor) {
      autoBtn.style.display = 'flex';
      autoBtn.style.setProperty('--auto-cover-color', defaultColor);
      const autoLabel = autoBtn.querySelector('.color-auto-reset-label');
      if (autoLabel) {
        const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
        autoLabel.textContent = defaultLabel || dict.color_picker_reset_default || 'Varsayılan Renge Dön';
      }
    } else {
      autoBtn.style.display = 'none';
    }
  }

  syncColorPickerUI();
  $('colorPickerOverlay')?.classList.add('open');
}

window.openColorPickerModal = openColorPickerModal;
window.openCustomColorPicker = openCustomColorPicker;
window.cancelColorPickerModal = cancelColorPickerModal;

async function handleChangeColor(g) {
  openColorPickerModal(g);
}

async function handleRenameGame(g) {
  const title = settings.lang === 'tr' ? 'Oyunu Yeniden Adlandır' : 'Rename Game';
  const label = settings.lang === 'tr' ? 'Yeni adı girin:' : 'Enter new name:';
  const defaultName = (g.hltbData && g.hltbData.name) ? g.hltbData.name : (g.exe ? formatProcessName(g.exe) : '');
  
  showPrompt(title, label, g.name, async (newName) => {
    if (newName && newName.trim()) {
      await renameGame(g.id, newName.trim());
      renderSidebar();
      if (selectedId === g.id) {
        renderGameHeader();
      }
      notifyOverlayTargetChanged();
      toast(settings.lang === 'tr' ? 'Oyun yeniden adlandırıldı' : 'Game renamed');
    }
  }, defaultName);
}



async function handleClearSessions(g) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  showConfirm(dict.confirm_clear_sessions_title, dict.confirm_clear_sessions_text.replace('COUNT', g.sessions.length), async () => {
    const undoSnap = snapshotGames();
    await clearGameSessions(g.id);
    renderSessionList();
    renderStats();
    renderSidebar();
    showUndoToast(dict.toast_sessions_cleared, undoSnap);
  });
}

async function handleDeleteGame(g) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  showConfirm(dict.confirm_delete_game_title, dict.confirm_delete_game_text.replace('NAME', g.name), async () => {
    if (activeGameId === g.id) {
      stopSession();
    }
    const undoSnap = snapshotGames();
    const wasSelected = selectedId === g.id;
    games = games.filter(x => x.id !== g.id);
    await saveGames();
    if (selectedId === g.id) {
      selectedId = null;
      $('gamePage').classList.add('hidden');
      $('welcomeScreen').classList.remove('hidden');
    }
    renderSidebar();
    window.appNavHistory?.prune();
    notifyOverlayTargetChanged();
    showUndoToast(dict.toast_game_deleted, undoSnap, wasSelected ? { reselectId: g.id } : {});
  });
}
