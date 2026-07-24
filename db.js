const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const dbPath = path.resolve(__dirname, process.env.DB_PATH || 'database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Database connection error:', err);
  } else {
    console.log('Connected to SQLite database at:', dbPath);
    db.run('PRAGMA foreign_keys = ON;');
    db.run('PRAGMA busy_timeout = 5000;');
  }
});

function initDb() {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      // 1. Users Table (회원 테이블)
      db.run(`
        CREATE TABLE IF NOT EXISTS Users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT DEFAULT 'user',
          balance REAL DEFAULT 100000.0,
          status TEXT DEFAULT 'active',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // 2. Products Table (상품 테이블)
      db.run(`
        CREATE TABLE IF NOT EXISTS Products (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          seller_id INTEGER NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          price REAL NOT NULL,
          image_url TEXT,
          status TEXT DEFAULT 'active',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (seller_id) REFERENCES Users(id) ON DELETE CASCADE
        )
      `);

      // 3. Messages Table (채팅 메시지 테이블)
      db.run(`
        CREATE TABLE IF NOT EXISTS Messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sender_id INTEGER NOT NULL,
          receiver_id INTEGER NOT NULL,
          product_id INTEGER,
          message TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (sender_id) REFERENCES Users(id) ON DELETE CASCADE,
          FOREIGN KEY (receiver_id) REFERENCES Users(id) ON DELETE CASCADE,
          FOREIGN KEY (product_id) REFERENCES Products(id) ON DELETE SET NULL
        )
      `);

      // 4. Transfers Table (송금 내역 테이블)
      db.run(`
        CREATE TABLE IF NOT EXISTS Transfers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sender_id INTEGER NOT NULL,
          receiver_id INTEGER NOT NULL,
          product_id INTEGER,
          amount REAL NOT NULL,
          status TEXT DEFAULT 'completed',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (sender_id) REFERENCES Users(id) ON DELETE CASCADE,
          FOREIGN KEY (receiver_id) REFERENCES Users(id) ON DELETE CASCADE,
          FOREIGN KEY (product_id) REFERENCES Products(id) ON DELETE SET NULL
        )
      `);

      // 5. Reports Table (신고 테이블)
      db.run(`
        CREATE TABLE IF NOT EXISTS Reports (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          reporter_id INTEGER NOT NULL,
          target_type TEXT NOT NULL, -- 'user' or 'product'
          target_id INTEGER NOT NULL,
          reason TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (reporter_id) REFERENCES Users(id) ON DELETE CASCADE
        )
      `, (err) => {
        if (err) {
          return reject(err);
        }
        // 기본 데이터 시딩
        seedData().then(resolve).catch(reject);
      });
    });
  });
}

async function seedData() {
  const adminHash = await bcrypt.hash('AdminPass123!', 12);
  const user1Hash = await bcrypt.hash('User1Pass!', 12);
  const user2Hash = await bcrypt.hash('User2Pass!', 12);
  const user3Hash = await bcrypt.hash('User3Pass!', 12);

  const runQuery = (sql, params) => {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) return reject(err);
        resolve(this);
      });
    });
  };

  return new Promise((resolve, reject) => {
    db.get('SELECT COUNT(*) as count FROM Users', [], async (err, row) => {
      if (err) return reject(err);
      if (row.count > 0) {
        console.log('Database already initialized with seed data.');
        return resolve();
      }

      try {
        // 1. 테스트 사용자 추가 (Admin 1명, User 3명)
        await runQuery('INSERT INTO Users (username, password_hash, role, balance, status) VALUES (?, ?, ?, ?, ?)', ['admin', adminHash, 'admin', 1000000.0, 'active']);
        await runQuery('INSERT INTO Users (username, password_hash, role, balance, status) VALUES (?, ?, ?, ?, ?)', ['user1', user1Hash, 'user', 100000.0, 'active']);
        await runQuery('INSERT INTO Users (username, password_hash, role, balance, status) VALUES (?, ?, ?, ?, ?)', ['user2', user2Hash, 'user', 100000.0, 'active']);
        await runQuery('INSERT INTO Users (username, password_hash, role, balance, status) VALUES (?, ?, ?, ?, ?)', ['user3', user3Hash, 'user', 100000.0, 'active']);

        // 2. 테스트 상품 추가
        await runQuery('INSERT INTO Products (seller_id, title, description, price, image_url, status) VALUES (?, ?, ?, ?, ?, ?)', [2, '아이폰 13 프로 256GB', '상태 매우 좋은 아이폰 13 프로 판매합니다. 배터리 성능 88%이며 기스 없습니다.', 600000, '/uploads/iphone13.jpg', 'active']);
        await runQuery('INSERT INTO Products (seller_id, title, description, price, image_url, status) VALUES (?, ?, ?, ?, ?, ?)', [3, '기계식 키보드 (갈축)', '레오폴드 기계식 키보드 판매합니다. 사무실에서 3달 정도 사용하여 상태 양호합니다.', 50000, '/uploads/keyboard.jpg', 'active']);
        await runQuery('INSERT INTO Products (seller_id, title, description, price, image_url, status) VALUES (?, ?, ?, ?, ?, ?)', [4, '부적절한 광고 상품', '스팸 및 악성 광고 상품입니다. 관리자 차단 기능을 보여주기 위한 가짜 글입니다.', 1000, null, 'blocked']);

        // 3. 테스트 채팅 메시지 추가
        await runQuery('INSERT INTO Messages (sender_id, receiver_id, product_id, message) VALUES (?, ?, ?, ?)', [3, 2, 1, '안녕하세요, 아이폰 구매 관심 있어서 연락 드립니다. 혹시 네고 가능한가요?']);
        await runQuery('INSERT INTO Messages (sender_id, receiver_id, product_id, message) VALUES (?, ?, ?, ?)', [2, 3, 1, '안녕하세요! 55만원까지는 맞춰드릴 수 있습니다.']);

        console.log('Database seeded successfully.');
        resolve();
      } catch (seedErr) {
        reject(seedErr);
      }
    });
  });
}

module.exports = {
  db,
  initDb
};
