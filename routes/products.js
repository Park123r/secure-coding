const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { db } = require('../db');
const { authenticateToken } = require('../middleware/auth');
const validator = require('validator');

// 업로드 디렉토리 확보
const uploadDir = path.resolve(__dirname, '../public/uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// 1. Multer 안전한 저장소 설정 (웹쉘 업로드 및 Path Traversal 원천 차단)
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    // 업로드 파일명 무작위 고유화
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    // 화이트리스트 검사된 확장자만 결합
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, 'prod-' + uniqueSuffix + ext);
  }
});

// 파일 업로드 MIME 타입 및 확장자 화이트리스트 검증
const fileFilter = (req, file, cb) => {
  const allowedMimetypes = ['image/jpeg', 'image/png', 'image/webp'];
  const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
  const ext = path.extname(file.originalname).toLowerCase();

  if (allowedMimetypes.includes(file.mimetype) && allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('허용되지 않는 파일 형식입니다. (JPEG, PNG, WebP 형식의 이미지만 업로드 가능합니다.)'), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024 // 파일 크기 최대 5MB 제한
  }
});

// Multer 에러 핸들링 래퍼 미들웨어
const uploadMiddleware = (req, res, next) => {
  upload.single('image')(req, res, function (err) {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: '업로드 가능한 파일 크기는 최대 5MB입니다.' });
      }
      return res.status(400).json({ error: `파일 업로드 중 오류가 발생했습니다: ${err.message}` });
    } else if (err) {
      return res.status(400).json({ error: err.message });
    }
    next();
  });
};

// 2. 전체 상품 조회 및 검색 (GET /api/products)
// SQL Injection 방지: LIKE 구문에 사용자 입력값을 문자열 결합하지 않고 Parameterized Query 사용
router.get('/', (req, res) => {
  const { search } = req.query;
  
  let query = `
    SELECT p.*, u.username as seller_name 
    FROM Products p 
    JOIN Users u ON p.seller_id = u.id 
    WHERE p.status != 'blocked' AND u.status != 'blocked'
  `;
  let params = [];

  if (search) {
    const cleanSearch = String(search).trim();
    if (cleanSearch.length > 0) {
      query += ` AND (p.title LIKE ? OR p.description LIKE ?)`;
      const searchParam = `%${cleanSearch}%`;
      params.push(searchParam, searchParam);
    }
  }

  query += ` ORDER BY p.created_at DESC`;

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: '상품 목록을 가져오는 중 데이터베이스 오류가 발생했습니다.' });
    }
    res.json({ products: rows });
  });
});

// 3. 특정 상품 상세 조회 (GET /api/products/:id)
router.get('/:id', (req, res) => {
  const productId = req.params.id;

  db.get(
    `SELECT p.*, u.username as seller_name 
     FROM Products p 
     JOIN Users u ON p.seller_id = u.id 
     WHERE p.id = ?`,
    [productId],
    (err, product) => {
      if (err) {
        return res.status(500).json({ error: '상품 조회 중 데이터베이스 오류가 발생했습니다.' });
      }

      if (!product) {
        return res.status(404).json({ error: '해당 상품을 찾을 수 없습니다.' });
      }

      // 차단된 상품은 조회 제한 (단, 작성자 본인이나 관리자는 조회 가능하도록 토큰 확인)
      if (product.status === 'blocked') {
        const token = req.cookies ? req.cookies.token : null;
        if (token) {
          try {
            const decoded = require('jsonwebtoken').verify(token, process.env.JWT_SECRET || 'super_secret_secondhand_platform_key_2026_safe');
            if (decoded.role === 'admin' || decoded.id === product.seller_id) {
              return res.json({ product });
            }
          } catch (e) {
            // 토큰 에러 시 무시하고 차단 처리
          }
        }
        return res.status(403).json({ error: '이 상품은 정책 위반으로 차단되었습니다.' });
      }

      res.json({ product });
    }
  );
});

// 4. 상품 등록 (POST /api/products)
router.post('/', authenticateToken, uploadMiddleware, (req, res) => {
  let { title, description, price } = req.body;

  if (!title || !description || price === undefined) {
    // 업로드된 파일이 있다면 유효성 검사 실패 시 삭제 처리하여 임시 파일 누수 방지
    if (req.file) {
      fs.unlinkSync(req.file.path);
    }
    return res.status(400).json({ error: '제목, 내용, 가격은 필수 입력 항목입니다.' });
  }

  title = validator.escape(String(title).trim());
  description = validator.escape(String(description).trim());
  const parsedPrice = parseFloat(price);

  if (isNaN(parsedPrice) || parsedPrice < 0) {
    if (req.file) {
      fs.unlinkSync(req.file.path);
    }
    return res.status(400).json({ error: '가격은 0 이상의 숫자이어야 합니다.' });
  }

  const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;

  db.run(
    'INSERT INTO Products (seller_id, title, description, price, image_url, status) VALUES (?, ?, ?, ?, ?, ?)',
    [req.user.id, title, description, parsedPrice, imageUrl, 'active'],
    function (err) {
      if (err) {
        if (req.file) {
          fs.unlinkSync(req.file.path);
        }
        return res.status(500).json({ error: '상품 등록 중 데이터베이스 오류가 발생했습니다.' });
      }
      res.status(201).json({ message: '상품이 성공적으로 등록되었습니다.', productId: this.lastID });
    }
  );
});

// 5. 상품 수정 (PUT /api/products/:id)
// IDOR 및 비인가 접근 방어: 해당 상품의 작성자(seller_id)와 현재 로그인된 유저(req.user.id) 대조
router.put('/:id', authenticateToken, uploadMiddleware, (req, res) => {
  const productId = req.params.id;
  let { title, description, price } = req.body;

  db.get('SELECT * FROM Products WHERE id = ?', [productId], (err, product) => {
    if (err) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(500).json({ error: '상품 조회 중 오류가 발생했습니다.' });
    }

    if (!product) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(404).json({ error: '상품을 찾을 수 없습니다.' });
    }

    // 소유권 검증 (IDOR 방어) - 관리자 혹은 판매자 본인만 수정 가능
    if (product.seller_id !== req.user.id && req.user.role !== 'admin') {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(403).json({ error: '이 상품을 수정할 권한이 없습니다.' });
    }

    title = title ? validator.escape(String(title).trim()) : product.title;
    description = description ? validator.escape(String(description).trim()) : product.description;
    
    let parsedPrice = product.price;
    if (price !== undefined) {
      parsedPrice = parseFloat(price);
      if (isNaN(parsedPrice) || parsedPrice < 0) {
        if (req.file) fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: '가격은 0 이상의 숫자이어야 합니다.' });
      }
    }

    let imageUrl = product.image_url;
    if (req.file) {
      imageUrl = `/uploads/${req.file.filename}`;
      // 기존 이미지 파일 삭제 (서버 디스크 자원 누수 방지)
      if (product.image_url) {
        const oldPath = path.resolve(__dirname, '../public', product.image_url.substring(1));
        if (fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }
    }

    db.run(
      'UPDATE Products SET title = ?, description = ?, price = ?, image_url = ? WHERE id = ?',
      [title, description, parsedPrice, imageUrl, productId],
      function (err) {
        if (err) {
          return res.status(500).json({ error: '상품 수정 중 데이터베이스 오류가 발생했습니다.' });
        }
        res.json({ message: '상품 정보가 성공적으로 수정되었습니다.' });
      }
    );
  });
});

// 6. 상품 삭제 (DELETE /api/products/:id)
// IDOR 및 비인가 접근 방어: 작성자(seller_id)와 현재 로그인된 유저(req.user.id) 대조
router.delete('/:id', authenticateToken, (req, res) => {
  const productId = req.params.id;

  db.get('SELECT * FROM Products WHERE id = ?', [productId], (err, product) => {
    if (err) {
      return res.status(500).json({ error: '상품 조회 중 오류가 발생했습니다.' });
    }

    if (!product) {
      return res.status(404).json({ error: '상품을 찾을 수 없습니다.' });
    }

    // 권한 검증 (판매자 또는 관리자)
    if (product.seller_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: '이 상품을 삭제할 권한이 없습니다.' });
    }

    db.run('DELETE FROM Products WHERE id = ?', [productId], function (err) {
      if (err) {
        return res.status(500).json({ error: '상품 삭제 중 데이터베이스 오류가 발생했습니다.' });
      }

      // 연관된 이미지 파일 디스크에서 삭제
      if (product.image_url) {
        const imagePath = path.resolve(__dirname, '../public', product.image_url.substring(1));
        if (fs.existsSync(imagePath)) {
          fs.unlinkSync(imagePath);
        }
      }

      res.json({ message: '상품이 성공적으로 삭제되었습니다.' });
    });
  });
});

module.exports = router;
