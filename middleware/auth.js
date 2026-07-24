const jwt = require('jsonwebtoken');
const { db } = require('../db');

function authenticateToken(req, res, next) {
  const token = req.cookies ? req.cookies.token : null;

  if (!token) {
    return res.status(401).json({ error: '인증 토큰이 누락되었습니다. 로그인이 필요합니다.' });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'super_secret_secondhand_platform_key_2026_safe', (err, decoded) => {
    if (err) {
      // 만료되거나 유효하지 않은 토큰일 경우 쿠키 삭제
      res.clearCookie('token');
      return res.status(403).json({ error: '유효하지 않거나 만료된 토큰입니다. 다시 로그인해 주세요.' });
    }

    // 데이터베이스에서 해당 유저 상태 최신 확인 (실시간 차단 대응)
    db.get('SELECT id, username, role, balance, status FROM Users WHERE id = ?', [decoded.id], (err, user) => {
      if (err || !user) {
        res.clearCookie('token');
        return res.status(403).json({ error: '사용자를 찾을 수 없습니다.' });
      }

      if (user.status === 'blocked') {
        res.clearCookie('token');
        return res.status(403).json({ error: '이 계정은 관리자에 의해 차단되었습니다. 고객센터에 문의하세요.' });
      }

      req.user = user;
      next();
    });
  });
}

function requireAdmin(req, res, next) {
  authenticateToken(req, res, () => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: '이 요청에 대한 관리자 권한이 없습니다.' });
    }
    next();
  });
}

module.exports = {
  authenticateToken,
  requireAdmin
};
