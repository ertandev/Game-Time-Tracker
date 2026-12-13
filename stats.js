'use strict';

// ─── Statistics & Analytics Dashboard ────────────────────────────────────────
(function () {
  let statsOpen = false;
  let selectedRange = 'all';       // 'all' | 'year:YYYY' | 'this-month' | '30d' | '7d'
  let selectedGameFilter = 'all';  // 'all' | gameId
  let selectedGranularity = 'month'; // 'month' | 'week' | 'day'
  let userPinnedGranularity = false;
  let heatmapYear = new Date().getFullYear();

  const DONUT_FALLBACK_COLORS = [
    'hsl(162, 100%, 48%)',
    'hsl(200, 100%, 55%)',
    'hsl(272, 82%, 65%)',
    'hsl(38, 100%, 56%)',
    'hsl(340, 82%, 62%)',
    'hsl(180, 82%, 48%)',
    'hsl(54, 96%, 54%)',
    'hsl(14, 90%, 60%)'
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
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
    if (range === 'all') return { startMs: 0, endMs: Infinity };
    if (range.startsWith('year:')) {
      const y = parseInt(range.slice(5), 10);
      return {
        startMs: new Date(y, 0, 1, 0, 0, 0, 0).getTime(),
        endMs: new Date(y, 11, 31, 23, 59, 59, 999).getTime()
      };
    }
    if (range === 'this-month') {
      return {
        startMs: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime(),
        endMs: endOfToday
      };
    }
    if (range === '30d') {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
      return { startMs: d.getTime(), endMs: endOfToday };
    }
    if (range === '7d') {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
      return { startMs: d.getTime(), endMs: endOfToday };
    }
    return { startMs: 0, endMs: Infinity };
  }

  function defaultGranularityForRange(range) {
    if (range === '7d' || range === '30d' || range === 'this-month') return 'day';
    return 'month';
  }

  function populateFilterSelects(allSessions) {
    const dict = getDict();
    const rangeSel = $('statsRangeSelect');
    const gameSel = $('statsGameSelect');
    const years = getAvailableYears(allSessions);

    if (rangeSel) {
      const rangeOptions = [
        { value: 'all', label: dict.stats_range_all || 'Tüm Zamanlar' },
        ...years.map(y => ({ value: `year:${y}`, label: String(y) })),
        { value: 'this-month', label: dict.stats_range_this_month || 'Bu Ay' },
        { value: '30d', label: dict.stats_range_30d || 'Son 30 Gün' },
        { value: '7d', label: dict.stats_range_7d || 'Son 7 Gün' }
      ];
      rangeSel.innerHTML = '';
      rangeOptions.forEach(o => {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.label;
        rangeSel.appendChild(opt);
      });
      if (!rangeOptions.some(o => o.value === selectedRange)) selectedRange = 'all';
      rangeSel.value = selectedRange;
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
      gameSel.appendChild(allOpt);

      sortedGames.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g.id;
        opt.textContent = g.name;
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
    if (!dayKeysSet.size) return { longest: 0, current: 0 };
    const sorted = Array.from(dayKeysSet).sort();
    let longest = 1;
    let run = 1;

    for (let i = 1; i < sorted.length; i++) {
      const prev = parseDayKey(sorted[i - 1]);
      const curr = parseDayKey(sorted[i]);
      const diffDays = Math.round((curr - prev) / 86400000);
      if (diffDays === 1) {
        run++;
        if (run > longest) longest = run;
      } else if (diffDays > 1) {
        run = 1;
      }
    }

    // Current streak: must include today or yesterday
    const todayKey = localDayKey(Date.now());
    const yestKey = localDayKey(Date.now() - 86400000);
    let current = 0;
    let cursor = null;
    if (dayKeysSet.has(todayKey)) cursor = parseDayKey(todayKey);
    else if (dayKeysSet.has(yestKey)) cursor = parseDayKey(yestKey);

    while (cursor) {
      const k = localDayKey(cursor.getTime());
      if (dayKeysSet.has(k)) {
        current++;
        cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
      } else {
        break;
      }
    }

    return { longest, current };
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
    $('statsKpiStreakSub').textContent = (dict.stats_kpi_streak_sub || 'Mevcut seri: {cur} gün')
      .replace('{cur}', streaks.current);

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
          color: 'hsl(220, 14%, 42%)',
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
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="${strokeW}" />
        ${svgSlices}
      </svg>
      <div class="stats-donut-center" id="statsDonutCenter">
        <span class="stats-donut-center-val">${esc(fmtCompactHours(totalMs))}</span>
        <span class="stats-donut-center-lbl">${esc(dict.stats_donut_total || 'Toplam')}</span>
      </div>
    `;

    const centerEl = $('statsDonutCenter');
    const setCenter = (val, lbl, color) => {
      if (!centerEl) return;
      centerEl.innerHTML = `
        <span class="stats-donut-center-val" style="${color ? `color:${color}` : ''}">${esc(val)}</span>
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
    const resetCenter = () => setCenter(fmtCompactHours(totalMs), dict.stats_donut_total || 'Toplam', '');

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
    };

    // Bind slice interactions
    wrap.querySelectorAll('.stats-donut-slice').forEach(el => {
      const item = chartSlices.find(x => x.id === el.dataset.sliceId);
      if (!item) return;
      const pct = totalMs > 0 ? ((item.ms / totalMs) * 100).toFixed(1) : '0.0';
      if (item.clickable) el.style.cursor = 'pointer';
      el.addEventListener('mouseenter', (e) => {
        highlightId(item.id);
        setCenter(`${pct}%`, item.label, item.color);
        showChartTooltip(e, `
          <div class="sct-title" style="color:${esc(item.color)}">${esc(item.label)}</div>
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
        setCenter(`${pct.toFixed(1)}%`, item.label, item.color);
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
      if (selectedRange.startsWith('year:')) {
        const y = parseInt(selectedRange.slice(5), 10);
        for (let m = 0; m < 12; m++) {
          const key = `${y}-${String(m + 1).padStart(2, '0')}`;
          addBucket(key, monthNames[m], `${monthNames[m]} ${y}`);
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
      const endAnchor = Number.isFinite(bounds.endMs) ? Math.min(bounds.endMs, Date.now()) : Date.now();
      let endW = getWeekStart(endAnchor);
      let startW;
      if (selectedRange === '7d') {
        startW = new Date(endW.getTime() - 3 * 7 * 86400000);
      } else if (selectedRange === '30d' || selectedRange === 'this-month') {
        startW = new Date(endW.getTime() - 5 * 7 * 86400000);
      } else if (selectedRange.startsWith('year:')) {
        const y = parseInt(selectedRange.slice(5), 10);
        startW = getWeekStart(new Date(y, 0, 1).getTime());
        endW = getWeekStart(new Date(y, 11, 31).getTime());
      } else {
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
      let startD, endD;
      if (selectedRange === '7d') {
        endD = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        startD = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      } else if (selectedRange === '30d') {
        endD = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        startD = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
      } else if (selectedRange === 'this-month') {
        startD = new Date(now.getFullYear(), now.getMonth(), 1);
        endD = new Date(now.getFullYear(), now.getMonth(), now.getDate());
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
    const padR = 12;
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

    const labelStep = n > 18 ? Math.ceil(n / 8) : (n > 10 ? 2 : 1);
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
            ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${clampedH.toFixed(1)}" rx="${Math.min(5, barW / 2).toFixed(1)}" fill="url(#statsBarGrad)" class="stats-bar-rect" />`
            : `<rect x="${x.toFixed(1)}" y="${(padT + plotH - 2).toFixed(1)}" width="${barW.toFixed(1)}" height="2" rx="1" fill="rgba(255,255,255,0.06)" />`
          }
          ${(i % labelStep === 0 || i === n - 1)
            ? `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="stats-axis-text">${esc(b.label)}</text>`
            : ''
          }
        </g>
      `;
    });

    wrap.innerHTML = `
      <svg class="stats-bar-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="statsBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${esc(accent)}" stop-opacity="0.95" />
            <stop offset="100%" stop-color="${esc(accent)}" stop-opacity="0.28" />
          </linearGradient>
        </defs>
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

  // ── Main Render Function ──
  function renderStatsDashboard() {
    if (!statsOpen) return;
    hideChartTooltip();

    const dict = getDict();
    const allSessions = getAllNormalizedSessions();
    populateFilterSelects(allSessions);

    const bounds = getRangeBounds(selectedRange);
    const filtered = allSessions.filter(s => {
      if (s.start < bounds.startMs || s.start > bounds.endMs) return false;
      if (selectedGameFilter !== 'all' && s.gameId !== selectedGameFilter) return false;
      return true;
    });

    // Apply accent color on statsPage
    const statsPageEl = $('statsPage');
    if (statsPageEl) {
      statsPageEl.style.setProperty('--stats-accent', getActiveAccent());
    }

    // Subtitle
    const subEl = $('statsPageSub');
    if (subEl) {
      const uniqueGames = new Set(filtered.map(s => s.gameId)).size;
      const rangeSel = $('statsRangeSelect');
      const rangeText = rangeSel && rangeSel.options[rangeSel.selectedIndex]
        ? rangeSel.options[rangeSel.selectedIndex].textContent
        : '';
      subEl.textContent = `${rangeText} • ${uniqueGames} ${dict.stats_games_unit || 'oyun'} • ${filtered.length} ${dict.stats_sessions_unit || 'oturum'}`;
    }

    const emptyEl = $('statsEmptyState');
    const contentEl = $('statsContent');
    const emptyResetBtn = $('statsEmptyResetBtn');

    if (filtered.length === 0) {
      if (emptyEl) emptyEl.classList.remove('hidden');
      if (contentEl) contentEl.classList.add('hidden');
      const hasFilter = selectedRange !== 'all' || selectedGameFilter !== 'all';
      if (emptyResetBtn) emptyResetBtn.classList.toggle('hidden', !hasFilter);
      return;
    }

    if (emptyEl) emptyEl.classList.add('hidden');
    if (contentEl) contentEl.classList.remove('hidden');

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
  }

  // ── Navigation Open / Close ──
  function openStatsPage() {
    statsOpen = true;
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
  }

  function closeStatsPage() {
    if (!statsOpen) return;
    statsOpen = false;
    hideChartTooltip();
    $('statsPage')?.classList.add('hidden');
    $('statsNavBtn')?.classList.remove('active');
  }

  function bindStatsEvents() {
    $('statsNavBtn')?.addEventListener('click', () => {
      if (statsOpen && selectedId && typeof selectGame === 'function') {
        selectGame(selectedId);
      } else {
        openStatsPage();
      }
    });

    $('statsRangeSelect')?.addEventListener('change', (e) => {
      selectedRange = e.target.value;
      userPinnedGranularity = false;
      if (selectedRange.startsWith('year:')) {
        heatmapYear = parseInt(selectedRange.slice(5), 10);
      }
      renderStatsDashboard();
    });

    $('statsGameSelect')?.addEventListener('change', (e) => {
      selectedGameFilter = e.target.value;
      renderStatsDashboard();
    });

    const resetAllFilters = () => {
      selectedRange = 'all';
      selectedGameFilter = 'all';
      userPinnedGranularity = false;
      heatmapYear = new Date().getFullYear();
      renderStatsDashboard();
    };
    $('statsFilterResetBtn')?.addEventListener('click', resetAllFilters);
    $('statsEmptyResetBtn')?.addEventListener('click', resetAllFilters);
    $('statsDonutBackBtn')?.addEventListener('click', () => {
      selectedGameFilter = 'all';
      renderStatsDashboard();
    });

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

    $('mainContent')?.addEventListener('scroll', hideChartTooltip, { passive: true });
    window.addEventListener('blur', hideChartTooltip);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindStatsEvents);
  } else {
    bindStatsEvents();
  }

  window.openStatsPage = openStatsPage;
  window.closeStatsPage = closeStatsPage;
  window.isStatsPageOpen = () => statsOpen;
  window.refreshStatsPageIfOpen = () => {
    if (statsOpen) renderStatsDashboard();
  };
})();
