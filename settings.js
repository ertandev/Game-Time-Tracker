'use strict';

const afkSliderEl  = $('afkSlider'),    afkValEl  = $('afkVal');
const altTabSliderEl = $('altTabSlider'), altTabValEl = $('altTabVal');
const minSessionSliderEl = $('minSessionSlider'), minSessionValEl = $('minSessionVal');

function fmtSec(v) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (v === 0) return settings.lang === 'tr' ? 'Kapalı' : 'Off';
  return `${v}${dict.dur_sec}`;
}

function fmtAltTabSec(v) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (v === 0) return dict.setting_instant || (settings.lang === 'tr' ? 'Anında' : 'Instant');
  return `${v}${dict.dur_sec}`;
}

function fmtMinSessionSec(v) {
  if (v === 0) return settings.lang === 'tr' ? 'Kapalı' : 'Off';
  return fmtCompactDuration(v * 1000);
}

function syncAltTabControlsState() {
  const enabled = $('altTabEnabledCheckbox').checked;
  const group = $('altTabToleranceGroup');
  if (group) group.classList.toggle('is-disabled', !enabled);
  altTabSliderEl.disabled = !enabled;
}

let activeSettingsTab = 'general';
let overlayPreviewStatus = 'running';
let overlayEditModeActive = false;
let isRecordingOverlayHotkey = false;
let lastShortcutStatus = null;
let overlayDraft = typeof normalizeOverlaySettings === 'function'
  ? normalizeOverlaySettings(settings.overlay)
  : { ...(settings.overlay || {}) };
window.isRecordingOverlayHotkey = () => isRecordingOverlayHotkey;

const OVERLAY_PRESET_LABELS = {
  'neon-mint': { tr: 'Neon Mint', en: 'Neon Mint' },
  'afterburner': { tr: 'Afterburner', en: 'Afterburner' },
  'pure-white': { tr: 'Klasik Beyaz', en: 'Pure White' },
  'cyber-cyan': { tr: 'Siber Mavi', en: 'Cyber Cyan' },
  'crimson': { tr: 'Kızıl', en: 'Crimson' },
  'violet': { tr: 'Mor Neon', en: 'Violet' }
};

const OVERLAY_HUD_STYLE_LABELS = {
  'classic':    { tr: 'Klasik',       en: 'Classic' },
  'tactical':   { tr: 'Taktik',       en: 'Tactical' },
  'capsule':    { tr: 'Cam Kapsül',   en: 'Capsule' },
  'orbital':    { tr: 'Yörünge',      en: 'Orbital' },
  'broadcast':  { tr: 'Yayın Şeridi', en: 'Broadcast' },
  'viewfinder': { tr: 'Vizör',        en: 'Viewfinder' },
  'instrument': { tr: 'Ölçüm Aleti',  en: 'Instrument' },
  'vfd':        { tr: 'VFD Ekran',    en: 'VFD Deck' },
  'motorsport': { tr: 'F1 Kulesi',    en: 'Motorsport' },
  'editorial':  { tr: 'Editoryal',    en: 'Editorial' }
};

const APP_THEME_PRESET_LABELS = {
  'neon-mint':        { tr: 'Neon Mint',        en: 'Neon Mint' },
  'recast': { tr: 'Recast', en: 'Recast' },
  'split-time': { tr: 'Ara Zaman', en: 'Split Time' },
  'redline': { tr: 'Kırmızı Hat', en: 'Redline' },
  'ice-core': { tr: 'Buz Çekirdeği', en: 'Ice Core' },
  'jade-run': { tr: 'Yeşim Rotası', en: 'Jade Run' },
  'bronze-age': { tr: 'Tunç Çağı', en: 'Bronze Age' },
  'day-shift': { tr: 'Gündüz', en: 'Day Shift' }
};

let appThemeCustomOpen = false;
let overlayCustomColorsOpen = false;

function syncOverlayColorDrawerState() {
  const drawer = $('overlayColorDrawer');
  const palBtn = $('overlayCustomizeColorsBtn');
  if (drawer) drawer.classList.toggle('hidden', !overlayCustomColorsOpen);
  if (palBtn) {
    palBtn.classList.toggle('is-active', overlayCustomColorsOpen);
    palBtn.setAttribute('aria-expanded', String(overlayCustomColorsOpen));
  }
}

function syncAppThemeDrawerState() {
  const drawer = $('appThemeColorDrawer');
  const palBtn = $('appThemeCustomizeBtn');
  if (drawer) drawer.classList.toggle('hidden', !appThemeCustomOpen);
  if (palBtn) {
    palBtn.classList.toggle('is-active', appThemeCustomOpen);
    palBtn.setAttribute('aria-expanded', String(appThemeCustomOpen));
  }
}

function renderAppThemePresets() {
  const container = $('appThemePresets');
  if (!container || typeof APP_THEME_PRESETS === 'undefined') return;
  const lang = settings.lang || 'tr';
  const cur = typeof normalizeAppTheme === 'function' ? normalizeAppTheme(settings.theme) : (settings.theme || {});
  const themeKey = [cur.bg, cur.accent, cur.glow].join('|');
  const changed = container.dataset.themeKey && container.dataset.themeKey !== themeKey;
  container.dataset.themeKey = themeKey;
  const restoreFocus = container.contains(document.activeElement);
  container.replaceChildren();

  let activeLabel = lang === 'tr' ? 'Özel' : 'Custom';
  const matched = APP_THEME_PRESETS.find(
    p => cur.accent === p.accent && cur.bg === p.bg && cur.glow === p.glow
  );
  if (matched) {
    activeLabel = (APP_THEME_PRESET_LABELS[matched.id] && APP_THEME_PRESET_LABELS[matched.id][lang]) || matched.id;
  }

  // A4 Live Preview Stage
  const stage = document.createElement('div');
  stage.className = 'app-theme-live-stage';
  if (changed) stage.classList.add('theme-changed');
  stage.style.setProperty('--tc-bg', cur.bg);
  stage.style.setProperty('--tc-accent', cur.accent);
  stage.style.setProperty('--tc-glow', cur.glow);
  const { colors: curColors } = appThemeSurfaces(cur.bg);
  stage.style.setProperty('--tc-text', curColors.text);
  stage.style.setProperty('--tc-border', curColors.border);

  const eyebrow = lang === 'tr' ? 'ETKİN TEMA' : 'ACTIVE THEME';
  let wavePaths = '';
  for (let i = 0; i < 12; i++) {
    const y0 = 104 - i * 4.2;
    const cy1 = 122 - i * 7.5;
    const cy2 = 10 + i * 2.2;
    const y1 = 18 + i * 5.2;
    const op = (0.18 + (i / 11) * 0.62).toFixed(2);
    wavePaths += `<path d="M 0 ${y0.toFixed(1)} C 110 ${cy1.toFixed(1)}, 200 ${cy2.toFixed(1)}, 340 ${y1.toFixed(1)}" stroke="url(#appThemeWaveGrad)" stroke-opacity="${op}" />`;
  }
  stage.innerHTML = `
    <div class="app-theme-live-meta">
      <small>${eyebrow}</small>
      <strong>${activeLabel}</strong>
    </div>
    <svg class="app-theme-live-wave" viewBox="0 0 340 120" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="appThemeWaveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="var(--tc-accent)" />
          <stop offset="100%" stop-color="var(--tc-glow)" />
        </linearGradient>
      </defs>
      <g fill="none" stroke-width="1.25">${wavePaths}</g>
    </svg>`;
  container.appendChild(stage);

  // N2 Orbital Swatch Dock
  const dock = document.createElement('div');
  dock.className = 'app-theme-orb-dock';

  for (const preset of APP_THEME_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'app-theme-orb-item';
    btn.dataset.appPresetId = preset.id;
    const label = (APP_THEME_PRESET_LABELS[preset.id] && APP_THEME_PRESET_LABELS[preset.id][lang]) || preset.id;
    btn.dataset.tooltip = label;
    btn.setAttribute('aria-label', label);

    const active = cur.accent === preset.accent && cur.bg === preset.bg && cur.glow === preset.glow;
    const isLight = preset.id === 'day-shift';
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.style.setProperty('--tc-accent', preset.accent);
    btn.style.setProperty('--tc-glow', preset.glow);
    btn.style.setProperty('--tc-bg', preset.bg);

    const oId = `appThemeOrbGrad-${preset.id}`;
    const cId = `appThemeOrbCore-${preset.id}`;
    const innerStroke = active
      ? (isLight ? 'rgba(23,76,145,0.42)' : `color-mix(in srgb, ${preset.accent} 42%, transparent)`)
      : (isLight ? 'rgba(23,76,145,0.28)' : 'rgba(255,255,255,0.14)');
    const trackStroke = isLight ? 'rgba(247,243,233,0.2)' : 'rgba(255,255,255,0.12)';

    const orbRing = active
      ? `<circle cx="20" cy="20" r="17.5" fill="none" stroke="url(#${oId})" stroke-width="2.1" />`
      : `<circle cx="20" cy="20" r="17.5" fill="none" stroke="${trackStroke}" stroke-width="1" />
         <circle cx="20" cy="20" r="17.5" fill="none" stroke="url(#${oId})" stroke-width="1.9" stroke-linecap="round" stroke-dasharray="80 30" transform="rotate(-125 20 20)" />`;

    const orbCenter = active
      ? `<path d="M 15.2 20.4 L 18.4 23.5 L 25.2 16.6" fill="none" stroke="${preset.accent}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`
      : `<circle cx="17.4" cy="18.4" r="3.4" fill="${preset.accent}" />
         <circle cx="24.2" cy="22.8" r="2.1" fill="${preset.glow}" />`;

    btn.innerHTML = `
      <svg class="app-theme-orb" viewBox="0 0 40 40" aria-hidden="true">
        <defs>
          <linearGradient id="${oId}" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${preset.accent}" />
            <stop offset="100%" stop-color="${preset.glow}" />
          </linearGradient>
          <radialGradient id="${cId}" cx="70%" cy="72%" r="68%">
            <stop offset="0%" stop-color="${active ? preset.accent : preset.glow}" stop-opacity="${active ? '0.22' : '0.18'}" />
            <stop offset="100%" stop-color="${preset.glow}" stop-opacity="0" />
          </radialGradient>
        </defs>
        ${orbRing}
        <circle cx="20" cy="20" r="13" fill="${preset.bg}" />
        <circle cx="20" cy="20" r="13" fill="url(#${cId})" stroke="${innerStroke}" stroke-width="0.85" />
        ${orbCenter}
      </svg>
      <span class="app-theme-orb-label"></span>
      <span class="app-theme-orb-pip" aria-hidden="true"></span>`;
    btn.querySelector('.app-theme-orb-label').textContent = label;

    btn.addEventListener('click', () => {
      settings.theme = normalizeAppTheme({
        preset: preset.id,
        accent: preset.accent,
        bg: preset.bg,
        glow: preset.glow
      });
      applyAppTheme(settings.theme);
      syncAppThemeColorInputs();
      saveSettings();
    });
    dock.appendChild(btn);
  }
  container.appendChild(dock);

  if (restoreFocus) container.querySelector('.active')?.focus({ preventScroll: true });
  const labelEl = $('appThemeActiveLabel');
  if (labelEl) labelEl.textContent = activeLabel;
  syncAppThemeDrawerState();
}

function syncAppThemeColorInputs() {
  const cur = typeof normalizeAppTheme === 'function' ? normalizeAppTheme(settings.theme) : (settings.theme || {});
  const def = typeof DEFAULT_APP_THEME !== 'undefined' ? DEFAULT_APP_THEME : { accent: '#00ffa3', bg: '#0c0e13', glow: '#7b4dff' };
  const setCard = (swatchId, hexId, val) => {
    const sw = $(swatchId);
    const hx = $(hexId);
    if (sw) sw.style.background = val;
    if (hx) hx.textContent = val;
  };
  setCard('appThemeAccentSwatch', 'appThemeAccentHex', cur.accent);
  setCard('appThemeBgSwatch', 'appThemeBgHex', cur.bg);
  setCard('appThemeGlowSwatch', 'appThemeGlowHex', cur.glow);
  const btnAccent = $('appThemeBtnAccentSwatch');
  const btnBg = $('appThemeBtnBgSwatch');
  const btnGlow = $('appThemeBtnGlowSwatch');
  if (btnAccent) btnAccent.style.background = cur.accent;
  if (btnBg) btnBg.style.background = cur.bg;
  if (btnGlow) btnGlow.style.background = cur.glow;

  const resetBtn = $('appThemeResetBtn');
  if (resetBtn) {
    const isDefault = cur.accent === def.accent && cur.bg === def.bg && cur.glow === def.glow;
    resetBtn.classList.toggle('hidden', isDefault);
  }
  renderAppThemePresets();
}

function openAppThemeColorPicker(field, labelKey) {
  if (typeof window.openCustomColorPicker !== 'function') return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const cur = typeof normalizeAppTheme === 'function' ? normalizeAppTheme(settings.theme) : (settings.theme || {});
  const def = typeof DEFAULT_APP_THEME !== 'undefined' ? DEFAULT_APP_THEME : { accent: '#00ffa3', bg: '#0c0e13', glow: '#7b4dff' };
  const label = dict[labelKey] || field;
  const sectionLabel = dict.settings_section_theme || 'Görünüm ve Tema';
  window.openCustomColorPicker({
    subtitle: `${sectionLabel} — ${label}`,
    initialColor: cur[field],
    defaultColor: def[field],
    defaultLabel: dict.color_picker_reset_default || 'Varsayılan Renge Dön',
    onChange: (hex) => {
      settings.theme = normalizeAppTheme({ ...cur, [field]: hex });
      applyAppTheme(settings.theme);
      syncAppThemeColorInputs();
    },
    onSave: (hex) => {
      settings.theme = normalizeAppTheme({ ...cur, [field]: hex });
      applyAppTheme(settings.theme);
      syncAppThemeColorInputs();
      saveSettings();
    },
    onCancel: (orig) => {
      settings.theme = normalizeAppTheme({ ...cur, [field]: orig });
      applyAppTheme(settings.theme);
      syncAppThemeColorInputs();
    }
  });
}

function getOverlayFontStack(fontFamily) {
  switch (fontFamily) {
    case 'Orbitron': return "'Orbitron', monospace";
    case 'Chakra Petch': return "'Chakra Petch', sans-serif";
    case 'Rajdhani': return "'Rajdhani', sans-serif";
    case 'Inter': return "'Inter', sans-serif";
    case 'Consolas': return "'Consolas', 'Courier New', monospace";
    case 'Segoe UI': return "'Segoe UI', sans-serif";
    default: return "'Orbitron', monospace";
  }
}

function getPreviewIndicatorSvg(status, hudStyle) {
  if (hudStyle === 'orbital') {
    if (status === 'running') {
      return '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true">' +
        '<circle cx="18" cy="18" r="14.5" stroke="currentColor" stroke-opacity="0.2" stroke-width="1.2"/>' +
        '<ellipse cx="18" cy="18" rx="10.2" ry="5.2" transform="rotate(-32 18 18)" stroke="currentColor" stroke-opacity="0.48" stroke-width="1"/>' +
        '<g class="oph-orbit-spin">' +
          '<path d="M 5.44 25.25 A 14.5 14.5 0 1 1 30.56 25.25" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
          '<circle cx="30.56" cy="25.25" r="2.1" fill="currentColor"/>' +
        '</g>' +
        '<circle cx="18" cy="18" r="5.5" fill="currentColor" fill-opacity="0.18"/>' +
        '<circle cx="18" cy="18" r="2.8" fill="currentColor"/>' +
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
      '<circle cx="4" cy="7" r="3" fill="currentColor"/>' +
      '<path d="M9.5 7h2.8l1.7-4.5 2.4 9 1.8-4.5H22" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  }
  if (status === 'running') {
    return '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<circle cx="8" cy="8" r="6.5" fill="currentColor" opacity="0.22"></circle>' +
      '<circle cx="8" cy="8" r="4" fill="currentColor"></circle></svg>';
  }
  if (status === 'paused') {
    return '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<rect x="3" y="2.5" width="3.6" height="11" rx="1.1" fill="currentColor"></rect>' +
      '<rect x="9.4" y="2.5" width="3.6" height="11" rx="1.1" fill="currentColor"></rect></svg>';
  }
  return '<svg viewBox="0 0 16 16" aria-hidden="true">' +
    '<rect x="3.5" y="3.5" width="9" height="9" rx="1.6" fill="currentColor"></rect></svg>';
}

function updateOverlayTitlebarBtn() {
  const btn = $('overlayToggleBtn');
  if (!btn) return;
  const cfg = settings.overlay || {};
  const on = !!cfg.enabled;
  btn.classList.toggle('is-active', on);
  btn.setAttribute('aria-pressed', String(on));

  const dict = (typeof TRANSLATIONS !== 'undefined' && (TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr)) || {};
  const baseTitle = dict.tt_overlay_toggle || 'Toggle In-Game Overlay';
  if (cfg.hotkeyEnabled !== false) {
    const accel = cfg.hotkey || (typeof DEFAULT_OVERLAY_HOTKEY !== 'undefined' ? DEFAULT_OVERLAY_HOTKEY : 'CommandOrControl+Shift+O');
    const formatted = typeof formatShortcutForDisplay === 'function' ? formatShortcutForDisplay(accel) : accel;
    delete btn.dataset.tooltipKey;
    btn.dataset.tooltip = `${baseTitle} (${formatted})`;
  } else {
    delete btn.dataset.tooltipKey;
    btn.dataset.tooltip = baseTitle;
  }
}
window.updateOverlayTitlebarBtn = updateOverlayTitlebarBtn;

function setOverlayHotkeyFeedback(type, message) {
  const el = $('overlayHotkeyFeedback');
  if (!el) return;
  el.classList.remove('hidden', 'is-error', 'is-warning', 'is-ok');
  if (!type || !message) {
    el.textContent = '';
    el.classList.add('hidden');
    return;
  }
  el.textContent = message;
  el.classList.add(`is-${type}`);
}

function getShortcutErrorMessage(reason) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  switch (reason) {
    case 'win_key_reserved':
      return dict.overlay_hotkey_err_win_key || 'Windows key shortcuts are reserved.';
    case 'system_reserved':
      return dict.overlay_hotkey_err_system || 'Reserved by Windows or fullscreen games.';
    case 'common_reserved':
      return dict.overlay_hotkey_err_common || 'Blocked to avoid breaking common shortcuts.';
    case 'modifier_required':
      return dict.overlay_hotkey_err_modifier || 'Use Ctrl/Alt with a key, or F2–F12 alone.';
    case 'in_use':
      return dict.overlay_hotkey_err_in_use || 'Already in use by another application.';
    default:
      return dict.overlay_hotkey_err_invalid || 'Unsupported key combination.';
  }
}

function updateOverlayHotkeyUI() {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const group = $('overlayHotkeyRecorderGroup');
  const recorder = $('overlayHotkeyRecorder');
  const display = $('overlayHotkeyDisplay');
  const action = $('overlayHotkeyAction');
  const enabled = !!overlayDraft.hotkeyEnabled;

  if (group) group.classList.toggle('is-disabled', !enabled);
  if (recorder) {
    recorder.disabled = !enabled;
    recorder.classList.toggle('is-recording', isRecordingOverlayHotkey);
  }
  if (display) {
    if (isRecordingOverlayHotkey) {
      display.textContent = dict.overlay_hotkey_listening || 'Press keys… (Esc: Cancel)';
    } else {
      const accel = overlayDraft.hotkey || (typeof DEFAULT_OVERLAY_HOTKEY !== 'undefined' ? DEFAULT_OVERLAY_HOTKEY : 'CommandOrControl+Shift+O');
      display.textContent = typeof formatShortcutForDisplay === 'function' ? formatShortcutForDisplay(accel) : accel;
    }
  }
  if (action) {
    action.textContent = isRecordingOverlayHotkey ? 'ESC' : (dict.overlay_hotkey_change || 'Change');
  }
}

function stopOverlayHotkeyRecording() {
  if (!isRecordingOverlayHotkey) return;
  isRecordingOverlayHotkey = false;
  if (isElectron && window.electronAPI?.suspendOverlayShortcut) {
    window.electronAPI.suspendOverlayShortcut(false);
  }
  updateOverlayHotkeyUI();
}

function startOverlayHotkeyRecording() {
  if (!overlayDraft.hotkeyEnabled) return;
  isRecordingOverlayHotkey = true;
  if (isElectron && window.electronAPI?.suspendOverlayShortcut) {
    window.electronAPI.suspendOverlayShortcut(true);
  }
  setOverlayHotkeyFeedback(null, '');
  updateOverlayHotkeyUI();
}

function updateOverlayDragButton() {
  const btn = $('overlayDragBtn');
  const label = $('overlayDragBtnLabel');
  if (!btn || !label) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  btn.classList.toggle('is-active', overlayEditModeActive);
  label.textContent = overlayEditModeActive
    ? (dict.overlay_drag_btn_active || 'Lock Position (Done)')
    : (dict.overlay_drag_btn || 'Drag on Screen to Position');
}

function getOverlayPreviewGame() {
  return ((typeof selectedId !== 'undefined' && selectedId) ? gameById(selectedId) : null)
    || (activeGameId ? gameById(activeGameId) : null)
    || (Array.isArray(games) && games.length > 0 ? games[0] : null);
}

function getOverlayPreviewTitle() {
  const g = getOverlayPreviewGame();
  if (!g) return 'Elden Ring';
  if (typeof formatOverlayGameTitle === 'function') {
    return formatOverlayGameTitle(g) || 'Elden Ring';
  }
  return g.name || 'Elden Ring';
}

window.refreshOverlayPreviewGame = () => {
  renderOverlayPreviewCard();
  if ($('settingsOverlay')?.classList.contains('open') && activeSettingsTab === 'overlay') {
    syncOverlayPreviewMode();
  }
};

function getOverlayPreviewTimeText(status) {
  const mode = overlayDraft.timerMode || 'session';
  if (mode === 'total') {
    const g = getOverlayPreviewGame();
    if (g && typeof getOverlayDisplayDurationMs === 'function') {
      return fmtShort(getOverlayDisplayDurationMs(g, 'total'));
    }
    return status === 'idle' ? '12:40:00' : '12:40:36';
  }
  return status === 'idle'
    ? '00:00:00'
    : (activeState ? fmtShort(activeState.runningMs) : '01:24:36');
}

function buildOverlayPreviewStatePayload() {
  const isTr = (settings.lang || 'tr') === 'tr';
  return {
    status: overlayPreviewStatus,
    pauseReason: overlayPreviewStatus === 'paused' ? 'manual' : null,
    gameName: getOverlayPreviewTitle(),
    timeText: getOverlayPreviewTimeText(overlayPreviewStatus),
    lang: isTr ? 'tr' : 'en'
  };
}

function syncOverlayPreviewMode() {
  if (!isElectron || !window.electronAPI?.setOverlayPreview) return;
  const isOpen = $('settingsOverlay')?.classList.contains('open');
  const preview = !!(isOpen && activeSettingsTab === 'overlay');
  window.electronAPI.setOverlayPreview({
    preview,
    editMode: preview && overlayEditModeActive,
    previewState: preview ? buildOverlayPreviewStatePayload() : null
  });
}

function renderOverlayThemePresets() {
  const container = $('overlayThemePresets');
  if (!container || typeof OVERLAY_THEME_PRESETS === 'undefined') return;
  const lang = settings.lang || 'tr';
  container.innerHTML = '';
  container.className = 'overlay-orb-dock';

  for (const preset of OVERLAY_THEME_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'overlay-orb-item';
    btn.dataset.presetId = preset.id;
    const active =
      overlayDraft.textColor === preset.textColor &&
      overlayDraft.runningColor === preset.runningColor &&
      overlayDraft.pausedColor === preset.pausedColor;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.style.setProperty('--tc-accent', preset.runningColor);
    btn.style.setProperty('--tc-text', preset.textColor);
    btn.style.setProperty('--tc-paused', preset.pausedColor);

    const label = (OVERLAY_PRESET_LABELS[preset.id] && OVERLAY_PRESET_LABELS[preset.id][lang]) || preset.id;
    const rId = `ovOrbRing-${preset.id}`;
    const cId = `ovOrbCore-${preset.id}`;
    const orbRing = active
      ? `<circle cx="22" cy="22" r="18.5" fill="none" stroke="url(#${rId})" stroke-width="2.1"/>`
      : `<circle cx="22" cy="22" r="18.5" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>
         <circle cx="22" cy="22" r="18.5" fill="none" stroke="url(#${rId})" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="82 34" transform="rotate(-115 22 22)"/>`;
    const orbCenter = active
      ? `<path d="M 16.5 22.3 L 20.1 25.8 L 27.6 18.2" fill="none" stroke="${preset.runningColor}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<rect x="14.5" y="18" width="2.4" height="8" rx="1" fill="${preset.runningColor}"/>
         <rect x="19" y="19.5" width="9" height="2.2" rx="1" fill="${preset.textColor}"/>
         <rect x="19" y="23.2" width="5.5" height="1.8" rx="0.9" fill="${preset.pausedColor}"/>`;

    btn.innerHTML = `
      <svg class="overlay-orb-svg" viewBox="0 0 44 44" aria-hidden="true">
        <defs>
          <linearGradient id="${rId}" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${preset.runningColor}"/>
            <stop offset="100%" stop-color="${preset.pausedColor}"/>
          </linearGradient>
          <radialGradient id="${cId}" cx="68%" cy="72%" r="70%">
            <stop offset="0%" stop-color="${preset.runningColor}" stop-opacity="${active ? '0.24' : '0.16'}"/>
            <stop offset="100%" stop-color="${preset.runningColor}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        ${orbRing}
        <circle cx="22" cy="22" r="13.5" fill="#0b0e16"/>
        <circle cx="22" cy="22" r="13.5" fill="url(#${cId})" stroke="${active ? preset.runningColor : 'rgba(255,255,255,0.14)'}" stroke-opacity="${active ? '0.45' : '1'}" stroke-width="0.9"/>
        ${orbCenter}
      </svg>
      <span class="overlay-orb-label"></span>
      <span class="overlay-orb-pip" aria-hidden="true"></span>
    `;
    btn.querySelector('.overlay-orb-label').textContent = label;

    btn.addEventListener('click', () => {
      overlayDraft.textColor = preset.textColor;
      overlayDraft.runningColor = preset.runningColor;
      overlayDraft.pausedColor = preset.pausedColor;
      syncOverlayColorInputs();
      pushOverlayDraftLive();
    });
    container.appendChild(btn);
  }
}

let lastPreviewMarqueeKey = '';

function updatePreviewGameMarquee(forceRecalc = false) {
  const gameNameEl = $('overlayPreviewGameName');
  const trackEl = $('overlayPreviewGameTrack');
  const copyA = $('overlayPreviewGameCopyA');
  const badgeEl = $('overlayPreviewBadge');
  const timeEl = $('overlayPreviewTime');
  if (!gameNameEl || !trackEl || !copyA || gameNameEl.classList.contains('hidden')) {
    if (gameNameEl) {
      gameNameEl.classList.remove('is-marquee');
      trackEl?.style.removeProperty('--marquee-distance');
      trackEl?.style.removeProperty('--marquee-duration');
    }
    lastPreviewMarqueeKey = '';
    return;
  }

  const key = [
    copyA.textContent || '',
    overlayDraft.scale,
    overlayDraft.fontFamily,
    overlayDraft.showStatusText,
    badgeEl?.textContent || '',
    (timeEl?.textContent || '').length
  ].join('|');

  if (!forceRecalc && key === lastPreviewMarqueeKey) return;
  lastPreviewMarqueeKey = key;

  gameNameEl.classList.remove('is-marquee');
  trackEl.style.removeProperty('--marquee-distance');
  trackEl.style.removeProperty('--marquee-duration');

  const containerWidth = gameNameEl.clientWidth;
  const textWidth = copyA.getBoundingClientRect().width;
  const overflow = textWidth - containerWidth;
  if (containerWidth > 0 && overflow > 2) {
    const shift = Math.ceil(overflow + 2);
    const scrollSec = Math.max(1.2, Math.min(3.2, overflow / 55));
    const totalDuration = Math.max(7.0, Math.min(13.0, scrollSec / 0.17));
    trackEl.style.setProperty('--marquee-distance', `-${shift}px`);
    trackEl.style.setProperty('--marquee-duration', `${totalDuration.toFixed(2)}s`);
    gameNameEl.classList.add('is-marquee');
  }
}

function renderOverlayHudStyles() {
  const container = $('overlayHudStyleGrid');
  if (!container) return;
  const lang = settings.lang || 'tr';
  const styles = (typeof OVERLAY_HUD_STYLES !== 'undefined' && Array.isArray(OVERLAY_HUD_STYLES))
    ? OVERLAY_HUD_STYLES
    : ['classic', 'tactical', 'capsule', 'orbital', 'broadcast', 'viewfinder', 'instrument', 'vfd', 'motorsport', 'editorial'];
  const currentStyle = overlayDraft.hudStyle || 'classic';
  container.innerHTML = '';

  for (const styleId of styles) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'overlay-hud-style-btn';
    btn.dataset.hudStyleId = styleId;
    const active = currentStyle === styleId;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
    const label = (OVERLAY_HUD_STYLE_LABELS[styleId] && OVERLAY_HUD_STYLE_LABELS[styleId][lang]) || styleId;
    btn.textContent = label;
    btn.addEventListener('click', () => {
      overlayDraft.hudStyle = styleId;
      const styleDefaultFont = (typeof OVERLAY_HUD_STYLE_DEFAULT_FONTS !== 'undefined' && OVERLAY_HUD_STYLE_DEFAULT_FONTS[styleId]) || null;
      if (styleDefaultFont) {
        overlayDraft.fontFamily = styleDefaultFont;
        const fontSelect = $('overlayFontSelect');
        if (fontSelect) fontSelect.value = styleDefaultFont;
      }
      renderOverlayHudStyles();
      renderOverlayPreviewCard();
      pushOverlayDraftLive();
    });
    container.appendChild(btn);
  }
}

function renderOverlayPreviewCard() {
  const hud = $('overlayPreviewHud');
  const indicator = $('overlayPreviewIndicator');
  const gameNameEl = $('overlayPreviewGameName');
  const copyA = $('overlayPreviewGameCopyA');
  const timeEl = $('overlayPreviewTime');
  const badgeEl = $('overlayPreviewBadge');
  if (!hud || !indicator || !gameNameEl || !timeEl || !badgeEl) return;

  const isTr = (settings.lang || 'tr') === 'tr';
  const cfg = overlayDraft;
  const visualScale = Math.min(1.45, Math.max(0.65, cfg.scale));
  hud.style.setProperty('--oph-scale', String(visualScale));
  hud.style.setProperty('--oph-opacity', String(cfg.opacity));
  hud.style.setProperty('--oph-bg-opacity', String(cfg.bgOpacity));
  hud.style.setProperty('--oph-text-color', cfg.textColor);
  hud.style.setProperty('--oph-running-color', cfg.runningColor);
  hud.style.setProperty('--oph-paused-color', cfg.pausedColor);
  hud.style.setProperty('--oph-font', getOverlayFontStack(cfg.fontFamily));

  const hudStyle = cfg.hudStyle || 'classic';
  hud.dataset.hudStyle = hudStyle;
  hud.classList.remove('status-running', 'status-paused', 'status-idle');
  hud.classList.add(`status-${overlayPreviewStatus}`);
  hud.classList.toggle('is-frameless', cfg.bgOpacity <= 0.05);

  indicator.innerHTML = getPreviewIndicatorSvg(overlayPreviewStatus, hudStyle);

  const previewTitle = getOverlayPreviewTitle();
  if (copyA && copyA.textContent !== previewTitle) copyA.textContent = previewTitle;
  gameNameEl.classList.toggle('hidden', !cfg.showGameName);

  timeEl.textContent = getOverlayPreviewTimeText(overlayPreviewStatus);
  if (overlayPreviewStatus === 'running') {
    badgeEl.textContent = isTr ? 'DEVAM' : 'LIVE';
  } else if (overlayPreviewStatus === 'paused') {
    badgeEl.textContent = isTr ? 'DURAKLATILDI' : 'PAUSED';
  } else {
    badgeEl.textContent = isTr ? 'DURDU' : 'STOPPED';
  }
  badgeEl.classList.toggle('hidden', !cfg.showStatusText);

  requestAnimationFrame(() => {
    updatePreviewGameMarquee(false);
    const stage = $('overlayPreviewStage');
    if (stage && hud) {
      hud.style.setProperty('--oph-fit-scale', '1');
      const availW = Math.max(80, stage.clientWidth - 20);
      const hudW = hud.offsetWidth;
      if (hudW > availW) {
        hud.style.setProperty('--oph-fit-scale', (availW / hudW).toFixed(3));
      }
    }
  });
}

function syncOverlayColorInputs() {
  const textSwatch = $('overlayTextColorSwatch');
  const runningSwatch = $('overlayRunningColorSwatch');
  const pausedSwatch = $('overlayPausedColorSwatch');
  if (textSwatch) textSwatch.style.background = overlayDraft.textColor;
  if (runningSwatch) runningSwatch.style.background = overlayDraft.runningColor;
  if (pausedSwatch) pausedSwatch.style.background = overlayDraft.pausedColor;
  $('overlayTextColorHex').textContent = overlayDraft.textColor;
  $('overlayRunningColorHex').textContent = overlayDraft.runningColor;
  $('overlayPausedColorHex').textContent = overlayDraft.pausedColor;
  const btnText = $('overlayBtnTextSwatch');
  const btnRun = $('overlayBtnRunningSwatch');
  const btnPause = $('overlayBtnPausedSwatch');
  if (btnText) btnText.style.background = overlayDraft.textColor;
  if (btnRun) btnRun.style.background = overlayDraft.runningColor;
  if (btnPause) btnPause.style.background = overlayDraft.pausedColor;
  renderOverlayThemePresets();
  renderOverlayHudStyles();
  syncOverlayColorDrawerState();
}

function setOverlayPreviewStatus(status) {
  const next = status === 'paused' || status === 'idle' ? status : 'running';
  overlayPreviewStatus = next;
  document.querySelectorAll('#overlayPreviewStateGroup .overlay-state-pill').forEach(b => {
    b.classList.toggle('active', b.dataset.previewState === next);
  });
  renderOverlayPreviewCard();
  syncOverlayPreviewMode();
}

function syncOverlayControlsState() {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  document.querySelectorAll('#overlayVisibilityGroup .overlay-seg-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.vis === overlayDraft.visibility);
  });
  document.querySelectorAll('#overlayTimerModeGroup .overlay-seg-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.timerMode === (overlayDraft.timerMode || 'session'));
  });
  document.querySelectorAll('#overlayPosGrid .overlay-pos-cell').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.pos === overlayDraft.position);
  });

  const isCustom = overlayDraft.position === 'custom';
  const isCenteredX = overlayDraft.position === 'top-center' || overlayDraft.position === 'bottom-center';
  const isCenteredY = overlayDraft.position === 'middle-left' || overlayDraft.position === 'middle-right';
  const oxGroup = $('overlayOffsetXGroup');
  const oyGroup = $('overlayOffsetYGroup');
  if (oxGroup) oxGroup.classList.toggle('is-disabled', isCustom || isCenteredX);
  if (oyGroup) oyGroup.classList.toggle('is-disabled', isCustom || isCenteredY);
  $('overlayOffsetXSlider').disabled = isCustom || isCenteredX;
  $('overlayOffsetYSlider').disabled = isCustom || isCenteredY;

  const coordsEl = $('overlayCustomCoords');
  if (coordsEl) {
    if (isCustom && overlayDraft.customX !== null && overlayDraft.customY !== null) {
      coordsEl.textContent = `${dict.overlay_pos_custom || 'Custom'}: (${overlayDraft.customX}, ${overlayDraft.customY})`;
    } else {
      coordsEl.textContent = '';
    }
  }
  updateOverlayHotkeyUI();
  updateOverlayDragButton();
}

let overlaySaveTimer = null;

function scheduleOverlaySettingsSave(immediate = false) {
  if (overlaySaveTimer) {
    clearTimeout(overlaySaveTimer);
    overlaySaveTimer = null;
  }
  if (immediate) {
    saveSettings();
  } else {
    overlaySaveTimer = setTimeout(() => {
      overlaySaveTimer = null;
      saveSettings();
    }, 180);
  }
}

function pushOverlayDraftLive(opts = {}) {
  const persist = opts.persist !== false;
  const immediate = opts.immediate !== false;
  overlayDraft = typeof normalizeOverlaySettings === 'function'
    ? normalizeOverlaySettings(overlayDraft)
    : overlayDraft;
  if (persist) {
    settings.overlay = { ...overlayDraft };
    updateOverlayTitlebarBtn();
    scheduleOverlaySettingsSave(immediate);
  }
  renderOverlayPreviewCard();
  syncOverlayControlsState();
  if (isElectron && window.electronAPI?.updateOverlayConfig) {
    window.electronAPI.updateOverlayConfig(overlayDraft);
  }
}

function populateOverlaySettingsUI() {
  $('overlayEnabledCheckbox').checked = !!overlayDraft.enabled;
  $('overlayHotkeyCheckbox').checked = !!overlayDraft.hotkeyEnabled;
  $('overlayOffsetXSlider').value = overlayDraft.offsetX;
  $('overlayOffsetXVal').textContent = `${overlayDraft.offsetX}px`;
  $('overlayOffsetYSlider').value = overlayDraft.offsetY;
  $('overlayOffsetYVal').textContent = `${overlayDraft.offsetY}px`;
  $('overlayScaleSlider').value = Math.round(overlayDraft.scale * 100);
  $('overlayScaleVal').textContent = `${Math.round(overlayDraft.scale * 100)}%`;
  $('overlayOpacitySlider').value = Math.round(overlayDraft.opacity * 100);
  $('overlayOpacityVal').textContent = `${Math.round(overlayDraft.opacity * 100)}%`;
  $('overlayBgOpacitySlider').value = Math.round(overlayDraft.bgOpacity * 100);
  $('overlayBgOpacityVal').textContent = `${Math.round(overlayDraft.bgOpacity * 100)}%`;
  $('overlayFontSelect').value = overlayDraft.fontFamily;
  $('overlayShowStatusTextCheckbox').checked = !!overlayDraft.showStatusText;
  $('overlayShowGameNameCheckbox').checked = !!overlayDraft.showGameName;
  syncOverlayColorInputs();
  renderOverlayPreviewCard();
  syncOverlayControlsState();
}

async function populateDisplaySelect() {
  const group = $('overlayDisplayGroup');
  const select = $('overlayDisplaySelect');
  if (!group || !select) return;
  if (!isElectron || !window.electronAPI?.getDisplays) {
    group.classList.add('hidden');
    return;
  }
  try {
    const displays = await window.electronAPI.getDisplays();
    if (!Array.isArray(displays) || displays.length <= 1) {
      group.classList.add('hidden');
      return;
    }
    const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
    select.innerHTML = '';
    for (const d of displays) {
      const opt = document.createElement('option');
      opt.value = String(d.id);
      const rawLabel = typeof d.label === 'string' ? d.label.trim() : '';
      const isGenericLabel = !rawLabel || /^generic\s+pnp\s+monitor$/i.test(rawLabel) || /^\\\\\.\\display\d+$/i.test(rawLabel);
      const modelPart = isGenericLabel ? '' : ` (${rawLabel})`;
      const primarySuffix = d.isPrimary ? ` (${dict.overlay_display_primary || 'Primary'})` : '';
      opt.textContent = `${dict.overlay_display_label || 'Display'} ${d.index}${modelPart} — ${d.width}×${d.height}${primarySuffix}`;
      select.appendChild(opt);
    }
    const matched = displays.find(d => d.id === overlayDraft.displayId) || displays.find(d => d.isPrimary) || displays[0];
    if (matched) select.value = String(matched.id);
    group.classList.remove('hidden');
  } catch {
    group.classList.add('hidden');
  }
}

function switchSettingsTab(tab) {
  const previousTab = activeSettingsTab;
  activeSettingsTab = (tab === 'overlay' || tab === 'backup') ? tab : 'general';
  const order = ['general', 'overlay', 'backup'];
  const panes = [$('settingsPaneGeneral'), $('settingsPaneOverlay'), $('settingsPaneBackup')];
  const index = order.indexOf(activeSettingsTab);
  panes.forEach((pane, i) => {
    if (!pane) return;
    if (i === index && previousTab !== activeSettingsTab) {
      pane.style.setProperty('--enter-y', index < order.indexOf(previousTab) ? '-6px' : '6px');
    }
    pane.classList.toggle('hidden', i !== index);
  });
  const isGeneral = activeSettingsTab === 'general';
  const isOverlay = activeSettingsTab === 'overlay';
  const isBackup = activeSettingsTab === 'backup';
  $('settingsTabGeneral')?.classList.toggle('active', isGeneral);
  $('settingsTabOverlay')?.classList.toggle('active', isOverlay);
  $('settingsTabBackup')?.classList.toggle('active', isBackup);
  $('settingsResetTip')?.classList.toggle('hidden', isBackup);
  $('resetOverlaySettingsBtn')?.classList.toggle('hidden', !isOverlay);
  $('settingsOverlayCloseBtn')?.classList.toggle('hidden', isGeneral);
  $('settingsCancel')?.classList.toggle('hidden', !isGeneral);
  $('settingsSave')?.classList.toggle('hidden', !isGeneral);
  $('settingsOverlay')?.querySelector('.settings-modal-box')?.classList.toggle('is-overlay-tab', isOverlay);
  if (!isOverlay) {
    if (overlayEditModeActive) overlayEditModeActive = false;
    stopOverlayHotkeyRecording();
  }
  const modalBody = $('settingsOverlay')?.querySelector('.modal-body');
  if (modalBody) modalBody.scrollTop = 0;
  const studioRight = $('settingsPaneOverlay')?.querySelector('.overlay-studio-right');
  if (studioRight) studioRight.scrollTop = 0;
  updateOverlayDragButton();
  syncOverlayPreviewMode();
  if (isOverlay) {
    requestAnimationFrame(() => updatePreviewGameMarquee(true));
  }
  if (isBackup && typeof refreshBackupTabUI === 'function') {
    refreshBackupTabUI();
  }
}

window.refreshOverlaySettingsI18n = () => {
  renderAppThemePresets();
  renderOverlayThemePresets();
  renderOverlayPreviewCard();
  syncOverlayControlsState();
  updateOverlayTitlebarBtn();
  if ($('settingsOverlay')?.classList.contains('open')) {
    populateDisplaySelect();
    if (activeSettingsTab === 'overlay') {
      syncOverlayPreviewMode();
    }
  }
};

function openSettingsModal(initialTab = 'general') {
  const minDurSec = settings.minSessionDuration !== undefined ? settings.minSessionDuration : 60;
  const altTabEnabled = settings.altTabEnabled !== undefined
    ? !!settings.altTabEnabled
    : settings.altTabTimeout > 0;
  afkSliderEl.value    = settings.afkTimeout;    afkValEl.textContent    = fmtSec(settings.afkTimeout);
  $('altTabEnabledCheckbox').checked = altTabEnabled;
  altTabSliderEl.value = settings.altTabTimeout; altTabValEl.textContent = fmtAltTabSec(settings.altTabTimeout);
  syncAltTabControlsState();
  minSessionSliderEl.value = minDurSec;          minSessionValEl.textContent = fmtMinSessionSec(minDurSec);
  $('autoSaveCheckbox').checked = !!settings.autoSaveOnClose;
  $('startupCheckbox').checked = !!settings.startMinimized;
  $('autoLaunchOnGameCheckbox').checked = !!settings.autoLaunchOnGame;
  $('closeToTrayCheckbox').checked = settings.closeToTray !== false;

  overlayEditModeActive = false;
  stopOverlayHotkeyRecording();
  overlayDraft = typeof normalizeOverlaySettings === 'function'
    ? normalizeOverlaySettings(settings.overlay)
    : { ...(settings.overlay || {}) };
  if (lastShortcutStatus && !lastShortcutStatus.ok && lastShortcutStatus.accelerator === overlayDraft.hotkey) {
    setOverlayHotkeyFeedback('error', getShortcutErrorMessage(lastShortcutStatus.reason));
  } else {
    setOverlayHotkeyFeedback(null, '');
  }
  populateOverlaySettingsUI();
  populateDisplaySelect();
  syncAppThemeColorInputs();

  $('settingsOverlay').classList.add('open');
  switchSettingsTab(initialTab);
}

function closeSettingsModal(saved = false) {
  if ($('colorPickerOverlay')?.classList.contains('open')) {
    window.cancelColorPickerModal?.();
  }
  if (overlaySaveTimer) {
    clearTimeout(overlaySaveTimer);
    overlaySaveTimer = null;
    saveSettings();
  }
  overlayEditModeActive = false;
  stopOverlayHotkeyRecording();
  if (isElectron && window.electronAPI?.setOverlayPreview) {
    window.electronAPI.setOverlayPreview({ preview: false, editMode: false, previewState: null });
  }
  if (!saved && isElectron && window.electronAPI?.updateOverlayConfig) {
    window.electronAPI.updateOverlayConfig(settings.overlay);
  }
  $('settingsOverlay')?.querySelector('.settings-modal-box')?.classList.remove('is-overlay-tab');
  $('settingsOverlay').classList.remove('open');
}

window.openSettingsModal = openSettingsModal;
window.closeSettingsModal = closeSettingsModal;

let isManualChange = false;

afkSliderEl.addEventListener('input', () => {
  if (!isManualChange) {
    const val = parseInt(afkSliderEl.value) || 0;
    const snapped = Math.round(val / 30) * 30;
    if (snapped !== val) {
      afkSliderEl.value = snapped;
    }
  }
  afkValEl.textContent = fmtSec(parseInt(afkSliderEl.value));
});

$('altTabEnabledCheckbox').addEventListener('change', syncAltTabControlsState);

altTabSliderEl.addEventListener('input', () => {
  if (!isManualChange) {
    const val = parseInt(altTabSliderEl.value) || 0;
    const snapped = Math.round(val / 5) * 5;
    if (snapped !== val) {
      altTabSliderEl.value = snapped;
    }
  }
  altTabValEl.textContent = fmtAltTabSec(parseInt(altTabSliderEl.value));
});

minSessionSliderEl.addEventListener('input', () => {
  if (!isManualChange) {
    const val = parseInt(minSessionSliderEl.value) || 0;
    const snapped = Math.round(val / 30) * 30;
    if (snapped !== val) {
      minSessionSliderEl.value = snapped;
    }
  }
  minSessionValEl.textContent = fmtMinSessionSec(parseInt(minSessionSliderEl.value));
});

function makeValEditable(valEl, sliderEl, maxVal, formatter = fmtSec, minVal = null) {
  if (!valEl || !sliderEl || sliderEl.disabled || valEl.querySelector('input')) return;
  const resolvedMin = Number.isFinite(minVal) ? minVal : (parseInt(sliderEl.min, 10) || 0);
  const currentVal = parseInt(sliderEl.value, 10);
  valEl.style.borderBottom = 'none';
  const oldText = valEl.textContent;
  valEl.textContent = '';
  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'setting-num-input';
  input.min = resolvedMin;
  input.max = maxVal;
  input.value = Number.isFinite(currentVal) ? currentVal : resolvedMin;
  valEl.appendChild(input);
  input.focus();
  input.select();
  function saveEdit() {
    input.removeEventListener('blur', saveEdit);
    let newVal = parseInt(input.value, 10);
    if (isNaN(newVal) || newVal < resolvedMin) newVal = resolvedMin;
    else if (newVal > maxVal) newVal = maxVal;
    isManualChange = true;
    sliderEl.value = newVal;
    valEl.innerHTML = '';
    valEl.textContent = formatter(newVal);
    valEl.style.borderBottom = '';
    sliderEl.dispatchEvent(new Event('input'));
    isManualChange = false;
  }
  input.addEventListener('blur', saveEdit);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') saveEdit();
    else if (e.key === 'Escape') {
      input.removeEventListener('blur', saveEdit);
      valEl.innerHTML = '';
      valEl.textContent = oldText;
      valEl.style.borderBottom = '';
    }
  });

  // Prevent page scroll and manually adjust input value on wheel scroll
  input.addEventListener('wheel', e => {
    e.preventDefault();
    const step = 1;
    let val = parseInt(input.value, 10);
    if (isNaN(val)) val = resolvedMin;
    if (e.deltaY < 0) {
      val = Math.min(maxVal, val + step);
    } else if (e.deltaY > 0) {
      val = Math.max(resolvedMin, val - step);
    }
    input.value = val;
  }, { passive: false });
}

// Allow 1-step precision with keyboard arrow keys on focused sliders (without wheel hijacking page scroll)
function bindSliderKeyboardPrecision(sliderEl) {
  sliderEl.addEventListener('keydown', e => {
    if (sliderEl.disabled) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      isManualChange = true;
      requestAnimationFrame(() => { isManualChange = false; });
    }
  });
}

bindSliderKeyboardPrecision(afkSliderEl);
bindSliderKeyboardPrecision(altTabSliderEl);
bindSliderKeyboardPrecision(minSessionSliderEl);

afkValEl.addEventListener('click', () => makeValEditable(afkValEl, afkSliderEl, 3600));
altTabValEl.addEventListener('click', () => {
  if (!$('altTabEnabledCheckbox').checked) return;
  makeValEditable(altTabValEl, altTabSliderEl, 600, fmtAltTabSec);
});
minSessionValEl.addEventListener('click', () => makeValEditable(minSessionValEl, minSessionSliderEl, 600, fmtMinSessionSec));

const overlayEditableSliders = [
  ['overlayScaleVal', 'overlayScaleSlider', 60, 200, v => `${v}%`],
  ['overlayOpacityVal', 'overlayOpacitySlider', 20, 100, v => `${v}%`],
  ['overlayBgOpacityVal', 'overlayBgOpacitySlider', 0, 100, v => `${v}%`],
  ['overlayOffsetXVal', 'overlayOffsetXSlider', 0, 300, v => `${v}px`],
  ['overlayOffsetYVal', 'overlayOffsetYSlider', 0, 300, v => `${v}px`]
];
for (const [valId, sliderId, minVal, maxVal, fmt] of overlayEditableSliders) {
  const vEl = $(valId);
  const sEl = $(sliderId);
  if (sEl) bindSliderKeyboardPrecision(sEl);
  if (vEl && sEl) {
    vEl.addEventListener('click', () => makeValEditable(vEl, sEl, maxVal, fmt, minVal));
  }
}

$('globalSettingsBtn').addEventListener('click', () => openSettingsModal('general'));
$('settingsClose').addEventListener('click',  () => closeSettingsModal(false));
$('settingsCancel').addEventListener('click', () => closeSettingsModal(false));
$('settingsOverlayCloseBtn')?.addEventListener('click', () => closeSettingsModal(false));
$('settingsOverlay').addEventListener('click', (e) => {
  if (e.target === $('settingsOverlay')) closeSettingsModal(false);
});
$('settingsTabGeneral').addEventListener('click', () => switchSettingsTab('general'));
$('settingsTabOverlay').addEventListener('click', () => switchSettingsTab('overlay'));
$('settingsTabBackup')?.addEventListener('click', () => switchSettingsTab('backup'));

// Overlay preview state pills
document.querySelectorAll('#overlayPreviewStateGroup .overlay-state-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    overlayPreviewStatus = btn.dataset.previewState || 'running';
    document.querySelectorAll('#overlayPreviewStateGroup .overlay-state-pill').forEach(b => {
      b.classList.toggle('active', b === btn);
    });
    renderOverlayPreviewCard();
    syncOverlayPreviewMode();
  });
});

// Overlay settings bindings
$('overlayEnabledCheckbox').addEventListener('change', (e) => {
  overlayDraft.enabled = e.target.checked;
  pushOverlayDraftLive();
});

$('overlayHotkeyCheckbox').addEventListener('change', (e) => {
  overlayDraft.hotkeyEnabled = e.target.checked;
  if (!overlayDraft.hotkeyEnabled) {
    stopOverlayHotkeyRecording();
    setOverlayHotkeyFeedback(null, '');
  }
  pushOverlayDraftLive();
});

$('overlayHotkeyRecorder')?.addEventListener('click', (e) => {
  e.preventDefault();
  if (isRecordingOverlayHotkey) {
    stopOverlayHotkeyRecording();
  } else {
    startOverlayHotkeyRecording();
  }
});

$('overlayHotkeyResetBtn')?.addEventListener('click', async () => {
  stopOverlayHotkeyRecording();
  const defKey = typeof DEFAULT_OVERLAY_HOTKEY !== 'undefined' ? DEFAULT_OVERLAY_HOTKEY : 'CommandOrControl+Shift+O';
  overlayDraft.hotkey = defKey;
  pushOverlayDraftLive();
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (isElectron && window.electronAPI?.testOverlayShortcut) {
    const probe = await window.electronAPI.testOverlayShortcut(defKey);
    if (probe && !probe.ok) {
      setOverlayHotkeyFeedback('error', getShortcutErrorMessage(probe.reason));
      return;
    }
  }
  setOverlayHotkeyFeedback('ok', dict.overlay_hotkey_ok || '✓ Shortcut is available');
});

window.addEventListener('keydown', async (e) => {
  if (!isRecordingOverlayHotkey) return;
  e.preventDefault();
  e.stopPropagation();

  if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
    stopOverlayHotkeyRecording();
    return;
  }

  if (typeof eventToAccelerator !== 'function' || typeof validateOverlayShortcut !== 'function') {
    stopOverlayHotkeyRecording();
    return;
  }

  const parsed = eventToAccelerator(e);
  if (parsed.modifierOnly) {
    const held = [];
    if (e.ctrlKey) held.push('Ctrl');
    if (e.altKey) held.push('Alt');
    if (e.shiftKey) held.push('Shift');
    if (e.metaKey) held.push('Win');
    const display = $('overlayHotkeyDisplay');
    if (display && held.length > 0) {
      display.textContent = `${held.join(' + ')} + ...`;
    }
    return;
  }

  if (parsed.unsupported) {
    setOverlayHotkeyFeedback('error', getShortcutErrorMessage('invalid'));
    return;
  }

  const check = validateOverlayShortcut(parsed.accelerator);
  if (!check.valid) {
    setOverlayHotkeyFeedback('error', getShortcutErrorMessage(check.errorCode));
    updateOverlayHotkeyUI();
    return;
  }

  if (isElectron && window.electronAPI?.testOverlayShortcut) {
    const probe = await window.electronAPI.testOverlayShortcut(check.normalized);
    if (!isRecordingOverlayHotkey) return;
    if (!probe || !probe.ok) {
      setOverlayHotkeyFeedback('error', getShortcutErrorMessage(probe?.reason || 'in_use'));
      updateOverlayHotkeyUI();
      return;
    }
  }

  overlayDraft.hotkey = check.normalized;
  stopOverlayHotkeyRecording();
  pushOverlayDraftLive();

  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (check.warningCode === 'gamer_overlay_conflict') {
    setOverlayHotkeyFeedback('warning', dict.overlay_hotkey_warn_gamer || '⚠️ May conflict with NVIDIA / AMD / Steam overlay.');
  } else {
    setOverlayHotkeyFeedback('ok', dict.overlay_hotkey_ok || '✓ Shortcut is available');
  }
}, true);

document.addEventListener('mousedown', (e) => {
  if (!isRecordingOverlayHotkey) return;
  const recorder = $('overlayHotkeyRecorder');
  if (recorder && (e.target === recorder || recorder.contains(e.target))) return;
  stopOverlayHotkeyRecording();
});

window.addEventListener('blur', () => {
  if (isRecordingOverlayHotkey) {
    stopOverlayHotkeyRecording();
  }
});

document.querySelectorAll('#overlayVisibilityGroup .overlay-seg-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    overlayDraft.visibility = btn.dataset.vis === 'always' ? 'always' : 'active';
    pushOverlayDraftLive();
  });
});

document.querySelectorAll('#overlayPosGrid .overlay-pos-cell').forEach(btn => {
  btn.addEventListener('click', () => {
    overlayDraft.position = btn.dataset.pos;
    if (overlayEditModeActive) {
      overlayEditModeActive = false;
      syncOverlayPreviewMode();
    }
    pushOverlayDraftLive();
  });
});

$('overlayDisplaySelect').addEventListener('change', (e) => {
  const idVal = Number(e.target.value);
  overlayDraft.displayId = Number.isFinite(idVal) ? idVal : null;
  if (overlayDraft.position === 'custom') {
    overlayDraft.position = 'top-left';
  }
  pushOverlayDraftLive();
});

$('overlayDragBtn').addEventListener('click', () => {
  overlayEditModeActive = !overlayEditModeActive;
  updateOverlayDragButton();
  syncOverlayPreviewMode();
});

$('overlayOffsetXSlider').addEventListener('input', (e) => {
  overlayDraft.offsetX = parseInt(e.target.value, 10) || 0;
  $('overlayOffsetXVal').textContent = `${overlayDraft.offsetX}px`;
  pushOverlayDraftLive({ immediate: false });
});

$('overlayOffsetYSlider').addEventListener('input', (e) => {
  overlayDraft.offsetY = parseInt(e.target.value, 10) || 0;
  $('overlayOffsetYVal').textContent = `${overlayDraft.offsetY}px`;
  pushOverlayDraftLive({ immediate: false });
});

$('overlayScaleSlider').addEventListener('input', (e) => {
  const pct = parseInt(e.target.value, 10) || 100;
  overlayDraft.scale = pct / 100;
  $('overlayScaleVal').textContent = `${pct}%`;
  pushOverlayDraftLive({ immediate: false });
});

$('overlayOpacitySlider').addEventListener('input', (e) => {
  const raw = parseInt(e.target.value, 10);
  const pct = Number.isFinite(raw) ? raw : 90;
  overlayDraft.opacity = pct / 100;
  $('overlayOpacityVal').textContent = `${pct}%`;
  pushOverlayDraftLive({ immediate: false });
});

$('overlayBgOpacitySlider').addEventListener('input', (e) => {
  const raw = parseInt(e.target.value, 10);
  const pct = Number.isFinite(raw) ? raw : 70;
  overlayDraft.bgOpacity = pct / 100;
  $('overlayBgOpacityVal').textContent = `${pct}%`;
  pushOverlayDraftLive({ immediate: false });
});

$('overlayFontSelect').addEventListener('change', (e) => {
  overlayDraft.fontFamily = e.target.value;
  pushOverlayDraftLive();
});

function openOverlayColorPicker(field, labelKey, previewTargetStatus) {
  if (typeof window.openCustomColorPicker !== 'function') return;
  if (previewTargetStatus) {
    setOverlayPreviewStatus(previewTargetStatus);
  }
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const defaults = typeof DEFAULT_OVERLAY_SETTINGS !== 'undefined' ? DEFAULT_OVERLAY_SETTINGS : {};
  const label = dict[labelKey] || field;
  const sectionLabel = dict.settings_tab_overlay || 'Overlay';
  window.openCustomColorPicker({
    subtitle: `${sectionLabel} — ${label}`,
    initialColor: overlayDraft[field],
    defaultColor: defaults[field],
    defaultLabel: dict.color_picker_reset_default || 'Varsayılan Renge Dön',
    onChange: (hex) => {
      overlayDraft[field] = hex;
      syncOverlayColorInputs();
      pushOverlayDraftLive({ persist: false });
    },
    onSave: (hex) => {
      overlayDraft[field] = hex;
      syncOverlayColorInputs();
      pushOverlayDraftLive({ immediate: true });
    },
    onCancel: (orig) => {
      overlayDraft[field] = orig;
      syncOverlayColorInputs();
      pushOverlayDraftLive({ persist: false });
    }
  });
}

$('overlayTextColorBtn')?.addEventListener('click', () => {
  openOverlayColorPicker('textColor', 'overlay_color_text', null);
});
$('overlayRunningColorBtn')?.addEventListener('click', () => {
  openOverlayColorPicker('runningColor', 'overlay_color_running', 'running');
});
$('overlayPausedColorBtn')?.addEventListener('click', () => {
  openOverlayColorPicker('pausedColor', 'overlay_color_paused', 'paused');
});

$('appThemeCustomizeBtn')?.addEventListener('click', () => {
  appThemeCustomOpen = !appThemeCustomOpen;
  syncAppThemeDrawerState();
});
$('overlayCustomizeColorsBtn')?.addEventListener('click', () => {
  overlayCustomColorsOpen = !overlayCustomColorsOpen;
  syncOverlayColorDrawerState();
});
$('appThemeAccentBtn')?.addEventListener('click', () => {
  openAppThemeColorPicker('accent', 'theme_color_accent');
});
$('appThemeBgBtn')?.addEventListener('click', () => {
  openAppThemeColorPicker('bg', 'theme_color_bg');
});
$('appThemeGlowBtn')?.addEventListener('click', () => {
  openAppThemeColorPicker('glow', 'theme_color_glow');
});
$('appThemeResetBtn')?.addEventListener('click', () => {
  settings.theme = typeof normalizeAppTheme === 'function' ? normalizeAppTheme({}) : { accent: '#00ffa3', bg: '#0c0e13', glow: '#7b4dff' };
  applyAppTheme(settings.theme);
  syncAppThemeColorInputs();
  saveSettings();
});

$('overlayShowStatusTextCheckbox').addEventListener('change', (e) => {
  overlayDraft.showStatusText = e.target.checked;
  pushOverlayDraftLive();
});
$('overlayShowGameNameCheckbox').addEventListener('change', (e) => {
  overlayDraft.showGameName = e.target.checked;
  pushOverlayDraftLive();
});

document.querySelectorAll('#overlayTimerModeGroup .overlay-seg-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    overlayDraft.timerMode = btn.dataset.timerMode === 'total' ? 'total' : 'session';
    pushOverlayDraftLive();
    syncOverlayPreviewMode();
    if (typeof syncOverlayStatus === 'function') syncOverlayStatus();
  });
});

$('resetOverlaySettingsBtn')?.addEventListener('click', () => {
  overlayEditModeActive = false;
  stopOverlayHotkeyRecording();
  setOverlayHotkeyFeedback(null, '');
  overlayDraft = typeof normalizeOverlaySettings === 'function'
    ? normalizeOverlaySettings({ enabled: overlayDraft.enabled })
    : { ...overlayDraft };
  populateOverlaySettingsUI();
  populateDisplaySelect();
  pushOverlayDraftLive();
  syncOverlayPreviewMode();
  if (typeof syncOverlayStatus === 'function') syncOverlayStatus();
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  toast(dict.toast_overlay_reset || '🔄 Overlay settings reset to defaults');
});

// Titlebar quick toggle & main process sync
$('overlayToggleBtn')?.addEventListener('click', () => {
  settings.overlay = normalizeOverlaySettings({
    ...settings.overlay,
    enabled: !(settings.overlay && settings.overlay.enabled)
  });
  saveSettings();
  updateOverlayTitlebarBtn();
  if (isElectron && window.electronAPI?.updateOverlayConfig) {
    window.electronAPI.updateOverlayConfig(settings.overlay);
  }
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  toast(settings.overlay.enabled
    ? (dict.toast_overlay_enabled || '🟢 In-game overlay enabled')
    : (dict.toast_overlay_disabled || '⚫ In-game overlay disabled'));
});

if (isElectron && window.electronAPI) {
  window.electronAPI.onOverlayToggled?.((enabled) => {
    settings.overlay = normalizeOverlaySettings({ ...settings.overlay, enabled: !!enabled });
    if ($('settingsOverlay')?.classList.contains('open')) {
      overlayDraft.enabled = !!enabled;
      $('overlayEnabledCheckbox').checked = !!enabled;
    }
    saveSettings();
    updateOverlayTitlebarBtn();
  });

  window.electronAPI.onOverlayPositionChanged?.((pos) => {
    if ($('settingsOverlay')?.classList.contains('open')) {
      overlayDraft = normalizeOverlaySettings({ ...overlayDraft, ...pos });
      settings.overlay = { ...overlayDraft };
      saveSettings();
      syncOverlayControlsState();
    } else {
      settings.overlay = normalizeOverlaySettings({ ...settings.overlay, ...pos });
      saveSettings();
    }
  });

  window.electronAPI.onOverlayEditEnded?.(() => {
    overlayEditModeActive = false;
    syncOverlayPreviewMode();
    updateOverlayDragButton();
  });

  window.electronAPI.onOverlayShortcutStatus?.((status) => {
    lastShortcutStatus = status || null;
    if ($('settingsOverlay')?.classList.contains('open') && !isRecordingOverlayHotkey) {
      if (status && !status.ok) {
        setOverlayHotkeyFeedback('error', getShortcutErrorMessage(status.reason));
      }
    }
  });
}

$('settingsSave').addEventListener('click', () => {
  const oldLang = settings.lang;
  settings.afkTimeout    = parseInt(afkSliderEl.value);
  settings.altTabEnabled = $('altTabEnabledCheckbox').checked;
  settings.altTabTimeout = Math.max(0, Math.min(600, parseInt(altTabSliderEl.value) || 0));
  settings.minSessionDuration = Math.max(0, Math.min(600, parseInt(minSessionSliderEl.value) || 0));
  settings.autoSaveOnClose = $('autoSaveCheckbox').checked;
  settings.startMinimized = $('startupCheckbox').checked;
  settings.autoLaunchOnGame = $('autoLaunchOnGameCheckbox').checked;
  settings.closeToTray = $('closeToTrayCheckbox').checked;
  settings.lang = $('langSelect').value;
  settings.overlay = typeof normalizeOverlaySettings === 'function'
    ? normalizeOverlaySettings(settings.overlay)
    : { ...settings.overlay };
  saveSettings();
  updateOverlayTitlebarBtn();
  if (isElectron) {
    window.electronAPI.setStartup(settings.startMinimized, settings.startMinimized);
    window.electronAPI.setAutoLaunchOnGame(settings.autoLaunchOnGame);
    window.electronAPI.setCloseToTray(settings.closeToTray);
    window.electronAPI.updateOverlayConfig?.(settings.overlay);
  }
  closeSettingsModal(true);
  applyLanguage();
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  toast(dict.toast_settings_saved);
  if (oldLang !== settings.lang) {
    renderSidebar();
    if (selectedId) {
      renderGameHeader();
      renderTimer();
      renderControls();
      renderStatusPill();
      renderStats();
      renderSessionList();
      renderDlcSection();
      renderHltbSection();
    }
  }
});

$('resetSettingsBtn').addEventListener('click', () => {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  showConfirm(dict.confirm_reset_settings_title, dict.confirm_reset_settings_text, () => {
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
      theme: typeof normalizeAppTheme === 'function' ? normalizeAppTheme({}) : {},
      overlay: typeof normalizeOverlaySettings === 'function' ? normalizeOverlaySettings({}) : {}
    };
    saveSettings();
    if (typeof applyAppTheme === 'function') applyAppTheme(settings.theme);
    syncAppThemeColorInputs();
    overlayEditModeActive = false;
    stopOverlayHotkeyRecording();
    setOverlayHotkeyFeedback(null, '');
    overlayDraft = typeof normalizeOverlaySettings === 'function'
      ? normalizeOverlaySettings(settings.overlay)
      : { ...settings.overlay };
    populateOverlaySettingsUI();
    updateOverlayTitlebarBtn();
    syncOverlayPreviewMode();
    afkSliderEl.value = settings.afkTimeout;
    afkValEl.textContent = fmtSec(settings.afkTimeout);
    $('altTabEnabledCheckbox').checked = !!settings.altTabEnabled;
    altTabSliderEl.value = settings.altTabTimeout;
    altTabValEl.textContent = fmtAltTabSec(settings.altTabTimeout);
    syncAltTabControlsState();
    minSessionSliderEl.value = settings.minSessionDuration;
    minSessionValEl.textContent = fmtMinSessionSec(settings.minSessionDuration);
    $('autoSaveCheckbox').checked = !!settings.autoSaveOnClose;
    $('startupCheckbox').checked = !!settings.startMinimized;
    $('autoLaunchOnGameCheckbox').checked = !!settings.autoLaunchOnGame;
    $('closeToTrayCheckbox').checked = settings.closeToTray !== false;
    $('langSelect').value = settings.lang;
    
    if (isElectron) {
      window.electronAPI.setStartup(settings.startMinimized, settings.startMinimized);
      window.electronAPI.setAutoLaunchOnGame(settings.autoLaunchOnGame);
      window.electronAPI.setCloseToTray(settings.closeToTray);
      window.electronAPI.updateOverlayConfig?.(settings.overlay);
    }
    applyLanguage();
    if (typeof applySidebarState === 'function') applySidebarState();
    renderSidebar();
    if (selectedId) {
      renderGameHeader();
      renderTimer();
      renderControls();
      renderStatusPill();
      renderStats();
      renderSessionList();
      renderDlcSection();
      renderHltbSection();
    }
    toast(TRANSLATIONS[settings.lang || 'tr']?.toast_settings_reset || '🔄 Settings reset to defaults');
  });
});

$('deleteAllDataBtn').addEventListener('click', () => {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  showConfirm(dict.confirm_delete_all_data_title, dict.confirm_delete_all_data_text, async () => {
    if (activeState) {
      await stopSession();
    }
    const undoSnap = snapshotGames();
    games = [];
    await saveGames();
    selectedId = null;
    $('gamePage').classList.add('hidden');
    $('welcomeScreen').classList.remove('hidden');
    renderSidebar();
    window.appNavHistory?.clear();
    $('settingsOverlay').classList.remove('open');
    showUndoToast(TRANSLATIONS[settings.lang || 'tr']?.toast_all_data_deleted || '🗑 All games and session history deleted', undoSnap);
  });
});

// ─── Per-Setting Reset (Right-Click Menu + Slider Double-Click) ───────────────
(() => {
  const menuEl = $('settingResetContextMenu');
  const menuItemEl = $('settingResetMenuItem');
  let pendingResetFn = null;

  function hideSettingResetMenu() {
    if (menuEl) menuEl.classList.add('hidden');
    pendingResetFn = null;
  }

  function resetOverlayField(field, extraFn) {
    const defaults = typeof DEFAULT_OVERLAY_SETTINGS !== 'undefined' ? DEFAULT_OVERLAY_SETTINGS : {};
    if (overlayEditModeActive && field === 'position') {
      overlayEditModeActive = false;
      syncOverlayPreviewMode();
    }
    if (field === 'hotkey') {
      stopOverlayHotkeyRecording();
      setOverlayHotkeyFeedback(null, '');
    }
    overlayDraft[field] = defaults[field];
    if (typeof extraFn === 'function') extraFn();
    populateOverlaySettingsUI();
    pushOverlayDraftLive();
    if (field === 'timerMode') {
      syncOverlayPreviewMode();
      if (typeof syncOverlayStatus === 'function') syncOverlayStatus();
    }
  }

  const RESET_HANDLERS = {
    afkSlider: () => {
      afkSliderEl.value = 600;
      afkValEl.textContent = fmtSec(600);
    },
    altTabEnabledCheckbox: () => {
      $('altTabEnabledCheckbox').checked = true;
      syncAltTabControlsState();
    },
    altTabSlider: () => {
      altTabSliderEl.value = 30;
      altTabValEl.textContent = fmtAltTabSec(30);
    },
    autoSaveCheckbox: () => {
      $('autoSaveCheckbox').checked = true;
    },
    minSessionSlider: () => {
      minSessionSliderEl.value = 60;
      minSessionValEl.textContent = fmtMinSessionSec(60);
    },
    startupCheckbox: () => {
      $('startupCheckbox').checked = false;
    },
    autoLaunchOnGameCheckbox: () => {
      $('autoLaunchOnGameCheckbox').checked = false;
    },
    closeToTrayCheckbox: () => {
      $('closeToTrayCheckbox').checked = true;
    },
    langSelect: () => {
      $('langSelect').value = navigator.language.startsWith('tr') ? 'tr' : 'en';
    },
    overlayEnabledCheckbox: () => resetOverlayField('enabled'),
    overlayVisibilityGroup: () => resetOverlayField('visibility'),
    overlayHotkeyCheckbox: () => resetOverlayField('hotkeyEnabled', () => {
      if (!overlayDraft.hotkeyEnabled) {
        stopOverlayHotkeyRecording();
        setOverlayHotkeyFeedback(null, '');
      }
    }),
    overlayHotkeyRecorderGroup: () => resetOverlayField('hotkey'),
    overlayPosGrid: () => resetOverlayField('position', () => {
      overlayDraft.customX = null;
      overlayDraft.customY = null;
    }),
    overlayDisplaySelect: () => resetOverlayField('displayId', () => {
      populateDisplaySelect();
    }),
    overlayOffsetXSlider: () => resetOverlayField('offsetX'),
    overlayOffsetYSlider: () => resetOverlayField('offsetY'),
    overlayScaleSlider: () => resetOverlayField('scale'),
    overlayOpacitySlider: () => resetOverlayField('opacity'),
    overlayBgOpacitySlider: () => resetOverlayField('bgOpacity'),
    overlayFontSelect: () => resetOverlayField('fontFamily'),
    overlayTextColorBtn: () => resetOverlayField('textColor'),
    overlayRunningColorBtn: () => resetOverlayField('runningColor'),
    overlayPausedColorBtn: () => resetOverlayField('pausedColor'),
    appThemeAccentBtn: () => {
      const def = typeof DEFAULT_APP_THEME !== 'undefined' ? DEFAULT_APP_THEME.accent : '#00ffa3';
      settings.theme = normalizeAppTheme({ ...settings.theme, accent: def });
      applyAppTheme(settings.theme);
      syncAppThemeColorInputs();
      saveSettings();
    },
    appThemeBgBtn: () => {
      const def = typeof DEFAULT_APP_THEME !== 'undefined' ? DEFAULT_APP_THEME.bg : '#0c0e13';
      settings.theme = normalizeAppTheme({ ...settings.theme, bg: def });
      applyAppTheme(settings.theme);
      syncAppThemeColorInputs();
      saveSettings();
    },
    appThemeGlowBtn: () => {
      const def = typeof DEFAULT_APP_THEME !== 'undefined' ? DEFAULT_APP_THEME.glow : '#7b4dff';
      settings.theme = normalizeAppTheme({ ...settings.theme, glow: def });
      applyAppTheme(settings.theme);
      syncAppThemeColorInputs();
      saveSettings();
    },
    overlayTimerModeGroup: () => resetOverlayField('timerMode'),
    overlayShowStatusTextCheckbox: () => resetOverlayField('showStatusText'),
    overlayShowGameNameCheckbox: () => resetOverlayField('showGameName')
  };

  function resolveResetTarget(el) {
    if (!el) return null;
    const directIds = ['overlayTextColorBtn', 'overlayRunningColorBtn', 'overlayPausedColorBtn', 'overlayHotkeyRecorderGroup', 'appThemeAccentBtn', 'appThemeBgBtn', 'appThemeGlowBtn'];
    for (const id of directIds) {
      if (el.closest(`#${id}`)) return RESET_HANDLERS[id];
    }
    const group = el.closest('.form-group');
    if (!group) return null;
    for (const [id, fn] of Object.entries(RESET_HANDLERS)) {
      if (group.querySelector(`#${id}`)) return fn;
    }
    return null;
  }

  function runReset(fn) {
    if (typeof fn !== 'function') return;
    fn();
    const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
    toast(dict.toast_setting_reset || '🔄 Setting reset to default');
  }

  $('settingsOverlay')?.addEventListener('contextmenu', (e) => {
    const fn = resolveResetTarget(e.target);
    if (!fn || !menuEl) return;
    e.preventDefault();
    pendingResetFn = fn;
    menuEl.classList.remove('hidden');
    const mw = menuEl.offsetWidth || 175;
    const mh = menuEl.offsetHeight || 42;
    const x = Math.min(e.clientX, window.innerWidth - mw - 8);
    const y = Math.min(e.clientY, window.innerHeight - mh - 8);
    menuEl.style.left = `${Math.max(8, x)}px`;
    menuEl.style.top = `${Math.max(8, y)}px`;
  });

  menuItemEl?.addEventListener('click', () => {
    const fn = pendingResetFn;
    hideSettingResetMenu();
    runReset(fn);
  });

  document.addEventListener('mousedown', (e) => {
    if (menuEl && !menuEl.classList.contains('hidden') && !menuEl.contains(e.target)) {
      hideSettingResetMenu();
    }
  });
  window.addEventListener('blur', hideSettingResetMenu);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideSettingResetMenu();
  });

  ['afkSlider', 'altTabSlider', 'minSessionSlider', 'overlayOffsetXSlider', 'overlayOffsetYSlider', 'overlayScaleSlider', 'overlayOpacitySlider', 'overlayBgOpacitySlider'].forEach(id => {
    $(id)?.addEventListener('dblclick', () => {
      if ($(id).disabled) return;
      runReset(RESET_HANDLERS[id]);
    });
  });
})();

// ─── Backup: Export & Smart Auto-Import ───────────────────────────────────────
function countTotalSessions(gameList) {
  if (!Array.isArray(gameList)) return 0;
  return gameList.reduce((sum, g) => sum + (Array.isArray(g?.sessions) ? g.sessions.length : 0), 0);
}

function refreshBackupTabUI() {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const gCount = Array.isArray(games) ? games.length : 0;
  const sCount = countTotalSessions(games);
  const gBadge = $('backupCountGames');
  const sBadge = $('backupCountSessions');
  if (gBadge) gBadge.textContent = (dict.backup_count_games || 'N games').replace('N', gCount);
  if (sBadge) sBadge.textContent = (dict.backup_count_sessions || 'N sessions').replace('N', sCount);
  updateBackupExportButtonState();
}

function updateBackupExportButtonState() {
  const btn = $('backupExportBtn');
  if (!btn) return;
  const anyChecked = !!(
    $('backupExportGames')?.checked ||
    $('backupExportSessions')?.checked ||
    $('backupExportSettings')?.checked ||
    $('backupExportOverlay')?.checked
  );
  btn.disabled = !anyChecked;
}

['backupExportGames', 'backupExportSessions', 'backupExportSettings', 'backupExportOverlay'].forEach(id => {
  $(id)?.addEventListener('change', updateBackupExportButtonState);
});

const GENERAL_SETTING_KEYS = [
  'afkTimeout',
  'altTabEnabled',
  'altTabTimeout',
  'minSessionDuration',
  'autoSaveOnClose',
  'startMinimized',
  'autoLaunchOnGame',
  'closeToTray',
  'sidebarCollapsed',
  'sidebarWidth',
  'lang',
  'theme'
];

function buildBackupPayload(options) {
  const includes = {
    games: !!options.games,
    sessions: !!options.sessions,
    settings: !!options.settings,
    overlay: !!options.overlay
  };
  const data = {};

  if (includes.games) {
    data.games = games.map(g => {
      const cloned = JSON.parse(JSON.stringify(g));
      if (!includes.sessions) {
        cloned.sessions = [];
      }
      return cloned;
    });
  } else if (includes.sessions) {
    data.sessions = games
      .filter(g => Array.isArray(g.sessions) && g.sessions.length > 0)
      .map(g => ({
        gameId: g.id,
        gameName: g.name || '',
        exe: g.exe || '',
        sessions: JSON.parse(JSON.stringify(g.sessions))
      }));
  }

  if (includes.settings) {
    const generalSettings = {};
    for (const key of GENERAL_SETTING_KEYS) {
      if (settings[key] !== undefined) {
        generalSettings[key] = settings[key];
      }
    }
    data.settings = generalSettings;
  }

  if (includes.overlay) {
    data.overlay = typeof normalizeOverlaySettings === 'function'
      ? normalizeOverlaySettings(settings.overlay)
      : JSON.parse(JSON.stringify(settings.overlay || {}));
  }

  return {
    app: 'GameTimeTracker',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    includes,
    data
  };
}

function getBackupDefaultFileName() {
  const d = new Date();
  const pad2 = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}_${pad2(d.getHours())}-${pad2(d.getMinutes())}`;
  return `GameTimeTracker-Backup-${stamp}.json`;
}

async function handleExportBackup() {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const opts = {
    games: !!$('backupExportGames')?.checked,
    sessions: !!$('backupExportSessions')?.checked,
    settings: !!$('backupExportSettings')?.checked,
    overlay: !!$('backupExportOverlay')?.checked
  };
  if (!opts.games && !opts.sessions && !opts.settings && !opts.overlay) {
    toast(dict.backup_toast_select_one || '⚠️ Select at least one section to export');
    return;
  }

  const payload = buildBackupPayload(opts);
  const jsonStr = JSON.stringify(payload, null, 2);
  const fileName = getBackupDefaultFileName();

  try {
    if (isElectron && window.electronAPI?.exportBackupFile) {
      const res = await window.electronAPI.exportBackupFile({
        content: jsonStr,
        defaultFileName: fileName
      });
      if (res?.canceled) return;
      if (res?.ok) {
        toast(dict.backup_toast_export_ok || '✅ Backup file saved');
      } else {
        toast(dict.backup_toast_export_err || '❌ Failed to export backup');
      }
    } else {
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(dict.backup_toast_export_ok || '✅ Backup file saved');
    }
  } catch (e) {
    console.error('Export backup error:', e);
    toast(dict.backup_toast_export_err || '❌ Failed to export backup');
  }
}

function mergeSessionsIntoGame(targetGame, incomingSessions) {
  if (!Array.isArray(incomingSessions) || incomingSessions.length === 0) return 0;
  if (!Array.isArray(targetGame.sessions)) targetGame.sessions = [];
  const existingIds = new Set(targetGame.sessions.map(s => s?.id).filter(Boolean));
  const existingFingerprints = new Set(
    targetGame.sessions.map(s => `${s?.startTs || ''}|${s?.durationMs || 0}`)
  );
  let added = 0;
  for (const s of incomingSessions) {
    if (!s || typeof s !== 'object') continue;
    const fp = `${s.startTs || ''}|${s.durationMs || 0}`;
    if ((s.id && existingIds.has(s.id)) || existingFingerprints.has(fp)) continue;
    const cleanSession = JSON.parse(JSON.stringify(s));
    if (!cleanSession.id) cleanSession.id = genId();
    targetGame.sessions.push(cleanSession);
    existingIds.add(cleanSession.id);
    existingFingerprints.add(fp);
    added++;
  }
  if (added > 0) {
    targetGame.sessions.sort((a, b) => new Date(b.startTs || 0) - new Date(a.startTs || 0));
  }
  return added;
}

function mergeDlcsIntoGame(targetGame, incomingDlcs) {
  if (!Array.isArray(incomingDlcs) || incomingDlcs.length === 0) return;
  if (!Array.isArray(targetGame.dlcs)) targetGame.dlcs = [];
  const existingIds = new Set(targetGame.dlcs.map(d => d?.id).filter(Boolean));
  const existingNames = new Set(targetGame.dlcs.map(d => (d?.name || '').toLowerCase()).filter(Boolean));
  for (const d of incomingDlcs) {
    if (!d || typeof d !== 'object') continue;
    const nameKey = (d.name || '').toLowerCase();
    if ((d.id && existingIds.has(d.id)) || (nameKey && existingNames.has(nameKey))) continue;
    targetGame.dlcs.push(JSON.parse(JSON.stringify(d)));
    if (d.id) existingIds.add(d.id);
    if (nameKey) existingNames.add(nameKey);
  }
}

function findMatchingLocalGame(entry) {
  if (!entry) return null;
  if (entry.id || entry.gameId) {
    const id = entry.id || entry.gameId;
    const byId = games.find(g => g.id === id);
    if (byId) return byId;
  }
  const exe = (entry.exe || '').toLowerCase().trim();
  if (exe) {
    const byExe = games.find(g => (g.exe || '').toLowerCase().trim() === exe);
    if (byExe) return byExe;
  }
  const name = (entry.name || entry.gameName || '').toLowerCase().trim();
  if (name) {
    const byName = games.find(g => (g.name || '').toLowerCase().trim() === name);
    if (byName) return byName;
  }
  return null;
}

function parseAndInspectBackup(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || parsed.app !== 'GameTimeTracker' || !parsed.data || typeof parsed.data !== 'object') {
    return null;
  }
  const inc = parsed.includes && typeof parsed.includes === 'object' ? parsed.includes : {};
  const data = parsed.data;

  const hasGames = !!(inc.games && Array.isArray(data.games));
  const hasSessions = !!(inc.sessions && (
    (hasGames && Array.isArray(data.games)) ||
    Array.isArray(data.sessions)
  ));
  const hasSettings = !!(inc.settings && data.settings && typeof data.settings === 'object');
  const hasOverlay = !!(inc.overlay && data.overlay && typeof data.overlay === 'object');

  const gameCount = hasGames ? data.games.length : 0;
  let sessionCount = 0;
  if (hasSessions) {
    if (hasGames) {
      sessionCount = countTotalSessions(data.games);
    } else if (Array.isArray(data.sessions)) {
      sessionCount = data.sessions.reduce((sum, entry) => sum + (Array.isArray(entry?.sessions) ? entry.sessions.length : 0), 0);
    }
  }

  return {
    parsed,
    hasGames,
    hasSessions,
    hasSettings,
    hasOverlay,
    gameCount,
    sessionCount
  };
}

async function applyParsedBackup(info) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const { parsed, hasGames, hasSessions, hasSettings, hasOverlay } = info;
  const data = parsed.data;

  let gamesModified = false;
  let settingsModified = false;
  let importedGamesCount = 0;
  let importedSessionsCount = 0;

  if (hasGames) {
    for (const incoming of data.games) {
      if (!incoming || typeof incoming !== 'object' || !incoming.name) continue;
      const existing = findMatchingLocalGame(incoming);
      if (existing) {
        if (!existing.exe && incoming.exe) existing.exe = incoming.exe;
        if (!existing.path && incoming.path) existing.path = incoming.path;
        if (!existing.icon && incoming.icon) {
          existing.icon = incoming.icon;
          existing.isCustomIcon = !!incoming.isCustomIcon;
        }
        if (!existing.hltbData && incoming.hltbData) {
          existing.hltbData = JSON.parse(JSON.stringify(incoming.hltbData));
        }
        if (!existing.color && incoming.color) existing.color = incoming.color;
        mergeDlcsIntoGame(existing, incoming.dlcs);
        if (hasSessions) {
          importedSessionsCount += mergeSessionsIntoGame(existing, incoming.sessions);
        }
        gamesModified = true;
      } else {
        const cloned = JSON.parse(JSON.stringify(incoming));
        if (!cloned.id) cloned.id = genId();
        if (!Array.isArray(cloned.sessions) || !hasSessions) {
          cloned.sessions = [];
        } else {
          cloned.sessions.sort((a, b) => new Date(b.startTs || 0) - new Date(a.startTs || 0));
          importedSessionsCount += cloned.sessions.length;
        }
        games.push(cloned);
        importedGamesCount++;
        gamesModified = true;
      }
    }
  } else if (hasSessions && Array.isArray(data.sessions)) {
    for (const entry of data.sessions) {
      if (!entry || !Array.isArray(entry.sessions)) continue;
      const target = findMatchingLocalGame(entry);
      if (!target) continue;
      const added = mergeSessionsIntoGame(target, entry.sessions);
      if (added > 0) {
        importedSessionsCount += added;
        gamesModified = true;
      }
    }
  }

  if (hasSettings) {
    const oldLang = settings.lang;
    for (const key of GENERAL_SETTING_KEYS) {
      if (data.settings[key] !== undefined) {
        settings[key] = data.settings[key];
      }
    }
    settingsModified = true;
    if (isElectron) {
      window.electronAPI.setCloseToTray(!!settings.closeToTray);
      window.electronAPI.setStartup(!!settings.startMinimized, !!settings.startMinimized);
      if (window.electronAPI.setAutoLaunchOnGame) {
        window.electronAPI.setAutoLaunchOnGame(!!settings.autoLaunchOnGame);
      }
      if (settings.lang !== oldLang) {
        window.electronAPI.setLanguage(settings.lang);
      }
    }
    if (typeof applySidebarState === 'function') applySidebarState();
    applyLanguage();
    // Sync General tab controls in case user switches back to General tab
    const minDurSec = settings.minSessionDuration !== undefined ? settings.minSessionDuration : 60;
    const altTabEnabled = settings.altTabEnabled !== undefined ? !!settings.altTabEnabled : (settings.altTabTimeout > 0);
    afkSliderEl.value = settings.afkTimeout;
    afkValEl.textContent = fmtSec(settings.afkTimeout);
    $('altTabEnabledCheckbox').checked = altTabEnabled;
    altTabSliderEl.value = settings.altTabTimeout;
    altTabValEl.textContent = fmtAltTabSec(settings.altTabTimeout);
    syncAltTabControlsState();
    minSessionSliderEl.value = minDurSec;
    minSessionValEl.textContent = fmtMinSessionSec(minDurSec);
    $('autoSaveCheckbox').checked = !!settings.autoSaveOnClose;
    $('startupCheckbox').checked = !!settings.startMinimized;
    $('autoLaunchOnGameCheckbox').checked = !!settings.autoLaunchOnGame;
    $('closeToTrayCheckbox').checked = settings.closeToTray !== false;
    $('langSelect').value = settings.lang || 'tr';
    if (typeof normalizeAppTheme === 'function') {
      settings.theme = normalizeAppTheme(settings.theme);
      applyAppTheme(settings.theme);
      syncAppThemeColorInputs();
    }
  }

  if (hasOverlay) {
    const normalized = typeof normalizeOverlaySettings === 'function'
      ? normalizeOverlaySettings(data.overlay)
      : { ...(data.overlay || {}) };
    settings.overlay = { ...normalized };
    overlayDraft = { ...normalized };
    settingsModified = true;
    hydrateOverlayControls();
    renderOverlayThemePresets();
    renderOverlayPreviewCard();
    syncOverlayControlsState();
    updateOverlayTitlebarBtn();
    if (isElectron && window.electronAPI?.updateOverlayConfig) {
      window.electronAPI.updateOverlayConfig(settings.overlay);
    }
    if (typeof syncOverlayStatus === 'function') syncOverlayStatus();
  }

  if (gamesModified) {
    await saveGames();
    if (!selectedId && games.length > 0) {
      selectGame(games[0].id);
    } else if (selectedId && gameById(selectedId)) {
      selectGame(selectedId);
    } else {
      renderSidebar();
    }
    window.appNavHistory?.prune();
  }
  if (settingsModified) {
    await saveSettings();
  }

  refreshBackupTabUI();

  const finalDict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const parts = [];
  if (hasGames) parts.push((finalDict.backup_summary_games || 'N games').replace('N', importedGamesCount));
  if (hasSessions) parts.push((finalDict.backup_summary_sessions || 'N sessions').replace('N', importedSessionsCount));
  if (hasSettings) parts.push(finalDict.backup_summary_settings || 'General Settings');
  if (hasOverlay) parts.push(finalDict.backup_summary_overlay || 'HUD Settings');
  const summaryText = parts.join(', ');
  toast((finalDict.backup_toast_import_ok || '✅ Import completed (SUMMARY)').replace('SUMMARY', summaryText));
}

async function handleImportBackup() {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  let rawContent = null;

  try {
    if (isElectron && window.electronAPI?.importBackupFile) {
      const res = await window.electronAPI.importBackupFile();
      if (res?.canceled) return;
      if (!res?.ok || typeof res.content !== 'string') {
        toast(dict.backup_toast_import_err || '❌ Failed to read backup file');
        return;
      }
      rawContent = res.content;
    } else {
      rawContent = await new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = () => {
          const file = input.files && input.files[0];
          if (!file) return resolve(null);
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve(null);
          reader.readAsText(file, 'utf8');
        };
        input.click();
      });
      if (!rawContent) return;
    }
  } catch (e) {
    console.error('Import backup read error:', e);
    toast(dict.backup_toast_import_err || '❌ Failed to read backup file');
    return;
  }

  const info = parseAndInspectBackup(rawContent);
  if (!info) {
    toast(dict.backup_toast_import_invalid || '❌ Invalid or incompatible backup file');
    return;
  }
  if (!info.hasGames && !info.hasSessions && !info.hasSettings && !info.hasOverlay) {
    toast(dict.backup_toast_import_empty || '⚠️ No importable data found in backup file');
    return;
  }

  const lines = [];
  if (info.hasGames) lines.push(`• ${(dict.backup_summary_games || 'N games').replace('N', info.gameCount)}`);
  if (info.hasSessions) lines.push(`• ${(dict.backup_summary_sessions || 'N sessions').replace('N', info.sessionCount)}`);
  if (info.hasSettings) lines.push(`• ${dict.backup_summary_settings || 'General Settings'}`);
  if (info.hasOverlay) lines.push(`• ${dict.backup_summary_overlay || 'HUD Settings'}`);

  const title = dict.backup_confirm_import_title || 'Import Backup';
  const text = (dict.backup_confirm_import_text || 'SUMMARY').replace('SUMMARY', lines.join('\n'));
  showConfirm(title, text, () => {
    applyParsedBackup(info);
  }, 'info');
}

$('backupExportBtn')?.addEventListener('click', handleExportBackup);
$('backupImportBtn')?.addEventListener('click', handleImportBackup);


