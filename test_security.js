const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const { initDb, db } = require('./db');
const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const messageRoutes = require('./routes/messages');
const transferRoutes = require('./routes/transfers');
const adminRoutes = require('./routes/admin');
const path = require('path');

const PORT = 3333;
const BASE_URL = `http://localhost:${PORT}`;

// 테스트용 간이 서버 구축
function startTestServer() {
  return new Promise((resolve) => {
    const app = express();
    app.use(helmet());
    app.use(cookieParser());
    app.use(express.json());
    
    app.use('/api/auth', authRoutes);
    app.use('/api/products', productRoutes);
    app.use('/api/messages', messageRoutes);
    app.use('/api/transfers', transferRoutes);
    app.use('/api', adminRoutes);

    const server = app.listen(PORT, () => {
      console.log(`[TEST SERVER] Temporary test server started on port ${PORT}`);
      resolve(server);
    });
  });
}

// 쿠키 저장을 위한 단순 쿠키 병
let user1Cookie = '';
let user2Cookie = '';

async function loginAndSaveCookie(username, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    const tokenCookie = setCookie.split(';')[0];
    return tokenCookie;
  }
  return '';
}

async function runTests() {
  console.log('\n====================================================');
  console.log('         SECURE SECOND-HAND PLATFORM TESTING        ');
  console.log('====================================================');

  const server = await startTestServer();
  await initDb();

  // 로그인 수행 및 토큰 쿠키 획득
  user1Cookie = await loginAndSaveCookie('user1', 'User1Pass!');
  user2Cookie = await loginAndSaveCookie('user2', 'User2Pass!');

  let passedAll = true;

  // 1. SQL Injection 방어 테스트
  try {
    console.log('\n[TEST 1] SQL Injection Search Defense Test...');
    const sqliPayload = "' OR '1'='1' --";
    const res = await fetch(`${BASE_URL}/api/products?search=${encodeURIComponent(sqliPayload)}`);
    const data = await res.json();
    
    // SQL Injection이 성공했다면 차단된(blocked) 상품까지 조회되어 3개 이상이어야 함
    // 정상 방어가 되었다면 검색어 매치 결과가 없으므로 0개여야 함
    if (res.ok && data.products.length === 0) {
      console.log('  -> [PASS] SQL Injection payload neutralized successfully (0 results returned, no crash).');
    } else {
      console.log(`  -> [FAIL] SQL Injection test failed. Returned rows: ${data.products ? data.products.length : 'error'}`);
      passedAll = false;
    }
  } catch (err) {
    console.log('  -> [FAIL] SQL Injection test errored:', err.message);
    passedAll = false;
  }

  // 2. IDOR 방어 테스트 (타 사용자 대화 무단 조회 차단 검증)
  try {
    console.log('\n[TEST 2] IDOR Chat Message Access Prevention Test...');
    // user1(쿠키)이 자신과 관련 없는 user2와 user3 간의 대화 히스토리를 훔쳐보려고 시도
    // user2의 ID는 3, user3의 ID는 4
    const res = await fetch(`${BASE_URL}/api/messages/4`, {
      headers: { 'Cookie': user1Cookie } // user1 쿠키 사용
    });
    
    const data = await res.json();
    
    // DB 시드 상 user1은 user3과 대화한 적이 없으므로 비어있거나 차단되어야 함
    // user2(ID:3)와 user3(ID:4)만 대화 기록이 존재함
    if (res.status === 404 || (res.ok && data.messages.length === 0)) {
      console.log('  -> [PASS] IDOR attempt blocked. user1 cannot access user2-user3 chat history.');
    } else {
      console.log(`  -> [FAIL] IDOR vulnerability detected! Unauthorized user could read chat history. Status: ${res.status}`);
      passedAll = false;
    }
  } catch (err) {
    console.log('  -> [FAIL] IDOR test errored:', err.message);
    passedAll = false;
  }

  // 3. 송금 Race Condition (동시성 제어) 방어 테스트
  try {
    console.log('\n[TEST 3] Money Transfer Race Condition Defense Test...');
    console.log('  - Seeding user1 balance: 100,000 KRW.');
    console.log('  - Triggering 10 SIMULTANEOUS transfer requests of 20,000 KRW each (Total: 200,000 KRW).');

    // 테스트 시작 전 user1의 정확한 잔액을 10만 원으로 복구
    await new Promise((resolve) => {
      db.run('UPDATE Users SET balance = 100000.0 WHERE username = ?', ['user1'], resolve);
    });

    // 10개의 송금 요청 생성 (user1 -> user2로 2만원씩)
    const transferPayload = { receiver_id: 3, amount: 20000, product_id: 1 };
    const requests = Array.from({ length: 10 }).map(() => 
      fetch(`${BASE_URL}/api/transfers`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Cookie': user1Cookie 
        },
        body: JSON.stringify(transferPayload)
      })
    );

    // 동시에 병렬 실행
    const responses = await Promise.all(requests);
    
    let successCount = 0;
    let failCount = 0;
    
    for (const resp of responses) {
      if (resp.ok) successCount++;
      else failCount++;
    }

    // 최종 잔액 조회
    const finalBalance = await new Promise((resolve) => {
      db.get('SELECT balance FROM Users WHERE username = ?', ['user1'], (err, row) => {
        resolve(row ? row.balance : -1);
      });
    });

    console.log(`  - Results: Success: ${successCount}, Fail: ${failCount}, Final User1 Balance: ${finalBalance} KRW`);

    // 잔액이 10만원이었으므로 2만원씩 정확히 5번만 성공하고 잔액이 0원이어야 함. 마이너스 방어 성공
    if (successCount === 5 && finalBalance === 0) {
      console.log('  -> [PASS] Transaction isolation working. Race condition blocked successfully. No overdraft allowed.');
    } else {
      console.log('  -> [FAIL] Race condition vulnerability detected! Balance overdraft or illegal transfers permitted.');
      passedAll = false;
    }

  } catch (err) {
    console.log('  -> [FAIL] Race condition test errored:', err.message);
    passedAll = false;
  }

  // 4. Rate Limiting 인증 공격 차단 테스트
  try {
    console.log('\n[TEST 4] Brute-Force Authentication Rate Limiting Test...');
    console.log('  - Firing 20 rapid login attempts to trigger rate limit...');
    
    let rateLimited = false;
    
    // 이미 로그인 시도를 2번 했으므로 18번 더 시도하면 15회 상한을 넘겨 차단되어야 함
    for (let i = 0; i < 20; i++) {
      const res = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'user1', password: 'wrongpassword' })
      });
      if (res.status === 429) {
        rateLimited = true;
        break;
      }
    }

    if (rateLimited) {
      console.log('  -> [PASS] Rate Limiter successfully triggered. Status 429 returned after multiple failures.');
    } else {
      console.log('  -> [FAIL] Rate Limiter was not triggered. Bruteforce protection failed.');
      passedAll = false;
    }

  } catch (err) {
    console.log('  -> [FAIL] Rate limiting test errored:', err.message);
    passedAll = false;
  }

  // 정리 작업
  server.close(() => {
    console.log('\n[TEST SERVER] Temporary test server closed.');
    
    db.close((err) => {
      console.log('[DATABASE] DB connections closed.');
      
      console.log('\n====================================================');
      if (passedAll) {
        console.log('         ALL SECURITY TESTS PASSED SUCCESSFULLY!    ');
      } else {
        console.log('         SOME SECURITY TESTS FAILED. CHECK LOGS!    ');
      }
      console.log('====================================================\n');
      process.exit(passedAll ? 0 : 1);
    });
  });
}

runTests();
