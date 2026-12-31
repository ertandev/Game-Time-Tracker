'use strict';

// ─── Statistics & Analytics Dashboard ────────────────────────────────────────
(function () {
  let statsOpen = false;
  let selectedRange = 'all';       // 'all' | 'today' | 'yesterday' | 'this-week' | 'last-week' | '7d' | '14d' | '30d' | '90d' | 'this-month' | 'last-month' | 'this-year' | 'last-year' | 'year:YYYY' | 'month:YYYY-MM' | 'custom:YYYY-MM-DD..YYYY-MM-DD'
  let selectedGameFilter = 'all';  // 'all' | gameId
  let selectedGranularity = 'month'; // 'month' | 'week' | 'day'
  let userPinnedGranularity = false;
  let heatmapYear = new Date().getFullYear();

  // Range popover state
  let rangePopoverEl = null;
  let rangePopoverOpen = false;
  let rangePopoverTab = 'custom'; // 'custom' | 'months'
  let quickMoreMenuEl = null;
  let quickMoreMenuOpen = false;
  let monthPickerYear = new Date().getFullYear();
  let customCalYear = new Date().getFullYear();
  let customCalMonth = new Date().getMonth();
  let customCalView = 'days'; // 'days' | 'wheel'
  let customCalWheelFocus = 'month'; // 'month' | 'year'
  let activeWheelCleanup = null;
  let activeWheelApi = null;
  let draftStartKey = null;
  let draftEndKey = null;
  let hoverDayKey = null;
  let streakTooltipHtml = '';
  let lastBannerGameId = null;
  const exportImageCache = new Map();

  // KPI Detail Modal state
  let kpiDetailOpen = false;
  let kpiDetailType = 'total-time'; // 'total-time' | 'sessions' | 'streak' | 'marathon'
  let kpiDetailSessionTab = 'recent'; // 'recent' | 'shortest' | 'noted'
  let lastFilteredSessions = [];

  // Keep DLC slices distinct when a game has no individual content colors.
  const DONUT_FALLBACK_COLORS = [
    'var(--stats-accent, var(--accent))',
    'var(--secondary)',
    'color-mix(in srgb, var(--stats-accent, var(--accent)) 45%, var(--s3))',
    'var(--text)',
    'color-mix(in srgb, var(--stats-accent, var(--accent)) 65%, var(--text))',
    'var(--muted)',
    'color-mix(in srgb, var(--stats-accent, var(--accent)) 72%, var(--s3))',
    'var(--line-strong)'
  ];

  // ── Shared Floating Chart Tooltip ──
  let chartTooltipEl = null;
  function ensureChartTooltip() {
    if (chartTooltipEl) return chartTooltipEl;
    chartTooltipEl = document.createElement('div');
    chartTooltipEl.id = 'statsChartTooltip';
    chartTooltipEl.className = 'stats-chart-tooltip';
    document.body.appendChild(chartTooltipEl);
    return chartTooltipEl;
  }

  function showChartTooltip(e, html) {
    const el = ensureChartTooltip();
    el.innerHTML = html;
    el.classList.add('visible');
    moveChartTooltip(e);
  }

  function moveChartTooltip(e) {
    if (!chartTooltipEl || !chartTooltipEl.classList.contains('visible')) return;
    const padX = 14;
    const padY = 14;
    const rect = chartTooltipEl.getBoundingClientRect();
    let x = e.clientX + padX;
    let y = e.clientY - rect.height - 10;
    if (x + rect.width > window.innerWidth - 10) {
      x = e.clientX - rect.width - padX;
    }
    if (y < 10) {
      y = e.clientY + padY;
    }
    chartTooltipEl.style.left = `${Math.max(8, Math.round(x))}px`;
    chartTooltipEl.style.top = `${Math.max(8, Math.round(y))}px`;
  }

  function hideChartTooltip() {
    if (chartTooltipEl) chartTooltipEl.classList.remove('visible');
  }

  // ── Localization & Formatting Helpers ──
  function getDict() {
    return (typeof TRANSLATIONS !== 'undefined' && TRANSLATIONS[settings.lang || 'tr']) ||
      (typeof TRANSLATIONS !== 'undefined' && TRANSLATIONS.tr) || {};
  }

  function getLocale() {
    return (settings.lang || 'tr') === 'tr' ? 'tr-TR' : 'en-US';
  }

  function esc(str) {
    if (typeof escapeHtml === 'function') return escapeHtml(str);
    return String(str || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function localDayKey(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function parseDayKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function fmtCompactHours(ms) {
    const dict = getDict();
    const hUnit = dict.dur_hour || 'sa';
    const mUnit = dict.dur_min || 'dk';
    if (!ms || ms <= 0) return `0${mUnit}`;
    const totalMin = Math.round(ms / 60000);
    if (totalMin < 60) return `${Math.max(1, totalMin)}${mUnit}`;
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h >= 100 || m === 0) return `${h}${hUnit}`;
    return `${h}${hUnit} ${m}${mUnit}`;
  }

  function fmtAxisTick(ms) {
    const dict = getDict();
    const hUnit = dict.dur_hour || 'sa';
    const mUnit = dict.dur_min || 'dk';
    if (ms <= 0) return '0';
    const hours = ms / 3600000;
    if (hours >= 1) {
      return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}${hUnit}`;
    }
    return `${Math.round(ms / 60000)}${mUnit}`;
  }

  function fmtShortDate(ts) {
    const d = new Date(ts);
    return d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function fmtDayMonth(d) {
    return d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short' });
  }

  function getMonthShortNames() {
    const loc = getLocale();
    return Array.from({ length: 12 }, (_, m) =>
      new Date(2026, m, 1).toLocaleDateString(loc, { month: 'short' })
    );
  }

  function getMonthLongNames() {
    const loc = getLocale();
    return Array.from({ length: 12 }, (_, m) => {
      const raw = new Date(2026, m, 1).toLocaleDateString(loc, { month: 'long' });
      return raw.charAt(0).toLocaleUpperCase(loc) + raw.slice(1);
    });
  }

  function getWeekdayNames(short = true) {
    const loc = getLocale();
    // 2026-01-05 is a Monday
    return Array.from({ length: 7 }, (_, i) =>
      new Date(2026, 0, 5 + i).toLocaleDateString(loc, { weekday: short ? 'short' : 'long' })
    );
  }

  // ── Data Gathering & Filtering ──
  function parseTimestamp(raw, fallbackDateKey) {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
    if (typeof raw === 'string' && raw.trim()) {
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    if (typeof fallbackDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fallbackDateKey)) {
      const [y, m, d] = fallbackDateKey.split('-').map(Number);
      return new Date(y, m - 1, d, 12, 0, 0, 0).getTime();
    }
    return 0;
  }

  function getAllNormalizedSessions() {
    const list = [];
    (games || []).forEach(g => {
      (g.sessions || []).forEach(s => {
        if (!s) return;
        const duration = Number(s.durationMs ?? s.duration) || 0;
        if (duration <= 0) return;
        const start = parseTimestamp(s.startTs ?? s.start, s.dateKey);
        if (!start) return;
        const end = parseTimestamp(s.endTs ?? s.end) || (start + duration);
        list.push({
          id: s.id,
          gameId: g.id,
          gameName: g.name,
          gameColor: g.color || 'var(--accent)',
          gameIcon: g.icon || null,
          dlcId: s.dlcId || null,
          note: s.note || '',
          start,
          end,
          duration
        });
      });
    });
    return list;
  }

  function getAvailableYears(allSessions) {
    const years = new Set([new Date().getFullYear()]);
    allSessions.forEach(s => years.add(new Date(s.start).getFullYear()));
    return Array.from(years).sort((a, b) => b - a);
  }

  function getRangeBounds(range) {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();
    const startOfToday = new Date(y, m, d, 0, 0, 0, 0).getTime();
    const endOfToday = new Date(y, m, d, 23, 59, 59, 999).getTime();

    if (!range || range === 'all') return { startMs: 0, endMs: Infinity };
    if (range === 'today') return { startMs: startOfToday, endMs: endOfToday };
    if (range === 'yesterday') {
      return {
        startMs: new Date(y, m, d - 1, 0, 0, 0, 0).getTime(),
        endMs: new Date(y, m, d - 1, 23, 59, 59, 999).getTime()
      };
    }
    if (range === 'this-week') {
      const dow = (now.getDay() + 6) % 7; // Mon=0
      return {
        startMs: new Date(y, m, d - dow, 0, 0, 0, 0).getTime(),
        endMs: endOfToday
      };
    }
    if (range === 'last-week') {
      const dow = (now.getDay() + 6) % 7;
      return {
        startMs: new Date(y, m, d - dow - 7, 0, 0, 0, 0).getTime(),
        endMs: new Date(y, m, d - dow - 1, 23, 59, 59, 999).getTime()
      };
    }
    if (range === '7d') {
      return { startMs: new Date(y, m, d - 6, 0, 0, 0, 0).getTime(), endMs: endOfToday };
    }
    if (range === '14d') {
      return { startMs: new Date(y, m, d - 13, 0, 0, 0, 0).getTime(), endMs: endOfToday };
    }
    if (range === '30d') {
      return { startMs: new Date(y, m, d - 29, 0, 0, 0, 0).getTime(), endMs: endOfToday };
    }
    if (range === '90d') {
      return { startMs: new Date(y, m, d - 89, 0, 0, 0, 0).getTime(), endMs: endOfToday };
    }
    if (range === 'this-month') {
      return { startMs: new Date(y, m, 1, 0, 0, 0, 0).getTime(), endMs: endOfToday };
    }
    if (range === 'last-month') {
      return {
        startMs: new Date(y, m - 1, 1, 0, 0, 0, 0).getTime(),
        endMs: new Date(y, m, 0, 23, 59, 59, 999).getTime()
      };
    }
    if (range === 'this-year') {
      return { startMs: new Date(y, 0, 1, 0, 0, 0, 0).getTime(), endMs: endOfToday };
    }
    if (range === 'last-year') {
      return {
        startMs: new Date(y - 1, 0, 1, 0, 0, 0, 0).getTime(),
        endMs: new Date(y - 1, 11, 31, 23, 59, 59, 999).getTime()
      };
    }
    if (range.startsWith('year:')) {
      const yr = parseInt(range.slice(5), 10);
      if (Number.isFinite(yr)) {
        return {
          startMs: new Date(yr, 0, 1, 0, 0, 0, 0).getTime(),
          endMs: new Date(yr, 11, 31, 23, 59, 59, 999).getTime()
        };
      }
    }
    if (range.startsWith('month:')) {
      const [yr, mo] = range.slice(6).split('-').map(Number);
      if (Number.isFinite(yr) && Number.isFinite(mo) && mo >= 1 && mo <= 12) {
        return {
          startMs: new Date(yr, mo - 1, 1, 0, 0, 0, 0).getTime(),
          endMs: new Date(yr, mo, 0, 23, 59, 59, 999).getTime()
        };
      }
    }
    if (range.startsWith('custom:')) {
      const [sKey, eKey] = range.slice(7).split('..');
      if (sKey && eKey && /^\d{4}-\d{2}-\d{2}$/.test(sKey) && /^\d{4}-\d{2}-\d{2}$/.test(eKey)) {
        const sD = parseDayKey(sKey);
        const eD = parseDayKey(eKey);
        const [a, b] = sD <= eD ? [sD, eD] : [eD, sD];
        return {
          startMs: new Date(a.getFullYear(), a.getMonth(), a.getDate(), 0, 0, 0, 0).getTime(),
          endMs: new Date(b.getFullYear(), b.getMonth(), b.getDate(), 23, 59, 59, 999).getTime()
        };
      }
    }
    return { startMs: 0, endMs: Infinity };
  }

  function getRangeDisplayLabel(range) {
    const dict = getDict();
    const presetLabels = {
      'all': dict.stats_range_all || 'Tüm Zamanlar',
      'today': dict.stats_range_today || 'Bugün',
      'yesterday': dict.stats_range_yesterday || 'Dün',
      'this-week': dict.stats_range_this_week || 'Bu Hafta',
      'last-week': dict.stats_range_last_week || 'Geçen Hafta',
      '7d': dict.stats_range_7d || 'Son 7 Gün',
      '14d': dict.stats_range_14d || 'Son 14 Gün',
      '30d': dict.stats_range_30d || 'Son 30 Gün',
      '90d': dict.stats_range_90d || 'Son 90 Gün',
      'this-month': dict.stats_range_this_month || 'Bu Ay',
      'last-month': dict.stats_range_last_month || 'Geçen Ay',
      'this-year': dict.stats_range_this_year || 'Bu Yıl',
      'last-year': dict.stats_range_last_year || 'Geçen Yıl'
    };
    if (presetLabels[range]) return presetLabels[range];
    if (range && range.startsWith('year:')) {
      return range.slice(5);
    }
    if (range && range.startsWith('month:')) {
      const [yr, mo] = range.slice(6).split('-').map(Number);
      if (Number.isFinite(yr) && Number.isFinite(mo)) {
        const str = new Date(yr, mo - 1, 1).toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' });
        return str.charAt(0).toUpperCase() + str.slice(1);
      }
    }
    if (range && range.startsWith('custom:')) {
      const [sKey, eKey] = range.slice(7).split('..');
      if (sKey && eKey) {
        const sD = parseDayKey(sKey);
        const eD = parseDayKey(eKey);
        if (sKey === eKey) return fmtShortDate(sD.getTime());
        if (sD.getFullYear() === eD.getFullYear()) {
          return `${fmtDayMonth(sD)} – ${fmtShortDate(eD.getTime())}`;
        }
        return `${fmtShortDate(sD.getTime())} – ${fmtShortDate(eD.getTime())}`;
      }
    }
    return presetLabels.all;
  }

  function defaultGranularityForRange(range) {
    if (!range || range === 'all') return 'month';
    const bounds = getRangeBounds(range);
    if (!Number.isFinite(bounds.endMs) || bounds.startMs <= 0) return 'month';
    const spanDays = Math.max(1, Math.round((bounds.endMs - bounds.startMs) / 86400000) + 1);
    if (spanDays <= 45) return 'day';
    if (spanDays <= 140) return 'week';
    return 'month';
  }

  function syncHeatmapYearForRange(range) {
    const now = new Date();
    if (!range || range === 'all') return;
    if (range.startsWith('year:')) {
      const yr = parseInt(range.slice(5), 10);
      if (Number.isFinite(yr)) heatmapYear = yr;
    } else if (range === 'this-year') {
      heatmapYear = now.getFullYear();
    } else if (range === 'last-year') {
      heatmapYear = now.getFullYear() - 1;
    } else if (range.startsWith('month:')) {
      const yr = parseInt(range.slice(6, 10), 10);
      if (Number.isFinite(yr)) heatmapYear = yr;
    } else if (range === 'last-month') {
      heatmapYear = new Date(now.getFullYear(), now.getMonth() - 1, 1).getFullYear();
    } else if (range.startsWith('custom:')) {
      const parts = range.slice(7).split('..');
      if (parts[1] && /^\d{4}-\d{2}-\d{2}$/.test(parts[1])) {
        heatmapYear = parseDayKey(parts[1]).getFullYear();
      }
    }
  }

  function applySelectedRange(newRange) {
    selectedRange = newRange;
    userPinnedGranularity = false;
    syncHeatmapYearForRange(newRange);
    closeRangePopover();
    closeQuickMoreMenu();
    renderStatsDashboard();
  }

  const QUICK_BAR_RANGES = new Set(['7d', '30d', 'this-month', 'this-year', 'all']);
  const QUICK_MORE_RANGES = new Set(['today', 'yesterday', 'this-week', 'last-week', '14d', '90d', 'last-month', 'last-year']);

  function populateFilterSelects(allSessions) {
    const dict = getDict();
    const gameSel = $('statsGameSelect');
    const isQuickBarRange = QUICK_BAR_RANGES.has(selectedRange);
    const isQuickMoreRange = QUICK_MORE_RANGES.has(selectedRange);

    document.querySelectorAll('#statsQuickRangeBar .sqb-btn[data-quick-range]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.quickRange === selectedRange);
    });

    const moreBtn = $('statsQuickMoreBtn');
    const moreLbl = $('statsQuickMoreLabel');
    if (moreBtn) {
      moreBtn.classList.toggle('active', isQuickMoreRange);
      moreBtn.classList.toggle('has-label', isQuickMoreRange);
    }
    if (moreLbl) {
      moreLbl.textContent = isQuickMoreRange ? getRangeDisplayLabel(selectedRange) : '';
      moreLbl.classList.toggle('hidden', !isQuickMoreRange);
    }

    const rangeGroupEl = $('statsRangeGroup');
    if (rangeGroupEl) {
      rangeGroupEl.classList.toggle('is-range-active', !isQuickBarRange && !isQuickMoreRange);
    }

    const rangeLabelEl = $('statsRangeLabel');
    if (rangeLabelEl) {
      rangeLabelEl.textContent = (isQuickBarRange || isQuickMoreRange)
        ? (dict.stats_range_date_btn || 'Tarih')
        : getRangeDisplayLabel(selectedRange);
    }

    if (gameSel) {
      const totalsByGame = new Map();
      allSessions.forEach(s => {
        totalsByGame.set(s.gameId, (totalsByGame.get(s.gameId) || 0) + s.duration);
      });
      const sortedGames = [...(games || [])].sort((a, b) =>
        (totalsByGame.get(b.id) || 0) - (totalsByGame.get(a.id) || 0)
      );
      gameSel.innerHTML = '';
      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = dict.stats_game_all || 'Tüm Oyunlar';
      if (sortedGames.length > 0) {
        allOpt.dataset.meta = `${sortedGames.length} ${dict.stats_games_unit || 'oyun'}`;
        allOpt.dataset.dividerAfter = '1';
      }
      gameSel.appendChild(allOpt);

      sortedGames.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g.id;
        opt.textContent = g.name;
        if (g.color) opt.dataset.dotColor = g.color;
        const totalMs = totalsByGame.get(g.id) || 0;
        if (totalMs > 0) opt.dataset.meta = fmtCompactHours(totalMs);
        gameSel.appendChild(opt);
      });
      if (selectedGameFilter !== 'all' && !sortedGames.some(g => g.id === selectedGameFilter)) {
        selectedGameFilter = 'all';
      }
      gameSel.value = selectedGameFilter;
    }

    const resetBtn = $('statsFilterResetBtn');
    if (resetBtn) {
      const hasFilter = selectedRange !== 'all' || selectedGameFilter !== 'all';
      resetBtn.classList.toggle('hidden', !hasFilter);
    }
  }

  // ── Streak Calculation ──
  function computeStreaks(dayKeysSet) {
    if (!dayKeysSet.size) {
      return {
        longest: 0,
        longestStart: null,
        longestEnd: null,
        current: 0,
        currentStart: null,
        currentEnd: null
      };
    }
    const sorted = Array.from(dayKeysSet).sort();
    let longest = 1;
    let longestStart = sorted[0];
    let longestEnd = sorted[0];
    let run = 1;
    let runStart = sorted[0];

    for (let i = 1; i < sorted.length; i++) {
      const prev = parseDayKey(sorted[i - 1]);
      const curr = parseDayKey(sorted[i]);
      const diffDays = Math.round((curr - prev) / 86400000);
      if (diffDays === 1) {
        run++;
        if (run >= longest) {
          longest = run;
          longestStart = runStart;
          longestEnd = sorted[i];
        }
      } else if (diffDays > 1) {
        run = 1;
        runStart = sorted[i];
        if (longest === 1) {
          longestStart = sorted[i];
          longestEnd = sorted[i];
        }
      }
    }

    // Current streak: must include today or yesterday
    const todayKey = localDayKey(Date.now());
    const yestKey = localDayKey(Date.now() - 86400000);
    let current = 0;
    let currentStart = null;
    let currentEnd = null;
    let cursor = null;
    if (dayKeysSet.has(todayKey)) {
      cursor = parseDayKey(todayKey);
      currentEnd = todayKey;
    } else if (dayKeysSet.has(yestKey)) {
      cursor = parseDayKey(yestKey);
      currentEnd = yestKey;
    }

    while (cursor) {
      const k = localDayKey(cursor.getTime());
      if (dayKeysSet.has(k)) {
        current++;
        currentStart = k;
        cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
      } else {
        break;
      }
    }

    return { longest, longestStart, longestEnd, current, currentStart, currentEnd };
  }

  function fmtDateRangeCompact(startKey, endKey) {
    if (!startKey || !endKey) return '';
    const sD = parseDayKey(startKey);
    const eD = parseDayKey(endKey);
    if (startKey === endKey) return fmtShortDate(sD.getTime());
    if (sD.getFullYear() === eD.getFullYear()) {
      return `${fmtDayMonth(sD)} – ${fmtShortDate(eD.getTime())}`;
    }
    return `${fmtShortDate(sD.getTime())} – ${fmtShortDate(eD.getTime())}`;
  }

  // ── Theme Accent for Stats Page ──
  function getActiveAccent() {
    if (selectedGameFilter !== 'all') {
      const g = (games || []).find(x => x.id === selectedGameFilter);
      if (g && g.color) return g.color;
    }
    return 'var(--accent)';
  }

  // ── Render KPI Cards ──
  function renderKpis(sessions) {
    const dict = getDict();
    const totalMs = sessions.reduce((a, s) => a + s.duration, 0);
    const totalSessions = sessions.length;
    const avgMs = totalSessions ? totalMs / totalSessions : 0;

    const dayMap = new Map();
    let longestSession = null;
    sessions.forEach(s => {
      const k = localDayKey(s.start);
      dayMap.set(k, (dayMap.get(k) || 0) + s.duration);
      if (!longestSession || s.duration > longestSession.duration) {
        longestSession = s;
      }
    });

    const activeDays = dayMap.size;
    const avgPerActiveDay = activeDays ? totalMs / activeDays : 0;
    const streaks = computeStreaks(new Set(dayMap.keys()));

    const dayWord = dict.stats_days_unit || 'gün';

    $('statsKpiTotalTime').textContent = fmtCompactHours(totalMs);
    $('statsKpiTotalTimeSub').textContent = (dict.stats_kpi_total_sub || '{days} aktif gün • gün ort. {avg}')
      .replace('{days}', activeDays)
      .replace('{avg}', fmtCompactHours(avgPerActiveDay));

    $('statsKpiSessions').textContent = totalSessions.toLocaleString(getLocale());
    $('statsKpiSessionsSub').textContent = (dict.stats_kpi_sessions_sub || 'Ort. oturum: {avg}')
      .replace('{avg}', fmtCompactHours(avgMs));

    $('statsKpiStreak').textContent = `${streaks.longest} ${dayWord}`;
    const streakRangeEl = $('statsKpiStreakRange');
    const longestRangeText = fmtDateRangeCompact(streaks.longestStart, streaks.longestEnd);
    if (streakRangeEl) {
      if (streaks.longest > 0 && longestRangeText) {
        streakRangeEl.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg><span>${esc(longestRangeText)}</span>`;
        streakRangeEl.classList.remove('hidden');
      } else {
        streakRangeEl.innerHTML = '';
        streakRangeEl.classList.add('hidden');
      }
    }
    $('statsKpiStreakSub').textContent = (dict.stats_kpi_streak_sub || 'Mevcut seri: {cur} gün')
      .replace('{cur}', streaks.current);

    // Build detailed hover tooltip for the Longest Streak KPI card
    if (streaks.longest > 0 && streaks.longestStart && streaks.longestEnd) {
      let streakTotalMs = 0;
      dayMap.forEach((ms, k) => {
        if (k >= streaks.longestStart && k <= streaks.longestEnd) streakTotalMs += ms;
      });
      const currentRangeText = streaks.current > 0 ? fmtDateRangeCompact(streaks.currentStart, streaks.currentEnd) : '';
      streakTooltipHtml = `
        <div class="sct-title">${esc(dict.stats_kpi_streak || 'En Uzun Seri')} • ${streaks.longest} ${esc(dayWord)}</div>
        <div class="sct-row"><span>${esc(dict.stats_kpi_streak_dates || 'Tarih Aralığı')}</span><strong>${esc(longestRangeText)}</strong></div>
        <div class="sct-row"><span>${esc(dict.stats_kpi_streak_total_dur || 'Seri Toplam Süre')}</span><strong>${esc(fmtCompactHours(streakTotalMs))}</strong></div>
        <div class="sct-row"><span>${esc(dict.stats_kpi_streak_current || 'Mevcut Seri')}</span><strong>${streaks.current} ${esc(dayWord)}${currentRangeText ? ` (${esc(currentRangeText)})` : ''}</strong></div>
      `;
    } else {
      streakTooltipHtml = '';
    }

    if (longestSession) {
      $('statsKpiMarathon').textContent = fmtCompactHours(longestSession.duration);
      $('statsKpiMarathonSub').textContent = `${longestSession.gameName} • ${fmtShortDate(longestSession.start)}`;
    } else {
      $('statsKpiMarathon').textContent = '—';
      $('statsKpiMarathonSub').textContent = '—';
    }
  }

  // ── Render Donut / Pie Chart ──
  function renderDonutChart(sessions) {
    const dict = getDict();
    const wrap = $('statsDonutWrap');
    const legendEl = $('statsDonutLegend');
    const titleEl = $('statsDonutTitle');
    const hintEl = $('statsDonutHint');
    const backBtn = $('statsDonutBackBtn');
    if (!wrap || !legendEl) return;
    if (backBtn) backBtn.classList.toggle('hidden', selectedGameFilter === 'all');

    const totalMs = sessions.reduce((a, s) => a + s.duration, 0);
    let items = [];
    let isDlcBreakdown = false;

    if (selectedGameFilter !== 'all') {
      const g = (games || []).find(x => x.id === selectedGameFilter);
      const hasDlcSessions = sessions.some(s => s.dlcId);
      if (g && hasDlcSessions) {
        isDlcBreakdown = true;
        const bucketMap = new Map();
        sessions.forEach(s => {
          const key = s.dlcId || '__base__';
          bucketMap.set(key, (bucketMap.get(key) || 0) + s.duration);
        });
        let colorIdx = 0;
        items = Array.from(bucketMap.entries()).map(([key, ms]) => {
          if (key === '__base__') {
            return {
              id: '__base__',
              label: dict.base_game || 'Ana Oyun',
              ms,
              color: g.color || DONUT_FALLBACK_COLORS[0],
              clickable: false
            };
          }
          const dlc = (g.dlcs || []).find(d => d.id === key);
          colorIdx++;
          return {
            id: key,
            label: dlc ? dlc.name : 'DLC',
            ms,
            color: DONUT_FALLBACK_COLORS[colorIdx % DONUT_FALLBACK_COLORS.length],
            clickable: false
          };
        }).sort((a, b) => b.ms - a.ms);
      }
    }

    if (!isDlcBreakdown) {
      const byGame = new Map();
      sessions.forEach(s => {
        const cur = byGame.get(s.gameId) || {
          id: s.gameId,
          label: s.gameName,
          ms: 0,
          color: s.gameColor,
          sessions: 0,
          clickable: selectedGameFilter === 'all'
        };
        cur.ms += s.duration;
        cur.sessions += 1;
        byGame.set(s.gameId, cur);
      });
      items = Array.from(byGame.values()).sort((a, b) => b.ms - a.ms);
    }

    if (titleEl) {
      titleEl.textContent = isDlcBreakdown
        ? (dict.stats_donut_dlc_title || 'Ana Oyun & DLC Dağılımı')
        : (dict.stats_donut_title || 'Oyun Dağılımı');
    }
    if (hintEl) {
      hintEl.textContent = isDlcBreakdown
        ? (dict.stats_donut_dlc_hint || 'Seçili oyundaki içerik dağılımı')
        : (selectedGameFilter !== 'all'
          ? (dict.stats_donut_single_hint || 'Seçili oyun özeti')
          : (dict.stats_donut_hint || 'Filtrelemek için bir oyuna tıkla'));
    }

    // Group tiny tail into "Other" for SVG slices (keep top 7 + Other)
    const MAX_SLICES = 7;
    let chartSlices = items;
    if (items.length > MAX_SLICES) {
      const head = items.slice(0, MAX_SLICES);
      const tailMs = items.slice(MAX_SLICES).reduce((a, x) => a + x.ms, 0);
      chartSlices = [
        ...head,
        {
          id: '__other__',
          label: dict.stats_other_games || 'Diğer Oyunlar',
          ms: tailMs,
          color: 'var(--muted)',
          clickable: false
        }
      ];
    }

    const size = 210;
    const cx = size / 2;
    const cy = size / 2;
    const r = 78;
    const strokeW = 24;
    const circumference = 2 * Math.PI * r;

    let svgSlices = '';
    if (chartSlices.length === 1) {
      const s0 = chartSlices[0];
      svgSlices = `<circle class="stats-donut-slice" data-slice-id="${esc(s0.id)}" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${esc(s0.color)}" stroke-width="${strokeW}" />`;
    } else {
      let accOffset = 0;
      const gapPx = 2.4;
      chartSlices.forEach((item) => {
        const frac = totalMs > 0 ? item.ms / totalMs : 0;
        const segLen = Math.max(2, frac * circumference - gapPx);
        svgSlices += `<circle class="stats-donut-slice" data-slice-id="${esc(item.id)}" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${esc(item.color)}" stroke-width="${strokeW}" stroke-dasharray="${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}" stroke-dashoffset="${(-accOffset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`;
        accOffset += frac * circumference;
      });
    }

    wrap.innerHTML = `
      <svg class="stats-donut-svg" viewBox="0 0 ${size} ${size}">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--s2)" stroke-width="${strokeW}" />
        ${svgSlices}
      </svg>
      <div class="stats-donut-center" id="statsDonutCenter">
        <span class="stats-donut-center-val">${esc(fmtCompactHours(totalMs))}</span>
        <span class="stats-donut-center-lbl">${esc(dict.stats_donut_total || 'Toplam')}</span>
      </div>
    `;

    const centerEl = $('statsDonutCenter');
    const setCenter = (val, lbl) => {
      if (!centerEl) return;
      centerEl.innerHTML = `
        <span class="stats-donut-center-val">${esc(val)}</span>
        <span class="stats-donut-center-lbl"><span class="stats-donut-marquee-track"><span class="stats-donut-marquee-copy">${esc(lbl)}</span></span></span>
      `;
      const lblWrap = centerEl.querySelector('.stats-donut-center-lbl');
      const track = centerEl.querySelector('.stats-donut-marquee-track');
      const copy = centerEl.querySelector('.stats-donut-marquee-copy');
      if (lblWrap && track && copy && copy.scrollWidth > lblWrap.clientWidth + 2) {
        const clone = document.createElement('span');
        clone.className = 'stats-donut-marquee-copy';
        clone.setAttribute('aria-hidden', 'true');
        clone.textContent = lbl;
        track.appendChild(clone);
        const durSec = Math.max(4.5, (copy.scrollWidth + 28) / 34);
        track.style.setProperty('--marquee-dur', `${durSec.toFixed(2)}s`);
        lblWrap.classList.add('is-marquee');
      }
    };
    const resetCenter = () => setCenter(fmtCompactHours(totalMs), dict.stats_donut_total || 'Toplam');

    const highlightId = (id) => {
      wrap.querySelectorAll('.stats-donut-slice').forEach(el => {
        el.classList.toggle('is-dimmed', id !== null && el.dataset.sliceId !== id);
        el.classList.toggle('is-active', id !== null && el.dataset.sliceId === id);
      });
      legendEl.querySelectorAll('.stats-legend-row').forEach(el => {
        el.classList.toggle('is-active', id !== null && el.dataset.itemId === id);
      });
    };

    const handleToggleGame = (item) => {
      if (!item.clickable) return;
      selectedGameFilter = (selectedGameFilter === item.id) ? 'all' : item.id;
      renderStatsDashboard();
      recordStatsHistory();
    };

    // Bind slice interactions
    wrap.querySelectorAll('.stats-donut-slice').forEach(el => {
      const item = chartSlices.find(x => x.id === el.dataset.sliceId);
      if (!item) return;
      const pct = totalMs > 0 ? ((item.ms / totalMs) * 100).toFixed(1) : '0.0';
      if (item.clickable) el.style.cursor = 'pointer';
      el.addEventListener('mouseenter', (e) => {
        highlightId(item.id);
        setCenter(`${pct}%`, item.label);
        showChartTooltip(e, `
          <div class="sct-title">${esc(item.label)}</div>
          <div class="sct-row"><span>${esc(dict.stats_tt_duration || 'Süre')}</span><strong>${esc(fmtCompactHours(item.ms))}</strong></div>
          <div class="sct-row"><span>${esc(dict.stats_tt_share || 'Pay')}</span><strong>${pct}%</strong></div>
        `);
      });
      el.addEventListener('mousemove', moveChartTooltip);
      el.addEventListener('mouseleave', () => {
        highlightId(null);
        resetCenter();
        hideChartTooltip();
      });
      el.addEventListener('click', () => handleToggleGame(item));
    });

    // Build Legend
    legendEl.innerHTML = '';
    items.forEach(item => {
      const pct = totalMs > 0 ? ((item.ms / totalMs) * 100) : 0;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'stats-legend-row' + (item.clickable ? ' is-clickable' : '');
      row.dataset.itemId = item.id;
      row.innerHTML = `
        <span class="stats-legend-dot" style="background:${esc(item.color)}"></span>
        <div class="stats-legend-info">
          <div class="stats-legend-top">
            <span class="stats-legend-name">${esc(item.label)}</span>
            <span class="stats-legend-dur">${esc(fmtCompactHours(item.ms))}</span>
          </div>
          <div class="stats-legend-bar-row">
            <div class="stats-legend-bar"><div class="stats-legend-fill" style="width:${Math.max(2, pct).toFixed(1)}%;background:${esc(item.color)}"></div></div>
            <span class="stats-legend-pct">${pct.toFixed(1)}%</span>
          </div>
        </div>
      `;
      row.addEventListener('mouseenter', () => {
        highlightId(item.id);
        setCenter(`${pct.toFixed(1)}%`, item.label);
      });
      row.addEventListener('mouseleave', () => {
        highlightId(null);
        resetCenter();
      });
      row.addEventListener('click', () => handleToggleGame(item));
      legendEl.appendChild(row);
    });
  }

  // ── Render Timeline Bar Chart ──
  function buildTimelineBuckets(sessions, granularity) {
    const monthNames = getMonthShortNames();
    const buckets = [];
    const map = new Map();
    const now = new Date();

    const addBucket = (key, label, fullLabel) => {
      const b = { key, label, fullLabel, ms: 0, count: 0, byGame: new Map() };
      buckets.push(b);
      map.set(key, b);
    };

    if (granularity === 'month') {
      const bounds = getRangeBounds(selectedRange);
      const nowY = now.getFullYear();
      const singleYear = selectedRange.startsWith('year:')
        ? parseInt(selectedRange.slice(5), 10)
        : (selectedRange === 'this-year' ? nowY : (selectedRange === 'last-year' ? nowY - 1 : null));

      if (singleYear) {
        for (let m = 0; m < 12; m++) {
          const key = `${singleYear}-${String(m + 1).padStart(2, '0')}`;
          addBucket(key, monthNames[m], `${monthNames[m]} ${singleYear}`);
        }
      } else if (selectedRange !== 'all' && bounds.startMs > 0 && Number.isFinite(bounds.endMs)) {
        const startD = new Date(bounds.startMs);
        const endD = new Date(bounds.endMs);
        let startIdx = startD.getFullYear() * 12 + startD.getMonth();
        const endIdx = endD.getFullYear() * 12 + endD.getMonth();
        if (endIdx - startIdx > 17) startIdx = endIdx - 17;
        for (let idx = startIdx; idx <= endIdx; idx++) {
          const y = Math.floor(idx / 12);
          const m = idx % 12;
          const key = `${y}-${String(m + 1).padStart(2, '0')}`;
          const shortYear = String(y).slice(-2);
          addBucket(key, `${monthNames[m]} '${shortYear}`, `${monthNames[m]} ${y}`);
        }
      } else {
        // Determine month span from sessions (capped to latest 18 months for readability)
        const minTs = sessions.reduce((mn, s) => Math.min(mn, s.start), Date.now());
        const maxTs = sessions.reduce((mx, s) => Math.max(mx, s.start), Date.now());
        const startD = new Date(minTs);
        const endD = new Date(maxTs);
        let startIdx = startD.getFullYear() * 12 + startD.getMonth();
        const endIdx = endD.getFullYear() * 12 + endD.getMonth();
        if (endIdx - startIdx > 17) startIdx = endIdx - 17;
        // Ensure at least 6 months shown if very sparse
        if (endIdx - startIdx < 5 && selectedRange === 'all') {
          startIdx = endIdx - 5;
        }
        for (let idx = startIdx; idx <= endIdx; idx++) {
          const y = Math.floor(idx / 12);
          const m = idx % 12;
          const key = `${y}-${String(m + 1).padStart(2, '0')}`;
          const shortYear = String(y).slice(-2);
          addBucket(key, `${monthNames[m]} '${shortYear}`, `${monthNames[m]} ${y}`);
        }
      }

      sessions.forEach(s => {
        const d = new Date(s.start);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const b = map.get(key);
        if (b) {
          b.ms += s.duration;
          b.count++;
          b.byGame.set(s.gameName, (b.byGame.get(s.gameName) || 0) + s.duration);
        }
      });
    } else if (granularity === 'week') {
      // Monday-aligned weekly buckets
      const getWeekStart = (ts) => {
        const d = new Date(ts);
        const dow = (d.getDay() + 6) % 7; // Mon=0
        return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow, 0, 0, 0, 0);
      };
      const bounds = getRangeBounds(selectedRange);
      const nowY = now.getFullYear();
      const singleYear = selectedRange.startsWith('year:')
        ? parseInt(selectedRange.slice(5), 10)
        : (selectedRange === 'this-year' ? nowY : (selectedRange === 'last-year' ? nowY - 1 : null));

      let startW, endW;
      if (singleYear) {
        startW = getWeekStart(new Date(singleYear, 0, 1).getTime());
        endW = getWeekStart(new Date(singleYear, 11, 31).getTime());
      } else if (selectedRange !== 'all' && bounds.startMs > 0 && Number.isFinite(bounds.endMs)) {
        startW = getWeekStart(bounds.startMs);
        endW = getWeekStart(bounds.endMs);
        const maxWeeks = 26;
        const earliestAllowed = new Date(endW.getTime() - (maxWeeks - 1) * 7 * 86400000);
        if (startW < earliestAllowed) startW = earliestAllowed;
      } else {
        endW = getWeekStart(Date.now());
        const minTs = sessions.reduce((mn, s) => Math.min(mn, s.start), Date.now());
        startW = getWeekStart(minTs);
        const maxWeeks = 24;
        const earliestAllowed = new Date(endW.getTime() - (maxWeeks - 1) * 7 * 86400000);
        if (startW < earliestAllowed) startW = earliestAllowed;
      }

      let cur = new Date(startW.getTime());
      while (cur <= endW) {
        const key = localDayKey(cur.getTime());
        const weekEnd = new Date(cur.getTime() + 6 * 86400000);
        addBucket(key, fmtDayMonth(cur), `${fmtDayMonth(cur)} – ${fmtDayMonth(weekEnd)}`);
        cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 7);
      }

      sessions.forEach(s => {
        const wKey = localDayKey(getWeekStart(s.start).getTime());
        const b = map.get(wKey);
        if (b) {
          b.ms += s.duration;
          b.count++;
          b.byGame.set(s.gameName, (b.byGame.get(s.gameName) || 0) + s.duration);
        }
      });
    } else {
      // Daily buckets
      const bounds = getRangeBounds(selectedRange);
      let startD, endD;
      if (selectedRange !== 'all' && bounds.startMs > 0 && Number.isFinite(bounds.endMs)) {
        const sRaw = new Date(bounds.startMs);
        const eRaw = new Date(bounds.endMs);
        startD = new Date(sRaw.getFullYear(), sRaw.getMonth(), sRaw.getDate());
        endD = new Date(eRaw.getFullYear(), eRaw.getMonth(), eRaw.getDate());
        const maxDays = 62;
        const diffDays = Math.round((endD - startD) / 86400000) + 1;
        if (diffDays > maxDays) {
          startD = new Date(endD.getFullYear(), endD.getMonth(), endD.getDate() - (maxDays - 1));
        }
      } else {
        const maxTs = sessions.reduce((mx, s) => Math.max(mx, s.start), Date.now());
        const dMax = new Date(maxTs);
        endD = new Date(dMax.getFullYear(), dMax.getMonth(), dMax.getDate());
        startD = new Date(endD.getFullYear(), endD.getMonth(), endD.getDate() - 29);
      }

      let cur = new Date(startD.getTime());
      while (cur <= endD) {
        const key = localDayKey(cur.getTime());
        addBucket(key, `${cur.getDate()} ${monthNames[cur.getMonth()]}`, fmtShortDate(cur.getTime()));
        cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
      }

      sessions.forEach(s => {
        const key = localDayKey(s.start);
        const b = map.get(key);
        if (b) {
          b.ms += s.duration;
          b.count++;
          b.byGame.set(s.gameName, (b.byGame.get(s.gameName) || 0) + s.duration);
        }
      });
    }

    return buckets;
  }

  function renderTimelineChart(sessions) {
    const dict = getDict();
    const wrap = $('statsTimelineChart');
    const subEl = $('statsTimelineSub');
    if (!wrap) return;

    // Sync granularity pill states
    document.querySelectorAll('#statsGranularityPills .stats-pill-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.gran === selectedGranularity);
    });

    const buckets = buildTimelineBuckets(sessions, selectedGranularity);
    const maxMs = buckets.reduce((m, b) => Math.max(m, b.ms), 0);
    const accent = getActiveAccent();

    if (subEl) {
      const peakBucket = buckets.reduce((best, b) => (!best || b.ms > best.ms ? b : best), null);
      subEl.textContent = peakBucket && peakBucket.ms > 0
        ? (dict.stats_timeline_peak || 'Zirve: {period} ({dur})')
          .replace('{period}', peakBucket.fullLabel)
          .replace('{dur}', fmtCompactHours(peakBucket.ms))
        : '—';
    }

    // Compute clean Y-axis ceiling
    const niceCeiling = (() => {
      if (maxMs <= 0) return 3600000;
      const hours = maxMs / 3600000;
      if (hours < 1) {
        const mins = Math.ceil(maxMs / 60000 / 15) * 15;
        return Math.max(15, mins) * 60000;
      }
      const steps = [1, 2, 4, 5, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 300, 500];
      for (const s of steps) {
        if (hours <= s) return s * 3600000;
      }
      return Math.ceil(hours / 100) * 100 * 3600000;
    })();

    const W = 560;
    const H = 220;
    const padL = 44;
    const padR = 20;
    const padT = 14;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const n = Math.max(1, buckets.length);
    const slotW = plotW / n;
    const barW = Math.max(4, Math.min(34, slotW * 0.62));

    let gridSvg = '';
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const ratio = i / ticks;
      const y = padT + plotH - ratio * plotH;
      const val = niceCeiling * ratio;
      gridSvg += `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="stats-grid-line" />
        <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="stats-axis-text">${esc(fmtAxisTick(val))}</text>
      `;
    }

    const maxLabelLen = buckets.reduce((m, b) => Math.max(m, String(b.label || '').length), 4);
    const minLabelGap = Math.max(38, maxLabelLen * 7.2 + 12);
    const minSlotStep = Math.max(1, Math.ceil(minLabelGap / slotW));
    const visibleLabelIndices = new Set();
    if (n === 1) {
      visibleLabelIndices.add(0);
    } else if (minSlotStep === 1) {
      for (let i = 0; i < n; i++) visibleLabelIndices.add(i);
    } else {
      const tickCount = Math.max(2, Math.floor((n - 1) / minSlotStep) + 1);
      for (let k = 0; k < tickCount; k++) {
        visibleLabelIndices.add(Math.round((k * (n - 1)) / (tickCount - 1)));
      }
    }

    let barsSvg = '';
    buckets.forEach((b, i) => {
      const h = niceCeiling > 0 ? (b.ms / niceCeiling) * plotH : 0;
      const clampedH = b.ms > 0 ? Math.max(3, h) : 0;
      const x = padL + i * slotW + (slotW - barW) / 2;
      const y = padT + plotH - clampedH;
      const cx = padL + i * slotW + slotW / 2;

      barsSvg += `
        <g class="stats-bar-col" data-bidx="${i}">
          <rect x="${(padL + i * slotW).toFixed(1)}" y="${padT}" width="${slotW.toFixed(1)}" height="${plotH}" fill="transparent" class="stats-bar-hit" />
          ${clampedH > 0
            ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${clampedH.toFixed(1)}" rx="${Math.min(5, barW / 2).toFixed(1)}" fill="${esc(accent)}" class="stats-bar-rect" />`
            : `<rect x="${x.toFixed(1)}" y="${(padT + plotH - 2).toFixed(1)}" width="${barW.toFixed(1)}" height="2" rx="1" fill="var(--border)" />`
          }
          ${visibleLabelIndices.has(i)
            ? `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="stats-axis-text">${esc(b.label)}</text>`
            : ''
          }
        </g>
      `;
    });

    wrap.innerHTML = `
      <svg class="stats-bar-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
        ${gridSvg}
        ${barsSvg}
      </svg>
    `;

    wrap.querySelectorAll('.stats-bar-col').forEach(col => {
      const idx = parseInt(col.dataset.bidx, 10);
      const b = buckets[idx];
      if (!b) return;
      let topGameName = '';
      let topGameMs = 0;
      b.byGame.forEach((ms, name) => {
        if (ms > topGameMs) { topGameMs = ms; topGameName = name; }
      });

      col.addEventListener('mouseenter', (e) => {
        col.classList.add('is-hover');
        showChartTooltip(e, `
          <div class="sct-title">${esc(b.fullLabel)}</div>
          <div class="sct-row"><span>${esc(dict.stats_tt_duration || 'Süre')}</span><strong>${esc(fmtCompactHours(b.ms))}</strong></div>
          <div class="sct-row"><span>${esc(dict.stats_tt_sessions || 'Oturum')}</span><strong>${b.count}</strong></div>
          ${topGameName ? `<div class="sct-row"><span>${esc(dict.stats_tt_top_game || 'En Çok')}</span><strong>${esc(topGameName)}</strong></div>` : ''}
        `);
      });
      col.addEventListener('mousemove', moveChartTooltip);
      col.addEventListener('mouseleave', () => {
        col.classList.remove('is-hover');
        hideChartTooltip();
      });
    });
  }

  // ── Render Yearly Activity Heatmap (GitHub-style) ──
  function renderHeatmap(allSessions) {
    const dict = getDict();
    const wrap = $('statsHeatmapWrap');
    const yearLabel = $('statsHeatmapYearLabel');
    const subEl = $('statsHeatmapSub');
    const prevBtn = $('statsHeatmapPrevYear');
    const nextBtn = $('statsHeatmapNextYear');
    if (!wrap) return;

    const years = getAvailableYears(allSessions);
    const minYear = Math.min(...years);
    const maxYear = Math.max(...years);
    if (heatmapYear < minYear) heatmapYear = minYear;
    if (heatmapYear > maxYear) heatmapYear = maxYear;

    if (yearLabel) yearLabel.textContent = String(heatmapYear);
    if (prevBtn) prevBtn.disabled = heatmapYear <= minYear;
    if (nextBtn) nextBtn.disabled = heatmapYear >= maxYear;

    // Filter sessions by game filter & heatmapYear
    const dayData = new Map();
    let totalYearMs = 0;
    allSessions.forEach(s => {
      if (selectedGameFilter !== 'all' && s.gameId !== selectedGameFilter) return;
      const d = new Date(s.start);
      if (d.getFullYear() !== heatmapYear) return;
      const key = localDayKey(s.start);
      const rec = dayData.get(key) || { ms: 0, count: 0, byGame: new Map() };
      rec.ms += s.duration;
      rec.count += 1;
      rec.byGame.set(s.gameName, (rec.byGame.get(s.gameName) || 0) + s.duration);
      dayData.set(key, rec);
      totalYearMs += s.duration;
    });

    if (subEl) {
      subEl.textContent = (dict.stats_heatmap_sub || '{year} yılında {days} aktif gün • toplam {dur}')
        .replace('{year}', heatmapYear)
        .replace('{days}', dayData.size)
        .replace('{dur}', fmtCompactHours(totalYearMs));
    }

    // Dynamic quartile thresholds
    const nonZero = Array.from(dayData.values()).map(v => v.ms).sort((a, b) => a - b);
    const q = (p) => nonZero.length ? nonZero[Math.min(nonZero.length - 1, Math.floor(nonZero.length * p))] : 0;
    const t1 = Math.max(1, q(0.25));
    const t2 = Math.max(t1 + 1, q(0.55));
    const t3 = Math.max(t2 + 1, q(0.82));

    const getLevel = (ms) => {
      if (!ms || ms <= 0) return 0;
      if (ms <= t1) return 1;
      if (ms <= t2) return 2;
      if (ms <= t3) return 3;
      return 4;
    };

    const jan1 = new Date(heatmapYear, 0, 1);
    const dec31 = new Date(heatmapYear, 11, 31);
    const startDow = (jan1.getDay() + 6) % 7; // Mon=0
    const gridStart = new Date(heatmapYear, 0, 1 - startDow);
    const monthNames = getMonthShortNames();
    const weekdays = getWeekdayNames(true);

    const weeks = [];
    const monthPositions = [];
    let lastMonth = -1;
    let cursor = new Date(gridStart.getTime());
    let wIdx = 0;

    while (cursor <= dec31) {
      const col = [];
      for (let d = 0; d < 7; d++) {
        const cellDate = new Date(cursor.getTime());
        const inYear = cellDate.getFullYear() === heatmapYear;
        if (inYear && cellDate.getDate() === 1 && cellDate.getMonth() !== lastMonth) {
          monthPositions.push({ wIdx, label: monthNames[cellDate.getMonth()] });
          lastMonth = cellDate.getMonth();
        }
        const key = localDayKey(cellDate.getTime());
        col.push({ date: cellDate, inYear, key, data: inYear ? (dayData.get(key) || null) : null });
        cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
      }
      weeks.push(col);
      wIdx++;
    }

    const cellSize = 12;
    const gap = 3;
    const step = cellSize + gap;
    const leftPad = 30;
    const topPad = 18;
    const svgW = leftPad + weeks.length * step;
    const svgH = topPad + 7 * step;

    let monthsSvg = monthPositions.map(mp =>
      `<text x="${leftPad + mp.wIdx * step}" y="11" class="hm-month-label">${esc(mp.label)}</text>`
    ).join('');

    let daysSvg = [0, 2, 4, 6].map(row =>
      `<text x="${leftPad - 6}" y="${topPad + row * step + cellSize - 2}" text-anchor="end" class="hm-day-label">${esc(weekdays[row])}</text>`
    ).join('');

    let cellsSvg = '';
    weeks.forEach((col, wi) => {
      col.forEach((cell, di) => {
        if (!cell.inYear) return;
        const lv = cell.data ? getLevel(cell.data.ms) : 0;
        const x = leftPad + wi * step;
        const y = topPad + di * step;
        cellsSvg += `<rect class="hm-cell lv-${lv}" data-day="${cell.key}" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3" />`;
      });
    });

    wrap.innerHTML = `<svg class="stats-heatmap-svg" viewBox="0 0 ${svgW} ${svgH}">${monthsSvg}${daysSvg}${cellsSvg}</svg>`;

    wrap.querySelectorAll('.hm-cell').forEach(rect => {
      const key = rect.dataset.day;
      const rec = dayData.get(key);
      const d = parseDayKey(key);
      const dateStr = d.toLocaleDateString(getLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
      let topGame = '';
      if (rec) {
        let best = 0;
        rec.byGame.forEach((ms, name) => { if (ms > best) { best = ms; topGame = name; } });
      }

      rect.addEventListener('mouseenter', (e) => {
        showChartTooltip(e, rec
          ? `<div class="sct-title">${esc(dateStr)}</div>
             <div class="sct-row"><span>${esc(dict.stats_tt_duration || 'Süre')}</span><strong>${esc(fmtCompactHours(rec.ms))}</strong></div>
             <div class="sct-row"><span>${esc(dict.stats_tt_sessions || 'Oturum')}</span><strong>${rec.count}</strong></div>
             ${topGame ? `<div class="sct-row"><span>${esc(dict.stats_tt_top_game || 'En Çok')}</span><strong>${esc(topGame)}</strong></div>` : ''}`
          : `<div class="sct-title">${esc(dateStr)}</div>
             <div class="sct-empty">${esc(dict.stats_heatmap_no_activity || 'Aktivite yok')}</div>`
        );
      });
      rect.addEventListener('mousemove', moveChartTooltip);
      rect.addEventListener('mouseleave', hideChartTooltip);
    });
  }

  // ── Render 24-Hour Activity Chart ──
  function renderHourlyChart(sessions) {
    const dict = getDict();
    const wrap = $('statsHourlyChart');
    const subEl = $('statsHourlySub');
    const badgeEl = $('statsPersonaBadge');
    if (!wrap) return;

    const hours = new Array(24).fill(0);
    sessions.forEach(s => {
      let cur = s.start;
      let rem = s.duration;
      let guard = 0;
      while (rem > 0 && guard < 72) {
        const d = new Date(cur);
        const h = d.getHours();
        const nextHourTs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h + 1, 0, 0, 0).getTime();
        const slice = Math.min(rem, Math.max(1000, nextHourTs - cur));
        hours[h] += slice;
        cur += slice;
        rem -= slice;
        guard++;
      }
    });

    const totalMs = hours.reduce((a, b) => a + b, 0);
    const maxH = Math.max(...hours, 1);
    let peakHour = 0;
    hours.forEach((v, i) => { if (v > hours[peakHour]) peakHour = i; });

    // Determine time-of-day persona with crisp inline SVG icons
    const PERSONA_ICONS = {
      morning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><path d="M12 2v4"></path><path d="M4.93 10.93l2.83 2.83"></path><path d="M2 18h20"></path><path d="M19.07 10.93l-2.83 2.83"></path><path d="M8 18a4 4 0 0 1 8 0"></path></svg>`,
      afternoon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"></path></svg>`,
      evening: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><path d="M17 18a5 5 0 0 0-10 0"></path><line x1="12" y1="9" x2="12" y2="2"></line><line x1="4.22" y1="10.22" x2="5.64" y2="11.64"></line><line x1="1" y1="18" x2="3" y2="18"></line><line x1="21" y1="18" x2="23" y2="18"></line><line x1="18.36" y1="11.64" x2="19.78" y2="10.22"></line><line x1="23" y1="22" x2="1" y2="22"></line><polyline points="16 5 12 9 8 5"></polyline></svg>`,
      night: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`
    };
    const morning = hours.slice(5, 12).reduce((a, b) => a + b, 0);
    const afternoon = hours.slice(12, 18).reduce((a, b) => a + b, 0);
    const evening = hours.slice(18, 23).reduce((a, b) => a + b, 0);
    const night = hours[23] + hours.slice(0, 5).reduce((a, b) => a + b, 0);
    const blocks = [
      { key: 'morning', val: morning, label: dict.stats_persona_morning || 'Sabahçı' },
      { key: 'afternoon', val: afternoon, label: dict.stats_persona_afternoon || 'Gündüzcü' },
      { key: 'evening', val: evening, label: dict.stats_persona_evening || 'Akşamcı' },
      { key: 'night', val: night, label: dict.stats_persona_night || 'Gece Kuşu' }
    ].sort((a, b) => b.val - a.val);

    if (badgeEl) {
      badgeEl.innerHTML = `${PERSONA_ICONS[blocks[0].key]}<span>${esc(blocks[0].label)}</span>`;
    }
    if (subEl) {
      subEl.textContent = (dict.stats_hourly_peak || 'En yoğun saat: {h}:00 – {h2}:00')
        .replace('{h}', pad(peakHour))
        .replace('{h2}', pad((peakHour + 1) % 24));
    }

    const accent = getActiveAccent();
    wrap.innerHTML = `<div class="stats-hourly-bars">${hours.map((ms, h) => {
      const pct = maxH > 0 ? (ms / maxH) * 100 : 0;
      const isPeak = h === peakHour && ms > 0;
      return `
        <div class="stats-h-col${isPeak ? ' is-peak' : ''}" data-hour="${h}">
          <div class="stats-h-track">
            <div class="stats-h-fill" style="height:${ms > 0 ? Math.max(4, pct).toFixed(1) : 0}%;--bar-color:${esc(accent)}"></div>
          </div>
          <span class="stats-h-lbl">${h % 3 === 0 ? pad(h) : ''}</span>
        </div>
      `;
    }).join('')}</div>`;

    wrap.querySelectorAll('.stats-h-col').forEach(col => {
      const h = parseInt(col.dataset.hour, 10);
      const ms = hours[h];
      const share = totalMs > 0 ? ((ms / totalMs) * 100).toFixed(1) : '0.0';
      col.addEventListener('mouseenter', (e) => {
        showChartTooltip(e, `
          <div class="sct-title">${pad(h)}:00 – ${pad((h + 1) % 24)}:00</div>
          <div class="sct-row"><span>${esc(dict.stats_tt_duration || 'Süre')}</span><strong>${esc(fmtCompactHours(ms))}</strong></div>
          <div class="sct-row"><span>${esc(dict.stats_tt_share || 'Pay')}</span><strong>${share}%</strong></div>
        `);
      });
      col.addEventListener('mousemove', moveChartTooltip);
      col.addEventListener('mouseleave', hideChartTooltip);
    });
  }

  // ── Render Day-of-Week Chart ──
  function renderWeekdayChart(sessions) {
    const dict = getDict();
    const wrap = $('statsWeekdayChart');
    const subEl = $('statsWeekdaySub');
    const badgeEl = $('statsWeekdayPeakBadge');
    if (!wrap) return;

    // Mon=0 .. Sun=6
    const totals = new Array(7).fill(0);
    const counts = new Array(7).fill(0);
    sessions.forEach(s => {
      const idx = (new Date(s.start).getDay() + 6) % 7;
      totals[idx] += s.duration;
      counts[idx] += 1;
    });

    const totalMs = totals.reduce((a, b) => a + b, 0);
    const maxMs = Math.max(...totals, 1);
    let peakIdx = 0;
    totals.forEach((v, i) => { if (v > totals[peakIdx]) peakIdx = i; });

    const shortNames = getWeekdayNames(true);
    const longNames = getWeekdayNames(false);
    const weekdayMs = totals.slice(0, 5).reduce((a, b) => a + b, 0);
    const weekendMs = totals[5] + totals[6];
    const wdPct = totalMs > 0 ? Math.round((weekdayMs / totalMs) * 100) : 0;
    const wePct = totalMs > 0 ? (100 - wdPct) : 0;

    const starSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
    if (badgeEl) badgeEl.innerHTML = `${starSvg}<span>${esc(longNames[peakIdx])}</span>`;
    if (subEl) {
      subEl.textContent = (dict.stats_weekday_split || 'Hafta içi %{wd} • Hafta sonu %{we}')
        .replace('{wd}', wdPct)
        .replace('{we}', wePct);
    }

    const accent = getActiveAccent();
    wrap.innerHTML = `<div class="stats-wd-list">${totals.map((ms, i) => {
      const pct = maxMs > 0 ? (ms / maxMs) * 100 : 0;
      const isPeak = i === peakIdx && ms > 0;
      return `
        <div class="stats-wd-row${isPeak ? ' is-peak' : ''}" data-wd="${i}">
          <span class="stats-wd-name">${esc(shortNames[i])}</span>
          <div class="stats-wd-track">
            <div class="stats-wd-fill" style="width:${ms > 0 ? Math.max(2, pct).toFixed(1) : 0}%;--bar-color:${esc(accent)}"></div>
          </div>
          <span class="stats-wd-val">${esc(fmtCompactHours(ms))}</span>
        </div>
      `;
    }).join('')}</div>`;

    wrap.querySelectorAll('.stats-wd-row').forEach(row => {
      const idx = parseInt(row.dataset.wd, 10);
      const ms = totals[idx];
      const share = totalMs > 0 ? ((ms / totalMs) * 100).toFixed(1) : '0.0';
      row.addEventListener('mouseenter', (e) => {
        showChartTooltip(e, `
          <div class="sct-title">${esc(longNames[idx])}</div>
          <div class="sct-row"><span>${esc(dict.stats_tt_duration || 'Süre')}</span><strong>${esc(fmtCompactHours(ms))}</strong></div>
          <div class="sct-row"><span>${esc(dict.stats_tt_sessions || 'Oturum')}</span><strong>${counts[idx]}</strong></div>
          <div class="sct-row"><span>${esc(dict.stats_tt_share || 'Pay')}</span><strong>${share}%</strong></div>
        `);
      });
      row.addEventListener('mousemove', moveChartTooltip);
      row.addEventListener('mouseleave', hideChartTooltip);
    });
  }

  // ── Render Highlights & Records Strip ──
  function renderHighlights(sessions) {
    const dict = getDict();

    // 1. Best single day
    const dayMap = new Map();
    sessions.forEach(s => {
      const k = localDayKey(s.start);
      const cur = dayMap.get(k) || { ms: 0, count: 0 };
      cur.ms += s.duration;
      cur.count += 1;
      dayMap.set(k, cur);
    });
    let bestDayKey = null;
    let bestDayRec = null;
    dayMap.forEach((rec, k) => {
      if (!bestDayRec || rec.ms > bestDayRec.ms) {
        bestDayKey = k;
        bestDayRec = rec;
      }
    });

    if (bestDayKey && bestDayRec) {
      $('statsHlBestDay').textContent = fmtCompactHours(bestDayRec.ms);
      $('statsHlBestDaySub').textContent = `${fmtShortDate(parseDayKey(bestDayKey).getTime())} • ${bestDayRec.count} ${dict.stats_sessions_unit || 'oturum'}`;
    } else {
      $('statsHlBestDay').textContent = '—';
      $('statsHlBestDaySub').textContent = '—';
    }

    // 2. Session duration buckets (<30m, 30m-2h, 2h+)
    let shortC = 0, medC = 0, longC = 0;
    sessions.forEach(s => {
      if (s.duration < 1800000) shortC++;
      else if (s.duration < 7200000) medC++;
      else longC++;
    });
    const total = Math.max(1, sessions.length);
    const pShort = Math.round((shortC / total) * 100);
    const pMed = Math.round((medC / total) * 100);
    const pLong = Math.max(0, 100 - pShort - pMed);

    const barEl = $('statsBucketBar');
    const legEl = $('statsBucketLegend');
    if (barEl) {
      barEl.innerHTML = `
        ${pShort > 0 ? `<div class="stats-bk-seg seg-short" style="width:${pShort}%"></div>` : ''}
        ${pMed > 0 ? `<div class="stats-bk-seg seg-med" style="width:${pMed}%"></div>` : ''}
        ${pLong > 0 ? `<div class="stats-bk-seg seg-long" style="width:${pLong}%"></div>` : ''}
      `;
    }
    if (legEl) {
      legEl.innerHTML = `
        <span><i class="bk-dot seg-short"></i>${esc(dict.filter_dur_under30 || '<30dk')} <b>${pShort}%</b></span>
        <span><i class="bk-dot seg-med"></i>${esc(dict.filter_dur_30to120 || '30dk–2sa')} <b>${pMed}%</b></span>
        <span><i class="bk-dot seg-long"></i>${esc(dict.filter_dur_over120 || '2sa+')} <b>${pLong}%</b></span>
      `;
    }

    // 3. Habits summary (unique games, noted sessions, DLC sessions)
    const uniqueGames = new Set(sessions.map(s => s.gameId)).size;
    const notedCount = sessions.filter(s => s.note && s.note.trim()).length;
    const dlcCount = sessions.filter(s => s.dlcId).length;
    $('statsHlHabits').textContent = (dict.stats_hl_games_played || '{n} Farklı Oyun').replace('{n}', uniqueGames);
    $('statsHlHabitsSub').textContent = (dict.stats_hl_habits_sub || '{notes} notlu oturum • {dlcs} DLC oturumu')
      .replace('{notes}', notedCount)
      .replace('{dlcs}', dlcCount);
  }

  // ── Render Selected Game Spotlight Banner ──
  function getGameCoverInfo(g) {
    if (!g) return { url: null, isCoverPoster: false };
    const url = typeof getGameIconUrl === 'function' ? getGameIconUrl(g) : (g.icon || null);
    const isCoverPoster = Boolean(
      (g.isCustomIcon && g.icon) ||
      (g.hltbData && g.hltbData.image)
    );
    return { url, isCoverPoster };
  }

  function renderSelectedGameBanner(rangeSessions, filtered) {
    const bannerEl = $('statsGameBanner');
    const coverWrap = $('statsGameCoverWrap');
    const nameEl = $('statsGameBannerName');
    const chipsEl = $('statsGameBannerChips');
    if (!bannerEl || !coverWrap || !nameEl || !chipsEl) return;

    if (selectedGameFilter === 'all') {
      bannerEl.classList.add('hidden');
      bannerEl.classList.remove('is-entering');
      lastBannerGameId = null;
      return;
    }

    const g = (games || []).find(x => x.id === selectedGameFilter);
    if (!g) {
      bannerEl.classList.add('hidden');
      lastBannerGameId = null;
      return;
    }

    const dict = getDict();
    const { url: coverUrl, isCoverPoster } = getGameCoverInfo(g);
    const gameInitials = typeof initials === 'function'
      ? initials(g.name)
      : String(g.name || '??').slice(0, 2).toUpperCase();

    const wasHidden = bannerEl.classList.contains('hidden');
    const gameChanged = lastBannerGameId !== g.id;
    bannerEl.classList.remove('hidden');

    if (wasHidden || gameChanged) {
      bannerEl.classList.remove('is-entering');
      void bannerEl.offsetWidth;
      bannerEl.classList.add('is-entering');
      lastBannerGameId = g.id;
    }

    // Cover image (only rebuild DOM if source or game changed)
    const renderKey = `${g.id}|${g.name || ''}|${coverUrl || ''}|${isCoverPoster ? '1' : '0'}`;
    if (coverWrap.dataset.renderKey !== renderKey) {
      coverWrap.dataset.renderKey = renderKey;
      coverWrap.innerHTML = '';
      coverWrap.classList.remove('is-exe-icon', 'is-fallback');

      const showFallback = () => {
        coverWrap.innerHTML = '';
        coverWrap.classList.remove('is-exe-icon');
        coverWrap.classList.add('is-fallback');
        const span = document.createElement('span');
        span.className = 'stats-game-cover-initials';
        span.textContent = gameInitials;
        coverWrap.appendChild(span);
      };

      if (coverUrl) {
        if (!isCoverPoster) {
          coverWrap.classList.add('is-exe-icon');
        }
        const img = document.createElement('img');
        img.className = 'stats-game-cover-img';
        img.src = coverUrl;
        img.alt = g.name;
        img.decoding = 'async';
        if (typeof attachImageWithRetry === 'function') {
          attachImageWithRetry(img, showFallback);
        } else {
          img.onerror = showFallback;
        }
        coverWrap.appendChild(img);
      } else {
        showFallback();
      }
    }

    nameEl.textContent = g.name;

    // Metadata chips: Rank, Library Share, Date Span, DLC count
    const chips = [];
    const filteredTotalMs = filtered.reduce((a, s) => a + s.duration, 0);

    if (filtered.length > 0) {
      const totalsByGame = new Map();
      let rangeTotalMs = 0;
      rangeSessions.forEach(s => {
        totalsByGame.set(s.gameId, (totalsByGame.get(s.gameId) || 0) + s.duration);
        rangeTotalMs += s.duration;
      });
      const ranked = Array.from(totalsByGame.entries()).sort((a, b) => b[1] - a[1]);
      const rankIdx = ranked.findIndex(([id]) => id === g.id);

      if (ranked.length >= 2 && rankIdx >= 0) {
        const rankNum = rankIdx + 1;
        const rankText = rankNum === 1
          ? (dict.stats_banner_rank_top || '#1 En Çok Oynanan')
          : (dict.stats_banner_rank_pos || '#{rank} / {total} Sıra')
            .replace('{rank}', rankNum)
            .replace('{total}', ranked.length);
        const trophySvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="12" height="12"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"></path></svg>`;
        chips.push(`<span class="stats-game-chip is-accent">${trophySvg}<span>${esc(rankText)}</span></span>`);
      }

      if (ranked.length >= 2 && rangeTotalMs > 0) {
        const pct = ((filteredTotalMs / rangeTotalMs) * 100).toFixed(1);
        const shareText = (dict.stats_banner_share || 'Kütüphane payı: %{pct}').replace('{pct}', pct);
        const pieSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="12" height="12"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"></path><path d="M22 12A10 10 0 0 0 12 2v10z"></path></svg>`;
        chips.push(`<span class="stats-game-chip">${pieSvg}<span>${esc(shareText)}</span></span>`);
      }

      let firstTs = Infinity;
      let lastTs = 0;
      filtered.forEach(s => {
        if (s.start < firstTs) firstTs = s.start;
        if (s.start > lastTs) lastTs = s.start;
      });
      if (Number.isFinite(firstTs) && lastTs > 0) {
        const spanText = fmtDateRangeCompact(localDayKey(firstTs), localDayKey(lastTs));
        if (spanText) {
          const calSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="12" height="12"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>`;
          chips.push(`<span class="stats-game-chip">${calSvg}<span>${esc(spanText)}</span></span>`);
        }
      }
    } else {
      chips.push(`<span class="stats-game-chip is-muted"><span>${esc(dict.stats_banner_no_sessions || 'Bu aralıkta oturum yok')}</span></span>`);
    }

    if (Array.isArray(g.dlcs) && g.dlcs.length > 0) {
      const dlcSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="12" height="12"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>`;
      chips.push(`<span class="stats-game-chip">${dlcSvg}<span>${g.dlcs.length} DLC</span></span>`);
    }

    chipsEl.innerHTML = chips.join('');
  }

  // ── Comprehensive KPI Detail Modal ──
  const KPI_DETAIL_ICONS = {
    'total-time': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="19" height="19"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 14"></polyline></svg>`,
    'sessions': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="19" height="19"><rect x="2" y="6" width="20" height="12" rx="3"></rect><path d="M6 12h4M8 10v4"></path><circle cx="15" cy="11" r="0.8" fill="currentColor"></circle><circle cx="17.5" cy="13" r="0.8" fill="currentColor"></circle></svg>`,
    'streak': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="19" height="19"><path d="M12 2c.5 3.5-2 5.5-2 8.5a4 4 0 0 0 8 0c0-3-2-5-3-7.5 2.5 1.5 5 4.5 5 8.5a8 8 0 1 1-16 0c0-4 3-7 8-9.5z"></path></svg>`,
    'marathon': `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="19" height="19"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"></path></svg>`
  };

  function dayKeyDiff(k1, k2) {
    const [y1, m1, d1] = k1.split('-').map(Number);
    const [y2, m2, d2] = k2.split('-').map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  }

  function fmtClockTime(ts) {
    return new Date(ts).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' });
  }

  function fmtExactDuration(ms) {
    if (typeof fmtDurFull === 'function') return fmtDurFull(ms);
    return fmtCompactHours(ms);
  }

  function fmtGapDuration(ms) {
    const dict = getDict();
    const dUnit = dict.stats_days_unit || 'gün';
    const hUnit = dict.dur_hour || 'sa';
    const mUnit = dict.dur_min || 'dk';
    if (!ms || ms <= 0) return `0${mUnit}`;
    const totalMin = Math.round(ms / 60000);
    if (totalMin < 60) return `${Math.max(1, totalMin)}${mUnit}`;
    const totalH = Math.floor(totalMin / 60);
    if (totalH < 24) {
      const remM = totalMin % 60;
      return remM ? `${totalH}${hUnit} ${remM}${mUnit}` : `${totalH}${hUnit}`;
    }
    const days = Math.floor(totalH / 24);
    const remH = totalH % 24;
    return remH ? `${days} ${dUnit} ${remH}${hUnit}` : `${days} ${dUnit}`;
  }

  function fmtSessionWindow(s) {
    const startKey = localDayKey(s.start);
    const endKey = localDayKey(s.end);
    const startTime = fmtClockTime(s.start);
    const endTime = fmtClockTime(s.end);
    if (startKey === endKey) {
      return `${fmtShortDate(s.start)} • ${startTime} – ${endTime}`;
    }
    return `${fmtShortDate(s.start)} ${startTime} – ${fmtShortDate(s.end)} ${endTime}`;
  }

  function getDlcName(gameId, dlcId) {
    if (!dlcId) return '';
    const g = (games || []).find(x => x.id === gameId);
    const dlc = g && Array.isArray(g.dlcs) ? g.dlcs.find(d => d.id === dlcId) : null;
    return dlc ? dlc.name : 'DLC';
  }

  function computeDetailedStreaks(sessions) {
    const dayMap = new Map();
    sessions.forEach(s => {
      const k = localDayKey(s.start);
      let rec = dayMap.get(k);
      if (!rec) {
        rec = { key: k, ms: 0, count: 0, byGame: new Map() };
        dayMap.set(k, rec);
      }
      rec.ms += s.duration;
      rec.count += 1;
      rec.byGame.set(s.gameId, {
        id: s.gameId,
        name: s.gameName,
        color: s.gameColor,
        ms: ((rec.byGame.get(s.gameId) && rec.byGame.get(s.gameId).ms) || 0) + s.duration
      });
    });

    const sortedKeys = Array.from(dayMap.keys()).sort();
    if (!sortedKeys.length) {
      return {
        dayMap,
        runs: [],
        longestRun: null,
        currentRun: null,
        currentStatus: 'broken',
        longestGap: null,
        longestWeeklyStreak: 0,
        spanDays: 0
      };
    }

    // Build all consecutive runs and gaps
    const runs = [];
    let curRun = [sortedKeys[0]];
    let longestGap = null;

    for (let i = 1; i < sortedKeys.length; i++) {
      const prevKey = sortedKeys[i - 1];
      const currKey = sortedKeys[i];
      const diff = dayKeyDiff(prevKey, currKey);
      if (diff === 1) {
        curRun.push(currKey);
      } else if (diff > 1) {
        runs.push(curRun);
        const gapDays = diff - 1;
        if (!longestGap || gapDays > longestGap.days) {
          longestGap = { days: gapDays, prevKey, nextKey: currKey };
        }
        curRun = [currKey];
      }
    }
    runs.push(curRun);

    const enrichedRuns = runs.map(days => {
      let totalMs = 0;
      let totalSessions = 0;
      const gamesInRun = new Map();
      days.forEach(k => {
        const rec = dayMap.get(k);
        if (!rec) return;
        totalMs += rec.ms;
        totalSessions += rec.count;
        rec.byGame.forEach(g => {
          const prev = gamesInRun.get(g.id) || { id: g.id, name: g.name, color: g.color, ms: 0 };
          prev.ms += g.ms;
          gamesInRun.set(g.id, prev);
        });
      });
      return {
        start: days[0],
        end: days[days.length - 1],
        length: days.length,
        days,
        totalMs,
        totalSessions,
        dailyAvgMs: totalMs / days.length,
        topGames: Array.from(gamesInRun.values()).sort((a, b) => b.ms - a.ms)
      };
    });

    // Determine longest run (tie-break by most recent, matching computeStreaks)
    let longestRun = enrichedRuns[0];
    for (let i = 1; i < enrichedRuns.length; i++) {
      if (enrichedRuns[i].length >= longestRun.length) {
        longestRun = enrichedRuns[i];
      }
    }

    // Current streak check
    const todayKey = localDayKey(Date.now());
    const yestKey = localDayKey(Date.now() - 86400000);
    const lastRun = enrichedRuns[enrichedRuns.length - 1];
    let currentRun = null;
    let currentStatus = 'broken';
    if (lastRun.end === todayKey) {
      currentRun = lastRun;
      currentStatus = 'active';
    } else if (lastRun.end === yestKey) {
      currentRun = lastRun;
      currentStatus = 'risk';
    }

    // Consecutive ISO weeks with >= 1 session
    const weekStarts = new Set();
    sortedKeys.forEach(k => {
      const d = parseDayKey(k);
      const dow = (d.getDay() + 6) % 7;
      const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
      weekStarts.add(localDayKey(mon.getTime()));
    });
    const sortedWeeks = Array.from(weekStarts).sort();
    let longestWeeklyStreak = sortedWeeks.length ? 1 : 0;
    let wkRun = 1;
    for (let i = 1; i < sortedWeeks.length; i++) {
      if (dayKeyDiff(sortedWeeks[i - 1], sortedWeeks[i]) === 7) {
        wkRun++;
        if (wkRun > longestWeeklyStreak) longestWeeklyStreak = wkRun;
      } else {
        wkRun = 1;
      }
    }

    const spanDays = Math.max(1, dayKeyDiff(sortedKeys[0], sortedKeys[sortedKeys.length - 1]) + 1);

    return {
      dayMap,
      runs: enrichedRuns,
      longestRun,
      currentRun,
      currentStatus,
      longestGap,
      longestWeeklyStreak,
      spanDays
    };
  }

  function renderKpiDetailTotalTime(sessions, container) {
    const dict = getDict();
    const loc = getLocale();
    const accent = getActiveAccent();
    const totalMs = sessions.reduce((a, s) => a + s.duration, 0);
    const totalMins = Math.round(totalMs / 60000);
    const fullDaysEquiv = (totalMs / 86400000).toFixed(1);

    // Group by day, month, week
    const dayMap = new Map();
    const monthMap = new Map();
    const weekMap = new Map();
    const hoursArr = new Array(24).fill(0);
    let weekdayMs = 0;
    let weekendMs = 0;
    let dlcMs = 0;
    let baseMs = 0;

    sessions.forEach(s => {
      const k = localDayKey(s.start);
      let dRec = dayMap.get(k);
      if (!dRec) {
        dRec = { key: k, ms: 0, count: 0, byGame: new Map() };
        dayMap.set(k, dRec);
      }
      dRec.ms += s.duration;
      dRec.count += 1;
      dRec.byGame.set(s.gameName, (dRec.byGame.get(s.gameName) || 0) + s.duration);

      const dt = new Date(s.start);
      const mKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      monthMap.set(mKey, (monthMap.get(mKey) || 0) + s.duration);

      const dow = (dt.getDay() + 6) % 7;
      if (dow < 5) weekdayMs += s.duration;
      else weekendMs += s.duration;

      const mon = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - dow);
      const wKey = localDayKey(mon.getTime());
      weekMap.set(wKey, (weekMap.get(wKey) || 0) + s.duration);

      if (s.dlcId) dlcMs += s.duration;
      else baseMs += s.duration;

      // Hourly slicing
      let cur = s.start;
      let rem = s.duration;
      let guard = 0;
      while (rem > 0 && guard < 72) {
        const cd = new Date(cur);
        const h = cd.getHours();
        const nextH = new Date(cd.getFullYear(), cd.getMonth(), cd.getDate(), h + 1, 0, 0, 0).getTime();
        const slice = Math.min(rem, Math.max(1000, nextH - cur));
        hoursArr[h] += slice;
        cur += slice;
        rem -= slice;
        guard++;
      }
    });

    const sortedDays = Array.from(dayMap.keys()).sort();
    const activeDays = sortedDays.length;
    const bounds = getRangeBounds(selectedRange);
    let spanDays = activeDays;
    if (selectedRange !== 'all' && bounds.startMs > 0 && Number.isFinite(bounds.endMs)) {
      const capEnd = Math.min(bounds.endMs, Date.now());
      spanDays = Math.max(activeDays, Math.round((capEnd - bounds.startMs) / 86400000) + 1);
    } else if (sortedDays.length >= 2) {
      spanDays = Math.max(activeDays, dayKeyDiff(sortedDays[0], sortedDays[sortedDays.length - 1]) + 1);
    }
    const activePct = spanDays > 0 ? Math.min(100, Math.round((activeDays / spanDays) * 100)) : 0;
    const avgActiveDayMs = activeDays ? totalMs / activeDays : 0;
    const avgSpanDayMs = spanDays ? totalMs / spanDays : 0;
    const spanWeeks = Math.max(1, spanDays / 7);
    const weeklyPaceMs = totalMs / spanWeeks;
    const monthlyPaceMs = totalMs / Math.max(1, monthMap.size);

    // Peak month & peak week
    let peakMonthKey = null, peakMonthMs = 0;
    monthMap.forEach((ms, k) => { if (ms > peakMonthMs) { peakMonthMs = ms; peakMonthKey = k; } });
    let peakMonthText = '—';
    if (peakMonthKey) {
      const [py, pm] = peakMonthKey.split('-').map(Number);
      const raw = new Date(py, pm - 1, 1).toLocaleDateString(loc, { month: 'short', year: 'numeric' });
      peakMonthText = `${raw.charAt(0).toLocaleUpperCase(loc) + raw.slice(1)} (${fmtCompactHours(peakMonthMs)})`;
    }

    let peakWeekKey = null, peakWeekMs = 0;
    weekMap.forEach((ms, k) => { if (ms > peakWeekMs) { peakWeekMs = ms; peakWeekKey = k; } });
    let peakWeekText = '—';
    if (peakWeekKey) {
      const ws = parseDayKey(peakWeekKey);
      const we = new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + 6);
      peakWeekText = `${fmtDayMonth(ws)} – ${fmtDayMonth(we)} (${fmtCompactHours(peakWeekMs)})`;
    }

    const wdPct = totalMs > 0 ? Math.round((weekdayMs / totalMs) * 100) : 0;
    const wePct = totalMs > 0 ? 100 - wdPct : 0;
    const uniqueGamesCount = new Set(sessions.map(s => s.gameId)).size;
    const avgPerGameMs = uniqueGamesCount ? totalMs / uniqueGamesCount : 0;

    // Cumulative playtime points (downsampled cleanly to <= 48 points)
    const cumRaw = [];
    let running = 0;
    sortedDays.forEach(k => {
      const rec = dayMap.get(k);
      running += rec.ms;
      cumRaw.push({ key: k, dayMs: rec.ms, cumMs: running });
    });
    let cumPoints = cumRaw;
    if (cumRaw.length > 48) {
      cumPoints = [];
      const step = (cumRaw.length - 1) / 47;
      for (let i = 0; i < 48; i++) {
        cumPoints.push(cumRaw[Math.min(cumRaw.length - 1, Math.round(i * step))]);
      }
    }

    // Build Cumulative SVG
    const W = 560, H = 175, padL = 46, padR = 14, padT = 14, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxCum = Math.max(1, running);
    const coords = cumPoints.map((pt, i) => {
      const x = cumPoints.length === 1 ? padL + plotW / 2 : padL + (i / (cumPoints.length - 1)) * plotW;
      const y = padT + plotH - (pt.cumMs / maxCum) * plotH;
      return { ...pt, x, y };
    });
    const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPath = coords.length > 1
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';

    let gridSvg = '';
    for (let i = 0; i <= 3; i++) {
      const ratio = i / 3;
      const y = padT + plotH - ratio * plotH;
      gridSvg += `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="stats-grid-line" />
        <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="stats-axis-text">${esc(fmtAxisTick(maxCum * ratio))}</text>
      `;
    }
    const xLabelIdxs = coords.length <= 1 ? [0] : Array.from(new Set([0, Math.floor((coords.length - 1) / 2), coords.length - 1]));
    const xLabelsSvg = xLabelIdxs.map(idx => {
      const c = coords[idx];
      const anchor = idx === 0 ? 'start' : (idx === coords.length - 1 ? 'end' : 'middle');
      return `<text x="${c.x.toFixed(1)}" y="${H - 6}" text-anchor="${anchor}" class="stats-axis-text">${esc(fmtDayMonth(parseDayKey(c.key)))}</text>`;
    }).join('');

    const hitW = coords.length > 1 ? plotW / coords.length : plotW;
    const pointsSvg = coords.map((c, i) => `
      <g class="skd-cum-pt" data-cidx="${i}">
        <rect x="${Math.max(padL, c.x - hitW / 2).toFixed(1)}" y="${padT}" width="${Math.max(8, hitW).toFixed(1)}" height="${plotH}" fill="transparent" />
        <line x1="${c.x.toFixed(1)}" y1="${padT}" x2="${c.x.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" class="skd-cum-guide" />
        <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.6" class="skd-cum-dot" />
      </g>
    `).join('');

    // Top 5 Days
    const topDays = Array.from(dayMap.values()).sort((a, b) => b.ms - a.ms).slice(0, 5);
    const maxDayMs = topDays.length ? topDays[0].ms : 1;

    // Time of Day breakdown
    const todTotal = Math.max(1, hoursArr.reduce((a, b) => a + b, 0));
    const todBlocks = [
      { label: dict.skd_tt_tod_morning || 'Sabah (05–12)', ms: hoursArr.slice(5, 12).reduce((a, b) => a + b, 0), cls: 'tod-morning' },
      { label: dict.skd_tt_tod_afternoon || 'Öğleden Sonra (12–18)', ms: hoursArr.slice(12, 18).reduce((a, b) => a + b, 0), cls: 'tod-afternoon' },
      { label: dict.skd_tt_tod_evening || 'Akşam (18–23)', ms: hoursArr.slice(18, 23).reduce((a, b) => a + b, 0), cls: 'tod-evening' },
      { label: dict.skd_tt_tod_night || 'Gece (23–05)', ms: hoursArr[23] + hoursArr.slice(0, 5).reduce((a, b) => a + b, 0), cls: 'tod-night' }
    ];

    const extraRecordRow = selectedGameFilter !== 'all'
      ? `<div class="skd-kv-row"><span>${esc(dict.skd_tt_dlc_share || 'Ana Oyun / DLC')}</span><strong>${esc(fmtCompactHours(baseMs))} / ${esc(fmtCompactHours(dlcMs))}</strong></div>`
      : `<div class="skd-kv-row"><span>${esc(dict.skd_tt_avg_per_game || 'Oyun Başına Ort.')}</span><strong>${esc(fmtCompactHours(avgPerGameMs))}</strong></div>`;

    container.innerHTML = `
      <div class="skd-metrics-grid">
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_tt_exact || 'Kesin Süre')}</span>
          <strong class="skd-metric-val">${esc(fmtExactDuration(totalMs))}</strong>
          <span class="skd-metric-sub">${esc((dict.skd_tt_days_equiv || '≈ {days} tam gün • {mins} dk').replace('{days}', fullDaysEquiv).replace('{mins}', totalMins.toLocaleString(loc)))}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_tt_active_ratio || 'Aktif Gün Oranı')}</span>
          <strong class="skd-metric-val">${activePct}%</strong>
          <span class="skd-metric-sub">${esc((dict.skd_tt_active_ratio_sub || '{active} / {span} gün aktif').replace('{active}', activeDays).replace('{span}', spanDays))}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_tt_daily_avg || 'Aktif Gün Ort.')}</span>
          <strong class="skd-metric-val">${esc(fmtCompactHours(avgActiveDayMs))}</strong>
          <span class="skd-metric-sub">${esc((dict.skd_tt_daily_avg_all || 'Genel gün ort. {avg}').replace('{avg}', fmtCompactHours(avgSpanDayMs)))}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_tt_weekly_pace || 'Haftalık Tempo')}</span>
          <strong class="skd-metric-val">${esc(fmtCompactHours(weeklyPaceMs))}</strong>
          <span class="skd-metric-sub">${esc((dict.skd_tt_monthly_pace || 'Aylık ort. {avg}').replace('{avg}', fmtCompactHours(monthlyPaceMs)))}</span>
        </div>
      </div>

      <div class="skd-panel">
        <div class="skd-panel-head">
          <div>
            <h4 class="skd-panel-title">${esc(dict.skd_tt_cum_title || 'Kümülatif Oyun Süresi')}</h4>
            <p class="skd-panel-sub">${esc(dict.skd_tt_cum_sub || 'Zaman içinde toplam sürenin birikimli artışı')}</p>
          </div>
          <span class="skd-badge">${esc(fmtCompactHours(totalMs))}</span>
        </div>
        <div class="skd-chart-wrap" id="skdCumChart">
          <svg class="skd-cum-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
            ${gridSvg}
            ${areaPath ? `<path d="${areaPath}" fill="${esc(accent)}" fill-opacity="0.12" />` : ''}
            ${coords.length > 1 ? `<path d="${linePath}" fill="none" stroke="${esc(accent)}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />` : ''}
            ${xLabelsSvg}
            ${pointsSvg}
          </svg>
        </div>
      </div>

      <div class="skd-two-col">
        <div class="skd-panel">
          <div class="skd-panel-head">
            <div>
              <h4 class="skd-panel-title">${esc(dict.skd_tt_tod_title || 'Günün Bölümlerine Göre Süre')}</h4>
            </div>
          </div>
          <div class="skd-bar-list">
            ${todBlocks.map(b => {
              const pct = Math.round((b.ms / todTotal) * 100);
              return `
                <div class="skd-bar-row">
                  <div class="skd-bar-meta">
                    <span class="skd-bar-name">${esc(b.label)}</span>
                    <span class="skd-bar-val">${esc(fmtCompactHours(b.ms))} <em>${pct}%</em></span>
                  </div>
                  <div class="skd-bar-track"><div class="skd-bar-fill ${b.cls}" style="width:${b.ms > 0 ? Math.max(3, pct) : 0}%"></div></div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="skd-panel">
          <div class="skd-panel-head">
            <div>
              <h4 class="skd-panel-title">${esc(dict.skd_tt_records_title || 'Dönem Rekorları')}</h4>
            </div>
          </div>
          <div class="skd-kv-list">
            <div class="skd-kv-row"><span>${esc(dict.skd_tt_peak_month || 'En Yoğun Ay')}</span><strong>${esc(peakMonthText)}</strong></div>
            <div class="skd-kv-row"><span>${esc(dict.skd_tt_peak_week || 'En Yoğun Hafta')}</span><strong>${esc(peakWeekText)}</strong></div>
            <div class="skd-kv-row"><span>${esc(dict.skd_tt_weekday_vs_end || 'Hafta İçi / Sonu')}</span><strong>%${wdPct} / %${wePct}</strong></div>
            ${extraRecordRow}
          </div>
        </div>
      </div>

      <div class="skd-panel">
        <div class="skd-panel-head">
          <div>
            <h4 class="skd-panel-title">${esc(dict.skd_tt_top_days || 'En Çok Oynanan Günler')}</h4>
            <p class="skd-panel-sub">${esc(dict.skd_tt_top_days_sub || 'Tek günde en yüksek toplam oyun süresi')}</p>
          </div>
        </div>
        <div class="skd-rank-list">
          ${topDays.map((d, idx) => {
            const pct = (d.ms / maxDayMs) * 100;
            let topG = '', topGMs = 0;
            d.byGame.forEach((ms, name) => { if (ms > topGMs) { topGMs = ms; topG = name; } });
            const dateObj = parseDayKey(d.key);
            const weekdayStr = dateObj.toLocaleDateString(loc, { weekday: 'short' });
            return `
              <div class="skd-rank-row">
                <span class="skd-rank-num${idx < 3 ? ` rank-${idx + 1}` : ''}">#${idx + 1}</span>
                <div class="skd-rank-info">
                  <div class="skd-rank-top">
                    <span class="skd-rank-main">${esc(fmtShortDate(dateObj.getTime()))} <em class="skd-muted-inline">(${esc(weekdayStr)})</em></span>
                    <span class="skd-rank-dur">${esc(fmtCompactHours(d.ms))}</span>
                  </div>
                  <div class="skd-rank-bottom">
                    <span class="skd-rank-sub">${esc(topG)} • ${d.count} ${esc(dict.stats_sessions_unit || 'oturum')}</span>
                    <div class="skd-rank-bar"><div class="skd-rank-fill" style="width:${Math.max(4, pct).toFixed(1)}%"></div></div>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    // Bind tooltips on cumulative chart points
    container.querySelectorAll('.skd-cum-pt').forEach(g => {
      const pt = coords[parseInt(g.dataset.cidx, 10)];
      if (!pt) return;
      g.addEventListener('mouseenter', (e) => {
        g.classList.add('is-hover');
        showChartTooltip(e, `
          <div class="sct-title">${esc(fmtShortDate(parseDayKey(pt.key).getTime()))}</div>
          <div class="sct-row"><span>${esc(dict.skd_tt_cum_tt_total || 'Kümülatif')}</span><strong>${esc(fmtCompactHours(pt.cumMs))}</strong></div>
          <div class="sct-row"><span>${esc(dict.skd_tt_cum_tt_day || 'O Gün')}</span><strong>+${esc(fmtCompactHours(pt.dayMs))}</strong></div>
        `);
      });
      g.addEventListener('mousemove', moveChartTooltip);
      g.addEventListener('mouseleave', () => {
        g.classList.remove('is-hover');
        hideChartTooltip();
      });
    });
  }

  function renderKpiDetailSessions(sessions, container) {
    const dict = getDict();
    const loc = getLocale();
    const total = sessions.length;
    const totalMs = sessions.reduce((a, s) => a + s.duration, 0);
    const avgMs = total ? totalMs / total : 0;

    const sortedByDur = [...sessions].sort((a, b) => a.duration - b.duration);
    const minSession = sortedByDur[0];
    const maxSession = sortedByDur[sortedByDur.length - 1];
    const mid = Math.floor(sortedByDur.length / 2);
    const medianMs = sortedByDur.length % 2 !== 0
      ? sortedByDur[mid].duration
      : (sortedByDur[mid - 1].duration + sortedByDur[mid].duration) / 2;

    const dayCounts = new Map();
    let notedCount = 0;
    let dlcCount = 0;
    let overnightCount = 0;
    sessions.forEach(s => {
      const k = localDayKey(s.start);
      const rec = dayCounts.get(k) || { key: k, count: 0, ms: 0 };
      rec.count += 1;
      rec.ms += s.duration;
      dayCounts.set(k, rec);
      if (s.note && s.note.trim()) notedCount++;
      if (s.dlcId) dlcCount++;
      if (localDayKey(s.start) !== localDayKey(s.end)) overnightCount++;
    });

    const activeDays = Math.max(1, dayCounts.size);
    const sessionsPerDay = (total / activeDays).toFixed(1);

    let busiestDay = null;
    dayCounts.forEach(rec => {
      if (!busiestDay || rec.count > busiestDay.count || (rec.count === busiestDay.count && rec.ms > busiestDay.ms)) {
        busiestDay = rec;
      }
    });

    // Average gap between consecutive sessions
    const sortedChrono = [...sessions].sort((a, b) => a.start - b.start);
    let gapSum = 0;
    let gapCount = 0;
    for (let i = 1; i < sortedChrono.length; i++) {
      const diff = sortedChrono[i].start - sortedChrono[i - 1].end;
      if (diff > 0) {
        gapSum += diff;
        gapCount++;
      }
    }
    const avgGapMs = gapCount > 0 ? gapSum / gapCount : 0;

    // 6-bucket duration histogram
    const buckets = [
      { label: dict.skd_ses_b_u15 || '< 15dk', min: 0, max: 900000, count: 0, ms: 0 },
      { label: dict.skd_ses_b_15_30 || '15–30dk', min: 900000, max: 1800000, count: 0, ms: 0 },
      { label: dict.skd_ses_b_30_60 || '30dk–1sa', min: 1800000, max: 3600000, count: 0, ms: 0 },
      { label: dict.skd_ses_b_1_2 || '1–2sa', min: 3600000, max: 7200000, count: 0, ms: 0 },
      { label: dict.skd_ses_b_2_4 || '2–4sa', min: 7200000, max: 14400000, count: 0, ms: 0 },
      { label: dict.skd_ses_b_4p || '4sa+', min: 14400000, max: Infinity, count: 0, ms: 0 }
    ];
    sessions.forEach(s => {
      const b = buckets.find(x => s.duration >= x.min && s.duration < x.max) || buckets[buckets.length - 1];
      b.count += 1;
      b.ms += s.duration;
    });
    const maxBucketCount = Math.max(1, ...buckets.map(b => b.count));

    // Sessions by Game (or by DLC if single game filtered)
    const isSingleGame = selectedGameFilter !== 'all';
    const groupMap = new Map();
    sessions.forEach(s => {
      const key = isSingleGame ? (s.dlcId || '__base__') : s.gameId;
      let rec = groupMap.get(key);
      if (!rec) {
        rec = {
          id: key,
          name: isSingleGame ? (s.dlcId ? getDlcName(s.gameId, s.dlcId) : (dict.base_game || 'Ana Oyun')) : s.gameName,
          color: isSingleGame && s.dlcId ? DONUT_FALLBACK_COLORS[(groupMap.size + 1) % DONUT_FALLBACK_COLORS.length] : s.gameColor,
          count: 0,
          ms: 0,
          clickable: !isSingleGame
        };
        groupMap.set(key, rec);
      }
      rec.count += 1;
      rec.ms += s.duration;
    });
    const grouped = Array.from(groupMap.values()).sort((a, b) => b.count - a.count || b.ms - a.ms).slice(0, 7);
    const maxGroupCount = grouped.length ? grouped[0].count : 1;

    const buildSessionRecordsHtml = (tab) => {
      let list = [];
      if (tab === 'shortest') {
        list = [...sessions].sort((a, b) => a.duration - b.duration).slice(0, 8);
      } else if (tab === 'noted') {
        list = [...sessions].filter(s => s.note && s.note.trim()).sort((a, b) => b.start - a.start).slice(0, 8);
      } else {
        list = [...sessions].sort((a, b) => b.start - a.start).slice(0, 8);
      }
      if (!list.length) {
        return `<div class="skd-empty-inline">${esc(dict.skd_ses_no_noted || 'Bu aralıkta notlu oturum bulunamadı.')}</div>`;
      }
      return list.map(s => {
        const dlcName = getDlcName(s.gameId, s.dlcId);
        return `
          <div class="skd-session-item">
            <span class="skd-dot" style="background:${esc(s.gameColor)}"></span>
            <div class="skd-session-info">
              <div class="skd-session-top">
                <span class="skd-session-game">${esc(s.gameName)}${dlcName ? ` <em class="skd-dlc-tag">${esc(dlcName)}</em>` : ''}</span>
                <strong class="skd-session-dur">${esc(fmtExactDuration(s.duration))}</strong>
              </div>
              <div class="skd-session-meta">${esc(fmtSessionWindow(s))}</div>
              ${s.note && s.note.trim() ? `<div class="skd-session-note">“${esc(s.note.trim())}”</div>` : ''}
            </div>
          </div>
        `;
      }).join('');
    };

    container.innerHTML = `
      <div class="skd-metrics-grid">
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_ses_total || 'Toplam Oturum')}</span>
          <strong class="skd-metric-val">${total.toLocaleString(loc)}</strong>
          <span class="skd-metric-sub">${esc((dict.skd_ses_per_day || 'Aktif gün başı {n} oturum').replace('{n}', sessionsPerDay))}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_ses_avg_med || 'Ortalama & Medyan')}</span>
          <strong class="skd-metric-val">${esc(fmtCompactHours(avgMs))}</strong>
          <span class="skd-metric-sub">${esc((dict.skd_ses_median_sub || 'Medyan: {med}').replace('{med}', fmtCompactHours(medianMs)))}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_ses_min_max || 'En Kısa / En Uzun')}</span>
          <strong class="skd-metric-val">${esc(fmtCompactHours(minSession.duration))} – ${esc(fmtCompactHours(maxSession.duration))}</strong>
          <span class="skd-metric-sub">${esc((dict.skd_ses_min_max_sub || 'Min: {min} • Maks: {max}').replace('{min}', fmtExactDuration(minSession.duration)).replace('{max}', fmtCompactHours(maxSession.duration)))}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_ses_extras || 'Notlu & DLC')}</span>
          <strong class="skd-metric-val">${Math.round((notedCount / Math.max(1, total)) * 100)}%</strong>
          <span class="skd-metric-sub">${esc((dict.skd_ses_extras_sub || '{notes} notlu • {dlcs} DLC').replace('{notes}', notedCount).replace('{dlcs}', dlcCount))}</span>
        </div>
      </div>

      <div class="skd-two-col">
        <div class="skd-panel">
          <div class="skd-panel-head">
            <div>
              <h4 class="skd-panel-title">${esc(dict.skd_ses_hist_title || 'Oturum Süresi Dağılımı')}</h4>
              <p class="skd-panel-sub">${esc(dict.skd_ses_hist_sub || 'Oturumların süre aralıklarına göre dağılımı')}</p>
            </div>
          </div>
          <div class="skd-hist-wrap">
            ${buckets.map((b, idx) => {
              const hPct = b.count > 0 ? Math.max(8, (b.count / maxBucketCount) * 100) : 0;
              return `
                <div class="skd-hist-col" data-hidx="${idx}">
                  <span class="skd-hist-count">${b.count || ''}</span>
                  <div class="skd-hist-track">
                    <div class="skd-hist-fill" style="height:${hPct.toFixed(1)}%"></div>
                  </div>
                  <span class="skd-hist-lbl">${esc(b.label)}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="skd-panel">
          <div class="skd-panel-head">
            <div>
              <h4 class="skd-panel-title">${esc(dict.skd_ses_highlights_title || 'Oturum Alışkanlıkları')}</h4>
            </div>
          </div>
          <div class="skd-kv-list">
            <div class="skd-kv-row">
              <span>${esc(dict.skd_ses_busiest_day || 'En Çok Oturum Olan Gün')}</span>
              <strong>${busiestDay ? `${busiestDay.count} • ${esc(fmtShortDate(parseDayKey(busiestDay.key).getTime()))}` : '—'}</strong>
            </div>
            <div class="skd-kv-row">
              <span>${esc(dict.skd_ses_overnight || 'Gece Yarısını Aşan')}</span>
              <strong>${overnightCount} ${esc(dict.stats_sessions_unit || 'oturum')}</strong>
            </div>
            <div class="skd-kv-row">
              <span>${esc(dict.skd_ses_avg_gap || 'Oturumlar Arası Ort. Ara')}</span>
              <strong>${gapCount > 0 ? esc(fmtGapDuration(avgGapMs)) : '—'}</strong>
            </div>
          </div>
        </div>
      </div>

      <div class="skd-panel">
        <div class="skd-panel-head">
          <div>
            <h4 class="skd-panel-title">${esc(isSingleGame ? (dict.skd_ses_by_dlc_title || 'İçeriğe Göre Oturum Sayısı') : (dict.skd_ses_by_game_title || 'Oyunlara Göre Oturum Sayısı'))}</h4>
          </div>
        </div>
        <div class="skd-rank-list">
          ${grouped.map(g => {
            const pct = (g.count / maxGroupCount) * 100;
            const sharePct = ((g.count / Math.max(1, total)) * 100).toFixed(0);
            return `
              <div class="skd-rank-row${g.clickable ? ' is-clickable' : ''}"${g.clickable ? ` data-filter-game="${esc(g.id)}"` : ''}>
                <span class="skd-dot" style="background:${esc(g.color)}"></span>
                <div class="skd-rank-info">
                  <div class="skd-rank-top">
                    <span class="skd-rank-main">${esc(g.name)}</span>
                    <span class="skd-rank-dur">${g.count} <em class="skd-muted-inline">(${sharePct}%)</em></span>
                  </div>
                  <div class="skd-rank-bottom">
                    <span class="skd-rank-sub">${esc((dict.skd_ses_avg_short || 'ort. {avg}').replace('{avg}', fmtCompactHours(g.ms / g.count)))} • ${esc(fmtCompactHours(g.ms))}</span>
                    <div class="skd-rank-bar"><div class="skd-rank-fill" style="width:${Math.max(4, pct).toFixed(1)}%;background:${esc(g.color)}"></div></div>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="skd-panel">
        <div class="skd-panel-head">
          <div>
            <h4 class="skd-panel-title">${esc(dict.skd_ses_recent_title || 'Oturum Kayıtları')}</h4>
          </div>
          <div class="skd-mini-tabs" id="skdSessionMiniTabs">
            <button type="button" class="skd-mini-tab${kpiDetailSessionTab === 'recent' ? ' active' : ''}" data-stab="recent">${esc(dict.skd_ses_tab_recent || 'En Yeni')}</button>
            <button type="button" class="skd-mini-tab${kpiDetailSessionTab === 'shortest' ? ' active' : ''}" data-stab="shortest">${esc(dict.skd_ses_tab_shortest || 'En Kısa')}</button>
            <button type="button" class="skd-mini-tab${kpiDetailSessionTab === 'noted' ? ' active' : ''}" data-stab="noted">${esc(dict.skd_ses_tab_noted || 'Notlu')} (${notedCount})</button>
          </div>
        </div>
        <div class="skd-session-list" id="skdSessionListBody">
          ${buildSessionRecordsHtml(kpiDetailSessionTab)}
        </div>
      </div>
    `;

    // Bind histogram tooltips
    container.querySelectorAll('.skd-hist-col').forEach(col => {
      const b = buckets[parseInt(col.dataset.hidx, 10)];
      if (!b) return;
      const pct = ((b.count / Math.max(1, total)) * 100).toFixed(1);
      col.addEventListener('mouseenter', (e) => {
        showChartTooltip(e, `
          <div class="sct-title">${esc(b.label)}</div>
          <div class="sct-row"><span>${esc(dict.stats_tt_sessions || 'Oturum')}</span><strong>${b.count} (${pct}%)</strong></div>
          <div class="sct-row"><span>${esc(dict.stats_tt_duration || 'Süre')}</span><strong>${esc(fmtCompactHours(b.ms))}</strong></div>
        `);
      });
      col.addEventListener('mousemove', moveChartTooltip);
      col.addEventListener('mouseleave', hideChartTooltip);
    });

    // Bind mini session tabs
    container.querySelectorAll('#skdSessionMiniTabs .skd-mini-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        kpiDetailSessionTab = btn.dataset.stab;
        container.querySelectorAll('#skdSessionMiniTabs .skd-mini-tab').forEach(b => b.classList.toggle('active', b === btn));
        const listEl = container.querySelector('#skdSessionListBody');
        if (listEl) listEl.innerHTML = buildSessionRecordsHtml(kpiDetailSessionTab);
      });
    });
  }

  function renderKpiDetailStreak(sessions, container) {
    const dict = getDict();
    const dayWord = dict.stats_days_unit || 'gün';
    const info = computeDetailedStreaks(sessions);

    if (!info.longestRun) {
      container.innerHTML = `<div class="skd-empty-inline">${esc(dict.skd_no_data || 'Bu görünüm için yeterli veri yok.')}</div>`;
      return;
    }

    const rec = info.longestRun;
    const curLen = info.currentRun ? info.currentRun.length : 0;
    const multiDayRuns = info.runs.filter(r => r.length >= 2);
    const avgStreakLen = multiDayRuns.length
      ? (multiDayRuns.reduce((a, r) => a + r.length, 0) / multiDayRuns.length).toFixed(1)
      : '1.0';

    const statusLabel = info.currentStatus === 'active'
      ? (dict.skd_str_status_active || 'Bugün oynandı • Aktif')
      : (info.currentStatus === 'risk'
        ? (dict.skd_str_status_risk || 'Bugün oyna, seriyi koru!')
        : (dict.skd_str_status_broken || 'Aktif seri yok'));

    const gapText = info.longestGap
      ? `${info.longestGap.days} ${dayWord}`
      : `0 ${dayWord}`;
    const gapSub = info.longestGap
      ? fmtDateRangeCompact(info.longestGap.prevKey, info.longestGap.nextKey)
      : (dict.skd_str_no_gap || 'Hiç ara verilmedi');

    // Day-by-day bar strip for the record streak
    const recDaysData = rec.days.map(k => info.dayMap.get(k)).filter(Boolean);
    const maxRecDayMs = Math.max(1, ...recDaysData.map(d => d.ms));

    // Top 5 streaks ranked by length desc, then totalMs desc
    const topStreaks = [...info.runs]
      .sort((a, b) => b.length - a.length || b.totalMs - a.totalMs)
      .slice(0, 6);

    container.innerHTML = `
      <div class="skd-metrics-grid">
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_str_longest || 'Rekor Seri')}</span>
          <strong class="skd-metric-val">${rec.length} ${esc(dayWord)}</strong>
          <span class="skd-metric-sub">${esc(fmtDateRangeCompact(rec.start, rec.end))}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_str_current || 'Mevcut Seri')}</span>
          <strong class="skd-metric-val">${curLen} ${esc(dayWord)}</strong>
          <span class="skd-metric-sub skd-status-${info.currentStatus}">${esc(statusLabel)}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_str_multi_count || 'Toplam Seri (2+ gün)')}</span>
          <strong class="skd-metric-val">${multiDayRuns.length}</strong>
          <span class="skd-metric-sub">${esc((dict.skd_str_multi_avg || 'Seri ort. {avg} gün').replace('{avg}', avgStreakLen))}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_str_longest_gap || 'En Uzun Ara (Mola)')}</span>
          <strong class="skd-metric-val">${esc(gapText)}</strong>
          <span class="skd-metric-sub">${esc(gapSub)}</span>
        </div>
      </div>

      <div class="skd-panel skd-spotlight-panel">
        <div class="skd-panel-head">
          <div>
            <h4 class="skd-panel-title">${esc(dict.skd_str_spotlight_title || 'Rekor Seri Analizi')}</h4>
            <p class="skd-panel-sub">${esc(fmtDateRangeCompact(rec.start, rec.end))}</p>
          </div>
          <span class="skd-badge">${esc(dict.skd_str_weekly_streak || 'Ardışık Hafta Serisi')}: ${info.longestWeeklyStreak} ${esc(dict.skd_str_weeks_unit || 'hafta')}</span>
        </div>

        <div class="skd-inline-stats">
          <div class="skd-inline-stat">
            <span>${esc(dict.skd_str_spotlight_dur || 'Seri Toplam Süre')}</span>
            <strong>${esc(fmtCompactHours(rec.totalMs))}</strong>
          </div>
          <div class="skd-inline-stat">
            <span>${esc(dict.skd_str_spotlight_avg || 'Seri Gün Ort.')}</span>
            <strong>${esc(fmtCompactHours(rec.dailyAvgMs))}</strong>
          </div>
          <div class="skd-inline-stat">
            <span>${esc(dict.skd_str_spotlight_ses || 'Seri Oturum')}</span>
            <strong>${rec.totalSessions}</strong>
          </div>
        </div>

        ${rec.topGames.length ? `
          <div class="skd-chip-strip-wrap">
            <span class="skd-mini-label">${esc(dict.skd_str_spotlight_games || 'Bu seride en çok oynananlar')}</span>
            <div class="skd-chip-strip">
              ${rec.topGames.slice(0, 5).map(g => `
                <button type="button" class="skd-game-pill"${selectedGameFilter === 'all' ? ` data-filter-game="${esc(g.id)}"` : ''}>
                  <span class="skd-dot" style="background:${esc(g.color)}"></span>
                  <span>${esc(g.name)}</span>
                  <strong>${esc(fmtCompactHours(g.ms))}</strong>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="skd-streak-strip-block">
          <span class="skd-mini-label">${esc(dict.skd_str_day_strip || 'Gün Gün Seri Aktivitesi')}</span>
          <div class="skd-streak-bars">
            ${recDaysData.map((d, idx) => {
              const hPct = Math.max(12, (d.ms / maxRecDayMs) * 100);
              const showVal = recDaysData.length <= 14;
              const showLbl = recDaysData.length <= 14 || idx === 0 || idx === recDaysData.length - 1 || idx % Math.ceil(recDaysData.length / 7) === 0;
              return `
                <div class="skd-sbar-col" data-sidx="${idx}">
                  ${showVal ? `<span class="skd-sbar-val">${esc(fmtCompactHours(d.ms))}</span>` : ''}
                  <div class="skd-sbar-track">
                    <div class="skd-sbar-fill" style="height:${hPct.toFixed(1)}%"></div>
                  </div>
                  <span class="skd-sbar-lbl">${showLbl ? esc(fmtDayMonth(parseDayKey(d.key))) : ''}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="skd-panel">
        <div class="skd-panel-head">
          <div>
            <h4 class="skd-panel-title">${esc(dict.skd_str_top_list_title || 'En İyi Seriler')}</h4>
            <p class="skd-panel-sub">${esc(dict.skd_str_top_list_sub || 'Tüm ardışık oyun günleri sıralaması')}</p>
          </div>
        </div>
        <div class="skd-rank-list">
          ${topStreaks.map((r, idx) => {
            const pct = (r.length / Math.max(1, rec.length)) * 100;
            const isCur = info.currentRun && r.start === info.currentRun.start && r.end === info.currentRun.end;
            const isRec = r.start === rec.start && r.end === rec.end;
            return `
              <div class="skd-rank-row">
                <span class="skd-rank-num${idx < 3 ? ` rank-${idx + 1}` : ''}">#${idx + 1}</span>
                <div class="skd-rank-info">
                  <div class="skd-rank-top">
                    <span class="skd-rank-main">
                      ${esc(fmtDateRangeCompact(r.start, r.end))}
                      ${isRec ? `<em class="skd-tag is-record">${esc(dict.skd_str_badge_record || 'Rekor')}</em>` : ''}
                      ${isCur ? `<em class="skd-tag is-current">${esc(dict.skd_str_badge_current || 'Mevcut')}</em>` : ''}
                    </span>
                    <span class="skd-rank-dur">${r.length} ${esc(dayWord)}</span>
                  </div>
                  <div class="skd-rank-bottom">
                    <span class="skd-rank-sub">${esc(fmtCompactHours(r.totalMs))} • ${r.totalSessions} ${esc(dict.stats_sessions_unit || 'oturum')} • ${esc((dict.skd_ses_avg_short || 'ort. {avg}').replace('{avg}', fmtCompactHours(r.dailyAvgMs)))}</span>
                    <div class="skd-rank-bar"><div class="skd-rank-fill" style="width:${Math.max(4, pct).toFixed(1)}%"></div></div>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    // Bind tooltips on record streak day bars
    container.querySelectorAll('.skd-sbar-col').forEach(col => {
      const d = recDaysData[parseInt(col.dataset.sidx, 10)];
      if (!d) return;
      let topG = '', topMs = 0;
      d.byGame.forEach(g => { if (g.ms > topMs) { topMs = g.ms; topG = g.name; } });
      col.addEventListener('mouseenter', (e) => {
        showChartTooltip(e, `
          <div class="sct-title">${esc(fmtShortDate(parseDayKey(d.key).getTime()))}</div>
          <div class="sct-row"><span>${esc(dict.stats_tt_duration || 'Süre')}</span><strong>${esc(fmtCompactHours(d.ms))}</strong></div>
          <div class="sct-row"><span>${esc(dict.stats_tt_sessions || 'Oturum')}</span><strong>${d.count}</strong></div>
          ${topG ? `<div class="sct-row"><span>${esc(dict.stats_tt_top_game || 'En Çok')}</span><strong>${esc(topG)}</strong></div>` : ''}
        `);
      });
      col.addEventListener('mousemove', moveChartTooltip);
      col.addEventListener('mouseleave', hideChartTooltip);
    });
  }

  function renderKpiDetailMarathon(sessions, container) {
    const dict = getDict();
    const loc = getLocale();
    const sorted = [...sessions].sort((a, b) => b.duration - a.duration);
    const best = sorted[0];
    if (!best) {
      container.innerHTML = `<div class="skd-empty-inline">${esc(dict.skd_no_data || 'Bu görünüm için yeterli veri yok.')}</div>`;
      return;
    }

    const totalMs = sessions.reduce((a, s) => a + s.duration, 0);
    const avgMs = totalMs / Math.max(1, sessions.length);
    const ratioVsAvg = avgMs > 0 ? (best.duration / avgMs).toFixed(1) : '1.0';

    const bestGameTotalMs = sessions.filter(s => s.gameId === best.gameId).reduce((a, s) => a + s.duration, 0);
    const bestGameShare = bestGameTotalMs > 0 ? ((best.duration / bestGameTotalMs) * 100).toFixed(1) : '0.0';

    let h2 = 0, h3 = 0, h5 = 0;
    const dayMap = new Map();
    sessions.forEach(s => {
      if (s.duration >= 7200000) h2++;
      if (s.duration >= 10800000) h3++;
      if (s.duration >= 18000000) h5++;
      const k = localDayKey(s.start);
      const rec = dayMap.get(k) || { key: k, ms: 0, count: 0 };
      rec.ms += s.duration;
      rec.count += 1;
      dayMap.set(k, rec);
    });

    let bestDay = null;
    dayMap.forEach(rec => { if (!bestDay || rec.ms > bestDay.ms) bestDay = rec; });

    const top10 = sorted.slice(0, 10);
    const bestDlc = getDlcName(best.gameId, best.dlcId);
    const bestWeekday = new Date(best.start).toLocaleDateString(loc, { weekday: 'long' });

    // Bottom section: Personal best per game (all games) OR Monthly longest sessions (single game)
    let secondaryHtml = '';
    if (selectedGameFilter === 'all') {
      const perGameBest = new Map();
      sessions.forEach(s => {
        const prev = perGameBest.get(s.gameId);
        if (!prev || s.duration > prev.duration) perGameBest.set(s.gameId, s);
      });
      const perGameList = Array.from(perGameBest.values()).sort((a, b) => b.duration - a.duration).slice(0, 8);
      if (perGameList.length > 1) {
        const maxPg = perGameList[0].duration;
        secondaryHtml = `
          <div class="skd-panel">
            <div class="skd-panel-head">
              <div>
                <h4 class="skd-panel-title">${esc(dict.skd_mar_per_game_title || 'Oyun Başına En Uzun Oturum')}</h4>
                <p class="skd-panel-sub">${esc(dict.skd_mar_per_game_sub || 'Her oyundaki kişisel maraton rekorun')}</p>
              </div>
            </div>
            <div class="skd-rank-list">
              ${perGameList.map(s => {
                const pct = (s.duration / Math.max(1, maxPg)) * 100;
                return `
                  <div class="skd-rank-row is-clickable" data-filter-game="${esc(s.gameId)}">
                    <span class="skd-dot" style="background:${esc(s.gameColor)}"></span>
                    <div class="skd-rank-info">
                      <div class="skd-rank-top">
                        <span class="skd-rank-main">${esc(s.gameName)}</span>
                        <span class="skd-rank-dur">${esc(fmtExactDuration(s.duration))}</span>
                      </div>
                      <div class="skd-rank-bottom">
                        <span class="skd-rank-sub">${esc(fmtShortDate(s.start))}</span>
                        <div class="skd-rank-bar"><div class="skd-rank-fill" style="width:${Math.max(4, pct).toFixed(1)}%;background:${esc(s.gameColor)}"></div></div>
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }
    } else {
      const perMonthBest = new Map();
      sessions.forEach(s => {
        const d = new Date(s.start);
        const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const prev = perMonthBest.get(mk);
        if (!prev || s.duration > prev.duration) perMonthBest.set(mk, s);
      });
      const monthList = Array.from(perMonthBest.entries()).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6);
      if (monthList.length > 1) {
        const maxM = Math.max(...monthList.map(([, s]) => s.duration));
        secondaryHtml = `
          <div class="skd-panel">
            <div class="skd-panel-head">
              <div>
                <h4 class="skd-panel-title">${esc(dict.skd_mar_monthly_best_title || 'Aylık En Uzun Oturumlar')}</h4>
                <p class="skd-panel-sub">${esc(dict.skd_mar_monthly_best_sub || 'Seçili oyunda her ayın rekor oturumu')}</p>
              </div>
            </div>
            <div class="skd-rank-list">
              ${monthList.map(([mk, s]) => {
                const [y, m] = mk.split('-').map(Number);
                const rawLbl = new Date(y, m - 1, 1).toLocaleDateString(loc, { month: 'long', year: 'numeric' });
                const lbl = rawLbl.charAt(0).toLocaleUpperCase(loc) + rawLbl.slice(1);
                const pct = (s.duration / Math.max(1, maxM)) * 100;
                return `
                  <div class="skd-rank-row">
                    <div class="skd-rank-info">
                      <div class="skd-rank-top">
                        <span class="skd-rank-main">${esc(lbl)}</span>
                        <span class="skd-rank-dur">${esc(fmtExactDuration(s.duration))}</span>
                      </div>
                      <div class="skd-rank-bottom">
                        <span class="skd-rank-sub">${esc(fmtSessionWindow(s))}</span>
                        <div class="skd-rank-bar"><div class="skd-rank-fill" style="width:${Math.max(4, pct).toFixed(1)}%"></div></div>
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }
    }

    container.innerHTML = `
      <div class="skd-metrics-grid">
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_mar_record || 'Rekor Oturum')}</span>
          <strong class="skd-metric-val">${esc(fmtExactDuration(best.duration))}</strong>
          <span class="skd-metric-sub">${esc(best.gameName)}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_mar_window || 'Zaman Dilimi')}</span>
          <strong class="skd-metric-val">${esc(fmtClockTime(best.start))} – ${esc(fmtClockTime(best.end))}</strong>
          <span class="skd-metric-sub">${esc(fmtShortDate(best.start))} • ${esc(bestWeekday)}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_mar_tiers || 'Maraton Sayısı')}</span>
          <strong class="skd-metric-val">${h2}</strong>
          <span class="skd-metric-sub">${esc((dict.skd_mar_tiers_sub || '2sa+: {h2} • 3sa+: {h3} • 5sa+: {h5}').replace('{h2}', h2).replace('{h3}', h3).replace('{h5}', h5))}</span>
        </div>
        <div class="skd-metric-card">
          <span class="skd-metric-lbl">${esc(dict.skd_mar_best_day || 'En Uzun Tek Gün')}</span>
          <strong class="skd-metric-val">${bestDay ? esc(fmtCompactHours(bestDay.ms)) : '—'}</strong>
          <span class="skd-metric-sub">${bestDay ? `${esc(fmtShortDate(parseDayKey(bestDay.key).getTime()))} • ${bestDay.count} ${esc(dict.stats_sessions_unit || 'oturum')}` : '—'}</span>
        </div>
      </div>

      <div class="skd-panel skd-marathon-hero" style="--hero-color:${esc(best.gameColor)}">
        <div class="skd-mh-top">
          <span class="skd-mh-badge">${esc(dict.skd_mar_spotlight_badge || '#1 REKOR MARATON')}</span>
          <div class="skd-mh-actions">
            ${selectedGameFilter === 'all' ? `<button type="button" class="skd-action-btn" data-filter-game="${esc(best.gameId)}">${esc(dict.skd_filter_game || 'Oyuna Filtrele')}</button>` : ''}
            <button type="button" class="skd-action-btn is-primary" data-open-game="${esc(best.gameId)}">${esc(dict.skd_open_game || 'Oyuna Git')}</button>
          </div>
        </div>
        <div class="skd-mh-main">
          <div>
            <div class="skd-mh-game">
              <span class="skd-dot" style="background:${esc(best.gameColor)}"></span>
              <span>${esc(best.gameName)}</span>
              ${bestDlc ? `<em class="skd-dlc-tag">${esc(bestDlc)}</em>` : ''}
            </div>
            <div class="skd-mh-time">${esc(fmtSessionWindow(best))}</div>
          </div>
          <div class="skd-mh-dur">${esc(fmtExactDuration(best.duration))}</div>
        </div>
        <div class="skd-mh-chips">
          <span class="skd-mh-chip">${esc((dict.skd_mar_vs_avg || 'Ort. oturumun {x}x katı').replace('{x}', ratioVsAvg))}</span>
          <span class="skd-mh-chip">${esc((dict.skd_mar_game_share || 'Oyunun toplam süresinin %{pct}\'i').replace('{pct}', bestGameShare))}</span>
        </div>
        ${best.note && best.note.trim() ? `
          <div class="skd-mh-note">
            <span>${esc(dict.skd_mar_note_label || 'Oturum Notu')}:</span>
            <em>“${esc(best.note.trim())}”</em>
          </div>
        ` : ''}
      </div>

      <div class="skd-panel">
        <div class="skd-panel-head">
          <div>
            <h4 class="skd-panel-title">${esc(dict.skd_mar_top10_title || 'En Uzun 10 Oturum')}</h4>
            <p class="skd-panel-sub">${esc(dict.skd_mar_top10_sub || 'Süreye göre en uzun bireysel oyun oturumları')}</p>
          </div>
        </div>
        <div class="skd-rank-list">
          ${top10.map((s, idx) => {
            const pct = (s.duration / Math.max(1, best.duration)) * 100;
            const dlcName = getDlcName(s.gameId, s.dlcId);
            return `
              <div class="skd-rank-row">
                <span class="skd-rank-num${idx < 3 ? ` rank-${idx + 1}` : ''}">#${idx + 1}</span>
                <span class="skd-dot" style="background:${esc(s.gameColor)}"></span>
                <div class="skd-rank-info">
                  <div class="skd-rank-top">
                    <span class="skd-rank-main">${esc(s.gameName)}${dlcName ? ` <em class="skd-dlc-tag">${esc(dlcName)}</em>` : ''}</span>
                    <span class="skd-rank-dur">${esc(fmtExactDuration(s.duration))}</span>
                  </div>
                  <div class="skd-rank-bottom">
                    <span class="skd-rank-sub">${esc(fmtSessionWindow(s))}${s.note && s.note.trim() ? ` • “${esc(s.note.trim())}”` : ''}</span>
                    <div class="skd-rank-bar"><div class="skd-rank-fill" style="width:${Math.max(4, pct).toFixed(1)}%;background:${esc(s.gameColor)}"></div></div>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      ${secondaryHtml}
    `;
  }

  function renderKpiDetailViewContent() {
    const viewEl = $('statsKpiDetailView');
    const titleEl = $('statsKpiDetailTitle');
    const subEl = $('statsKpiDetailSub');
    const iconEl = $('statsKpiDetailIcon');
    const bodyEl = $('statsKpiDetailBody');
    if (!viewEl || !bodyEl) return;

    hideChartTooltip();
    const dict = getDict();
    const sessions = lastFilteredSessions;
    const accent = getActiveAccent();
    viewEl.style.setProperty('--stats-accent', accent);

    const titles = {
      'total-time': dict.stats_kpi_total_time || 'Toplam Oyun Süresi',
      'sessions': dict.stats_kpi_sessions || 'Toplam Oturum',
      'streak': dict.stats_kpi_streak || 'En Uzun Seri',
      'marathon': dict.stats_kpi_marathon || 'En Uzun Maraton'
    };
    if (titleEl) titleEl.textContent = titles[kpiDetailType] || titles['total-time'];
    if (iconEl) iconEl.innerHTML = KPI_DETAIL_ICONS[kpiDetailType] || KPI_DETAIL_ICONS['total-time'];

    if (subEl) {
      const rangeText = getRangeDisplayLabel(selectedRange);
      const gameObj = selectedGameFilter !== 'all' ? (games || []).find(x => x.id === selectedGameFilter) : null;
      const scopeText = gameObj ? gameObj.name : (dict.stats_game_all || 'Tüm Oyunlar');
      subEl.textContent = `${scopeText} • ${rangeText} • ${sessions.length} ${dict.stats_sessions_unit || 'oturum'}`;
    }

    document.querySelectorAll('#statsKpiDetailTabs .skd-tab').forEach(btn => {
      const isAct = btn.dataset.kpiTab === kpiDetailType;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });

    if (!sessions.length) {
      bodyEl.innerHTML = `<div class="skd-empty-inline">${esc(dict.skd_no_data || 'Bu görünüm için yeterli veri yok.')}</div>`;
      return;
    }

    if (kpiDetailType === 'total-time') {
      renderKpiDetailTotalTime(sessions, bodyEl);
    } else if (kpiDetailType === 'sessions') {
      renderKpiDetailSessions(sessions, bodyEl);
    } else if (kpiDetailType === 'streak') {
      renderKpiDetailStreak(sessions, bodyEl);
    } else {
      renderKpiDetailMarathon(sessions, bodyEl);
    }

    // Bind interactive game filter & open game triggers inside detail body
    bodyEl.querySelectorAll('[data-filter-game]').forEach(el => {
      el.addEventListener('click', () => {
        const gid = el.dataset.filterGame;
        if (!gid) return;
        selectedGameFilter = gid;
        renderStatsDashboard();
        recordStatsHistory();
      });
    });
    bodyEl.querySelectorAll('[data-open-game]').forEach(el => {
      el.addEventListener('click', () => {
        const gid = el.dataset.openGame;
        if (!gid || typeof selectGame !== 'function') return;
        closeKpiDetailView(false, { silent: true });
        selectGame(gid);
      });
    });
  }

  function recordStatsHistory() {
    if (!statsOpen || !window.appNavHistory) return;
    window.appNavHistory.push({
      type: 'stats',
      gameFilter: selectedGameFilter,
      kpiDetail: kpiDetailOpen ? kpiDetailType : null
    });
  }

  function openKpiDetailView(type, opts = {}) {
    if (!lastFilteredSessions.length) return;
    hideChartTooltip();
    closeRangePopover();
    const tt = document.getElementById('customTooltip');
    if (tt) tt.classList.remove('visible');

    kpiDetailType = ['total-time', 'sessions', 'streak', 'marathon'].includes(type) ? type : 'total-time';
    kpiDetailOpen = true;

    const contentEl = $('statsContent');
    const viewEl = $('statsKpiDetailView');
    if (contentEl) contentEl.classList.add('hidden');
    $('statsKpiDetailBody')?.classList.remove('skd-enter');
    if (viewEl) {
      viewEl.classList.remove('hidden');
      viewEl.classList.remove('skd-enter');
      void viewEl.offsetWidth;
      viewEl.classList.add('skd-enter');
    }
    renderKpiDetailViewContent();

    const mainEl = $('mainContent');
    if (mainEl) mainEl.scrollTop = 0;
    if (!opts.silent) recordStatsHistory();
  }

  function closeKpiDetailView(animate = true, opts = {}) {
    if (!kpiDetailOpen) return;
    kpiDetailOpen = false;
    hideChartTooltip();
    const viewEl = $('statsKpiDetailView');
    const contentEl = $('statsContent');
    if (viewEl) {
      viewEl.classList.add('hidden');
      viewEl.classList.remove('skd-enter');
    }
    if (contentEl && lastFilteredSessions.length > 0) {
      contentEl.classList.remove('hidden');
      if (animate) {
        contentEl.classList.remove('skd-enter');
        void contentEl.offsetWidth;
        contentEl.classList.add('skd-enter');
      }
    }
    const mainEl = $('mainContent');
    if (mainEl && animate) mainEl.scrollTop = 0;
    if (!opts.silent) recordStatsHistory();
  }

  // ── Main Render Function ──
  function renderStatsDashboard() {
    if (!statsOpen) return;
    hideChartTooltip();

    const dict = getDict();
    const allSessions = getAllNormalizedSessions();
    populateFilterSelects(allSessions);

    const bounds = getRangeBounds(selectedRange);
    const rangeSessions = allSessions.filter(s => s.start >= bounds.startMs && s.start <= bounds.endMs);
    const filtered = selectedGameFilter === 'all'
      ? rangeSessions
      : rangeSessions.filter(s => s.gameId === selectedGameFilter);

    // Apply accent color on statsPage
    const statsPageEl = $('statsPage');
    if (statsPageEl) {
      statsPageEl.style.setProperty('--stats-accent', getActiveAccent());
    }

    // Selected game spotlight banner
    renderSelectedGameBanner(rangeSessions, filtered);

    // Subtitle
    const subEl = $('statsPageSub');
    if (subEl) {
      const rangeText = getRangeDisplayLabel(selectedRange);
      if (selectedGameFilter !== 'all') {
        const g = (games || []).find(x => x.id === selectedGameFilter);
        subEl.textContent = `${g ? g.name : ''} • ${rangeText} • ${filtered.length} ${dict.stats_sessions_unit || 'oturum'}`;
      } else {
        const uniqueGames = new Set(filtered.map(s => s.gameId)).size;
        subEl.textContent = `${rangeText} • ${uniqueGames} ${dict.stats_games_unit || 'oyun'} • ${filtered.length} ${dict.stats_sessions_unit || 'oturum'}`;
      }
    }

    const emptyEl = $('statsEmptyState');
    const contentEl = $('statsContent');
    const detailViewEl = $('statsKpiDetailView');
    const emptyResetBtn = $('statsEmptyResetBtn');
    const exportBtn = $('statsExportPngBtn');

    lastFilteredSessions = filtered;

    if (filtered.length === 0) {
      if (emptyEl) emptyEl.classList.remove('hidden');
      if (contentEl) contentEl.classList.add('hidden');
      if (detailViewEl) detailViewEl.classList.add('hidden');
      if (exportBtn) exportBtn.disabled = true;
      const hasFilter = selectedRange !== 'all' || selectedGameFilter !== 'all';
      if (emptyResetBtn) emptyResetBtn.classList.toggle('hidden', !hasFilter);
      return;
    }

    if (emptyEl) emptyEl.classList.add('hidden');
    if (exportBtn) exportBtn.disabled = false;

    if (kpiDetailOpen) {
      if (contentEl) contentEl.classList.add('hidden');
      if (detailViewEl) detailViewEl.classList.remove('hidden');
    } else {
      if (detailViewEl) detailViewEl.classList.add('hidden');
      if (contentEl) contentEl.classList.remove('hidden');
    }

    if (!userPinnedGranularity) {
      selectedGranularity = defaultGranularityForRange(selectedRange);
    }

    renderKpis(filtered);
    renderDonutChart(filtered);
    renderTimelineChart(filtered);
    renderHeatmap(allSessions);
    renderHourlyChart(filtered);
    renderWeekdayChart(filtered);
    renderHighlights(filtered);
    if (kpiDetailOpen) {
      renderKpiDetailViewContent();
    }
  }

  // ── Navigation Open / Close ──
  function openStatsPage(opts = {}) {
    statsOpen = true;
    kpiDetailOpen = false;
    $('statsKpiDetailView')?.classList.add('hidden');
    $('welcomeScreen')?.classList.add('hidden');
    $('gamePage')?.classList.add('hidden');
    const statsPageEl = $('statsPage');
    if (statsPageEl) {
      statsPageEl.classList.remove('hidden');
      statsPageEl.classList.remove('stats-enter');
      void statsPageEl.offsetWidth;
      statsPageEl.classList.add('stats-enter');
    }
    $('statsNavBtn')?.classList.add('active');
    document.querySelectorAll('#sidebarGames .sg-item.active').forEach(el => el.classList.remove('active'));
    const mainEl = $('mainContent');
    if (mainEl) mainEl.scrollTop = 0;

    renderStatsDashboard();
    if (!opts.fromHistory) recordStatsHistory();
  }

  function navigateToStatsState(state = {}, opts = {}) {
    const wasOpen = statsOpen;
    const desiredGame = state.gameFilter && state.gameFilter !== 'all' && (games || []).some(g => g.id === state.gameFilter)
      ? state.gameFilter
      : 'all';
    selectedGameFilter = desiredGame;
    statsOpen = true;

    const validDetail = ['total-time', 'sessions', 'streak', 'marathon'].includes(state.kpiDetail)
      ? state.kpiDetail
      : null;
    kpiDetailOpen = Boolean(validDetail);
    if (validDetail) kpiDetailType = validDetail;

    closeRangePopover();
    closeQuickMoreMenu();
    hideChartTooltip();

    $('welcomeScreen')?.classList.add('hidden');
    $('gamePage')?.classList.add('hidden');
    const statsPageEl = $('statsPage');
    if (statsPageEl) {
      statsPageEl.classList.remove('hidden');
      if (!wasOpen) {
        statsPageEl.classList.remove('stats-enter');
        void statsPageEl.offsetWidth;
        statsPageEl.classList.add('stats-enter');
      }
    }
    $('statsNavBtn')?.classList.add('active');
    document.querySelectorAll('#sidebarGames .sg-item.active').forEach(el => el.classList.remove('active'));
    const mainEl = $('mainContent');
    if (mainEl) mainEl.scrollTop = 0;

    renderStatsDashboard();
    if (!opts.fromHistory) recordStatsHistory();
  }

  // ── Time Range Popover Picker (Presets, Months, Custom Range) ──
  function ensureRangePopover() {
    if (rangePopoverEl) return rangePopoverEl;
    rangePopoverEl = document.createElement('div');
    rangePopoverEl.id = 'statsRangePopover';
    rangePopoverEl.className = 'stats-range-popover';
    rangePopoverEl.setAttribute('role', 'dialog');
    rangePopoverEl.addEventListener('mousedown', (e) => e.stopPropagation());
    document.body.appendChild(rangePopoverEl);
    return rangePopoverEl;
  }

  function positionRangePopover() {
    if (!rangePopoverEl || !rangePopoverOpen) return;
    const anchor = $('statsRangeGroup') || $('statsRangeTrigger');
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const popW = rangePopoverEl.offsetWidth || 316;
    const popH = rangePopoverEl.offsetHeight || 320;
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUp = spaceBelow < popH && spaceAbove > spaceBelow;

    let top = openUp ? (rect.top - popH - 6) : (rect.bottom + 6);
    top = Math.max(8, Math.min(top, window.innerHeight - popH - 8));
    let left = rect.right - popW;
    if (left < 8) left = Math.min(rect.left, window.innerWidth - popW - 8);
    left = Math.max(8, left);

    rangePopoverEl.classList.toggle('open-up', openUp);
    rangePopoverEl.style.top = `${Math.round(top)}px`;
    rangePopoverEl.style.left = `${Math.round(left)}px`;
  }

  function cleanupWheelPicker() {
    if (typeof activeWheelCleanup === 'function') {
      activeWheelCleanup();
    }
    activeWheelCleanup = null;
    activeWheelApi = null;
  }

  function closeRangePopover() {
    if (!rangePopoverOpen) return;
    cleanupWheelPicker();
    rangePopoverOpen = false;
    hoverDayKey = null;
    if (rangePopoverEl) rangePopoverEl.classList.remove('is-visible');
    $('statsRangeGroup')?.classList.remove('is-open');
    $('statsRangeTrigger')?.setAttribute('aria-expanded', 'false');
  }

  function getActiveSessionSets(allSessions) {
    const monthSet = new Set();
    const daySet = new Set();
    allSessions.forEach(s => {
      if (selectedGameFilter !== 'all' && s.gameId !== selectedGameFilter) return;
      const d = new Date(s.start);
      monthSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      daySet.add(localDayKey(s.start));
    });
    return { monthSet, daySet };
  }

  function createWheelController(opts) {
    const {
      colEl,
      itemHeight = 38,
      initialIndex = 0,
      getMaxIndex,
      onChange,
      onConfirm,
      onFocus
    } = opts;

    const items = Array.from(colEl.querySelectorAll('.srp-wheel-item'));
    const clampIdx = (i) => Math.max(0, Math.min(getMaxIndex(), i));

    let destroyed = false;
    let targetIdx = clampIdx(initialIndex);
    let animScroll = targetIdx * itemHeight;
    let animRaf = null;
    let initRaf = null;
    let lastAnimTs = 0;
    let lastNotifiedIdx = targetIdx;
    let ignoreScrollUntil = 0;
    let wheelAccum = 0;
    let wheelResetTimer = null;
    let nativeScrollTimer = null;

    let pointerActive = false;
    let pointerId = null;
    let didDrag = false;
    let dragStartY = 0;
    let dragStartScroll = 0;
    let lastDragY = 0;
    let lastDragT = 0;
    let velocity = 0;
    let suppressClickUntil = 0;

    function setScroll(val) {
      ignoreScrollUntil = performance.now() + 90;
      colEl.scrollTop = val;
    }

    function apply3D(posFloat) {
      const nearest = clampIdx(Math.round(posFloat));
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        const dist = i - posFloat;
        const absDist = Math.abs(dist);
        if (absDist > 3.2) {
          el.style.opacity = '0';
          el.style.transform = '';
          el.classList.remove('is-selected');
          continue;
        }
        const scale = 0.66 + 0.48 * Math.exp(-absDist * absDist * 0.82);
        const baseOpacity = Math.max(0.06, 1 / (1 + Math.pow(absDist, 1.55) * 0.88));
        const isDisabled = el.disabled;
        const opacity = isDisabled ? baseOpacity * 0.28 : baseOpacity;
        const rotX = Math.max(-56, Math.min(56, -dist * 24));
        const pullY = -Math.sign(dist) * Math.max(0, absDist - 0.55) * 2.2;
        el.style.transform = `perspective(260px) translate3d(0,${pullY.toFixed(2)}px,0) rotateX(${rotX.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
        el.classList.toggle('is-selected', i === nearest && absDist < 0.45 && !isDisabled);
      }
    }

    function stopAnim() {
      if (animRaf !== null) {
        cancelAnimationFrame(animRaf);
        animRaf = null;
      }
    }

    function notifyIndex(idx) {
      if (idx !== lastNotifiedIdx) {
        lastNotifiedIdx = idx;
        if (typeof onChange === 'function') onChange(idx);
      }
    }

    function stepAnim(ts) {
      if (destroyed) { animRaf = null; return; }
      const dt = lastAnimTs ? Math.min(0.05, Math.max(0.001, (ts - lastAnimTs) / 1000)) : 0.016;
      lastAnimTs = ts;
      const targetScroll = targetIdx * itemHeight;
      const diff = targetScroll - animScroll;
      if (Math.abs(diff) < 0.35) {
        animScroll = targetScroll;
        setScroll(animScroll);
        apply3D(targetIdx);
        animRaf = null;
        return;
      }
      const alpha = 1 - Math.exp(-19 * dt);
      animScroll += diff * alpha;
      setScroll(animScroll);
      apply3D(animScroll / itemHeight);
      animRaf = requestAnimationFrame(stepAnim);
    }

    function animateTo(idx, immediate = false) {
      const clamped = clampIdx(idx);
      targetIdx = clamped;
      notifyIndex(clamped);
      if (immediate) {
        stopAnim();
        animScroll = clamped * itemHeight;
        setScroll(animScroll);
        apply3D(clamped);
        return;
      }
      if (animRaf === null) {
        lastAnimTs = 0;
        animRaf = requestAnimationFrame(stepAnim);
      }
    }

    function onWheel(e) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.deltaY) return;
      if (typeof onFocus === 'function') onFocus();
      if (pointerActive) return;

      if (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 45) {
        wheelAccum = 0;
        const mag = e.deltaMode !== 0 ? Math.abs(e.deltaY) : Math.abs(e.deltaY) / 100;
        const step = Math.sign(e.deltaY) * Math.max(1, Math.min(3, Math.round(mag)));
        animateTo(targetIdx + step);
      } else {
        wheelAccum += e.deltaY;
        clearTimeout(wheelResetTimer);
        wheelResetTimer = setTimeout(() => { wheelAccum = 0; }, 160);
        while (Math.abs(wheelAccum) >= 32) {
          const dir = Math.sign(wheelAccum);
          wheelAccum -= dir * 32;
          animateTo(targetIdx + dir);
        }
      }
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      if (typeof onFocus === 'function') onFocus();
      pointerActive = true;
      pointerId = e.pointerId;
      didDrag = false;
      dragStartY = e.clientY;
      dragStartScroll = animScroll;
      lastDragY = e.clientY;
      lastDragT = performance.now();
      velocity = 0;
    }

    function onPointerMove(e) {
      if (!pointerActive || e.pointerId !== pointerId) return;
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        finishPointer(e);
        return;
      }
      const dy = e.clientY - dragStartY;
      if (!didDrag && Math.abs(dy) > 4) {
        didDrag = true;
        stopAnim();
        colEl.classList.add('is-dragging');
        try { colEl.setPointerCapture(pointerId); } catch (_) {}
      }
      if (!didDrag) return;
      const now = performance.now();
      const dt = Math.max(1, now - lastDragT);
      velocity = (e.clientY - lastDragY) / dt;
      lastDragY = e.clientY;
      lastDragT = now;

      const maxScroll = getMaxIndex() * itemHeight;
      animScroll = Math.max(0, Math.min(maxScroll, dragStartScroll - dy));
      setScroll(animScroll);
      const posFloat = animScroll / itemHeight;
      apply3D(posFloat);
      const liveIdx = clampIdx(Math.round(posFloat));
      targetIdx = liveIdx;
      notifyIndex(liveIdx);
    }

    function finishPointer(e) {
      if (!pointerActive || (e && e.pointerId !== pointerId)) return;
      pointerActive = false;
      colEl.classList.remove('is-dragging');
      if (didDrag) {
        try {
          if (colEl.hasPointerCapture(pointerId)) colEl.releasePointerCapture(pointerId);
        } catch (_) {}
        suppressClickUntil = performance.now() + 180;
        const inertiaIdx = Math.round((animScroll - velocity * 110) / itemHeight);
        animateTo(inertiaIdx);
      }
      didDrag = false;
      pointerId = null;
    }

    function onNativeScroll() {
      if (destroyed || animRaf !== null || pointerActive) return;
      if (performance.now() < ignoreScrollUntil && Math.abs(colEl.scrollTop - animScroll) <= 2) return;
      const maxScroll = getMaxIndex() * itemHeight;
      const clamped = Math.max(0, Math.min(maxScroll, colEl.scrollTop));
      animScroll = clamped;
      const posFloat = clamped / itemHeight;
      apply3D(posFloat);
      const liveIdx = clampIdx(Math.round(posFloat));
      targetIdx = liveIdx;
      notifyIndex(liveIdx);
      clearTimeout(nativeScrollTimer);
      nativeScrollTimer = setTimeout(() => {
        if (destroyed || pointerActive || animRaf !== null) return;
        animateTo(Math.round(animScroll / itemHeight));
      }, 110);
    }

    function onMouseEnter() {
      if (typeof onFocus === 'function') onFocus();
    }

    const itemClickHandlers = items.map((btn, idx) => {
      const handler = () => {
        if (performance.now() < suppressClickUntil || btn.disabled) return;
        if (typeof onFocus === 'function') onFocus();
        if (idx === targetIdx && Math.abs(animScroll / itemHeight - idx) < 0.35) {
          if (typeof onConfirm === 'function') onConfirm();
        } else {
          animateTo(idx);
        }
      };
      btn.addEventListener('click', handler);
      return { btn, handler };
    });

    colEl.addEventListener('wheel', onWheel, { passive: false });
    colEl.addEventListener('pointerdown', onPointerDown);
    colEl.addEventListener('pointermove', onPointerMove);
    colEl.addEventListener('pointerup', finishPointer);
    colEl.addEventListener('pointercancel', finishPointer);
    window.addEventListener('pointerup', finishPointer);
    colEl.addEventListener('scroll', onNativeScroll, { passive: true });
    colEl.addEventListener('mouseenter', onMouseEnter);

    // Initial synchronous positioning + post-layout check
    setScroll(animScroll);
    apply3D(targetIdx);
    initRaf = requestAnimationFrame(() => {
      initRaf = null;
      if (destroyed) return;
      if (Math.abs(colEl.scrollTop - animScroll) > 1 && !pointerActive && animRaf === null) {
        setScroll(animScroll);
        apply3D(animScroll / itemHeight);
      }
    });

    return {
      animateTo,
      step(delta) {
        animateTo(targetIdx + delta);
      },
      getTargetIndex() {
        return targetIdx;
      },
      refreshConstraints() {
        const maxIdx = getMaxIndex();
        if (targetIdx > maxIdx) {
          animateTo(maxIdx);
        } else {
          apply3D(animScroll / itemHeight);
        }
      },
      destroy() {
        destroyed = true;
        stopAnim();
        if (initRaf !== null) cancelAnimationFrame(initRaf);
        clearTimeout(wheelResetTimer);
        clearTimeout(nativeScrollTimer);
        colEl.removeEventListener('wheel', onWheel);
        colEl.removeEventListener('pointerdown', onPointerDown);
        colEl.removeEventListener('pointermove', onPointerMove);
        colEl.removeEventListener('pointerup', finishPointer);
        colEl.removeEventListener('pointercancel', finishPointer);
        window.removeEventListener('pointerup', finishPointer);
        colEl.removeEventListener('scroll', onNativeScroll);
        colEl.removeEventListener('mouseenter', onMouseEnter);
        itemClickHandlers.forEach(({ btn, handler }) => btn.removeEventListener('click', handler));
      }
    };
  }

  function renderRangePopoverContent() {
    cleanupWheelPicker();
    const pop = ensureRangePopover();
    const dict = getDict();
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const todayKey = localDayKey(now.getTime());
    const allSessions = getAllNormalizedSessions();
    const years = getAvailableYears(allSessions);
    const { monthSet, daySet } = getActiveSessionSets(allSessions);

    pop.style.setProperty('--srp-accent', getActiveAccent());

    let bodyHtml = '';

    if (rangePopoverTab === 'months') {
      const minYear = Math.min(2000, ...years);
      if (monthPickerYear > curYear) monthPickerYear = curYear;
      if (monthPickerYear < minYear) monthPickerYear = minYear;
      const monthNames = getMonthShortNames();
      const wholeYearVal = `year:${monthPickerYear}`;

      bodyHtml = `
        <div class="srp-nav-bar">
          <button type="button" class="srp-nav-btn" id="srpMonthPrevYr" ${monthPickerYear <= minYear ? 'disabled' : ''}>‹</button>
          <span class="srp-nav-title">${monthPickerYear}</span>
          <button type="button" class="srp-nav-btn" id="srpMonthNextYr" ${monthPickerYear >= curYear ? 'disabled' : ''}>›</button>
        </div>
        <div class="srp-month-grid">
          ${monthNames.map((name, idx) => {
            const moStr = String(idx + 1).padStart(2, '0');
            const mKey = `${monthPickerYear}-${moStr}`;
            const val = `month:${mKey}`;
            const isFuture = monthPickerYear > curYear || (monthPickerYear === curYear && idx > curMonth);
            const isCurrent = monthPickerYear === curYear && idx === curMonth;
            const isActive = selectedRange === val;
            const hasActivity = monthSet.has(mKey);
            return `
              <button type="button" class="srp-month-btn${isActive ? ' active' : ''}${isCurrent ? ' is-current' : ''}" data-range="${val}" ${isFuture ? 'disabled' : ''}>
                <span>${esc(name)}</span>
                ${hasActivity ? '<i class="srp-activity-dot"></i>' : ''}
              </button>
            `;
          }).join('')}
        </div>
        <div class="srp-month-footer">
          <button type="button" class="srp-chip${selectedRange === wholeYearVal ? ' active' : ''}" data-range="${wholeYearVal}">
            <span>${esc(dict.stats_range_whole_year || 'Tüm Yıl')} (${monthPickerYear})</span>
          </button>
        </div>
      `;
    } else {
      // Custom Range Calendar Tab
      const monthNamesLong = getMonthLongNames();
      const wheelMinYear = Math.min(2000, ...years, customCalYear);
      const wheelYears = [];
      for (let yr = wheelMinYear; yr <= curYear; yr++) wheelYears.push(yr);
      if (customCalYear > curYear) customCalYear = curYear;
      if (customCalYear < wheelMinYear) customCalYear = wheelMinYear;
      if (customCalYear === curYear && customCalMonth > curMonth) customCalMonth = curMonth;

      const monthNameLong = monthNamesLong[customCalMonth] || '';
      const isWheelView = customCalView === 'wheel';
      const isAtMaxMonth = customCalYear > curYear || (customCalYear === curYear && customCalMonth >= curMonth);
      const isAtMinWheel = isWheelView && customCalYear <= wheelMinYear && customCalMonth <= 0;
      const weekdays = getWeekdayNames(true);
      const chevSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

      // Active step state & footer guidance
      const awaitingStart = !draftStartKey;
      const awaitingEnd = !!draftStartKey && !draftEndKey;
      let footerInfoText = '';
      let footerIsHint = false;
      if (awaitingStart) {
        footerInfoText = dict.stats_range_step_start || '1. Başlangıç tarihini seçin';
        footerIsHint = true;
      } else if (awaitingEnd) {
        footerInfoText = dict.stats_range_step_end || '2. Bitiş tarihini seçin';
        footerIsHint = true;
      } else {
        const dA = parseDayKey(draftStartKey);
        const dB = parseDayKey(draftEndKey);
        const nDays = Math.abs(Math.round((dB - dA) / 86400000)) + 1;
        footerInfoText = (dict.stats_range_days_selected || '{n} gün seçildi').replace('{n}', nDays);
      }

      const jumpHint = dict.stats_range_jump_hint || 'Bu tarihe git';
      const navCenterHtml = `
        <div class="srp-nav-pickers">
          <button type="button" class="srp-nav-pill${isWheelView ? ' active' : ''}" id="srpCalMonthBtn"><span id="srpCalMonthBtnLabel">${esc(monthNameLong)}</span> ${chevSvg}</button>
          <button type="button" class="srp-nav-pill${isWheelView ? ' active' : ''}" id="srpCalYearBtn"><span id="srpCalYearBtnLabel">${customCalYear}</span> ${chevSvg}</button>
        </div>
      `;

      let calGridHtml = '';
      if (isWheelView) {
        const activeYearsSet = new Set(years);
        calGridHtml = `
          <div class="srp-wheel-stage" id="srpWheelStage">
            <div class="srp-wheel-headers">
              <span class="srp-wheel-hdr srp-wheel-hdr-month${customCalWheelFocus === 'month' ? ' is-focused' : ''}" id="srpWheelHdrMonth">${esc(dict.stats_range_wheel_month || 'Ay')}</span>
              <span class="srp-wheel-hdr srp-wheel-hdr-year${customCalWheelFocus === 'year' ? ' is-focused' : ''}" id="srpWheelHdrYear">${esc(dict.stats_range_wheel_year || 'Yıl')}</span>
            </div>
            <div class="srp-wheel-container">
              <div class="srp-wheel-lens" aria-hidden="true"></div>
              <div class="srp-wheel-col srp-wheel-col-month${customCalWheelFocus === 'month' ? ' is-focused' : ''}" id="srpWheelMonth" role="listbox" aria-label="${esc(dict.stats_range_wheel_month || 'Ay')}">
                <div class="srp-wheel-spacer"></div>
                ${monthNamesLong.map((name, idx) => {
                  const moStr = String(idx + 1).padStart(2, '0');
                  const mKey = `${customCalYear}-${moStr}`;
                  const isFuture = customCalYear > curYear || (customCalYear === curYear && idx > curMonth);
                  const hasActivity = monthSet.has(mKey);
                  return `
                    <button type="button" class="srp-wheel-item${idx === customCalMonth ? ' is-selected' : ''}" data-wheel-idx="${idx}" ${isFuture ? 'disabled' : ''}>
                      <span class="srp-wheel-label">${esc(name)}<i class="srp-wheel-dot${hasActivity && !isFuture ? '' : ' is-hidden'}"></i></span>
                    </button>
                  `;
                }).join('')}
                <div class="srp-wheel-spacer"></div>
              </div>
              <div class="srp-wheel-divider" aria-hidden="true"></div>
              <div class="srp-wheel-col srp-wheel-col-year${customCalWheelFocus === 'year' ? ' is-focused' : ''}" id="srpWheelYear" role="listbox" aria-label="${esc(dict.stats_range_wheel_year || 'Yıl')}">
                <div class="srp-wheel-spacer"></div>
                ${wheelYears.map((yr, idx) => {
                  const hasActivity = activeYearsSet.has(yr);
                  return `
                    <button type="button" class="srp-wheel-item${yr === customCalYear ? ' is-selected' : ''}" data-wheel-idx="${idx}" data-wheel-year="${yr}">
                      <span class="srp-wheel-label">${yr}<i class="srp-wheel-dot${hasActivity ? '' : ' is-hidden'}"></i></span>
                    </button>
                  `;
                }).join('')}
                <div class="srp-wheel-spacer"></div>
              </div>
            </div>
          </div>
        `;
      } else {
        // Determine effective preview range
        let effStart = draftStartKey;
        let effEnd = draftEndKey || (draftStartKey && hoverDayKey ? hoverDayKey : null);
        if (effStart && effEnd && effStart > effEnd) {
          [effStart, effEnd] = [effEnd, effStart];
        }

        // Build 42-day grid starting Monday
        const firstOfMonth = new Date(customCalYear, customCalMonth, 1);
        const startDow = (firstOfMonth.getDay() + 6) % 7;
        const gridStart = new Date(customCalYear, customCalMonth, 1 - startDow);
        let daysHtml = '';
        for (let i = 0; i < 42; i++) {
          const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
          const key = localDayKey(d.getTime());
          const isOutside = d.getMonth() !== customCalMonth;
          const isFuture = key > todayKey;
          const isToday = key === todayKey;
          const hasActivity = daySet.has(key);
          const isStart = effStart && key === effStart;
          const isEnd = effEnd && key === effEnd;
          const isInRange = effStart && effEnd && key > effStart && key < effEnd;
          const cls = [
            'srp-cal-day',
            isOutside ? 'is-outside' : '',
            isToday ? 'is-today' : '',
            isStart ? 'is-start' : '',
            isEnd ? 'is-end' : '',
            isInRange ? 'is-in-range' : ''
          ].filter(Boolean).join(' ');
          daysHtml += `
            <button type="button" class="${cls}" data-day="${key}" ${isFuture ? 'disabled' : ''}>
              <span>${d.getDate()}</span>
              ${hasActivity ? '<i class="srp-activity-dot"></i>' : ''}
            </button>
          `;
        }

        calGridHtml = `
          <div class="srp-cal-weekdays">
            ${weekdays.map(w => `<span class="srp-cal-wd">${esc(w)}</span>`).join('')}
          </div>
          <div class="srp-cal-days" id="srpCalDays">
            ${daysHtml}
          </div>
        `;
      }

      const footerHtml = isWheelView
        ? `
          <div class="srp-cal-footer">
            <span class="srp-wheel-preview" id="srpWheelPreview">${esc(monthNameLong)} ${customCalYear}</span>
            <div class="srp-cal-actions">
              <button type="button" class="srp-btn-ghost" id="srpWheelToday" ${customCalYear === curYear && customCalMonth === curMonth ? 'disabled' : ''}>${esc(dict.stats_range_today || 'Bugün')}</button>
              <button type="button" class="srp-btn-apply" id="srpWheelDone">${esc(dict.stats_range_wheel_done || 'Tamam')}</button>
            </div>
          </div>
        `
        : `
          <div class="srp-cal-footer">
            <span class="srp-cal-info${footerIsHint ? ' is-hint' : ''}">${esc(footerInfoText)}</span>
            <div class="srp-cal-actions">
              ${draftStartKey ? `<button type="button" class="srp-btn-ghost" id="srpCalClear">${esc(dict.stats_range_clear || 'Temizle')}</button>` : ''}
              <button type="button" class="srp-btn-apply" id="srpCalApply" ${!draftStartKey ? 'disabled' : ''}>${esc(dict.stats_range_apply || 'Uygula')}</button>
            </div>
          </div>
        `;

      bodyHtml = `
        <div class="srp-range-summary">
          <button type="button" class="srp-range-box${draftStartKey ? ' is-filled is-clickable' : ''}${awaitingStart ? ' is-awaiting' : ''}" id="srpJumpStart"${draftStartKey ? ` data-tooltip="${esc(jumpHint)}"` : ''}>
            <span class="srp-range-box-lbl">${esc(dict.stats_range_start || 'Başlangıç')}</span>
            <span class="srp-range-box-val${draftStartKey ? '' : ' is-placeholder'}">
              ${draftStartKey ? esc(fmtShortDate(parseDayKey(draftStartKey).getTime())) : esc(dict.stats_range_pick_start || 'Başlangıç seç')}
            </span>
          </button>
          <span class="srp-range-arrow">→</span>
          <button type="button" class="srp-range-box${draftEndKey ? ' is-filled is-clickable' : ''}${awaitingEnd ? ' is-awaiting' : ''}" id="srpJumpEnd"${draftEndKey ? ` data-tooltip="${esc(jumpHint)}"` : ''}>
            <span class="srp-range-box-lbl">${esc(dict.stats_range_end || 'Bitiş')}</span>
            <span class="srp-range-box-val${draftEndKey ? '' : ' is-placeholder'}">
              ${draftEndKey ? esc(fmtShortDate(parseDayKey(draftEndKey).getTime())) : esc(dict.stats_range_pick_end || 'Bitiş seç')}
            </span>
          </button>
        </div>
        <div class="srp-nav-bar">
          <button type="button" class="srp-nav-btn" id="srpCalPrev" ${isAtMinWheel ? 'disabled' : ''}>‹</button>
          ${navCenterHtml}
          <button type="button" class="srp-nav-btn" id="srpCalNext" ${isAtMaxMonth ? 'disabled' : ''}>›</button>
        </div>
        ${calGridHtml}
        ${footerHtml}
      `;
    }

    pop.innerHTML = `
      <div class="srp-tabs" role="tablist">
        <button type="button" class="srp-tab${rangePopoverTab === 'custom' ? ' active' : ''}" data-tab="custom">${esc(dict.stats_range_tab_custom || 'Özel Aralık')}</button>
        <button type="button" class="srp-tab${rangePopoverTab === 'months' ? ' active' : ''}" data-tab="months">${esc(dict.stats_range_tab_months || 'Aylar')}</button>
      </div>
      <div class="srp-body">${bodyHtml}</div>
    `;

    // Bind tab switches
    pop.querySelectorAll('.srp-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        rangePopoverTab = btn.dataset.tab;
        customCalView = 'days';
        hoverDayKey = null;
        renderRangePopoverContent();
        positionRangePopover();
      });
    });

    // Bind direct range buttons (presets & months)
    pop.querySelectorAll('[data-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        applySelectedRange(btn.dataset.range);
      });
    });

    // Months year navigation
    pop.querySelector('#srpMonthPrevYr')?.addEventListener('click', () => {
      monthPickerYear--;
      renderRangePopoverContent();
    });
    pop.querySelector('#srpMonthNextYr')?.addEventListener('click', () => {
      monthPickerYear++;
      renderRangePopoverContent();
    });

    // Jump to Start / End date on summary box click
    pop.querySelector('#srpJumpStart')?.addEventListener('click', () => {
      if (!draftStartKey) return;
      const d = parseDayKey(draftStartKey);
      customCalYear = d.getFullYear();
      customCalMonth = d.getMonth();
      customCalView = 'days';
      renderRangePopoverContent();
    });
    pop.querySelector('#srpJumpEnd')?.addEventListener('click', () => {
      if (!draftEndKey) return;
      const d = parseDayKey(draftEndKey);
      customCalYear = d.getFullYear();
      customCalMonth = d.getMonth();
      customCalView = 'days';
      renderRangePopoverContent();
    });

    // Custom calendar Month / Year 3D wheel quick-picker toggles
    pop.querySelector('#srpCalMonthBtn')?.addEventListener('click', () => {
      if (customCalView === 'wheel') {
        customCalView = 'days';
      } else {
        customCalView = 'wheel';
        customCalWheelFocus = 'month';
      }
      renderRangePopoverContent();
      positionRangePopover();
    });
    pop.querySelector('#srpCalYearBtn')?.addEventListener('click', () => {
      if (customCalView === 'wheel') {
        customCalView = 'days';
      } else {
        customCalView = 'wheel';
        customCalWheelFocus = 'year';
      }
      renderRangePopoverContent();
      positionRangePopover();
    });

    // Custom calendar prev/next arrows (context-aware: days / wheel)
    pop.querySelector('#srpCalPrev')?.addEventListener('click', () => {
      if (customCalView === 'wheel' && activeWheelApi) {
        let nextM = customCalMonth - 1;
        let nextY = customCalYear;
        if (nextM < 0) { nextM = 11; nextY--; }
        activeWheelApi.goToMonthYear(nextY, nextM);
        return;
      }
      customCalMonth--;
      if (customCalMonth < 0) { customCalMonth = 11; customCalYear--; }
      renderRangePopoverContent();
    });
    pop.querySelector('#srpCalNext')?.addEventListener('click', () => {
      if (customCalView === 'wheel' && activeWheelApi) {
        let nextM = customCalMonth + 1;
        let nextY = customCalYear;
        if (nextM > 11) { nextM = 0; nextY++; }
        if (nextY < curYear || (nextY === curYear && nextM <= curMonth)) {
          activeWheelApi.goToMonthYear(nextY, nextM);
        }
        return;
      }
      customCalMonth++;
      if (customCalMonth > 11) { customCalMonth = 0; customCalYear++; }
      renderRangePopoverContent();
    });

    // Bind interactive 3D scroll wheel picker (Month + Year)
    const wheelMonthEl = pop.querySelector('#srpWheelMonth');
    const wheelYearEl = pop.querySelector('#srpWheelYear');
    if (wheelMonthEl && wheelYearEl) {
      const monthNamesLong = getMonthLongNames();
      const wheelYearBtns = Array.from(wheelYearEl.querySelectorAll('.srp-wheel-item'));
      const wheelYears = wheelYearBtns.map(b => parseInt(b.dataset.wheelYear, 10));
      const wheelMinYear = wheelYears.length ? wheelYears[0] : curYear;
      const monthBtns = Array.from(wheelMonthEl.querySelectorAll('.srp-wheel-item'));

      const hdrMonthEl = pop.querySelector('#srpWheelHdrMonth');
      const hdrYearEl = pop.querySelector('#srpWheelHdrYear');
      const monthPillLbl = pop.querySelector('#srpCalMonthBtnLabel');
      const yearPillLbl = pop.querySelector('#srpCalYearBtnLabel');
      const previewEl = pop.querySelector('#srpWheelPreview');
      const prevBtn = pop.querySelector('#srpCalPrev');
      const nextBtn = pop.querySelector('#srpCalNext');
      const todayBtn = pop.querySelector('#srpWheelToday');

      const setWheelFocus = (which) => {
        customCalWheelFocus = which;
        hdrMonthEl?.classList.toggle('is-focused', which === 'month');
        hdrYearEl?.classList.toggle('is-focused', which === 'year');
        wheelMonthEl.classList.toggle('is-focused', which === 'month');
        wheelYearEl.classList.toggle('is-focused', which === 'year');
      };

      const syncWheelChrome = () => {
        const mName = monthNamesLong[customCalMonth] || '';
        if (monthPillLbl) monthPillLbl.textContent = mName;
        if (yearPillLbl) yearPillLbl.textContent = String(customCalYear);
        if (previewEl) previewEl.textContent = `${mName} ${customCalYear}`;
        if (prevBtn) prevBtn.disabled = customCalYear <= wheelMinYear && customCalMonth <= 0;
        if (nextBtn) nextBtn.disabled = customCalYear > curYear || (customCalYear === curYear && customCalMonth >= curMonth);
        if (todayBtn) todayBtn.disabled = customCalYear === curYear && customCalMonth === curMonth;
      };

      const syncMonthItemsForYear = (yr) => {
        monthBtns.forEach((btn, idx) => {
          const isFuture = yr > curYear || (yr === curYear && idx > curMonth);
          btn.disabled = isFuture;
          const dot = btn.querySelector('.srp-wheel-dot');
          if (dot) {
            const moStr = String(idx + 1).padStart(2, '0');
            const hasAct = !isFuture && monthSet.has(`${yr}-${moStr}`);
            dot.classList.toggle('is-hidden', !hasAct);
          }
        });
      };

      const confirmWheel = () => {
        customCalView = 'days';
        renderRangePopoverContent();
        positionRangePopover();
      };

      const monthWheel = createWheelController({
        colEl: wheelMonthEl,
        itemHeight: 38,
        initialIndex: customCalMonth,
        getMaxIndex: () => (customCalYear >= curYear ? curMonth : 11),
        onChange: (idx) => {
          customCalMonth = idx;
          syncWheelChrome();
        },
        onConfirm: confirmWheel,
        onFocus: () => setWheelFocus('month')
      });

      const initYearIdx = Math.max(0, wheelYears.indexOf(customCalYear));
      const yearWheel = createWheelController({
        colEl: wheelYearEl,
        itemHeight: 38,
        initialIndex: initYearIdx,
        getMaxIndex: () => Math.max(0, wheelYears.length - 1),
        onChange: (idx) => {
          const yr = wheelYears[idx];
          if (!Number.isFinite(yr)) return;
          customCalYear = yr;
          syncMonthItemsForYear(yr);
          monthWheel.refreshConstraints();
          syncWheelChrome();
        },
        onConfirm: confirmWheel,
        onFocus: () => setWheelFocus('year')
      });

      activeWheelCleanup = () => {
        monthWheel.destroy();
        yearWheel.destroy();
      };

      activeWheelApi = {
        stepFocus(delta) {
          if (customCalWheelFocus === 'year') {
            yearWheel.step(delta);
          } else {
            monthWheel.step(delta);
          }
        },
        switchFocus(which) {
          setWheelFocus(which);
        },
        confirm: confirmWheel,
        goToMonthYear(yr, mo) {
          const clampedYr = Math.max(wheelMinYear, Math.min(curYear, yr));
          const maxMo = clampedYr >= curYear ? curMonth : 11;
          const clampedMo = Math.max(0, Math.min(maxMo, mo));
          const yIdx = wheelYears.indexOf(clampedYr);
          if (yIdx >= 0) yearWheel.animateTo(yIdx);
          monthWheel.animateTo(clampedMo);
        }
      };

      todayBtn?.addEventListener('click', () => {
        activeWheelApi?.goToMonthYear(curYear, curMonth);
      });
      pop.querySelector('#srpWheelDone')?.addEventListener('click', confirmWheel);
    }

    const daysContainer = pop.querySelector('#srpCalDays');
    if (daysContainer) {
      daysContainer.addEventListener('mouseleave', () => {
        if (draftStartKey && !draftEndKey && hoverDayKey) {
          hoverDayKey = null;
          renderRangePopoverContent();
        }
      });
      daysContainer.querySelectorAll('.srp-cal-day').forEach(btn => {
        const key = btn.dataset.day;
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          if (!draftStartKey || (draftStartKey && draftEndKey)) {
            draftStartKey = key;
            draftEndKey = null;
            hoverDayKey = null;
          } else {
            if (key < draftStartKey) {
              draftEndKey = draftStartKey;
              draftStartKey = key;
            } else {
              draftEndKey = key;
            }
            hoverDayKey = null;
          }
          renderRangePopoverContent();
        });
        btn.addEventListener('mouseenter', () => {
          if (btn.disabled) return;
          if (draftStartKey && !draftEndKey && hoverDayKey !== key) {
            hoverDayKey = key;
            // Lightweight hover class update without re-rendering DOM
            const [lo, hi] = draftStartKey <= key ? [draftStartKey, key] : [key, draftStartKey];
            daysContainer.querySelectorAll('.srp-cal-day').forEach(cell => {
              const ck = cell.dataset.day;
              cell.classList.toggle('is-start', ck === lo);
              cell.classList.toggle('is-end', ck === hi);
              cell.classList.toggle('is-in-range', ck > lo && ck < hi);
            });
          }
        });
      });
    }

    pop.querySelector('#srpCalClear')?.addEventListener('click', () => {
      draftStartKey = null;
      draftEndKey = null;
      hoverDayKey = null;
      renderRangePopoverContent();
    });

    pop.querySelector('#srpCalApply')?.addEventListener('click', () => {
      if (!draftStartKey) return;
      const s = draftStartKey;
      const e = draftEndKey || draftStartKey;
      const [lo, hi] = s <= e ? [s, e] : [e, s];
      applySelectedRange(`custom:${lo}..${hi}`);
    });
  }

  function closeQuickMoreMenu() {
    if (!quickMoreMenuOpen) return;
    quickMoreMenuOpen = false;
    if (quickMoreMenuEl) quickMoreMenuEl.classList.remove('is-visible');
    $('statsQuickMoreBtn')?.classList.remove('is-open');
    $('statsQuickMoreBtn')?.setAttribute('aria-expanded', 'false');
  }

  function ensureQuickMoreMenu() {
    if (quickMoreMenuEl) return quickMoreMenuEl;
    quickMoreMenuEl = document.createElement('div');
    quickMoreMenuEl.id = 'statsQuickMoreMenu';
    quickMoreMenuEl.className = 'stats-quick-more-menu';
    quickMoreMenuEl.setAttribute('role', 'listbox');
    quickMoreMenuEl.addEventListener('mousedown', (e) => e.stopPropagation());
    document.body.appendChild(quickMoreMenuEl);
    return quickMoreMenuEl;
  }

  function positionQuickMoreMenu() {
    if (!quickMoreMenuEl || !quickMoreMenuOpen) return;
    const anchor = $('statsQuickMoreBtn') || $('statsQuickRangeBar');
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const menuW = quickMoreMenuEl.offsetWidth || 176;
    const menuH = quickMoreMenuEl.offsetHeight || 260;
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUp = spaceBelow < menuH && spaceAbove > spaceBelow;
    let top = openUp ? (rect.top - menuH - 6) : (rect.bottom + 6);
    top = Math.max(8, Math.min(top, window.innerHeight - menuH - 8));
    let left = rect.right - menuW;
    if (left < 8) left = Math.min(rect.left, window.innerWidth - menuW - 8);
    left = Math.max(8, left);

    quickMoreMenuEl.classList.toggle('open-up', openUp);
    quickMoreMenuEl.style.top = `${Math.round(top)}px`;
    quickMoreMenuEl.style.left = `${Math.round(left)}px`;
  }

  function openQuickMoreMenu() {
    if (quickMoreMenuOpen) {
      closeQuickMoreMenu();
      return;
    }
    closeRangePopover();
    const tt = document.getElementById('customTooltip');
    if (tt) tt.classList.remove('visible');

    const menu = ensureQuickMoreMenu();
    const dict = getDict();
    menu.style.setProperty('--sqm-accent', getActiveAccent());

    const checkSvg = `<svg class="sqm-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" width="12" height="12"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    const groups = [
      [
        { val: 'today', lbl: dict.stats_range_today || 'Bugün' },
        { val: 'yesterday', lbl: dict.stats_range_yesterday || 'Dün' },
        { val: 'this-week', lbl: dict.stats_range_this_week || 'Bu Hafta' },
        { val: 'last-week', lbl: dict.stats_range_last_week || 'Geçen Hafta' }
      ],
      [
        { val: '14d', lbl: dict.stats_range_14d || 'Son 14 Gün' },
        { val: '90d', lbl: dict.stats_range_90d || 'Son 90 Gün' }
      ],
      [
        { val: 'last-month', lbl: dict.stats_range_last_month || 'Geçen Ay' },
        { val: 'last-year', lbl: dict.stats_range_last_year || 'Geçen Yıl' }
      ]
    ];

    menu.innerHTML = `<div class="sqm-list">${groups.map(g =>
      g.map(it => `<button type="button" class="sqm-item${selectedRange === it.val ? ' active' : ''}" role="option" aria-selected="${selectedRange === it.val}" data-more-range="${it.val}"><span>${esc(it.lbl)}</span>${checkSvg}</button>`).join('')
    ).join('<div class="sqm-divider"></div>')}</div>`;

    menu.querySelectorAll('[data-more-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        applySelectedRange(btn.dataset.moreRange);
      });
    });

    quickMoreMenuOpen = true;
    positionQuickMoreMenu();
    $('statsQuickMoreBtn')?.classList.add('is-open');
    $('statsQuickMoreBtn')?.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      if (quickMoreMenuOpen && quickMoreMenuEl) {
        quickMoreMenuEl.classList.add('is-visible');
      }
    });
  }

  function openRangePopover() {
    if (rangePopoverOpen) {
      closeRangePopover();
      return;
    }
    closeQuickMoreMenu();
    const tt = document.getElementById('customTooltip');
    if (tt) tt.classList.remove('visible');

    // Choose initial tab & calendar position based on current selectedRange
    const now = new Date();
    if (selectedRange.startsWith('month:')) {
      rangePopoverTab = 'months';
      const yr = parseInt(selectedRange.slice(6, 10), 10);
      monthPickerYear = Number.isFinite(yr) ? yr : now.getFullYear();
    } else if (selectedRange.startsWith('custom:')) {
      rangePopoverTab = 'custom';
      const [sKey, eKey] = selectedRange.slice(7).split('..');
      draftStartKey = sKey || null;
      draftEndKey = eKey || null;
      const anchorD = eKey ? parseDayKey(eKey) : now;
      customCalYear = anchorD.getFullYear();
      customCalMonth = anchorD.getMonth();
    } else {
      rangePopoverTab = 'custom';
      monthPickerYear = selectedRange.startsWith('year:')
        ? (parseInt(selectedRange.slice(5), 10) || now.getFullYear())
        : now.getFullYear();
      customCalYear = now.getFullYear();
      customCalMonth = now.getMonth();
      draftStartKey = null;
      draftEndKey = null;
    }

    rangePopoverOpen = true;
    customCalView = 'days';
    renderRangePopoverContent();
    positionRangePopover();
    $('statsRangeGroup')?.classList.add('is-open');
    $('statsRangeTrigger')?.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      if (rangePopoverOpen && rangePopoverEl) {
        rangePopoverEl.classList.add('is-visible');
      }
    });
  }

  let statsExportingPng = false;
  let wrappedModalOpen = false;
  let activeWrappedTemplate = 'rhythm'; // 'rhythm' | 'ticket' | 'magazine'

  const WRAPPED_FALLBACK_ARTS = [
    'linear-gradient(135deg,#c9a24b,#241c12)',
    'linear-gradient(135deg,#e5db16 32%,#304c57 62%,#14202f)',
    'linear-gradient(135deg,#b43935,#21466b)',
    'linear-gradient(135deg,#66d19e,#1a4648 45%,#46203f)',
    'linear-gradient(135deg,#a9bfd4,#4b627c 40%,#141c2b)'
  ];

  const WRAPPED_ROW_INKS = ['#5423e8', '#ff6258', '#159b6e', '#7c4dff', '#304c57'];

  function getGameMonogram(name) {
    const words = String(name || 'G').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return String(words[0] || 'G').slice(0, 2).toUpperCase();
  }

  function fmtWrappedDur(ms, isTr) {
    const totalMin = Math.max(0, Math.round((Number(ms) || 0) / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (isTr) {
      if (h > 0 && m > 0) return `${h}s ${m}dk`;
      if (h > 0) return `${h}s`;
      return `${m}dk`;
    }
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }

  function getPersonaForHour(hour, isTr) {
    if (hour >= 22 || hour < 5) return isTr ? 'GECE BAYKUŞU' : 'NIGHT OWL';
    if (hour >= 5 && hour < 12) return isTr ? 'SABAH KUŞU' : 'EARLY BIRD';
    if (hour >= 12 && hour < 18) return isTr ? 'GÜNDÜZ OYUNCUSU' : 'DAY GAMER';
    return isTr ? 'AKŞAM MARATONU' : 'EVENING RUNNER';
  }

  function collectWrappedCardData() {
    const isTr = (settings.lang || 'tr') === 'tr';
    const allSessions = getAllNormalizedSessions();
    const bounds = getRangeBounds(selectedRange);
    const filtered = allSessions.filter(s => {
      if (s.start < bounds.startMs || s.start > bounds.endMs) return false;
      if (selectedGameFilter !== 'all' && s.gameId !== selectedGameFilter) return false;
      return true;
    });

    let totalMs = 0;
    let longestSessionMs = 0;
    const byGame = new Map();
    const dayKeys = new Set();
    const hours = new Array(24).fill(0);
    const weekdays = new Array(7).fill(0);

    filtered.forEach(s => {
      totalMs += s.duration;
      if (s.duration > longestSessionMs) longestSessionMs = s.duration;
      const d = new Date(s.start);
      dayKeys.add(toLocalDateKey(d));
      hours[d.getHours()] += s.duration;
      weekdays[(d.getDay() + 6) % 7] += s.duration;

      let rec = byGame.get(s.gameId);
      if (!rec) {
        const gameObj = (games || []).find(x => x.id === s.gameId);
        const coverUrl = (gameObj && typeof getGameIconUrl === 'function')
          ? (getGameIconUrl(gameObj) || '')
          : (s.gameIcon || '');
        const hasHighResCover = !!(gameObj && ((gameObj.isCustomIcon && gameObj.icon) || (gameObj.hltbData && gameObj.hltbData.image)));
        rec = {
          id: s.gameId,
          name: s.gameName,
          icon: coverUrl,
          hasHighResCover,
          ms: 0
        };
        byGame.set(s.gameId, rec);
      }
      rec.ms += s.duration;
    });

    const streaks = computeStreaks(dayKeys);
    let peakHour = 21;
    hours.forEach((v, i) => { if (v > hours[peakHour]) peakHour = i; });
    let favDow = 5;
    weekdays.forEach((v, i) => { if (v > weekdays[favDow]) favDow = i; });

    const wdShort = getWeekdayNames(true);
    const wdLong = getWeekdayNames(false);

    const sortedGames = Array.from(byGame.values()).sort((a, b) => b.ms - a.ms);
    const maxGameMs = sortedGames[0]?.ms || 1;
    const topGames = sortedGames.slice(0, 5).map((g, idx) => ({
      rank: idx + 1,
      name: g.name,
      icon: g.icon || '',
      hasHighResCover: !!g.hasHighResCover,
      monogram: getGameMonogram(g.name),
      art: WRAPPED_FALLBACK_ARTS[idx % WRAPPED_FALLBACK_ARTS.length],
      ink: WRAPPED_ROW_INKS[idx % WRAPPED_ROW_INKS.length],
      ms: g.ms,
      timeText: fmtWrappedDur(g.ms, isTr),
      pct: totalMs > 0 ? Math.round((g.ms / totalMs) * 100) : 0,
      relPct: Math.max(8, Math.round((g.ms / maxGameMs) * 100))
    }));

    const totalMin = Math.max(0, Math.round(totalMs / 60000));
    const hoursInt = Math.floor(totalMin / 60);
    const minsInt = totalMin % 60;
    const yearStr = String(new Date().getFullYear());
    const rawRange = getRangeDisplayLabel(selectedRange);
    const periodLabel = selectedRange === 'all'
      ? (isTr ? 'TÜM ZAMANLAR' : 'ALL TIME')
      : selectedRange === 'this-year'
        ? (isTr ? `${yearStr} ÖZETİ` : `${yearStr} WRAPPED`)
        : String(rawRange || yearStr).toLocaleUpperCase(getLocale());

    return {
      isTr,
      yearStr,
      periodLabel,
      totalMs,
      hoursInt,
      minsInt,
      totalText: fmtWrappedDur(totalMs, isTr),
      activeDays: dayKeys.size,
      longestStreak: streaks.longest || 0,
      sessionCount: filtered.length,
      longestSessionText: fmtWrappedDur(longestSessionMs, isTr),
      peakHourStr: `${String(peakHour).padStart(2, '0')}:00`,
      persona: getPersonaForHour(peakHour, isTr),
      favDayShort: String(wdShort[favDow] || '').toLocaleUpperCase(getLocale()),
      favDayLong: String(wdLong[favDow] || '').toLocaleUpperCase(getLocale()),
      topGames
    };
  }

  function buildWrappedPosterHtml(template, data) {
    const { isTr } = data;
    const top = data.topGames;
    const heroGame = top[0] || { name: isTr ? 'Oyun Yok' : 'No Games', timeText: '0dk', pct: 0, icon: '', monogram: 'GT', art: WRAPPED_FALLBACK_ARTS[0] };

    if (template === 'ticket') {
      const rows = top.length
        ? top.map(g => `
            <div class="line">
              <span class="index">${String(g.rank).padStart(2, '0')}</span>
              <span>${esc(g.name)}</span>
              <span>${esc(g.timeText)}</span>
            </div>`).join('')
        : `<div class="line"><span class="index">00</span><span>${isTr ? 'Veri yok' : 'No data'}</span><span>0</span></div>`;
      const serialNum = `GTT-${data.yearStr.slice(-2)}-${String(data.hoursInt).padStart(3, '0')}${String(data.minsInt).padStart(2, '0')}-${String(data.sessionCount).padStart(3, '0')}`;
      return `
        <article class="wrapped-a2">
          <div class="obi">
            <span class="stars">✦<br>✦<br>✦</span>
            <strong>${isTr ? 'OYUNCU KOLEKSİYONU' : 'GAMER ARCHIVE'}</strong>
            <span class="year">${esc(data.yearStr)}</span>
          </div>
          <div class="paper">
            <div class="meta">
              <span>GTT — ARCADE</span>
              <span>NO. ${String(data.activeDays).padStart(4, '0')}</span>
            </div>
            <h2>${isTr ? 'OYUN MAKBUZU' : 'GAME RECEIPT'}</h2>
            <div class="sub">${esc(data.periodLabel)} / ${isTr ? 'KİŞİSEL KOPYA' : 'PERSONAL COPY'}</div>
            <div class="rule"></div>
            <div class="line labels">
              <span>NO</span>
              <span>${isTr ? 'OYUN' : 'GAME'}</span>
              <span>${isTr ? 'SÜRE' : 'TIME'}</span>
            </div>
            ${rows}
            <div class="total">
              <div class="total-label">${isTr ? 'TOPLAM OYUN SÜRESİ' : 'TOTAL PLAYTIME'}</div>
              <div class="amount">${esc(data.totalText)}</div>
              <div class="stamp">${esc(data.persona).replace(/\s+/g, '<br>')}<br>${esc(data.peakHourStr)}</div>
            </div>
            <div class="detail">
              <span>${data.activeDays} ${isTr ? 'AKTİF GÜN' : 'ACTIVE DAYS'}</span>
              <span>${data.sessionCount} ${isTr ? 'OTURUM' : 'SESSIONS'}</span>
            </div>
            <div class="detail">
              <span>${data.longestStreak} ${isTr ? 'GÜN SERİ' : 'DAY STREAK'}</span>
              <span>${isTr ? 'EN UZUN' : 'LONGEST'} ${esc(data.longestSessionText)}</span>
            </div>
          </div>
          <div class="tear"></div>
          <div class="stub">
            <div>
              <div class="barcode"></div>
              <div class="serial">${esc(serialNum)}</div>
            </div>
            <div class="stub-note">
              ${isTr ? 'FAVORİ GÜN' : 'PEAK DAY'}
              <b>${esc(data.favDayShort)}</b>
              ${esc(data.favDayLong)}
            </div>
          </div>
          <div class="brand">GAME-TIME TRACKER</div>
        </article>`;
    }

    if (template === 'magazine') {
      const rest = top.slice(1, 5);
      const artContent = (heroGame.hasHighResCover && heroGame.icon)
        ? `<img src="${esc(heroGame.icon)}" alt="${esc(heroGame.name)}" />`
        : '';
      const entries = rest.map(g => `
        <div class="entry">
          <div class="cover" style="--art:${g.art}">
            ${(g.hasHighResCover && g.icon) ? `<img src="${esc(g.icon)}" alt="${esc(g.name)}" />` : esc(g.monogram)}
            <em>0${g.rank}</em>
          </div>
          <strong>${esc(g.name)}</strong>
          <span>${esc(g.timeText)}</span>
        </div>`).join('');
      return `
        <article class="wrapped-a3">
          <div class="artwork">${artContent}</div>
          <div class="shade"></div>
          <div class="topline">
            <span>GAME-TIME TRACKER</span>
            <span>${esc(data.periodLabel)}</span>
          </div>
          <div class="issue">${isTr ? 'Özel sayı' : 'Special issue'}</div>
          <div class="spotlight">
            <div class="kicker">01 / ${isTr ? 'EN ÇOK OYNANAN' : 'TOP GAME'}</div>
            <h2>${esc(heroGame.name)}</h2>
            <div class="hero-time">
              ${esc(heroGame.timeText)}
              <span>${isTr ? `Toplam sürenin %${heroGame.pct}’i` : `${heroGame.pct}% of total playtime`}</span>
            </div>
          </div>
          <div class="ranking">${entries}</div>
          <div class="metrics">
            <div class="metric"><b>${esc(data.totalText)}</b><small>${isTr ? 'TOPLAM SÜRE' : 'TOTAL TIME'}</small></div>
            <div class="metric"><b>${data.activeDays}</b><small>${isTr ? 'AKTİF GÜN' : 'ACTIVE DAYS'}</small></div>
            <div class="metric"><b>${data.sessionCount}</b><small>${isTr ? 'OTURUM' : 'SESSIONS'}</small></div>
          </div>
          <div class="footer">
            <span>✦ GTT / ${esc(data.yearStr)}</span>
            <i>${esc(data.persona)} · ${esc(data.peakHourStr)}</i>
          </div>
        </article>`;
    }

    // Default: 'rhythm' (W-A1 Spotify Wrapped)
    const isLongHours = data.hoursInt >= 1000;
    const rows = top.map(g => `
      <div class="row">
        <span class="rank">${g.rank}</span>
        <span class="cover" style="--art:${g.art}">
          ${(g.hasHighResCover && g.icon) ? `<img src="${esc(g.icon)}" alt="${esc(g.name)}" />` : esc(g.monogram)}
        </span>
        <div class="game">
          <strong>${esc(g.name)}</strong>
          <div class="track"><i style="--w:${g.relPct}%;--ink:${g.ink}"></i></div>
        </div>
        <span class="time">${esc(g.timeText)}</span>
      </div>`).join('');

    return `
      <article class="wrapped-a1">
        <div class="art"></div>
        <div class="head">
          <span>GAME-TIME TRACKER</span>
          <span class="period">${esc(data.periodLabel)}</span>
        </div>
        <div class="hero">
          <div class="eyebrow">${isTr ? 'OYUN BAŞINDA' : 'TIME PLAYED'}</div>
          <div class="number ${isLongHours ? 'is-long' : ''}">
            ${data.hoursInt}<small>${isTr ? 's' : 'h'}</small>${data.minsInt > 0 ? `<b>${data.minsInt}${isTr ? 'dk' : 'm'}</b>` : ''}
          </div>
          <div class="persona">☾ ${esc(data.persona)} · ${esc(data.peakHourStr)}</div>
        </div>
        <div class="sheet">
          <div class="section-title">
            ${isTr ? 'EN ÇOK OYNADIKLARIM' : 'MY TOP GAMES'}
            <span>TOP 0${Math.max(1, top.length)}</span>
          </div>
          ${rows}
          <div class="foot">
            <span>${data.activeDays} ${isTr ? 'aktif gün' : 'active days'} · ${data.longestStreak} ${isTr ? 'gün seri' : 'day streak'}</span>
            <span class="wordmark">GTT / ${esc(data.yearStr)}</span>
          </div>
        </div>
      </article>`;
  }

  function renderWrappedPreview() {
    const mount = $('statsWrappedPreviewMount');
    if (!mount) return;
    const data = collectWrappedCardData();
    mount.innerHTML = buildWrappedPosterHtml(activeWrappedTemplate, data);
    document.querySelectorAll('#statsWrappedTabs .wrapped-tab').forEach(tab => {
      const isAct = tab.dataset.wrappedTpl === activeWrappedTemplate;
      tab.classList.toggle('active', isAct);
      tab.setAttribute('aria-selected', String(isAct));
    });
  }

  function openStatsWrappedModal() {
    if (!statsOpen) return;
    const modal = $('statsWrappedModal');
    if (!modal) {
      exportStatsAsPng();
      return;
    }
    closeRangePopover();
    closeQuickMoreMenu();
    hideChartTooltip();
    wrappedModalOpen = true;
    renderWrappedPreview();
    modal.classList.add('open');
  }

  function closeStatsWrappedModal() {
    wrappedModalOpen = false;
    $('statsWrappedModal')?.classList.remove('open');
  }

  async function exportWrappedPoster(copyToClipboard = false) {
    if (statsExportingPng) return;
    if (!isElectron || !window.electronAPI?.exportStatsPng) return;
    const mount = $('statsWrappedPreviewMount');
    if (!mount || !mount.firstElementChild) return;

    const dict = getDict();
    const saveBtn = $('statsWrappedSaveBtn');
    const copyBtn = $('statsWrappedCopyBtn');
    statsExportingPng = true;
    if (saveBtn) saveBtn.disabled = true;
    if (copyBtn) copyBtn.disabled = true;

    try {
      const clone = mount.firstElementChild.cloneNode(true);
      const externalImgs = Array.from(clone.querySelectorAll('img')).filter(img => /^https?:\/\//i.test(img.getAttribute('src') || ''));
      if (externalImgs.length && window.electronAPI?.fetchImageDataUrl) {
        const uniqueUrls = Array.from(new Set(externalImgs.map(img => img.getAttribute('src'))));
        await Promise.all(uniqueUrls.map(async (url) => {
          if (exportImageCache.has(url)) return;
          try {
            const dataUrl = await window.electronAPI.fetchImageDataUrl(url);
            if (dataUrl) exportImageCache.set(url, dataUrl);
          } catch {}
        }));
        externalImgs.forEach(img => {
          const cached = exportImageCache.get(img.getAttribute('src'));
          if (cached) img.setAttribute('src', cached);
        });
      }

      const now = new Date();
      const dateStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const defaultFileName = `GameTimeTracker-Wrapped-${activeWrappedTemplate}-${dateStamp}.png`;
      const rootEl = document.documentElement;
      const posterBg = activeWrappedTemplate === 'rhythm'
        ? '#5423e8'
        : activeWrappedTemplate === 'ticket'
          ? '#efe6ca'
          : '#0c0d0d';

      const res = await window.electronAPI.exportStatsPng({
        html: clone.outerHTML,
        rootStyle: rootEl.style.cssText || '',
        themeMode: rootEl.dataset.themeMode || 'dark',
        bgColor: posterBg,
        width: 1360,
        height: 1700,
        posterMode: true,
        copyToClipboard,
        defaultFileName
      });

      if (res && res.ok) {
        if (typeof toast === 'function') {
          toast(copyToClipboard
            ? (dict.stats_wrapped_copied || 'Kart panoya kopyalandı!')
            : (dict.stats_export_png_ok || 'İstatistikler PNG olarak kaydedildi!'));
        }
        if (!copyToClipboard) closeStatsWrappedModal();
      } else if (res && !res.canceled) {
        if (typeof toast === 'function') {
          toast(dict.stats_export_png_err || 'PNG kaydedilirken bir hata oluştu.');
        }
      }
    } catch (err) {
      console.error('exportWrappedPoster error:', err);
      if (typeof toast === 'function') {
        toast(dict.stats_export_png_err || 'PNG kaydedilirken bir hata oluştu.');
      }
    } finally {
      statsExportingPng = false;
      if (saveBtn) saveBtn.disabled = false;
      if (copyBtn) copyBtn.disabled = false;
    }
  }

  async function exportStatsAsPng() {
    if (!statsOpen || statsExportingPng) return;
    const statsPageEl = $('statsPage');
    const contentEl = $('statsContent');
    const detailViewEl = $('statsKpiDetailView');
    const hasVisibleView = (contentEl && !contentEl.classList.contains('hidden')) ||
      (detailViewEl && !detailViewEl.classList.contains('hidden'));
    if (!statsPageEl || !hasVisibleView) return;
    if (!isElectron || !window.electronAPI?.exportStatsPng) return;

    const dict = getDict();
    const btn = $('statsExportPngBtn');
    const labelSpan = btn?.querySelector('span');
    const origLabel = labelSpan ? labelSpan.textContent : '';

    closeRangePopover();
    hideChartTooltip();

    statsExportingPng = true;
    if (btn) {
      btn.disabled = true;
      btn.classList.add('is-saving');
    }
    if (labelSpan) {
      labelSpan.textContent = dict.stats_export_png_saving || 'Kaydediliyor...';
    }

    try {
      const now = new Date();
      const dateStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      let gameSlug = '';
      if (selectedGameFilter !== 'all') {
        const g = (games || []).find(x => x.id === selectedGameFilter);
        if (g && g.name) {
          gameSlug = '-' + g.name.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
        }
      }
      const kpiSlug = kpiDetailOpen ? `-${kpiDetailType}` : '';
      const defaultFileName = `GameTimeTracker-Stats${gameSlug}${kpiSlug}-${dateStamp}.png`;

      const footerHtml = `
        <div class="export-brand-footer">
          <span class="export-brand-left">
            <img src="icon.png" alt="logo" />
            <span>GameTime<span class="export-brand-accent">Tracker</span></span>
          </span>
          <span>${esc(fmtShortDate(now.getTime()))}</span>
        </div>
      `;

      const rootEl = document.documentElement;
      const computedBg = getComputedStyle(rootEl).getPropertyValue('--bg').trim();
      const bgHex = /^#[0-9a-fA-F]{6}$/.test(computedBg)
        ? computedBg
        : ((settings && settings.theme && settings.theme.bg) || '#0c0e13');
      const captureW = Math.max(980, Math.min(1320, Math.round(statsPageEl.getBoundingClientRect().width) + 64));

      // Clone stats page and inline external cover images as data URLs for reliable offline/HLTB PNG export
      const exportClone = statsPageEl.cloneNode(true);
      const externalImgs = Array.from(exportClone.querySelectorAll('img')).filter(img => {
        const src = img.getAttribute('src') || '';
        return /^https?:\/\//i.test(src);
      });
      if (externalImgs.length && window.electronAPI?.fetchImageDataUrl) {
        const uniqueUrls = Array.from(new Set(externalImgs.map(img => img.getAttribute('src'))));
        await Promise.all(uniqueUrls.map(async (url) => {
          if (exportImageCache.has(url)) return;
          try {
            const dataUrl = await window.electronAPI.fetchImageDataUrl(url);
            if (dataUrl) exportImageCache.set(url, dataUrl);
          } catch {}
        }));
        externalImgs.forEach(img => {
          const cached = exportImageCache.get(img.getAttribute('src'));
          if (cached) img.setAttribute('src', cached);
        });
      }

      const res = await window.electronAPI.exportStatsPng({
        html: exportClone.outerHTML + footerHtml,
        rootStyle: rootEl.style.cssText || '',
        themeMode: rootEl.dataset.themeMode || 'dark',
        bgColor: bgHex,
        width: captureW,
        defaultFileName
      });

      if (res && res.ok) {
        if (typeof toast === 'function') {
          toast(dict.stats_export_png_ok || 'İstatistikler PNG olarak kaydedildi!');
        }
      } else if (res && !res.canceled) {
        if (typeof toast === 'function') {
          toast(dict.stats_export_png_err || 'PNG kaydedilirken bir hata oluştu.');
        }
      }
    } catch (err) {
      console.error('exportStatsAsPng error:', err);
      if (typeof toast === 'function') {
        toast(dict.stats_export_png_err || 'PNG kaydedilirken bir hata oluştu.');
      }
    } finally {
      statsExportingPng = false;
      if (btn) {
        btn.classList.remove('is-saving');
        const stillVisible = (contentEl && !contentEl.classList.contains('hidden')) ||
          (detailViewEl && !detailViewEl.classList.contains('hidden'));
        btn.disabled = !stillVisible;
      }
      if (labelSpan) {
        labelSpan.textContent = dict.stats_export_png || origLabel || 'PNG Kaydet';
      }
    }
  }

  function closeStatsPage() {
    if (!statsOpen) return;
    statsOpen = false;
    closeKpiDetailView(false, { silent: true });
    closeRangePopover();
    closeQuickMoreMenu();
    hideChartTooltip();
    $('statsPage')?.classList.add('hidden');
    $('statsNavBtn')?.classList.remove('active');
  }

  function bindStatsEvents() {
    $('statsNavBtn')?.addEventListener('click', () => {
      if (statsOpen && kpiDetailOpen) {
        closeKpiDetailView();
      } else if (statsOpen && selectedId && typeof selectGame === 'function') {
        selectGame(selectedId);
      } else {
        openStatsPage();
      }
    });

    document.querySelectorAll('#statsQuickRangeBar .sqb-btn[data-quick-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.quickRange) applySelectedRange(btn.dataset.quickRange);
      });
    });

    $('statsQuickMoreBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openQuickMoreMenu();
    });

    $('statsRangeGroup')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openRangePopover();
    });

    document.addEventListener('mousedown', (e) => {
      if (quickMoreMenuOpen) {
        const moreBtn = $('statsQuickMoreBtn');
        if (!(moreBtn && moreBtn.contains(e.target)) && !(quickMoreMenuEl && quickMoreMenuEl.contains(e.target))) {
          closeQuickMoreMenu();
        }
      }
      if (!rangePopoverOpen) return;
      const grp = $('statsRangeGroup');
      if (grp && grp.contains(e.target)) return;
      if (rangePopoverEl && rangePopoverEl.contains(e.target)) return;
      closeRangePopover();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && quickMoreMenuOpen) {
        closeQuickMoreMenu();
        return;
      }
      if (rangePopoverOpen && rangePopoverTab === 'custom' && customCalView === 'wheel' && activeWheelApi) {
        if (e.key === 'Escape' || e.key === 'Enter') {
          e.preventDefault();
          activeWheelApi.confirm();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          activeWheelApi.stepFocus(-1);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          activeWheelApi.stepFocus(1);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          activeWheelApi.switchFocus('month');
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          activeWheelApi.switchFocus('year');
          return;
        }
      }
      if (e.key === 'Escape' && rangePopoverOpen) {
        closeRangePopover();
        return;
      }
      if (e.key === 'Escape' && wrappedModalOpen) {
        e.preventDefault();
        closeStatsWrappedModal();
        return;
      }
      if (e.key === 'Escape' && statsOpen && kpiDetailOpen && !document.querySelector('.overlay.open')) {
        e.preventDefault();
        closeKpiDetailView();
        return;
      }
      if (statsOpen && (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 's' || e.key === 'S')) {
        const anyModalOpen = !!document.querySelector('.overlay.open');
        const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
        if (!anyModalOpen && tag !== 'input' && tag !== 'textarea') {
          e.preventDefault();
          openStatsWrappedModal();
        }
      }
    });

    $('statsExportPngBtn')?.addEventListener('click', () => {
      openStatsWrappedModal();
    });

    $('statsWrappedCloseBtn')?.addEventListener('click', closeStatsWrappedModal);
    $('statsWrappedModal')?.addEventListener('click', (e) => {
      if (e.target === $('statsWrappedModal')) closeStatsWrappedModal();
    });
    document.querySelectorAll('#statsWrappedTabs .wrapped-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        if (!tab.dataset.wrappedTpl) return;
        activeWrappedTemplate = tab.dataset.wrappedTpl;
        renderWrappedPreview();
      });
    });
    $('statsWrappedSaveBtn')?.addEventListener('click', () => exportWrappedPoster(false));
    $('statsWrappedCopyBtn')?.addEventListener('click', () => exportWrappedPoster(true));
    $('statsWrappedFullPageBtn')?.addEventListener('click', () => {
      closeStatsWrappedModal();
      exportStatsAsPng();
    });

    window.addEventListener('resize', () => {
      if (rangePopoverOpen) positionRangePopover();
      if (quickMoreMenuOpen) positionQuickMoreMenu();
    });

    $('statsGameSelect')?.addEventListener('change', (e) => {
      selectedGameFilter = e.target.value;
      renderStatsDashboard();
      recordStatsHistory();
    });

    const resetAllFilters = () => {
      selectedRange = 'all';
      selectedGameFilter = 'all';
      userPinnedGranularity = false;
      heatmapYear = new Date().getFullYear();
      closeRangePopover();
      closeQuickMoreMenu();
      renderStatsDashboard();
      recordStatsHistory();
    };
    $('statsFilterResetBtn')?.addEventListener('click', resetAllFilters);
    $('statsEmptyResetBtn')?.addEventListener('click', resetAllFilters);
    $('statsDonutBackBtn')?.addEventListener('click', () => {
      selectedGameFilter = 'all';
      renderStatsDashboard();
      recordStatsHistory();
    });

    $('statsBannerAllGamesBtn')?.addEventListener('click', () => {
      selectedGameFilter = 'all';
      renderStatsDashboard();
      recordStatsHistory();
    });

    const openSelectedGamePage = () => {
      if (selectedGameFilter !== 'all' && typeof selectGame === 'function') {
        selectGame(selectedGameFilter);
      }
    };
    $('statsBannerOpenGameBtn')?.addEventListener('click', openSelectedGamePage);
    $('statsGameCoverWrap')?.addEventListener('click', openSelectedGamePage);

    document.querySelectorAll('#statsGranularityPills .stats-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedGranularity = btn.dataset.gran;
        userPinnedGranularity = true;
        renderStatsDashboard();
      });
    });

    $('statsHeatmapPrevYear')?.addEventListener('click', () => {
      heatmapYear--;
      renderHeatmap(getAllNormalizedSessions());
    });

    $('statsHeatmapNextYear')?.addEventListener('click', () => {
      heatmapYear++;
      renderHeatmap(getAllNormalizedSessions());
    });

    const streakCardEl = $('statsKpiStreakCard');
    if (streakCardEl) {
      streakCardEl.addEventListener('mouseenter', (e) => {
        if (streakTooltipHtml) showChartTooltip(e, streakTooltipHtml);
      });
      streakCardEl.addEventListener('mousemove', (e) => {
        if (streakTooltipHtml) moveChartTooltip(e);
      });
      streakCardEl.addEventListener('mouseleave', hideChartTooltip);
    }

    // Clickable KPI Cards -> Transform stats page into Comprehensive Detail View
    document.querySelectorAll('#statsKpiGrid .stats-kpi-card[data-kpi-detail]').forEach(card => {
      const kpiType = card.dataset.kpiDetail;
      card.addEventListener('click', () => openKpiDetailView(kpiType));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openKpiDetailView(kpiType);
        }
      });
    });

    $('statsKpiDetailBack')?.addEventListener('click', () => closeKpiDetailView());
    document.querySelectorAll('#statsKpiDetailTabs .skd-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextType = btn.dataset.kpiTab;
        if (!nextType || nextType === kpiDetailType) return;
        kpiDetailType = nextType;
        renderKpiDetailViewContent();
        // Keep the navigation stationary while the selected report enters.
        const body = $('statsKpiDetailBody');
        if (body) {
          body.classList.remove('skd-enter');
          void body.offsetWidth;
          body.classList.add('skd-enter');
        }
        recordStatsHistory();
      });
    });

    $('mainContent')?.addEventListener('scroll', () => {
      hideChartTooltip();
      if (rangePopoverOpen) positionRangePopover();
      if (quickMoreMenuOpen) positionQuickMoreMenu();
    }, { passive: true });
    window.addEventListener('blur', () => {
      hideChartTooltip();
      closeRangePopover();
      closeQuickMoreMenu();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindStatsEvents);
  } else {
    bindStatsEvents();
  }

  window.openStatsPage = openStatsPage;
  window.closeStatsPage = closeStatsPage;
  window.navigateToStatsState = navigateToStatsState;
  window.isStatsPageOpen = () => statsOpen;
  window.refreshStatsPageIfOpen = () => {
    if (statsOpen) renderStatsDashboard();
  };
})();
