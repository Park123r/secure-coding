const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const validator = require('validator');
const rateLimit = require('express-rate-limit');
const { db } = require('../db');
const { authenticateToken } = require('../middleware/auth');

// 회원가입 및 로그인 라우트에 대한 무차별 대입 공격 차단 (Rate Limiter)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15분
  max: 15, // IP당 최대 15회 요청
  message: { error: '너무 많은 인증 시도가 발생했습니다. 15분 후에 다시 시도해 주세요.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// 1. 회원가입 (POST /api/auth/register)
router.post('/register', authLimiter, async (req, res) => {
  let { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: '아이디와 비밀번호를 모두 입력해 주세요.' });
  }

  username = String(username).trim();
  password = String(password);

  // ID 입력값 검증 (알파벳/숫자만 허용, 4~15자 제한)
  if (!validator.isAlphanumeric(username) || username.length < 4 || username.length > 15) {
    return res.status(400).json({ error: '아이디는 4~15자의 영문자 및 숫자 조합이어야 합니다.' });
  }

  // PW 비밀번호 안전도 규칙 설정 (최소 8자 이상, 대소문자/숫자 조합 유도)
  if (password.length < 8 || password.length > 30 || !/(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
    return res.status(400).json({ error: '비밀번호는 최소 8자 이상이며, 문자 및 숫자를 각각 1개 이상 포함해야 합니다.' });
  }

  try {
    // 비밀번호 해싱 비용(Salt Round) 12로 설정
    const passwordHash = await bcrypt.hash(password, 12);

    db.run(
      'INSERT INTO Users (username, password_hash, role, balance, status) VALUES (?, ?, ?, ?, ?)',
      [username, passwordHash, 'user', 100000.0, 'active'],
      function (err) {
        if (err) {
          if (err.message.includes('UNIQUE constraint failed')) {
            return res.status(400).json({ error: '이미 존재하는 아이디입니다.' });
          }
          return res.status(500).json({ error: '회원가입 중 데이터베이스 오류가 발생했습니다.' });
        }
        res.status(201).json({ message: '회원가입이 성공적으로 완료되었습니다. 100,000 KRW 가상 자산이 지급되었습니다.' });
      }
    );
  } catch (error) {
    res.status(500).json({ error: '회원가입 처리 중 서버 내부 오류가 발생했습니다.' });
  }
});

// 2. 로그인 (POST /api/auth/login)
router.post('/login', authLimiter, (req, res) => {
  let { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: '아이디와 비밀번호를 모두 입력해 주세요.' });
  }

  username = String(username).trim();
  password = String(password);

  db.get('SELECT * FROM Users WHERE username = ?', [username], async (err, user) => {
    if (err) {
      return res.status(500).json({ error: '사용자 조회 중 데이터베이스 오류가 발생했습니다.' });
    }

    if (!user) {
      // 보안상 아이디 존재 여부를 다르게 알려주지 않고 공통 에러 메시지 반환하여 사용자 열거(User Enumeration) 방지
      return res.status(401).json({ error: '아이디 또는 비밀번호가 일치하지 않습니다.' });
    }

    if (user.status === 'blocked') {
      return res.status(403).json({ error: '이 계정은 관리자에 의해 비활성화(차단) 상태입니다.' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: '아이디 또는 비밀번호가 일치하지 않습니다.' });
    }

    // JWT 토큰 서명
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      process.env.JWT_SECRET || 'super_secret_secondhand_platform_key_2026_safe',
      { expiresIn: '24h' }
    );

    // HttpOnly, Secure, SameSite=Strict 옵션으로 쿠키 쿠키 발급 (XSS/CSRF 방어)
    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 24 * 60 * 60 * 1000 // 1일
    });

    res.json({
      message: '로그인에 성공했습니다.',
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        balance: user.balance
      }
    });
  });
});

// 3. 로그아웃 (POST /api/auth/logout)
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ message: '성공적으로 로그아웃 되었습니다.' });
});

// 4. 정보 조회 (GET /api/auth/me)
router.get('/me', authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
