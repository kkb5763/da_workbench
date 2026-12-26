/* ==========================================================================
   DA Workbench — Application Entry Point & Shell Orchestrator
   Initializes storage.js, ddl.js, queries.js on DOMContentLoaded,
   wires top header tabs, theme toggle, JSON backup/restore modal,
   and triggers instant re-rendering across all tabs without page reload.
   Zero-Build Vanilla JS (No ES Modules, No External Dependencies)
   Namespace: window.DAApp.app / window.DAApp.ui
   ========================================================================== */

(function (global) {
  'use strict';

  var DAApp = (global.DAApp = global.DAApp || {});

  var pendingImportPayload = null;
  var isAppInitialized = false;

  /* ------------------------------------------------------------------------
     1. Formatting & Non-Blocking Toast Utility
     ------------------------------------------------------------------------ */

  function pad2(num) {
    return num < 10 ? '0' + num : String(num);
  }

  function formatDisplayDateTime(isoString) {
    if (!isoString) {
      return '기록 없음';
    }
    var date = new Date(isoString);
    if (isNaN(date.getTime())) {
      return '기록 없음';
    }
    return (
      date.getFullYear() +
      '-' +
      pad2(date.getMonth() + 1) +
      '-' +
      pad2(date.getDate()) +
      ' ' +
      pad2(date.getHours()) +
      ':' +
      pad2(date.getMinutes())
    );
  }

  function showToast(message, variant) {
    var region = document.getElementById('toast-region');
    if (!region) {
      return;
    }

    var toast = document.createElement('div');
    toast.className = 'toast' + (variant ? ' toast--' + variant : '');
    toast.textContent = message;
    region.appendChild(toast);

    setTimeout(function () {
      if (toast.parentNode === region) {
        region.removeChild(toast);
      }
    }, 3600);
  }

  /* ------------------------------------------------------------------------
     2. Theme & Top-Level Tab Controller
     ------------------------------------------------------------------------ */

  function applyTheme(theme, persist) {
    var resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);

    var toggleBtn = document.getElementById('btn-theme-toggle');
    if (toggleBtn) {
      toggleBtn.textContent = resolved === 'dark' ? '라이트 모드' : '다크 모드';
      toggleBtn.setAttribute('aria-pressed', resolved === 'dark' ? 'true' : 'false');
    }

    if (persist && DAApp.storage && typeof DAApp.storage.updateState === 'function') {
      DAApp.storage.updateState(function (draft) {
        draft.settings.theme = resolved;
        return draft;
      });
    }
  }

  function switchTab(tabId, persist) {
    var target = tabId === 'queries' ? 'queries' : 'ddl';
    var buttons = document.querySelectorAll('.tab-btn[data-tab]');
    var panels = document.querySelectorAll('.tab-panel[data-tab-panel]');

    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      var isTarget = btn.getAttribute('data-tab') === target;
      btn.classList.toggle('is-active', isTarget);
      btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
    }

    for (var j = 0; j < panels.length; j++) {
      var panel = panels[j];
      var isPanelTarget = panel.getAttribute('data-tab-panel') === target;
      panel.classList.toggle('is-active', isPanelTarget);
      panel.hidden = !isPanelTarget;
    }

    if (persist && DAApp.storage && typeof DAApp.storage.updateState === 'function') {
      DAApp.storage.updateState(function (draft) {
        draft.settings.activeTab = target;
        return draft;
      });
    }
  }

  /* ------------------------------------------------------------------------
     3. Storage Summary & File System Access Indicator
     ------------------------------------------------------------------------ */

  function updateFsLinkedIndicator() {
    var storage = DAApp.storage;
    var indicator = document.getElementById('fs-linked-indicator');
    var saveBtn = document.getElementById('btn-backup-save');
    var linkedName =
      storage && storage.fsAccess ? storage.fsAccess.getLinkedFileName() : null;

    if (indicator) {
      if (linkedName) {
        indicator.textContent = '연결됨: ' + linkedName;
        indicator.hidden = false;
      } else {
        indicator.textContent = '';
        indicator.hidden = true;
      }
    }

    if (saveBtn) {
      if (linkedName) {
        saveBtn.title = '연결된 원본 파일(' + linkedName + ')에 직접 덮어쓰기 저장합니다';
      } else {
        saveBtn.title = '현재 워크벤치 데이터를 JSON 파일로 백업 저장';
      }
    }
  }

  function renderStorageSummary(stateSnapshot) {
    var storage = DAApp.storage;
    var snapshot = stateSnapshot || (storage ? storage.loadState() : null);
    if (!snapshot) {
      return;
    }

    var formattedBackup = formatDisplayDateTime(
      snapshot.meta ? snapshot.meta.lastBackupAt : null
    );
    var lastBackupEl = document.querySelector('[data-stat="last-backup"]');
    var lastBackupQueriesEl = document.querySelector('[data-stat="last-backup-queries"]');

    if (lastBackupEl) {
      lastBackupEl.textContent = formattedBackup;
    }
    if (lastBackupQueriesEl) {
      lastBackupQueriesEl.textContent = formattedBackup;
    }

    updateFsLinkedIndicator();
  }

  /* ------------------------------------------------------------------------
     4. Backup Save & Restore Modal (Overwrite / Merge + Instant Re-render)
     ------------------------------------------------------------------------ */

  function setImportError(message) {
    var errEl = document.getElementById('import-error');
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

  function renderImportPreview(result) {
    var previewBox = document.getElementById('import-preview');
    var filenameEl = document.getElementById('import-preview-filename');
    var metaEl = document.getElementById('import-preview-meta');
    var confirmBtn = document.getElementById('btn-import-confirm');

    if (!previewBox || !filenameEl || !metaEl || !confirmBtn) {
      return;
    }

    if (!result) {
      previewBox.hidden = true;
      confirmBtn.disabled = true;
      return;
    }

    filenameEl.textContent = result.fileName;
    metaEl.textContent = '';

    var ddlLabel = result.summary.hasDraft
      ? 'DDL 작업초안 포함'
      : 'DDL 템플릿 ' + result.summary.ddlCount + '건';

    var items = [
      '백업 일시 ' + formatDisplayDateTime(result.exportedAt),
      ddlLabel,
      '성능 쿼리 ' + result.summary.queriesCount + '건'
    ];

    for (var i = 0; i < items.length; i++) {
      if (i > 0) {
        var sep = document.createElement('span');
        sep.className = 'meta-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        metaEl.appendChild(sep);
      }
      var span = document.createElement('span');
      span.textContent = items[i];
      metaEl.appendChild(span);
    }

    previewBox.hidden = false;
    confirmBtn.disabled = false;
  }

  function resetImportModalState() {
    pendingImportPayload = null;
    var fileInput = document.getElementById('input-backup-file');
    if (fileInput) {
      fileInput.value = '';
    }
    var mergeRadio = document.getElementById('mode-merge');
    if (mergeRadio) {
      mergeRadio.checked = true;
    }
    setImportError('');
    renderImportPreview(null);
    updateFsLinkedIndicator();
  }

  function openImportModal() {
    var modal = document.getElementById('modal-import');
    if (!modal) {
      return;
    }
    resetImportModalState();
    modal.hidden = false;

    var fileInput = document.getElementById('input-backup-file');
    if (fileInput) {
      fileInput.focus();
    }
  }

  function closeImportModal() {
    var modal = document.getElementById('modal-import');
    if (!modal) {
      return;
    }
    modal.hidden = true;
    resetImportModalState();
  }

  function handleSaveBackupClick() {
    var storage = DAApp.storage;
    if (!storage) {
      return;
    }

    if (storage.fsAccess && storage.fsAccess.isSupported() && storage.fsAccess.hasLinkedFile()) {
      storage.fsAccess
        .saveDirectToLinkedFile()
        .then(function (res) {
          showToast('연결된 파일(' + res.filename + ')에 직접 백업을 덮어썼습니다.', 'success');
        })
        .catch(function (err) {
          if (err && err.name === 'AbortError') {
            return;
          }
          showToast(
            err && err.message ? err.message : '직접 파일 저장 중 오류가 발생했습니다.',
            'error'
          );
        });
      return;
    }

    try {
      var result = storage.exportBackup();
      showToast('백업 파일(' + result.filename + ')이 저장되었습니다.', 'success');
    } catch (err) {
      showToast(err && err.message ? err.message : '백업 저장에 실패했습니다.', 'error');
    }
  }

  /**
   * 백업 불러오기 완료 시 페이지 새로고침 없이 DDL 화면과 쿼리 목록 화면을 즉시 리렌더링합니다.
   */
  function refreshAllViews(restoredState) {
    var state = restoredState || (DAApp.storage ? DAApp.storage.loadState() : null);
    if (!state) {
      return;
    }

    if (state.settings && state.settings.theme) {
      applyTheme(state.settings.theme, false);
    }

    renderStorageSummary(state);

    if (DAApp.ddl && typeof DAApp.ddl.refreshFromStorage === 'function') {
      DAApp.ddl.refreshFromStorage(state);
    }

    if (DAApp.queries && typeof DAApp.queries.refreshFromStorage === 'function') {
      DAApp.queries.refreshFromStorage(state);
    }
  }

  function handleConfirmImportClick() {
    var storage = DAApp.storage;
    if (!storage) {
      return;
    }

    if (!pendingImportPayload) {
      setImportError('먼저 유효한 JSON 백업 파일을 선택해 주세요.');
      return;
    }

    var checkedRadio = document.querySelector('input[name="import-mode"]:checked');
    var mode = checkedRadio ? checkedRadio.value : 'merge';

    try {
      var outcome = storage.importBackup(pendingImportPayload.data, mode);
      closeImportModal();

      // 새로고침 없이 모든 탭(DDL 생성기 + 성능 쿼리 모음집) 즉시 리렌더링
      refreshAllViews(outcome.state);

      if (outcome.mode === 'overwrite') {
        showToast(
          '전체 덮어쓰기가 완료되었습니다. (쿼리 ' +
            outcome.report.totalQueries +
            '건 반영)',
          'success'
        );
      } else {
        showToast(
          '병합이 완료되었습니다. (신규 쿼리 ' +
            outcome.report.queriesAdded +
            '건 추가, 갱신 ' +
            outcome.report.queriesUpdated +
            '건)',
          'success'
        );
      }
    } catch (err) {
      setImportError(err && err.message ? err.message : '백업 복원에 실패했습니다.');
    }
  }

  /* ------------------------------------------------------------------------
     5. Event Binding & Master Initialization
     ------------------------------------------------------------------------ */

  function bindGlobalEvents() {
    var storage = DAApp.storage;

    // 상단 탭 전환 버튼 및 키보드 좌우 방향키 지원
    var tabButtons = document.querySelectorAll('.tab-btn[data-tab]');
    for (var i = 0; i < tabButtons.length; i++) {
      tabButtons[i].addEventListener('click', function (event) {
        var targetTab = event.currentTarget.getAttribute('data-tab');
        switchTab(targetTab, true);
      });

      tabButtons[i].addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
          return;
        }
        event.preventDefault();
        var nextIndex = event.key === 'ArrowRight' ? 1 : 0;
        if (tabButtons[nextIndex]) {
          tabButtons[nextIndex].focus();
          switchTab(tabButtons[nextIndex].getAttribute('data-tab'), true);
        }
      });
    }

    // 라이트/다크 테마 전환
    var themeBtn = document.getElementById('btn-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var currentTheme = document.documentElement.getAttribute('data-theme');
        applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true);
      });
    }

    // 백업 저장(.json)
    var saveBtn = document.getElementById('btn-backup-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', handleSaveBackupClick);
    }

    // 백업 불러오기(.json) 모달 열기/닫기
    var loadBtn = document.getElementById('btn-backup-load');
    var closeBtn = document.getElementById('btn-modal-import-close');
    var cancelBtn = document.getElementById('btn-import-cancel');
    var modalBackdrop = document.getElementById('modal-import');

    if (loadBtn) {
      loadBtn.addEventListener('click', openImportModal);
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', closeImportModal);
    }
    if (cancelBtn) {
      cancelBtn.addEventListener('click', closeImportModal);
    }
    if (modalBackdrop) {
      modalBackdrop.addEventListener('click', function (event) {
        if (event.target === modalBackdrop) {
          closeImportModal();
        }
      });
    }

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && modalBackdrop && !modalBackdrop.hidden) {
        closeImportModal();
      }
    });

    // 일반 FileReader 파일 선택
    var fileInput = document.getElementById('input-backup-file');
    if (fileInput && storage) {
      fileInput.addEventListener('change', function (event) {
        var files = event.target.files;
        setImportError('');
        pendingImportPayload = null;
        renderImportPreview(null);

        if (!files || !files.length) {
          return;
        }

        storage
          .readBackupFile(files[0])
          .then(function (parsed) {
            if (storage.fsAccess) {
              storage.fsAccess.clearLinkedFile();
              updateFsLinkedIndicator();
            }
            pendingImportPayload = parsed;
            renderImportPreview(parsed);
          })
          .catch(function (err) {
            setImportError(err && err.message ? err.message : '파일을 읽을 수 없습니다.');
          });
      });
    }

    // Chrome/Edge HTTPS 환경 File System Access API 선택 지원
    var fsOpenBtn = document.getElementById('btn-fs-open');
    var fsHint = document.getElementById('fs-capability-hint');
    if (fsOpenBtn && storage && storage.fsAccess && storage.fsAccess.isSupported()) {
      fsOpenBtn.hidden = false;
      if (fsHint) {
        fsHint.textContent =
          '일반 파일 선택 또는 [원본 파일 연결 열기]를 사용할 수 있습니다. 원본 파일을 연결하면 이후 백업 저장 시 해당 파일에 직접 덮어씁니다.';
      }
      fsOpenBtn.addEventListener('click', function () {
        setImportError('');
        storage.fsAccess
          .openLinkedBackupFile()
          .then(function (parsed) {
            pendingImportPayload = parsed;
            renderImportPreview(parsed);
            updateFsLinkedIndicator();
          })
          .catch(function (err) {
            if (err && err.name === 'AbortError') {
              return;
            }
            setImportError(err && err.message ? err.message : '파일을 열지 못했습니다.');
          });
      });
    }

    // 백업 불러오기 적용 버튼
    var confirmBtn = document.getElementById('btn-import-confirm');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', handleConfirmImportClick);
    }
  }

  function bootstrapApp() {
    if (isAppInitialized) {
      return;
    }
    isAppInitialized = true;

    // 1) storage.js 초기화 및 초기 상태 로드
    var initialState =
      DAApp.storage && typeof DAApp.storage.init === 'function'
        ? DAApp.storage.init()
        : null;

    // 2) 테마·활성 탭·백업 메타 상태 반영
    if (initialState && initialState.settings) {
      applyTheme(initialState.settings.theme, false);
      switchTab(initialState.settings.activeTab, false);
    }
    renderStorageSummary(initialState);

    // 3) 하위 기능 모듈 초기화 (ddl.js, queries.js)
    if (DAApp.ddl && typeof DAApp.ddl.init === 'function') {
      DAApp.ddl.init();
    }
    if (DAApp.queries && typeof DAApp.queries.init === 'function') {
      DAApp.queries.init();
    }

    // 4) 저장소 변경 시 상단/하단 백업 메타 표시 동기화
    if (DAApp.storage && typeof DAApp.storage.subscribe === 'function') {
      DAApp.storage.subscribe(function (updatedState) {
        renderStorageSummary(updatedState);
      });
    }

    // 5) 전역 헤더 탭 및 백업/복원 모달 이벤트 연결
    bindGlobalEvents();
  }

  DAApp.ui = {
    switchTab: switchTab,
    applyTheme: applyTheme,
    showToast: showToast,
    openImportModal: openImportModal,
    closeImportModal: closeImportModal
  };

  DAApp.app = {
    init: bootstrapApp,
    refreshAllViews: refreshAllViews
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapApp);
  } else {
    bootstrapApp();
  }
})(window);
