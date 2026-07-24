const express = require('express');
const router = express.Router();
const { db } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const validator = require('validator');

// 1. 대화방 목록 조회 (GET /api/messages/conversations)
// 로그인한 사용자(req.user.id)가 속한 모든 1:1 대화 상대방 목록을 유일하게 추출
router.get('/conversations', authenticateToken, (req, res) => {
  const currentUserId = req.user.id;

  const query = `
    SELECT DISTINCT u.id, u.username
    FROM Users u
    JOIN Messages m ON (u.id = m.sender_id OR u.id = m.receiver_id)
    WHERE (m.sender_id = ? OR m.receiver_id = ?) AND u.id != ? AND u.status != 'blocked'
  `;

  db.all(query, [currentUserId, currentUserId, currentUserId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: '대화 목록을 조회하는 중 데이터베이스 오류가 발생했습니다.' });
    }
    res.json({ conversations: rows });
  });
});

// 2. 특정 상대와의 1:1 대화 내역 조회 (GET /api/messages/:userId)
// IDOR 방어: 로그인된 사용자의 ID(req.user.id)와 요청 인자(userId)의 메시지만 가져오도록 쿼리 제한
router.get('/:userId', authenticateToken, (req, res) => {
  const currentUserId = req.user.id;
  const otherUserId = req.params.userId;

  // 상대방이 존재하는 활성 유저인지 체크
  db.get('SELECT id, username, status FROM Users WHERE id = ?', [otherUserId], (err, otherUser) => {
    if (err) {
      return res.status(500).json({ error: '상대방 조회 중 데이터베이스 오류가 발생했습니다.' });
    }
    if (!otherUser) {
      return res.status(404).json({ error: '대화 상대를 찾을 수 없습니다.' });
    }
    if (otherUser.status === 'blocked') {
      return res.status(403).json({ error: '차단된 사용자와의 대화는 조회할 수 없습니다.' });
    }

    const query = `
      SELECT m.*, s.username as sender_name, r.username as receiver_name
      FROM Messages m
      JOIN Users s ON m.sender_id = s.id
      JOIN Users r ON m.receiver_id = r.id
      WHERE ((m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?))
      ORDER BY m.created_at ASC
    `;

    db.all(query, [currentUserId, otherUserId, otherUserId, currentUserId], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: '메시지 내역을 조회하는 중 데이터베이스 오류가 발생했습니다.' });
      }
      res.json({ messages: rows });
    });
  });
});

// 3. 메시지 전송 (POST /api/messages)
router.post('/', authenticateToken, (req, res) => {
  const senderId = req.user.id;
  let { receiver_id, product_id, message } = req.body;

  if (!receiver_id || !message) {
    return res.status(400).json({ error: '수신자 ID와 메시지 내용을 모두 입력해 주세요.' });
  }

  const receiverId = parseInt(receiver_id);
  const productId = product_id ? parseInt(product_id) : null;
  
  // HTML 태그 탈출 처리 (XSS 방어)
  message = validator.escape(String(message).trim());

  if (message.length === 0) {
    return res.status(400).json({ error: '빈 메시지는 보낼 수 없습니다.' });
  }

  if (senderId === receiverId) {
    return res.status(400).json({ error: '자기 자신에게는 메시지를 보낼 수 없습니다.' });
  }

  // 수신자가 실제로 존재하고 차단되지 않았는지 검증
  db.get('SELECT id, status FROM Users WHERE id = ?', [receiverId], (err, receiver) => {
    if (err || !receiver) {
      return res.status(400).json({ error: '수신자가 유효하지 않거나 존재하지 않습니다.' });
    }
    if (receiver.status === 'blocked') {
      return res.status(403).json({ error: '차단된 사용자에게는 메시지를 보낼 수 없습니다.' });
    }

    // 만약 상품 ID가 제공되었다면 해당 상품이 존재하는지 검증
    const proceedSendMessage = () => {
      db.run(
        'INSERT INTO Messages (sender_id, receiver_id, product_id, message) VALUES (?, ?, ?, ?)',
        [senderId, receiverId, productId, message],
        function (err) {
          if (err) {
            return res.status(500).json({ error: '메시지 전송 중 데이터베이스 오류가 발생했습니다.' });
          }
          res.status(201).json({ message: '메시지가 전송되었습니다.', messageId: this.lastID });
        }
      );
    };

    if (productId) {
      db.get('SELECT id FROM Products WHERE id = ?', [productId], (err, product) => {
        if (err || !product) {
          return res.status(400).json({ error: '유효하지 않은 상품 정보입니다.' });
        }
        proceedSendMessage();
      });
    } else {
      proceedSendMessage();
    }
  });
});

module.exports = router;
