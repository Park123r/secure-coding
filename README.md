# 🔒 안전한 소형 중고 거래 플랫폼 (SecureMarket)

본 프로젝트는 보안 취약점을 예방하는 **시큐어 코딩(Secure Coding)** 설계 방침에 맞추어 개발된 **안전한 소형 중고 거래 플랫폼**입니다. 회원가입/로그인, 상품 등록/수정/삭제/조회, 상품 검색, 1:1 안전 채팅, 동시성 제어가 탑재된 가상 송금 및 관리자 제어 대시보드를 제공합니다.

---

## 🛠 기술 스택 및 아키텍처

- **Backend**: Node.js, Express Framework
- **Database**: SQLite3 (임베디드 파일형 데이터베이스)
- **Frontend**: Vanilla HTML5, CSS3, ES6 Javascript (Single Page Application 구조)
- **Security Middlewares**: Helmet (보안 HTTP 헤더 및 CSP 주입), Express-Rate-Limit (인증 대입 공격 차단), Cookie-Parser (HttpOnly 세션 처리), BcryptJS (비밀번호 암호화), Validator (입력 필터링)

---

## 💻 설치 및 로컬 실행 방법

본 프로젝트를 로컬 환경에서 실행하고 검증하는 방법은 다음과 같습니다.

### 1. 사전 요구사항
- [Node.js](https://nodejs.org/) (버전 18.0 이상 권장)가 설치되어 있어야 합니다.

### 2. 프로젝트 클론 및 패키지 설치
프로젝트 폴더로 이동한 뒤 필요한 종속성 패키지를 설치합니다.
```bash
npm install
```

### 3. 환경 변수 설정
프로젝트 루트 경로에 `.env` 파일을 생성하고 아래와 같이 환경 설정을 추가합니다. (기본 제공되는 파일이 설정되어 있습니다.)
```env
PORT=3000
JWT_SECRET=super_secret_secondhand_platform_key_2026_safe
DB_PATH=database.sqlite
NODE_ENV=development
```

### 4. 서버 구동
서버를 개발 모드(자동 재시작 포함) 또는 서비스 모드로 구동합니다.
- **개발 모드**:
  ```bash
  npm run dev
  ```
- **서비스 모드**:
  ```bash
  npm start
  ```

서버 구동이 완료되면 웹 브라우저에서 `http://localhost:3000`으로 접속하여 플랫폼을 사용하실 수 있습니다.

---

## 🔑 기본 시드 데이터 및 관리자 정보

서버 실행 시 데이터베이스 파일(`database.sqlite`)이 자동 생성되며, 원활한 테스트를 위해 아래 계정 정보와 테스트 상품들이 시딩(Seeding)됩니다.

- **일반 사용자 1**: `user1` / 비밀번호: `User1Pass!` (보유 잔액: 100,000 KRW)
- **일반 사용자 2**: `user2` / 비밀번호: `User2Pass!` (보유 잔액: 100,000 KRW)
- **일반 사용자 3**: `user3` / 비밀번호: `User3Pass!` (보유 잔액: 100,000 KRW)
- **관리자 계정**: `admin` / 비밀번호: `AdminPass123!` (보유 잔액: 1,000,000 KRW)

---

## 🧪 자동화 보안 검증 스크립트 실행

본 플랫폼에 내장된 취약점 방어 기능(SQL Injection 차단, IDOR 채팅 무단 조회 차단, 송금 동시성 제어, brute-force 방어)을 자동으로 시뮬레이션하고 테스트하기 위해 아래 명령어를 수행할 수 있습니다.
```bash
npm run test:security
```
이 테스트는 포트 `3333`에 격리된 테스트 서버를 일시 가동하여 실시간 모의 공격을 수행하고 방어 여부를 확인합니다.

---

## 🛡 주요 보안 약점 조치 및 설계 전략

본 플랫폼은 개발 과정에서 발생하기 쉬운 6대 웹 취약점에 대응하는 보안 패치를 적용하였습니다.

1. **SQL Injection 방어**
   - **위협**: 검색 필터나 파라미터 조합 시 입력값이 SQL 쿼리 구조를 변조하는 공격.
   - **조치**: 문자열 결합 방식을 철저히 배제하고 `sqlite3` 라이브러리의 **Prepared Statement (Parameterized Query)**를 사용하여 사용자 입력값을 전적으로 데이터(Data)로만 취급합니다.

2. **Cross-Site Scripting (XSS) 방어**
   - **위협**: 상품 본문이나 채팅 메시지에 자바스크립트 코드를 주입하여 타 사용자의 세션 토큰을 탈취하는 공격.
   - **조치**: 백엔드에서 `validator.escape()` 처리를 행하며, 프론트엔드에서 데이터를 동적으로 바인딩할 때 `innerHTML`을 사용하지 않고 오직 **`element.textContent`**를 사용해 단순 텍스트로만 렌더링되게 설계하였습니다. 추가로 `helmet`을 통해 엄격한 Content Security Policy (CSP) 헤더를 내려받습니다.

3. **Insecure Direct Object Reference (IDOR) 방어**
   - **위협**: URL 매개변수의 리소스 ID를 위조하여 타인의 채팅 기록이나 거래 정보에 불법적으로 접근하는 공격.
   - **조치**: 클라이언트의 입력 ID를 맹신하지 않고, 복호화된 JWT 토큰 정보(`req.user.id`)를 기준으로 데이터 소유권 및 참여권 여부를 DB 상에서 교차 검증하는 인가 프로세스를 강제합니다.

4. **송금 동시성 오류 (Race Condition) 방어**
   - **위협**: 다량의 송금 요청을 동시에 발생시켜 잔액 정산 로직의 시간차(Race Condition)를 타서 초과 송금(Double Spending)을 일으키는 버그.
   - **조치**: 송금 처리 경로에 **Promise-based Mutex Queue**를 장착하여 동시 요청이 들어오더라도 순차 처리되게 잠금 제어를 수행하고, DB 트랜잭션(`BEGIN IMMEDIATE TRANSACTION`)을 통해 잔액 정밀 검증 후 일괄 반영 혹은 롤백 처리되도록 무결성을 확보하였습니다.

5. **안전하지 않은 파일 업로드 취약점 방어**
   - **위협**: 악성 웹쉘 스크립트(`.js`, `.php` 등)를 이미지로 속여 업로드하고 서버 권한을 가로채는 공격.
   - **조치**: `multer`를 이용하여 파일 업로드 크기를 최대 5MB로 엄격히 제한하고, 파일의 MIME-Type과 확장자가 화이트리스트(`jpeg`, `png`, `webp`) 내에 포함되는지 검사합니다. 파일명은 난수(`uniqueSuffix`) 처리하여 경로 변조(Path Traversal) 공격을 막습니다.

6. **인증 우회 및 무차별 대입 공격 방어**
   - **위협**: 사전 대입 및 자동화 툴을 활용한 로그인 무한 요청 공격.
   - **조치**: `express-rate-limit` 패키지를 도입해 15분당 최대 15회로 로그인 요청 한도를 통제하고, 비밀번호는 암호학적으로 강력한 `bcrypt`를 이용해 Salt Rounds `12` 이상으로 해싱 보관합니다.
