/* ==========================================================================
   DA Workbench — Core Storage, JSON Backup/Restore & Shell Controller
   Zero-Build Vanilla JS (No ES Modules, No External Dependencies)
   Namespace: window.DAApp
   ========================================================================== */

(function (global) {
  'use strict';

  var DAApp = (global.DAApp = global.DAApp || {});

  var STORAGE_KEY = 'DA_WORKBENCH_DATA';
  var SCHEMA_VERSION = 1;
  var APP_NAME = 'DA Workbench';

  /** @type {Array<function(object): void>} */
  var stateListeners = [];

  /** @type {FileSystemFileHandle | null} */
  var linkedFileHandle = null;

  /* ------------------------------------------------------------------------
     1. Default Schema & Normalization
     ------------------------------------------------------------------------ */

  function createDefaultState() {
    return {
      version: SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
      meta: {
        lastBackupAt: null,
        lastImportAt: null
      },
      settings: {
        theme: 'light',
        activeTab: 'ddl',
        defaultDialect: 'postgresql'
      },
      ddl: {
        draft: null,
        templates: []
      },
      queries: []
    };
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function normalizeList(items) {
    if (!Array.isArray(items)) {
      return [];
    }
    return items.filter(function (item) {
      return isPlainObject(item);
    });
  }

  function normalizeState(raw) {
    var base = createDefaultState();
    if (!isPlainObject(raw)) {
      return base;
    }

    var meta = isPlainObject(raw.meta) ? raw.meta : {};
    var settings = isPlainObject(raw.settings) ? raw.settings : {};
    var ddl = isPlainObject(raw.ddl) ? raw.ddl : {};

    var theme =
      settings.theme === 'dark' || settings.theme === 'light'
        ? settings.theme
        : base.settings.theme;

    var activeTab =
      settings.activeTab === 'queries' || settings.activeTab === 'ddl'
        ? settings.activeTab
        : base.settings.activeTab;

    return {
      version: SCHEMA_VERSION,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
      meta: {
        lastBackupAt: typeof meta.lastBackupAt === 'string' ? meta.lastBackupAt : null,
        lastImportAt: typeof meta.lastImportAt === 'string' ? meta.lastImportAt : null
      },
      settings: {
        theme: theme,
        activeTab: activeTab,
        defaultDialect:
          typeof settings.defaultDialect === 'string' && settings.defaultDialect
            ? settings.defaultDialect
            : base.settings.defaultDialect
      },
      ddl: {
        draft: isPlainObject(ddl.draft) ? deepClone(ddl.draft) : null,
        templates: deepClone(normalizeList(ddl.templates))
      },
      queries: deepClone(normalizeList(raw.queries))
    };
  }

  /* ------------------------------------------------------------------------
     2. LocalStorage Read / Write Utilities
     ------------------------------------------------------------------------ */

  function loadState() {
    try {
      var serialized = global.localStorage.getItem(STORAGE_KEY);
      if (!serialized) {
        return createDefaultState();
      }
      var parsed = JSON.parse(serialized);
      return normalizeState(parsed);
    } catch (err) {
      console.warn('[DAApp.storage] localStorage load failed, falling back to defaults:', err);
      return createDefaultState();
    }
  }

  function notifyListeners(state) {
    var snapshot = deepClone(state);
    for (var i = 0; i < stateListeners.length; i++) {
      try {
        stateListeners[i](snapshot);
      } catch (err) {
        console.error('[DAApp.storage] state listener error:', err);
      }
    }
  }

  function saveState(nextState) {
    var normalized = normalizeState(nextState);
    normalized.updatedAt = new Date().toISOString();

    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch (err) {
      console.error('[DAApp.storage] localStorage save failed:', err);
      throw new Error('브라우저 로컬 저장소에 데이터를 저장하지 못했습니다. 저장 공간이 가득 찼을 수 있습니다.');
    }

    notifyListeners(normalized);
    return normalized;
  }

  function updateState(updater) {
    var current = loadState();
    var updated = typeof updater === 'function' ? updater(deepClone(current)) : current;
    return saveState(updated || current);
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') {
      return function () {};
    }
    stateListeners.push(listener);
    return function unsubscribe() {
      var idx = stateListeners.indexOf(listener);
      if (idx !== -1) {
        stateListeners.splice(idx, 1);
      }
    };
  }

  /* ------------------------------------------------------------------------
     3. JSON Backup Export (Blob Download) & FileReader Import
     ------------------------------------------------------------------------ */

  function pad2(num) {
    return num < 10 ? '0' + num : String(num);
  }

  function formatBackupFilename(dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    var yyyy = d.getFullYear();
    var mm = pad2(d.getMonth() + 1);
    var dd = pad2(d.getDate());
    return 'da-workbench-backup-' + yyyy + '-' + mm + '-' + dd + '.json';
  }

  function buildBackupPayload(state) {
    var normalized = normalizeState(state || loadState());
    return {
      app: APP_NAME,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: normalized
    };
  }

  function exportBackupBlob(state) {
    var current = state ? normalizeState(state) : loadState();
    var nowIso = new Date().toISOString();
    current.meta.lastBackupAt = nowIso;
    saveState(current);

    var payload = buildBackupPayload(current);
    var jsonText = JSON.stringify(payload, null, 2);
    var filename = formatBackupFilename(new Date());

    var blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    var objectUrl = URL.createObjectURL(blob);

    var anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    setTimeout(function () {
      URL.revokeObjectURL(objectUrl);
    }, 1000);

    return {
      filename: filename,
      exportedAt: nowIso,
      method: 'blob-download'
    };
  }

  function parseBackupObject(parsed) {
    if (!isPlainObject(parsed)) {
      return {
        valid: false,
        error: '유효한 JSON 객체 형식이 아닙니다.'
      };
    }

    var candidate = null;
    var exportedAt = null;

    if (isPlainObject(parsed.data)) {
      candidate = parsed.data;
      exportedAt = typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null;
    } else if (
      Array.isArray(parsed.queries) ||
      isPlainObject(parsed.ddl) ||
      isPlainObject(parsed.settings)
    ) {
      candidate = parsed;
      exportedAt = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null;
    }

    if (!candidate) {
      return {
        valid: false,
        error: 'DA Workbench 백업 스키마(ddl, queries 등)를 찾을 수 없는 파일입니다.'
      };
    }

    var normalized = normalizeState(candidate);
    return {
      valid: true,
      exportedAt: exportedAt,
      data: normalized,
      summary: {
        ddlCount: normalized.ddl.templates.length,
        queriesCount: normalized.queries.length,
        hasDraft: Boolean(normalized.ddl.draft)
      }
    };
  }

  function readBackupFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file) {
        reject(new Error('파일이 선택되지 않았습니다.'));
        return;
      }

      var reader = new FileReader();
      reader.onload = function (event) {
        try {
          var text = event.target ? String(event.target.result || '') : '';
          var parsed = JSON.parse(text);
          var validated = parseBackupObject(parsed);
          if (!validated.valid) {
            reject(new Error(validated.error));
            return;
          }
          resolve({
            fileName: file.name,
            fileSize: file.size,
            exportedAt: validated.exportedAt,
            data: validated.data,
            summary: validated.summary
          });
        } catch (parseErr) {
          reject(new Error('JSON 구문 파싱에 실패했습니다. 손상된 파일인지 확인해 주세요.'));
        }
      };

      reader.onerror = function () {
        reject(new Error('파일을 읽는 중 오류가 발생했습니다.'));
      };

      reader.readAsText(file, 'utf-8');
    });
  }

  /* ------------------------------------------------------------------------
     4. Overwrite & ID-Based Deduplicated Merge Engine
     ------------------------------------------------------------------------ */

  function parseTimestampMs(isoValue) {
    if (typeof isoValue !== 'string' || !isoValue) {
      return 0;
    }
    var ms = Date.parse(isoValue);
    return isNaN(ms) ? 0 : ms;
  }

  function getItemId(item) {
    if (!isPlainObject(item)) {
      return null;
    }
    if (typeof item.id === 'string' && item.id.trim() !== '') {
      return item.id.trim();
    }
    if (typeof item.id === 'number' && !isNaN(item.id)) {
      return String(item.id);
    }
    return null;
  }

  function mergeCollectionById(existingItems, incomingItems) {
    var result = [];
    var indexById = Object.create(null);
    var stats = { added: 0, updated: 0, skipped: 0 };

    for (var i = 0; i < existingItems.length; i++) {
      var existing = deepClone(existingItems[i]);
      var existingId = getItemId(existing);
      if (existingId !== null && indexById[existingId] === undefined) {
        indexById[existingId] = result.length;
      }
      result.push(existing);
    }

    for (var j = 0; j < incomingItems.length; j++) {
      var incoming = deepClone(incomingItems[j]);
      var incomingId = getItemId(incoming);

      if (incomingId === null) {
        incoming.id = 'imported-' + Date.now() + '-' + j;
        result.push(incoming);
        stats.added += 1;
        continue;
      }

      if (indexById[incomingId] === undefined) {
        indexById[incomingId] = result.length;
        result.push(incoming);
        stats.added += 1;
      } else {
        var existingPos = indexById[incomingId];
        var currentItem = result[existingPos];
        var currentTs = parseTimestampMs(currentItem.updatedAt || currentItem.createdAt);
        var incomingTs = parseTimestampMs(incoming.updatedAt || incoming.createdAt);

        if (incomingTs > currentTs) {
          result[existingPos] = incoming;
          stats.updated += 1;
        } else {
          stats.skipped += 1;
        }
      }
    }

    return {
      items: result,
      stats: stats
    };
  }

  function importBackupData(incomingData, mode) {
    var importMode = mode === 'overwrite' ? 'overwrite' : 'merge';
    var incoming = normalizeState(incomingData);
    var current = loadState();
    var nowIso = new Date().toISOString();

    if (importMode === 'overwrite') {
      incoming.meta.lastImportAt = nowIso;
      if (!incoming.meta.lastBackupAt && current.meta.lastBackupAt) {
        incoming.meta.lastBackupAt = current.meta.lastBackupAt;
      }
      var overwritten = saveState(incoming);
      return {
        mode: 'overwrite',
        state: overwritten,
        report: {
          ddlAdded: overwritten.ddl.templates.length,
          ddlUpdated: 0,
          queriesAdded: overwritten.queries.length,
          queriesUpdated: 0,
          totalDdl: overwritten.ddl.templates.length,
          totalQueries: overwritten.queries.length
        }
      };
    }

    var mergedDdl = mergeCollectionById(current.ddl.templates, incoming.ddl.templates);
    var mergedQueries = mergeCollectionById(current.queries, incoming.queries);

    var hasCurrentDraftContent =
      isPlainObject(current.ddl.draft) &&
      (Boolean(current.ddl.draft.tableName && String(current.ddl.draft.tableName).trim()) ||
        (Array.isArray(current.ddl.draft.columns) &&
          current.ddl.draft.columns.some(function (c) {
            return isPlainObject(c) && Boolean(c.name && String(c.name).trim());
          })));

    var mergedState = {
      version: SCHEMA_VERSION,
      updatedAt: nowIso,
      meta: {
        lastBackupAt: current.meta.lastBackupAt || incoming.meta.lastBackupAt,
        lastImportAt: nowIso
      },
      settings: {
        theme: current.settings.theme || incoming.settings.theme,
        activeTab: current.settings.activeTab || incoming.settings.activeTab,
        defaultDialect: current.settings.defaultDialect || incoming.settings.defaultDialect
      },
      ddl: {
        draft: hasCurrentDraftContent
          ? current.ddl.draft
          : incoming.ddl.draft || current.ddl.draft,
        templates: mergedDdl.items
      },
      queries: mergedQueries.items
    };

    var saved = saveState(mergedState);
    return {
      mode: 'merge',
      state: saved,
      report: {
        ddlAdded: mergedDdl.stats.added,
        ddlUpdated: mergedDdl.stats.updated,
        ddlSkipped: mergedDdl.stats.skipped,
        queriesAdded: mergedQueries.stats.added,
        queriesUpdated: mergedQueries.stats.updated,
        queriesSkipped: mergedQueries.stats.skipped,
        totalDdl: saved.ddl.templates.length,
        totalQueries: saved.queries.length
      }
    };
  }

  /* ------------------------------------------------------------------------
     5. Optional File System Access API Extension (Chrome / Edge HTTPS)
     ------------------------------------------------------------------------ */

  var fsAccess = {
    isSupported: function () {
      return (
        typeof global.showSaveFilePicker === 'function' &&
        typeof global.showOpenFilePicker === 'function' &&
        Boolean(global.isSecureContext) &&
        global.location &&
        global.location.protocol !== 'file:'
      );
    },

    hasLinkedFile: function () {
      return linkedFileHandle !== null;
    },

    getLinkedFileName: function () {
      return linkedFileHandle ? linkedFileHandle.name : null;
    },

    clearLinkedFile: function () {
      linkedFileHandle = null;
    },

    openLinkedBackupFile: function () {
      if (!fsAccess.isSupported()) {
        return Promise.reject(new Error('현재 브라우저 또는 실행 환경에서는 File System Access API를 지원하지 않습니다.'));
      }

      return global
        .showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: 'DA Workbench JSON Backup',
              accept: { 'application/json': ['.json'] }
            }
          ]
        })
        .then(function (handles) {
          if (!handles || !handles.length) {
            throw new Error('파일 선택이 취소되었습니다.');
          }
          linkedFileHandle = handles[0];
          return linkedFileHandle.getFile();
        })
        .then(function (file) {
          return readBackupFile(file);
        });
    },

    saveDirectToLinkedFile: function (state) {
      if (!fsAccess.isSupported()) {
        return Promise.reject(new Error('File System Access API를 사용할 수 없는 환경입니다.'));
      }

      var current = state ? normalizeState(state) : loadState();
      var nowIso = new Date().toISOString();
      var targetHandlePromise;

      if (linkedFileHandle) {
        targetHandlePromise = Promise.resolve(linkedFileHandle);
      } else {
        targetHandlePromise = global
          .showSaveFilePicker({
            suggestedName: formatBackupFilename(new Date()),
            types: [
              {
                description: 'DA Workbench JSON Backup',
                accept: { 'application/json': ['.json'] }
              }
            ]
          })
          .then(function (handle) {
            linkedFileHandle = handle;
            return handle;
          });
      }

      return targetHandlePromise
        .then(function (handle) {
          if (typeof handle.queryPermission === 'function') {
            return handle.queryPermission({ mode: 'readwrite' }).then(function (perm) {
              if (perm === 'granted') {
                return handle;
              }
              return handle.requestPermission({ mode: 'readwrite' }).then(function (nextPerm) {
                if (nextPerm !== 'granted') {
                  throw new Error('파일 쓰기 권한이 거부되었습니다.');
                }
                return handle;
              });
            });
          }
          return handle;
        })
        .then(function (handle) {
          current.meta.lastBackupAt = nowIso;
          saveState(current);

          var payload = buildBackupPayload(current);
          var jsonText = JSON.stringify(payload, null, 2);

          return handle.createWritable().then(function (writable) {
            return writable.write(jsonText).then(function () {
              return writable.close().then(function () {
                return {
                  filename: handle.name,
                  exportedAt: nowIso,
                  method: 'fs-direct-overwrite'
                };
              });
            });
          });
        });
    }
  };

  /* ------------------------------------------------------------------------
     6. Public Storage Namespace Export
     ------------------------------------------------------------------------ */

  DAApp.storage = {
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    init: loadState,
    createDefaultState: createDefaultState,
    normalizeState: normalizeState,
    loadState: loadState,
    saveState: saveState,
    updateState: updateState,
    subscribe: subscribe,
    formatBackupFilename: formatBackupFilename,
    buildBackupPayload: buildBackupPayload,
    exportBackup: exportBackupBlob,
    readBackupFile: readBackupFile,
    parseBackupObject: parseBackupObject,
    mergeCollectionById: mergeCollectionById,
    importBackup: importBackupData,
    fsAccess: fsAccess
  };
})(window);
