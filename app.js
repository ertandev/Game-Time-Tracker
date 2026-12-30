'use strict';

// ─── Controls Events ─────────────────────────────────────────────────────────
$('startBtn').addEventListener('click',()=>{ if(selectedId) startSession(selectedId); });
$('pauseBtn').addEventListener('click',()=>{
  if(!activeState) return;
  if(activeState.isPaused||activeState.isAutoPaused) resumeSession(); else pauseSession();
});
$('stopBtn').addEventListener('click',()=>{
  if(!activeState) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  showConfirm(dict.confirm_stop_session_title, dict.confirm_stop_session_text.replace('DURATION', fmtDur(activeState.runningMs)), stopSession);
});

$('clearSessionsBtn').addEventListener('click',()=>{
  const g=gameById(selectedId); if(!g) return;
  const target = sessionFilterTab;
  const sessionsToClear = g.sessions.filter(s => {
    if (target === 'overall') return true;
    if (target === null) return !s.dlcId;
    return s.dlcId === target;
  });
  if(!sessionsToClear.length) return;

  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  showConfirm(dict.confirm_clear_sessions_title, dict.confirm_clear_sessions_text.replace('COUNT', sessionsToClear.length),()=>{
    const undoSnap = snapshotGames();
    g.sessions = g.sessions.filter(s => {
      if (target === 'overall') return false;
      if (target === null) return !!s.dlcId;
      return s.dlcId !== target;
    });
    saveGames(); renderSessionList(); renderStats(); renderSidebar();
    showUndoToast(dict.toast_sessions_cleared, undoSnap);
  });
});

$('selectSessionsBtn').addEventListener('click', () => {
  if (!selectedId) return;
  isMultiSelectMode = true;
  selectedSessionIds.clear();
  
  const editBar = $('sessionsEditBar');
  const selectBtn = $('selectSessionsBtn');
  
  if (editBar) editBar.classList.add('open');
  if (selectBtn) selectBtn.classList.add('hidden');
  
  updateSelectCount();
  renderSessionList();
});

$('cancelSelectBtn').addEventListener('click', () => {
  isMultiSelectMode = false;
  selectedSessionIds.clear();
  
  const editBar = $('sessionsEditBar');
  if (editBar) editBar.classList.remove('open');
  
  const selectBtn = $('selectSessionsBtn');
  if (selectBtn) selectBtn.classList.remove('hidden');
  
  updateSelectCount();
  renderSessionList();
});

$('selectAllSessionsCheckbox').addEventListener('change', (e) => {
  const g = gameById(selectedId);
  if (!g) return;
  
  const { list: sessionsToRender } = getFilteredAndSortedSessions(g);
  
  if (e.target.checked) {
    sessionsToRender.forEach(s => selectedSessionIds.add(s.id));
  } else {
    sessionsToRender.forEach(s => selectedSessionIds.delete(s.id));
  }
  
  renderSessionList();
  updateSelectCount();
});

$('sessionSortSelect')?.addEventListener('change', (e) => {
  sessionSortMode = e.target.value || 'date-desc';
  renderSessionList();
});

$('sessionDateFilterSelect')?.addEventListener('change', (e) => {
  sessionDateFilter = e.target.value || 'all';
  renderSessionList();
});

$('sessionDurationFilterSelect')?.addEventListener('change', (e) => {
  sessionDurationFilter = e.target.value || 'all';
  renderSessionList();
});

$('sessionNotesOnlyBtn')?.addEventListener('click', () => {
  sessionNotesOnly = !sessionNotesOnly;
  renderSessionList();
});

$('sessionFilterResetBtn')?.addEventListener('click', () => {
  sessionSortMode = 'date-desc';
  sessionDateFilter = 'all';
  sessionDurationFilter = 'all';
  sessionNotesOnly = false;
  renderSessionList();
});

$('deleteSelectedSessionsBtn').addEventListener('click', () => {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (selectedSessionIds.size === 0) {
    toast(dict.toast_err_no_selected);
    return;
  }
  
  showConfirm(
    dict.confirm_delete_selected_title,
    dict.confirm_delete_selected_text.replace('COUNT', selectedSessionIds.size),
    () => {
      const g = gameById(selectedId);
      if (!g) return;
      
      const undoSnap = snapshotGames();
      g.sessions = g.sessions.filter(s => !selectedSessionIds.has(s.id));
      saveGames();
      
      isMultiSelectMode = false;
      selectedSessionIds.clear();
      
      const editBar = $('sessionsEditBar');
      if (editBar) editBar.classList.remove('open');
      
      const selectBtn = $('selectSessionsBtn');
      if (selectBtn) selectBtn.classList.remove('hidden');
      
      updateSelectCount();
      renderSessionList();
      renderStats();
      renderSidebar();
      showUndoToast(dict.toast_selected_deleted, undoSnap);
    }
  );
});

$('deleteGameBtn').addEventListener('click',()=>{
  const g=gameById(selectedId); if(!g) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  showConfirm(dict.confirm_delete_game_title, dict.confirm_delete_game_text.replace('NAME', g.name),()=>{
    if(activeGameId===selectedId) { stopSession(); }
    const undoSnap = snapshotGames();
    const deletedId = selectedId;
    games=games.filter(x=>x.id!==selectedId);
    saveGames(); selectedId=null;
    $('gamePage').classList.add('hidden');
    $('welcomeScreen').classList.remove('hidden');
    renderSidebar();
    window.appNavHistory?.prune();
    if (typeof syncOverlayStatus === 'function') syncOverlayStatus();
    if (typeof window.refreshOverlayPreviewGame === 'function') window.refreshOverlayPreviewGame();
    showUndoToast(dict.toast_game_deleted, undoSnap, { reselectId: deletedId });
  });
});

// ─── Add DLC Modal ────────────────────────────────────────────────────────────
let selectedDlcHltbData = null;
let userDeselectedDlcHltb = false;
let lastSearchedDlcQuery = '';
let addDlcSearchSeq = 0;
let addDlcHltbTimeout = null;

function setDlcHltbStatusSelected(text) {
  renderHltbStatusBadge($('newDlcHltbStatus'), text);
}

function toHltbMatchData(res) {
  return {
    id: res.game_id,
    name: res.game_name,
    main: res.comp_main,
    plus: res.comp_plus,
    completionist: res.comp_100,
    image: res.game_image,
    rating: res.review_score
  };
}

function isStrongDlcHltbMatch(query, res) {
  if (!res) return false;
  if (String(res.game_type || '').toLowerCase() === 'dlc') return true;
  const cleanQuery = String(query || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanName = String(res.game_name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!cleanQuery || !cleanName) return false;
  return cleanName.includes(cleanQuery) || cleanQuery.includes(cleanName);
}

function openAddDlcModal() {
  if (!selectedId || !gameById(selectedId)) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  clearTimeout(addDlcHltbTimeout);
  addDlcSearchSeq++;
  selectedDlcHltbData = null;
  userDeselectedDlcHltb = false;
  lastSearchedDlcQuery = '';

  $('newDlcName').value = '';
  $('newDlcHltbGroup').style.display = 'none';
  $('newDlcHltbResults').textContent = '';
  $('newDlcHltbStatus').textContent = '';
  $('newDlcHltbStatus').style.display = 'none';

  const searchBtn = $('newDlcHltbSearchBtn');
  const searchBtnText = $('newDlcHltbSearchBtnText');
  if (searchBtn) {
    searchBtn.disabled = false;
    searchBtn.style.display = isElectron ? 'inline-flex' : 'none';
  }
  if (searchBtnText) {
    searchBtnText.textContent = dict.hltb_button_search;
  }

  const modalBody = $('addDlcOverlay')?.querySelector('.modal-body');
  if (modalBody) modalBody.scrollTop = 0;

  $('addDlcOverlay').classList.add('open');
  setTimeout(() => $('newDlcName')?.focus(), 50);
}

function closeAddDlcModal() {
  clearTimeout(addDlcHltbTimeout);
  addDlcSearchSeq++;
  $('addDlcOverlay')?.classList.remove('open');
}

async function searchAddDlcHltb(query) {
  query = (query || '').trim();
  if (!query || !isElectron) {
    if (!selectedDlcHltbData) {
      $('newDlcHltbGroup').style.display = 'none';
      $('newDlcHltbResults').textContent = '';
    }
    return;
  }

  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  lastSearchedDlcQuery = query.toLowerCase();
  $('newDlcHltbGroup').style.display = 'block';

  const container = $('newDlcHltbResults');
  container.innerHTML = `<p class="scan-hint">${dict.hltb_searching}</p>`;

  const btn = $('newDlcHltbSearchBtn');
  const btnText = $('newDlcHltbSearchBtnText') || btn;
  if (btn) btn.disabled = true;
  if (btnText) btnText.textContent = dict.hltb_fetching;

  const currentSeq = ++addDlcSearchSeq;

  try {
    const results = await window.electronAPI.fetchHltbTime(query);
    if (currentSeq !== addDlcSearchSeq) return;

    if (btn) btn.disabled = false;
    if (btnText) btnText.textContent = dict.hltb_button_search;

    if (!results || results.length === 0) {
      container.innerHTML = `<p class="scan-hint">${dict.hltb_no_results}</p>`;
      return;
    }

    const currentMatchInResults = selectedDlcHltbData && results.find(r => String(r.game_id) === String(selectedDlcHltbData.id));
    if (!currentMatchInResults && !userDeselectedDlcHltb && isStrongDlcHltbMatch(query, results[0])) {
      selectedDlcHltbData = toHltbMatchData(results[0]);
      if (document.activeElement !== $('newDlcName')) {
        $('newDlcName').value = results[0].game_name;
      }
      setDlcHltbStatusSelected(dict.hltb_status_matched);
    } else if (currentMatchInResults) {
      setDlcHltbStatusSelected(dict.hltb_status_matched);
    }

    container.textContent = '';
    results.forEach(res => {
      const item = document.createElement('div');
      item.className = 'hltb-result-item';
      const isSelected = selectedDlcHltbData && String(selectedDlcHltbData.id) === String(res.game_id);
      if (isSelected) {
        item.classList.add('selected');
      }

      if (res.game_image) {
        const img = document.createElement('img');
        img.className = 'hltb-result-item-img';
        img.src = resolveHltbImage(res.game_image);
        if (typeof attachImageWithRetry === 'function') {
          attachImageWithRetry(img, () => {
            img.style.display = 'none';
          });
        }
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

      const resBtn = document.createElement('button');
      resBtn.type = 'button';
      resBtn.className = 'hltb-result-btn' + (isSelected ? ' is-selected' : '');
      if (isSelected) {
        resBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="12" height="12" style="stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;"><polyline points="20 6 9 17 4 12"></polyline></svg><span>${dict.selected || (settings.lang === 'tr' ? 'Seçildi' : 'Selected')}</span>`;
      } else {
        resBtn.innerHTML = `<span>${dict.select || (settings.lang === 'tr' ? 'Seç' : 'Select')}</span>`;
      }
      item.appendChild(resBtn);

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const isAlreadySelected = item.classList.contains('selected');

        container.querySelectorAll('.hltb-result-item').forEach(x => {
          x.classList.remove('selected');
          const otherBtn = x.querySelector('.hltb-result-btn');
          if (otherBtn) {
            otherBtn.classList.remove('is-selected');
            otherBtn.innerHTML = `<span>${dict.select || (settings.lang === 'tr' ? 'Seç' : 'Select')}</span>`;
          }
        });

        if (isAlreadySelected) {
          selectedDlcHltbData = null;
          userDeselectedDlcHltb = true;
          $('newDlcHltbStatus').textContent = '';
          $('newDlcHltbStatus').style.display = 'none';
        } else {
          userDeselectedDlcHltb = false;
          item.classList.add('selected');
          resBtn.classList.add('is-selected');
          resBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="12" height="12" style="stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;"><polyline points="20 6 9 17 4 12"></polyline></svg><span>${dict.selected || (settings.lang === 'tr' ? 'Seçildi' : 'Selected')}</span>`;
          selectedDlcHltbData = toHltbMatchData(res);
          $('newDlcName').value = res.game_name;
          setDlcHltbStatusSelected(dict.hltb_status_matched);
        }
      });

      container.appendChild(item);
    });
  } catch (err) {
    if (currentSeq !== addDlcSearchSeq) return;
    console.error('Failed to search HLTB in Add DLC modal:', err);
    if (btn) btn.disabled = false;
    if (btnText) btnText.textContent = dict.hltb_button_search;
    container.innerHTML = `<p class="scan-hint">${dict.toast_hltb_fetch_failed}</p>`;
  }
}

$('addDlcBtn').addEventListener('click', openAddDlcModal);
$('addDlcClose').addEventListener('click', closeAddDlcModal);
$('addDlcCancel').addEventListener('click', closeAddDlcModal);
$('addDlcOverlay').addEventListener('click', (e) => {
  if (e.target === $('addDlcOverlay')) closeAddDlcModal();
});

$('newDlcName').addEventListener('input', (e) => {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (e.isTrusted) {
    userDeselectedDlcHltb = false;
  }
  const val = $('newDlcName').value.trim();
  clearTimeout(addDlcHltbTimeout);

  if (!val) {
    addDlcSearchSeq++;
    lastSearchedDlcQuery = '';
    selectedDlcHltbData = null;
    const searchBtn = $('newDlcHltbSearchBtn');
    const searchBtnText = $('newDlcHltbSearchBtnText');
    if (searchBtn) searchBtn.disabled = false;
    if (searchBtnText) searchBtnText.textContent = dict.hltb_button_search;
    $('newDlcHltbStatus').textContent = '';
    $('newDlcHltbStatus').style.display = 'none';
    $('newDlcHltbGroup').style.display = 'none';
    $('newDlcHltbResults').textContent = '';
    return;
  }

  if (val.length >= 2 && isElectron) {
    addDlcHltbTimeout = setTimeout(() => {
      searchAddDlcHltb(val);
    }, 500);
  } else if (!selectedDlcHltbData) {
    $('newDlcHltbGroup').style.display = 'none';
    $('newDlcHltbResults').textContent = '';
  }
});

$('newDlcName').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    const val = $('newDlcName').value.trim();
    if (isElectron && val.length >= 2 && !selectedDlcHltbData && lastSearchedDlcQuery !== val.toLowerCase()) {
      clearTimeout(addDlcHltbTimeout);
      searchAddDlcHltb(val);
      return;
    }
    $('addDlcConfirm').click();
  }
});

$('newDlcHltbSearchBtn').addEventListener('click', () => {
  clearTimeout(addDlcHltbTimeout);
  searchAddDlcHltb($('newDlcName').value);
});

$('addDlcConfirm').addEventListener('click', async () => {
  if (!selectedId) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const name = $('newDlcName').value.trim();
  if (!name) {
    toast(dict.toast_err_dlc_name);
    return;
  }
  await addDlc(selectedId, name, selectedDlcHltbData?.image || null, selectedDlcHltbData || null);
  closeAddDlcModal();
  renderDlcSection();
  renderSessionList();
  toast(dict.toast_dlc_added.replace('NAME', name));
});

$('selectDlcsBtn').addEventListener('click', () => {
  if (!selectedId) return;
  
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (activeGameId === selectedId && activeState) {
    toast(settings.lang === 'tr' ? 'Oturum çalışırken DLC seçilemez/silinemez!' : 'Cannot select/delete DLCs during a running session!');
    return;
  }

  isDlcMultiSelectMode = true;
  selectedDlcIds.clear();
  
  const editBar = $('dlcsEditBar');
  const selectBtn = $('selectDlcsBtn');
  
  if (editBar) editBar.classList.add('open');
  if (selectBtn) selectBtn.classList.add('hidden');
  
  updateDlcSelectCount();
  renderDlcSection();
});

$('cancelDlcSelectBtn').addEventListener('click', () => {
  isDlcMultiSelectMode = false;
  selectedDlcIds.clear();
  
  const editBar = $('dlcsEditBar');
  if (editBar) editBar.classList.remove('open');
  
  const selectBtn = $('selectDlcsBtn');
  if (selectBtn) selectBtn.classList.remove('hidden');
  
  updateDlcSelectCount();
  renderDlcSection();
});

$('selectAllDlcsCheckbox').addEventListener('change', (e) => {
  const g = gameById(selectedId);
  if (!g) return;
  
  if (e.target.checked) {
    if (g.dlcs) {
      g.dlcs.forEach(d => selectedDlcIds.add(d.id));
    }
  } else {
    selectedDlcIds.clear();
  }
  
  renderDlcSection();
  updateDlcSelectCount();
});

$('deleteSelectedDlcsBtn').addEventListener('click', () => {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (selectedDlcIds.size === 0) {
    toast(dict.toast_err_no_dlc_selected);
    return;
  }
  
  if (activeGameId === selectedId && activeState) {
    toast(settings.lang === 'tr' ? 'Oturum çalışırken DLC silinemez!' : 'Cannot delete DLCs during a running session!');
    return;
  }

  showConfirm(
    dict.confirm_delete_selected_dlc_title,
    dict.confirm_delete_selected_dlc_text.replace('COUNT', selectedDlcIds.size),
    async () => {
      const undoSnap = snapshotGames();
      await deleteDlcs(selectedId, Array.from(selectedDlcIds));
      
      isDlcMultiSelectMode = false;
      selectedDlcIds.clear();
      
      const editBar = $('dlcsEditBar');
      if (editBar) editBar.classList.remove('open');
      
      const selectBtn = $('selectDlcsBtn');
      if (selectBtn) selectBtn.classList.remove('hidden');
      
      updateDlcSelectCount();
      renderDlcSection();
      renderSessionList();
      renderStats();
      renderSidebar();
      if (typeof syncOverlayStatus === 'function') syncOverlayStatus();
      if (typeof window.refreshOverlayPreviewGame === 'function') window.refreshOverlayPreviewGame();
      showUndoToast(dict.toast_selected_dlc_deleted, undoSnap);
    }
  );
});

// ─── Add Game Modal ───────────────────────────────────────────────────────────
let selectedHltbData = null;
let userDeselectedHltb = false;
let addGameSearchSeq = 0;
let addGameHltbTimeout = null;
let manualSelectedPath = null;
let manualSelectedIcon = null;
let isNameManuallyEdited = false;

function renderHltbStatusBadge(statusSpan, text) {
  if (!statusSpan) return;
  statusSpan.textContent = '';
  statusSpan.style.display = 'inline-flex';
  statusSpan.className = 'hltb-match-badge';
  
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '2.5');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.innerHTML = '<polyline points="20 6 9 17 4 12"></polyline>';
  
  const txtNode = document.createElement('span');
  txtNode.textContent = text;
  
  statusSpan.appendChild(icon);
  statusSpan.appendChild(txtNode);
}

function setHltbStatusSelected(text) {
  renderHltbStatusBadge($('newGameHltbStatus'), text);
}

async function searchAddGameHltb(query) {
  query = query.trim();
  if (!query || query.length < 2 || !isElectron) {
    $('newGameHltbGroup').style.display = 'none';
    $('newGameHltbResults').textContent = '';
    $('addGameConfirm').disabled = false;
    return;
  }

  $('newGameHltbGroup').style.display = 'block';
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  $('newGameHltbStatus').style.display = 'none';
  
  const container = $('newGameHltbResults');
  container.innerHTML = `<p class="scan-hint">${dict.hltb_searching}</p>`;
  $('addGameConfirm').disabled = true;

  const currentSeq = ++addGameSearchSeq;

  try {
    const results = await window.electronAPI.fetchHltbTime(query);
    if (currentSeq !== addGameSearchSeq) return;

    if (!results || results.length === 0) {
      $('newGameHltbStatus').style.display = 'none';
      container.innerHTML = `<p class="scan-hint">${dict.hltb_no_results}</p>`;
      $('addGameConfirm').disabled = false;
      return;
    }
    
    $('newGameHltbStatus').style.display = 'none';
    container.textContent = '';
    
    // Auto-select first candidate if no selection is active and user hasn't explicitly deselected
    const currentMatchInResults = selectedHltbData && results.find(r => r.game_id === selectedHltbData.id);
    if (!currentMatchInResults && !userDeselectedHltb && results.length > 0) {
      const autoSelectedRes = results[0];
      selectedHltbData = {
        id: autoSelectedRes.game_id,
        name: autoSelectedRes.game_name,
        main: autoSelectedRes.comp_main,
        plus: autoSelectedRes.comp_plus,
        completionist: autoSelectedRes.comp_100,
        image: autoSelectedRes.game_image,
        rating: autoSelectedRes.review_score
      };
      
      // NEVER overwrite the text field if the user is currently typing in it!
      if (document.activeElement !== $('newGameName')) {
        $('newGameName').value = autoSelectedRes.game_name;
      }
      
      setHltbStatusSelected(dict.hltb_status_matched);
    } else if (currentMatchInResults) {
      setHltbStatusSelected(dict.hltb_status_matched);
    }

    results.forEach(res => {
      const item = document.createElement('div');
      item.className = 'hltb-result-item';
      const isSelected = selectedHltbData && selectedHltbData.id === res.game_id;
      if (isSelected) {
        item.classList.add('selected');
      }
      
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
      if (isSelected) {
        btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="12" height="12" style="stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;"><polyline points="20 6 9 17 4 12"></polyline></svg><span>${dict.selected || (settings.lang === 'tr' ? 'Seçildi' : 'Selected')}</span>`;
      } else {
        btn.innerHTML = `<span>${dict.select || (settings.lang === 'tr' ? 'Seç' : 'Select')}</span>`;
      }
      item.appendChild(btn);
      
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        
        const isAlreadySelected = item.classList.contains('selected');
        
        container.querySelectorAll('.hltb-result-item').forEach(x => {
          x.classList.remove('selected');
          const otherBtn = x.querySelector('.hltb-result-btn');
          if (otherBtn) {
            otherBtn.classList.remove('is-selected');
            otherBtn.innerHTML = `<span>${dict.select || (settings.lang === 'tr' ? 'Seç' : 'Select')}</span>`;
          }
        });
        
        if (isAlreadySelected) {
          selectedHltbData = null;
          userDeselectedHltb = true;
          $('newGameHltbStatus').textContent = '';
          $('newGameHltbStatus').style.display = 'none';
        } else {
          userDeselectedHltb = false;
          item.classList.add('selected');
          btn.classList.add('is-selected');
          btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="12" height="12" style="stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;"><polyline points="20 6 9 17 4 12"></polyline></svg><span>${dict.selected || (settings.lang === 'tr' ? 'Seçildi' : 'Selected')}</span>`;
          selectedHltbData = {
            id: res.game_id,
            name: res.game_name,
            main: res.comp_main,
            plus: res.comp_plus,
            completionist: res.comp_100,
            image: res.game_image,
            rating: res.review_score
          };
          $('newGameName').value = res.game_name;
          setHltbStatusSelected(dict.hltb_status_matched);
        }
      });
      
      container.appendChild(item);
    });
    $('addGameConfirm').disabled = false;
  } catch (err) {
    if (currentSeq !== addGameSearchSeq) return;
    console.error('Failed to search HLTB in modal:', err);
    $('newGameHltbStatus').style.display = 'none';
    container.innerHTML = `<p class="scan-hint">${dict.toast_hltb_fetch_failed}</p>`;
    $('addGameConfirm').disabled = false;
  }
}

function openAddModal(e) {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  $('newGameName').value=''; $('newGameExe').value='';
  scanSelectedExe=null; scanSelectedName=null; scanSelectedPath=null;
  selectedHltbData = null;
  userDeselectedHltb = false;
  manualSelectedPath = null;
  manualSelectedIcon = null;
  isNameManuallyEdited = false;
  $('addGameConfirm').disabled = false;
  
  if ($('newGameHltbGroup')) $('newGameHltbGroup').style.display = 'none';
  if ($('newGameHltbResults')) $('newGameHltbResults').textContent = '';
  if ($('newGameHltbStatus')) {
    $('newGameHltbStatus').textContent = '';
    $('newGameHltbStatus').style.display = 'none';
  }

  const el = $('scanList');
  el.textContent = '';
  const p = document.createElement('p');
  p.className = 'scan-hint';
  p.dataset.i18n = 'scan_hint';
  p.textContent = dict.scan_hint;
  el.appendChild(p);
  
  if (e && e.shiftKey) {
    switchTab('scan');
  } else {
    switchTab('manual');
  }

  const modalBody = $('addGameOverlay').querySelector('.modal-body');
  if (modalBody) modalBody.scrollTop = 0;

  $('addGameOverlay').classList.add('open');
  setTimeout(()=>$('newGameName').focus(),50);
}
function closeAddModal() { $('addGameOverlay').classList.remove('open'); }

function openHltbModal() {
  const g = gameById(selectedId); if(!g) return;
  const activeDlc = g.activeDlcId ? g.dlcs?.find(d => d.id === g.activeDlcId) : null;
  $('hltbSearchInput').value = activeDlc ? activeDlc.name : g.name;
  $('hltbResultList').textContent = '';

  const modalBody = $('hltbOverlay').querySelector('.modal-body');
  if (modalBody) modalBody.scrollTop = 0;
  const resultList = $('hltbResultList');
  if (resultList) resultList.scrollTop = 0;

  $('hltbOverlay').classList.add('open');
  setTimeout(() => $('hltbSearchInput').focus(), 50);
}
function closeHltbModal() {
  $('hltbOverlay').classList.remove('open');
}
window.closeHltbModal = closeHltbModal;

let currentCalendarDate = new Date();
let selectedCalendarDate = new Date();
let selectedHour = 12;
let selectedMinute = 0;
let editingSessionId = null;

function populateCustomTimePicker() {
  const hourCol = $('timeHourColumn');
  const minCol = $('timeMinColumn');
  const periodCol = $('timePeriodColumn');
  if (!hourCol || !minCol) return;
  
  const is12h = (settings.lang === 'en');
  
  hourCol.innerHTML = '';
  minCol.innerHTML = '';
  if (periodCol) periodCol.innerHTML = '';
  
  if (is12h) {
    if (periodCol) periodCol.style.display = 'flex';
    
    const currentPeriod = selectedHour >= 12 ? 'PM' : 'AM';
    const currentDisplayHour = (selectedHour % 12) === 0 ? 12 : (selectedHour % 12);
    
    // Hours 01 to 12
    for (let h = 1; h <= 12; h++) {
      const cell = document.createElement('div');
      cell.className = 'time-cell' + (h === currentDisplayHour ? ' selected' : '');
      cell.textContent = String(h).padStart(2, '0');
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        if (currentPeriod === 'PM') {
          selectedHour = (h % 12) + 12;
        } else {
          selectedHour = (h % 12);
        }
        updateTimeInputVal();
        populateCustomTimePicker();
      });
      hourCol.appendChild(cell);
      if (h === currentDisplayHour) {
        setTimeout(() => cell.scrollIntoView({ block: 'center', behavior: 'auto' }), 50);
      }
    }
    
    // Minutes 00 to 59
    for (let m = 0; m < 60; m++) {
      const cell = document.createElement('div');
      cell.className = 'time-cell' + (m === selectedMinute ? ' selected' : '');
      cell.textContent = String(m).padStart(2, '0');
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedMinute = m;
        updateTimeInputVal();
        populateCustomTimePicker();
      });
      minCol.appendChild(cell);
      if (m === selectedMinute) {
        setTimeout(() => cell.scrollIntoView({ block: 'center', behavior: 'auto' }), 50);
      }
    }
    
    // Periods AM / PM
    if (periodCol) {
      ['AM', 'PM'].forEach(p => {
        const cell = document.createElement('div');
        cell.className = 'time-cell' + (p === currentPeriod ? ' selected' : '');
        cell.textContent = p;
        cell.style.padding = '10px 0';
        cell.addEventListener('click', (e) => {
          e.stopPropagation();
          if (p === 'AM' && selectedHour >= 12) {
            selectedHour -= 12;
          } else if (p === 'PM' && selectedHour < 12) {
            selectedHour += 12;
          }
          updateTimeInputVal();
          populateCustomTimePicker();
        });
        periodCol.appendChild(cell);
      });
    }
  } else {
    if (periodCol) periodCol.style.display = 'none';
    
    // 24-hour mode
    for (let h = 0; h < 24; h++) {
      const cell = document.createElement('div');
      cell.className = 'time-cell' + (h === selectedHour ? ' selected' : '');
      cell.textContent = String(h).padStart(2, '0');
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedHour = h;
        updateTimeInputVal();
        populateCustomTimePicker();
      });
      hourCol.appendChild(cell);
      if (h === selectedHour) {
        setTimeout(() => cell.scrollIntoView({ block: 'center', behavior: 'auto' }), 50);
      }
    }
    
    for (let m = 0; m < 60; m++) {
      const cell = document.createElement('div');
      cell.className = 'time-cell' + (m === selectedMinute ? ' selected' : '');
      cell.textContent = String(m).padStart(2, '0');
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedMinute = m;
        updateTimeInputVal();
        populateCustomTimePicker();
      });
      minCol.appendChild(cell);
      if (m === selectedMinute) {
        setTimeout(() => cell.scrollIntoView({ block: 'center', behavior: 'auto' }), 50);
      }
    }
  }
}

function updateTimeInputVal() {
  const input = $('newSessionTime');
  if (!input) return;
  const is12h = (settings.lang === 'en');
  if (is12h) {
    const period = selectedHour >= 12 ? 'PM' : 'AM';
    const displayHour = (selectedHour % 12) === 0 ? 12 : (selectedHour % 12);
    input.value = `${String(displayHour).padStart(2, '0')}:${String(selectedMinute).padStart(2, '0')} ${period}`;
    input.placeholder = "hh:mm AM/PM";
  } else {
    input.value = `${String(selectedHour).padStart(2, '0')}:${String(selectedMinute).padStart(2, '0')}`;
    input.placeholder = "HH:MM";
  }
}

function renderCustomCalendar() {
  const calMonthYear = $('calMonthYear');
  const calDays = $('calendarDays');
  const calWeekdays = document.querySelector('.calendar-weekdays');
  if (!calMonthYear || !calDays || !calWeekdays) return;

  const lang = settings.lang || 'tr';
  const trMonths = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const enMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const months = lang === 'tr' ? trMonths : enMonths;

  const trWeekdays = ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];
  const enWeekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const weekdays = lang === 'tr' ? trWeekdays : enWeekdays;

  calWeekdays.innerHTML = weekdays.map(day => `<span>${day}</span>`).join('');

  const year = currentCalendarDate.getFullYear();
  const month = currentCalendarDate.getMonth();

  calMonthYear.textContent = `${months[month]} ${year}`;
  calDays.innerHTML = '';

  const firstDay = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();

  for (let i = 0; i < firstDay; i++) {
    const emptyDiv = document.createElement('div');
    emptyDiv.className = 'calendar-day empty';
    calDays.appendChild(emptyDiv);
  }

  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  
  for (let day = 1; day <= totalDays; day++) {
    const dayDiv = document.createElement('div');
    dayDiv.className = 'calendar-day';
    dayDiv.textContent = day;

    if (day === today.getDate() && month === today.getMonth() && year === today.getFullYear()) {
      dayDiv.classList.add('today');
    }

    if (day === selectedCalendarDate.getDate() && month === selectedCalendarDate.getMonth() && year === selectedCalendarDate.getFullYear()) {
      dayDiv.classList.add('selected');
    }

    const thisDate = new Date(year, month, day);
    if (thisDate > todayMidnight) {
      dayDiv.classList.add('disabled');
    } else {
      dayDiv.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedCalendarDate = new Date(year, month, day);
        
        const selYear = selectedCalendarDate.getFullYear();
        const selMonth = String(selectedCalendarDate.getMonth() + 1).padStart(2, '0');
        const selDay = String(selectedCalendarDate.getDate()).padStart(2, '0');
        $('newSessionDate').value = `${selYear}-${selMonth}-${selDay}`;
        
        $('customCalendar').classList.remove('open');
        renderCustomCalendar();
      });
    }

    calDays.appendChild(dayDiv);
  }
}

function openAddSessionModal() {
  editingSessionId = null;
  const g = gameById(selectedId);
  if (!g) return;
  
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  
  const titleEl = $('sessionModalTitle');
  if (titleEl) {
    titleEl.dataset.i18n = 'add_session_modal_title';
    titleEl.textContent = dict.add_session_modal_title;
  }
  const confirmBtn = $('addSessionConfirm');
  if (confirmBtn) {
    confirmBtn.dataset.i18n = 'add';
    confirmBtn.textContent = dict.add;
  }
  
  // Set date to today (local YYYY-MM-DD)
  const today = new Date();
  selectedCalendarDate = today;
  currentCalendarDate = new Date(today);
  
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  $('newSessionDate').value = `${year}-${month}-${day}`;
  renderCustomCalendar();
  
  // Set current local time to Saat field
  selectedHour = today.getHours();
  selectedMinute = today.getMinutes();
  updateTimeInputVal();
  
  const picker = $('customTimePicker');
  if (picker) picker.classList.remove('open');
  
  // Reset fields
  $('newSessionHours').value = '';
  $('newSessionMinutes').value = '';
  $('newSessionSeconds').value = '';
  const noteEl = $('newSessionNote');
  if (noteEl) {
    noteEl.value = '';
    updateNoteCounter(noteEl, $('newSessionNoteCounter'));
  }
  const noteHintEl = $('newSessionNoteHint');
  if (noteHintEl) {
    noteHintEl.style.display = 'none';
    noteHintEl.textContent = '';
  }
  
  // Populate dynamic select options
  const targetSelect = $('newSessionTarget');
  targetSelect.innerHTML = '';
  
  const mainOpt = document.createElement('option');
  mainOpt.value = 'main';
  mainOpt.textContent = dict.dlc_main_game;
  targetSelect.appendChild(mainOpt);
  
  if (g.dlcs && g.dlcs.length) {
    g.dlcs.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.name;
      targetSelect.appendChild(opt);
    });
  }
  
  // Default selection
  if (sessionFilterTab && sessionFilterTab !== 'overall') {
    targetSelect.value = sessionFilterTab;
  } else {
    targetSelect.value = 'main';
  }
  
  $('addSessionOverlay').classList.add('open');
  if (typeof updateSessionTimelinePreview === 'function') updateSessionTimelinePreview();
  setTimeout(() => $('newSessionHours').focus(), 50);
}

function openEditSessionModal(session) {
  const g = gameById(selectedId);
  if (!g || !session) return;
  
  editingSessionId = session.id;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  
  const titleEl = $('sessionModalTitle');
  if (titleEl) {
    titleEl.dataset.i18n = 'edit_session_modal_title';
    titleEl.textContent = dict.edit_session_modal_title || (settings.lang === 'tr' ? 'Oturumu Düzenle' : 'Edit Session');
  }
  const confirmBtn = $('addSessionConfirm');
  if (confirmBtn) {
    confirmBtn.dataset.i18n = 'save';
    confirmBtn.textContent = dict.save;
  }
  
  // Parse session's start date
  const sDate = session.startTs ? new Date(session.startTs) : new Date();
  selectedCalendarDate = sDate;
  currentCalendarDate = new Date(sDate);
  
  const year = sDate.getFullYear();
  const month = String(sDate.getMonth() + 1).padStart(2, '0');
  const day = String(sDate.getDate()).padStart(2, '0');
  $('newSessionDate').value = `${year}-${month}-${day}`;
  renderCustomCalendar();
  
  // Parse session's start time
  selectedHour = sDate.getHours();
  selectedMinute = sDate.getMinutes();
  updateTimeInputVal();
  
  const picker = $('customTimePicker');
  if (picker) picker.classList.remove('open');
  
  // Parse duration
  const totalSecs = Math.floor((session.durationMs || 0) / 1000);
  const sHours = Math.floor(totalSecs / 3600);
  const sMins = Math.floor((totalSecs % 3600) / 60);
  const sSecs = totalSecs % 60;
  
  $('newSessionHours').value = sHours > 0 ? sHours : (sHours === 0 && sMins === 0 && sSecs === 0 ? '' : 0);
  $('newSessionMinutes').value = sMins;
  $('newSessionSeconds').value = sSecs;
  
  // Populate dynamic select options
  const targetSelect = $('newSessionTarget');
  targetSelect.innerHTML = '';
  
  const mainOpt = document.createElement('option');
  mainOpt.value = 'main';
  mainOpt.textContent = dict.dlc_main_game;
  targetSelect.appendChild(mainOpt);
  
  if (g.dlcs && g.dlcs.length) {
    g.dlcs.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.name;
      targetSelect.appendChild(opt);
    });
  }
  
  targetSelect.value = session.dlcId || 'main';
  const existingNotes = getSessionNotes(session);
  const noteEl = $('newSessionNote');
  const noteHintEl = $('newSessionNoteHint');
  if (noteEl) {
    noteEl.value = existingNotes.length === 1 ? existingNotes[0].text : '';
    updateNoteCounter(noteEl, $('newSessionNoteCounter'));
  }
  if (noteHintEl) {
    if (existingNotes.length > 1) {
      noteHintEl.textContent = (dict.session_note_existing_hint || 'COUNT mevcut not korunacak (ek not yazabilirsin)').replace('COUNT', existingNotes.length);
      noteHintEl.style.display = 'block';
    } else {
      noteHintEl.style.display = 'none';
      noteHintEl.textContent = '';
    }
  }
  
  $('addSessionOverlay').classList.add('open');
  if (typeof updateSessionTimelinePreview === 'function') updateSessionTimelinePreview();
  setTimeout(() => $('newSessionHours').focus(), 50);
}

window.openAddSessionModal = openAddSessionModal;
window.openEditSessionModal = openEditSessionModal;

function closeAddSessionModal() {
  editingSessionId = null;
  $('addSessionOverlay').classList.remove('open');
  const cal = $('customCalendar');
  if (cal) cal.classList.remove('open');
  const picker = $('customTimePicker');
  if (picker) picker.classList.remove('open');
}

// Global Stepper Repeat & Acceleration Logic
let stepperTimer = null;
let stepperDelay = 150;
const stepperMinDelay = 30;
let activeStepperInput = null;
let activeStepperBtn = null;

function stepValue(input, btn) {
  if (!input || !btn) return;
  const min = parseInt(input.getAttribute('min') || '0', 10);
  const max = parseInt(input.getAttribute('max') || '999', 10);
  let val = parseInt(input.value || '0', 10);
  
  if (btn.classList.contains('btn-plus')) {
    val = Math.min(max, val + 1);
  } else if (btn.classList.contains('btn-minus')) {
    val = Math.max(min, val - 1);
  }
  
  input.value = val;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function startStepperHold(input, btn) {
  stopStepperHold();
  
  activeStepperInput = input;
  activeStepperBtn = btn;
  stepperDelay = 150;
  
  stepValue(input, btn);
  
  stepperTimer = setTimeout(runHoldCycle, 400); // 400ms delay before repeat starts
}

function runHoldCycle() {
  if (!activeStepperInput || !activeStepperBtn) return;
  
  stepValue(activeStepperInput, activeStepperBtn);
  
  stepperDelay = Math.max(stepperMinDelay, stepperDelay - 20);
  stepperTimer = setTimeout(runHoldCycle, stepperDelay);
}

function stopStepperHold() {
  if (stepperTimer) {
    clearTimeout(stepperTimer);
    stepperTimer = null;
  }
  activeStepperInput = null;
  activeStepperBtn = null;
}

// Global Stepper mousehold registers
document.addEventListener('mousedown', (e) => {
  const btn = e.target.closest('.stepper-btn');
  if (!btn) return;
  
  const stepper = btn.closest('.stepper');
  if (!stepper) return;
  
  const input = stepper.querySelector('.stepper-input');
  if (!input) return;
  
  startStepperHold(input, btn);
});

document.addEventListener('mouseup', stopStepperHold);
document.addEventListener('mouseleave', stopStepperHold);

// Setup calendar listeners
$('calPrevMonth').addEventListener('click', (e) => {
  e.stopPropagation();
  currentCalendarDate.setMonth(currentCalendarDate.getMonth() - 1);
  renderCustomCalendar();
});

$('calNextMonth').addEventListener('click', (e) => {
  e.stopPropagation();
  currentCalendarDate.setMonth(currentCalendarDate.getMonth() + 1);
  renderCustomCalendar();
});

function updateSessionTimelinePreview() {
  const startEl = $('sessionTimelineStart');
  const endEl = $('sessionTimelineEnd');
  if (!startEl || !endEl) return;
  const timeVal = ($('newSessionTime')?.value || '').trim();
  const h = Math.max(0, parseInt($('newSessionHours')?.value || '0', 10) || 0);
  const m = Math.max(0, parseInt($('newSessionMinutes')?.value || '0', 10) || 0);
  const s = Math.max(0, parseInt($('newSessionSeconds')?.value || '0', 10) || 0);
  const mMatch = timeVal.match(/(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/i);
  if (!mMatch) {
    startEl.textContent = '--:--';
    endEl.textContent = '--:--';
    return;
  }
  let sh = parseInt(mMatch[1], 10);
  const sm = parseInt(mMatch[2], 10);
  const ap = (mMatch[3] || '').toUpperCase();
  if (ap === 'PM' && sh < 12) sh += 12;
  if (ap === 'AM' && sh === 12) sh = 0;
  const startTotalMin = sh * 60 + sm;
  const durMin = h * 60 + m + Math.round(s / 60);
  const endTotalMin = (startTotalMin + durMin) % 1440;
  const fmt = (mins) => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  startEl.textContent = fmt(startTotalMin);
  endEl.textContent = fmt(endTotalMin);
}

['newSessionHours', 'newSessionMinutes', 'newSessionSeconds', 'newSessionTime'].forEach((id) => {
  $(id)?.addEventListener('input', updateSessionTimelinePreview);
  $(id)?.addEventListener('change', updateSessionTimelinePreview);
});
$('customTimePicker')?.addEventListener('click', () => setTimeout(updateSessionTimelinePreview, 0));
$('addSessionOverlay')?.addEventListener('click', (e) => {
  if (e.target.closest('.stepper-btn')) setTimeout(updateSessionTimelinePreview, 0);
});

$('newSessionDate').addEventListener('click', (e) => {
  e.stopPropagation();
  const picker = $('customTimePicker');
  if (picker) picker.classList.remove('open');
  
  $('customCalendar').classList.toggle('open');
  currentCalendarDate = new Date(selectedCalendarDate);
  renderCustomCalendar();
});

$('newSessionTime').addEventListener('click', (e) => {
  e.stopPropagation();
  const cal = $('customCalendar');
  if (cal) cal.classList.remove('open');
  
  $('customTimePicker').classList.toggle('open');
  populateCustomTimePicker();
});

// Update calendar search input handler for manual typing
$('newSessionDate').addEventListener('input', (e) => {
  const val = e.target.value.trim();
  const match = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    const day = parseInt(match[3], 10);
    
    const d = new Date(year, month, day);
    if (d.getFullYear() === year && d.getMonth() === month && d.getDate() === day) {
      const today = new Date();
      const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      if (d <= todayMidnight) {
        selectedCalendarDate = d;
        currentCalendarDate = new Date(d);
        renderCustomCalendar();
      }
    }
  }
});

document.addEventListener('click', (e) => {
  const cal = $('customCalendar');
  const dInput = $('newSessionDate');
  if (cal && cal.classList.contains('open') && !cal.contains(e.target) && e.target !== dInput) {
    cal.classList.remove('open');
  }
  
  const picker = $('customTimePicker');
  const tInput = $('newSessionTime');
  if (picker && picker.classList.contains('open') && !picker.contains(e.target) && e.target !== tInput) {
    picker.classList.remove('open');
  }
});

$('addSessionBtn').addEventListener('click', openAddSessionModal);
$('addSessionClose').addEventListener('click', closeAddSessionModal);
$('addSessionCancel').addEventListener('click', closeAddSessionModal);
$('addSessionConfirm').addEventListener('click', async () => {
  const g = gameById(selectedId);
  if (!g) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  
  const dateVal = $('newSessionDate').value.trim();
  const dateMatch = dateVal.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) {
    toast(settings.lang === 'tr' ? "⚠️ Geçersiz tarih formatı (YYYY-MM-DD olmalı)" : "⚠️ Invalid date format (must be YYYY-MM-DD)");
    return;
  }
  
  const year = parseInt(dateMatch[1], 10);
  const month = parseInt(dateMatch[2], 10) - 1;
  const day = parseInt(dateMatch[3], 10);
  
  const checkDate = new Date(year, month, day);
  if (checkDate.getFullYear() !== year || checkDate.getMonth() !== month || checkDate.getDate() !== day) {
    toast(settings.lang === 'tr' ? "⚠️ Lütfen geçerli bir tarih seçin" : "⚠️ Please select a valid date");
    return;
  }
  
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (checkDate > todayMidnight) {
    toast(settings.lang === 'tr' ? "⚠️ Gelecek bir tarih seçemezsiniz" : "⚠️ You cannot select a future date");
    return;
  }
  
  const timeVal = $('newSessionTime').value.trim();
  let hour = selectedHour;
  let minute = selectedMinute;
  
  const time12Match = timeVal.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  const time24Match = timeVal.match(/^(\d{1,2}):(\d{2})$/);
  if (time12Match) {
    let h = parseInt(time12Match[1], 10);
    const m = parseInt(time12Match[2], 10);
    const p = time12Match[3].toUpperCase();
    if (p === 'PM' && h < 12) h += 12;
    if (p === 'AM' && h === 12) h = 0;
    hour = h;
    minute = m;
  } else if (time24Match) {
    hour = parseInt(time24Match[1], 10);
    minute = parseInt(time24Match[2], 10);
  }
  
  const startD = new Date(year, month, day, hour, minute, 0);
  if (startD > today) {
    toast(settings.lang === 'tr' ? "⚠️ Gelecek bir tarih/saat seçemezsiniz" : "⚠️ You cannot select a future date/time");
    return;
  }
  
  const hours = parseInt($('newSessionHours').value || '0', 10);
  const mins = parseInt($('newSessionMinutes').value || '0', 10);
  const secs = parseInt($('newSessionSeconds').value || '0', 10);
  
  if (isNaN(hours) || isNaN(mins) || isNaN(secs) || hours < 0 || mins < 0 || secs < 0 || (hours === 0 && mins === 0 && secs === 0)) {
    toast(dict.toast_err_session_duration);
    return;
  }
  
  if (mins >= 60) {
    toast(settings.lang === 'tr' ? "⚠️ Dakika 60'tan küçük olmalıdır" : "⚠️ Minutes must be less than 60");
    return;
  }
  if (secs >= 60) {
    toast(settings.lang === 'tr' ? "⚠️ Saniye 60'tan küçük olmalıdır" : "⚠️ Seconds must be less than 60");
    return;
  }
  
  const durationMs = (((hours * 60) + mins) * 60 + secs) * 1000;
  
  const startTs = startD.toISOString();
  const endTs = new Date(startD.getTime() + durationMs).toISOString();
  const dateKey = toLocalDateKey(startD);
  
  const targetVal = $('newSessionTarget').value;
  const dlcId = targetVal === 'main' ? null : targetVal;
  const noteVal = $('newSessionNote') ? $('newSessionNote').value : '';
  
  if (editingSessionId) {
    const s = g.sessions.find(x => x.id === editingSessionId);
    if (s) {
      s.startTs = startTs;
      s.endTs = endTs;
      s.durationMs = durationMs;
      s.dateKey = dateKey;
      s.dlcId = dlcId;
      const existingNotes = getSessionNotes(s);
      if (existingNotes.length > 1) {
        if (normalizeSessionNote(noteVal)) {
          addSessionNoteToObject(s, noteVal);
        }
      } else {
        applySessionNote(s, noteVal);
      }
    }
    g.sessions.sort((a, b) => new Date(b.startTs) - new Date(a.startTs));
    await saveGames();
    renderSessionList();
    renderStats();
    renderSidebar();
    toast(dict.toast_session_updated || (settings.lang === 'tr' ? '✅ Oturum başarıyla güncellendi!' : '✅ Session updated successfully!'));
    closeAddSessionModal();
  } else {
    const newSession = {
      id: genId(),
      startTs: startTs,
      endTs: endTs,
      durationMs: durationMs,
      dateKey: dateKey,
      dlcId: dlcId
    };
    applySessionNote(newSession, noteVal);
    g.sessions.unshift(newSession);
    g.sessions.sort((a, b) => new Date(b.startTs) - new Date(a.startTs));
    await saveGames();
    renderSessionList();
    renderStats();
    renderSidebar();
    toast(dict.toast_manual_session_added);
    closeAddSessionModal();
  }
});

$('addGameBtn').addEventListener('click', e => openAddModal(e));
$('welcomeAddBtn').addEventListener('click', e => openAddModal(e));
$('welcomeIcon').addEventListener('click', e => openAddModal(e));
$('addGameClose').addEventListener('click',closeAddModal);
$('addGameCancel').addEventListener('click',closeAddModal);


$('newGameName').addEventListener('input', (e) => {
  if (e.isTrusted) {
    isNameManuallyEdited = $('newGameName').value.trim() !== '';
    userDeselectedHltb = false;
  }
  const nameVal = $('newGameName').value.trim();
  clearTimeout(addGameHltbTimeout);
  
  if (nameVal && nameVal.length >= 2) {
    $('addGameConfirm').disabled = true;
    addGameHltbTimeout = setTimeout(() => {
      searchAddGameHltb(nameVal);
    }, 600);
  } else {
    $('addGameConfirm').disabled = false;
    $('newGameHltbGroup').style.display = 'none';
    $('newGameHltbResults').textContent = '';
  }
});

$('newGameExe').addEventListener('input', () => {
  if (isNameManuallyEdited) return;
  const exeVal = $('newGameExe').value.trim();
  if (exeVal) {
    $('newGameName').value = formatProcessName(exeVal);
    $('newGameName').dispatchEvent(new Event('input'));
  } else {
    $('newGameName').value = '';
    $('newGameName').dispatchEvent(new Event('input'));
  }
});

$('newGameExeBrowseBtn').addEventListener('click', async () => {
  if (!isElectron) return;
  const filePath = await window.electronAPI.selectExePath();
  if (filePath) {
    manualSelectedPath = filePath;
    const exeName = filePath.split(/[\\/]/).pop();
    $('newGameExe').value = exeName;
    
    // Auto-extract name
    const extractedName = formatProcessName(exeName);
    $('newGameName').value = extractedName;
    
    // Trigger input event to update HLTB search
    $('newGameName').dispatchEvent(new Event('input'));
    
    // Fetch file icon
    try {
      const iconDataUrl = await window.electronAPI.getFileIcon(filePath);
      if (iconDataUrl) {
        manualSelectedIcon = iconDataUrl;
      }
    } catch (e) {
      console.error('Failed to get icon for browse EXE:', e);
    }
  }
});

function switchTab(tab) {
  addTabActive=tab;
  document.querySelectorAll('#addGameOverlay .tab').forEach(t=>t.classList.toggle('active',t.dataset.tab===tab));
  $('paneManual').classList.toggle('hidden',tab!=='manual');
  $('paneScan').classList.toggle('hidden',tab!=='scan');
  
  // Auto trigger process scan if entering the 'scan' tab
  if (tab === 'scan') {
    setTimeout(() => {
      $('scanBtn').click();
    }, 50);
  }
}
document.querySelectorAll('#addGameOverlay .tab').forEach(t=>t.addEventListener('click',()=>switchTab(t.dataset.tab)));

$('addGameConfirm').addEventListener('click', async()=>{
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  let name=$('newGameName').value.trim();
  if(!name) { toast(dict.toast_err_game_name); return; }

  // Auto-match fallback if user didn't manually pick or search didn't finish
  if (!selectedHltbData && !userDeselectedHltb && isElectron) {
    try {
      const fallbackResults = await window.electronAPI.fetchHltbTime(name);
      if (fallbackResults && fallbackResults.length > 0) {
        const top = fallbackResults[0];
        selectedHltbData = {
          id: top.game_id,
          name: top.game_name,
          main: top.comp_main,
          plus: top.comp_plus,
          completionist: top.comp_100,
          image: top.game_image,
          rating: top.review_score
        };
        name = top.game_name;
      }
    } catch (err) {
      console.warn('Fallback HLTB match error in confirm:', err);
    }
  } else if (selectedHltbData && selectedHltbData.name) {
    const hasCustomNotes = /[([{\-/]/.test(name) && !/[([{\-/]/.test(selectedHltbData.name);
    if (!hasCustomNotes) {
      name = selectedHltbData.name;
    }
  }

  let exe='';
  let iconDataUrl = null;
  let finalPath = '';
  if(addTabActive==='manual') {
    exe=$('newGameExe').value.trim();
    if(exe&&!exe.toLowerCase().endsWith('.exe')) exe+='.exe';
    finalPath = manualSelectedPath || '';
    iconDataUrl = manualSelectedIcon || null;
  } else {
    exe=scanSelectedExe||'';
    if(!scanSelectedExe&&!$('newGameName').value.trim()) { toast(dict.toast_err_select_list); return; }
    if(isElectron && scanSelectedPath) {
      iconDataUrl = await window.electronAPI.getFileIcon(scanSelectedPath);
    }
    finalPath = scanSelectedPath || '';
  }
  
  const idx=games.length;
  const gameId = genId();
  const g={ 
    id: gameId, 
    name, 
    exe: exe.toLowerCase(), 
    path: finalPath, 
    color: gameColor(idx), 
    sessions: [], 
    icon: iconDataUrl,
    hltbData: selectedHltbData || null
  };

  games.push(g); 
  await saveGames();
  closeAddModal(); 
  renderSidebar();
  selectGame(g.id);
  toast(dict.toast_game_added.replace('NAME', name));
  syncGameCoverColor(g.id);

  if (selectedHltbData && isElectron) {
    window.electronAPI.fetchHltbDlcs(selectedHltbData.id).then(async (dlcList) => {
      if (dlcList && dlcList.length > 0) {
        const game = gameById(gameId);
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
                createdTs: new Date().toISOString()
              });
              changedCount++;
            } else if (!existing.image && dlcImage) {
              existing.image = dlcImage;
              changedCount++;
            }
          });
          if (changedCount > 0) {
            await saveGames();
            if (selectedId === gameId) {
              renderDlcSection();
            }
          }
        }
      }
    }).catch(de => {
      console.error('Failed to auto fetch DLCs in background:', de);
    });
  }
});

// ─── Scan ─────────────────────────────────────────────────────────────────────
$('scanBtn').addEventListener('click', async()=>{
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if(!isElectron) {
    const el = $('scanList');
    el.textContent = '';
    const p = document.createElement('p');
    p.className = 'scan-hint';
    p.dataset.i18n = 'scan_electron_required';
    p.textContent = dict.scan_electron_required;
    el.appendChild(p);
    return;
  }
  const btn=$('scanBtn');
  btn.classList.add('loading'); btn.textContent=dict.scan_btn_loading;
  try {
    const procs = await window.electronAPI.scanProcesses();
    btn.classList.remove('loading');
    btn.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M3 7V5a2 2 0 0 1 2-2h2"></path><path d="M17 3h2a2 2 0 0 1 2 2v2"></path><path d="M21 17v2a2 2 0 0 1-2 2h-2"></path><path d="M7 21H5a2 2 0 0 1-2-2v-2"></path><line x1="7" y1="12" x2="17" y2="12"></line></svg> ${dict.scan_btn_again}`;
    if(!procs.length) {
      const el = $('scanList');
      el.textContent = '';
      const p = document.createElement('p');
      p.className = 'scan-hint';
      p.dataset.i18n = 'scan_no_procs';
      p.textContent = dict.scan_no_procs;
      el.appendChild(p);
      return;
    }
    renderScanList(procs);
  } catch(e) {
    btn.classList.remove('loading');
    btn.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M3 7V5a2 2 0 0 1 2-2h2"></path><path d="M17 3h2a2 2 0 0 1 2 2v2"></path><path d="M21 17v2a2 2 0 0 1-2 2h-2"></path><path d="M7 21H5a2 2 0 0 1-2-2v-2"></path><line x1="7" y1="12" x2="17" y2="12"></line></svg> ${dict.scan_btn_again}`;
    const el = $('scanList');
    el.textContent = '';
    const p = document.createElement('p');
    p.className = 'scan-hint';
    p.dataset.i18n = 'scan_error';
    p.textContent = dict.scan_error;
    el.appendChild(p);
  }
});

// ─── Confirm Modal ────────────────────────────────────────────────────────────
let confirmCb = null;

const DIALOG_ICONS = {
  update: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
    <polyline points="7 10 12 15 17 10"></polyline>
    <line x1="12" y1="15" x2="12" y2="3"></line>
  </svg>`,
  danger: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 6h18"></path>
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
    <line x1="10" y1="11" x2="10" y2="17"></line>
    <line x1="14" y1="11" x2="14" y2="17"></line>
  </svg>`,
  warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
    <line x1="12" y1="9" x2="12" y2="13"></line>
    <line x1="12" y1="17" x2="12.01" y2="17"></line>
  </svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="10"></circle>
    <line x1="12" y1="16" x2="12" y2="12"></line>
    <line x1="12" y1="8" x2="12.01" y2="8"></line>
  </svg>`
};

function showConfirm(title, text, cb, options) {
  const modalBox = $('confirmModalBox');
  const iconEl = $('confirmIcon');
  const titleEl = $('confirmTitle');
  const textEl = $('confirmText');
  const okBtn = $('confirmOk');
  const cancelBtn = $('confirmCancel');
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;

  titleEl.textContent = title;
  textEl.textContent = text;
  confirmCb = cb;

  // Determine dialog type
  let type = 'warning';
  if (typeof options === 'string') {
    type = options;
  } else if (options && options.type) {
    type = options.type;
  } else {
    // Intelligent auto-detection based on title & text
    const combined = `${title} ${text}`.toLowerCase();
    if (combined.includes('güncelle') || combined.includes('update') || combined.includes('restart') || combined.includes('yeniden başlat')) {
      type = 'update';
    } else if (combined.includes('sil') || combined.includes('delete') || combined.includes('kaldır') || combined.includes('unlink') || combined.includes('clear') || combined.includes('temizle') || combined.includes('sıfırla') || combined.includes('reset')) {
      type = 'danger';
    } else if (combined.includes('bitir') || combined.includes('durdur') || combined.includes('stop') || combined.includes('end')) {
      type = 'warning';
    }
  }

  if (modalBox) {
    modalBox.classList.remove('dialog-type-update', 'dialog-type-danger', 'dialog-type-warning', 'dialog-type-info');
    modalBox.classList.add(`dialog-type-${type}`);
  }

  if (iconEl) {
    iconEl.innerHTML = (options && options.icon) || DIALOG_ICONS[type] || DIALOG_ICONS.warning;
  }

  if (options && options.confirmText) {
    okBtn.textContent = options.confirmText;
  } else if (type === 'update') {
    okBtn.textContent = settings.lang === 'en' ? 'Restart Now' : 'Yeniden Başlat';
  } else {
    okBtn.textContent = dict.yes;
  }

  if (options && options.cancelText) {
    cancelBtn.textContent = options.cancelText;
  } else if (type === 'update') {
    cancelBtn.textContent = settings.lang === 'en' ? 'Later' : 'Daha Sonra';
  } else {
    cancelBtn.textContent = dict.cancel;
  }

  $('confirmOverlay').classList.add('open');
}

$('confirmOk').addEventListener('click', () => {
  if (confirmCb) confirmCb();
  $('confirmOverlay').classList.remove('open');
  confirmCb = null;
});

$('confirmCancel').addEventListener('click', () => {
  $('confirmOverlay').classList.remove('open');
  confirmCb = null;
});

// Dismiss on backdrop click
$('confirmOverlay').addEventListener('click', (e) => {
  if (e.target === $('confirmOverlay')) {
    $('confirmOverlay').classList.remove('open');
    confirmCb = null;
  }
});
$('promptOverlay').addEventListener('click', (e) => {
  if (e.target === $('promptOverlay')) {
    $('promptOverlay').classList.remove('open');
    promptCb = null;
  }
});

// Dismiss on Escape key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (window.isRecordingOverlayHotkey?.()) {
      return;
    }
    if ($('confirmOverlay')?.classList.contains('open')) {
      $('confirmOverlay').classList.remove('open');
      confirmCb = null;
    } else if ($('colorPickerOverlay')?.classList.contains('open')) {
      window.cancelColorPickerModal?.();
    } else if ($('sessionNoteOverlay')?.classList.contains('open')) {
      closeSessionNoteModal();
    } else if ($('addDlcOverlay')?.classList.contains('open')) {
      closeAddDlcModal();
    } else if ($('promptOverlay')?.classList.contains('open')) {
      $('promptOverlay').classList.remove('open');
      promptCb = null;
    } else if ($('settingsOverlay')?.classList.contains('open')) {
      window.closeSettingsModal?.(false);
    } else if (undoEntry) {
      dismissUndo();
    }
  }
});

// ─── Quick Session Note Modal ─────────────────────────────────────────────────
let editingNoteSessionId = null;
let editingNoteItemId = null;

function updateNoteCounter(textareaEl, counterEl) {
  if (!textareaEl || !counterEl) return;
  const maxLen = typeof MAX_SESSION_NOTE_LENGTH === 'number' ? MAX_SESSION_NOTE_LENGTH : 300;
  counterEl.textContent = `${textareaEl.value.length} / ${maxLen}`;
}

function getCurrentNoteSession() {
  if (!selectedId || !editingNoteSessionId) return null;
  const g = gameById(selectedId);
  return g?.sessions?.find(x => x.id === editingNoteSessionId) || null;
}

function syncSessionNoteModalMode() {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const session = getCurrentNoteSession();
  const notes = getSessionNotes(session);
  const labelEl = $('sessionNoteInputLabel');
  const saveBtn = $('sessionNoteSave');
  const cancelBtn = $('sessionNoteCancel');
  const clearBtn = $('sessionNoteClear');

  if (editingNoteItemId) {
    if (labelEl) {
      labelEl.dataset.i18n = 'session_note_edit_label';
      labelEl.textContent = dict.session_note_edit_label;
    }
    if (saveBtn) {
      saveBtn.dataset.i18n = 'save';
      saveBtn.textContent = dict.save;
    }
    if (cancelBtn) {
      cancelBtn.dataset.i18n = 'cancel';
      cancelBtn.textContent = dict.cancel;
    }
    if (clearBtn) clearBtn.style.display = 'none';
  } else {
    if (labelEl) {
      labelEl.dataset.i18n = 'session_note_add_label';
      labelEl.textContent = dict.session_note_add_label;
    }
    if (saveBtn) {
      saveBtn.dataset.i18n = 'session_note_add_btn';
      saveBtn.textContent = dict.session_note_add_btn;
    }
    if (cancelBtn) {
      cancelBtn.dataset.i18n = 'session_note_close_btn';
      cancelBtn.textContent = dict.session_note_close_btn;
    }
    if (clearBtn) {
      clearBtn.style.display = notes.length > 0 ? 'inline-flex' : 'none';
    }
  }
}

function renderSessionNotesModalList() {
  const listEl = $('sessionNotesModalList');
  if (!listEl) return;
  listEl.textContent = '';

  const session = getCurrentNoteSession();
  const notes = getSessionNotes(session);
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;

  notes.forEach(noteItem => {
    const card = document.createElement('div');
    card.className = 'session-note-card' + (editingNoteItemId === noteItem.id ? ' is-editing' : '');

    const textEl = document.createElement('div');
    textEl.className = 'session-note-card-text';
    textEl.textContent = noteItem.text;
    textEl.addEventListener('click', () => startEditingNoteItem(noteItem));

    const actions = document.createElement('div');
    actions.className = 'session-note-card-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'session-note-card-btn btn-edit';
    editBtn.title = dict.session_note_edit_label;
    editBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4z"></path></svg>`;
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      startEditingNoteItem(noteItem);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'session-note-card-btn btn-del';
    delBtn.title = settings.lang === 'tr' ? 'Sil' : 'Delete';
    delBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3,6 5,6 21,6"/><path d="M19,6l-1,14H6L5,6"/><path d="M10,11v6"/><path d="M14,11v6"/></svg>`;
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!selectedId || !editingNoteSessionId) return;
      const undoSnap = snapshotGames();
      await deleteSessionNote(selectedId, editingNoteSessionId, noteItem.id);
      if (editingNoteItemId === noteItem.id) {
        editingNoteItemId = null;
        const input = $('sessionNoteInput');
        if (input) {
          input.value = '';
          updateNoteCounter(input, $('sessionNoteCounter'));
        }
      }
      renderSessionNotesModalList();
      syncSessionNoteModalMode();
      renderSessionList();
      showUndoToast(dict.toast_session_note_cleared, undoSnap);
    });

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);
    card.appendChild(textEl);
    card.appendChild(actions);
    listEl.appendChild(card);
  });
}

function startEditingNoteItem(noteItem) {
  editingNoteItemId = noteItem.id;
  const input = $('sessionNoteInput');
  if (input) {
    input.value = noteItem.text;
    updateNoteCounter(input, $('sessionNoteCounter'));
    input.focus();
    const len = input.value.length;
    input.setSelectionRange(len, len);
  }
  renderSessionNotesModalList();
  syncSessionNoteModalMode();
}

function openSessionNoteModal(session, focusNoteId = null) {
  if (!session || !selectedId) return;
  editingNoteSessionId = session.id;
  const notes = getSessionNotes(session);
  const targetNote = focusNoteId ? notes.find(n => n.id === focusNoteId) : null;
  editingNoteItemId = targetNote ? targetNote.id : null;

  const input = $('sessionNoteInput');
  if (input) {
    input.value = targetNote ? targetNote.text : '';
    updateNoteCounter(input, $('sessionNoteCounter'));
  }

  renderSessionNotesModalList();
  syncSessionNoteModalMode();
  $('sessionNoteOverlay')?.classList.add('open');
  setTimeout(() => {
    if (input) {
      input.focus();
      const len = input.value.length;
      input.setSelectionRange(len, len);
    }
  }, 80);
}

function closeSessionNoteModal() {
  editingNoteSessionId = null;
  editingNoteItemId = null;
  $('sessionNoteOverlay')?.classList.remove('open');
}

window.openSessionNoteModal = openSessionNoteModal;

$('newSessionNote')?.addEventListener('input', () => {
  updateNoteCounter($('newSessionNote'), $('newSessionNoteCounter'));
});

$('newSessionNote')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    $('addSessionConfirm')?.click();
  }
});

$('sessionNoteInput')?.addEventListener('input', () => {
  updateNoteCounter($('sessionNoteInput'), $('sessionNoteCounter'));
});

$('sessionNoteInput')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    $('sessionNoteSave')?.click();
  }
});

$('sessionNoteSave')?.addEventListener('click', async () => {
  if (!editingNoteSessionId || !selectedId) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const input = $('sessionNoteInput');
  const rawVal = input?.value || '';
  const cleaned = normalizeSessionNote(rawVal);

  if (editingNoteItemId) {
    const undoSnap = cleaned ? null : snapshotGames();
    await editSessionNote(selectedId, editingNoteSessionId, editingNoteItemId, rawVal);
    editingNoteItemId = null;
    if (input) {
      input.value = '';
      updateNoteCounter(input, $('sessionNoteCounter'));
    }
    renderSessionNotesModalList();
    syncSessionNoteModalMode();
    renderSessionList();
    if (cleaned) toast(dict.toast_session_note_saved);
    else showUndoToast(dict.toast_session_note_cleared, undoSnap);
  } else {
    if (!cleaned) {
      input?.focus();
      return;
    }
    await addSessionNote(selectedId, editingNoteSessionId, cleaned);
    if (input) {
      input.value = '';
      updateNoteCounter(input, $('sessionNoteCounter'));
      input.focus();
    }
    renderSessionNotesModalList();
    syncSessionNoteModalMode();
    renderSessionList();
    toast(dict.toast_session_note_added);
  }
});

$('sessionNoteClear')?.addEventListener('click', async () => {
  if (!editingNoteSessionId || !selectedId) return;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const undoSnap = snapshotGames();
  await clearSessionNotes(selectedId, editingNoteSessionId);
  editingNoteItemId = null;
  const input = $('sessionNoteInput');
  if (input) {
    input.value = '';
    updateNoteCounter(input, $('sessionNoteCounter'));
  }
  renderSessionNotesModalList();
  syncSessionNoteModalMode();
  renderSessionList();
  showUndoToast(dict.toast_session_notes_cleared, undoSnap);
});

$('sessionNoteCancel')?.addEventListener('click', () => {
  if (editingNoteItemId) {
    editingNoteItemId = null;
    const input = $('sessionNoteInput');
    if (input) {
      input.value = '';
      updateNoteCounter(input, $('sessionNoteCounter'));
      input.focus();
    }
    renderSessionNotesModalList();
    syncSessionNoteModalMode();
  } else {
    closeSessionNoteModal();
  }
});
$('sessionNoteOverlay')?.addEventListener('click', (e) => {
  if (e.target === $('sessionNoteOverlay')) {
    closeSessionNoteModal();
  }
});


// ─── Prompt Modal ─────────────────────────────────────────────────────────────
let promptCb=null;
let promptResetValue = '';
function showPrompt(title,label,val,cb,resetVal) {
  $('promptTitle').textContent=title;
  $('promptLabel').textContent=label;
  $('promptInput').value=val||'';
  promptCb=cb;
  
  const resetBtn = $('promptReset');
  if (resetVal) {
    promptResetValue = resetVal;
    if (resetBtn) {
      resetBtn.style.display = 'block';
      const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
      resetBtn.textContent = dict.reset_name || 'Varsayılana Sıfırla';
    }
  } else {
    promptResetValue = '';
    if (resetBtn) resetBtn.style.display = 'none';
  }
  
  $('promptOverlay').classList.add('open');
  
  // Focus the input field and select all text for quick renaming
  setTimeout(() => {
    $('promptInput').focus();
    $('promptInput').select();
  }, 100);
}
$('promptOk').addEventListener('click',()=>{
  const val = $('promptInput').value.trim();
  if(promptCb) promptCb(val);
  $('promptOverlay').classList.remove('open');
  promptCb=null;
});
$('promptCancel').addEventListener('click',()=>{
  $('promptOverlay').classList.remove('open');
  promptCb=null;
});
$('promptReset').addEventListener('click', () => {
  if (promptResetValue) {
    $('promptInput').value = promptResetValue;
    $('promptInput').focus();
    $('promptInput').select();
  }
});

window.showConfirm = showConfirm;
window.showPrompt = showPrompt;

// Allow Enter key to confirm inside prompt input
$('promptInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    $('promptOk').click();
  }
});

// ─── Toast ────────────────────────────────────────────────────────────────────
const TOAST_SVGS = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4.5" height="16" rx="1.2"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.2"/></svg>',
  success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 15.5 9.5"/></svg>',
  warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  danger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
  gameStart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="10,8 16,12 10,16" fill="currentColor" stroke="none"/></svg>',
  gameStop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" stroke="none"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
};

const TOAST_EMOJI_MAP = [
  [/^⏸️?\s*/, 'pause'],
  [/^▶️?\s*/, 'play'],
  [/^🟢\s*/, 'gameStart'],
  [/^🔴\s*/, 'gameStop'],
  [/^✅\s*/, 'success'],
  [/^⚠️?\s*/, 'warning'],
  [/^🗑️?\s*/, 'danger'],
  [/^🔄\s*/, 'refresh'],
  [/^🎮\s*/, 'gameStart']
];

const TOAST_DURATION_MS = 3000;
const MAX_ACTIVE_TOASTS = 4;
let undoHideTO = null;

function captureToastRects() {
  const rects = new Map();
  const list = $('toastList');
  if (!list) return rects;
  list.querySelectorAll('.toast:not(.leaving)').forEach(el => {
    rects.set(el, el.getBoundingClientRect().top);
  });
  return rects;
}

function animateToastListShift(beforeRects) {
  if (!beforeRects || beforeRects.size === 0) return;
  const shifted = [];
  beforeRects.forEach((prevTop, item) => {
    if (!item.isConnected) return;
    const newTop = item.getBoundingClientRect().top;
    const dy = prevTop - newTop;
    if (Math.abs(dy) > 0.5) {
      item.style.transition = 'none';
      item.style.transform = `translateY(${dy}px)`;
      shifted.push(item);
    }
  });
  if (!shifted.length) return;
  void shifted[0].offsetHeight;
  requestAnimationFrame(() => {
    shifted.forEach(item => {
      if (!item.isConnected) return;
      item.style.transition = '';
      item.style.transform = '';
    });
  });
}

function dismissToastItem(item) {
  if (!item || item.dataset.leaving === '1') return;
  item.dataset.leaving = '1';
  if (item._dismissTimer) {
    clearTimeout(item._dismissTimer);
    item._dismissTimer = null;
  }
  item.classList.remove('show', 'bump');
  item.classList.add('leaving');
  setTimeout(() => {
    const beforeRects = captureToastRects();
    if (item.parentNode) item.parentNode.removeChild(item);
    animateToastListShift(beforeRects);
  }, 220);
}

function toast(msg, iconType) {
  const list = $('toastList');
  if (!list) return;
  let cleanMsg = String(msg || '');
  let resolvedType = iconType || null;
  for (const [pattern, mappedType] of TOAST_EMOJI_MAP) {
    if (pattern.test(cleanMsg)) {
      cleanMsg = cleanMsg.replace(pattern, '');
      if (!resolvedType) resolvedType = mappedType;
      break;
    }
  }
  const typeKey = resolvedType || '';
  const active = Array.from(list.querySelectorAll('.toast:not(.leaving)'));
  const lastActive = active[active.length - 1];
  if (lastActive && lastActive.dataset.msg === cleanMsg && lastActive.dataset.type === typeKey) {
    if (lastActive._dismissTimer) clearTimeout(lastActive._dismissTimer);
    lastActive._dismissTimer = setTimeout(() => dismissToastItem(lastActive), TOAST_DURATION_MS);
    lastActive.classList.remove('bump');
    void lastActive.offsetWidth;
    lastActive.classList.add('bump');
    return;
  }

  if (active.length >= MAX_ACTIVE_TOASTS) {
    dismissToastItem(active[0]);
  }

  const beforeRects = captureToastRects();
  const item = document.createElement('div');
  item.className = 'toast';
  item.dataset.msg = cleanMsg;
  item.dataset.type = typeKey;
  if (resolvedType && TOAST_SVGS[resolvedType]) {
    const iconSpan = document.createElement('span');
    iconSpan.className = `toast-icon is-${resolvedType}`;
    iconSpan.innerHTML = TOAST_SVGS[resolvedType];
    item.appendChild(iconSpan);
  }
  const textSpan = document.createElement('span');
  textSpan.className = 'toast-text';
  textSpan.textContent = cleanMsg;
  item.appendChild(textSpan);
  item.addEventListener('click', () => dismissToastItem(item));

  list.appendChild(item);
  animateToastListShift(beforeRects);
  requestAnimationFrame(() => item.classList.add('show'));
  item._dismissTimer = setTimeout(() => dismissToastItem(item), TOAST_DURATION_MS);
}

// ─── Undo (Geri Al) ───────────────────────────────────────────────────────────
// Every delete / clear action takes a snapshot of `games` first, then calls
// showUndoToast(). For 5 seconds a "Geri Al" button with a shrinking bar is
// shown; clicking it (or Ctrl+Z) restores the snapshot.
const UNDO_DURATION_MS = 5000;
let undoEntry = null; // { snapshot, selectedId, reselectId, afterRestore, timer }

function snapshotGames() {
  return JSON.parse(JSON.stringify(games));
}

function hideUndoToast() {
  clearTimeout(undoHideTO);
  const el = $('undoToast');
  if (el) el.classList.remove('show');
  document.body.classList.remove('has-undo-toast');
  const bar = $('undoToastBar');
  if (bar) bar.classList.remove('running');
  undoHideTO = setTimeout(() => {
    if (el && !el.classList.contains('show') && el.style.display !== 'none') {
      const beforeRects = captureToastRects();
      el.style.display = 'none';
      animateToastListShift(beforeRects);
    }
  }, 260);
}

function dismissUndo() {
  if (undoEntry) clearTimeout(undoEntry.timer);
  undoEntry = null;
  hideUndoToast();
}

/**
 * @param {string} msg       Message to show (emoji prefix is stripped)
 * @param {Array}  snapshot  Result of snapshotGames() taken BEFORE the deletion
 * @param {Object} [opts]    { reselectId, afterRestore }
 */
function showUndoToast(msg, snapshot, opts = {}) {
  const el = $('undoToast');
  if (!el || !snapshot) { toast(msg); return; }

  if (undoEntry) clearTimeout(undoEntry.timer);
  clearTimeout(undoHideTO);

  let cleanMsg = String(msg || '');
  for (const [pattern] of TOAST_EMOJI_MAP) {
    if (pattern.test(cleanMsg)) { cleanMsg = cleanMsg.replace(pattern, ''); break; }
  }
  $('undoToastMsg').textContent = cleanMsg;

  // Only dismiss an identical regular toast so other active toasts stay stacked above
  const list = $('toastList');
  if (list) {
    list.querySelectorAll('.toast:not(.leaving)').forEach(t => {
      if (t.dataset.msg === cleanMsg) dismissToastItem(t);
    });
  }

  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const lbl = $('undoToastBtnLabel');
  if (lbl) lbl.textContent = dict.undo || (settings.lang === 'tr' ? 'Geri Al' : 'Undo');

  // Restart the shrinking bar animation
  const bar = $('undoToastBar');
  if (bar) {
    bar.style.setProperty('--undo-duration', UNDO_DURATION_MS + 'ms');
    bar.classList.remove('running');
    void bar.offsetWidth; // force reflow
    bar.classList.add('running');
  }

  const beforeRects = captureToastRects();
  el.style.display = 'inline-flex';
  void el.offsetWidth;
  el.classList.add('show');
  document.body.classList.add('has-undo-toast');
  animateToastListShift(beforeRects);

  undoEntry = {
    snapshot,
    selectedId,
    reselectId: opts.reselectId || null,
    afterRestore: typeof opts.afterRestore === 'function' ? opts.afterRestore : null,
    timer: setTimeout(dismissUndo, UNDO_DURATION_MS)
  };
}

async function performUndo() {
  if (!undoEntry) return;
  const entry = undoEntry;
  dismissUndo();

  // Restore snapshot but keep anything created in the meantime
  // (new games or sessions recorded during the undo window).
  const snapIds = new Set(entry.snapshot.map(g => g.id));
  const restored = entry.snapshot.map(sg => {
    const cur = games.find(g => g.id === sg.id);
    if (cur && Array.isArray(cur.sessions)) {
      const known = new Set((sg.sessions || []).map(s => s.id));
      const extra = cur.sessions.filter(s => !known.has(s.id));
      if (extra.length) {
        sg.sessions = [...extra, ...(sg.sessions || [])]
          .sort((a, b) => new Date(b.startTs) - new Date(a.startTs));
      }
    }
    return sg;
  });
  games.filter(g => !snapIds.has(g.id)).forEach(g => restored.push(g));
  games = restored;
  await saveGames();

  const targetId = entry.reselectId || entry.selectedId;
  if (!selectedId && targetId && gameById(targetId)) {
    selectGame(targetId);
  } else if (selectedId && gameById(selectedId)) {
    renderGameHeader(); renderStats(); renderSessionList();
    renderDlcSection(); renderHltbSection();
  }
  renderSidebar();

  if (editingNoteSessionId && $('sessionNoteOverlay')?.classList.contains('open')) {
    renderSessionNotesModalList();
    syncSessionNoteModalMode();
  }
  if (entry.afterRestore) entry.afterRestore();

  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  toast(dict.toast_undo_done || (settings.lang === 'tr' ? '🔄 İşlem geri alındı' : '🔄 Action undone'));
}

$('undoToastBtn')?.addEventListener('click', performUndo);
$('undoToastClose')?.addEventListener('click', dismissUndo);

// Ctrl+Z while the undo bar is visible (not while typing in a field)
document.addEventListener('keydown', (e) => {
  if (!undoEntry) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    e.preventDefault();
    performUndo();
  }
});

window.snapshotGames = snapshotGames;
window.showUndoToast = showUndoToast;

// ─── Titlebar ─────────────────────────────────────────────────────────────────
if(isElectron) {
  $('btnMin').addEventListener('click',()=>window.electronAPI.minimize());
  $('btnMax').addEventListener('click',()=>window.electronAPI.maximize());
  $('btnClose').addEventListener('click',()=>window.electronAPI.close());
}

// ─── HowLongToBeat Events ──────────────────────────────────────────────────────
$('hltbLinkBtn').addEventListener('click', openHltbModal);
$('hltbUnlinkBtn').addEventListener('click', () => {
  const g = gameById(selectedId); if(!g) return;
  const activeDlc = g.activeDlcId ? g.dlcs?.find(d => d.id === g.activeDlcId) : null;
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  showConfirm(
    dict.confirm_unlink_hltb_title || (settings.lang === 'tr' ? 'Eşleşmeyi Kaldır' : 'Unlink Match'),
    dict.confirm_unlink_hltb_text || (settings.lang === 'tr' ? 'HowLongToBeat eşleşmesi kaldırılacak. Emin misiniz?' : 'HowLongToBeat match will be removed. Are you sure?'),
    async () => {
      const undoSnap = snapshotGames();
      if (activeDlc) {
        await unlinkDlcHltbData(selectedId, activeDlc.id);
      } else {
        await unlinkGameHltbData(selectedId);
      }
      renderHltbSection();
      renderDlcSection();
      renderSessionList();
      renderSidebar();
      renderGameHeader();
      if (!activeDlc) syncGameCoverColor(selectedId, { resetIfNoCover: true });
      showUndoToast(dict.toast_hltb_unlinked, undoSnap);
    }
  );
});

$('hltbClose').addEventListener('click', closeHltbModal);
$('hltbCancel').addEventListener('click', closeHltbModal);


async function handleHltbSearch() {
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  const query = $('hltbSearchInput').value.trim();
  if (!query) return;

  const btn = $('hltbSearchBtn');
  const btnText = $('hltbSearchBtnText') || btn;
  btn.disabled = true;
  btnText.textContent = dict.hltb_fetching;
  
  const el = $('hltbResultList');
  el.innerHTML = `<p class="scan-hint">${dict.hltb_fetching}</p>`;

  try {
    const results = await window.electronAPI.fetchHltbTime(query);
    btn.disabled = false;
    btnText.textContent = dict.hltb_button_search;
    renderHltbSearchResults(results);
  } catch (e) {
    btn.disabled = false;
    btnText.textContent = dict.hltb_button_search;
    el.innerHTML = `<p class="scan-hint">${dict.toast_hltb_fetch_failed}</p>`;
  }
}

$('hltbSearchBtn').addEventListener('click', handleHltbSearch);
$('hltbSearchInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    handleHltbSearch();
  }
});

// ─── Custom Tooltip Controller ────────────────────────────────────────────────
let tooltipEl = null;
let activeTooltipTarget = null;

function initTooltip() {
  tooltipEl = document.createElement('div');
  tooltipEl.className = 'custom-tooltip';
  document.body.appendChild(tooltipEl);

  const resolveTooltipText = (target) => {
    const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
    if (target.dataset.tooltipKey) {
      return dict[target.dataset.tooltipKey] || target.dataset.tooltipKey;
    }
    if (target.dataset.tooltip) {
      return dict[target.dataset.tooltip] || target.dataset.tooltip;
    }
    if (target.dataset.originalTitle) {
      return dict[target.dataset.originalTitle] || target.dataset.originalTitle;
    }
    return '';
  };

  const positionTooltip = (target) => {
    const rect = target.getBoundingClientRect();
    const tooltipRect = tooltipEl.getBoundingClientRect();
    const isCollapsedSidebar = document.body.classList.contains('sidebar-collapsed') || window.innerWidth <= 700;

    let left, top;
    if (target.dataset.tooltipPos === 'right' && isCollapsedSidebar) {
      left = rect.right + 10;
      top = rect.top + (rect.height / 2) - (tooltipRect.height / 2);
      if (left + tooltipRect.width > window.innerWidth - 10) {
        left = window.innerWidth - tooltipRect.width - 10;
      }
      if (top < 44) top = 44;
      const maxTop = Math.max(44, window.innerHeight - tooltipRect.height - 10);
      if (top > maxTop) top = maxTop;
    } else {
      left = rect.left + (rect.width / 2) - (tooltipRect.width / 2);
      top = rect.top - tooltipRect.height - 8;

      if (left < 10) left = 10;
      if (left + tooltipRect.width > window.innerWidth - 10) {
        left = window.innerWidth - tooltipRect.width - 10;
      }
      if (top < 10) {
        top = rect.bottom + 8;
      }
    }

    tooltipEl.style.left = `${left}px`;
    tooltipEl.style.top = `${top}px`;
  };

  window.refreshActiveTooltip = (targetEl) => {
    if (!tooltipEl || !targetEl || activeTooltipTarget !== targetEl || !tooltipEl.classList.contains('visible')) {
      return;
    }
    const text = resolveTooltipText(targetEl);
    if (!text) {
      tooltipEl.classList.remove('visible');
      activeTooltipTarget = null;
      return;
    }
    if (tooltipEl.textContent !== text) {
      tooltipEl.textContent = text;
      positionTooltip(targetEl);
    }
  };
  
  document.addEventListener('mouseover', (e) => {
    if (!(e.target instanceof Element)) return;
    const target = e.target.closest('[data-tooltip-key], [data-tooltip], [title], [data-original-title]');
    if (!target) return;
    
    // If the target has a native title, swap it to prevent the browser's default tooltip
    if (target.hasAttribute('title')) {
      target.dataset.originalTitle = target.getAttribute('title');
      target.removeAttribute('title');
    }
    
    const text = resolveTooltipText(target);
    if (!text) return;
    
    activeTooltipTarget = target;
    tooltipEl.classList.toggle('is-multiline', target.dataset.tooltipMultiline === 'true');
    tooltipEl.textContent = text;
    tooltipEl.classList.add('visible');
    positionTooltip(target);
  });
  
  document.addEventListener('mouseout', (e) => {
    if (!(e.target instanceof Element)) return;
    const target = e.target.closest('[data-tooltip-key], [data-tooltip], [data-original-title]');
    if (!target) return;
    
    // Only handle if mouse actually leaves the target (not moving to its child)
    if (e.relatedTarget && target.contains(e.relatedTarget)) return;
    
    if (target.dataset.originalTitle) {
      target.setAttribute('title', target.dataset.originalTitle);
      delete target.dataset.originalTitle;
    }
    
    if (activeTooltipTarget === target) {
      activeTooltipTarget = null;
    }
    if (tooltipEl) {
      tooltipEl.classList.remove('visible');
    }
  });
  
  // Hide tooltip on mouse clicks to prevent tooltip staying visible on button click
  document.addEventListener('click', () => {
    activeTooltipTarget = null;
    if (tooltipEl) {
      tooltipEl.classList.remove('visible');
    }
  });
}

const SIDEBAR_DEFAULT_W = 240;
const SIDEBAR_MIN_W = 190;
const SIDEBAR_MAX_W = 420;

function clampSidebarWidth(w) {
  const dynamicMax = Math.max(SIDEBAR_MIN_W, Math.min(SIDEBAR_MAX_W, Math.floor(window.innerWidth * 0.42)));
  const num = Number(w);
  if (!Number.isFinite(num)) return SIDEBAR_DEFAULT_W;
  return Math.round(Math.max(SIDEBAR_MIN_W, Math.min(dynamicMax, num)));
}

function applySidebarWidth() {
  const appliedW = clampSidebarWidth(settings.sidebarWidth ?? SIDEBAR_DEFAULT_W);
  document.documentElement.style.setProperty('--sidebar-expanded-w', `${appliedW}px`);
}

function applySidebarState() {
  applySidebarWidth();
  const collapsed = !!settings.sidebarCollapsed;
  document.body.classList.toggle('sidebar-collapsed', collapsed);
  const toggleBtn = $('sidebarToggleBtn');
  if (toggleBtn) {
    toggleBtn.dataset.tooltipKey = collapsed ? 'tt_sidebar_expand' : 'tt_sidebar_collapse';
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  }
  if (typeof window.hideSidebarHoverTooltip === 'function') {
    window.hideSidebarHoverTooltip();
  }
}
window.applySidebarState = applySidebarState;

$('sidebarToggleBtn')?.addEventListener('click', () => {
  settings.sidebarCollapsed = !settings.sidebarCollapsed;
  applySidebarState();
  saveSettings();
});

const sidebarResizer = $('sidebarResizer');
if (sidebarResizer) {
  let isResizing = false;
  let startX = 0;
  let startW = SIDEBAR_DEFAULT_W;

  sidebarResizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (settings.sidebarCollapsed || window.innerWidth <= 700) return;
    const sidebarEl = $('sidebar');
    if (!sidebarEl) return;
    isResizing = true;
    startX = e.clientX;
    startW = sidebarEl.getBoundingClientRect().width;
    sidebarResizer.classList.add('is-resizing');
    document.body.classList.add('sidebar-resizing');
    sidebarResizer.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  sidebarResizer.addEventListener('pointermove', (e) => {
    if (!isResizing) return;
    const nextW = clampSidebarWidth(startW + (e.clientX - startX));
    settings.sidebarWidth = nextW;
    document.documentElement.style.setProperty('--sidebar-expanded-w', `${nextW}px`);
  });

  const stopResize = (e) => {
    if (!isResizing) return;
    isResizing = false;
    sidebarResizer.classList.remove('is-resizing');
    document.body.classList.remove('sidebar-resizing');
    try { sidebarResizer.releasePointerCapture(e.pointerId); } catch {}
    saveSettings();
  };
  sidebarResizer.addEventListener('pointerup', stopResize);
  sidebarResizer.addEventListener('pointercancel', stopResize);

  sidebarResizer.addEventListener('dblclick', () => {
    if (settings.sidebarCollapsed || window.innerWidth <= 700) return;
    settings.sidebarWidth = SIDEBAR_DEFAULT_W;
    applySidebarWidth();
    saveSettings();
  });
}

window.addEventListener('blur', () => {
  if (typeof window.hideSidebarHoverTooltip === 'function') {
    window.hideSidebarHoverTooltip();
  }
});
window.addEventListener('resize', () => {
  applySidebarWidth();
  if (typeof window.hideSidebarHoverTooltip === 'function') {
    window.hideSidebarHoverTooltip();
  }
});

// ─── Custom Themed Select Dropdowns ──────────────────────────────────────────
function initCustomSelects() {
  if (window.__customSelectsInitialized) return;
  window.__customSelectsInitialized = true;

  const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  const indexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');

  function getI18nText(key, fallback) {
    if (key && typeof TRANSLATIONS !== 'undefined') {
      const lang = (typeof settings !== 'undefined' && settings?.lang) ? settings.lang : 'tr';
      const dict = TRANSLATIONS[lang] || TRANSLATIONS.tr;
      if (dict && dict[key]) return dict[key];
    }
    return fallback;
  }

  function buildSearchIndex(text) {
    const src = String(text || '');
    let norm = '';
    const map = [];
    for (let i = 0; i < src.length; i++) {
      let c = src[i];
      if (c === 'İ' || c === 'I' || c === 'ı') {
        c = 'i';
      } else {
        c = c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      }
      for (let j = 0; j < c.length; j++) {
        norm += c[j];
        map.push(i);
      }
    }
    return { norm, map };
  }

  function parseSearchTokens(query) {
    const trimmed = String(query || '').trim();
    if (!trimmed) return [];
    return buildSearchIndex(trimmed).norm.split(/\s+/).filter(Boolean);
  }

  function matchOptionLabel(label, tokens) {
    if (!tokens.length) return { matched: true, mask: null };
    const { norm, map } = buildSearchIndex(label);
    const mask = new Array(label.length).fill(false);
    for (const tok of tokens) {
      const idx = norm.indexOf(tok);
      if (idx === -1) return { matched: false, mask: null };
      for (let k = idx; k < idx + tok.length; k++) {
        mask[map[k]] = true;
      }
    }
    return { matched: true, mask };
  }

  function appendHighlightedLabel(container, text, mask) {
    if (!mask) {
      container.textContent = text;
      return;
    }
    let i = 0;
    while (i < text.length) {
      const isMatch = !!mask[i];
      let j = i + 1;
      while (j < text.length && !!mask[j] === isMatch) j++;
      const chunk = text.slice(i, j);
      if (isMatch) {
        const mark = document.createElement('mark');
        mark.className = 'cs-match';
        mark.textContent = chunk;
        container.appendChild(mark);
      } else {
        container.appendChild(document.createTextNode(chunk));
      }
      i = j;
    }
  }

  const menuEl = document.createElement('div');
  menuEl.className = 'cs-menu';
  menuEl.setAttribute('role', 'listbox');

  const searchWrapEl = document.createElement('div');
  searchWrapEl.className = 'cs-search-wrap hidden';

  const searchBoxEl = document.createElement('div');
  searchBoxEl.className = 'cs-search-box';

  const searchIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  searchIcon.setAttribute('class', 'cs-search-icon');
  searchIcon.setAttribute('viewBox', '0 0 24 24');
  searchIcon.setAttribute('fill', 'none');
  searchIcon.setAttribute('stroke', 'currentColor');
  searchIcon.setAttribute('stroke-width', '2.2');
  searchIcon.setAttribute('stroke-linecap', 'round');
  searchIcon.setAttribute('stroke-linejoin', 'round');
  searchIcon.setAttribute('width', '13');
  searchIcon.setAttribute('height', '13');
  const searchCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  searchCircle.setAttribute('cx', '11');
  searchCircle.setAttribute('cy', '11');
  searchCircle.setAttribute('r', '7');
  const searchLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  searchLine.setAttribute('x1', '21');
  searchLine.setAttribute('y1', '21');
  searchLine.setAttribute('x2', '16.65');
  searchLine.setAttribute('y2', '16.65');
  searchIcon.appendChild(searchCircle);
  searchIcon.appendChild(searchLine);

  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.className = 'cs-search-input';
  searchInput.autocomplete = 'off';
  searchInput.spellcheck = false;
  searchInput.tabIndex = -1;

  const searchClearBtn = document.createElement('button');
  searchClearBtn.type = 'button';
  searchClearBtn.className = 'cs-search-clear hidden';
  searchClearBtn.tabIndex = -1;
  searchClearBtn.setAttribute('aria-label', 'Clear');
  const clearSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  clearSvg.setAttribute('viewBox', '0 0 24 24');
  clearSvg.setAttribute('fill', 'none');
  clearSvg.setAttribute('stroke', 'currentColor');
  clearSvg.setAttribute('stroke-width', '2.4');
  clearSvg.setAttribute('stroke-linecap', 'round');
  clearSvg.setAttribute('stroke-linejoin', 'round');
  clearSvg.setAttribute('width', '11');
  clearSvg.setAttribute('height', '11');
  const clearL1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  clearL1.setAttribute('x1', '18');
  clearL1.setAttribute('y1', '6');
  clearL1.setAttribute('x2', '6');
  clearL1.setAttribute('y2', '18');
  const clearL2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  clearL2.setAttribute('x1', '6');
  clearL2.setAttribute('y1', '6');
  clearL2.setAttribute('x2', '18');
  clearL2.setAttribute('y2', '18');
  clearSvg.appendChild(clearL1);
  clearSvg.appendChild(clearL2);
  searchClearBtn.appendChild(clearSvg);

  searchBoxEl.appendChild(searchIcon);
  searchBoxEl.appendChild(searchInput);
  searchBoxEl.appendChild(searchClearBtn);
  searchWrapEl.appendChild(searchBoxEl);

  const menuListEl = document.createElement('div');
  menuListEl.className = 'cs-menu-list';
  menuEl.appendChild(searchWrapEl);
  menuEl.appendChild(menuListEl);
  document.body.appendChild(menuEl);

  let activeCtx = null;
  let focusedIdx = -1;
  let optionBtns = [];
  let menuOpenUp = false;

  function setFocusedOption(idx, scrollIntoView = true) {
    if (!optionBtns.length) return;
    optionBtns.forEach(b => b.classList.remove('is-focused'));
    focusedIdx = idx;
    const btn = optionBtns[focusedIdx];
    if (btn) {
      btn.classList.add('is-focused');
      if (scrollIntoView) btn.scrollIntoView({ block: 'nearest' });
    }
  }

  function findNextEnabledIndex(startIdx, dir) {
    const len = optionBtns.length;
    if (!len) return -1;
    let i = startIdx;
    for (let step = 0; step < len; step++) {
      i = (i + dir + len) % len;
      if (!optionBtns[i].disabled) return i;
    }
    return -1;
  }

  function closeMenu({ restoreFocus = false } = {}) {
    if (!activeCtx) return;
    const prev = activeCtx;
    activeCtx = null;
    prev.trigger.classList.remove('is-open');
    prev.trigger.setAttribute('aria-expanded', 'false');
    if (prev.sfGroup) prev.sfGroup.classList.remove('is-open');
    menuEl.classList.remove('is-visible');
    searchInput.tabIndex = -1;
    if (document.activeElement === searchInput) {
      searchInput.blur();
    }
    focusedIdx = -1;
    if (restoreFocus && !prev.trigger.disabled) {
      prev.trigger.focus();
    }
  }

  function selectOptionByIndex(ctx, optIndex) {
    const opt = ctx.select.options[optIndex];
    if (!opt || opt.disabled) return;
    const changed = ctx.select.selectedIndex !== optIndex;
    ctx.select.selectedIndex = optIndex;
    ctx.sync();
    closeMenu({ restoreFocus: true });
    if (changed) {
      ctx.select.dispatchEvent(new Event('input', { bubbles: true }));
      ctx.select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function renderMenuOptions(ctx, query = '') {
    menuListEl.innerHTML = '';
    optionBtns = [];
    const opts = Array.from(ctx.select.options);
    const isFontSelect = ctx.select.id === 'overlayFontSelect';
    const selectedIdx = ctx.select.selectedIndex;
    const tokens = ctx.isSearchable ? parseSearchTokens(query) : [];

    opts.forEach((opt, idx) => {
      const labelText = opt.textContent || '';
      const match = matchOptionLabel(labelText, tokens);
      if (!match.matched) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cs-option';
      btn.setAttribute('role', 'option');
      btn.dataset.index = String(idx);
      const isSel = idx === selectedIdx;
      if (isSel) {
        btn.classList.add('is-selected');
        btn.setAttribute('aria-selected', 'true');
      } else {
        btn.setAttribute('aria-selected', 'false');
      }
      if (opt.disabled) btn.disabled = true;

      if (opt.dataset.dotColor) {
        const dot = document.createElement('span');
        dot.className = 'cs-option-dot';
        dot.style.setProperty('--cs-dot-color', opt.dataset.dotColor);
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }

      const labelSpan = document.createElement('span');
      labelSpan.className = 'cs-option-label';
      appendHighlightedLabel(labelSpan, labelText, match.mask);
      if (isFontSelect && opt.value) {
        labelSpan.style.fontFamily = opt.value;
      }
      btn.appendChild(labelSpan);

      if (opt.dataset.meta) {
        const metaSpan = document.createElement('span');
        metaSpan.className = 'cs-option-meta';
        metaSpan.textContent = opt.dataset.meta;
        btn.appendChild(metaSpan);
      }

      const checkSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      checkSvg.setAttribute('class', 'cs-check');
      checkSvg.setAttribute('viewBox', '0 0 24 24');
      checkSvg.setAttribute('fill', 'none');
      checkSvg.setAttribute('stroke', 'currentColor');
      checkSvg.setAttribute('stroke-width', '2.6');
      checkSvg.setAttribute('stroke-linecap', 'round');
      checkSvg.setAttribute('stroke-linejoin', 'round');
      checkSvg.setAttribute('width', '13');
      checkSvg.setAttribute('height', '13');
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      poly.setAttribute('points', '20 6 9 17 4 12');
      checkSvg.appendChild(poly);
      btn.appendChild(checkSvg);

      btn.addEventListener('mouseenter', () => {
        const visIdx = optionBtns.indexOf(btn);
        if (!btn.disabled && visIdx >= 0) setFocusedOption(visIdx, false);
      });
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault(); // Keep focus flow clean
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectOptionByIndex(ctx, idx);
      });

      menuListEl.appendChild(btn);
      optionBtns.push(btn);

      if (!tokens.length && opt.dataset.dividerAfter === '1' && idx < opts.length - 1) {
        const div = document.createElement('div');
        div.className = 'cs-divider';
        div.setAttribute('aria-hidden', 'true');
        menuListEl.appendChild(div);
      }
    });

    if (!optionBtns.length) {
      focusedIdx = -1;
      const emptyEl = document.createElement('div');
      emptyEl.className = 'cs-empty';
      const emptyText = getI18nText(ctx.searchEmptyKey, 'Sonuç bulunamadı');
      emptyEl.textContent = emptyText;
      menuListEl.appendChild(emptyEl);
      return;
    }

    if (tokens.length > 0) {
      const first = findNextEnabledIndex(-1, 1);
      if (first >= 0) {
        setFocusedOption(first, false);
      } else {
        focusedIdx = -1;
      }
    } else {
      const selVisIdx = optionBtns.findIndex(b => Number(b.dataset.index) === selectedIdx);
      focusedIdx = selVisIdx >= 0 ? selVisIdx : findNextEnabledIndex(-1, 1);
    }
  }

  function positionMenu(ctx, { preserveGeometry = false } = {}) {
    const anchor = ctx.sfGroup || ctx.trigger;
    const rect = anchor.getBoundingClientRect();

    if (preserveGeometry) {
      if (menuOpenUp) {
        const finalH = menuEl.offsetHeight;
        const top = Math.max(8, Math.min(rect.top - finalH - 6, window.innerHeight - finalH - 8));
        menuEl.style.top = `${Math.round(top)}px`;
      }
      return;
    }

    const minW = ctx.isSearchable
      ? Math.max(rect.width, 236)
      : (ctx.isCompact ? Math.max(rect.width, 168) : rect.width);
    const maxListH = ctx.isSearchable ? 280 : 240;

    menuEl.style.minWidth = `${Math.round(minW)}px`;
    menuEl.style.maxWidth = `${Math.round(Math.min(window.innerWidth - 16, Math.max(minW, 340)))}px`;
    menuEl.style.width = ctx.isCompact ? 'max-content' : `${Math.round(rect.width)}px`;
    menuListEl.style.maxHeight = `${maxListH}px`;

    const searchH = ctx.isSearchable ? (searchWrapEl.offsetHeight || 40) : 0;
    const naturalH = menuEl.offsetHeight || 180;
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUp = spaceBelow < Math.min(naturalH, 180 + searchH) && spaceAbove > spaceBelow;
    const availH = Math.max(96, Math.min(maxListH, (openUp ? spaceAbove : spaceBelow) - 16 - searchH));
    menuListEl.style.maxHeight = `${Math.round(availH)}px`;

    const finalH = menuEl.offsetHeight;
    const finalW = menuEl.offsetWidth;
    if (ctx.isSearchable) {
      menuEl.style.width = `${Math.round(finalW)}px`;
    }
    let top = openUp ? (rect.top - finalH - 6) : (rect.bottom + 6);
    top = Math.max(8, Math.min(top, window.innerHeight - finalH - 8));
    let left = rect.left;
    if (left + finalW > window.innerWidth - 8) {
      left = window.innerWidth - finalW - 8;
    }
    left = Math.max(8, left);

    menuOpenUp = openUp;
    menuEl.classList.toggle('open-up', openUp);
    menuEl.style.top = `${Math.round(top)}px`;
    menuEl.style.left = `${Math.round(left)}px`;
  }

  function openMenu(ctx, initialQuery = '') {
    if (activeCtx === ctx && !initialQuery) {
      closeMenu({ restoreFocus: true });
      return;
    }
    if (activeCtx) closeMenu();
    if (ctx.select.disabled || !ctx.select.options.length) return;

    const tt = document.getElementById('customTooltip');
    if (tt) tt.classList.remove('visible');

    let accentColor = 'var(--accent)';
    if (ctx.select.closest('.stats-page')) {
      const computedStats = getComputedStyle(ctx.trigger).getPropertyValue('--stats-accent').trim();
      if (computedStats) accentColor = computedStats;
    } else if (ctx.isCompact || ctx.select.closest('.game-detail')) {
      const computed = getComputedStyle(ctx.trigger).getPropertyValue('--game-color').trim();
      if (computed) accentColor = computed;
    }
    menuEl.style.setProperty('--cs-accent', accentColor);
    menuEl.classList.toggle('is-compact', ctx.isCompact);
    menuEl.classList.toggle('is-searchable', ctx.isSearchable);
    searchWrapEl.classList.toggle('hidden', !ctx.isSearchable);

    if (ctx.isSearchable) {
      searchInput.placeholder = getI18nText(ctx.searchPlaceholderKey, 'Ara...');
      searchInput.value = initialQuery;
      searchInput.tabIndex = 0;
      searchClearBtn.classList.toggle('hidden', !initialQuery);
    } else {
      searchInput.value = '';
      searchInput.tabIndex = -1;
      searchClearBtn.classList.add('hidden');
    }

    // Measure & lock width using full option set first so typing never causes horizontal jitter
    renderMenuOptions(ctx, '');
    positionMenu(ctx);
    if (ctx.isSearchable && initialQuery) {
      renderMenuOptions(ctx, initialQuery);
      positionMenu(ctx, { preserveGeometry: true });
    }
    menuListEl.scrollTop = 0;

    activeCtx = ctx;
    ctx.trigger.classList.add('is-open');
    ctx.trigger.setAttribute('aria-expanded', 'true');
    if (ctx.sfGroup) ctx.sfGroup.classList.add('is-open');

    if (ctx.isSearchable) {
      searchInput.focus({ preventScroll: true });
      if (initialQuery) {
        const len = searchInput.value.length;
        searchInput.setSelectionRange(len, len);
      }
    }

    requestAnimationFrame(() => {
      if (activeCtx !== ctx) return;
      menuEl.classList.add('is-visible');
      if (ctx.isSearchable) {
        searchInput.focus({ preventScroll: true });
        if (initialQuery) {
          const len = searchInput.value.length;
          searchInput.setSelectionRange(len, len);
        }
      }
      if (!initialQuery) {
        const selBtn = optionBtns.find(b => b.classList.contains('is-selected'));
        if (selBtn) selBtn.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  searchInput.addEventListener('input', () => {
    if (!activeCtx || !activeCtx.isSearchable) return;
    searchClearBtn.classList.toggle('hidden', !searchInput.value);
    renderMenuOptions(activeCtx, searchInput.value);
    menuListEl.scrollTop = 0;
    positionMenu(activeCtx, { preserveGeometry: true });
  });

  searchInput.addEventListener('keydown', (e) => {
    if (!activeCtx || !activeCtx.isSearchable) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = findNextEnabledIndex(focusedIdx, 1);
      if (next >= 0) setFocusedOption(next);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = findNextEnabledIndex(focusedIdx, -1);
      if (prev >= 0) setFocusedOption(prev);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (focusedIdx >= 0 && optionBtns[focusedIdx]) {
        selectOptionByIndex(activeCtx, Number(optionBtns[focusedIdx].dataset.index));
      }
    } else if (e.key === 'Tab') {
      closeMenu();
    }
  });

  searchClearBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
  });

  searchClearBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!activeCtx || !activeCtx.isSearchable) return;
    searchInput.value = '';
    searchClearBtn.classList.add('hidden');
    renderMenuOptions(activeCtx, '');
    menuListEl.scrollTop = 0;
    positionMenu(activeCtx, { preserveGeometry: true });
    searchInput.focus({ preventScroll: true });
  });

  function enhanceSelect(select) {
    if (!select || select.dataset.csEnhanced === '1') return;
    select.dataset.csEnhanced = '1';

    const isCompact = select.classList.contains('sf-select');
    const isSearchable = select.dataset.searchable === 'true';
    const sfGroup = isCompact ? select.closest('.sf-group') : null;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = `cs-trigger ${isCompact ? 'cs-trigger-compact' : 'cs-trigger-form'}`;
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');

    if (isCompact) {
      trigger.style.setProperty('--cs-accent', select.closest('.stats-page') ? 'var(--stats-accent, var(--accent))' : 'var(--game-color, var(--accent))');
    }
    if (select.hasAttribute('data-tooltip-key')) {
      trigger.setAttribute('data-tooltip-key', select.getAttribute('data-tooltip-key'));
    }
    if (select.hasAttribute('data-tooltip')) {
      trigger.setAttribute('data-tooltip', select.getAttribute('data-tooltip'));
    }

    const labelEl = document.createElement('span');
    labelEl.className = 'cs-trigger-label';
    const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chevron.setAttribute('class', 'cs-chevron');
    chevron.setAttribute('viewBox', '0 0 24 24');
    chevron.setAttribute('fill', 'none');
    chevron.setAttribute('stroke', 'currentColor');
    chevron.setAttribute('stroke-width', '2.2');
    chevron.setAttribute('stroke-linecap', 'round');
    chevron.setAttribute('stroke-linejoin', 'round');
    chevron.setAttribute('width', isCompact ? '12' : '14');
    chevron.setAttribute('height', isCompact ? '12' : '14');
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    poly.setAttribute('points', '6 9 12 15 18 9');
    chevron.appendChild(poly);

    trigger.appendChild(labelEl);
    trigger.appendChild(chevron);

    select.classList.add('cs-native-hidden');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.insertAdjacentElement('afterend', trigger);

    const ctx = {
      select,
      trigger,
      sfGroup,
      isCompact,
      isSearchable,
      searchPlaceholderKey: select.dataset.searchPlaceholderKey || '',
      searchEmptyKey: select.dataset.searchEmptyKey || '',
      sync() {
        const opt = select.options[select.selectedIndex] || select.options[0];
        labelEl.textContent = opt ? opt.textContent : '';
        if (select.id === 'overlayFontSelect' && opt && opt.value) {
          labelEl.style.fontFamily = opt.value;
        }
        trigger.disabled = !!select.disabled;
        if (activeCtx === ctx) {
          const q = ctx.isSearchable ? searchInput.value : '';
          renderMenuOptions(ctx, q);
          positionMenu(ctx, { preserveGeometry: ctx.isSearchable });
        }
      }
    };

    // Intercept programmatic .value and .selectedIndex updates
    if (valueDesc && valueDesc.get && valueDesc.set) {
      Object.defineProperty(select, 'value', {
        configurable: true,
        get() { return valueDesc.get.call(this); },
        set(v) {
          valueDesc.set.call(this, v);
          ctx.sync();
        }
      });
    }
    if (indexDesc && indexDesc.get && indexDesc.set) {
      Object.defineProperty(select, 'selectedIndex', {
        configurable: true,
        get() { return indexDesc.get.call(this); },
        set(v) {
          indexDesc.set.call(this, v);
          ctx.sync();
        }
      });
    }

    // Observe dynamic options, i18n text updates, and disabled state
    const observer = new MutationObserver(() => ctx.sync());
    observer.observe(select, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['disabled', 'selected', 'label']
    });

    select.addEventListener('change', () => ctx.sync());

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      openMenu(ctx);
    });

    if (sfGroup) {
      sfGroup.addEventListener('click', (e) => {
        if (e.target === trigger || trigger.contains(e.target)) return;
        e.stopPropagation();
        openMenu(ctx);
      });
    }

    trigger.addEventListener('keydown', (e) => {
      if (trigger.disabled) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (activeCtx !== ctx) {
          openMenu(ctx);
        } else {
          const next = findNextEnabledIndex(focusedIdx, 1);
          if (next >= 0) setFocusedOption(next);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (activeCtx !== ctx) {
          openMenu(ctx);
        } else {
          const prev = findNextEnabledIndex(focusedIdx, -1);
          if (prev >= 0) setFocusedOption(prev);
        }
      } else if (e.key === 'Home' && activeCtx === ctx) {
        e.preventDefault();
        const first = findNextEnabledIndex(-1, 1);
        if (first >= 0) setFocusedOption(first);
      } else if (e.key === 'End' && activeCtx === ctx) {
        e.preventDefault();
        const last = findNextEnabledIndex(optionBtns.length, -1);
        if (last >= 0) setFocusedOption(last);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (activeCtx === ctx && focusedIdx >= 0 && optionBtns[focusedIdx]) {
          selectOptionByIndex(ctx, Number(optionBtns[focusedIdx].dataset.index));
        } else {
          openMenu(ctx);
        }
      } else if (e.key === 'Escape' && activeCtx === ctx) {
        e.preventDefault();
        e.stopPropagation();
        closeMenu({ restoreFocus: true });
      } else if (e.key === 'Tab' && activeCtx === ctx) {
        closeMenu();
      } else if (ctx.isSearchable && activeCtx !== ctx && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
        e.preventDefault();
        openMenu(ctx, e.key);
      }
    });

    ctx.sync();
  }

  document.querySelectorAll('select').forEach(enhanceSelect);
  window.enhanceCustomSelect = enhanceSelect;

  document.addEventListener('mousedown', (e) => {
    if (!activeCtx) return;
    if (menuEl.contains(e.target)) return;
    if (activeCtx.trigger.contains(e.target)) return;
    if (activeCtx.sfGroup && activeCtx.sfGroup.contains(e.target)) return;
    closeMenu();
  }, true);

  document.addEventListener('scroll', (e) => {
    if (!activeCtx) return;
    if (menuEl.contains(e.target)) return;
    closeMenu();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (!activeCtx) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu({ restoreFocus: true });
    }
  }, true);

  window.addEventListener('resize', () => closeMenu());
  window.addEventListener('blur', () => closeMenu());
  window.closeCustomSelectMenu = () => closeMenu();
}

// ─── Browser-Style Navigation History (Back / Forward) ───────────────────────
function initNavHistory() {
  if (window.__navHistoryInitialized) return;
  window.__navHistoryInitialized = true;

  const MAX_ENTRIES = 100;
  let entries = [];
  let index = -1;
  let isRestoring = false;
  let lastNavCmdTs = 0;

  function normalizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.type === 'game' && raw.gameId !== undefined && raw.gameId !== null) {
      return { type: 'game', gameId: String(raw.gameId) };
    }
    if (raw.type === 'stats') {
      return {
        type: 'stats',
        gameFilter: raw.gameFilter ? String(raw.gameFilter) : 'all',
        kpiDetail: raw.kpiDetail || null
      };
    }
    return null;
  }

  function isSameEntry(a, b) {
    if (!a || !b || a.type !== b.type) return false;
    if (a.type === 'game') return a.gameId === b.gameId;
    if (a.type === 'stats') return a.gameFilter === b.gameFilter && a.kpiDetail === b.kpiDetail;
    return false;
  }

  function isValidEntry(entry) {
    if (!entry) return false;
    if (entry.type === 'game') {
      return Boolean(typeof gameById === 'function' && gameById(entry.gameId));
    }
    if (entry.type === 'stats') return true;
    return false;
  }

  function getEntryLabel(entry) {
    if (!entry) return '';
    const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
    if (entry.type === 'game') {
      return (typeof gameById === 'function' && gameById(entry.gameId)?.name) || '';
    }
    if (entry.type === 'stats') {
      const parts = [dict.stats_page_title || 'İstatistikler'];
      if (entry.gameFilter && entry.gameFilter !== 'all') {
        const g = typeof gameById === 'function' ? gameById(entry.gameFilter) : null;
        if (g && g.name) parts.push(g.name);
      }
      if (entry.kpiDetail) {
        const kpiLabels = {
          'total-time': dict.stats_kpi_total_time || 'Toplam Oyun Süresi',
          'sessions': dict.stats_kpi_sessions || 'Toplam Oturum',
          'streak': dict.stats_kpi_streak || 'En Uzun Seri',
          'marathon': dict.stats_kpi_marathon || 'En Uzun Maraton'
        };
        if (kpiLabels[entry.kpiDetail]) parts.push(kpiLabels[entry.kpiDetail]);
      }
      return parts.join(' • ');
    }
    return '';
  }

  function findTargetIndex(step) {
    for (let i = index + step; i >= 0 && i < entries.length; i += step) {
      if (isValidEntry(entries[i])) return i;
    }
    return -1;
  }

  function updateButtons() {
    const backBtn = $('navBackBtn');
    const fwdBtn = $('navForwardBtn');
    const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
    const backIdx = findTargetIndex(-1);
    const fwdIdx = findTargetIndex(1);

    if (backBtn) {
      backBtn.disabled = backIdx < 0;
      if (backIdx >= 0) {
        const targetLbl = getEntryLabel(entries[backIdx]);
        backBtn.dataset.tooltip = targetLbl
          ? (dict.nav_back_to || 'Geri: {target} (Alt+←)').replace('{target}', targetLbl)
          : (dict.tt_nav_back || 'Geri (Alt+←)');
      } else {
        delete backBtn.dataset.tooltip;
      }
      if (typeof window.refreshActiveTooltip === 'function') {
        window.refreshActiveTooltip(backBtn);
      }
    }

    if (fwdBtn) {
      fwdBtn.disabled = fwdIdx < 0;
      if (fwdIdx >= 0) {
        const targetLbl = getEntryLabel(entries[fwdIdx]);
        fwdBtn.dataset.tooltip = targetLbl
          ? (dict.nav_forward_to || 'İleri: {target} (Alt+→)').replace('{target}', targetLbl)
          : (dict.tt_nav_forward || 'İleri (Alt+→)');
      } else {
        delete fwdBtn.dataset.tooltip;
      }
      if (typeof window.refreshActiveTooltip === 'function') {
        window.refreshActiveTooltip(fwdBtn);
      }
    }
  }

  function restoreEntry(entry) {
    isRestoring = true;
    try {
      if (typeof window.closeCustomSelectMenu === 'function') {
        window.closeCustomSelectMenu();
      }
      if (entry.type === 'game') {
        if (typeof selectGame === 'function') {
          selectGame(entry.gameId, { fromHistory: true });
        }
      } else if (entry.type === 'stats') {
        if (typeof window.navigateToStatsState === 'function') {
          window.navigateToStatsState(
            { gameFilter: entry.gameFilter, kpiDetail: entry.kpiDetail },
            { fromHistory: true }
          );
        } else if (typeof window.openStatsPage === 'function') {
          window.openStatsPage({ fromHistory: true });
        }
      }
    } finally {
      isRestoring = false;
    }
  }

  function go(step) {
    if (document.querySelector('.overlay.open')) return false;
    if (window.isRecordingOverlayHotkey?.()) return false;
    const targetIdx = findTargetIndex(step);
    if (targetIdx < 0) return false;
    index = targetIdx;
    restoreEntry(entries[index]);
    updateButtons();
    return true;
  }

  const api = {
    push(raw) {
      if (isRestoring) return;
      const entry = normalizeEntry(raw);
      if (!entry || !isValidEntry(entry)) return;
      if (index >= 0 && isSameEntry(entries[index], entry)) {
        updateButtons();
        return;
      }
      if (index < entries.length - 1) {
        entries = entries.slice(0, index + 1);
      }
      entries.push(entry);
      if (entries.length > MAX_ENTRIES) {
        entries.shift();
      }
      index = entries.length - 1;
      updateButtons();
    },
    back() {
      return go(-1);
    },
    forward() {
      return go(1);
    },
    canBack() {
      return findTargetIndex(-1) >= 0;
    },
    canForward() {
      return findTargetIndex(1) >= 0;
    },
    prune() {
      const next = [];
      let nextIdx = -1;
      for (let i = 0; i < entries.length; i++) {
        let e = entries[i];
        if (!isValidEntry(e)) continue;
        if (e.type === 'stats' && e.gameFilter !== 'all' && !(typeof gameById === 'function' && gameById(e.gameFilter))) {
          e = { ...e, gameFilter: 'all' };
        }
        if (next.length && isSameEntry(next[next.length - 1], e)) {
          if (i <= index) nextIdx = next.length - 1;
          continue;
        }
        next.push(e);
        if (i <= index) nextIdx = next.length - 1;
      }
      entries = next;
      index = entries.length ? Math.max(0, Math.min(nextIdx, entries.length - 1)) : -1;
      updateButtons();
    },
    clear() {
      entries = [];
      index = -1;
      updateButtons();
    },
    refreshUI: updateButtons
  };

  window.appNavHistory = api;

  $('navBackBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    api.back();
  });
  $('navForwardBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    api.forward();
  });

  // Keyboard shortcuts: Alt+Left / Alt+Right and dedicated BrowserBack / BrowserForward keys
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('.overlay.open') || window.isRecordingOverlayHotkey?.()) return;
    if (e.key === 'BrowserBack' || e.key === 'BrowserForward') {
      if (Date.now() - lastNavCmdTs < 80) return;
      e.preventDefault();
      if (e.key === 'BrowserBack') api.back();
      else api.forward();
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const t = e.target;
      const isEditable = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (isEditable) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        api.back();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        api.forward();
      }
    }
  });

  // Mouse side buttons (XButton1 / XButton2) via Electron app-command or browser mouseup fallback
  if (isElectron && window.electronAPI?.onNavCommand) {
    window.electronAPI.onNavCommand((dir) => {
      lastNavCmdTs = Date.now();
      if (dir === 'back') api.back();
      else if (dir === 'forward') api.forward();
    });
  } else {
    window.addEventListener('mouseup', (e) => {
      if (e.button === 3) {
        e.preventDefault();
        api.back();
      } else if (e.button === 4) {
        e.preventDefault();
        api.forward();
      }
    });
  }

  updateButtons();
}

// ─── Init ─────────────────────────────────────────────────────────────────────
async function init() {
  await loadSettings();
  if (typeof applyAppTheme === 'function') applyAppTheme(settings.theme);
  await loadGames();
  applyLanguage();
  applySidebarState();
  initTooltip();
  initCustomSelects();
  initNavHistory();
  if (typeof window.updateOverlayTitlebarBtn === 'function') {
    window.updateOverlayTitlebarBtn();
  }
  if (typeof syncOverlayStatus === 'function') {
    syncOverlayStatus();
  }
  
  // Fetch and display dynamic app version in settings
  if (isElectron) {
    try {
      const version = await window.electronAPI.getAppVersion();
      if (version) {
        const versionEl = $('appVersion');
        if (versionEl) versionEl.textContent = version;
      }
    } catch (e) {
      console.error('Failed to get app version:', e);
    }
  }

  // Sync startup settings on launch
  if (isElectron && settings.startMinimized !== undefined) {
    window.electronAPI.setStartup(settings.startMinimized, settings.startMinimized);
  }

  // Bind external links
  const githubLink = $('githubLink');
  if (githubLink) {
    githubLink.addEventListener('click', () => {
      const url = githubLink.dataset.url;
      if (isElectron && url) {
        window.electronAPI.openExternal(url);
      }
    });
  }

  const hadState = await loadState();
  const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
  if (hadState && activeGameId && gameById(activeGameId)) {
    startTicking();
    selectGame(activeGameId);
    toast(dict.toast_prev_session_resumed);
  } else {
    renderSidebar();
    if (games.length) {
      // Son oynanan oyunu bul (en yüksek session start timestamp'i)
      let lastPlayedGame = null;
      let lastTs = -1;
      for (const g of games) {
        if (g.sessions && g.sessions.length) {
          const latestSession = g.sessions.reduce((a, s) => {
            const ts = s.startTs ? new Date(s.startTs).getTime() : 0;
            return ts > a ? ts : a;
          }, 0);
          if (latestSession > lastTs) {
            lastTs = latestSession;
            lastPlayedGame = g;
          }
        }
      }
      selectGame(lastPlayedGame ? lastPlayedGame.id : games[0].id);
    }
  }

  appInitialized = true;
  updateWatchState();

  syncMissingCoverColors();

  // Auto Updater event binding & click listener
  if (isElectron) {
    const btnCheckUpdate = $('btnCheckUpdate');

    if (btnCheckUpdate) {
      btnCheckUpdate.addEventListener('click', () => {
        if (window.updateDownloadedState) {
          window.lastUpdateStatus = { status: 'installing' };
          renderUpdateStatus();
          window.electronAPI.quitAndInstall();
          return;
        }
        btnCheckUpdate.disabled = true;
        window.lastUpdateStatus = { status: 'checking' };
        renderUpdateStatus();
        window.electronAPI.checkForUpdates();
      });
    }

    const btnUpdate = $('btnUpdate');
    if (btnUpdate) {
      btnUpdate.addEventListener('click', () => {
        if (window.updateDownloadedState && isElectron) {
          const dict = TRANSLATIONS[settings.lang || 'tr'] || TRANSLATIONS.tr;
          showConfirm(dict.confirm_update_title, dict.confirm_update_text, () => {
            window.lastUpdateStatus = { status: 'installing' };
            renderUpdateStatus();
            window.electronAPI.quitAndInstall();
          });
        }
      });
    }

    window.electronAPI.onUpdateStatus((data) => {
      window.lastUpdateStatus = data;
      renderUpdateStatus();
    });
  }
}
init();
