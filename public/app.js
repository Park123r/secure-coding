// ==========================================================================
// SecureMarket - SPA Client Core Logic (Secure Coding Applied)
// ==========================================================================

// 1. 애플리케이션 전역 상태 관리
let currentUser = null;
let activeChatUserId = null;
let activeChatProductId = null;
let chatInterval = null; // 실시간 채팅 갱신용 폴링 인스턴스

// 2. 초기 로드 및 이벤트 리스너 바인딩
document.addEventListener('DOMContentLoaded', () => {
  initApp();
  setupEventListeners();
});

// 3. 앱 초기화 (사용자 세션 확인 및 첫 페이지 로드)
async function initApp() {
  await checkSession();
  loadProducts(); // 초기 장터 데이터 로드
  showView('view-market');
}

// 4. 세션 확인 및 UI 상태 전환
async function checkSession() {
  try {
    const res = await fetch('/api/auth/me');
    if (res.ok) {
      const data = await res.json();
      currentUser = data.user;
      updateUIForAuth(true);
    } else {
      currentUser = null;
      updateUIForAuth(false);
    }
  } catch (err) {
    currentUser = null;
    updateUIForAuth(false);
  }
}

// 인증 상태에 따른 헤더 UI 업데이트
function updateUIForAuth(isAuthenticated) {
  const showUnauth = document.querySelectorAll('.show-unauth');
  const hideAuth = document.querySelectorAll('.hide-auth');
  const profileWidget = document.getElementById('user-profile-widget');
  const userDisplayName = document.getElementById('user-display-name');
  const walletBalance = document.getElementById('wallet-balance');
  const adminOnly = document.querySelectorAll('.admin-only');

  if (isAuthenticated && currentUser) {
    showUnauth.forEach(el => el.style.display = 'none');
    hideAuth.forEach(el => el.style.display = 'inline-block');
    profileWidget.style.display = 'flex';
    userDisplayName.textContent = currentUser.username;
    walletBalance.textContent = formatCurrency(currentUser.balance);

    if (currentUser.role === 'admin') {
      adminOnly.forEach(el => el.style.display = 'inline-block');
    } else {
      adminOnly.forEach(el => el.style.display = 'none');
    }
  } else {
    showUnauth.forEach(el => el.style.display = 'inline-block');
    hideAuth.forEach(el => el.style.display = 'none');
    profileWidget.style.display = 'none';
    adminOnly.forEach(el => el.style.display = 'none');
    stopChatPolling();
  }
}

// 5. 네비게이션 및 라우팅 제어 (View Switcher)
function showView(viewId) {
  // 모든 뷰 비활성화
  const views = document.querySelectorAll('.app-view');
  views.forEach(view => {
    view.style.display = 'none';
    view.classList.remove('active');
  });

  // 해당 뷰만 활성화 및 애니메이션 적용
  const targetView = document.getElementById(viewId);
  if (targetView) {
    targetView.style.display = 'block';
    // 강제 리플로우 유도 후 액티브 클래스 추가 (페이드인 활성화)
    void targetView.offsetWidth; 
    targetView.classList.add('active');
  }

  // 상단 탭 버튼 활성화 상태 동기화
  const navButtons = document.querySelectorAll('.nav-btn');
  navButtons.forEach(btn => btn.classList.remove('active'));

  if (viewId === 'view-market') {
    document.getElementById('btn-nav-market').classList.add('active');
  } else if (viewId === 'view-create-product') {
    document.getElementById('btn-nav-create').classList.add('active');
  } else if (viewId === 'view-chats') {
    document.getElementById('btn-nav-chats').classList.add('active');
  } else if (viewId === 'view-admin') {
    document.getElementById('btn-nav-admin').classList.add('active');
  }

  // 뷰 전환 시 채팅 폴링 정지 (채팅방 이외 뷰일 경우)
  if (viewId !== 'view-chats') {
    stopChatPolling();
  }
}

// 6. 이벤트 리스너 바인딩 설정
function setupEventListeners() {
  // 로고 클릭 시 홈(장터) 이동
  document.getElementById('nav-logo').addEventListener('click', () => {
    loadProducts();
    showView('view-market');
  });

  // 탭 네비게이션 클릭
  document.getElementById('btn-nav-market').addEventListener('click', () => {
    loadProducts();
    showView('view-market');
  });
  document.getElementById('btn-nav-create').addEventListener('click', () => showView('view-create-product'));
  document.getElementById('btn-nav-chats').addEventListener('click', () => {
    loadConversations();
    showView('view-chats');
  });
  document.getElementById('btn-nav-admin').addEventListener('click', () => {
    loadAdminUsers();
    showView('view-admin');
  });
  document.getElementById('btn-nav-login').addEventListener('click', () => {
    showView('view-auth');
  });

  // 검색 기능 (엔터 입력 시 실행)
  document.getElementById('search-input').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      const keyword = e.target.value;
      loadProducts(keyword);
      showView('view-market');
    }
  });

  // 로그아웃 버튼
  document.getElementById('btn-logout').addEventListener('click', logout);

  // 로그인/회원가입 탭 토글
  const tabLogin = document.getElementById('tab-login');
  const tabRegister = document.getElementById('tab-register');
  const formLogin = document.getElementById('form-login');
  const formRegister = document.getElementById('form-register');

  tabLogin.addEventListener('click', () => {
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    formLogin.classList.add('active');
    formRegister.classList.remove('active');
  });

  tabRegister.addEventListener('click', () => {
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    formRegister.classList.add('active');
    formLogin.classList.remove('active');
  });

  // 로그인 폼 제출
  formLogin.addEventListener('submit', handleLogin);
  // 회원가입 폼 제출
  formRegister.addEventListener('submit', handleRegister);

  // 상품 판매 등록 폼 제출
  document.getElementById('form-product').addEventListener('submit', handleProductSubmit);

  // 상품 등록 이미지 선택 및 드롭존 클릭 핸들러
  const uploadZone = document.getElementById('upload-zone');
  const fileInput = document.getElementById('prod-image-file');

  uploadZone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        showToast('파일 크기는 최대 5MB를 초과할 수 없습니다.', 'error');
        fileInput.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        const preview = document.getElementById('upload-preview');
        preview.style.display = 'block';
        preview.innerHTML = `<img src="${event.target.result}" alt="Preview">`;
        uploadZone.querySelector('.upload-text').textContent = `첨부된 이미지: ${file.name}`;
      };
      reader.readAsDataURL(file);
    }
  });

  // 상품 상세페이지 뒤로가기
  document.getElementById('btn-detail-back').addEventListener('click', () => showView('view-market'));

  // 채팅 송신 폼
  document.getElementById('chat-send-form').addEventListener('submit', handleSendMessage);

  // 지갑 이력 모달 제어
  document.getElementById('btn-view-wallet').addEventListener('click', openWalletModal);
  document.getElementById('btn-close-wallet').addEventListener('click', () => {
    document.getElementById('wallet-modal').style.display = 'none';
  });

  // 어드민 대시보드 탭 제어
  const tabBtnUsers = document.getElementById('tab-btn-users');
  const tabBtnReports = document.getElementById('tab-btn-reports');
  const adminTabUsers = document.getElementById('admin-tab-users-view');
  const adminTabReports = document.getElementById('admin-tab-reports-view');

  tabBtnUsers.addEventListener('click', () => {
    tabBtnUsers.classList.add('active');
    tabBtnReports.classList.remove('active');
    adminTabUsers.style.display = 'block';
    adminTabReports.style.display = 'none';
    loadAdminUsers();
  });

  tabBtnReports.addEventListener('click', () => {
    tabBtnReports.classList.add('active');
    tabBtnUsers.classList.remove('active');
    adminTabReports.style.display = 'block';
    adminTabUsers.style.display = 'none';
    loadAdminReports();
  });
}

// 7. 자산 포맷터 함수
function formatCurrency(amount) {
  return new Intl.NumberFormat('ko-KR').format(amount) + ' KRW';
}

// 8. 인증 핸들러 (로그인, 회원가입, 로그아웃)
async function handleLogin(e) {
  e.preventDefault();
  const usernameInput = document.getElementById('login-username').value;
  const passwordInput = document.getElementById('login-password').value;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: usernameInput, password: passwordInput })
    });

    const data = await res.json();
    if (res.ok) {
      showToast(data.message, 'success');
      currentUser = data.user;
      updateUIForAuth(true);
      
      // 입력 폼 초기화
      document.getElementById('form-login').reset();
      loadProducts();
      showView('view-market');
    } else {
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('로그인 요청 중 에러가 발생했습니다.', 'error');
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const usernameInput = document.getElementById('reg-username').value;
  const passwordInput = document.getElementById('reg-password').value;

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: usernameInput, password: passwordInput })
    });

    const data = await res.json();
    if (res.ok) {
      showToast(data.message, 'success');
      // 회원가입 성공 시 로그인 탭으로 스위칭
      document.getElementById('tab-login').click();
      document.getElementById('form-register').reset();
    } else {
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('회원가입 요청 중 에러가 발생했습니다.', 'error');
  }
}

async function logout() {
  try {
    const res = await fetch('/api/auth/logout', { method: 'POST' });
    if (res.ok) {
      showToast('로그아웃 되었습니다.', 'success');
      currentUser = null;
      updateUIForAuth(false);
      loadProducts();
      showView('view-market');
    }
  } catch (err) {
    showToast('로그아웃 요청 중 에러가 발생했습니다.', 'error');
  }
}

// 9. 지갑 모달 로드 및 잔액 내역 조회
async function openWalletModal() {
  if (!currentUser) return;

  // 세션 정보 재갱신(잔액 최신화)
  await checkSession();
  
  document.getElementById('modal-wallet-balance').textContent = formatCurrency(currentUser.balance);
  document.getElementById('wallet-modal').style.display = 'flex';

  const historyContainer = document.getElementById('wallet-history-list');
  historyContainer.textContent = '불러오는 중...';

  try {
    const res = await fetch('/api/transfers/history');
    if (!res.ok) throw new Error();
    const data = await res.json();

    historyContainer.textContent = ''; // 초기화

    if (data.transfers.length === 0) {
      historyContainer.textContent = '최근 송수신 내역이 존재하지 않습니다.';
      return;
    }

    data.transfers.forEach(tx => {
      const item = document.createElement('div');
      item.className = 'history-item';

      const isSend = tx.sender_id === currentUser.id;
      
      const infoDiv = document.createElement('div');
      infoDiv.className = 'history-item-info';

      const typeSpan = document.createElement('span');
      typeSpan.className = `history-item-type ${isSend ? 'send' : 'receive'}`;
      // XSS 방어: textContent에 안전 바인딩
      typeSpan.textContent = isSend 
        ? `[송금] -> ${tx.receiver_name}` 
        : `[입금] <- ${tx.sender_name}`;
      
      if (tx.product_title) {
        const prodSpan = document.createElement('span');
        prodSpan.className = 'text-muted';
        prodSpan.style.fontSize = '0.8rem';
        prodSpan.textContent = `관련 상품: ${tx.product_title}`;
        infoDiv.appendChild(typeSpan);
        infoDiv.appendChild(prodSpan);
      } else {
        infoDiv.appendChild(typeSpan);
      }

      const dateSpan = document.createElement('span');
      dateSpan.className = 'history-item-date';
      dateSpan.textContent = new Date(tx.created_at).toLocaleString();
      infoDiv.appendChild(dateSpan);

      const amountDiv = document.createElement('div');
      amountDiv.className = `history-item-amount ${isSend ? 'send' : 'receive'}`;
      amountDiv.textContent = `${isSend ? '-' : '+'}${formatCurrency(tx.amount)}`;

      item.appendChild(infoDiv);
      item.appendChild(amountDiv);
      historyContainer.appendChild(item);
    });

  } catch (err) {
    historyContainer.textContent = '송금 이력을 불러오는 과정에서 오류가 발생했습니다.';
  }
}

// 10. 상품 비즈니스 로직 (목록 조회, 상세 조회, 등록, 삭제)
async function loadProducts(searchKeyword = '') {
  const container = document.getElementById('products-list-container');
  const resultLabel = document.getElementById('search-result-label');
  
  container.textContent = '불러오는 중...';
  
  let url = '/api/products';
  if (searchKeyword) {
    url += `?search=${encodeURIComponent(searchKeyword)}`;
    resultLabel.textContent = `"${searchKeyword}" 검색 결과`;
  } else {
    resultLabel.textContent = '';
  }

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error();
    const data = await res.json();
    
    container.textContent = ''; // 초기화

    if (data.products.length === 0) {
      container.textContent = '등록된 상품이 없거나 검색 결과와 일치하는 상품이 없습니다.';
      return;
    }

    data.products.forEach(p => {
      const card = document.createElement('div');
      card.className = 'product-card glass-panel';
      
      // 카드 클릭 시 상세 페이지로 전환
      card.addEventListener('click', () => viewProductDetail(p.id));

      const imgWrapper = document.createElement('div');
      imgWrapper.className = 'card-image-wrapper';

      if (p.image_url) {
        const img = document.createElement('img');
        img.src = p.image_url;
        img.alt = p.title;
        imgWrapper.appendChild(img);
      } else {
        imgWrapper.innerHTML = `
          <div class="no-image-placeholder">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <circle cx="8.5" cy="8.5" r="1.5"></circle>
              <polyline points="21 15 16 10 5 21"></polyline>
            </svg>
            <span>이미지 없음</span>
          </div>
        `;
      }

      const badge = document.createElement('span');
      badge.className = `card-badge ${p.status}`;
      badge.textContent = p.status === 'active' ? '판매중' : (p.status === 'sold' ? '판매완료' : '차단됨');
      imgWrapper.appendChild(badge);

      const content = document.createElement('div');
      content.className = 'card-content';

      const title = document.createElement('h3');
      title.className = 'card-title';
      title.textContent = p.title; // XSS 방어

      const desc = document.createElement('p');
      desc.className = 'card-desc';
      // 에스케이프 해독 처리된 문자를 안전하게 렌더링하기 위해 textContent 사용
      desc.textContent = decodeEscapedHTML(p.description);

      const footer = document.createElement('div');
      footer.className = 'card-footer';

      const price = document.createElement('span');
      price.className = 'card-price';
      price.textContent = new Intl.NumberFormat('ko-KR').format(p.price);

      const seller = document.createElement('span');
      seller.className = 'seller-tag';
      seller.innerHTML = `
        <svg class="seller-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
          <circle cx="12" cy="7" r="4"></circle>
        </svg>
      `;
      const nameText = document.createTextNode(p.seller_name);
      seller.appendChild(nameText);

      footer.appendChild(price);
      footer.appendChild(seller);

      content.appendChild(title);
      content.appendChild(desc);
      content.appendChild(footer);

      card.appendChild(imgWrapper);
      card.appendChild(content);

      container.appendChild(card);
    });

  } catch (err) {
    container.textContent = '상품 목록을 불러오는 중 오류가 발생했습니다.';
  }
}

async function viewProductDetail(productId) {
  const container = document.getElementById('product-detail-container');
  container.textContent = '로딩 중...';
  showView('view-product-detail');

  try {
    const res = await fetch(`/api/products/${productId}`);
    if (!res.ok) {
      const errData = await res.json();
      container.textContent = errData.error || '상품 정보를 찾을 수 없습니다.';
      return;
    }
    const { product } = await res.json();
    container.textContent = ''; // 초기화

    // 좌측: 이미지 패널 생성
    const imgPanel = document.createElement('div');
    imgPanel.className = 'detail-image-panel';
    if (product.image_url) {
      const img = document.createElement('img');
      img.src = product.image_url;
      img.alt = product.title;
      imgPanel.appendChild(img);
    } else {
      imgPanel.innerHTML = `
        <div class="no-image-placeholder">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
            <circle cx="8.5" cy="8.5" r="1.5"></circle>
            <polyline points="21 15 16 10 5 21"></polyline>
          </svg>
          <span style="font-size: 1.2rem;">이미지 등록 없음</span>
        </div>
      `;
    }

    // 우측: 상세 정보 패널 생성
    const infoPanel = document.createElement('div');
    infoPanel.className = 'detail-info-panel';

    const headerDiv = document.createElement('div');
    headerDiv.className = 'detail-meta-header';
    
    const title = document.createElement('h1');
    title.textContent = product.title; // XSS 방어
    
    const badge = document.createElement('span');
    badge.className = `status-badge ${product.status}`;
    badge.textContent = product.status === 'active' ? '판매중' : (product.status === 'sold' ? '판매완료' : '차단됨');
    
    headerDiv.appendChild(title);
    headerDiv.appendChild(badge);

    const price = document.createElement('div');
    price.className = 'detail-price';
    price.textContent = new Intl.NumberFormat('ko-KR').format(product.price);

    const desc = document.createElement('div');
    desc.className = 'detail-description';
    desc.textContent = decodeEscapedHTML(product.description); // XSS 방어 안전 바인딩

    const sellerBox = document.createElement('div');
    sellerBox.className = 'detail-seller-box';
    
    const sellerInfo = document.createElement('div');
    sellerInfo.className = 'seller-info';
    
    const avatar = document.createElement('div');
    avatar.className = 'seller-avatar';
    avatar.textContent = product.seller_name.substring(0, 2).toUpperCase();

    const sellerName = document.createElement('strong');
    sellerName.textContent = product.seller_name;

    sellerInfo.appendChild(avatar);
    sellerInfo.appendChild(sellerName);
    sellerBox.appendChild(sellerInfo);

    // 신고 버튼 생성 (자기 자신 상품 제외)
    if (currentUser && currentUser.id !== product.seller_id) {
      const reportBtn = document.createElement('button');
      reportBtn.className = 'table-action-btn btn-block';
      reportBtn.textContent = '신고하기';
      reportBtn.addEventListener('click', () => openReportDialog('product', product.id));
      sellerBox.appendChild(reportBtn);
    }

    // 액션 버튼 제어 영역
    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'detail-actions';

    if (currentUser) {
      if (currentUser.id === product.seller_id || currentUser.role === 'admin') {
        // 수정 & 삭제 권한 부여 (판매자 본인 혹은 관리자)
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'action-btn action-danger';
        deleteBtn.innerHTML = `
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
          <span>상품 삭제</span>
        `;
        deleteBtn.addEventListener('click', () => deleteProduct(product.id));
        actionsDiv.appendChild(deleteBtn);
      } 
      
      if (currentUser.id !== product.seller_id) {
        // 타인의 상품일 경우: 채팅 문의 및 안전 송금(구매) 기능 활성화
        const chatBtn = document.createElement('button');
        chatBtn.className = 'action-btn action-secondary';
        chatBtn.innerHTML = `
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
          <span>1:1 대화하기</span>
        `;
        chatBtn.addEventListener('click', () => initiateChat(product.seller_id, product.id));

        const buyBtn = document.createElement('button');
        buyBtn.className = 'action-btn action-primary';
        buyBtn.innerHTML = `
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="9" cy="21" r="1"></circle>
            <circle cx="20" cy="21" r="1"></circle>
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
          </svg>
          <span>안전 송금 (구매)</span>
        `;
        if (product.status === 'sold') {
          buyBtn.disabled = true;
          buyBtn.textContent = '판매 완료됨';
          buyBtn.style.opacity = 0.5;
        } else {
          buyBtn.addEventListener('click', () => executePurchase(product.seller_id, product.price, product.id));
        }

        actionsDiv.appendChild(chatBtn);
        actionsDiv.appendChild(buyBtn);
      }
    } else {
      const tipText = document.createElement('p');
      tipText.className = 'text-muted';
      tipText.textContent = '로그인 후 안전 거래 및 1:1 메시지 통신을 진행하실 수 있습니다.';
      actionsDiv.appendChild(tipText);
    }

    infoPanel.appendChild(headerDiv);
    infoPanel.appendChild(price);
    infoPanel.appendChild(desc);
    infoPanel.appendChild(sellerBox);
    infoPanel.appendChild(actionsDiv);

    container.appendChild(imgPanel);
    container.appendChild(infoPanel);

  } catch (err) {
    container.textContent = '상품 상세 데이터를 파싱하는 도중 에러가 발생했습니다.';
  }
}

// 11. 상품 생성/삭제 제출 처리
async function handleProductSubmit(e) {
  e.preventDefault();
  
  const title = document.getElementById('prod-title').value.trim();
  const price = document.getElementById('prod-price').value;
  const description = document.getElementById('prod-description').value.trim();
  const fileInput = document.getElementById('prod-image-file');

  const formData = new FormData();
  formData.append('title', title);
  formData.append('price', price);
  formData.append('description', description);
  
  if (fileInput.files[0]) {
    formData.append('image', fileInput.files[0]);
  }

  try {
    const res = await fetch('/api/products', {
      method: 'POST',
      body: formData
    });

    const data = await res.json();
    if (res.ok) {
      showToast(data.message, 'success');
      document.getElementById('form-product').reset();
      document.getElementById('upload-preview').style.display = 'none';
      document.getElementById('upload-zone').querySelector('.upload-text').textContent = '마우스로 클릭하여 이미지를 첨부해 주세요. (최대 5MB)';
      loadProducts();
      showView('view-market');
    } else {
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('상품 등록에 실패하였습니다.', 'error');
  }
}

async function deleteProduct(productId) {
  if (!confirm('정말로 이 상품 판매 글을 삭제하시겠습니까?')) return;

  try {
    const res = await fetch(`/api/products/${productId}`, { method: 'DELETE' });
    const data = await res.json();

    if (res.ok) {
      showToast(data.message, 'success');
      loadProducts();
      showView('view-market');
    } else {
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('상품 삭제 중 오류가 발생했습니다.', 'error');
  }
}

// 12. 구매(송금) 비즈니스 로직 연동
async function executePurchase(receiverId, price, productId) {
  if (!confirm(`상품 가격인 ${formatCurrency(price)}을 판매자에게 에스크로 없이 안전 다이렉트 송금하시겠습니까?`)) {
    return;
  }

  try {
    const res = await fetch('/api/transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        receiver_id: receiverId,
        amount: price,
        product_id: productId
      })
    });

    const data = await res.json();
    if (res.ok) {
      showToast(data.message, 'success');
      // 자산 차감 연동
      await checkSession();
      // 상품 정보 리로드
      viewProductDetail(productId);
    } else {
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('구매 송금 처리 중 통신 에러가 발생했습니다.', 'error');
  }
}

// 13. 1:1 안전 채팅 로직
async function initiateChat(sellerId, productId) {
  activeChatUserId = sellerId;
  activeChatProductId = productId;
  
  showView('view-chats');
  await loadConversations();
  
  // 만약 기존 대화 상대 목록에 없다면 목록에 강제 추가
  const conversationsContainer = document.getElementById('conversations-list-container');
  let hasItem = false;
  conversationsContainer.querySelectorAll('.conversation-item').forEach(item => {
    if (parseInt(item.dataset.userId) === sellerId) {
      hasItem = true;
      item.click(); // 해당 아이템 활성화
    }
  });

  if (!hasItem) {
    // 임시 활성화 뷰 렌더링
    openChatWindow(sellerId, '판매자');
  }
}

async function loadConversations() {
  try {
    const res = await fetch('/api/messages/conversations');
    if (!res.ok) throw new Error();
    const data = await res.json();

    const container = document.getElementById('conversations-list-container');
    container.textContent = '';

    if (data.conversations.length === 0) {
      container.textContent = '진행 중인 채팅 대화가 없습니다.';
      return;
    }

    data.conversations.forEach(conv => {
      const item = document.createElement('div');
      item.className = 'conversation-item';
      item.dataset.userId = conv.id;
      if (activeChatUserId === conv.id) {
        item.classList.add('active');
      }

      item.addEventListener('click', () => {
        container.querySelectorAll('.conversation-item').forEach(el => el.classList.remove('active'));
        item.classList.add('active');
        openChatWindow(conv.id, conv.username);
      });

      const avatar = document.createElement('div');
      avatar.className = 'conversation-avatar';
      avatar.textContent = conv.username.substring(0,2).toUpperCase();

      const name = document.createElement('div');
      name.className = 'conversation-name';
      name.textContent = conv.username;

      item.appendChild(avatar);
      item.appendChild(name);
      container.appendChild(item);
    });

  } catch (err) {
    showToast('대화방 목록을 가져오는 데 실패했습니다.', 'error');
  }
}

function openChatWindow(userId, username) {
  activeChatUserId = userId;
  
  const header = document.getElementById('chat-active-header');
  header.textContent = ''; // 초기화

  const titleSpan = document.createElement('span');
  titleSpan.className = 'chat-header-title';
  titleSpan.textContent = `${username} 님과의 대화`;
  header.appendChild(titleSpan);

  // 채팅방 헤더 내 다이렉트 자산 송금 바인딩 (유저가 소통하다가 자유롭게 금액을 정해 송금 가능)
  const actionWidget = document.createElement('div');
  actionWidget.className = 'chat-action-widget';

  const transferBtn = document.createElement('button');
  transferBtn.className = 'chat-transfer-btn';
  transferBtn.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
      <rect x="2" y="4" width="20" height="16" rx="2" ry="2"></rect>
      <line x1="12" y1="4" x2="12" y2="20"></line>
    </svg>
    <span>금액 송금하기</span>
  `;
  transferBtn.addEventListener('click', () => promptChatTransfer(userId, username));

  const reportBtn = document.createElement('button');
  reportBtn.className = 'table-action-btn btn-block';
  reportBtn.textContent = '차단/신고';
  reportBtn.style.padding = '6px 12px';
  reportBtn.addEventListener('click', () => openReportDialog('user', userId));

  actionWidget.appendChild(transferBtn);
  actionWidget.appendChild(reportBtn);
  header.appendChild(actionWidget);

  // 송신 입력창 노출
  document.getElementById('chat-send-form').style.display = 'flex';

  // 기존 폴링이 있다면 리셋 후 실시간 메시지 갱신 실행 (4초마다 동기화)
  stopChatPolling();
  loadMessages();
  chatInterval = setInterval(loadMessages, 4000);
}

function stopChatPolling() {
  if (chatInterval) {
    clearInterval(chatInterval);
    chatInterval = null;
  }
}

async function loadMessages() {
  if (!activeChatUserId) return;

  try {
    const res = await fetch(`/api/messages/${activeChatUserId}`);
    if (!res.ok) throw new Error();
    const data = await res.json();

    const container = document.getElementById('chat-messages-container');
    
    // 스크롤이 맨 밑에 있는지 여부 확인
    const isAtBottom = container.scrollHeight - container.clientHeight <= container.scrollTop + 50;

    container.textContent = ''; // 초기화

    if (data.messages.length === 0) {
      const tip = document.createElement('div');
      tip.className = 'chat-placeholder';
      tip.textContent = '대화 기록이 없습니다. 먼저 첫인사를 보내 소통을 시작해 보세요!';
      container.appendChild(tip);
      return;
    }

    data.messages.forEach(msg => {
      const row = document.createElement('div');
      const isSent = msg.sender_id === currentUser.id;
      row.className = `msg-row ${isSent ? 'sent' : 'received'}`;

      const bubble = document.createElement('div');
      bubble.className = 'msg-bubble';
      
      // XSS 방어: textContent 바인딩으로 사용자 입력 특수문자 완벽 무해화
      const msgText = document.createTextNode(decodeEscapedHTML(msg.message));
      bubble.appendChild(msgText);

      const time = document.createElement('span');
      time.className = 'msg-time';
      time.textContent = new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      bubble.appendChild(time);

      row.appendChild(bubble);
      container.appendChild(row);
    });

    // 사용자가 과거 내용을 읽는 중이 아닐 경우에만 자동으로 아래로 스크롤
    if (isAtBottom) {
      container.scrollTop = container.scrollHeight;
    }

  } catch (err) {
    // 백엔드 세션 종료 감지 시 폴링 정지
    stopChatPolling();
  }
}

async function handleSendMessage(e) {
  e.preventDefault();
  const input = document.getElementById('chat-message-input');
  const message = input.value.trim();

  if (!message || !activeChatUserId) return;

  try {
    const res = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        receiver_id: activeChatUserId,
        product_id: activeChatProductId,
        message: message
      })
    });

    if (res.ok) {
      input.value = '';
      await loadMessages();
      // 대화방 목록 최신화 (순서 동기화)
      loadConversations();
    } else {
      const data = await res.json();
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('메시지 전송 중 통신 에러가 발생했습니다.', 'error');
  }
}

// 채팅방 헤더 내 즉시 송금 액션 창
async function promptChatTransfer(receiverId, username) {
  const amountStr = prompt(`${username} 님에게 전송할 송금 금액(KRW)을 입력해 주세요:`);
  if (amountStr === null) return; // 취소

  const amount = parseFloat(amountStr);
  if (isNaN(amount) || amount <= 0) {
    showToast('송금액은 0보다 큰 숫자이어야 합니다.', 'error');
    return;
  }

  try {
    const res = await fetch('/api/transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        receiver_id: receiverId,
        amount: amount,
        product_id: activeChatProductId
      })
    });

    const data = await res.json();
    if (res.ok) {
      showToast(data.message, 'success');
      await checkSession(); // 잔액 최신화
    } else {
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('송금 처리 중 에러가 발생했습니다.', 'error');
  }
}

// 14. 일반 신고 기능
function openReportDialog(targetType, targetId) {
  const reason = prompt('신고 혹은 차단 요청 사유를 상세히 입력해 주세요:');
  if (reason === null) return; // 취소
  if (reason.trim().length === 0) {
    showToast('신고 사유는 반드시 입력하셔야 합니다.', 'error');
    return;
  }

  submitReport(targetType, targetId, reason.trim());
}

async function submitReport(targetType, targetId, reason) {
  try {
    const res = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target_type: targetType,
        target_id: targetId,
        reason: reason
      })
    });

    const data = await res.json();
    if (res.ok) {
      showToast(data.message, 'success');
    } else {
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('신고 등록 중 네트워크 에러가 발생했습니다.', 'error');
  }
}

// 15. 관리자 대시보드 비즈니스 로직
async function loadAdminUsers() {
  const tbody = document.getElementById('admin-users-table-body');
  tbody.textContent = '불러오는 중...';

  try {
    const res = await fetch('/api/admin/users');
    if (!res.ok) throw new Error();
    const data = await res.json();

    tbody.textContent = ''; // 초기화

    data.users.forEach(user => {
      const tr = document.createElement('tr');

      const tdId = document.createElement('td');
      tdId.textContent = user.id;

      const tdName = document.createElement('td');
      tdName.textContent = user.username;
      tdName.style.fontWeight = '600';

      const tdRole = document.createElement('td');
      tdRole.textContent = user.role === 'admin' ? '관리자' : '일반회원';

      const tdBalance = document.createElement('td');
      tdBalance.textContent = formatCurrency(user.balance);

      const tdStatus = document.createElement('td');
      const statusSpan = document.createElement('span');
      statusSpan.className = `status-indicator ${user.status}`;
      statusSpan.textContent = user.status === 'active' ? '정상활성' : '영구차단';
      tdStatus.appendChild(statusSpan);

      const tdAction = document.createElement('td');
      if (user.id !== currentUser.id) {
        const toggleBtn = document.createElement('button');
        const isBlocked = user.status === 'blocked';
        toggleBtn.className = `table-action-btn ${isBlocked ? 'btn-unblock' : 'btn-block'}`;
        toggleBtn.textContent = isBlocked ? '정지해제' : '계정정지';
        toggleBtn.addEventListener('click', () => toggleUserStatus(user.id, isBlocked ? 'active' : 'blocked'));
        tdAction.appendChild(toggleBtn);
      } else {
        tdAction.textContent = '-';
      }

      tr.appendChild(tdId);
      tr.appendChild(tdName);
      tr.appendChild(tdRole);
      tr.appendChild(tdBalance);
      tr.appendChild(tdStatus);
      tr.appendChild(tdAction);
      tbody.appendChild(tr);
    });

  } catch (err) {
    tbody.textContent = '회원 목록 조회 실패 (관리자 권한이 없습니다.)';
  }
}

async function toggleUserStatus(userId, targetStatus) {
  if (!confirm(`해당 회원을 정말로 ${targetStatus === 'blocked' ? '정지' : '활성화'} 처리하시겠습니까?`)) return;

  try {
    const res = await fetch(`/api/admin/users/${userId}/block`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: targetStatus })
    });

    const data = await res.json();
    if (res.ok) {
      showToast(data.message, 'success');
      loadAdminUsers();
    } else {
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('회원 상태 토글 중 에러가 발생했습니다.', 'error');
  }
}

async function loadAdminReports() {
  const tbody = document.getElementById('admin-reports-table-body');
  tbody.textContent = '불러오는 중...';

  try {
    const res = await fetch('/api/admin/reports');
    if (!res.ok) throw new Error();
    const data = await res.json();

    tbody.textContent = ''; // 초기화

    if (data.reports.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align: center;">신고 접수 내역이 존재하지 않습니다.</td></tr>';
      return;
    }

    data.reports.forEach(rep => {
      const tr = document.createElement('tr');

      const tdId = document.createElement('td');
      tdId.textContent = rep.id;

      const tdReporter = document.createElement('td');
      tdReporter.textContent = rep.reporter_name;

      const tdType = document.createElement('td');
      tdType.textContent = rep.target_type === 'user' ? '사용자' : '상품';

      const tdTargetId = document.createElement('td');
      tdTargetId.textContent = rep.target_id;

      const tdReason = document.createElement('td');
      tdReason.textContent = decodeEscapedHTML(rep.reason); // XSS 방어

      const tdDate = document.createElement('td');
      tdDate.textContent = new Date(rep.created_at).toLocaleString();

      const tdAction = document.createElement('td');
      const actionBtn = document.createElement('button');
      actionBtn.className = 'table-action-btn btn-block';
      actionBtn.textContent = '대상 영구차단';
      actionBtn.addEventListener('click', () => blockReportTarget(rep.target_type, rep.target_id));
      tdAction.appendChild(actionBtn);

      tr.appendChild(tdId);
      tr.appendChild(tdReporter);
      tr.appendChild(tdType);
      tr.appendChild(tdTargetId);
      tr.appendChild(tdReason);
      tr.appendChild(tdDate);
      tr.appendChild(tdAction);
      tbody.appendChild(tr);
    });

  } catch (err) {
    tbody.textContent = '신고 목록 조회 실패 (관리자 권한이 없습니다.)';
  }
}

async function blockReportTarget(type, id) {
  if (!confirm(`정말로 해당 신고 대상(${type === 'user' ? '사용자' : '상품'} ID: ${id})을 즉시 정지/차단 처리하겠습니까?`)) {
    return;
  }

  try {
    let url = '';
    if (type === 'user') {
      url = `/api/admin/users/${id}/block`;
    } else {
      url = `/api/admin/products/${id}/block`;
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'blocked' })
    });

    const data = await res.json();
    if (res.ok) {
      showToast(data.message, 'success');
      loadAdminReports();
    } else {
      showToast(data.error, 'error');
    }
  } catch (err) {
    showToast('차단 처리 중 에러가 발생했습니다.', 'error');
  }
}

// 16. 유틸리티 함수 - 토스트 알림창 출력
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  // 아이콘 표시용 SVG 생성
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.style.width = "18px";
  svg.style.height = "18px";

  const path = document.createElementNS(svgNS, "path");
  if (type === 'success') {
    path.setAttribute("d", "M22 11.08V12a10 10 0 1 1-5.93-9.14");
    const polyline = document.createElementNS(svgNS, "polyline");
    polyline.setAttribute("points", "22 4 12 14.01 9 11.01");
    svg.appendChild(polyline);
  } else {
    path.setAttribute("d", "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z");
    const line1 = document.createElementNS(svgNS, "line");
    line1.setAttribute("x1", "12");
    line1.setAttribute("y1", "9");
    line1.setAttribute("x2", "12");
    line1.setAttribute("y2", "13");
    const line2 = document.createElementNS(svgNS, "line");
    line2.setAttribute("x1", "12");
    line2.setAttribute("y1", "17");
    line2.setAttribute("x2", "12.01");
    line2.setAttribute("y2", "17");
    svg.appendChild(line1);
    svg.appendChild(line2);
  }
  svg.appendChild(path);

  const textSpan = document.createElement('span');
  textSpan.textContent = message;

  toast.appendChild(svg);
  toast.appendChild(textSpan);
  container.appendChild(toast);

  // 3.5초 뒤 토스트 제거 및 페이드아웃 효과
  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  }, 3500);
}

// 백엔드에서 HTML 탈출 처리(Validator.escape)되어 온 문자 해독 함수
function decodeEscapedHTML(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, "/");
}
