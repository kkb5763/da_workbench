/* ==========================================================================
   DA Workbench — Tab 2: Performance Diagnostic Query Library (20 Presets)
   Zero-Build Vanilla JS (No ES Modules, No External Dependencies)
   Namespace: window.DAApp.queries
   ========================================================================== */

(function (global) {
  'use strict';

  var DAApp = (global.DAApp = global.DAApp || {});

  var VAR_PATTERN = /\{\{\s*([A-Za-z0-9_가-힣.-]+)\s*\}\}/g;

  // 이전 9종 초기 샘플에서 20종 기본 세트로 자동 전환 판별용 ID 목록
  var LEGACY_DEFAULT_IDS = {
    'ora-lock-session': true,
    'ora-tablespace-usage': true,
    'ora-top-slow-sql': true,
    'tib-lock-session': true,
    'tib-tablespace-segment': true,
    'tib-index-stats': true,
    'mys-lock-trx': true,
    'mys-table-storage': true,
    'mys-top-slow-sql': true
  };

  var queriesList = [];
  var selectedQueryId = null;
  var isInternalSave = false;

  /** @type {Record<string, Record<string, string>>} */
  var varValuesByQueryId = Object.create(null);

  var filters = {
    search: '',
    dbms: 'ALL',
    category: 'ALL',
    favoritesOnly: false
  };

  var deleteArmedTimer = null;
  var isDeleteArmed = false;

  var restoreArmedTimer = null;
  var isRestoreArmed = false;

  /* ------------------------------------------------------------------------
     1. Normalization, Smart Variable Defaults & Persistence
     ------------------------------------------------------------------------ */

  function cloneArray(items) {
    return JSON.parse(JSON.stringify(items || []));
  }

  function generateQueryId() {
    return (
      'qry-' +
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2, 7)
    );
  }

  function normalizeTags(rawTags) {
    if (Array.isArray(rawTags)) {
      return rawTags
        .map(function (t) {
          return String(t || '').trim();
        })
        .filter(function (t) {
          return t !== '';
        });
    }
    if (typeof rawTags === 'string') {
      return rawTags
        .split(',')
        .map(function (t) {
          return t.trim();
        })
        .filter(function (t) {
          return t !== '';
        });
    }
    return [];
  }

  function normalizeQuery(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    return {
      id: typeof src.id === 'string' && src.id.trim() ? src.id.trim() : generateQueryId(),
      dbms: typeof src.dbms === 'string' && src.dbms.trim() ? src.dbms.trim() : 'Oracle',
      category:
        typeof src.category === 'string' && src.category.trim()
          ? src.category.trim()
          : '세션/락',
      title: typeof src.title === 'string' ? src.title.trim() : '제목 없음',
      description: typeof src.description === 'string' ? src.description.trim() : '',
      sql: typeof src.sql === 'string' ? src.sql : '',
      tags: normalizeTags(src.tags),
      isFavorite: Boolean(src.isFavorite),
      updatedAt:
        typeof src.updatedAt === 'string' && src.updatedAt
          ? src.updatedAt
          : new Date().toISOString()
    };
  }

  function getDefaultQueries() {
    if (Array.isArray(DAApp.DEFAULT_QUERIES)) {
      return cloneArray(DAApp.DEFAULT_QUERIES).map(normalizeQuery);
    }
    return [];
  }

  function extractTemplateVariables(sqlText) {
    var source = String(sqlText || '');
    var seen = Object.create(null);
    var ordered = [];
    var match;

    VAR_PATTERN.lastIndex = 0;
    while ((match = VAR_PATTERN.exec(source)) !== null) {
      var varName = match[1];
      if (!seen[varName]) {
        seen[varName] = true;
        ordered.push(varName);
      }
    }
    return ordered;
  }

  /**
   * 변수명과 대상 DBMS에 맞는 실무 기본값/추천값을 반환합니다.
   * (예: TOP_N=20, MIN_SEC=5, SCHEMA=public/APP_USER/app_db)
   */
  function getSuggestedVariableValue(varName, dbms) {
    var key = String(varName || '').trim().toUpperCase();
    var targetDbms = String(dbms || '').toLowerCase();

    if (key === 'TOP_N' || key === 'LIMIT' || key === 'ROW_LIMIT') {
      return '20';
    }
    if (key === 'MIN_SEC' || key === 'WAIT_SEC' || key === 'THRESHOLD_SEC') {
      return '5';
    }
    if (key === 'MIN_USAGE_PCT' || key === 'USAGE_PCT') {
      return '80';
    }
    if (key === 'SCHEMA' || key === 'OWNER' || key === 'PARSING_SCHEMA') {
      if (targetDbms === 'postgresql') return 'public';
      if (targetDbms === 'mysql') return 'app_db';
      return 'APP_USER';
    }
    if (key === 'TABLE_NAME' || key === 'TABLE') {
      if (targetDbms === 'postgresql' || targetDbms === 'mysql') {
        return 'tb_order_mst';
      }
      return 'TB_ORDER_MST';
    }
    return '';
  }

  function ensureInitialVarValues(queryItem, vars, fillAllSuggestions) {
    if (!queryItem) {
      return Object.create(null);
    }
    if (!varValuesByQueryId[queryItem.id] || fillAllSuggestions) {
      var map = varValuesByQueryId[queryItem.id] || Object.create(null);
      for (var i = 0; i < vars.length; i++) {
        var varName = vars[i];
        var upper = varName.toUpperCase();
        var suggested = getSuggestedVariableValue(varName, queryItem.dbms);

        // 최초 진입 시에는 수치형 임계값(TOP_N=20, MIN_SEC=5 등)을 자동 프리필하고,
        // [기본값 채우기] 클릭 시에는 SCHEMA/TABLE_NAME까지 모든 추천값을 채워줍니다.
        if (fillAllSuggestions) {
          if (suggested) {
            map[varName] = suggested;
          }
        } else if (
          map[varName] === undefined &&
          (upper === 'TOP_N' || upper === 'MIN_SEC' || upper === 'MIN_USAGE_PCT')
        ) {
          map[varName] = suggested;
        }
      }
      varValuesByQueryId[queryItem.id] = map;
    }
    return varValuesByQueryId[queryItem.id];
  }

  function renderSubstitutedSql(sqlText, valuesMap) {
    var source = String(sqlText || '');
    var values = valuesMap || Object.create(null);

    VAR_PATTERN.lastIndex = 0;
    return source.replace(VAR_PATTERN, function (fullMatch, varName) {
      var val = values[varName];
      if (typeof val === 'string' && val.trim() !== '') {
        return val;
      }
      return fullMatch;
    });
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatShortDate(isoStr) {
    if (!isoStr) {
      return '-';
    }
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) {
      return '-';
    }
    return (
      d.getFullYear() +
      '-' +
      pad2(d.getMonth() + 1) +
      '-' +
      pad2(d.getDate())
    );
  }

  function persistQueries() {
    if (!DAApp.storage || typeof DAApp.storage.updateState !== 'function') {
      return;
    }

    isInternalSave = true;
    try {
      DAApp.storage.updateState(function (state) {
        state.queries = cloneArray(queriesList);
        return state;
      });
    } catch (err) {
      if (DAApp.ui && DAApp.ui.showToast) {
        DAApp.ui.showToast(err.message || '쿼리 저장 중 오류가 발생했습니다.', 'error');
      }
    } finally {
      isInternalSave = false;
    }
  }

  function isUntouchedLegacySeed(list) {
    if (!Array.isArray(list) || list.length !== 9) {
      return false;
    }
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (
        !item ||
        !LEGACY_DEFAULT_IDS[item.id] ||
        typeof item.updatedAt !== 'string' ||
        item.updatedAt.indexOf('2026-01-15T09:') !== 0
      ) {
        return false;
      }
    }
    return true;
  }

  function loadInitialQueries() {
    if (!DAApp.storage || typeof DAApp.storage.loadState !== 'function') {
      queriesList = getDefaultQueries();
      return;
    }

    var state = DAApp.storage.loadState();
    var stored = Array.isArray(state.queries) ? state.queries : [];

    if (stored.length === 0 || isUntouchedLegacySeed(stored)) {
      queriesList = getDefaultQueries();
      if (queriesList.length > 0) {
        persistQueries();
      }
    } else {
      queriesList = stored.map(normalizeQuery);
    }
  }

  /* ------------------------------------------------------------------------
     2. Filtering & Selection Helpers
     ------------------------------------------------------------------------ */

  function getFilteredQueries() {
    var keyword = filters.search.trim().toLowerCase();

    return queriesList.filter(function (item) {
      if (filters.dbms !== 'ALL' && item.dbms !== filters.dbms) {
        return false;
      }
      if (filters.category !== 'ALL' && item.category !== filters.category) {
        return false;
      }
      if (filters.favoritesOnly && !item.isFavorite) {
        return false;
      }
      if (keyword) {
        var haystack = [
          item.title,
          item.description,
          item.dbms,
          item.category,
          item.tags.join(' '),
          item.sql
        ]
          .join('\n')
          .toLowerCase();
        if (haystack.indexOf(keyword) === -1) {
          return false;
        }
      }
      return true;
    });
  }

  function findQueryById(id) {
    for (var i = 0; i < queriesList.length; i++) {
      if (queriesList[i].id === id) {
        return queriesList[i];
      }
    }
    return null;
  }

  function ensureValidSelection(filtered) {
    if (filtered.length === 0) {
      selectedQueryId = null;
      return null;
    }

    for (var i = 0; i < filtered.length; i++) {
      if (filtered[i].id === selectedQueryId) {
        return filtered[i];
      }
    }

    selectedQueryId = filtered[0].id;
    return filtered[0];
  }

  /* ------------------------------------------------------------------------
     3. Clipboard Utility (file:// Safe)
     ------------------------------------------------------------------------ */

  function copyTextToClipboard(text) {
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function' &&
      global.isSecureContext
    ) {
      return navigator.clipboard.writeText(text);
    }

    return new Promise(function (resolve, reject) {
      var temp = document.createElement('textarea');
      temp.value = text;
      temp.setAttribute('readonly', '');
      temp.style.position = 'fixed';
      temp.style.top = '-9999px';
      temp.style.left = '-9999px';
      document.body.appendChild(temp);
      temp.select();

      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(temp);
        if (ok) {
          resolve();
        } else {
          reject(new Error('클립보드 복사가 차단되었습니다.'));
        }
      } catch (err) {
        document.body.removeChild(temp);
        reject(err);
      }
    });
  }

  /* ------------------------------------------------------------------------
     4. Rendering: Stats, Left List, Right Detail & Dynamic Variables
     ------------------------------------------------------------------------ */

  function appendMetaItems(container, parts) {
    container.textContent = '';
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i]) {
        continue;
      }
      if (container.childNodes.length > 0) {
        var sep = document.createElement('span');
        sep.className = 'meta-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        container.appendChild(sep);
      }
      var span = document.createElement('span');
      span.textContent = parts[i];
      container.appendChild(span);
    }
  }

  function renderStats(filteredCount) {
    var totalEl = document.getElementById('queries-stat-total');
    var filteredEl = document.getElementById('queries-stat-filtered');
    var favEl = document.getElementById('queries-stat-favorites');
    var listCountEl = document.getElementById('queries-list-count-label');

    var favCount = 0;
    for (var i = 0; i < queriesList.length; i++) {
      if (queriesList[i].isFavorite) {
        favCount += 1;
      }
    }

    if (totalEl) totalEl.textContent = String(queriesList.length);
    if (filteredEl) filteredEl.textContent = String(filteredCount);
    if (favEl) favEl.textContent = String(favCount);
    if (listCountEl) listCountEl.textContent = filteredCount + '건';
  }

  function renderQueryList(filtered) {
    var listEl = document.getElementById('queries-list');
    if (!listEl) {
      return;
    }
    listEl.textContent = '';

    if (filtered.length === 0) {
      var emptyDiv = document.createElement('div');
      emptyDiv.className = 'query-list-empty';

      var msg = document.createElement('p');
      msg.textContent =
        queriesList.length === 0
          ? '저장된 쿼리가 없습니다. 새 쿼리를 추가하거나 기본 쿼리를 복원하세요.'
          : '조건에 일치하는 성능 쿼리가 없습니다.';
      emptyDiv.appendChild(msg);

      if (queriesList.length > 0) {
        var resetFilterBtn = document.createElement('button');
        resetFilterBtn.type = 'button';
        resetFilterBtn.className = 'btn btn-secondary btn-sm';
        resetFilterBtn.textContent = '필터 초기화';
        resetFilterBtn.addEventListener('click', resetAllFilters);
        emptyDiv.appendChild(resetFilterBtn);
      }

      listEl.appendChild(emptyDiv);
      return;
    }

    for (var i = 0; i < filtered.length; i++) {
      (function (item) {
        var isSelected = item.id === selectedQueryId;
        var row = document.createElement('div');
        row.className = 'query-list-item' + (isSelected ? ' is-selected' : '');
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        row.setAttribute('tabindex', '0');

        row.addEventListener('click', function () {
          if (selectedQueryId !== item.id) {
            selectedQueryId = item.id;
            disarmDeleteButton();
            renderAll();
          }
        });

        row.addEventListener('keydown', function (event) {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            selectedQueryId = item.id;
            disarmDeleteButton();
            renderAll();
          }
        });

        var main = document.createElement('div');
        main.className = 'query-item-main';

        var title = document.createElement('div');
        title.className = 'query-item-title';
        title.textContent = item.title;
        main.appendChild(title);

        var vars = extractTemplateVariables(item.sql);
        var metaDiv = document.createElement('div');
        metaDiv.className = 'meta-row query-item-meta';
        var metaParts = [item.dbms, item.category];
        if (vars.length > 0) {
          metaParts.push('변수 ' + vars.length + '개');
        }
        appendMetaItems(metaDiv, metaParts);
        main.appendChild(metaDiv);

        if (item.tags.length > 0) {
          var tagsDiv = document.createElement('div');
          tagsDiv.className = 'query-item-tags';
          tagsDiv.textContent = item.tags
            .map(function (t) {
              return '#' + t;
            })
            .join('  ');
          main.appendChild(tagsDiv);
        }

        row.appendChild(main);

        var favBtn = document.createElement('button');
        favBtn.type = 'button';
        favBtn.className = 'btn-fav-icon' + (item.isFavorite ? ' is-active' : '');
        favBtn.textContent = item.isFavorite ? '★' : '☆';
        favBtn.setAttribute(
          'aria-label',
          item.title + (item.isFavorite ? ' 즐겨찾기 해제' : ' 즐겨찾기 등록')
        );
        favBtn.setAttribute('aria-pressed', item.isFavorite ? 'true' : 'false');
        favBtn.title = item.isFavorite ? '즐겨찾기 해제' : '즐겨찾기 등록';
        favBtn.addEventListener('click', function (event) {
          event.stopPropagation();
          toggleFavorite(item.id);
        });

        row.appendChild(favBtn);
        listEl.appendChild(row);
      })(filtered[i]);
    }
  }

  function updateSubstitutedSqlPreview(queryItem) {
    var sqlEl = document.getElementById('query-detail-sql');
    var labelEl = document.getElementById('query-sql-label');
    var statusEl = document.getElementById('query-vars-status');

    if (!queryItem || !sqlEl) {
      return;
    }

    var vars = extractTemplateVariables(queryItem.sql);
    var values = varValuesByQueryId[queryItem.id] || Object.create(null);
    var filledCount = 0;

    for (var i = 0; i < vars.length; i++) {
      if (values[vars[i]] && values[vars[i]].trim() !== '') {
        filledCount += 1;
      }
    }

    var renderedSql = renderSubstitutedSql(queryItem.sql, values);
    sqlEl.textContent = renderedSql;

    if (statusEl && vars.length > 0) {
      statusEl.textContent = filledCount + ' / ' + vars.length + ' 치환됨';
    }

    if (labelEl) {
      if (vars.length === 0) {
        labelEl.textContent = '실행 SQL 미리보기';
      } else if (filledCount === vars.length) {
        labelEl.textContent = '치환 완료된 실행 SQL';
      } else {
        labelEl.textContent =
          '실행 SQL 미리보기 (미치환 변수 ' + (vars.length - filledCount) + '개)';
      }
    }
  }

  function renderDetailPanel(queryItem) {
    var emptyPanel = document.getElementById('query-detail-empty');
    var detailPanel = document.getElementById('query-detail-panel');

    if (!emptyPanel || !detailPanel) {
      return;
    }

    if (!queryItem) {
      emptyPanel.hidden = false;
      detailPanel.hidden = true;
      return;
    }

    emptyPanel.hidden = true;
    detailPanel.hidden = false;

    var titleEl = document.getElementById('query-detail-title');
    var metaEl = document.getElementById('query-detail-meta');
    var descEl = document.getElementById('query-detail-desc');
    var tagsEl = document.getElementById('query-detail-tags');
    var favBtn = document.getElementById('btn-query-detail-fav');

    if (titleEl) {
      titleEl.textContent = queryItem.title;
    }

    if (metaEl) {
      appendMetaItems(metaEl, [
        queryItem.dbms,
        queryItem.category,
        '수정일 ' + formatShortDate(queryItem.updatedAt)
      ]);
    }

    if (descEl) {
      descEl.textContent = queryItem.description || '등록된 설명이 없습니다.';
    }

    if (tagsEl) {
      if (queryItem.tags.length > 0) {
        tagsEl.hidden = false;
        appendMetaItems(
          tagsEl,
          queryItem.tags.map(function (t) {
            return '#' + t;
          })
        );
      } else {
        tagsEl.hidden = true;
        tagsEl.textContent = '';
      }
    }

    if (favBtn) {
      favBtn.textContent = queryItem.isFavorite ? '★ 즐겨찾기됨' : '☆ 즐겨찾기';
      favBtn.setAttribute('aria-pressed', queryItem.isFavorite ? 'true' : 'false');
      favBtn.classList.toggle('queries-fav-toggle', true);
      favBtn.classList.toggle('is-active', queryItem.isFavorite);
    }

    // Dynamic Variable Substitution Inputs with Suggested Defaults
    var varsSection = document.getElementById('query-vars-section');
    var varsGrid = document.getElementById('query-vars-grid');
    var vars = extractTemplateVariables(queryItem.sql);

    if (varsSection && varsGrid) {
      varsGrid.textContent = '';
      if (vars.length === 0) {
        varsSection.hidden = true;
      } else {
        varsSection.hidden = false;
        var currentValues = ensureInitialVarValues(queryItem, vars, false);

        for (var i = 0; i < vars.length; i++) {
          (function (varName) {
            var field = document.createElement('div');
            field.className = 'form-field';

            var inputId = 'query-var-input-' + varName;
            var suggested = getSuggestedVariableValue(varName, queryItem.dbms);

            var label = document.createElement('label');
            label.className = 'query-var-label';
            label.setAttribute('for', inputId);
            label.textContent = '{{' + varName + '}}';
            field.appendChild(label);

            var input = document.createElement('input');
            input.type = 'text';
            input.id = inputId;
            input.className = 'input mono';
            input.value = currentValues[varName] || '';
            input.placeholder = suggested
              ? '예: ' + suggested
              : varName + ' 값 입력';
            input.autocomplete = 'off';
            input.spellcheck = false;
            input.addEventListener('input', function (event) {
              currentValues[varName] = event.target.value;
              updateSubstitutedSqlPreview(queryItem);
            });
            field.appendChild(input);

            varsGrid.appendChild(field);
          })(vars[i]);
        }
      }
    }

    updateSubstitutedSqlPreview(queryItem);
  }

  function renderAll() {
    var filtered = getFilteredQueries();
    var selected = ensureValidSelection(filtered);
    renderStats(filtered.length);
    renderQueryList(filtered);
    renderDetailPanel(selected);
  }

  /* ------------------------------------------------------------------------
     5. CRUD Actions, Favorite Toggle & Default Restore
     ------------------------------------------------------------------------ */

  function toggleFavorite(queryId) {
    var target = findQueryById(queryId);
    if (!target) {
      return;
    }
    target.isFavorite = !target.isFavorite;
    target.updatedAt = new Date().toISOString();
    persistQueries();
    renderAll();
  }

  function resetAllFilters() {
    filters.search = '';
    filters.dbms = 'ALL';
    filters.category = 'ALL';
    filters.favoritesOnly = false;

    var searchInput = document.getElementById('queries-search-input');
    var dbmsSelect = document.getElementById('queries-filter-dbms');
    var categorySelect = document.getElementById('queries-filter-category');
    var favToggleBtn = document.getElementById('btn-queries-fav-only');

    if (searchInput) searchInput.value = '';
    if (dbmsSelect) dbmsSelect.value = 'ALL';
    if (categorySelect) categorySelect.value = 'ALL';
    if (favToggleBtn) {
      favToggleBtn.classList.remove('is-active');
      favToggleBtn.setAttribute('aria-pressed', 'false');
    }

    renderAll();
  }

  function disarmDeleteButton() {
    isDeleteArmed = false;
    if (deleteArmedTimer) {
      clearTimeout(deleteArmedTimer);
      deleteArmedTimer = null;
    }
    var delBtn = document.getElementById('btn-query-delete');
    if (delBtn) {
      delBtn.textContent = '삭제';
      delBtn.classList.remove('btn-reset-armed');
    }
  }

  function handleDeleteClick() {
    var selected = findQueryById(selectedQueryId);
    if (!selected) {
      return;
    }

    var delBtn = document.getElementById('btn-query-delete');
    if (!isDeleteArmed) {
      isDeleteArmed = true;
      if (delBtn) {
        delBtn.textContent = '삭제 확인';
        delBtn.classList.add('btn-reset-armed');
      }
      deleteArmedTimer = setTimeout(disarmDeleteButton, 3500);
      if (DAApp.ui && DAApp.ui.showToast) {
        DAApp.ui.showToast('쿼리를 삭제하려면 [삭제 확인] 버튼을 한 번 더 클릭하세요.', 'warning');
      }
      return;
    }

    disarmDeleteButton();
    var deletedTitle = selected.title;
    queriesList = queriesList.filter(function (q) {
      return q.id !== selected.id;
    });
    delete varValuesByQueryId[selected.id];
    selectedQueryId = null;

    persistQueries();
    renderAll();

    if (DAApp.ui && DAApp.ui.showToast) {
      DAApp.ui.showToast('"' + deletedTitle + '" 쿼리가 삭제되었습니다.', 'success');
    }
  }

  function disarmRestoreButton() {
    isRestoreArmed = false;
    if (restoreArmedTimer) {
      clearTimeout(restoreArmedTimer);
      restoreArmedTimer = null;
    }
    var restoreBtn = document.getElementById('btn-queries-restore-defaults');
    if (restoreBtn) {
      restoreBtn.textContent = '기본 쿼리 복원';
      restoreBtn.classList.remove('btn-reset-armed');
    }
  }

  function handleRestoreDefaultsClick() {
    var restoreBtn = document.getElementById('btn-queries-restore-defaults');
    var defaults = getDefaultQueries();

    if (!isRestoreArmed) {
      isRestoreArmed = true;
      if (restoreBtn) {
        restoreBtn.textContent = '복원 확인';
        restoreBtn.classList.add('btn-reset-armed');
      }
      restoreArmedTimer = setTimeout(disarmRestoreButton, 3500);
      if (DAApp.ui && DAApp.ui.showToast) {
        DAApp.ui.showToast(
          '기본 샘플 ' + defaults.length + '종을 복원합니다(사용자 추가 쿼리는 유지). 한 번 더 클릭하세요.',
          'warning'
        );
      }
      return;
    }

    disarmRestoreButton();
    var defaultById = Object.create(null);
    for (var i = 0; i < defaults.length; i++) {
      defaultById[defaults[i].id] = defaults[i];
    }

    // 사용자 정의 쿼리는 유지하고 기본 샘플 20종(및 구버전 기본 샘플 대체)을 원형으로 복원
    var customQueries = queriesList.filter(function (item) {
      return !defaultById[item.id] && !LEGACY_DEFAULT_IDS[item.id];
    });

    queriesList = defaults.concat(customQueries);
    if (!findQueryById(selectedQueryId) && queriesList.length > 0) {
      selectedQueryId = queriesList[0].id;
    }

    persistQueries();
    renderAll();

    if (DAApp.ui && DAApp.ui.showToast) {
      DAApp.ui.showToast(
        '기본 성능 쿼리 ' + defaults.length + '종(4개 DBMS)이 복원되었습니다.',
        'success'
      );
    }
  }

  /* ------------------------------------------------------------------------
     6. Query Create / Edit Modal
     ------------------------------------------------------------------------ */

  function setFormError(message) {
    var errEl = document.getElementById('query-form-error');
    if (!errEl) {
      return;
    }
    if (message) {
      errEl.textContent = message;
      errEl.hidden = false;
    } else {
      errEl.textContent = '';
      errEl.hidden = true;
    }
  }

  function updateFormDetectedVars() {
    var sqlEl = document.getElementById('query-form-sql');
    var labelEl = document.getElementById('query-form-vars-detected');
    if (!sqlEl || !labelEl) {
      return;
    }
    var vars = extractTemplateVariables(sqlEl.value);
    if (vars.length === 0) {
      labelEl.textContent = '감지된 변수 없음';
    } else {
      labelEl.textContent = '감지된 변수: ' + vars.join(', ');
    }
  }

  function openQueryEditorModal(queryToEdit) {
    var modal = document.getElementById('modal-query-editor');
    var titleEl = document.getElementById('modal-query-editor-title');
    var idInput = document.getElementById('query-form-id');
    var dbmsSelect = document.getElementById('query-form-dbms');
    var categorySelect = document.getElementById('query-form-category');
    var titleInput = document.getElementById('query-form-title');
    var descInput = document.getElementById('query-form-desc');
    var tagsInput = document.getElementById('query-form-tags');
    var sqlInput = document.getElementById('query-form-sql');
    var favCheckbox = document.getElementById('query-form-favorite');

    if (!modal || !titleInput || !sqlInput) {
      return;
    }

    setFormError('');

    if (queryToEdit) {
      if (titleEl) titleEl.textContent = '성능 쿼리 수정';
      if (idInput) idInput.value = queryToEdit.id;
      if (dbmsSelect) dbmsSelect.value = queryToEdit.dbms;
      if (categorySelect) categorySelect.value = queryToEdit.category;
      titleInput.value = queryToEdit.title;
      if (descInput) descInput.value = queryToEdit.description;
      if (tagsInput) tagsInput.value = queryToEdit.tags.join(', ');
      sqlInput.value = queryToEdit.sql;
      if (favCheckbox) favCheckbox.checked = Boolean(queryToEdit.isFavorite);
    } else {
      if (titleEl) titleEl.textContent = '새 쿼리 추가';
      if (idInput) idInput.value = '';
      if (dbmsSelect) {
        dbmsSelect.value = filters.dbms !== 'ALL' ? filters.dbms : 'PostgreSQL';
      }
      if (categorySelect) {
        categorySelect.value = filters.category !== 'ALL' ? filters.category : '세션/락';
      }
      titleInput.value = '';
      if (descInput) descInput.value = '';
      if (tagsInput) tagsInput.value = '';
      sqlInput.value = '';
      if (favCheckbox) favCheckbox.checked = false;
    }

    updateFormDetectedVars();
    modal.hidden = false;
    titleInput.focus();
  }

  function closeQueryEditorModal() {
    var modal = document.getElementById('modal-query-editor');
    if (modal) {
      modal.hidden = true;
    }
    setFormError('');
  }

  function handleQueryFormSubmit(event) {
    event.preventDefault();
    setFormError('');

    var idInput = document.getElementById('query-form-id');
    var dbmsSelect = document.getElementById('query-form-dbms');
    var categorySelect = document.getElementById('query-form-category');
    var titleInput = document.getElementById('query-form-title');
    var descInput = document.getElementById('query-form-desc');
    var tagsInput = document.getElementById('query-form-tags');
    var sqlInput = document.getElementById('query-form-sql');
    var favCheckbox = document.getElementById('query-form-favorite');

    var title = titleInput ? titleInput.value.trim() : '';
    var sql = sqlInput ? sqlInput.value.trim() : '';

    if (!title) {
      setFormError('쿼리 제목을 입력해 주세요.');
      if (titleInput) titleInput.focus();
      return;
    }
    if (!sql) {
      setFormError('SQL 본문을 입력해 주세요.');
      if (sqlInput) sqlInput.focus();
      return;
    }

    var existingId = idInput ? idInput.value.trim() : '';
    var nowIso = new Date().toISOString();

    var record = normalizeQuery({
      id: existingId || generateQueryId(),
      dbms: dbmsSelect ? dbmsSelect.value : 'PostgreSQL',
      category: categorySelect ? categorySelect.value : '세션/락',
      title: title,
      description: descInput ? descInput.value.trim() : '',
      sql: sql,
      tags: normalizeTags(tagsInput ? tagsInput.value : ''),
      isFavorite: favCheckbox ? favCheckbox.checked : false,
      updatedAt: nowIso
    });

    if (existingId) {
      var replaced = false;
      for (var i = 0; i < queriesList.length; i++) {
        if (queriesList[i].id === existingId) {
          queriesList[i] = record;
          replaced = true;
          break;
        }
      }
      if (!replaced) {
        queriesList.unshift(record);
      }
    } else {
      queriesList.unshift(record);
    }

    selectedQueryId = record.id;
    persistQueries();
    closeQueryEditorModal();
    renderAll();

    if (DAApp.ui && DAApp.ui.showToast) {
      DAApp.ui.showToast(
        existingId ? '쿼리가 수정되었습니다.' : '새 성능 쿼리가 추가되었습니다.',
        'success'
      );
    }
  }

  /* ------------------------------------------------------------------------
     7. Event Binding & Initialization
     ------------------------------------------------------------------------ */

  function bindEvents() {
    var searchInput = document.getElementById('queries-search-input');
    var dbmsSelect = document.getElementById('queries-filter-dbms');
    var categorySelect = document.getElementById('queries-filter-category');
    var favOnlyBtn = document.getElementById('btn-queries-fav-only');

    if (searchInput) {
      searchInput.addEventListener('input', function (event) {
        filters.search = event.target.value;
        renderAll();
      });
    }

    if (dbmsSelect) {
      dbmsSelect.addEventListener('change', function (event) {
        filters.dbms = event.target.value;
        renderAll();
      });
    }

    if (categorySelect) {
      categorySelect.addEventListener('change', function (event) {
        filters.category = event.target.value;
        renderAll();
      });
    }

    if (favOnlyBtn) {
      favOnlyBtn.addEventListener('click', function () {
        filters.favoritesOnly = !filters.favoritesOnly;
        favOnlyBtn.classList.toggle('is-active', filters.favoritesOnly);
        favOnlyBtn.setAttribute('aria-pressed', filters.favoritesOnly ? 'true' : 'false');
        renderAll();
      });
    }

    // Header actions
    var newBtn = document.getElementById('btn-query-new');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        openQueryEditorModal(null);
      });
    }

    var restoreBtn = document.getElementById('btn-queries-restore-defaults');
    if (restoreBtn) {
      restoreBtn.addEventListener('click', handleRestoreDefaultsClick);
    }

    // Detail actions
    var detailFavBtn = document.getElementById('btn-query-detail-fav');
    if (detailFavBtn) {
      detailFavBtn.addEventListener('click', function () {
        if (selectedQueryId) {
          toggleFavorite(selectedQueryId);
        }
      });
    }

    var editBtn = document.getElementById('btn-query-edit');
    if (editBtn) {
      editBtn.addEventListener('click', function () {
        var selected = findQueryById(selectedQueryId);
        if (selected) {
          openQueryEditorModal(selected);
        }
      });
    }

    var deleteBtn = document.getElementById('btn-query-delete');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', handleDeleteClick);
    }

    var fillDefaultVarsBtn = document.getElementById('btn-query-vars-defaults');
    if (fillDefaultVarsBtn) {
      fillDefaultVarsBtn.addEventListener('click', function () {
        var selected = findQueryById(selectedQueryId);
        if (!selected) {
          return;
        }
        var vars = extractTemplateVariables(selected.sql);
        ensureInitialVarValues(selected, vars, true);
        renderDetailPanel(selected);
      });
    }

    var clearVarsBtn = document.getElementById('btn-query-vars-clear');
    if (clearVarsBtn) {
      clearVarsBtn.addEventListener('click', function () {
        var selected = findQueryById(selectedQueryId);
        if (!selected) {
          return;
        }
        var emptyMap = Object.create(null);
        var vars = extractTemplateVariables(selected.sql);
        for (var i = 0; i < vars.length; i++) {
          emptyMap[vars[i]] = '';
        }
        varValuesByQueryId[selected.id] = emptyMap;
        renderDetailPanel(selected);
      });
    }

    var copySqlBtn = document.getElementById('btn-query-copy-sql');
    if (copySqlBtn) {
      copySqlBtn.addEventListener('click', function () {
        var selected = findQueryById(selectedQueryId);
        if (!selected) {
          return;
        }
        var values = varValuesByQueryId[selected.id] || Object.create(null);
        var finalSql = renderSubstitutedSql(selected.sql, values);
        copyTextToClipboard(finalSql)
          .then(function () {
            if (DAApp.ui && DAApp.ui.showToast) {
              DAApp.ui.showToast('치환된 SQL이 클립보드에 복사되었습니다.', 'success');
            }
          })
          .catch(function (err) {
            if (DAApp.ui && DAApp.ui.showToast) {
              DAApp.ui.showToast(
                err && err.message ? err.message : '클립보드 복사에 실패했습니다.',
                'error'
              );
            }
          });
      });
    }

    // Modal events
    var modal = document.getElementById('modal-query-editor');
    var closeBtn = document.getElementById('btn-modal-query-close');
    var cancelBtn = document.getElementById('btn-query-form-cancel');
    var form = document.getElementById('form-query-editor');
    var sqlTextarea = document.getElementById('query-form-sql');

    if (closeBtn) {
      closeBtn.addEventListener('click', closeQueryEditorModal);
    }
    if (cancelBtn) {
      cancelBtn.addEventListener('click', closeQueryEditorModal);
    }
    if (modal) {
      modal.addEventListener('click', function (event) {
        if (event.target === modal) {
          closeQueryEditorModal();
        }
      });
    }
    if (form) {
      form.addEventListener('submit', handleQueryFormSubmit);
    }
    if (sqlTextarea) {
      sqlTextarea.addEventListener('input', updateFormDetectedVars);
    }

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && modal && !modal.hidden) {
        closeQueryEditorModal();
      }
    });
  }

  var isInitialized = false;

  function refreshFromStorage(stateSnapshot) {
    var snapshot =
      stateSnapshot ||
      (DAApp.storage && typeof DAApp.storage.loadState === 'function'
        ? DAApp.storage.loadState()
        : null);

    disarmDeleteButton();
    disarmRestoreButton();

    queriesList =
      snapshot && Array.isArray(snapshot.queries)
        ? snapshot.queries.map(normalizeQuery)
        : [];
    renderAll();
  }

  function initQueriesModule() {
    if (isInitialized || !document.getElementById('tab-queries')) {
      return;
    }
    isInitialized = true;

    loadInitialQueries();
    bindEvents();
    renderAll();

    // 외부 저장소 변경 시 즉시 동기화
    if (DAApp.storage && typeof DAApp.storage.subscribe === 'function') {
      DAApp.storage.subscribe(function (nextState) {
        if (isInternalSave) {
          return;
        }
        refreshFromStorage(nextState);
      });
    }
  }

  DAApp.queries = {
    init: initQueriesModule,
    refreshFromStorage: refreshFromStorage,
    getAll: function () {
      return cloneArray(queriesList);
    },
    extractVariables: extractTemplateVariables,
    getSuggestedValue: getSuggestedVariableValue,
    substituteSql: renderSubstitutedSql,
    openCreateModal: function () {
      openQueryEditorModal(null);
    }
  };
})(window);
