'use strict';

// ─── Constants ───────────────────────────────────────────────────────────────
const GAMES_KEY    = 'gtt_games_v4';
const STATE_KEY    = 'gtt_state_v4';
const SETTINGS_KEY = 'gtt_settings_v4';
const isElectron   = typeof window !== 'undefined' && !!window.electronAPI;
const _overlayLayout = (typeof require === 'function') ? require('./overlay-layout.js') : null;
const _DEFAULT_OVERLAY_SETTINGS = _overlayLayout
  ? _overlayLayout.DEFAULT_OVERLAY_SETTINGS
  : (typeof DEFAULT_OVERLAY_SETTINGS !== 'undefined' ? DEFAULT_OVERLAY_SETTINGS : {});
const _normalizeOverlaySettings = _overlayLayout
  ? _overlayLayout.normalizeOverlaySettings
  : (typeof normalizeOverlaySettings === 'function' ? normalizeOverlaySettings : (raw => ({ ..._DEFAULT_OVERLAY_SETTINGS, ...(raw || {}) })));
if (typeof window !== 'undefined') {
  window.updateDownloadedState = false;
  window.lastUpdateStatus = null;
}

const PALETTE = [
  'hsl(162,100%,48%)', 'hsl(200,100%,55%)', 'hsl(280,75%,62%)',
  'hsl(40,100%,52%)',  'hsl(0,80%,58%)',    'hsl(320,75%,60%)',
  'hsl(170,80%,48%)',  'hsl(55,95%,50%)',
];

const APP_THEME_PRESETS = [
  { id: 'neon-mint',        accent: '#00ffa3', bg: '#0c0e13', glow: '#7b4dff' },
  { id: 'one-dark-pro',     accent: '#61afef', bg: '#21252b', glow: '#c678dd' },
  { id: 'dracula',          accent: '#bd93f9', bg: '#1e1f29', glow: '#ff79c6' },
  { id: 'tokyo-night',      accent: '#7aa2f7', bg: '#16161e', glow: '#bb9af7' },
  { id: 'monokai-pro',      accent: '#ffd866', bg: '#221f22', glow: '#ff6188' },
  { id: 'nord',             accent: '#88c0d0', bg: '#242933', glow: '#81a1c1' },
  { id: 'catppuccin-mocha', accent: '#f5c2e7', bg: '#181825', glow: '#cba6f7' },
  { id: 'github-dark',      accent: '#58a6ff', bg: '#0d1117', glow: '#3fb950' }
];

const DEFAULT_APP_THEME = {
  preset: 'neon-mint',
  accent: '#00ffa3',
  bg: '#0c0e13',
  glow: '#7b4dff'
};

function _sanitizeHexColor(val, fallback) {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim().toLowerCase();
  }
  return fallback;
}

function normalizeAppTheme(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const accent = _sanitizeHexColor(src.accent, DEFAULT_APP_THEME.accent);
  const bg = _sanitizeHexColor(src.bg, DEFAULT_APP_THEME.bg);
  const glow = _sanitizeHexColor(src.glow, DEFAULT_APP_THEME.glow);
  const matched = APP_THEME_PRESETS.find(
    p => p.accent === accent && p.bg === bg && p.glow === glow
  );
  return {
    preset: matched ? matched.id : 'custom',
    accent,
    bg,
    glow
  };
}

function _hexToRgbObj(hex) {
  const clean = _sanitizeHexColor(hex, '#00ffa3').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

function _rgbToHslObj(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function applyAppTheme(themeObj) {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const t = normalizeAppTheme(themeObj || (settings && settings.theme));
  const root = document.documentElement;

  const accRgb = _hexToRgbObj(t.accent);
  const accHsl = _rgbToHslObj(accRgb.r, accRgb.g, accRgb.b);
  const bgRgb = _hexToRgbObj(t.bg);
  const bgHsl = _rgbToHslObj(bgRgb.r, bgRgb.g, bgRgb.b);
  const glowRgb = _hexToRgbObj(t.glow);

  root.style.setProperty('--accent', t.accent);
  root.style.setProperty('--accent-rgb', `${accRgb.r}, ${accRgb.g}, ${accRgb.b}`);
  root.style.setProperty('--accent-dim', `hsl(${accHsl.h}, ${accHsl.s}%, ${Math.max(18, accHsl.l - 15)}%)`);
  root.style.setProperty('--accent-glow', `rgba(${accRgb.r}, ${accRgb.g}, ${accRgb.b}, 0.25)`);
  root.style.setProperty('--glow2-rgb', `${glowRgb.r}, ${glowRgb.g}, ${glowRgb.b}`);
  root.style.setProperty('--bg', t.bg);

  if (bgHsl.l < 50) {
    root.dataset.themeMode = 'dark';
    root.style.setProperty('--titlebar-bg', `hsl(${bgHsl.h}, ${Math.min(100, bgHsl.s + 2)}%, ${Math.max(2, bgHsl.l + 1)}%)`);
    root.style.setProperty('--s1', `hsl(${bgHsl.h}, ${Math.max(4, bgHsl.s - 2)}%, ${Math.min(95, bgHsl.l + 4)}%)`);
    root.style.setProperty('--s2', `hsl(${bgHsl.h}, ${Math.max(4, bgHsl.s - 4)}%, ${Math.min(95, bgHsl.l + 8)}%)`);
    root.style.setProperty('--s3', `hsl(${bgHsl.h}, ${Math.max(4, bgHsl.s - 6)}%, ${Math.min(95, bgHsl.l + 13)}%)`);
    root.style.setProperty('--border', `hsl(${bgHsl.h}, ${Math.max(4, bgHsl.s - 5)}%, ${Math.min(90, bgHsl.l + 16)}%)`);
    root.style.setProperty('--text', `hsl(${bgHsl.h}, 15%, 95%)`);
    root.style.setProperty('--muted', `hsl(${bgHsl.h}, 12%, 56%)`);
  } else {
    root.dataset.themeMode = 'light';
    root.style.setProperty('--titlebar-bg', `hsl(${bgHsl.h}, ${Math.max(6, bgHsl.s)}%, ${Math.max(10, bgHsl.l - 4)}%)`);
    root.style.setProperty('--s1', `hsl(${bgHsl.h}, ${Math.max(6, bgHsl.s - 2)}%, ${Math.max(10, bgHsl.l - 5)}%)`);
    root.style.setProperty('--s2', `hsl(${bgHsl.h}, ${Math.max(6, bgHsl.s - 4)}%, ${Math.max(10, bgHsl.l - 9)}%)`);
    root.style.setProperty('--s3', `hsl(${bgHsl.h}, ${Math.max(6, bgHsl.s - 5)}%, ${Math.max(10, bgHsl.l - 14)}%)`);
    root.style.setProperty('--border', `hsl(${bgHsl.h}, ${Math.max(6, bgHsl.s - 4)}%, ${Math.max(15, bgHsl.l - 18)}%)`);
    root.style.setProperty('--text', `hsl(${bgHsl.h}, 22%, 14%)`);
    root.style.setProperty('--muted', `hsl(${bgHsl.h}, 14%, 42%)`);
  }

  if (typeof window !== 'undefined' && typeof window.refreshStatsPageIfOpen === 'function') {
    window.refreshStatsPageIfOpen();
  }
}

// ─── State ───────────────────────────────────────────────────────────────────
let games        = [];   // [{id,name,exe,color,sessions:[]}]
let settings = {
  afkTimeout: 600,
  altTabEnabled: true,
  altTabTimeout: 30,
  minSessionDuration: 60,
  autoSaveOnClose: true,
  startMinimized: false,
  autoLaunchOnGame: false,
  closeToTray: true,
  sidebarCollapsed: false,
  sidebarWidth: 240,
  lang: (typeof navigator !== 'undefined' && navigator.language && navigator.language.startsWith('tr')) ? 'tr' : 'en',
  theme: { ...DEFAULT_APP_THEME },
  overlay: _normalizeOverlaySettings({})
};
let selectedId   = null; // currently viewed game id
let activeGameId = null; // game that has a running session
let activeState  = null; // {startTs, runningMs, isPaused, isAutoPaused, lastTickTs}

let timerInterval    = null;
let addTabActive     = 'manual';
let scanSelectedExe  = null;
let scanSelectedName = null;
let scanSelectedPath = null;
let lastGameFocusedMs = 0;
let runningMsAtLastFocus = 0;
let appInitialized = false;
let lastForegroundProcName = '';

// ─── Helpers ─────────────────────────────────────────────────────────────────
const $  = id => document.getElementById(id);
const pad = n => String(n).padStart(2,'0');

function msToHMS(ms) {
  const t = Math.floor(ms/1000);
  return { h: Math.floor(t/3600), m: Math.floor((t%3600)/60), s: t%60 };
}
function getTranslationDict() {
  if (typeof TRANSLATIONS !== 'undefined') {
    return TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  }
  try {
    const i18n = require('./i18n.js');
    return i18n.TRANSLATIONS[settings.lang || 'tr'] || i18n.TRANSLATIONS.tr;
  } catch {
    return { dur_hour: 'sa', dur_min: 'dk', dur_sec: 'sn', date_today: 'Bugün', date_yesterday: 'Dün' };
  }
}

function fmtDur(ms) {
  const {h,m,s} = msToHMS(ms);
  const dict = getTranslationDict();
  if(h>0) return `${h}${dict.dur_hour} ${pad(m)}${dict.dur_min}`;
  if(m>0) return `${m}${dict.dur_min} ${pad(s)}${dict.dur_sec}`;
  return `${s}${dict.dur_sec}`;
}
function fmtSessionDur(ms) {
  const {h,m,s} = msToHMS(Math.max(0, ms || 0));
  const dict = getTranslationDict();
  if(h>0) return `${h}${dict.dur_hour} ${pad(m)}${dict.dur_min}`;
  if(m>0) return `${m}${dict.dur_min}`;
  return `${s}${dict.dur_sec}`;
}
function fmtDurFull(ms) {
  const {h,m,s} = msToHMS(Math.max(0, ms || 0));
  const dict = getTranslationDict();
  if(h>0) return `${h}${dict.dur_hour} ${pad(m)}${dict.dur_min} ${pad(s)}${dict.dur_sec}`;
  if(m>0) return `${m}${dict.dur_min} ${pad(s)}${dict.dur_sec}`;
  return `${s}${dict.dur_sec}`;
}
function fmtShort(ms) {
  const {h,m,s} = msToHMS(ms); return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
function parseDurationInput(str) {
  if (!str || typeof str !== 'string') return null;
  str = str.trim().toLowerCase();
  if (!str || str.includes('-')) return null;
  
  // Check for hh:mm:ss
  let m = str.match(/^(\d+):(\d+):(\d+)$/);
  if (m) {
    return ((parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) * 60 + parseInt(m[3], 10)) * 1000;
  }
  
  // Check for hh:mm
  m = str.match(/^(\d+):(\d+)$/);
  if (m) {
    return (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) * 60 * 1000;
  }
  
  // Parse combined units, e.g. "2h 30m" or "2sa 30dk" or "1.5h"
  let totalMs = 0;
  let hasMatch = false;
  let remaining = str;
  
  // Hours (supports 1.5h, 2.5saat, 1,5h)
  const hMatch = remaining.match(/(\d+(?:[.,]\d+)?)\s*(hours?|saat|sa|h)(?![a-z])/);
  if (hMatch) { 
    totalMs += Math.round(parseFloat(hMatch[1].replace(',', '.')) * 3600 * 1000); 
    hasMatch = true;
    remaining = remaining.replace(hMatch[0], ' ');
  }
  
  // Minutes
  const mMatch = remaining.match(/(\d+(?:[.,]\d+)?)\s*(minutes?|dakika|mins?|dk|m)(?![a-z])/);
  if (mMatch) { 
    totalMs += Math.round(parseFloat(mMatch[1].replace(',', '.')) * 60 * 1000); 
    hasMatch = true;
    remaining = remaining.replace(mMatch[0], ' ');
  }
  
  // Seconds
  const sMatch = remaining.match(/(\d+(?:[.,]\d+)?)\s*(seconds?|saniye|secs?|sn|s)(?![a-z])/);
  if (sMatch) { 
    totalMs += Math.round(parseFloat(sMatch[1].replace(',', '.')) * 1000); 
    hasMatch = true;
    remaining = remaining.replace(sMatch[0], ' ');
  }
  
  // If it is just a plain number of minutes
  if (!hasMatch && /^\d+$/.test(str)) {
    return parseInt(str, 10) * 60 * 1000;
  }
  
  return hasMatch && totalMs > 0 ? totalMs : null;
}
function toLocalDateKey(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
function todayKey() { return toLocalDateKey(new Date()); }
function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return toLocalDateKey(d);
}
function fmtDate(iso) {
  const d = new Date(iso), key = toLocalDateKey(d);
  const lang = settings.lang || 'tr';
  const dict = getTranslationDict();
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const time = d.toLocaleTimeString(locale, {hour:'2-digit',minute:'2-digit'});
  if(key === todayKey()) return `${dict.date_today} ${time}`;
  if(key === yesterdayKey()) return `${dict.date_yesterday} ${time}`;
  return d.toLocaleDateString(locale, {day:'2-digit',month:'short'})+' '+time;
}
function fmtSessionTime(s) {
  if (!s.startTs) return '';
  const startD = new Date(s.startTs);
  const lang = settings.lang || 'tr';
  const dict = getTranslationDict();
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  
  const startTimeStr = startD.toLocaleTimeString(locale, {hour:'2-digit',minute:'2-digit'});
  const startDateKey = toLocalDateKey(startD);
  const tKey = todayKey();
  const yKey = yesterdayKey();
  
  let datePrefix = '';
  if (startDateKey === tKey) {
    datePrefix = dict.date_today;
  } else if (startDateKey === yKey) {
    datePrefix = dict.date_yesterday;
  } else {
    datePrefix = startD.toLocaleDateString(locale, {day:'2-digit',month:'short'});
  }
  
  let endTs = s.endTs;
  if (!endTs && s.durationMs) {
    endTs = new Date(startD.getTime() + s.durationMs).toISOString();
  }
  
  if (!endTs) {
    return `${datePrefix} ${startTimeStr}`;
  }
  
  const endD = new Date(endTs);
  const endTimeStr = endD.toLocaleTimeString(locale, {hour:'2-digit',minute:'2-digit'});
  const endDateKey = toLocalDateKey(endD);
  
  if (startDateKey === endDateKey) {
    return `${datePrefix} ${startTimeStr} - ${endTimeStr}`;
  } else {
    let endDatePrefix = '';
    if (endDateKey === tKey) {
      endDatePrefix = dict.date_today;
    } else if (endDateKey === yKey) {
      endDatePrefix = dict.date_yesterday;
    } else {
      endDatePrefix = endD.toLocaleDateString(locale, {day:'2-digit',month:'short'});
    }
    return `${datePrefix} ${startTimeStr} - ${endDatePrefix} ${endTimeStr}`;
  }
}
function genId() { return Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
function esc(s)  { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function formatProcessName(procName) {
  if (!procName) return '';
  let name = procName.replace(/\.exe$/i, '');
  name = name.replace(/[_-]+/g, ' ');
  name = name.replace(/([a-z])([A-Z])/g, '$1 $2');
  name = name.replace(/([a-zA-Z])([0-9])/g, '$1 $2');
  name = name.replace(/([0-9])([a-zA-Z])/g, '$1 $2');
  name = name.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  name = name.replace(/\s+/g, ' ');
  return name.split(' ')
             .map(word => word.charAt(0).toUpperCase() + word.slice(1))
             .join(' ')
             .trim();
}
function initials(name) { return name.split(' ').map(w=>w[0]||'').join('').slice(0,2).toUpperCase()||'??'; }
function gameColor(idx) { return PALETTE[idx % PALETTE.length]; }
function gameById(id)   { return games.find(g=>g.id===id); }
function totalMs(g)     { return g.sessions.reduce((a,s)=>a+s.durationMs,0); }
function todayMs(g)     { const k=todayKey(); return g.sessions.filter(s=>s.dateKey===k).reduce((a,s)=>a+s.durationMs,0); }
function bestMs(g)      { return g.sessions.reduce((a,s)=>Math.max(a,s.durationMs),0); }

function filteredTotalMs(g, target) {
  if (target === 'overall') {
    return totalMs(g) + (activeGameId === g.id && activeState ? activeState.runningMs : 0);
  }
  return getDlcTotalMs(g, target);
}

function filteredTodayMs(g, target) {
  const k = todayKey();
  let activeSessionMs = 0;
  if (activeGameId === g.id && activeState) {
    const currentTarget = g.activeDlcId || null;
    if (target === 'overall' || currentTarget === target) {
      activeSessionMs = activeState.runningMs;
    }
  }
  const sessions = g.sessions.filter(s => s.dateKey === k && (target === 'overall' || (target === null ? !s.dlcId : s.dlcId === target)));
  return sessions.reduce((a, s) => a + s.durationMs, 0) + activeSessionMs;
}

function filteredBestMs(g, target) {
  let activeSessionMs = 0;
  if (activeGameId === g.id && activeState) {
    const currentTarget = g.activeDlcId || null;
    if (target === 'overall' || currentTarget === target) {
      activeSessionMs = activeState.runningMs;
    }
  }
  const sessions = g.sessions.filter(s => target === 'overall' || (target === null ? !s.dlcId : s.dlcId === target));
  const bestPrev = sessions.reduce((a, s) => Math.max(a, s.durationMs), 0);
  return Math.max(bestPrev, activeSessionMs);
}

function filteredSessionCount(g, target) {
  let activeCount = 0;
  if (activeGameId === g.id && activeState) {
    const currentTarget = g.activeDlcId || null;
    if (target === 'overall' || currentTarget === target) {
      activeCount = 1;
    }
  }
  const count = g.sessions.filter(s => target === 'overall' || (target === null ? !s.dlcId : s.dlcId === target)).length;
  return count + activeCount;
}

// ─── Polling Control sync ───────────────────────────────────────────────────
function updateWatchState() {
  if (isElectron && appInitialized) {
    const hasWatchableGames = games.some(g => g.exe);
    window.electronAPI.setWatchableGames(hasWatchableGames);
  }
}

// ─── Persist ─────────────────────────────────────────────────────────────────
async function saveGames() {
  localStorage.setItem(GAMES_KEY, JSON.stringify(games));
  if (isElectron) {
    await window.electronAPI.storeWrite(GAMES_KEY, JSON.stringify(games));
  }
  updateWatchState();
}

async function loadGames() {
  if (isElectron) {
    try {
      const data = await window.electronAPI.storeRead(GAMES_KEY);
      if (data) {
        games = JSON.parse(data) || [];
        updateWatchState();
        return;
      }
    } catch (e) {
      console.error('Failed to load games from disk:', e);
    }
  }
  try {
    games = JSON.parse(localStorage.getItem(GAMES_KEY)) || [];
  } catch {
    games = [];
  }
  updateWatchState();
}

async function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  if (isElectron) {
    await window.electronAPI.storeWrite(SETTINGS_KEY, JSON.stringify(settings));
  }
}

async function loadSettings() {
  let s = null;
  if (isElectron) {
    try {
      const data = await window.electronAPI.storeRead(SETTINGS_KEY);
      if (data) {
        s = JSON.parse(data);
      }
    } catch (e) {
      console.error('Failed to load settings from disk:', e);
    }
  }
  if (!s) {
    try {
      s = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    } catch {}
  }
  if (s) {
    const hasLegacyAltTab = s.altTabEnabled === undefined;
    const rawAltTabSec = s.altTabTimeout !== undefined ? parseInt(s.altTabTimeout, 10) : 30;
    const validAltTabSec = Number.isFinite(rawAltTabSec) ? Math.max(0, Math.min(600, rawAltTabSec)) : 30;
    const migratedAltTabEnabled = hasLegacyAltTab
      ? (s.altTabTimeout === undefined ? true : validAltTabSec > 0)
      : !!s.altTabEnabled;
    const migratedAltTabTimeout = (hasLegacyAltTab && validAltTabSec === 0) ? 30 : validAltTabSec;
    settings = {
      afkTimeout: 600,
      altTabEnabled: true,
      altTabTimeout: 30,
      minSessionDuration: 60,
      autoSaveOnClose: true,
      startMinimized: false,
      autoLaunchOnGame: false,
      closeToTray: true,
      sidebarCollapsed: false,
      sidebarWidth: 240,
      lang: navigator.language.startsWith('tr') ? 'tr' : 'en',
      ...s,
      altTabEnabled: migratedAltTabEnabled,
      altTabTimeout: migratedAltTabTimeout,
      theme: normalizeAppTheme(s.theme),
      overlay: _normalizeOverlaySettings(s.overlay)
    };
  }
  settings.theme = normalizeAppTheme(settings.theme);
  settings.overlay = _normalizeOverlaySettings(settings.overlay);
  if (isElectron) {
    window.electronAPI.setCloseToTray(settings.closeToTray !== false);
    if (window.electronAPI.setAutoLaunchOnGame) {
      window.electronAPI.setAutoLaunchOnGame(!!settings.autoLaunchOnGame);
    }
    if (window.electronAPI.updateOverlayConfig) {
      window.electronAPI.updateOverlayConfig(settings.overlay);
    }
  }
}

async function saveState() {
  if (!activeState || !activeGameId) {
    localStorage.removeItem(STATE_KEY);
    if (isElectron) {
      await window.electronAPI.storeWrite(STATE_KEY, '');
    }
    return;
  }
  const stateStr = JSON.stringify({
    ...activeState, activeGameId,
    lastTickTs: (activeState.isPaused || activeState.isAutoPaused) ? null : Date.now()
  });
  localStorage.setItem(STATE_KEY, stateStr);
  if (isElectron) {
    await window.electronAPI.storeWrite(STATE_KEY, stateStr);
  }
}

async function loadState() {
  try {
    let d = null;
    if (isElectron) {
      try {
        const data = await window.electronAPI.storeRead(STATE_KEY);
        if (data) d = JSON.parse(data);
      } catch (e) {
        console.error('Failed to load state from disk:', e);
      }
    }
    if (!d) {
      d = JSON.parse(localStorage.getItem(STATE_KEY));
    }
    if (!d) return false;
    
    // Discard state if the game no longer exists
    const g = games.find(x => x.id === d.activeGameId);
    if (!g) {
      localStorage.removeItem(STATE_KEY);
      if (isElectron) {
        await window.electronAPI.storeWrite(STATE_KEY, '');
      }
      return false;
    }
    
    // If there was an unsaved session when the app/PC closed, safely save it with its actual played time
    const minSessionMs = getMinSessionDurationMs();
    if (d.runningMs && d.runningMs > 0 && (minSessionMs === 0 || d.runningMs >= minSessionMs)) {
      const startD = d.startTs ? new Date(d.startTs) : new Date(Date.now() - d.runningMs);
      const endD = d.lastActiveTs ? new Date(d.lastActiveTs) : new Date(startD.getTime() + d.runningMs);
      if (!g.sessions) g.sessions = [];
      g.sessions.unshift({
        id: genId(),
        startTs: startD.toISOString(),
        endTs: endD.toISOString(),
        durationMs: d.runningMs,
        dateKey: toLocalDateKey(startD),
        dlcId: (d.activeDlcId !== undefined) ? d.activeDlcId : (g.activeDlcId || null)
      });
      g.sessions.sort((a, b) => new Date(b.startTs) - new Date(a.startTs));
      await saveGames();
    }

    // Always clear the pending active state so offline/shutdown time is never counted
    localStorage.removeItem(STATE_KEY);
    if (isElectron) {
      await window.electronAPI.storeWrite(STATE_KEY, '');
    }
    activeGameId = null;
    activeState = null;
    return false;
  } catch (err) {
    console.error('Error in loadState recovery:', err);
    return false;
  }
}

async function updateGameIcon(gameId, iconDataUrl, filePath, isCustom = false) {
  const g = gameById(gameId);
  if (!g) return;
  g.icon = iconDataUrl;
  if (isCustom) {
    g.isCustomIcon = true;
  }
  if (filePath && filePath.toLowerCase().endsWith('.exe') && !g.path) {
    g.path = filePath;
  }
  await saveGames();
}

async function resetGameIcon(gameId) {
  const g = gameById(gameId);
  if (!g) return;
  delete g.icon;
  g.iconAttempted = false;
  delete g.isCustomIcon;
  await saveGames();
}

async function renameGame(gameId, newName) {
  const g = gameById(gameId);
  if (!g) return;
  g.name = newName;
  await saveGames();
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  const d = max - min;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h: h % 360, s, l };
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

function relativeLuminance(r, g, b) {
  const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function extractAccentColorFromPixels(data, width, height) {
  if (!data || !data.length || !width || !height) return null;
  const MONO = 'hsl(210, 18%, 74%)';
  const bins = Array.from({ length: 36 }, () => ({ weight: 0, sin: 0, cos: 0, s: 0, l: 0 }));
  let opaqueCount = 0, chromaticCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      opaqueCount++;
      const edge = x < width * 0.08 || x >= width * 0.92 || y < height * 0.08 || y >= height * 0.92;
      const wPos = edge ? 0.65 : 1.0;
      const { h, s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2]);
      if (l < 0.08 || l > 0.93 || s < 0.16) continue;
      chromaticCount++;
      const wL = Math.max(0.15, 1 - Math.abs(l - 0.5) * 1.4);
      const wS = 0.25 + Math.pow(s, 1.6) * 2.5;
      const w = wPos * wL * wS;
      const bin = bins[Math.floor(h / 10) % 36];
      const rad = h * Math.PI / 180;
      bin.weight += w;
      bin.sin += Math.sin(rad) * w;
      bin.cos += Math.cos(rad) * w;
      bin.s += s * w;
      bin.l += l * w;
    }
  }
  if (opaqueCount === 0) return null;
  if (chromaticCount / opaqueCount < 0.02) return MONO;
  let bestBin = 0, bestScore = -1;
  for (let b = 0; b < 36; b++) {
    const score = bins[b].weight + 0.35 * bins[(b + 35) % 36].weight + 0.35 * bins[(b + 1) % 36].weight;
    if (score > bestScore) { bestScore = score; bestBin = b; }
  }
  let tSin = 0, tCos = 0, tS = 0, tL = 0, tW = 0;
  for (const idx of [(bestBin + 35) % 36, bestBin, (bestBin + 1) % 36]) {
    const b = bins[idx];
    tSin += b.sin; tCos += b.cos; tS += b.s; tL += b.l; tW += b.weight;
  }
  if (tW <= 0) return MONO;
  let hOut = (Math.atan2(tSin, tCos) * 180) / Math.PI;
  if (hOut < 0) hOut += 360;
  const sOut = Math.min(0.95, Math.max(0.52, (tS / tW) * 1.15));
  let lOut = Math.min(0.62, Math.max(0.48, tL / tW));
  while (lOut < 0.72) {
    const rgb = hslToRgb(hOut, sOut, lOut);
    if (relativeLuminance(rgb.r, rgb.g, rgb.b) >= 0.22) break;
    lOut = Math.min(0.72, lOut + 0.01);
    if (lOut >= 0.72) break;
  }
  while (lOut > 0.45) {
    const rgb = hslToRgb(hOut, sOut, lOut);
    if (relativeLuminance(rgb.r, rgb.g, rgb.b) <= 0.72) break;
    lOut = Math.max(0.45, lOut - 0.01);
    if (lOut <= 0.45) break;
  }
  return `hsl(${Math.round(hOut) % 360}, ${Math.round(sOut * 100)}%, ${Math.round(lOut * 100)}%)`;
}

function rgbToHex(r, g, b) {
  const clamp = n => Math.max(0, Math.min(255, Math.round(n)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  const v = max;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h: ((h % 360) + 360) % 360, s, v };
}

function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  v = Math.max(0, Math.min(1, v));
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255)
  };
}

function parseCssColorToRgb(colorStr) {
  if (!colorStr || typeof colorStr !== 'string') return null;
  const s = colorStr.trim();
  const hex6 = s.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  const hex3 = s.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const chars = hex3[1];
    return {
      r: parseInt(chars[0] + chars[0], 16),
      g: parseInt(chars[1] + chars[1], 16),
      b: parseInt(chars[2] + chars[2], 16)
    };
  }
  const rgbMatch = s.match(/^rgb\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i);
  if (rgbMatch) {
    const clamp = n => Math.max(0, Math.min(255, Math.round(parseFloat(n))));
    return { r: clamp(rgbMatch[1]), g: clamp(rgbMatch[2]), b: clamp(rgbMatch[3]) };
  }
  const hslMatch = s.match(/^hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)$/i);
  if (hslMatch) {
    const rgb = hslToRgb(
      parseFloat(hslMatch[1]),
      Math.max(0, Math.min(1, parseFloat(hslMatch[2]) / 100)),
      Math.max(0, Math.min(1, parseFloat(hslMatch[3]) / 100))
    );
    return {
      r: Math.max(0, Math.min(255, Math.round(rgb.r))),
      g: Math.max(0, Math.min(255, Math.round(rgb.g))),
      b: Math.max(0, Math.min(255, Math.round(rgb.b)))
    };
  }
  return null;
}

function getContrastTextColor(colorStr) {
  const rgb = parseCssColorToRgb(colorStr);
  if (!rgb) return 'hsl(220, 28%, 8%)';
  return relativeLuminance(rgb.r, rgb.g, rgb.b) > 0.34 ? 'hsl(220, 28%, 8%)' : '#ffffff';
}

async function setGameColor(gameId, color, isCustom = true) {
  const g = gameById(gameId);
  if (!g || !color) return;
  g.color = color;
  if (isCustom) {
    g.isCustomColor = true;
  } else {
    delete g.isCustomColor;
  }
  await saveGames();
}

async function changeGameColor(gameId) {
  const g = gameById(gameId);
  if (!g) return;
  const currentIdx = PALETTE.indexOf(g.color);
  if (currentIdx === -1) {
    g.color = PALETTE[0];
    g.isCustomColor = true;
  } else if (currentIdx === PALETTE.length - 1 && g.coverColor && !PALETTE.includes(g.coverColor)) {
    g.color = g.coverColor;
    delete g.isCustomColor;
  } else {
    g.color = PALETTE[(currentIdx + 1) % PALETTE.length];
    g.isCustomColor = true;
  }
  await saveGames();
}

async function clearGameSessions(gameId) {
  const g = gameById(gameId);
  if (!g) return;
  g.sessions = [];
  await saveGames();
}

function resolveHltbImage(img) {
  if (!img) return '';
  if (img.startsWith('http://') || img.startsWith('https://')) return img;
  if (img.startsWith('/')) return 'https://howlongtobeat.com' + img;
  return 'https://howlongtobeat.com/games/' + img;
}

async function addDlc(gameId, name, image = null, hltbData = null) {
  const g = gameById(gameId);
  if (!g) return null;
  if (!g.dlcs) g.dlcs = [];
  const newDlc = {
    id: genId(),
    name: name,
    image: image || (hltbData && hltbData.image) || null,
    createdTs: new Date().toISOString()
  };
  if (hltbData) {
    newDlc.hltbData = hltbData;
  }
  g.dlcs.push(newDlc);
  await saveGames();
  return newDlc;
}

async function deleteDlc(gameId, dlcId) {
  const g = gameById(gameId);
  if (!g) return;
  if (g.dlcs) {
    g.dlcs = g.dlcs.filter(d => d.id !== dlcId);
  }
  if (g.activeDlcId === dlcId) {
    g.activeDlcId = null;
  }
  g.sessions.forEach(s => {
    if (s.dlcId === dlcId) {
      s.dlcId = null;
    }
  });
  await saveGames();
}

async function deleteDlcs(gameId, dlcIds) {
  const g = gameById(gameId);
  if (!g) return;
  const dlcIdSet = new Set(dlcIds);
  if (g.dlcs) {
    g.dlcs = g.dlcs.filter(d => !dlcIdSet.has(d.id));
  }
  if (g.activeDlcId && dlcIdSet.has(g.activeDlcId)) {
    g.activeDlcId = null;
  }
  g.sessions.forEach(s => {
    if (s.dlcId && dlcIdSet.has(s.dlcId)) {
      s.dlcId = null;
    }
  });
  await saveGames();
}

async function setActiveDlc(gameId, dlcId) {
  const g = gameById(gameId);
  if (!g) return;
  g.activeDlcId = dlcId;
  await saveGames();
}

function getDlcTotalMs(g, dlcId) {
  if (!g) return 0;
  let activeSessionMs = 0;
  if (activeGameId === g.id && activeState) {
    const currentTarget = g.activeDlcId || null;
    if (currentTarget === dlcId) {
      activeSessionMs = activeState.runningMs;
    }
  }
  return g.sessions
    .filter(s => {
      if (dlcId === null) {
        return !s.dlcId;
      }
      return s.dlcId === dlcId;
    })
    .reduce((a, s) => a + s.durationMs, 0) + activeSessionMs;
}

async function updateGameHltbData(gameId, hltbData) {
  const g = gameById(gameId);
  if (!g) return;
  g.hltbData = hltbData;
  if (hltbData && hltbData.name) {
    g.name = hltbData.name;
  }
  delete g.ratings;
  await saveGames();
}

async function unlinkGameHltbData(gameId) {
  const g = gameById(gameId);
  if (!g) return;
  delete g.hltbData;
  delete g.ratings;
  await saveGames();
}

async function updateDlcHltbData(gameId, dlcId, hltbData) {
  const g = gameById(gameId);
  if (!g || !g.dlcs) return;
  const d = g.dlcs.find(x => x.id === dlcId);
  if (!d) return;
  delete d.hltbUnlinked;
  d.hltbData = hltbData;
  d.image = (hltbData && hltbData.image) ? hltbData.image : null;
  await saveGames();
}

async function unlinkDlcHltbData(gameId, dlcId) {
  const g = gameById(gameId);
  if (!g || !g.dlcs) return;
  const d = g.dlcs.find(x => x.id === dlcId);
  if (!d) return;
  delete d.hltbData;
  d.image = null;
  d.hltbUnlinked = true;
  await saveGames();
}

const MAX_SESSION_NOTE_LENGTH = 300;
const MAX_MIN_SESSION_SECONDS = 600;

function getMinSessionDurationMs() {
  const raw = settings && settings.minSessionDuration !== undefined ? Number(settings.minSessionDuration) : 60;
  if (!Number.isFinite(raw) || raw < 0) return 0;
  return Math.min(MAX_MIN_SESSION_SECONDS, Math.floor(raw)) * 1000;
}

function fmtCompactDuration(ms) {
  const { h, m, s } = msToHMS(ms);
  const dict = getTranslationDict();
  if (h > 0) return m > 0 ? `${h}${dict.dur_hour} ${m}${dict.dur_min}` : `${h}${dict.dur_hour}`;
  if (m > 0) return s > 0 ? `${m}${dict.dur_min} ${s}${dict.dur_sec}` : `${m}${dict.dur_min}`;
  return `${s}${dict.dur_sec}`;
}

function normalizeSessionNote(note) {
  if (typeof note !== 'string') return '';
  return note.trim().slice(0, MAX_SESSION_NOTE_LENGTH);
}

function getSessionNotes(session) {
  if (!session) return [];
  if (Array.isArray(session.notes)) {
    return session.notes
      .map((n, idx) => {
        if (typeof n === 'string') {
          const text = normalizeSessionNote(n);
          return text ? { id: `note-${idx}`, text } : null;
        }
        if (n && typeof n === 'object') {
          const text = normalizeSessionNote(n.text);
          if (!text) return null;
          return {
            id: n.id || `note-${idx}`,
            text,
            ...(n.createdTs ? { createdTs: n.createdTs } : {})
          };
        }
        return null;
      })
      .filter(Boolean);
  }
  const legacy = normalizeSessionNote(session.note);
  return legacy ? [{ id: 'legacy-note', text: legacy }] : [];
}

function setSessionNotesOnObject(session, notesList) {
  if (!session) return [];
  const cleaned = (Array.isArray(notesList) ? notesList : [])
    .map(n => {
      const text = typeof n === 'string' ? normalizeSessionNote(n) : normalizeSessionNote(n && n.text);
      if (!text) return null;
      return {
        id: (n && typeof n === 'object' && n.id) ? n.id : genId(),
        text,
        createdTs: (n && typeof n === 'object' && n.createdTs) ? n.createdTs : new Date().toISOString()
      };
    })
    .filter(Boolean);

  delete session.note;
  if (cleaned.length > 0) {
    session.notes = cleaned;
  } else {
    delete session.notes;
  }
  return cleaned;
}

function addSessionNoteToObject(session, noteText) {
  if (!session) return null;
  const cleaned = normalizeSessionNote(noteText);
  if (!cleaned) return null;
  const existing = getSessionNotes(session);
  const newNote = { id: genId(), text: cleaned, createdTs: new Date().toISOString() };
  setSessionNotesOnObject(session, [...existing, newNote]);
  return newNote;
}

function updateSessionNoteOnObject(session, noteId, noteText) {
  if (!session) return [];
  const cleaned = normalizeSessionNote(noteText);
  const existing = getSessionNotes(session);
  const next = cleaned
    ? existing.map(n => n.id === noteId ? { ...n, text: cleaned } : n)
    : existing.filter(n => n.id !== noteId);
  return setSessionNotesOnObject(session, next);
}

function deleteSessionNoteFromObject(session, noteId) {
  if (!session) return [];
  const existing = getSessionNotes(session);
  return setSessionNotesOnObject(session, existing.filter(n => n.id !== noteId));
}

function applySessionNote(session, note) {
  if (!session) return '';
  const cleaned = normalizeSessionNote(note);
  if (cleaned) {
    setSessionNotesOnObject(session, [{ id: genId(), text: cleaned, createdTs: new Date().toISOString() }]);
  } else {
    setSessionNotesOnObject(session, []);
  }
  return cleaned;
}

async function addSessionNote(gameId, sessionId, noteText) {
  const g = gameById(gameId);
  if (!g || !g.sessions) return null;
  const s = g.sessions.find(x => x.id === sessionId);
  if (!s) return null;
  const added = addSessionNoteToObject(s, noteText);
  if (!added) return null;
  await saveGames();
  return added;
}

async function editSessionNote(gameId, sessionId, noteId, noteText) {
  const g = gameById(gameId);
  if (!g || !g.sessions) return null;
  const s = g.sessions.find(x => x.id === sessionId);
  if (!s) return null;
  const updated = updateSessionNoteOnObject(s, noteId, noteText);
  await saveGames();
  return updated;
}

async function deleteSessionNote(gameId, sessionId, noteId) {
  const g = gameById(gameId);
  if (!g || !g.sessions) return null;
  const s = g.sessions.find(x => x.id === sessionId);
  if (!s) return null;
  const remaining = deleteSessionNoteFromObject(s, noteId);
  await saveGames();
  return remaining;
}

async function clearSessionNotes(gameId, sessionId) {
  const g = gameById(gameId);
  if (!g || !g.sessions) return null;
  const s = g.sessions.find(x => x.id === sessionId);
  if (!s) return null;
  setSessionNotesOnObject(s, []);
  await saveGames();
  return [];
}

async function updateSessionNote(gameId, sessionId, note) {
  const g = gameById(gameId);
  if (!g || !g.sessions) return null;
  const s = g.sessions.find(x => x.id === sessionId);
  if (!s) return null;
  const cleaned = applySessionNote(s, note);
  await saveGames();
  return cleaned;
}

if (typeof module !== 'undefined') {
  module.exports = {
    GAMES_KEY, STATE_KEY, SETTINGS_KEY, PALETTE, MAX_SESSION_NOTE_LENGTH, MAX_MIN_SESSION_SECONDS,
    games, settings,
    msToHMS, fmtDur, fmtSessionDur, fmtDurFull, fmtShort, fmtCompactDuration, parseDurationInput, fmtSessionTime, todayKey, yesterdayKey, toLocalDateKey, genId,
    gameById, totalMs, todayMs, bestMs,
    filteredTotalMs, filteredTodayMs, filteredBestMs, filteredSessionCount,
    updateGameHltbData, unlinkGameHltbData,
    updateDlcHltbData, unlinkDlcHltbData,
    normalizeSessionNote, getSessionNotes, setSessionNotesOnObject,
    addSessionNoteToObject, updateSessionNoteOnObject, deleteSessionNoteFromObject,
    applySessionNote, updateSessionNote, addSessionNote, editSessionNote, deleteSessionNote, clearSessionNotes,
    getMinSessionDurationMs,
    resolveHltbImage, addDlc,
    rgbToHsl, hslToRgb, relativeLuminance, extractAccentColorFromPixels, changeGameColor,
    rgbToHex, rgbToHsv, hsvToRgb, parseCssColorToRgb, getContrastTextColor, setGameColor,
    DEFAULT_OVERLAY_SETTINGS: _DEFAULT_OVERLAY_SETTINGS,
    normalizeOverlaySettings: _normalizeOverlaySettings
  };
}

