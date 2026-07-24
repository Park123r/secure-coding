const express = require('express');
const router = express.Router();
const { db } = require('../db');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const validator = require('validator');

// 1. [일반 사용자] 부적절한 사용자/상품 신고 접수 (POST /api/reports)
router.post('/reports', authenticateToken, (req, res) => {
  const reporterId = req.user.id;
  let { target_type, target_id, reason } = req.body;

  if (!target_type || !target_id || !reason) {
    return res.status(400).json({ error: '신고 대상 유형, 대상 ID, 신고 사유를 입력해 주세요.' });
  }

  const targetId = parseInt(target_id);
  target_type = String(target_type).trim();
  reason = validator.escape(String(reason).trim());

  if (target_type !== 'user' && target_type !== 'product') {
    return res.status(400).json({ error: '신고 대상 유형은 user 또는 product만 가능합니다.' });
  }

  if (reason.length === 0) {
    return res.status(400).json({ error: '신고 사유를 작성해 주세요.' });
  }

  // 신고 대상 검증
  const proceedReport = () => {
    db.run(
      'INSERT INTO Reports (reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?)',
      [reporterId, target_type, targetId, reason],
      function (err) {
        if (err) {
          return res.status(500).json({ error: '신고 접수 중 데이터베이스 오류가 발생했습니다.' });
        }
        res.status(201).json({ message: '신고가 정상적으로 접수되었습니다.', reportId: this.lastID });
      }
    );
  };

  if (target_type === 'user') {
    db.get('SELECT id FROM Users WHERE id = ?', [targetId], (err, user) => {
      if (err || !user) return res.status(400).json({ error: '존재하지 않는 사용자입니다.' });
      if (user.id === reporterId) return res.status(400).json({ error: '자기 자신은 신고할 수 없습니다.' });
      proceedReport();
    });
  } else {
    db.get('SELECT id FROM Products WHERE id = ?', [targetId], (err, prod) => {
      if (err || !prod) return res.status(400).json({ error: '존재하지 않는 상품입니다.' });
      proceedReport();
    });
  }
});

// ================= 관리자 전용 API (requireAdmin 미들웨어 필수 적용) =================

// 2. 전체 회원 목록 조회 (GET /api/admin/users)
router.get('/admin/users', requireAdmin, (req, res) => {
  db.all('SELECT id, username, role, balance, status, created_at FROM Users ORDER BY id ASC', (err, rows) => {
    if (err) {
      return res.status(500).json({ error: '회원 목록을 조회하는 중 오류가 발생했습니다.' });
    }
    res.json({ users: rows });
  });
});

// 3. 회원 상태 변경 - 차단/해제 (POST /api/admin/users/:id/block)
router.post('/admin/users/:id/block', requireAdmin, (req, res) => {
  const userId = req.params.id;
  const { status } = req.body; // 'active' or 'blocked'

  if (status !== 'active' && status !== 'blocked') {
    return res.status(400).json({ error: '유효하지 않은 상태 값입니다.' });
  }

  // 관리자 본인을 차단하는 행위 방지
  if (parseInt(userId) === req.user.id) {
    return res.status(400).json({ error: '관리자 본인은 차단할 수 없습니다.' });
  }

  db.run('UPDATE Users SET status = ? WHERE id = ?', [status, userId], function (err) {
    if (err) {
      return res.status(500).json({ error: '사용자 상태 변경 중 오류가 발생했습니다.' });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    }
    res.json({ message: `사용자 상태가 성공적으로 변경되었습니다. (상태: ${status})` });
  });
});

// 4. 상품 상태 변경 - 차단/해제 (POST /api/admin/products/:id/block)
router.post('/admin/products/:id/block', requireAdmin, (req, res) => {
  const productId = req.params.id;
  const { status } = req.body; // 'active' or 'blocked'

  if (status !== 'active' && status !== 'blocked') {
    return res.status(400).json({ error: '유효하지 않은 상태 값입니다.' });
  }

  db.run('UPDATE Products SET status = ? WHERE id = ?', [status, productId], function (err) {
    if (err) {
      return res.status(500).json({ error: '상품 상태 변경 중 오류가 발생했습니다.' });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: '상품을 찾을 수 없습니다.' });
    }
    res.json({ message: `상품 상태가 성공적으로 변경되었습니다. (상태: ${status})` });
  });
});

// 5. 전체 신고 내역 조회 (GET /api/admin/reports)
router.get('/admin/reports', requireAdmin, (req, res) => {
  const query = `
    SELECT r.*, u.username as reporter_name
    FROM Reports r
    JOIN Users u ON r.reporter_id = u.id
    ORDER BY r.created_at DESC
  `;

  db.all(query, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: '신고 내역을 조회하는 중 오류가 발생했습니다.' });
    }
    res.json({ reports: rows });
  });
});

module.exports = router;
