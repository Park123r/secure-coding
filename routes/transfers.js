const express = require('express');
const router = express.Router();
const { db } = require('../db');
const { authenticateToken } = require('../middleware/auth');

// 송금 대기열 큐 선언 (동일 SQLite 커넥션 트랜잭션 충돌 방지)
let transferQueue = Promise.resolve();

// 1. 사용자 간 송금 실행 (POST /api/transfers)
router.post('/', authenticateToken, (req, res) => {
  const senderId = req.user.id;
  const { receiver_id, amount, product_id } = req.body;

  if (!receiver_id || amount === undefined) {
    return res.status(400).json({ error: '수신자 ID와 송금 금액을 입력해 주세요.' });
  }

  const receiverId = parseInt(receiver_id);
  const parsedAmount = parseFloat(amount);
  const productId = product_id ? parseInt(product_id) : null;

  // 유효성 체크
  if (isNaN(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ error: '송금 금액은 0보다 큰 숫자이어야 합니다.' });
  }

  if (senderId === receiverId) {
    return res.status(400).json({ error: '자기 자신에게는 송금할 수 없습니다.' });
  }

  // 비동기 락 획득 후 순차 트랜잭션 처리 시작
  transferQueue = transferQueue.then(() => {
    return new Promise((resolveQueue) => {
      // 수신자 존재 여부 및 활성화 상태 확인
      db.get('SELECT id, status FROM Users WHERE id = ?', [receiverId], (err, receiver) => {
        if (err || !receiver) {
          res.status(400).json({ error: '수신자가 유효하지 않거나 존재하지 않습니다.' });
          return resolveQueue();
        }
        if (receiver.status === 'blocked') {
          res.status(403).json({ error: '차단된 사용자에게는 송금할 수 없습니다.' });
          return resolveQueue();
        }

        // 트랜잭션 동시성 순차 처리 보장
        db.serialize(() => {
          // 즉시 락을 걸고 트랜잭션 시작 (BEGIN IMMEDIATE)
          db.run('BEGIN IMMEDIATE TRANSACTION', (err) => {
            if (err) {
              res.status(500).json({ error: '트랜잭션을 시작할 수 없습니다. 잠시 후 다시 시도해 주세요.' });
              return resolveQueue();
            }

            // 1단계: 송신자 잔액 확인 (인증된 정보가 아닌 DB 최신 정보 기준)
            db.get('SELECT balance FROM Users WHERE id = ?', [senderId], (err, sender) => {
              if (err || !sender) {
                db.run('ROLLBACK');
                res.status(500).json({ error: '송금인의 정보를 조회하는 중 오류가 발생했습니다.' });
                return resolveQueue();
              }

              if (sender.balance < parsedAmount) {
                db.run('ROLLBACK');
                res.status(400).json({ error: '잔액이 부족하여 송금할 수 없습니다.' });
                return resolveQueue();
              }

              // 2단계: 송신자 잔액 차감
              db.run('UPDATE Users SET balance = balance - ? WHERE id = ?', [parsedAmount, senderId], (err) => {
                if (err) {
                  db.run('ROLLBACK');
                  res.status(500).json({ error: '송금액 차감 중 오류가 발생했습니다.' });
                  return resolveQueue();
                }

                // 3단계: 수신자 잔액 증가
                db.run('UPDATE Users SET balance = balance + ? WHERE id = ?', [parsedAmount, receiverId], (err) => {
                  if (err) {
                    db.run('ROLLBACK');
                    res.status(500).json({ error: '수금인 잔액 증가 중 오류가 발생했습니다.' });
                    return resolveQueue();
                  }

                  // 4단계: 송금 내역 기록 추가
                  db.run(
                    'INSERT INTO Transfers (sender_id, receiver_id, product_id, amount, status) VALUES (?, ?, ?, ?, ?)',
                    [senderId, receiverId, productId, parsedAmount, 'completed'],
                    function (err) {
                      if (err) {
                        db.run('ROLLBACK');
                        res.status(500).json({ error: '송금 내역 기록 중 오류가 발생했습니다.' });
                        return resolveQueue();
                      }

                      const transferId = this.lastID;

                      // 5단계: 트랜잭션 커밋
                      db.run('COMMIT', (err) => {
                        if (err) {
                          db.run('ROLLBACK');
                          res.status(500).json({ error: '트랜잭션 처리 완료 중 오류가 발생했습니다.' });
                        } else {
                          res.json({
                            message: '송금이 성공적으로 완료되었습니다.',
                            transferId: transferId,
                            transferredAmount: parsedAmount
                          });
                        }
                        return resolveQueue();
                      });
                    }
                  );
                });
              });
            });
          });
        });
      });
    });
  });
});

// 2. 로그인 사용자 송금 내역 조회 (GET /api/transfers/history)
router.get('/history', authenticateToken, (req, res) => {
  const currentUserId = req.user.id;

  const query = `
    SELECT t.*, s.username as sender_name, r.username as receiver_name, p.title as product_title
    FROM Transfers t
    JOIN Users s ON t.sender_id = s.id
    JOIN Users r ON t.receiver_id = r.id
    LEFT JOIN Products p ON t.product_id = p.id
    WHERE t.sender_id = ? OR t.receiver_id = ?
    ORDER BY t.created_at DESC
  `;

  db.all(query, [currentUserId, currentUserId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: '송금 내역을 조회하는 중 데이터베이스 오류가 발생했습니다.' });
    }
    res.json({ transfers: rows });
  });
});

module.exports = router;
