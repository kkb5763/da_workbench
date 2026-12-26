/* ==========================================================================
   DA Workbench — Tab 1: Table DDL Generator
   Zero-Build Vanilla JS (No ES Modules, No External Dependencies)
   Namespace: window.DAApp.ddl
   ========================================================================== */

(function (global) {
  'use strict';

  var DAApp = (global.DAApp = global.DAApp || {});

  var SUPPORTED_DBMS = {
    oracle: 'Oracle',
    tibero: 'Tibero',
    mysql: 'MySQL',
    postgresql: 'PostgreSQL'
  };

  var isInternalSave = false;
  var saveTimer = null;
  var resetArmedTimer = null;
  var isResetArmed = false;

  /** @type {object} */
  var currentDraft = createEmptyDraft();

  /* ------------------------------------------------------------------------
     1. Draft Schema, Normalization & Sample Presets
     ------------------------------------------------------------------------ */

  function generateRowId(prefix) {
    return (
      prefix +
      '-' +
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2, 7)
    );
  }

  function createEmptyColumn() {
    return {
      id: generateRowId('col'),
      name: '',
      comment: '',
      type: '',
      length: '',
      pk: false,
      notNull: false,
      defaultVal: ''
    };
  }

  function createEmptyIndex(indexNumber, tableName) {
    var baseTable = (tableName || 'TABLE').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
    var seq = indexNumber < 10 ? '0' + indexNumber : String(indexNumber);
    return {
      id: generateRowId('idx'),
      name: 'IX_' + (baseTable || 'TABLE') + '_' + seq,
      columns: '',
      unique: false
    };
  }

  function createEmptyDraft(dbms) {
    var dialect = SUPPORTED_DBMS[dbms] ? dbms : 'oracle';
    return {
      dbms: dialect,
      schema: '',
      tableName: '',
      tableComment: '',
      columns: [createEmptyColumn()],
      indexes: []
    };
  }

  function normalizeColumn(col) {
    var src = col && typeof col === 'object' ? col : {};
    var isPk = Boolean(src.pk);
    return {
      id: typeof src.id === 'string' && src.id ? src.id : generateRowId('col'),
      name: typeof src.name === 'string' ? src.name : '',
      comment: typeof src.comment === 'string' ? src.comment : '',
      type: typeof src.type === 'string' ? src.type : '',
      length: src.length !== undefined && src.length !== null ? String(src.length) : '',
      pk: isPk,
      notNull: isPk ? true : Boolean(src.notNull),
      defaultVal:
        src.defaultVal !== undefined && src.defaultVal !== null ? String(src.defaultVal) : ''
    };
  }

  function normalizeIndex(idx) {
    var src = idx && typeof idx === 'object' ? idx : {};
    return {
      id: typeof src.id === 'string' && src.id ? src.id : generateRowId('idx'),
      name: typeof src.name === 'string' ? src.name : '',
      columns: typeof src.columns === 'string' ? src.columns : '',
      unique: Boolean(src.unique)
    };
  }

  function normalizeDraft(raw) {
    if (!raw || typeof raw !== 'object') {
      return createEmptyDraft();
    }

    var dialect = SUPPORTED_DBMS[raw.dbms] ? raw.dbms : 'oracle';
    var cols = Array.isArray(raw.columns) ? raw.columns.map(normalizeColumn) : [];
    if (cols.length === 0) {
      cols.push(createEmptyColumn());
    }

    var idxs = Array.isArray(raw.indexes) ? raw.indexes.map(normalizeIndex) : [];

    return {
      dbms: dialect,
      schema: typeof raw.schema === 'string' ? raw.schema : '',
      tableName: typeof raw.tableName === 'string' ? raw.tableName : '',
      tableComment: typeof raw.tableComment === 'string' ? raw.tableComment : '',
      columns: cols,
      indexes: idxs
    };
  }

  function createSampleDraft(dbms) {
    var dialect = SUPPORTED_DBMS[dbms] ? dbms : 'oracle';

    if (dialect === 'postgresql') {
      return {
        dbms: 'postgresql',
        schema: 'public',
        tableName: 'tb_order_mst',
        tableComment: '주문 마스터',
        columns: [
          normalizeColumn({
            name: 'order_id',
            comment: '주문 ID',
            type: 'BIGINT',
            length: '',
            pk: true,
            notNull: true,
            defaultVal: ''
          }),
          normalizeColumn({
            name: 'order_no',
            comment: '주문번호',
            type: 'VARCHAR',
            length: '30',
            pk: false,
            notNull: true,
            defaultVal: ''
          }),
          normalizeColumn({
            name: 'cust_id',
            comment: '고객 ID',
            type: 'BIGINT',
            length: '',
            pk: false,
            notNull: true,
            defaultVal: ''
          }),
          normalizeColumn({
            name: 'order_amt',
            comment: '주문금액',
            type: 'NUMERIC',
            length: '15,2',
            pk: false,
            notNull: true,
            defaultVal: '0.00'
          }),
          normalizeColumn({
            name: 'status_cd',
            comment: '주문상태코드',
            type: 'CHAR',
            length: '2',
            pk: false,
            notNull: true,
            defaultVal: "'01'"
          }),
          normalizeColumn({
            name: 'created_at',
            comment: '생성일시',
            type: 'TIMESTAMPTZ',
            length: '',
            pk: false,
            notNull: true,
            defaultVal: 'NOW()'
          })
        ],
        indexes: [
          normalizeIndex({
            name: 'ux_tb_order_mst_01',
            columns: 'order_no',
            unique: true
          }),
          normalizeIndex({
            name: 'ix_tb_order_mst_01',
            columns: 'cust_id, created_at DESC',
            unique: false
          })
        ]
      };
    }

    if (dialect === 'mysql') {
      return {
        dbms: 'mysql',
        schema: 'app_db',
        tableName: 'tb_order_mst',
        tableComment: '주문 마스터',
        columns: [
          normalizeColumn({
            name: 'order_id',
            comment: '주문 ID',
            type: 'BIGINT',
            length: '20',
            pk: true,
            notNull: true,
            defaultVal: ''
          }),
          normalizeColumn({
            name: 'order_no',
            comment: '주문번호',
            type: 'VARCHAR',
            length: '30',
            pk: false,
            notNull: true,
            defaultVal: ''
          }),
          normalizeColumn({
            name: 'cust_id',
            comment: '고객 ID',
            type: 'BIGINT',
            length: '20',
            pk: false,
            notNull: true,
            defaultVal: ''
          }),
          normalizeColumn({
            name: 'order_amt',
            comment: '주문금액',
            type: 'DECIMAL',
            length: '15,2',
            pk: false,
            notNull: true,
            defaultVal: '0.00'
          }),
          normalizeColumn({
            name: 'status_cd',
            comment: '주문상태코드',
            type: 'CHAR',
            length: '2',
            pk: false,
            notNull: true,
            defaultVal: "'01'"
          }),
          normalizeColumn({
            name: 'created_at',
            comment: '생성일시',
            type: 'DATETIME',
            length: '',
            pk: false,
            notNull: true,
            defaultVal: 'CURRENT_TIMESTAMP'
          })
        ],
        indexes: [
          normalizeIndex({
            name: 'ux_tb_order_mst_01',
            columns: 'order_no',
            unique: true
          }),
          normalizeIndex({
            name: 'ix_tb_order_mst_01',
            columns: 'cust_id, created_at DESC',
            unique: false
          })
        ]
      };
    }

    return {
      dbms: dialect,
      schema: 'APP_USER',
      tableName: 'TB_ORDER_MST',
      tableComment: '주문 마스터',
      columns: [
        normalizeColumn({
          name: 'ORDER_ID',
          comment: '주문 ID',
          type: 'NUMBER',
          length: '18',
          pk: true,
          notNull: true,
          defaultVal: ''
        }),
        normalizeColumn({
          name: 'ORDER_NO',
          comment: '주문번호',
          type: 'VARCHAR2',
          length: '30',
          pk: false,
          notNull: true,
          defaultVal: ''
        }),
        normalizeColumn({
          name: 'CUST_ID',
          comment: '고객 ID',
          type: 'NUMBER',
          length: '18',
          pk: false,
          notNull: true,
          defaultVal: ''
        }),
        normalizeColumn({
          name: 'ORDER_AMT',
          comment: '주문금액',
          type: 'NUMBER',
          length: '15,2',
          pk: false,
          notNull: true,
          defaultVal: '0'
        }),
        normalizeColumn({
          name: 'STATUS_CD',
          comment: '주문상태코드',
          type: 'CHAR',
          length: '2',
          pk: false,
          notNull: true,
          defaultVal: "'01'"
        }),
        normalizeColumn({
          name: 'CREATED_AT',
          comment: '생성일시',
          type: 'DATE',
          length: '',
          pk: false,
          notNull: true,
          defaultVal: 'SYSDATE'
        })
      ],
      indexes: [
        normalizeIndex({
          name: 'UX_TB_ORDER_MST_01',
          columns: 'ORDER_NO',
          unique: true
        }),
        normalizeIndex({
          name: 'IX_TB_ORDER_MST_01',
          columns: 'CUST_ID, CREATED_AT DESC',
          unique: false
        })
      ]
    };
  }

  /* ------------------------------------------------------------------------
     2. Excel (TSV) Parser
     Order: 컬럼영문명 \t 컬럼한글명 \t 데이터타입 \t 길이 \t PK(Y/N) \t NOT NULL(Y/N) \t DEFAULT
     ------------------------------------------------------------------------ */

  function parseFlag(value) {
    var normalized = String(value || '').trim().toUpperCase();
    return (
      normalized === 'Y' ||
      normalized === 'YES' ||
      normalized === 'TRUE' ||
      normalized === '1' ||
      normalized === 'O' ||
      normalized === 'PK' ||
      normalized === 'NN' ||
      normalized === 'NOT NULL' ||
      normalized === 'V' ||
      normalized === '✓'
    );
  }

  function cleanTsvCell(cell) {
    var trimmed = String(cell || '').trim();
    if (trimmed.length >= 2 && trimmed.charAt(0) === '"' && trimmed.charAt(trimmed.length - 1) === '"') {
      return trimmed.slice(1, -1).replace(/""/g, '"').trim();
    }
    return trimmed;
  }

  function isLikelyHeaderRow(cells) {
    var c0 = String(cells[0] || '').trim().toLowerCase();
    var c1 = String(cells[1] || '').trim().toLowerCase();
    var c2 = String(cells[2] || '').trim().toLowerCase();

    var headerFirst =
      c0 === '컬럼영문명' ||
      c0 === '컬럼명' ||
      c0 === '영문명' ||
      c0 === '물리명' ||
      c0 === 'column' ||
      c0 === 'column_name' ||
      c0 === 'col_name';

    var headerType =
      c2 === '데이터타입' ||
      c2 === '타입' ||
      c2 === '자료형' ||
      c2 === 'type' ||
      c2 === 'data_type' ||
      c1 === '컬럼한글명' ||
      c1 === '논리명';

    return headerFirst && headerType;
  }

  function parseTsvText(rawText) {
    var lines = String(rawText || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n');

    var parsedColumns = [];
    var skippedHeader = false;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line || !line.trim()) {
        continue;
      }

      var cells = line.split('\t').map(cleanTsvCell);
      if (parsedColumns.length === 0 && !skippedHeader && isLikelyHeaderRow(cells)) {
        skippedHeader = true;
        continue;
      }

      var colName = cells[0] || '';
      var colComment = cells[1] || '';
      var colType = cells[2] || '';
      var colLen = cells[3] || '';
      var isPk = parseFlag(cells[4]);
      var isNotNull = isPk || parseFlag(cells[5]);
      var defaultVal = cells[6] || '';

      if (!colName && !colComment && !colType) {
        continue;
      }

      parsedColumns.push(
        normalizeColumn({
          name: colName,
          comment: colComment,
          type: colType,
          length: colLen,
          pk: isPk,
          notNull: isNotNull,
          defaultVal: defaultVal
        })
      );
    }

    return {
      columns: parsedColumns,
      skippedHeader: skippedHeader
    };
  }

  /* ------------------------------------------------------------------------
     3. SQL DDL Generator (Oracle, Tibero, MySQL)
     ------------------------------------------------------------------------ */

  function escapeSqlString(str) {
    return String(str || '').replace(/'/g, "''");
  }

  function formatColumnType(type, length) {
    var cleanType = String(type || '').trim();
    var cleanLen = String(length || '').trim();
    if (!cleanType) {
      return 'VARCHAR2(100)';
    }
    if (!cleanLen || cleanType.indexOf('(') !== -1) {
      return cleanType;
    }
    return cleanType + '(' + cleanLen + ')';
  }

  function padRight(text, targetLen) {
    var str = String(text || '');
    if (str.length >= targetLen) {
      return str + ' ';
    }
    return str + new Array(targetLen - str.length + 1).join(' ');
  }

  function quoteMySqlIdent(ident) {
    var cleaned = String(ident || '').trim().replace(/^`+|`+$/g, '');
    return '`' + cleaned.replace(/`/g, '``') + '`';
  }

  function formatIndexColumnList(rawColumns, isMySql) {
    var parts = String(rawColumns || '').split(',');
    var formatted = [];

    for (var i = 0; i < parts.length; i++) {
      var token = parts[i].trim();
      if (!token) {
        continue;
      }

      var tokens = token.split(/\s+/);
      var colIdent = tokens[0];
      var rest = tokens.slice(1).join(' ').toUpperCase();

      if (isMySql) {
        formatted.push(rest ? quoteMySqlIdent(colIdent) + ' ' + rest : quoteMySqlIdent(colIdent));
      } else {
        formatted.push(rest ? colIdent + ' ' + rest : colIdent);
      }
    }

    return formatted;
  }

  function generateOracleLikeDdl(draft) {
    var dialectLabel = SUPPORTED_DBMS[draft.dbms] || 'Oracle';
    var schema = draft.schema.trim();
    var tableName = draft.tableName.trim();
    var tableComment = draft.tableComment.trim();

    var validColumns = draft.columns.filter(function (col) {
      return col.name.trim() !== '';
    });

    if (!tableName && validColumns.length === 0) {
      return (
        '-- 테이블 영문명과 컬럼을 입력하거나 [샘플 채우기]를 클릭하면\n' +
        '-- ' +
        dialectLabel +
        ' DDL 구문이 실시간으로 생성됩니다.'
      );
    }

    var safeTable = tableName || 'UNTITLED_TABLE';
    var qualifiedTable = schema ? schema + '.' + safeTable : safeTable;
    var pkColumns = validColumns
      .filter(function (c) {
        return c.pk;
      })
      .map(function (c) {
        return c.name.trim();
      });

    var maxNameLen = 14;
    var maxTypeLen = 16;
    for (var i = 0; i < validColumns.length; i++) {
      var nLen = validColumns[i].name.trim().length;
      var tLen = formatColumnType(validColumns[i].type, validColumns[i].length).length;
      if (nLen > maxNameLen) maxNameLen = nLen;
      if (tLen > maxTypeLen) maxTypeLen = tLen;
    }

    var blocks = [];

    // Header comment
    var headerLines = [
      '-- ============================================================',
      '-- DBMS   : ' + dialectLabel,
      '-- Table  : ' + qualifiedTable + (tableComment ? ' (' + tableComment + ')' : ''),
      '-- ============================================================'
    ];
    blocks.push(headerLines.join('\n'));

    // CREATE TABLE
    var colLines = [];
    for (var j = 0; j < validColumns.length; j++) {
      var col = validColumns[j];
      var colName = col.name.trim();
      var colTypeStr = formatColumnType(col.type, col.length);
      var defVal = col.defaultVal.trim();
      var isNotNull = col.pk || col.notNull;

      var constraints = [];
      if (defVal) {
        constraints.push('DEFAULT ' + defVal);
      }
      if (isNotNull) {
        constraints.push('NOT NULL');
      }

      var line;
      if (constraints.length > 0) {
        line =
          '    ' +
          padRight(colName, maxNameLen + 2) +
          padRight(colTypeStr, maxTypeLen + 2) +
          constraints.join(' ');
      } else {
        line = '    ' + padRight(colName, maxNameLen + 2) + colTypeStr;
      }

      colLines.push(line + (j < validColumns.length - 1 ? ',' : ''));
    }

    if (colLines.length === 0) {
      colLines.push('    -- 컬럼을 1개 이상 입력해 주세요.');
    }

    blocks.push('CREATE TABLE ' + qualifiedTable + ' (\n' + colLines.join('\n') + '\n);');

    // PRIMARY KEY constraint
    if (pkColumns.length > 0) {
      var pkName = 'PK_' + safeTable.toUpperCase().replace(/[^A-Z0-9_]/g, '');
      blocks.push(
        'ALTER TABLE ' +
          qualifiedTable +
          '\n    ADD CONSTRAINT ' +
          pkName +
          ' PRIMARY KEY (' +
          pkColumns.join(', ') +
          ');'
      );
    }

    // TABLE & COLUMN COMMENTS
    var commentLines = [];
    if (tableComment) {
      commentLines.push(
        'COMMENT ON TABLE ' + qualifiedTable + " IS '" + escapeSqlString(tableComment) + "';"
      );
    }
    for (var k = 0; k < validColumns.length; k++) {
      var cComment = validColumns[k].comment.trim();
      if (cComment) {
        commentLines.push(
          'COMMENT ON COLUMN ' +
            qualifiedTable +
            '.' +
            validColumns[k].name.trim() +
            " IS '" +
            escapeSqlString(cComment) +
            "';"
        );
      }
    }
    if (commentLines.length > 0) {
      blocks.push(commentLines.join('\n'));
    }

    // INDEXES
    var indexStatements = [];
    for (var m = 0; m < draft.indexes.length; m++) {
      var idx = draft.indexes[m];
      var idxName = idx.name.trim();
      var idxCols = formatIndexColumnList(idx.columns, false);
      if (!idxName || idxCols.length === 0) {
        continue;
      }
      var qualifiedIdx = schema ? schema + '.' + idxName : idxName;
      var createPrefix = idx.unique ? 'CREATE UNIQUE INDEX ' : 'CREATE INDEX ';
      indexStatements.push(
        createPrefix + qualifiedIdx + '\n    ON ' + qualifiedTable + ' (' + idxCols.join(', ') + ');'
      );
    }
    if (indexStatements.length > 0) {
      blocks.push(indexStatements.join('\n\n'));
    }

    return blocks.join('\n\n');
  }

  function generateMySqlDdl(draft) {
    var schema = draft.schema.trim();
    var tableName = draft.tableName.trim();
    var tableComment = draft.tableComment.trim();

    var validColumns = draft.columns.filter(function (col) {
      return col.name.trim() !== '';
    });

    if (!tableName && validColumns.length === 0) {
      return (
        '-- 테이블 영문명과 컬럼을 입력하거나 [샘플 채우기]를 클릭하면\n' +
        '-- MySQL DDL 구문이 실시간으로 생성됩니다.'
      );
    }

    var safeTable = tableName || 'untitled_table';
    var qualifiedTable = schema
      ? quoteMySqlIdent(schema) + '.' + quoteMySqlIdent(safeTable)
      : quoteMySqlIdent(safeTable);

    var pkColumns = validColumns
      .filter(function (c) {
        return c.pk;
      })
      .map(function (c) {
        return quoteMySqlIdent(c.name.trim());
      });

    var maxNameLen = 14;
    var maxTypeLen = 16;
    for (var i = 0; i < validColumns.length; i++) {
      var qName = quoteMySqlIdent(validColumns[i].name.trim());
      var tStr = formatColumnType(validColumns[i].type || 'VARCHAR', validColumns[i].length);
      if (qName.length > maxNameLen) maxNameLen = qName.length;
      if (tStr.length > maxTypeLen) maxTypeLen = tStr.length;
    }

    var blocks = [];

    blocks.push(
      [
        '-- ============================================================',
        '-- DBMS   : MySQL',
        '-- Table  : ' + qualifiedTable + (tableComment ? ' (' + tableComment + ')' : ''),
        '-- ============================================================'
      ].join('\n')
    );

    var tableBodyLines = [];
    for (var j = 0; j < validColumns.length; j++) {
      var col = validColumns[j];
      var colIdent = quoteMySqlIdent(col.name.trim());
      var colTypeStr = formatColumnType(col.type || 'VARCHAR', col.length);
      var isNotNull = col.pk || col.notNull;
      var defVal = col.defaultVal.trim();
      var colComment = col.comment.trim();

      var attrs = [];
      attrs.push(isNotNull ? 'NOT NULL' : 'NULL');
      if (defVal) {
        attrs.push('DEFAULT ' + defVal);
      }
      if (colComment) {
        attrs.push("COMMENT '" + escapeSqlString(colComment) + "'");
      }

      tableBodyLines.push(
        '    ' +
          padRight(colIdent, maxNameLen + 2) +
          padRight(colTypeStr, maxTypeLen + 2) +
          attrs.join(' ')
      );
    }

    if (pkColumns.length > 0) {
      tableBodyLines.push('    PRIMARY KEY (' + pkColumns.join(', ') + ')');
    }

    if (tableBodyLines.length === 0) {
      tableBodyLines.push('    -- 컬럼을 1개 이상 입력해 주세요.');
    } else {
      for (var t = 0; t < tableBodyLines.length - 1; t++) {
        tableBodyLines[t] += ',';
      }
    }

    var tableFooter = ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    if (tableComment) {
      tableFooter += " COMMENT='" + escapeSqlString(tableComment) + "'";
    }
    tableFooter += ';';

    blocks.push(
      'CREATE TABLE ' + qualifiedTable + ' (\n' + tableBodyLines.join('\n') + '\n' + tableFooter
    );

    // INDEXES
    var indexStatements = [];
    for (var m = 0; m < draft.indexes.length; m++) {
      var idx = draft.indexes[m];
      var idxName = idx.name.trim();
      var idxCols = formatIndexColumnList(idx.columns, true);
      if (!idxName || idxCols.length === 0) {
        continue;
      }
      var createPrefix = idx.unique ? 'CREATE UNIQUE INDEX ' : 'CREATE INDEX ';
      indexStatements.push(
        createPrefix +
          quoteMySqlIdent(idxName) +
          '\n    ON ' +
          qualifiedTable +
          ' (' +
          idxCols.join(', ') +
          ');'
      );
    }
    if (indexStatements.length > 0) {
      blocks.push(indexStatements.join('\n\n'));
    }

    return blocks.join('\n\n');
  }

  function generatePostgreSqlDdl(draft) {
    var schema = draft.schema.trim();
    var tableName = draft.tableName.trim();
    var tableComment = draft.tableComment.trim();

    var validColumns = draft.columns.filter(function (col) {
      return col.name.trim() !== '';
    });

    if (!tableName && validColumns.length === 0) {
      return (
        '-- 테이블 영문명과 컬럼을 입력하거나 [샘플 채우기]를 클릭하면\n' +
        '-- PostgreSQL DDL 구문이 실시간으로 생성됩니다.'
      );
    }

    var safeTable = tableName || 'untitled_table';
    var qualifiedTable = schema ? schema + '.' + safeTable : safeTable;
    var pkColumns = validColumns
      .filter(function (c) {
        return c.pk;
      })
      .map(function (c) {
        return c.name.trim();
      });

    var maxNameLen = 14;
    var maxTypeLen = 16;
    for (var i = 0; i < validColumns.length; i++) {
      var nLen = validColumns[i].name.trim().length;
      var tLen = formatColumnType(validColumns[i].type || 'VARCHAR', validColumns[i].length).length;
      if (nLen > maxNameLen) maxNameLen = nLen;
      if (tLen > maxTypeLen) maxTypeLen = tLen;
    }

    var blocks = [];

    blocks.push(
      [
        '-- ============================================================',
        '-- DBMS   : PostgreSQL',
        '-- Table  : ' + qualifiedTable + (tableComment ? ' (' + tableComment + ')' : ''),
        '-- ============================================================'
      ].join('\n')
    );

    var colLines = [];
    for (var j = 0; j < validColumns.length; j++) {
      var col = validColumns[j];
      var colName = col.name.trim();
      var colTypeStr = formatColumnType(col.type || 'VARCHAR', col.length);
      var defVal = col.defaultVal.trim();
      var isNotNull = col.pk || col.notNull;

      var constraints = [];
      if (defVal) {
        constraints.push('DEFAULT ' + defVal);
      }
      if (isNotNull) {
        constraints.push('NOT NULL');
      }

      var line;
      if (constraints.length > 0) {
        line =
          '    ' +
          padRight(colName, maxNameLen + 2) +
          padRight(colTypeStr, maxTypeLen + 2) +
          constraints.join(' ');
      } else {
        line = '    ' + padRight(colName, maxNameLen + 2) + colTypeStr;
      }

      colLines.push(line + (j < validColumns.length - 1 ? ',' : ''));
    }

    if (colLines.length === 0) {
      colLines.push('    -- 컬럼을 1개 이상 입력해 주세요.');
    }

    blocks.push('CREATE TABLE ' + qualifiedTable + ' (\n' + colLines.join('\n') + '\n);');

    if (pkColumns.length > 0) {
      var pkName = 'pk_' + safeTable.toLowerCase().replace(/[^a-z0-9_]/g, '');
      blocks.push(
        'ALTER TABLE ' +
          qualifiedTable +
          '\n    ADD CONSTRAINT ' +
          pkName +
          ' PRIMARY KEY (' +
          pkColumns.join(', ') +
          ');'
      );
    }

    var commentLines = [];
    if (tableComment) {
      commentLines.push(
        'COMMENT ON TABLE ' + qualifiedTable + " IS '" + escapeSqlString(tableComment) + "';"
      );
    }
    for (var k = 0; k < validColumns.length; k++) {
      var cComment = validColumns[k].comment.trim();
      if (cComment) {
        commentLines.push(
          'COMMENT ON COLUMN ' +
            qualifiedTable +
            '.' +
            validColumns[k].name.trim() +
            " IS '" +
            escapeSqlString(cComment) +
            "';"
        );
      }
    }
    if (commentLines.length > 0) {
      blocks.push(commentLines.join('\n'));
    }

    // PostgreSQL에서는 CREATE INDEX의 인덱스명에 스키마 접두사를 붙이지 않습니다.
    var indexStatements = [];
    for (var m = 0; m < draft.indexes.length; m++) {
      var idx = draft.indexes[m];
      var idxName = idx.name.trim();
      var idxCols = formatIndexColumnList(idx.columns, false);
      if (!idxName || idxCols.length === 0) {
        continue;
      }
      var createPrefix = idx.unique ? 'CREATE UNIQUE INDEX ' : 'CREATE INDEX ';
      indexStatements.push(
        createPrefix + idxName + '\n    ON ' + qualifiedTable + ' (' + idxCols.join(', ') + ');'
      );
    }
    if (indexStatements.length > 0) {
      blocks.push(indexStatements.join('\n\n'));
    }

    return blocks.join('\n\n');
  }

  function generateDdl(draft) {
    var target = normalizeDraft(draft || currentDraft);
    if (target.dbms === 'mysql') {
      return generateMySqlDdl(target);
    }
    if (target.dbms === 'postgresql') {
      return generatePostgreSqlDdl(target);
    }
    return generateOracleLikeDdl(target);
  }

  function getDownloadFilename(draft) {
    var rawName = (draft && draft.tableName ? draft.tableName : '').trim();
    var sanitized = rawName.replace(/[\\/:*?"<>|\s]+/g, '_');
    return (sanitized || 'table_ddl') + '.sql';
  }

  /* ------------------------------------------------------------------------
     4. Storage Persistence (window.DAApp.storage)
     ------------------------------------------------------------------------ */

  function persistDraftImmediate() {
    if (!DAApp.storage || typeof DAApp.storage.updateState !== 'function') {
      return;
    }
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }

    isInternalSave = true;
    try {
      DAApp.storage.updateState(function (state) {
        state.ddl = state.ddl || { draft: null, templates: [] };
        state.ddl.draft = JSON.parse(JSON.stringify(currentDraft));
        state.settings = state.settings || {};
        state.settings.defaultDialect = currentDraft.dbms;
        return state;
      });
    } catch (err) {
      if (DAApp.ui && DAApp.ui.showToast) {
        DAApp.ui.showToast(err.message || 'DDL 자동 저장에 실패했습니다.', 'error');
      }
    } finally {
      isInternalSave = false;
    }
  }

  function schedulePersistDraft() {
    if (saveTimer) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(persistDraftImmediate, 180);
  }

  function loadDraftFromStorage() {
    if (!DAApp.storage || typeof DAApp.storage.loadState !== 'function') {
      return createEmptyDraft();
    }
    var state = DAApp.storage.loadState();
    if (state && state.ddl && state.ddl.draft) {
      return normalizeDraft(state.ddl.draft);
    }
    var defaultDialect =
      state && state.settings && SUPPORTED_DBMS[state.settings.defaultDialect]
        ? state.settings.defaultDialect
        : 'oracle';
    return createEmptyDraft(defaultDialect);
  }

  /* ------------------------------------------------------------------------
     5. DOM Rendering & Event Binding
     ------------------------------------------------------------------------ */

  function syncMetaInputs() {
    var dbmsEl = document.getElementById('ddl-dbms');
    var schemaEl = document.getElementById('ddl-schema');
    var tableNameEl = document.getElementById('ddl-table-name');
    var tableCommentEl = document.getElementById('ddl-table-comment');

    if (dbmsEl) dbmsEl.value = currentDraft.dbms;
    if (schemaEl) schemaEl.value = currentDraft.schema;
    if (tableNameEl) tableNameEl.value = currentDraft.tableName;
    if (tableCommentEl) tableCommentEl.value = currentDraft.tableComment;
  }

  function renderPreviewAndStats() {
    var sql = generateDdl(currentDraft);
    var codeEl = document.getElementById('ddl-preview-code');
    var targetEl = document.getElementById('ddl-preview-target');
    var lineCountEl = document.getElementById('ddl-line-count');
    var filenameEl = document.getElementById('ddl-filename-preview');
    var colStatEl = document.getElementById('ddl-stat-columns');
    var pkStatEl = document.getElementById('ddl-stat-pks');
    var idxStatEl = document.getElementById('ddl-stat-indexes');

    if (codeEl) {
      codeEl.textContent = sql;
    }

    if (targetEl) {
      var label = SUPPORTED_DBMS[currentDraft.dbms] || 'Oracle';
      var qualified = currentDraft.schema.trim()
        ? currentDraft.schema.trim() + '.' + (currentDraft.tableName.trim() || 'UNTITLED')
        : currentDraft.tableName.trim();
      targetEl.textContent = qualified ? label + ' · ' + qualified : label;
    }

    if (lineCountEl) {
      lineCountEl.textContent = String(sql ? sql.split('\n').length : 0);
    }

    if (filenameEl) {
      filenameEl.textContent = getDownloadFilename(currentDraft);
    }

    var activeCols = currentDraft.columns.filter(function (c) {
      return c.name.trim() !== '';
    });
    var pkCount = activeCols.filter(function (c) {
      return c.pk;
    }).length;
    var activeIdxs = currentDraft.indexes.filter(function (idx) {
      return idx.name.trim() !== '' && idx.columns.trim() !== '';
    });

    if (colStatEl) colStatEl.textContent = String(activeCols.length);
    if (pkStatEl) pkStatEl.textContent = String(pkCount);
    if (idxStatEl) idxStatEl.textContent = String(activeIdxs.length);
  }

  function createCellTextInput(value, placeholder, isMono, ariaLabel, onInput) {
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'cell-input' + (isMono ? ' mono' : '');
    input.value = value || '';
    input.placeholder = placeholder || '';
    input.setAttribute('aria-label', ariaLabel);
    input.autocomplete = 'off';
    if (isMono) {
      input.spellcheck = false;
    }
    input.addEventListener('input', function (event) {
      onInput(event.target.value);
    });
    return input;
  }

  function renderColumnsTable() {
    var tbody = document.getElementById('ddl-columns-tbody');
    if (!tbody) {
      return;
    }
    tbody.textContent = '';

    if (currentDraft.columns.length === 0) {
      var emptyRow = document.createElement('tr');
      emptyRow.className = 'table-empty-row';
      var emptyCell = document.createElement('td');
      emptyCell.colSpan = 9;
      emptyCell.textContent = '등록된 컬럼이 없습니다. [+ 행 추가] 또는 TSV 붙여넣기를 사용해 보세요.';
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
      return;
    }

    for (var i = 0; i < currentDraft.columns.length; i++) {
      (function (rowIndex, col) {
        var tr = document.createElement('tr');
        tr.setAttribute('data-col-id', col.id);

        // #
        var tdSeq = document.createElement('td');
        tdSeq.className = 'center col-seq tabular-nums';
        tdSeq.textContent = String(rowIndex + 1);
        tr.appendChild(tdSeq);

        // 컬럼영문명
        var tdName = document.createElement('td');
        tdName.appendChild(
          createCellTextInput(
            col.name,
            'COL_NAME',
            true,
            (rowIndex + 1) + '번 컬럼 영문명',
            function (val) {
              col.name = val;
              renderPreviewAndStats();
              schedulePersistDraft();
            }
          )
        );
        tr.appendChild(tdName);

        // 컬럼한글명
        var tdComment = document.createElement('td');
        tdComment.appendChild(
          createCellTextInput(
            col.comment,
            '한글 설명',
            false,
            (rowIndex + 1) + '번 컬럼 한글명',
            function (val) {
              col.comment = val;
              renderPreviewAndStats();
              schedulePersistDraft();
            }
          )
        );
        tr.appendChild(tdComment);

        // 데이터타입
        var tdType = document.createElement('td');
        tdType.appendChild(
          createCellTextInput(
            col.type,
            currentDraft.dbms === 'mysql' || currentDraft.dbms === 'postgresql'
              ? 'VARCHAR'
              : 'VARCHAR2',
            true,
            (rowIndex + 1) + '번 데이터타입',
            function (val) {
              col.type = val;
              renderPreviewAndStats();
              schedulePersistDraft();
            }
          )
        );
        tr.appendChild(tdType);

        // 길이
        var tdLen = document.createElement('td');
        tdLen.appendChild(
          createCellTextInput(
            col.length,
            '100',
            true,
            (rowIndex + 1) + '번 길이',
            function (val) {
              col.length = val;
              renderPreviewAndStats();
              schedulePersistDraft();
            }
          )
        );
        tr.appendChild(tdLen);

        // NOT NULL checkbox (created ahead so PK toggle can sync its visual checked state)
        var nnCheckbox = document.createElement('input');
        nnCheckbox.type = 'checkbox';
        nnCheckbox.className = 'cell-checkbox';
        nnCheckbox.checked = Boolean(col.pk || col.notNull);
        nnCheckbox.setAttribute('aria-label', (rowIndex + 1) + '번 NOT NULL 여부');

        // PK checkbox
        var tdPk = document.createElement('td');
        tdPk.className = 'center';
        var pkCheckbox = document.createElement('input');
        pkCheckbox.type = 'checkbox';
        pkCheckbox.className = 'cell-checkbox';
        pkCheckbox.checked = Boolean(col.pk);
        pkCheckbox.setAttribute('aria-label', (rowIndex + 1) + '번 PK 여부');
        pkCheckbox.addEventListener('change', function (event) {
          col.pk = event.target.checked;
          if (col.pk) {
            col.notNull = true;
            nnCheckbox.checked = true;
          }
          renderPreviewAndStats();
          persistDraftImmediate();
        });
        tdPk.appendChild(pkCheckbox);
        tr.appendChild(tdPk);

        // NN cell
        var tdNn = document.createElement('td');
        tdNn.className = 'center';
        nnCheckbox.addEventListener('change', function (event) {
          if (col.pk && !event.target.checked) {
            event.target.checked = true;
            if (DAApp.ui && DAApp.ui.showToast) {
              DAApp.ui.showToast('PK 컬럼은 항상 NOT NULL 속성이 유지됩니다.', 'warning');
            }
            return;
          }
          col.notNull = event.target.checked;
          renderPreviewAndStats();
          persistDraftImmediate();
        });
        tdNn.appendChild(nnCheckbox);
        tr.appendChild(tdNn);

        // DEFAULT
        var tdDef = document.createElement('td');
        tdDef.appendChild(
          createCellTextInput(
            col.defaultVal,
            "예: 'Y' 또는 0",
            true,
            (rowIndex + 1) + '번 DEFAULT 값',
            function (val) {
              col.defaultVal = val;
              renderPreviewAndStats();
              schedulePersistDraft();
            }
          )
        );
        tr.appendChild(tdDef);

        // 삭제 버튼
        var tdDel = document.createElement('td');
        tdDel.className = 'center';
        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-row-delete';
        delBtn.textContent = '삭제';
        delBtn.setAttribute('aria-label', (rowIndex + 1) + '번 컬럼 삭제');
        delBtn.addEventListener('click', function () {
          currentDraft.columns.splice(rowIndex, 1);
          if (currentDraft.columns.length === 0) {
            currentDraft.columns.push(createEmptyColumn());
          }
          renderColumnsTable();
          renderPreviewAndStats();
          persistDraftImmediate();
        });
        tdDel.appendChild(delBtn);
        tr.appendChild(tdDel);

        tbody.appendChild(tr);
      })(i, currentDraft.columns[i]);
    }
  }

  function renderIndexesTable() {
    var tbody = document.getElementById('ddl-indexes-tbody');
    if (!tbody) {
      return;
    }
    tbody.textContent = '';

    if (currentDraft.indexes.length === 0) {
      var emptyRow = document.createElement('tr');
      emptyRow.className = 'table-empty-row';
      var emptyCell = document.createElement('td');
      emptyCell.colSpan = 5;
      emptyCell.textContent = '등록된 인덱스가 없습니다. 필요한 경우 [+ 인덱스 추가] 버튼을 클릭하세요.';
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
      return;
    }

    for (var i = 0; i < currentDraft.indexes.length; i++) {
      (function (rowIndex, idx) {
        var tr = document.createElement('tr');
        tr.setAttribute('data-idx-id', idx.id);

        // #
        var tdSeq = document.createElement('td');
        tdSeq.className = 'center col-seq tabular-nums';
        tdSeq.textContent = String(rowIndex + 1);
        tr.appendChild(tdSeq);

        // 인덱스명
        var tdName = document.createElement('td');
        tdName.appendChild(
          createCellTextInput(
            idx.name,
            'IX_TABLE_01',
            true,
            (rowIndex + 1) + '번 인덱스명',
            function (val) {
              idx.name = val;
              renderPreviewAndStats();
              schedulePersistDraft();
            }
          )
        );
        tr.appendChild(tdName);

        // 대상 컬럼
        var tdCols = document.createElement('td');
        tdCols.appendChild(
          createCellTextInput(
            idx.columns,
            'COL_A, COL_B DESC',
            true,
            (rowIndex + 1) + '번 인덱스 대상 컬럼',
            function (val) {
              idx.columns = val;
              renderPreviewAndStats();
              schedulePersistDraft();
            }
          )
        );
        tr.appendChild(tdCols);

        // UNIQUE 체크박스
        var tdUnique = document.createElement('td');
        tdUnique.className = 'center';
        var uniqCheckbox = document.createElement('input');
        uniqCheckbox.type = 'checkbox';
        uniqCheckbox.className = 'cell-checkbox';
        uniqCheckbox.checked = Boolean(idx.unique);
        uniqCheckbox.setAttribute('aria-label', (rowIndex + 1) + '번 UNIQUE 인덱스 여부');
        uniqCheckbox.addEventListener('change', function (event) {
          idx.unique = event.target.checked;
          renderPreviewAndStats();
          persistDraftImmediate();
        });
        tdUnique.appendChild(uniqCheckbox);
        tr.appendChild(tdUnique);

        // 삭제 버튼
        var tdDel = document.createElement('td');
        tdDel.className = 'center';
        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-row-delete';
        delBtn.textContent = '삭제';
        delBtn.setAttribute('aria-label', (rowIndex + 1) + '번 인덱스 삭제');
        delBtn.addEventListener('click', function () {
          currentDraft.indexes.splice(rowIndex, 1);
          renderIndexesTable();
          renderPreviewAndStats();
          persistDraftImmediate();
        });
        tdDel.appendChild(delBtn);
        tr.appendChild(tdDel);

        tbody.appendChild(tr);
      })(i, currentDraft.indexes[i]);
    }
  }

  function renderAll() {
    syncMetaInputs();
    renderColumnsTable();
    renderIndexesTable();
    renderPreviewAndStats();
  }

  /* ------------------------------------------------------------------------
     6. Preview Actions: Clipboard Copy, .sql Download, 2-Step Safe Reset
     ------------------------------------------------------------------------ */

  function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && global.isSecureContext) {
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
        var copied = document.execCommand('copy');
        document.body.removeChild(temp);
        if (copied) {
          resolve();
        } else {
          reject(new Error('클립보드 복사 명령이 차단되었습니다.'));
        }
      } catch (err) {
        document.body.removeChild(temp);
        reject(err);
      }
    });
  }

  function downloadSqlFile() {
    var sql = generateDdl(currentDraft);
    var filename = getDownloadFilename(currentDraft);
    var blob = new Blob([sql], { type: 'text/sql;charset=utf-8' });
    var url = URL.createObjectURL(blob);

    var anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);

    if (DAApp.ui && DAApp.ui.showToast) {
      DAApp.ui.showToast(filename + ' 파일이 다운로드되었습니다.', 'success');
    }
  }

  function disarmResetButton() {
    isResetArmed = false;
    if (resetArmedTimer) {
      clearTimeout(resetArmedTimer);
      resetArmedTimer = null;
    }
    var resetBtn = document.getElementById('btn-ddl-reset');
    if (resetBtn) {
      resetBtn.textContent = '초기화';
      resetBtn.classList.remove('btn-reset-armed');
    }
  }

  function handleResetClick() {
    var resetBtn = document.getElementById('btn-ddl-reset');
    if (!isResetArmed) {
      isResetArmed = true;
      if (resetBtn) {
        resetBtn.textContent = '초기화 확인';
        resetBtn.classList.add('btn-reset-armed');
      }
      resetArmedTimer = setTimeout(disarmResetButton, 3500);
      if (DAApp.ui && DAApp.ui.showToast) {
        DAApp.ui.showToast('입력 중인 DDL을 초기화하려면 버튼을 한 번 더 클릭하세요.', 'warning');
      }
      return;
    }

    disarmResetButton();
    var keepDialect = currentDraft.dbms;
    currentDraft = createEmptyDraft(keepDialect);

    var tsvInput = document.getElementById('ddl-tsv-input');
    if (tsvInput) {
      tsvInput.value = '';
    }

    renderAll();
    persistDraftImmediate();

    if (DAApp.ui && DAApp.ui.showToast) {
      DAApp.ui.showToast('DDL 입력 내용이 초기화되었습니다.', 'success');
    }
  }

  /* ------------------------------------------------------------------------
     7. Initialization & External Storage Sync
     ------------------------------------------------------------------------ */

  function bindEvents() {
    var dbmsEl = document.getElementById('ddl-dbms');
    var schemaEl = document.getElementById('ddl-schema');
    var tableNameEl = document.getElementById('ddl-table-name');
    var tableCommentEl = document.getElementById('ddl-table-comment');

    if (dbmsEl) {
      dbmsEl.addEventListener('change', function (event) {
        currentDraft.dbms = SUPPORTED_DBMS[event.target.value] ? event.target.value : 'oracle';
        renderColumnsTable();
        renderPreviewAndStats();
        persistDraftImmediate();
      });
    }

    if (schemaEl) {
      schemaEl.addEventListener('input', function (event) {
        currentDraft.schema = event.target.value;
        renderPreviewAndStats();
        schedulePersistDraft();
      });
    }

    if (tableNameEl) {
      tableNameEl.addEventListener('input', function (event) {
        currentDraft.tableName = event.target.value;
        renderPreviewAndStats();
        schedulePersistDraft();
      });
    }

    if (tableCommentEl) {
      tableCommentEl.addEventListener('input', function (event) {
        currentDraft.tableComment = event.target.value;
        renderPreviewAndStats();
        schedulePersistDraft();
      });
    }

    // TSV Paste Parse
    var parseBtn = document.getElementById('btn-ddl-parse-tsv');
    var tsvInput = document.getElementById('ddl-tsv-input');
    if (parseBtn && tsvInput) {
      parseBtn.addEventListener('click', function () {
        var raw = tsvInput.value;
        if (!raw || !raw.trim()) {
          if (DAApp.ui && DAApp.ui.showToast) {
            DAApp.ui.showToast('붙여넣은 TSV 데이터가 비어 있습니다.', 'warning');
          }
          tsvInput.focus();
          return;
        }

        var result = parseTsvText(raw);
        if (result.columns.length === 0) {
          if (DAApp.ui && DAApp.ui.showToast) {
            DAApp.ui.showToast('파싱할 수 있는 컬럼 행을 찾지 못했습니다. 탭 구분 형식을 확인해 주세요.', 'error');
          }
          return;
        }

        currentDraft.columns = result.columns;
        renderColumnsTable();
        renderPreviewAndStats();
        persistDraftImmediate();

        if (DAApp.ui && DAApp.ui.showToast) {
          var suffix = result.skippedHeader ? ' (헤더 행 자동 제외)' : '';
          DAApp.ui.showToast(
            result.columns.length + '개 컬럼이 테이블에 반영되었습니다.' + suffix,
            'success'
          );
        }
      });
    }

    // Add Column
    var addColBtn = document.getElementById('btn-ddl-add-col');
    if (addColBtn) {
      addColBtn.addEventListener('click', function () {
        currentDraft.columns.push(createEmptyColumn());
        renderColumnsTable();
        renderPreviewAndStats();
        persistDraftImmediate();

        var tbody = document.getElementById('ddl-columns-tbody');
        if (tbody && tbody.lastElementChild) {
          var firstInput = tbody.lastElementChild.querySelector('input[type="text"]');
          if (firstInput) {
            firstInput.focus();
          }
        }
      });
    }

    // Sample Fill
    var sampleBtn = document.getElementById('btn-ddl-sample');
    if (sampleBtn) {
      sampleBtn.addEventListener('click', function () {
        currentDraft = createSampleDraft(currentDraft.dbms);
        renderAll();
        persistDraftImmediate();

        if (DAApp.ui && DAApp.ui.showToast) {
          DAApp.ui.showToast(
            (SUPPORTED_DBMS[currentDraft.dbms] || 'Oracle') + ' 샘플 테이블 스키마가 채워졌습니다.',
            'success'
          );
        }
      });
    }

    // Add Index
    var addIdxBtn = document.getElementById('btn-ddl-add-idx');
    if (addIdxBtn) {
      addIdxBtn.addEventListener('click', function () {
        var nextSeq = currentDraft.indexes.length + 1;
        currentDraft.indexes.push(createEmptyIndex(nextSeq, currentDraft.tableName));
        renderIndexesTable();
        renderPreviewAndStats();
        persistDraftImmediate();

        var tbody = document.getElementById('ddl-indexes-tbody');
        if (tbody && tbody.lastElementChild) {
          var firstInput = tbody.lastElementChild.querySelector('input[type="text"]');
          if (firstInput) {
            firstInput.focus();
          }
        }
      });
    }

    // Copy DDL
    var copyBtn = document.getElementById('btn-ddl-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var sql = generateDdl(currentDraft);
        copyToClipboard(sql)
          .then(function () {
            if (DAApp.ui && DAApp.ui.showToast) {
              DAApp.ui.showToast('생성된 DDL이 클립보드에 복사되었습니다.', 'success');
            }
          })
          .catch(function (err) {
            if (DAApp.ui && DAApp.ui.showToast) {
              DAApp.ui.showToast(err && err.message ? err.message : '클립보드 복사에 실패했습니다.', 'error');
            }
          });
      });
    }

    // Download .sql
    var downloadBtn = document.getElementById('btn-ddl-download');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', downloadSqlFile);
    }

    // Reset
    var resetBtn = document.getElementById('btn-ddl-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', handleResetClick);
    }
  }

  var isInitialized = false;

  function refreshFromStorage(stateSnapshot) {
    var snapshot =
      stateSnapshot ||
      (DAApp.storage && typeof DAApp.storage.loadState === 'function'
        ? DAApp.storage.loadState()
        : null);

    disarmResetButton();

    var incomingDraft = snapshot && snapshot.ddl ? snapshot.ddl.draft : null;
    if (incomingDraft) {
      currentDraft = normalizeDraft(incomingDraft);
    } else {
      var fallbackDialect =
        snapshot && snapshot.settings && SUPPORTED_DBMS[snapshot.settings.defaultDialect]
          ? snapshot.settings.defaultDialect
          : 'oracle';
      currentDraft = createEmptyDraft(fallbackDialect);
    }
    renderAll();
  }

  function initDdlModule() {
    if (isInitialized || !document.getElementById('tab-ddl')) {
      return;
    }
    isInitialized = true;

    currentDraft = loadDraftFromStorage();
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

  DAApp.ddl = {
    init: initDdlModule,
    refreshFromStorage: refreshFromStorage,
    getDraft: function () {
      return JSON.parse(JSON.stringify(currentDraft));
    },
    setDraft: function (draft) {
      currentDraft = normalizeDraft(draft);
      renderAll();
      persistDraftImmediate();
    },
    parseTsv: parseTsvText,
    generateDdl: generateDdl,
    createSampleDraft: createSampleDraft
  };
})(window);
