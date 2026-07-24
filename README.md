# 안전한 소형 중고 거래 플랫폼 (SecureMarket)

본 프로젝트는 보안 취약점을 예방하는 **시큐어 코딩(Secure Coding)** 설계 방침에 맞추어 개발된 **안전한 소형 중고 거래 플랫폼**입니다. 회원가입/로그인, 상품 등록/수정/삭제/조회, 상품 검색, 1:1 안전 채팅, 동시성 제어가 탑재된 가상 송금 및 관리자 제어 대시보드를 제공합니다.

---

## 기술 스택 및 아키텍처

- **Backend**: Node.js, Express Framework
- **Database**: SQLite3 (임베디드 파일형 데이터베이스)
- **Frontend**: Vanilla HTML5, CSS3, ES6 Javascript (Single Page Application 구조)
- **Security Middlewares**: Helmet (보안 HTTP 헤더 및 CSP 주입), Express-Rate-Limit (인증 대입 공격 차단), Cookie-Parser (HttpOnly 세션 처리), BcryptJS (비밀번호 암호화), Validator (입력 필터링)

---

## 설치 및 로컬 실행 방법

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

## 기본 시드 데이터 및 관리자 정보

서버 실행 시 데이터베이스 파일(`database.sqlite`)이 자동 생성되며, 원활한 테스트를 위해 아래 계정 정보와 테스트 상품들이 시딩(Seeding)됩니다.

- **일반 사용자 1**: `user1` / 비밀번호: `User1Pass!` (보유 잔액: 100,000 KRW)
- **일반 사용자 2**: `user2` / 비밀번호: `User2Pass!` (보유 잔액: 100,000 KRW)
- **일반 사용자 3**: `user3` / 비밀번호: `User3Pass!` (보유 잔액: 100,000 KRW)
- **관리자 계정**: `admin` / 비밀번호: `AdminPass123!` (보유 잔액: 1,000,000 KRW)

---

## 자동화 보안 검증 스크립트 실행

본 플랫폼에 내장된 취약점 방어 기능(SQL Injection 차단, IDOR 채팅 무단 조회 차단, 송금 동시성 제어, brute-force 방어)을 자동으로 시뮬레이션하고 테스트하기 위해 아래 명령어를 수행할 수 있습니다.
```bash
npm run test:security
```
이 테스트는 포트 `3333`에 격리된 테스트 서버를 일시 가동하여 실시간 모의 공격을 수행하고 방어 여부를 확인합니다.
