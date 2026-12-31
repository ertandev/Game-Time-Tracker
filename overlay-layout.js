'use strict';

(function (root) {
  const OVERLAY_POSITIONS = [
    'top-left',
    'top-center',
    'top-right',
    'middle-left',
    'middle-right',
    'bottom-left',
    'bottom-center',
    'bottom-right',
    'custom'
  ];

  const OVERLAY_VISIBILITIES = ['active', 'always'];

  const OVERLAY_TIMER_MODES = ['session', 'total'];

  const OVERLAY_FONTS = [
    'Orbitron',
    'Chakra Petch',
    'Rajdhani',
    'Inter',
    'Consolas',
    'Segoe UI'
  ];

  const OVERLAY_HUD_STYLES = [
    'classic',
    'tactical',
    'capsule',
    'orbital',
    'broadcast',
    'viewfinder',
    'instrument',
    'vfd',
    'motorsport',
    'editorial'
  ];

  const OVERLAY_HUD_STYLE_DEFAULT_FONTS = {
    classic: 'Orbitron',
    tactical: 'Orbitron',
    capsule: 'Chakra Petch',
    orbital: 'Orbitron',
    broadcast: 'Chakra Petch',
    viewfinder: 'Orbitron',
    instrument: 'Consolas',
    vfd: 'Consolas',
    motorsport: 'Rajdhani',
    editorial: 'Inter'
  };

  const OVERLAY_THEME_PRESETS = [
    { id: 'neon-mint',  textColor: '#ffffff', runningColor: '#00ffa3', pausedColor: '#ffaa00' },
    { id: 'afterburner', textColor: '#ff7a00', runningColor: '#ff7a00', pausedColor: '#ffd166' },
    { id: 'pure-white', textColor: '#f8fafc', runningColor: '#22c55e', pausedColor: '#f59e0b' },
    { id: 'cyber-cyan', textColor: '#e0f7ff', runningColor: '#00d4ff', pausedColor: '#ffaa00' },
    { id: 'crimson',    textColor: '#ffe4e6', runningColor: '#ff4757', pausedColor: '#fbbf24' },
    { id: 'violet',     textColor: '#f3e8ff', runningColor: '#b56bff', pausedColor: '#fbbf24' }
  ];

  const DEFAULT_OVERLAY_HOTKEY = 'CommandOrControl+Shift+O';

  const DEFAULT_OVERLAY_SETTINGS = {
    enabled: false,
    visibility: 'active',
    position: 'top-left',
    displayId: null,
    offsetX: 20,
    offsetY: 20,
    customX: null,
    customY: null,
    scale: 1.0,
    opacity: 0.9,
    bgOpacity: 0.7,
    textColor: '#ffffff',
    runningColor: '#00ffa3',
    pausedColor: '#ffaa00',
    fontFamily: 'Orbitron',
    hudStyle: 'classic',
    showStatusText: true,
    showGameName: true,
    timerMode: 'session',
    hotkeyEnabled: true,
    hotkey: DEFAULT_OVERLAY_HOTKEY
  };

  const MODIFIER_CODES = new Set([
    'ControlLeft', 'ControlRight',
    'ShiftLeft', 'ShiftRight',
    'AltLeft', 'AltRight',
    'MetaLeft', 'MetaRight',
    'AltGraph'
  ]);

  const CODE_TO_ACCEL_KEY = {
    Space: 'Space',
    Tab: 'Tab',
    Enter: 'Enter',
    NumpadEnter: 'Enter',
    Backspace: 'Backspace',
    Escape: 'Escape',
    Insert: 'Insert',
    Delete: 'Delete',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    Pause: 'Pause',
    ScrollLock: 'ScrollLock',
    PrintScreen: 'PrintScreen',
    CapsLock: 'CapsLock',
    NumLock: 'NumLock',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    NumpadAdd: 'numadd',
    NumpadSubtract: 'numsub',
    NumpadMultiply: 'nummult',
    NumpadDivide: 'numdiv',
    NumpadDecimal: 'numdec',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/'
  };

  const SOLO_ALLOWED_KEYS = new Set([
    'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
    'ScrollLock', 'Pause', 'numadd', 'numsub', 'nummult', 'numdiv'
  ]);

  const HARD_FORBIDDEN_SOLO_OR_SHIFT_KEYS = new Set([
    'Escape', 'Tab', 'Enter', 'Space', 'Backspace', 'Delete', 'CapsLock', 'NumLock'
  ]);

  const SYSTEM_RESERVED_COMBOS = new Set([
    'Alt+F4',
    'Alt+Tab',
    'Alt+Shift+Tab',
    'CommandOrControl+Alt+Tab',
    'CommandOrControl+Alt+Delete',
    'CommandOrControl+Shift+Escape',
    'Alt+Space',
    'Alt+Escape',
    'CommandOrControl+Escape',
    'Alt+Enter',
    'PrintScreen',
    'Alt+PrintScreen',
    'CommandOrControl+PrintScreen'
  ]);

  const COMMON_RESERVED_COMBOS = new Set([
    'CommandOrControl+C',
    'CommandOrControl+V',
    'CommandOrControl+X',
    'CommandOrControl+Z',
    'CommandOrControl+Y',
    'CommandOrControl+A',
    'CommandOrControl+S',
    'CommandOrControl+F',
    'CommandOrControl+P',
    'CommandOrControl+W',
    'CommandOrControl+T',
    'CommandOrControl+N',
    'CommandOrControl+R',
    'CommandOrControl+H',
    'CommandOrControl+Tab',
    'CommandOrControl+Shift+Tab',
    'CommandOrControl+Space',
    'CommandOrControl+Backspace',
    'CommandOrControl+Enter',
    'Shift+Delete'
  ]);

  const GAMER_OVERLAY_WARNINGS = new Set([
    'Alt+Z',
    'Alt+R',
    'F12'
  ]);

  const KEY_DISPLAY_MAP = {
    CommandOrControl: 'Ctrl',
    Control: 'Ctrl',
    Ctrl: 'Ctrl',
    Alt: 'Alt',
    Shift: 'Shift',
    Super: 'Win',
    Meta: 'Win',
    numadd: 'Numpad +',
    numsub: 'Numpad -',
    nummult: 'Numpad *',
    numdiv: 'Numpad /',
    numdec: 'Numpad .',
    Plus: '+',
    Up: '↑',
    Down: '↓',
    Left: '←',
    Right: '→',
    PrintScreen: 'PrtSc',
    ScrollLock: 'ScrLk'
  };

  function canonicalizeShortcutParts(accelerator) {
    if (typeof accelerator !== 'string') return null;
    const rawParts = accelerator.split('+').map(p => p.trim()).filter(Boolean);
    if (rawParts.length === 0) return null;

    const modSet = new Set();
    let mainKey = null;

    for (const part of rawParts) {
      const lower = part.toLowerCase();
      if (lower === 'commandorcontrol' || lower === 'ctrl' || lower === 'control' || lower === 'cmdorctrl') {
        modSet.add('CommandOrControl');
      } else if (lower === 'alt' || lower === 'option') {
        modSet.add('Alt');
      } else if (lower === 'shift') {
        modSet.add('Shift');
      } else if (lower === 'super' || lower === 'meta' || lower === 'win' || lower === 'command' || lower === 'cmd') {
        modSet.add('Super');
      } else {
        if (mainKey !== null) return null;
        if (/^key([a-z])$/i.test(part)) {
          mainKey = part.slice(3).toUpperCase();
        } else if (/^[a-z]$/i.test(part)) {
          mainKey = part.toUpperCase();
        } else if (/^f([1-9]|1[0-2])$/i.test(part)) {
          mainKey = part.toUpperCase();
        } else if (/^num([0-9])$/i.test(part)) {
          mainKey = part.toLowerCase();
        } else if (/^(numadd|numsub|nummult|numdiv|numdec)$/i.test(part)) {
          mainKey = part.toLowerCase();
        } else if (part === 'numadd' || part === 'NumAdd') {
          mainKey = 'numadd';
        } else {
          mainKey = part;
        }
      }
    }

    if (!mainKey) return null;

    const modifiers = [];
    if (modSet.has('CommandOrControl')) modifiers.push('CommandOrControl');
    if (modSet.has('Alt')) modifiers.push('Alt');
    if (modSet.has('Shift')) modifiers.push('Shift');
    if (modSet.has('Super')) modifiers.push('Super');

    return {
      modifiers,
      key: mainKey,
      normalized: [...modifiers, mainKey].join('+')
    };
  }

  function formatShortcutForDisplay(accelerator) {
    const parsed = canonicalizeShortcutParts(accelerator);
    if (!parsed) return 'Ctrl + Shift + O';
    const formatToken = (tok) => {
      if (KEY_DISPLAY_MAP[tok]) return KEY_DISPLAY_MAP[tok];
      const numMatch = tok.match(/^num([0-9])$/i);
      if (numMatch) return `Numpad ${numMatch[1]}`;
      return tok;
    };
    return [...parsed.modifiers, parsed.key].map(formatToken).join(' + ');
  }

  function eventToAccelerator(e) {
    if (!e || typeof e !== 'object') return { unsupported: true };
    const code = String(e.code || '');
    if (MODIFIER_CODES.has(code)) {
      return { modifierOnly: true };
    }

    let key = null;
    if (/^Key([A-Z])$/.test(code)) {
      key = code.slice(3);
    } else if (/^Digit([0-9])$/.test(code)) {
      key = code.slice(5);
    } else if (/^F([1-9]|1[0-2])$/.test(code)) {
      key = code;
    } else if (/^Numpad([0-9])$/.test(code)) {
      key = `num${code.slice(6)}`;
    } else if (CODE_TO_ACCEL_KEY[code]) {
      key = CODE_TO_ACCEL_KEY[code];
    }

    if (!key) {
      return { unsupported: true };
    }

    const modifiers = [];
    if (e.ctrlKey) modifiers.push('CommandOrControl');
    if (e.altKey) modifiers.push('Alt');
    if (e.shiftKey) modifiers.push('Shift');
    if (e.metaKey) modifiers.push('Super');

    return {
      modifierOnly: false,
      modifiers,
      key,
      accelerator: [...modifiers, key].join('+')
    };
  }

  function validateOverlayShortcut(accelerator) {
    const parsed = canonicalizeShortcutParts(accelerator);
    if (!parsed) {
      return { valid: false, normalized: null, errorCode: 'invalid', warningCode: null };
    }

    const { modifiers, key, normalized } = parsed;

    if (modifiers.includes('Super')) {
      return { valid: false, normalized, errorCode: 'win_key_reserved', warningCode: null };
    }

    if (SYSTEM_RESERVED_COMBOS.has(normalized)) {
      return { valid: false, normalized, errorCode: 'system_reserved', warningCode: null };
    }

    if (COMMON_RESERVED_COMBOS.has(normalized)) {
      return { valid: false, normalized, errorCode: 'common_reserved', warningCode: null };
    }

    const hasCtrlOrAlt = modifiers.includes('CommandOrControl') || modifiers.includes('Alt');

    if (!hasCtrlOrAlt) {
      if (HARD_FORBIDDEN_SOLO_OR_SHIFT_KEYS.has(key) || !SOLO_ALLOWED_KEYS.has(key) || modifiers.includes('Shift')) {
        return { valid: false, normalized, errorCode: 'modifier_required', warningCode: null };
      }
    }

    const warningCode = GAMER_OVERLAY_WARNINGS.has(normalized) ? 'gamer_overlay_conflict' : null;
    return { valid: true, normalized, errorCode: null, warningCode };
  }

  function clamp(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  function round2(num) {
    return Math.round(num * 100) / 100;
  }

  function normalizeHexColor(val, fallback) {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim();
    const shortMatch = trimmed.match(/^#([0-9a-fA-F]{3})$/);
    if (shortMatch) {
      const h = shortMatch[1].toLowerCase();
      return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
    }
    const fullMatch = trimmed.match(/^#([0-9a-fA-F]{6})$/);
    if (fullMatch) {
      return `#${fullMatch[1].toLowerCase()}`;
    }
    return fallback;
  }

  function normalizeOverlaySettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};

    const rawScale = Number(src.scale);
    const scale = Number.isFinite(rawScale)
      ? round2(clamp(rawScale, 0.6, 2.0))
      : DEFAULT_OVERLAY_SETTINGS.scale;

    const rawOpacity = Number(src.opacity);
    const opacity = Number.isFinite(rawOpacity)
      ? round2(clamp(rawOpacity, 0.2, 1.0))
      : DEFAULT_OVERLAY_SETTINGS.opacity;

    const rawBgOpacity = Number(src.bgOpacity);
    const bgOpacity = Number.isFinite(rawBgOpacity)
      ? round2(clamp(rawBgOpacity, 0.0, 1.0))
      : DEFAULT_OVERLAY_SETTINGS.bgOpacity;

    const rawOffsetX = Number(src.offsetX);
    const offsetX = Number.isFinite(rawOffsetX)
      ? Math.round(clamp(rawOffsetX, 0, 300))
      : DEFAULT_OVERLAY_SETTINGS.offsetX;

    const rawOffsetY = Number(src.offsetY);
    const offsetY = Number.isFinite(rawOffsetY)
      ? Math.round(clamp(rawOffsetY, 0, 300))
      : DEFAULT_OVERLAY_SETTINGS.offsetY;

    const position = OVERLAY_POSITIONS.includes(src.position)
      ? src.position
      : DEFAULT_OVERLAY_SETTINGS.position;

    const visibility = OVERLAY_VISIBILITIES.includes(src.visibility)
      ? src.visibility
      : DEFAULT_OVERLAY_SETTINGS.visibility;

    const timerMode = OVERLAY_TIMER_MODES.includes(src.timerMode)
      ? src.timerMode
      : DEFAULT_OVERLAY_SETTINGS.timerMode;

    const fontFamily = OVERLAY_FONTS.includes(src.fontFamily)
      ? src.fontFamily
      : DEFAULT_OVERLAY_SETTINGS.fontFamily;

    const hudStyle = OVERLAY_HUD_STYLES.includes(src.hudStyle)
      ? src.hudStyle
      : DEFAULT_OVERLAY_SETTINGS.hudStyle;

    const customX = (src.customX !== null && src.customX !== undefined && src.customX !== '' && Number.isFinite(Number(src.customX)))
      ? Math.round(Number(src.customX))
      : null;

    const customY = (src.customY !== null && src.customY !== undefined && src.customY !== '' && Number.isFinite(Number(src.customY)))
      ? Math.round(Number(src.customY))
      : null;

    const displayId = (src.displayId !== null && src.displayId !== undefined && src.displayId !== '' && Number.isFinite(Number(src.displayId)))
      ? Number(src.displayId)
      : null;

    const hotkeyCheck = validateOverlayShortcut(src.hotkey);
    const hotkey = hotkeyCheck.valid ? hotkeyCheck.normalized : DEFAULT_OVERLAY_HOTKEY;

    return {
      enabled: src.enabled !== undefined ? !!src.enabled : DEFAULT_OVERLAY_SETTINGS.enabled,
      visibility,
      position,
      displayId,
      offsetX,
      offsetY,
      customX,
      customY,
      scale,
      opacity,
      bgOpacity,
      textColor: normalizeHexColor(src.textColor, DEFAULT_OVERLAY_SETTINGS.textColor),
      runningColor: normalizeHexColor(src.runningColor, DEFAULT_OVERLAY_SETTINGS.runningColor),
      pausedColor: normalizeHexColor(src.pausedColor, DEFAULT_OVERLAY_SETTINGS.pausedColor),
      fontFamily,
      hudStyle,
      showStatusText: src.showStatusText !== undefined ? !!src.showStatusText : DEFAULT_OVERLAY_SETTINGS.showStatusText,
      showGameName: src.showGameName !== undefined ? !!src.showGameName : DEFAULT_OVERLAY_SETTINGS.showGameName,
      timerMode,
      hotkeyEnabled: src.hotkeyEnabled !== undefined ? !!src.hotkeyEnabled : DEFAULT_OVERLAY_SETTINGS.hotkeyEnabled,
      hotkey
    };
  }

  function shouldShowOverlay(config, status, forceVisible = false) {
    if (forceVisible) return true;
    if (!config || !config.enabled) return false;
    if (config.visibility === 'always') return true;
    return status === 'running' || status === 'paused';
  }

  function findNearestDisplay(displays, centerX, centerY, fallbackDisplay) {
    if (!Array.isArray(displays) || displays.length === 0) return fallbackDisplay;
    for (const d of displays) {
      const b = d && (d.bounds || d.workArea);
      if (!b) continue;
      if (centerX >= b.x && centerX < b.x + b.width && centerY >= b.y && centerY < b.y + b.height) {
        return d;
      }
    }
    let best = displays[0] || fallbackDisplay;
    let bestDistSq = Infinity;
    for (const d of displays) {
      const b = d && (d.bounds || d.workArea);
      if (!b) continue;
      const cx = clamp(centerX, b.x, b.x + b.width);
      const cy = clamp(centerY, b.y, b.y + b.height);
      const dx = centerX - cx;
      const dy = centerY - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = d;
      }
    }
    return best || fallbackDisplay;
  }

  function computeOverlayBounds(primaryDisplay, contentSize, config, allDisplays = []) {
    const cfg = normalizeOverlaySettings(config);
    const width = Math.max(80, Math.min(900, Math.ceil(Number(contentSize && contentSize.width) || 220)));
    const height = Math.max(36, Math.min(360, Math.ceil(Number(contentSize && contentSize.height) || 64)));

    const displays = Array.isArray(allDisplays) ? allDisplays.filter(Boolean) : [];
    const fallbackDisplay = primaryDisplay || displays[0] || {
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 }
    };

    let targetDisplay = fallbackDisplay;
    if (cfg.displayId !== null && displays.length > 0) {
      const matched = displays.find(d => d && d.id === cfg.displayId);
      if (matched) targetDisplay = matched;
    }

    if (cfg.position === 'custom' && cfg.customX !== null && cfg.customY !== null) {
      const centerX = cfg.customX + width / 2;
      const centerY = cfg.customY + height / 2;
      const nearest = findNearestDisplay(displays.length > 0 ? displays : [targetDisplay], centerX, centerY, targetDisplay);
      const b = (nearest && (nearest.bounds || nearest.workArea)) || { x: 0, y: 0, width: 1920, height: 1080 };
      const maxX = Math.max(b.x, b.x + b.width - width);
      const maxY = Math.max(b.y, b.y + b.height - height);
      const x = clamp(cfg.customX, b.x, maxX);
      const y = clamp(cfg.customY, b.y, maxY);
      return { x: Math.round(x), y: Math.round(y), width, height };
    }

    const area = (targetDisplay && (targetDisplay.workArea || targetDisplay.bounds)) || { x: 0, y: 0, width: 1920, height: 1080 };
    const ox = cfg.offsetX;
    const oy = cfg.offsetY;

    let x = area.x + ox;
    let y = area.y + oy;

    switch (cfg.position) {
      case 'top-left':
        x = area.x + ox;
        y = area.y + oy;
        break;
      case 'top-center':
        x = area.x + Math.round((area.width - width) / 2);
        y = area.y + oy;
        break;
      case 'top-right':
        x = area.x + area.width - width - ox;
        y = area.y + oy;
        break;
      case 'middle-left':
        x = area.x + ox;
        y = area.y + Math.round((area.height - height) / 2);
        break;
      case 'middle-right':
        x = area.x + area.width - width - ox;
        y = area.y + Math.round((area.height - height) / 2);
        break;
      case 'bottom-left':
        x = area.x + ox;
        y = area.y + area.height - height - oy;
        break;
      case 'bottom-center':
        x = area.x + Math.round((area.width - width) / 2);
        y = area.y + area.height - height - oy;
        break;
      case 'bottom-right':
        x = area.x + area.width - width - ox;
        y = area.y + area.height - height - oy;
        break;
      default:
        x = area.x + ox;
        y = area.y + oy;
        break;
    }

    const maxX = Math.max(area.x, area.x + area.width - width);
    const maxY = Math.max(area.y, area.y + area.height - height);
    x = clamp(x, area.x, maxX);
    y = clamp(y, area.y, maxY);

    return { x: Math.round(x), y: Math.round(y), width, height };
  }

  function sortDisplaysForUI(displays, primaryId) {
    if (!Array.isArray(displays)) return [];
    return displays.filter(Boolean).slice().sort((a, b) => {
      const aPrimary = primaryId !== undefined && primaryId !== null && a.id === primaryId ? 0 : 1;
      const bPrimary = primaryId !== undefined && primaryId !== null && b.id === primaryId ? 0 : 1;
      if (aPrimary !== bPrimary) return aPrimary - bPrimary;

      const ax = (a.bounds && Number.isFinite(a.bounds.x)) ? a.bounds.x : 0;
      const bx = (b.bounds && Number.isFinite(b.bounds.x)) ? b.bounds.x : 0;
      if (ax !== bx) return ax - bx;

      const ay = (a.bounds && Number.isFinite(a.bounds.y)) ? a.bounds.y : 0;
      const by = (b.bounds && Number.isFinite(b.bounds.y)) ? b.bounds.y : 0;
      if (ay !== by) return ay - by;

      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });
  }

  const exported = {
    OVERLAY_POSITIONS,
    OVERLAY_VISIBILITIES,
    OVERLAY_TIMER_MODES,
    OVERLAY_FONTS,
    OVERLAY_HUD_STYLES,
    OVERLAY_HUD_STYLE_DEFAULT_FONTS,
    OVERLAY_THEME_PRESETS,
    DEFAULT_OVERLAY_HOTKEY,
    DEFAULT_OVERLAY_SETTINGS,
    normalizeHexColor,
    normalizeOverlaySettings,
    shouldShowOverlay,
    computeOverlayBounds,
    sortDisplaysForUI,
    formatShortcutForDisplay,
    eventToAccelerator,
    validateOverlayShortcut
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.OVERLAY_POSITIONS = OVERLAY_POSITIONS;
    root.OVERLAY_VISIBILITIES = OVERLAY_VISIBILITIES;
    root.OVERLAY_TIMER_MODES = OVERLAY_TIMER_MODES;
    root.OVERLAY_FONTS = OVERLAY_FONTS;
    root.OVERLAY_HUD_STYLES = OVERLAY_HUD_STYLES;
    root.OVERLAY_HUD_STYLE_DEFAULT_FONTS = OVERLAY_HUD_STYLE_DEFAULT_FONTS;
    root.OVERLAY_THEME_PRESETS = OVERLAY_THEME_PRESETS;
    root.DEFAULT_OVERLAY_HOTKEY = DEFAULT_OVERLAY_HOTKEY;
    root.DEFAULT_OVERLAY_SETTINGS = DEFAULT_OVERLAY_SETTINGS;
    root.normalizeHexColor = normalizeHexColor;
    root.normalizeOverlaySettings = normalizeOverlaySettings;
    root.shouldShowOverlay = shouldShowOverlay;
    root.computeOverlayBounds = computeOverlayBounds;
    root.sortDisplaysForUI = sortDisplaysForUI;
    root.formatShortcutForDisplay = formatShortcutForDisplay;
    root.eventToAccelerator = eventToAccelerator;
    root.validateOverlayShortcut = validateOverlayShortcut;
  }
})(typeof window !== 'undefined' ? window : globalThis);
