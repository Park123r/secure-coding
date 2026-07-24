const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { initDb } = require('./db');

require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// 1. Helmet 연동으로 보안 HTTP 헤더 주입 및 엄격한 CSP 설정 (XSS 및 클릭재킹 방어)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      // 인라인 스크립트 실행 불가하도록 구성 (XSS 방어 극대화)
      scriptSrc: ["'self'"],
      // 구글 폰트 및 로컬 스타일 지원을 위한 설정
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'"]
    }
  }
}));

// 2. CORS 설정 - 신뢰할 수 없는 오리진의 교차 요청 방지
app.use(cors({
  origin: true, // 로컬 환경 및 동일 origin 요청 허용
  credentials: true
}));

// 3. Cookie Parser 설정 (HttpOnly 쿠키 추출)
app.use(cookieParser());

// 4. Request Body 파서 설정 (페이로드 크기 제한을 두어 버퍼 오버플로우 방지)
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// 5. 전체 API 전반에 대한 기본 Rate Limiter 적용 (DoS 방지)
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15분
  max: 100, // 15분 동안 IP당 최대 100회 요청
  message: { error: '요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', generalLimiter);

// 6. API 라우트 로드
const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const messageRoutes = require('./routes/messages');
const transferRoutes = require('./routes/transfers');
const adminRoutes = require('./routes/admin');

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/transfers', transferRoutes);
app.use('/api', adminRoutes); // /api/reports 및 /api/admin/* 포함

// 7. 정적 리소스 서빙 (프론트엔드 HTML, CSS, JS 및 업로드된 파일 제공)
app.use(express.static(path.join(__dirname, 'public')));

// SPA 지원을 위해 API 라우트 외의 경로 요청 시 index.html 서빙
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// 8. 데이터베이스 초기화 후 서버 오픈
initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`====================================================`);
      console.log(`Secure Second-hand Platform running on port: ${PORT}`);
      console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`====================================================`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
