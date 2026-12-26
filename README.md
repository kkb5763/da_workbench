# DA Workbench

별도의 서버, 빌드 도구, 외부 CDN 없이 로컬 브라우저(`file://`)와 GitHub Pages에서 즉시 실행되는 **Zero-Build 바닐라 HTML/CSS/JS 기반 데이터 아키텍트(DA) 실무 워크벤치**입니다.

모든 데이터는 사용자의 브라우저 `localStorage`에만 저장되며 외부 서버로 전송되지 않으므로 사내 폐쇄망이나 보안 환경에서도 안전하게 사용할 수 있습니다.

---

## 주요 기능

### 1. 테이블 DDL 생성기 (Oracle · Tibero · MySQL · PostgreSQL)
- **실시간 2단 워크벤치**: 좌측에서 테이블·컬럼·인덱스 정보를 입력하면 우측 패널에 DBMS별 표준 DDL이 즉시 생성됩니다.
- **2트랙 컬럼 입력**:
  - **엑셀(TSV) 붙여넣기**: 엑셀 테이블 정의서에서 복사한 행(`컬럼영문명 \t 컬럼한글명 \t 데이터타입 \t 길이 \t PK(Y/N) \t NOT NULL(Y/N) \t DEFAULT`)을 그대로 붙여넣어 일괄 파싱할 수 있습니다(헤더 행 자동 감지 제외).
  - **인라인 편집 그리드**: 셀 직접 수정, `[+ 행 추가]`, `[삭제]`, DBMS별 `[샘플 채우기]`를 지원합니다.
- **인덱스 정의**: 인덱스명, 대상 컬럼(콤마 구분 및 `ASC`/`DESC` 지원), `UNIQUE` 옵션을 행 단위로 관리합니다.
- **DBMS 방언별 문법 지원**:
  - **Oracle / Tibero**: `CREATE TABLE`, `ALTER TABLE ... ADD CONSTRAINT PK_...`, `COMMENT ON TABLE/COLUMN`, `CREATE [UNIQUE] INDEX`
  - **MySQL**: 인라인 `COMMENT`, `PRIMARY KEY`, `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`, `CREATE [UNIQUE] INDEX`
  - **PostgreSQL**: `CREATE TABLE`, `ALTER TABLE ... ADD CONSTRAINT pk_...`, `COMMENT ON TABLE/COLUMN`, 스키마 접두사 없는 표준 `CREATE [UNIQUE] INDEX`
- **출력 및 자동 저장**: `[클립보드 복사]`(`file://` 호환 폴백 포함), `[.sql 파일 다운로드]`(`테이블명.sql`), `[초기화]` 및 `localStorage` 자동 저장/복원.

### 2. 성능 지표 쿼리 모음집 (4개 DBMS × 5종, 총 20종 기본 탑재)
- **실무 진단 쿼리 20종 기본 적재**: 최초 실행 시 `localStorage`가 비어 있으면 아래 20종 쿼리가 자동 적재됩니다.

| DBMS | 탑재 쿼리 (각 5종) |
| :--- | :--- |
| **PostgreSQL** | Long Running 활성 세션 (`pg_stat_activity`), Blocking/Waiting Lock (`pg_blocking_pids`), Dead Tuple & Vacuum 점검 (`pg_stat_user_tables`), 미사용 인덱스 (`idx_scan = 0`), 테이블/인덱스 용량 Top N (`pg_total_relation_size`) |
| **Oracle** | Blocking/Waiting Lock (`gv$session`, `gv$lock`), 테이블스페이스 사용률 (`dba_tablespace_usage_metrics`), Top Elapsed/Buffer Gets SQL (`v$sql`), 스키마별 세그먼트 용량 Top N (`dba_segments`), Stale 통계 테이블 점검 (`dba_tab_statistics`) |
| **Tibero** | Lock 대기 및 홀더 세션 (`v$lock`, `v$session`), 테이블스페이스 사용률 (`dba_data_files`, `dba_free_space`), Top Slow SQL (`v$sqlarea`), 스키마별 세그먼트 용량 Top N (`dba_segments`), 현재 Active 세션 및 수행 SQL (`v$session`, `v$sql`) |
| **MySQL** | 현재 실행 중 Long Query (`information_schema.processlist`), InnoDB Lock 대기 트랜잭션 (`performance_schema.data_lock_waits`), 용량 및 단편화 `data_free` (`information_schema.tables`), 미사용 인덱스 (`sys.schema_unused_indexes`), Top Slow / Full Scan SQL (`sys.statement_analysis`) |

- **필터 & 통합 검색**: DBMS 필터, 카테고리 필터(`세션/락`, `슬로우쿼리`, `용량/스토리지`, `인덱스/통계`), 제목·설명·태그·SQL 본문 실시간 통합 검색, `[즐겨찾기만 보기]` 토글.
- **동적 변수 치환**: SQL 본문의 `{{SCHEMA}}`, `{{TABLE_NAME}}`, `{{MIN_SEC}}`, `{{TOP_N}}` 등을 정규식으로 자동 감지해 입력 필드를 생성하고 기본값(`TOP_N=20`, `MIN_SEC=5` 등)을 제안합니다. 값 입력 시 실시간 치환 및 `[SQL 복사]`가 가능합니다.
- **CRUD 관리**: `[+ 새 쿼리 추가]`, `[수정]`, `[삭제]`, `[즐겨찾기 토글]`, `[기본 쿼리 복원]`(사용자 정의 쿼리 유지).

### 3. JSON 백업 및 복원
- **통합 로컬 저장소**: `DA_WORKBENCH_DATA` 단일 키에 DDL 작업 초안, 성능 쿼리 목록, 테마·활성 탭 설정을 저장합니다.
- **백업 저장 (`.json`)**: `da-workbench-backup-YYYY-MM-DD.json` 형식으로 로컬 JSON 파일을 다운로드합니다.
- **백업 불러오기 (`.json`)**:
  - **기존 데이터와 병합**: ID 기준으로 중복을 제거해 신규 항목을 추가하고 동일 ID는 최신 수정본 기준으로 반영합니다.
  - **전체 덮어쓰기**: 현재 로컬 데이터를 백업 파일의 상태로 완전히 교체합니다.
  - 복원 완료 시 페이지 새로고침 없이 DDL 생성기와 성능 쿼리 모음집 화면이 즉시 갱신됩니다.
- **File System Access API 확장**: Chrome/Edge HTTPS 환경(GitHub Pages 등)에서는 `[원본 파일 연결 열기]`를 통해 연결된 백업 파일에 직접 덮어쓰기 저장할 수 있습니다.

---

## 파일 구조 및 스크립트 로딩 순서

외부 프레임워크·번들러·ES Modules(`type="module"`)를 사용하지 않고 전역 네임스페이스(`window.DAApp`)와 `<script defer>` 의존성 순서로 구성되어 있습니다.

```text
.
├── index.html          # 대시보드 레이아웃, DDL/쿼리 탭 마크업, 복원/편집 모달
├── style.css           # 시스템 폰트 기반 라이트/다크 중립 톤 스타일시트
├── README.md           # 프로젝트 안내 및 배포 가이드
└── js/
    ├── storage.js      # (1) localStorage 유틸리티, JSON 백업/복원, File System Access API
    ├── queries-data.js # (2) 4개 DBMS별 실무 성능 진단 쿼리 20종 기본 데이터
    ├── ddl.js          # (3) 탭 1: 테이블 DDL 생성기 (TSV 파서, 실시간 SQL 생성)
    ├── queries.js      # (4) 탭 2: 성능 쿼리 모음집 (필터, {{변수}} 치환, CRUD)
    └── app.js          # (5) 진입점: 모듈 초기화, 탭/테마/백업 모달 및 무새로고침 리렌더링
```

---

## 로컬 실행 방법 (`file://`)

별도의 Node.js 설치나 웹 서버 실행이 필요 없습니다.

1. 저장소를 내려받습니다.
   ```bash
   git clone <저장소_URL>
   ```
   또는 GitHub에서 **Code → Download ZIP**으로 압축을 해제합니다.
2. 프로젝트 폴더의 `index.html` 파일을 Chrome, Edge, Firefox, Safari 등 브라우저에서 직접 더블클릭하여 엽니다.
3. CORS 제약 없이 즉시 모든 기능(DDL 생성, 쿼리 변수 치환, `localStorage` 자동 저장, JSON 파일 백업/복원)을 사용할 수 있습니다.

---

## GitHub Pages 배포 가이드

팀 내 공유나 사내/개인 HTTPS 환경(File System Access API 직접 저장 포함)에서 사용하려면 GitHub Pages에 정적 파일 그대로 배포하면 됩니다.

1. 위 파일(`index.html`, `style.css`, `js/*`, `README.md`)을 GitHub 저장소의 `main` 브랜치 루트에 푸시합니다.
2. GitHub 저장소 상단의 **Settings → Pages** 메뉴로 이동합니다.
3. **Build and deployment** 항목에서 아래와 같이 설정합니다.
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)` 선택 후 **Save** 클릭
4. 약 1~2분 후 상단에 표시되는 `https://<username>.github.io/<repository>/` 주소로 접속합니다.
5. HTTPS 환경에서 접속하면 백업 불러오기 모달에 **[원본 파일 연결 열기]** 버튼이 자동 활성화되어 로컬 JSON 백업 파일과 직접 연동할 수 있습니다.
