'use strict';

// ─── Constants ───────────────────────────────────────────────────────────────
const GAMES_KEY    = 'gtt_games_v4';
const STATE_KEY    = 'gtt_state_v4';
const SETTINGS_KEY = 'gtt_settings_v4';
const isElectron   = typeof window !== 'undefined' && !!window.electronAPI;
if (typeof window !== 'undefined') {
  window.updateDownloadedState = false;
  window.lastUpdateStatus = null;
}

const PALETTE = [
  'hsl(162,100%,48%)', 'hsl(200,100%,55%)', 'hsl(280,75%,62%)',
  'hsl(40,100%,52%)',  'hsl(0,80%,58%)',    'hsl(320,75%,60%)',
  'hsl(170,80%,48%)',  'hsl(55,95%,50%)',
];

// ─── State ───────────────────────────────────────────────────────────────────
let games        = [];   // [{id,name,exe,color,sessions:[]}]
let settings = {
  afkTimeout: 600,
  altTabTimeout: 120,
  minSessionDuration: 60,
  autoSaveOnClose: true,
  startMinimized: false,
  autoLaunchOnGame: false,
  closeToTray: true,
  lang: (typeof navigator !== 'undefined' && navigator.language && navigator.language.startsWith('tr')) ? 'tr' : 'en'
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
  if (isElectron) {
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
    settings = { afkTimeout: 600, altTabTimeout: 120, minSessionDuration: 60, autoSaveOnClose: true, startMinimized: false, autoLaunchOnGame: false, closeToTray: true, lang: navigator.language.startsWith('tr') ? 'tr' : 'en', ...s };
  }
  if (isElectron) {
    window.electronAPI.setCloseToTray(settings.closeToTray !== false);
    if (window.electronAPI.setAutoLaunchOnGame) {
      window.electronAPI.setAutoLaunchOnGame(!!settings.autoLaunchOnGame);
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

async function changeGameColor(gameId) {
  const g = gameById(gameId);
  if (!g) return;
  const currentIdx = PALETTE.indexOf(g.color);
  const nextIdx = (currentIdx + 1) % PALETTE.length;
  g.color = PALETTE[nextIdx];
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

async function addDlc(gameId, name, image = null) {
  const g = gameById(gameId);
  if (!g) return null;
  if (!g.dlcs) g.dlcs = [];
  const newDlc = {
    id: genId(),
    name: name,
    image: image || null,
    createdTs: new Date().toISOString()
  };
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
  d.hltbData = hltbData;
  if (hltbData && hltbData.image) {
    d.image = hltbData.image;
  }
  await saveGames();
}

async function unlinkDlcHltbData(gameId, dlcId) {
  const g = gameById(gameId);
  if (!g || !g.dlcs) return;
  const d = g.dlcs.find(x => x.id === dlcId);
  if (!d) return;
  delete d.hltbData;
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
    resolveHltbImage, addDlc
  };
}

