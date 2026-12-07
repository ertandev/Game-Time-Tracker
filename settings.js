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

function openSettingsModal() {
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
  
  const modalBody = $('settingsOverlay').querySelector('.modal-body');
  if (modalBody) modalBody.scrollTop = 0;

  $('settingsOverlay').classList.add('open');
}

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

function makeValEditable(valEl, sliderEl, maxVal, formatter = fmtSec) {
  if (valEl.querySelector('input')) return;
  const currentVal = parseInt(sliderEl.value);
  valEl.style.borderBottom = 'none';
  const oldText = valEl.textContent;
  valEl.textContent = '';
  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'setting-num-input';
  input.min = 0;
  input.max = maxVal;
  input.value = currentVal;
  valEl.appendChild(input);
  input.focus();
  input.select();
  function saveEdit() {
    input.removeEventListener('blur', saveEdit);
    let newVal = parseInt(input.value);
    if (isNaN(newVal) || newVal < 0) newVal = 0;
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
      valEl.innerHTML = '';
      valEl.textContent = oldText;
      valEl.style.borderBottom = '';
    }
  });

  // Prevent page scroll and manually adjust input value on wheel scroll
  input.addEventListener('wheel', e => {
    e.preventDefault();
    const step = 1;
    let val = parseInt(input.value) || 0;
    if (e.deltaY < 0) {
      val = Math.min(maxVal, val + step);
    } else if (e.deltaY > 0) {
      val = Math.max(0, val - step);
    }
    input.value = val;
  }, { passive: false });
}

// Add mouse wheel adjust support for range sliders while preventing page scroll
function bindSliderWheel(sliderEl, maxVal, step) {
  sliderEl.addEventListener('wheel', e => {
    if (sliderEl.disabled) return;
    e.preventDefault();
    let val = parseInt(sliderEl.value) || 0;
    if (e.deltaY < 0) {
      val = Math.min(maxVal, val + step);
    } else if (e.deltaY > 0) {
      val = Math.max(0, val - step);
    }
    isManualChange = true;
    sliderEl.value = val;
    sliderEl.dispatchEvent(new Event('input'));
    isManualChange = false;
  }, { passive: false });
}

bindSliderWheel(afkSliderEl, 3600, 1);
bindSliderWheel(altTabSliderEl, 600, 1);
bindSliderWheel(minSessionSliderEl, 600, 1);

afkValEl.addEventListener('click', () => makeValEditable(afkValEl, afkSliderEl, 3600));
altTabValEl.addEventListener('click', () => {
  if (!$('altTabEnabledCheckbox').checked) return;
  makeValEditable(altTabValEl, altTabSliderEl, 600, fmtAltTabSec);
});
minSessionValEl.addEventListener('click', () => makeValEditable(minSessionValEl, minSessionSliderEl, 600, fmtMinSessionSec));

$('globalSettingsBtn').addEventListener('click', openSettingsModal);
$('settingsClose').addEventListener('click',  () => $('settingsOverlay').classList.remove('open'));
$('settingsCancel').addEventListener('click', () => $('settingsOverlay').classList.remove('open'));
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
  saveSettings();
  if (isElectron) {
    window.electronAPI.setStartup(settings.startMinimized, settings.startMinimized);
    window.electronAPI.setAutoLaunchOnGame(settings.autoLaunchOnGame);
    window.electronAPI.setCloseToTray(settings.closeToTray);
  }
  $('settingsOverlay').classList.remove('open');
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
      lang: navigator.language.startsWith('tr') ? 'tr' : 'en'
    };
    saveSettings();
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
    $('settingsOverlay').classList.remove('open');
    showUndoToast(TRANSLATIONS[settings.lang || 'tr']?.toast_all_data_deleted || '🗑 All games and session history deleted', undoSnap);
  });
});


