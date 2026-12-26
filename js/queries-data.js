/* ==========================================================================
   DA Workbench — Default Performance Diagnostic Queries (20 Samples)
   PostgreSQL (5), Oracle (5), Tibero (5), MySQL (5)
   Zero-Build Vanilla JS (No ES Modules, No External Dependencies)
   Namespace: window.DAApp.DEFAULT_QUERIES
   ========================================================================== */

(function (global) {
  'use strict';

  var DAApp = (global.DAApp = global.DAApp || {});

  DAApp.DEFAULT_QUERIES = [
    /* ======================================================================
       PostgreSQL (5)
       ====================================================================== */
    {
      id: 'pg-long-running',
      dbms: 'PostgreSQL',
      category: '세션/락',
      title: 'Long Running 활성 세션 조회 (pg_stat_activity)',
      description:
        '현재 실행 중(active)인 세션 중 지정한 임계 시간({{MIN_SEC}}초) 이상 수행 중인 장기 쿼리와 대기 이벤트를 조회합니다.',
      sql:
        '-- PostgreSQL Long Running 활성 세션 조회 ({{MIN_SEC}}초 이상)\n' +
        'SELECT\n' +
        '    pid,\n' +
        '    usename                                           AS username,\n' +
        '    datname                                           AS db_name,\n' +
        '    client_addr,\n' +
        '    application_name,\n' +
        '    state,\n' +
        '    wait_event_type,\n' +
        '    wait_event,\n' +
        '    ROUND(EXTRACT(EPOCH FROM (now() - query_start))::numeric, 2) AS elapsed_sec,\n' +
        '    query_start,\n' +
        '    LEFT(query, 200)                                  AS query_preview\n' +
        'FROM pg_stat_activity\n' +
        'WHERE state = \'active\'\n' +
        '  AND pid <> pg_backend_pid()\n' +
        '  AND now() - query_start >= INTERVAL \'{{MIN_SEC}} seconds\'\n' +
        'ORDER BY elapsed_sec DESC;',
      tags: ['postgresql', 'long-query', 'pg_stat_activity', 'session'],
      isFavorite: true,
      updatedAt: '2026-02-01T09:00:00.000Z'
    },
    {
      id: 'pg-blocking-locks',
      dbms: 'PostgreSQL',
      category: '세션/락',
      title: 'Blocking / Waiting Lock 세션 추적 (pg_blocking_pids)',
      description:
        'pg_blocking_pids() 함수를 활용해 락 대기 세션과 원인(Blocker) 세션의 PID, 상태, 대기 시간, 실행 SQL을 추적합니다.',
      sql:
        '-- PostgreSQL Blocking / Waiting Lock 세션 추적\n' +
        'SELECT\n' +
        '    w.pid                                             AS wait_pid,\n' +
        '    w.usename                                         AS wait_user,\n' +
        '    w.wait_event_type,\n' +
        '    w.wait_event,\n' +
        '    ROUND(EXTRACT(EPOCH FROM (now() - w.query_start))::numeric, 2) AS wait_sec,\n' +
        '    LEFT(w.query, 150)                                AS wait_query,\n' +
        '    b.pid                                             AS blocker_pid,\n' +
        '    b.usename                                         AS blocker_user,\n' +
        '    b.state                                           AS blocker_state,\n' +
        '    b.client_addr                                     AS blocker_ip,\n' +
        '    LEFT(b.query, 150)                                AS blocker_query\n' +
        'FROM pg_stat_activity w\n' +
        'CROSS JOIN LATERAL unnest(pg_blocking_pids(w.pid)) AS blocker(pid)\n' +
        'JOIN pg_stat_activity b\n' +
        '  ON b.pid = blocker.pid\n' +
        'ORDER BY wait_sec DESC;',
      tags: ['postgresql', 'lock', 'blocking', 'pg_blocking_pids'],
      isFavorite: true,
      updatedAt: '2026-02-01T09:05:00.000Z'
    },
    {
      id: 'pg-dead-tuples-vacuum',
      dbms: 'PostgreSQL',
      category: '인덱스/통계',
      title: 'Dead Tuple 및 Vacuum / Bloat 상태 점검',
      description:
        '특정 스키마 내 테이블의 Live/Dead Tuple 비율과 마지막 Vacuum·AutoVacuum·Analyze 시점을 점검해 Bloat 위험 테이블을 식별합니다.',
      sql:
        '-- PostgreSQL Dead Tuple 및 Vacuum / Bloat 상태 점검\n' +
        'SELECT\n' +
        '    schemaname,\n' +
        '    relname                                           AS table_name,\n' +
        '    n_live_tup                                        AS live_tuples,\n' +
        '    n_dead_tup                                        AS dead_tuples,\n' +
        '    ROUND(\n' +
        '        CASE WHEN (n_live_tup + n_dead_tup) > 0\n' +
        '             THEN (n_dead_tup::numeric / (n_live_tup + n_dead_tup)) * 100\n' +
        '             ELSE 0 END, 2\n' +
        '    )                                                 AS dead_ratio_pct,\n' +
        '    last_vacuum,\n' +
        '    last_autovacuum,\n' +
        '    last_analyze,\n' +
        '    last_autoanalyze\n' +
        'FROM pg_stat_user_tables\n' +
        'WHERE schemaname = \'{{SCHEMA}}\'\n' +
        'ORDER BY n_dead_tup DESC, dead_ratio_pct DESC;',
      tags: ['postgresql', 'vacuum', 'dead-tuple', 'bloat'],
      isFavorite: false,
      updatedAt: '2026-02-01T09:10:00.000Z'
    },
    {
      id: 'pg-unused-indexes',
      dbms: 'PostgreSQL',
      category: '인덱스/통계',
      title: '미사용 인덱스 조회 (idx_scan = 0)',
      description:
        '통계 수집 이후 스캔 횟수(idx_scan)가 0인 비고유(Non-Unique) 인덱스를 찾아 불필요한 쓰기 부하 및 용량 낭비를 점검합니다.',
      sql:
        '-- PostgreSQL 미사용 인덱스 조회 (PK/Unique 제외)\n' +
        'SELECT\n' +
        '    ui.schemaname,\n' +
        '    ui.relname                                        AS table_name,\n' +
        '    ui.indexrelname                                   AS index_name,\n' +
        '    ui.idx_scan,\n' +
        '    pg_size_pretty(pg_relation_size(ui.indexrelid))   AS index_size,\n' +
        '    pg_relation_size(ui.indexrelid)                   AS index_bytes,\n' +
        '    idx.indisunique                                   AS is_unique,\n' +
        '    idx.indisprimary                                  AS is_primary\n' +
        'FROM pg_stat_user_indexes ui\n' +
        'JOIN pg_index idx\n' +
        '  ON ui.indexrelid = idx.indexrelid\n' +
        'WHERE ui.schemaname = \'{{SCHEMA}}\'\n' +
        '  AND ui.idx_scan = 0\n' +
        '  AND idx.indisprimary = false\n' +
        '  AND idx.indisunique = false\n' +
        'ORDER BY pg_relation_size(ui.indexrelid) DESC;',
      tags: ['postgresql', 'unused-index', 'idx_scan', 'tuning'],
      isFavorite: false,
      updatedAt: '2026-02-01T09:15:00.000Z'
    },
    {
      id: 'pg-table-size-top',
      dbms: 'PostgreSQL',
      category: '용량/스토리지',
      title: '테이블 및 인덱스 용량 Top N (pg_total_relation_size)',
      description:
        '특정 스키마에서 테이블 본체(Heap), 인덱스, TOAST를 합산한 총 용량 기준 상위 {{TOP_N}}개 테이블을 조회합니다.',
      sql:
        '-- PostgreSQL 테이블 및 인덱스 용량 Top {{TOP_N}}\n' +
        'SELECT\n' +
        '    n.nspname                                         AS schema_name,\n' +
        '    c.relname                                         AS table_name,\n' +
        '    pg_size_pretty(pg_total_relation_size(c.oid))     AS total_size,\n' +
        '    pg_size_pretty(pg_table_size(c.oid))              AS table_size,\n' +
        '    pg_size_pretty(pg_indexes_size(c.oid))            AS index_size,\n' +
        '    ROUND(pg_total_relation_size(c.oid) / 1024.0 / 1024.0, 2) AS total_mb,\n' +
        '    c.reltuples::bigint                               AS est_rows\n' +
        'FROM pg_class c\n' +
        'JOIN pg_namespace n\n' +
        '  ON n.oid = c.relnamespace\n' +
        'WHERE c.relkind IN (\'r\', \'p\')\n' +
        '  AND n.nspname = \'{{SCHEMA}}\'\n' +
        'ORDER BY pg_total_relation_size(c.oid) DESC\n' +
        'LIMIT {{TOP_N}};',
      tags: ['postgresql', 'storage', 'capacity', 'pg_total_relation_size'],
      isFavorite: false,
      updatedAt: '2026-02-01T09:20:00.000Z'
    },

    /* ======================================================================
       Oracle (5)
       ====================================================================== */
    {
      id: 'ora-blocking-locks',
      dbms: 'Oracle',
      category: '세션/락',
      title: 'Blocking / Waiting Lock 세션 추적 (gv$session, gv$lock)',
      description:
        'RAC 환경(GV$) 기준으로 Lock을 점유한 Blocker 세션과 대기 중인 Waiter 세션, 락 유형·모드, 대기 시간을 조회합니다.',
      sql:
        '-- Oracle Blocking / Waiting Lock 세션 추적 (RAC 지원)\n' +
        'SELECT\n' +
        '    b.inst_id              AS blocker_inst,\n' +
        '    b.sid                  AS blocker_sid,\n' +
        '    b.serial#              AS blocker_serial,\n' +
        '    b.username             AS blocker_user,\n' +
        '    b.status               AS blocker_status,\n' +
        '    b.sql_id               AS blocker_sql_id,\n' +
        '    bl.type                AS lock_type,\n' +
        '    bl.lmode               AS hold_mode,\n' +
        '    w.inst_id              AS wait_inst,\n' +
        '    w.sid                  AS wait_sid,\n' +
        '    w.serial#              AS wait_serial,\n' +
        '    w.username             AS wait_user,\n' +
        '    wl.request             AS req_mode,\n' +
        '    w.event                AS wait_event,\n' +
        '    w.seconds_in_wait      AS wait_sec,\n' +
        '    w.sql_id               AS wait_sql_id\n' +
        'FROM gv$lock bl\n' +
        'JOIN gv$lock wl\n' +
        '  ON bl.id1 = wl.id1\n' +
        ' AND bl.id2 = wl.id2\n' +
        ' AND bl.block > 0\n' +
        ' AND wl.request > 0\n' +
        'JOIN gv$session b\n' +
        '  ON bl.inst_id = b.inst_id\n' +
        ' AND bl.sid     = b.sid\n' +
        'JOIN gv$session w\n' +
        '  ON wl.inst_id = w.inst_id\n' +
        ' AND wl.sid     = w.sid\n' +
        'ORDER BY w.seconds_in_wait DESC;',
      tags: ['oracle', 'lock', 'blocking', 'gv$session', 'gv$lock'],
      isFavorite: true,
      updatedAt: '2026-02-01T09:25:00.000Z'
    },
    {
      id: 'ora-tablespace-usage',
      dbms: 'Oracle',
      category: '용량/스토리지',
      title: '테이블스페이스 사용률 조회 (dba_tablespace_usage_metrics)',
      description:
        'AUTOEXTEND 최대 크기를 반영한 Oracle 공식 메트릭 뷰(dba_tablespace_usage_metrics)로 테이블스페이스 사용률을 점검합니다.',
      sql:
        '-- Oracle 테이블스페이스 사용률 조회 (AUTOEXTEND 반영)\n' +
        'SELECT\n' +
        '    m.tablespace_name,\n' +
        '    t.contents,\n' +
        '    ROUND(m.used_space * t.block_size / 1024 / 1024, 2)              AS used_mb,\n' +
        '    ROUND(m.tablespace_size * t.block_size / 1024 / 1024, 2)         AS max_size_mb,\n' +
        '    ROUND((m.tablespace_size - m.used_space) * t.block_size / 1024 / 1024, 2) AS free_mb,\n' +
        '    ROUND(m.used_percent, 2)                                         AS used_pct\n' +
        'FROM dba_tablespace_usage_metrics m\n' +
        'JOIN dba_tablespaces t\n' +
        '  ON m.tablespace_name = t.tablespace_name\n' +
        'ORDER BY m.used_percent DESC;',
      tags: ['oracle', 'tablespace', 'storage', 'usage-metrics'],
      isFavorite: false,
      updatedAt: '2026-02-01T09:30:00.000Z'
    },
    {
      id: 'ora-top-elapsed-sql',
      dbms: 'Oracle',
      category: '슬로우쿼리',
      title: 'Top Elapsed / Buffer Gets SQL 조회 (v$sql)',
      description:
        '누적 경과시간(Elapsed Time)과 논리적 I/O(Buffer Gets)가 높은 상위 {{TOP_N}}개 SQL을 조회해 튜닝 우선순위를 선정합니다.',
      sql:
        '-- Oracle Top Elapsed / Buffer Gets SQL 조회 (Top {{TOP_N}})\n' +
        'SELECT *\n' +
        'FROM (\n' +
        '    SELECT\n' +
        '        sql_id,\n' +
        '        plan_hash_value,\n' +
        '        parsing_schema_name,\n' +
        '        executions,\n' +
        '        ROUND(elapsed_time / 1000000, 3)                                   AS total_elapsed_sec,\n' +
        '        ROUND(elapsed_time / DECODE(executions, 0, 1, executions) / 1000, 2) AS avg_elapsed_ms,\n' +
        '        buffer_gets,\n' +
        '        ROUND(buffer_gets / DECODE(executions, 0, 1, executions), 1)       AS gets_per_exec,\n' +
        '        disk_reads,\n' +
        '        rows_processed,\n' +
        '        SUBSTR(sql_text, 1, 140)                                           AS sql_preview\n' +
        '    FROM v$sql\n' +
        '    WHERE executions > 0\n' +
        '      AND parsing_schema_name NOT IN (\'SYS\', \'SYSTEM\')\n' +
        '    ORDER BY elapsed_time DESC, buffer_gets DESC\n' +
        ')\n' +
        'WHERE ROWNUM <= {{TOP_N}};',
      tags: ['oracle', 'slow-sql', 'v$sql', 'buffer-gets', 'tuning'],
      isFavorite: true,
      updatedAt: '2026-02-01T09:35:00.000Z'
    },
    {
      id: 'ora-segment-size-top',
      dbms: 'Oracle',
      category: '용량/스토리지',
      title: '스키마별 테이블 / 인덱스 용량 Top N (dba_segments)',
      description:
        '특정 스키마({{SCHEMA}})에서 용량을 가장 많이 차지하는 테이블 및 인덱스 세그먼트 상위 {{TOP_N}}건을 조회합니다.',
      sql:
        '-- Oracle 스키마별 테이블/인덱스 용량 Top {{TOP_N}}\n' +
        'SELECT *\n' +
        'FROM (\n' +
        '    SELECT\n' +
        '        owner,\n' +
        '        segment_name,\n' +
        '        segment_type,\n' +
        '        tablespace_name,\n' +
        '        extents,\n' +
        '        ROUND(bytes / 1024 / 1024, 2) AS size_mb\n' +
        '    FROM dba_segments\n' +
        '    WHERE owner = UPPER(\'{{SCHEMA}}\')\n' +
        '      AND segment_type IN (\'TABLE\', \'TABLE PARTITION\', \'INDEX\', \'INDEX PARTITION\')\n' +
        '    ORDER BY bytes DESC\n' +
        ')\n' +
        'WHERE ROWNUM <= {{TOP_N}};',
      tags: ['oracle', 'dba_segments', 'storage', 'top-n'],
      isFavorite: false,
      updatedAt: '2026-02-01T09:40:00.000Z'
    },
    {
      id: 'ora-stale-statistics',
      dbms: 'Oracle',
      category: '인덱스/통계',
      title: '통계정보 Stale(갱신 필요) 테이블 점검 (dba_tab_statistics)',
      description:
        '옵티마이저 실행계획 왜곡 원인이 되는 Stale 상태이거나 통계가 한 번도 수집되지 않은 테이블을 점검합니다.',
      sql:
        '-- Oracle 통계정보 Stale 또는 미수집 테이블 점검\n' +
        'SELECT\n' +
        '    owner,\n' +
        '    table_name,\n' +
        '    partition_name,\n' +
        '    num_rows,\n' +
        '    blocks,\n' +
        '    stale_stats,\n' +
        '    stattype_locked,\n' +
        '    TO_CHAR(last_analyzed, \'YYYY-MM-DD HH24:MI:SS\') AS last_analyzed_at\n' +
        'FROM dba_tab_statistics\n' +
        'WHERE owner = UPPER(\'{{SCHEMA}}\')\n' +
        '  AND (stale_stats = \'YES\' OR last_analyzed IS NULL)\n' +
        'ORDER BY stale_stats DESC NULLS FIRST, num_rows DESC NULLS LAST;',
      tags: ['oracle', 'statistics', 'stale', 'dba_tab_statistics'],
      isFavorite: false,
      updatedAt: '2026-02-01T09:45:00.000Z'
    },

    /* ======================================================================
       Tibero (5)
       ====================================================================== */
    {
      id: 'tib-lock-holder-waiter',
      dbms: 'Tibero',
      category: '세션/락',
      title: 'Lock 대기 및 홀더 세션 조회 (v$lock, v$session)',
      description:
        'Tibero v$lock과 v$session을 조인해 락 홀더(Blocker)와 대기자(Waiter) 세션 정보 및 수행 중인 SQL_ID를 추적합니다.',
      sql:
        '-- Tibero Lock 대기 및 홀더 세션 조회\n' +
        'SELECT\n' +
        '    b.sid                 AS holder_sid,\n' +
        '    b.serial#             AS holder_serial,\n' +
        '    b.username            AS holder_user,\n' +
        '    b.status              AS holder_status,\n' +
        '    b.ipaddr              AS holder_ip,\n' +
        '    b.sql_id              AS holder_sql_id,\n' +
        '    lk.type               AS lock_type,\n' +
        '    blk.lmode             AS hold_mode,\n' +
        '    lk.request            AS req_mode,\n' +
        '    w.sid                 AS waiter_sid,\n' +
        '    w.serial#             AS waiter_serial,\n' +
        '    w.username            AS waiter_user,\n' +
        '    w.sql_id              AS waiter_sql_id\n' +
        'FROM v$lock lk\n' +
        'JOIN v$session w\n' +
        '  ON lk.thr_id = w.sid\n' +
        'JOIN v$lock blk\n' +
        '  ON lk.id1 = blk.id1\n' +
        ' AND lk.id2 = blk.id2\n' +
        ' AND blk.lmode > 0\n' +
        'JOIN v$session b\n' +
        '  ON blk.thr_id = b.sid\n' +
        'WHERE lk.request > 0\n' +
        'ORDER BY b.sid, w.sid;',
      tags: ['tibero', 'lock', 'holder', 'v$lock', 'v$session'],
      isFavorite: false,
      updatedAt: '2026-02-01T09:50:00.000Z'
    },
    {
      id: 'tib-tablespace-usage',
      dbms: 'Tibero',
      category: '용량/스토리지',
      title: '테이블스페이스 사용률 조회 (dba_data_files, dba_free_space)',
      description:
        'Tibero 데이터파일 할당량과 여유 공간을 집계하여 테이블스페이스별 사용량(MB)과 사용률(%)을 확인합니다.',
      sql:
        '-- Tibero 테이블스페이스 사용률 조회\n' +
        'SELECT\n' +
        '    df.tablespace_name,\n' +
        '    ROUND(df.total_mb, 2)                                              AS total_mb,\n' +
        '    ROUND(df.total_mb - NVL(fs.free_mb, 0), 2)                         AS used_mb,\n' +
        '    ROUND(NVL(fs.free_mb, 0), 2)                                       AS free_mb,\n' +
        '    ROUND((df.total_mb - NVL(fs.free_mb, 0)) / df.total_mb * 100, 2)   AS used_pct,\n' +
        '    ROUND(df.max_mb, 2)                                                AS max_autoext_mb\n' +
        'FROM (\n' +
        '    SELECT\n' +
        '        tablespace_name,\n' +
        '        SUM(bytes) / 1024 / 1024 AS total_mb,\n' +
        '        SUM(CASE WHEN autoextensible = \'YES\' THEN maxbytes ELSE bytes END) / 1024 / 1024 AS max_mb\n' +
        '    FROM dba_data_files\n' +
        '    GROUP BY tablespace_name\n' +
        ') df\n' +
        'LEFT JOIN (\n' +
        '    SELECT\n' +
        '        tablespace_name,\n' +
        '        SUM(bytes) / 1024 / 1024 AS free_mb\n' +
        '    FROM dba_free_space\n' +
        '    GROUP BY tablespace_name\n' +
        ') fs\n' +
        '  ON df.tablespace_name = fs.tablespace_name\n' +
        'ORDER BY used_pct DESC;',
      tags: ['tibero', 'tablespace', 'dba_data_files', 'storage'],
      isFavorite: false,
      updatedAt: '2026-02-01T09:55:00.000Z'
    },
    {
      id: 'tib-top-slow-sql',
      dbms: 'Tibero',
      category: '슬로우쿼리',
      title: 'Top Slow SQL 조회 (v$sqlarea)',
      description:
        'Tibero v$sqlarea에서 누적 실행시간(elapsed_time)과 평균 수행시간이 큰 상위 {{TOP_N}}개 SQL을 추출합니다.',
      sql:
        '-- Tibero Top Slow SQL 조회 (v$sqlarea, Top {{TOP_N}})\n' +
        'SELECT *\n' +
        'FROM (\n' +
        '    SELECT\n' +
        '        sql_id,\n' +
        '        executions,\n' +
        '        ROUND(elapsed_time / 1000000, 3)                                   AS total_elapsed_sec,\n' +
        '        ROUND(elapsed_time / DECODE(executions, 0, 1, executions) / 1000, 2) AS avg_elapsed_ms,\n' +
        '        buffer_gets,\n' +
        '        disk_reads,\n' +
        '        rows_processed,\n' +
        '        SUBSTR(sql_text, 1, 140)                                           AS sql_preview\n' +
        '    FROM v$sqlarea\n' +
        '    WHERE executions > 0\n' +
        '    ORDER BY elapsed_time DESC\n' +
        ')\n' +
        'WHERE ROWNUM <= {{TOP_N}};',
      tags: ['tibero', 'slow-sql', 'v$sqlarea', 'tuning'],
      isFavorite: false,
      updatedAt: '2026-02-01T10:00:00.000Z'
    },
    {
      id: 'tib-segment-size-top',
      dbms: 'Tibero',
      category: '용량/스토리지',
      title: '스키마별 세그먼트 용량 Top N (dba_segments)',
      description:
        'Tibero 특정 스키마({{SCHEMA}}) 내 용량 상위 {{TOP_N}}개 테이블·인덱스 세그먼트 및 익스텐트 수를 조회합니다.',
      sql:
        '-- Tibero 스키마별 세그먼트 용량 Top {{TOP_N}}\n' +
        'SELECT *\n' +
        'FROM (\n' +
        '    SELECT\n' +
        '        owner,\n' +
        '        segment_name,\n' +
        '        segment_type,\n' +
        '        tablespace_name,\n' +
        '        extents,\n' +
        '        ROUND(bytes / 1024 / 1024, 2) AS size_mb\n' +
        '    FROM dba_segments\n' +
        '    WHERE owner = UPPER(\'{{SCHEMA}}\')\n' +
        '    ORDER BY bytes DESC\n' +
        ')\n' +
        'WHERE ROWNUM <= {{TOP_N}};',
      tags: ['tibero', 'dba_segments', 'storage', 'capacity'],
      isFavorite: false,
      updatedAt: '2026-02-01T10:05:00.000Z'
    },
    {
      id: 'tib-active-sessions',
      dbms: 'Tibero',
      category: '세션/락',
      title: '현재 Active 세션 및 수행 SQL 조회 (v$session, v$sql)',
      description:
        '현재 RUNNING/ACTIVE 상태로 부하를 유발하고 있는 Tibero 세션과 실행 중인 SQL 본문을 실시간으로 확인합니다.',
      sql:
        '-- Tibero 현재 Active 세션 및 수행 SQL 조회\n' +
        'SELECT\n' +
        '    s.sid,\n' +
        '    s.serial#,\n' +
        '    s.username,\n' +
        '    s.status,\n' +
        '    s.prog_name,\n' +
        '    s.ipaddr,\n' +
        '    s.sql_id,\n' +
        '    s.sql_et               AS sql_elapsed_sec,\n' +
        '    SUBSTR(q.sql_text, 1, 180) AS sql_preview\n' +
        'FROM v$session s\n' +
        'LEFT JOIN v$sql q\n' +
        '  ON s.sql_id = q.sql_id\n' +
        'WHERE s.status = \'RUNNING\'\n' +
        '  AND s.username IS NOT NULL\n' +
        'ORDER BY s.sql_et DESC;',
      tags: ['tibero', 'active-session', 'v$session', 'v$sql'],
      isFavorite: false,
      updatedAt: '2026-02-01T10:10:00.000Z'
    },

    /* ======================================================================
       MySQL (5)
       ====================================================================== */
    {
      id: 'mys-long-processlist',
      dbms: 'MySQL',
      category: '세션/락',
      title: '현재 실행 중인 Long Query 조회 (information_schema.processlist)',
      description:
        '현재 Sleep이 아닌 활성 스레드 중 {{MIN_SEC}}초 이상 실행되고 있는 장기 쿼리와 상태(STATE)를 실시간 조회합니다.',
      sql:
        '-- MySQL 현재 실행 중인 Long Query 조회 ({{MIN_SEC}}초 이상)\n' +
        'SELECT\n' +
        '    id                    AS thread_id,\n' +
        '    user,\n' +
        '    host,\n' +
        '    db,\n' +
        '    command,\n' +
        '    time                  AS elapsed_sec,\n' +
        '    state,\n' +
        '    LEFT(info, 200)       AS query_preview\n' +
        'FROM information_schema.processlist\n' +
        'WHERE command <> \'Sleep\'\n' +
        '  AND time >= {{MIN_SEC}}\n' +
        '  AND id <> CONNECTION_ID()\n' +
        'ORDER BY time DESC;',
      tags: ['mysql', 'long-query', 'processlist', 'session'],
      isFavorite: false,
      updatedAt: '2026-02-01T10:15:00.000Z'
    },
    {
      id: 'mys-innodb-lock-waits',
      dbms: 'MySQL',
      category: '세션/락',
      title: 'InnoDB Lock 대기 트랜잭션 조회 (MySQL 8.0 data_lock_waits)',
      description:
        'MySQL 8.0 performance_schema.data_lock_waits와 innodb_trx를 조인해 블로킹 트랜잭션, 락 대상 테이블·인덱스, 대기 시간을 진단합니다.',
      sql:
        '-- MySQL 8.0 InnoDB Lock 대기 트랜잭션 조회\n' +
        'SELECT\n' +
        '    r.trx_id                                         AS waiting_trx_id,\n' +
        '    r.trx_mysql_thread_id                            AS waiting_thread_id,\n' +
        '    TIMESTAMPDIFF(SECOND, r.trx_wait_started, NOW()) AS wait_sec,\n' +
        '    r.trx_query                                      AS waiting_query,\n' +
        '    b.trx_id                                         AS blocking_trx_id,\n' +
        '    b.trx_mysql_thread_id                            AS blocking_thread_id,\n' +
        '    b.trx_state                                      AS blocking_state,\n' +
        '    b.trx_query                                      AS blocking_query,\n' +
        '    dl.OBJECT_SCHEMA                                 AS lock_schema,\n' +
        '    dl.OBJECT_NAME                                   AS lock_table,\n' +
        '    dl.INDEX_NAME                                    AS lock_index,\n' +
        '    dl.LOCK_MODE                                     AS lock_mode\n' +
        'FROM performance_schema.data_lock_waits w\n' +
        'JOIN information_schema.innodb_trx b\n' +
        '  ON b.trx_id = w.BLOCKING_ENGINE_TRANSACTION_ID\n' +
        'JOIN information_schema.innodb_trx r\n' +
        '  ON r.trx_id = w.REQUESTING_ENGINE_TRANSACTION_ID\n' +
        'LEFT JOIN performance_schema.data_locks dl\n' +
        '  ON dl.ENGINE_LOCK_ID = w.REQUESTING_ENGINE_LOCK_ID\n' +
        'ORDER BY wait_sec DESC;',
      tags: ['mysql', 'innodb', 'lock', 'data_lock_waits'],
      isFavorite: true,
      updatedAt: '2026-02-01T10:20:00.000Z'
    },
    {
      id: 'mys-table-storage-free',
      dbms: 'MySQL',
      category: '용량/스토리지',
      title: '테이블 / 인덱스 용량 및 단편화(data_free) 조회',
      description:
        '특정 스키마({{SCHEMA}})에서 총 용량 상위 {{TOP_N}}개 테이블의 데이터·인덱스 크기 및 단편화 여유 공간(data_free)을 점검합니다.',
      sql:
        '-- MySQL 테이블/인덱스 용량 및 단편화(data_free) Top {{TOP_N}}\n' +
        'SELECT\n' +
        '    table_schema,\n' +
        '    table_name,\n' +
        '    engine,\n' +
        '    table_rows,\n' +
        '    ROUND(data_length / 1024 / 1024, 2)                    AS data_mb,\n' +
        '    ROUND(index_length / 1024 / 1024, 2)                   AS index_mb,\n' +
        '    ROUND((data_length + index_length) / 1024 / 1024, 2)   AS total_mb,\n' +
        '    ROUND(data_free / 1024 / 1024, 2)                      AS data_free_mb,\n' +
        '    ROUND(\n' +
        '        CASE WHEN (data_length + index_length + data_free) > 0\n' +
        '             THEN (data_free / (data_length + index_length + data_free)) * 100\n' +
        '             ELSE 0 END, 2\n' +
        '    )                                                      AS frag_pct\n' +
        'FROM information_schema.tables\n' +
        'WHERE table_schema = \'{{SCHEMA}}\'\n' +
        '  AND table_type = \'BASE TABLE\'\n' +
        'ORDER BY (data_length + index_length) DESC\n' +
        'LIMIT {{TOP_N}};',
      tags: ['mysql', 'storage', 'data_free', 'fragmentation'],
      isFavorite: false,
      updatedAt: '2026-02-01T10:25:00.000Z'
    },
    {
      id: 'mys-unused-indexes',
      dbms: 'MySQL',
      category: '인덱스/통계',
      title: '미사용 인덱스 조회 (sys.schema_unused_indexes)',
      description:
        'MySQL sys 스키마의 schema_unused_indexes 뷰를 통해 서버 기동 이후 한 번도 사용되지 않은 인덱스를 조회합니다.',
      sql:
        '-- MySQL 미사용 인덱스 조회 (sys.schema_unused_indexes)\n' +
        'SELECT\n' +
        '    object_schema AS schema_name,\n' +
        '    object_name   AS table_name,\n' +
        '    index_name\n' +
        'FROM sys.schema_unused_indexes\n' +
        'WHERE object_schema = \'{{SCHEMA}}\'\n' +
        'ORDER BY object_name, index_name;',
      tags: ['mysql', 'unused-index', 'sys', 'tuning'],
      isFavorite: false,
      updatedAt: '2026-02-01T10:30:00.000Z'
    },
    {
      id: 'mys-top-slow-fullscan',
      dbms: 'MySQL',
      category: '슬로우쿼리',
      title: 'Top Slow / Full Scan SQL 조회 (sys.statement_analysis)',
      description:
        'sys.statement_analysis에서 총 지연시간(total_latency)과 Full Table Scan 발생 여부를 기준으로 상위 {{TOP_N}}개 SQL을 진단합니다.',
      sql:
        '-- MySQL Top Slow / Full Scan SQL 조회 (sys.statement_analysis, Top {{TOP_N}})\n' +
        'SELECT\n' +
        '    db,\n' +
        '    full_scan,\n' +
        '    exec_count,\n' +
        '    total_latency,\n' +
        '    avg_latency,\n' +
        '    max_latency,\n' +
        '    rows_sent,\n' +
        '    rows_examined,\n' +
        '    rows_examined_avg,\n' +
        '    tmp_tables,\n' +
        '    tmp_disk_tables,\n' +
        '    LEFT(query, 180) AS query_digest\n' +
        'FROM sys.statement_analysis\n' +
        'ORDER BY total_latency DESC\n' +
        'LIMIT {{TOP_N}};',
      tags: ['mysql', 'slow-sql', 'full-scan', 'sys.statement_analysis'],
      isFavorite: false,
      updatedAt: '2026-02-01T10:35:00.000Z'
    }
  ];
})(window);
