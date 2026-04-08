const express = require('express'); // 載入 Express 套件（用來建立網站伺服器）
const path = require('path'); // 載入 path 模組（用來處理檔案路徑）
const fs = require('fs'); // 用來讀取 JSON 檔案
const session = require('express-session');
const multer = require('multer');

const app = express(); // 建立一個 Express 應用程式（網站主體）
const PORT = 3000; // 設定伺服器埠號（網址後面的數字）

const commentsFile = path.join(__dirname, 'comments.json');

if (!fs.existsSync(commentsFile)) {
  fs.writeFileSync(commentsFile, '[]', 'utf8');
}

app.use(express.urlencoded({ extended: true })); // 讓伺服器可以讀取表單 POST 傳來的資料

app.use(session({
  secret: 'my-secret-key',
  resave: false,
  saveUninitialized: false
}));


// 靜態檔案（現在是根目錄）
app.use(express.static(__dirname)); // 設定目前資料夾為靜態檔案來源（讓瀏覽器可以抓 HTML/CSS）
app.use('/database', express.static(path.join(__dirname, 'database')));



const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const selectedCategory = req.body.category;
    const newCategory = req.body.newCategory ? req.body.newCategory.trim() : '';

    const finalCategory = newCategory || selectedCategory;
    const uploadPath = path.join(__dirname, 'database', finalCategory);

    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }

    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    cb(null, file.originalname);
  }
});

const upload = multer({ storage: storage });


function checkLogin(req, res, next) {
  if (req.session.user) {
    next();
  } else {
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ error: '請先登入' });
    }
    return res.redirect('/');
  }
}

function checkAdmin(req, res, next) {
  if (req.session.user && req.session.user.role === 'admin') {
    next();
  } else {
    res.send('<h1>你沒有權限進入這個頁面</h1><a href="/dashboard">回後台</a>');
  }
}

// 首頁
app.get('/', (req, res) => { // 當使用者進入首頁 "/" 時觸發
  res.sendFile(path.join(__dirname, 'index.html')); // 回傳 index.html 給瀏覽器顯示
});

app.get('/dashboard', checkAdmin, (req, res) => {
  const user = req.session.user;

  let adminLink = '';

  if (user.role === 'admin') {
    adminLink = `
      <br><br>
      <a href="/admin">管理員專區</a>
    `;
  }

  res.send(`
    <div class="login-box">
      <h1>登入成功</h1>
      <p>歡迎進入員工內部學習網站</p>

      <a href="/materials">查看學習資料</a>
      ${adminLink}
      <br><br>
      <a href="/logout">登出 / 回登入頁</a>
    </div>
  `);
});

app.get('/admin', checkAdmin, (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/api/me', checkLogin, (req, res) => {
  res.json({
    username: req.session.user.username,
    role: req.session.user.role   // ⭐ 一定要加這行
  });
});

// 登入
app.post('/login', (req, res) => { // 當表單送到 /login（POST）時觸發
  const { username, password } = req.body; // 從表單取得使用者輸入的帳號與密碼

  const users = JSON.parse(fs.readFileSync('users.json')); // 讀取 users.json 並轉成 JS 物件

  const user = users.find( // 在 users 裡找符合帳密的使用者
    u => u.username === username && u.password === password
  );

  if (user) {
    req.session.user = user;
    res.redirect('/materials');
  } else {
    res.send(`<h1>登入失敗</h1><a href="/">回去</a>`);
  }

});

app.post('/admin/upload', checkAdmin, upload.single('file'), (req, res) => {
  res.send(`
    <h1>上傳成功</h1>
    <a href="/materials">查看資料</a><br>
    <a href="/admin">回管理員頁</a>
  `);
});

app.get('/materials', checkLogin, (req, res) => {
  res.sendFile(path.join(__dirname, 'materials.html'));
});

app.get('/api/materials', checkLogin, (req, res) => {
  const folderPath = path.join(__dirname, 'database');

  fs.readdir(folderPath, { withFileTypes: true }, (err, items) => {
    if (err) {
      return res.status(500).json({ error: '讀取資料夾失敗' });
    }

    const folders = items
      .filter(item => item.isDirectory())
      .map(item => item.name)
      .sort((a, b) => a.localeCompare(b, 'zh-Hant'));

    const files = items
      .filter(item => item.isFile())
      .map(item => item.name)
      .sort((a, b) => a.localeCompare(b, 'zh-Hant'));

    res.json({ folders, files });
  });
});

app.get('/api/comments', checkLogin, (req, res) => {
  const { category, file } = req.query;

  if (!category || !file) {
    return res.status(400).json({ error: '缺少 category 或 file 參數' });
  }

  const comments = JSON.parse(fs.readFileSync(commentsFile, 'utf8'));

  const filteredComments = comments.filter(comment =>
    comment.category === category && comment.file === file
  );

  res.json(filteredComments);
});

app.post('/api/comments', checkLogin, express.json(), (req, res) => {
  const { category, file, text } = req.body;

  if (!category || !file || !text || !text.trim()) {
    return res.status(400).json({ error: '留言內容不可空白' });
  }

  const comments = JSON.parse(fs.readFileSync(commentsFile, 'utf8'));

  const newComment = {
    id: Date.now(),
    category,
    file,
    text: text.trim(),
    user: req.session.user.username,
    time: new Date().toLocaleString('zh-TW', { hour12: false })
  };

  comments.push(newComment);

  fs.writeFileSync(commentsFile, JSON.stringify(comments, null, 2), 'utf8');

  res.json({ success: true, comment: newComment });
});

app.get('/materials/:category', checkLogin, (req, res) => {
  const category = req.params.category;
  const categoryPath = path.join(__dirname, 'database', category);

  fs.readdir(categoryPath, (err, files) => {
    if (err) {
      return res.send('<h1>找不到此分類</h1><a href="/materials">回學習資料列表</a>');
    }

    const sortedFiles = files.sort((a, b) => a.localeCompare(b, 'zh-Hant'));

    let cardsHtml = '';
    sortedFiles.forEach(file => {
      const ext = path.extname(file).toLowerCase();
      const fileUrl = `/database/${encodeURIComponent(category)}/${encodeURIComponent(file)}`;

      cardsHtml += `
        <div class="file-card" 
             data-file="${fileUrl}" 
             data-name="${file}" 
             data-ext="${ext}">
          <div class="file-title">${file}</div>
          <div class="file-ext">${ext || '檔案'}</div>
        </div>
      `;
    });

    res.send(`
      <!DOCTYPE html>
      <html lang="zh-Hant">
      <head>
        <meta charset="UTF-8">
        <title>${category.replace(/^\\d+\\./, '')}</title>
        <style>
          body {
            margin: 0;
            font-family: Arial, "Microsoft JhengHei", sans-serif;
            background: #f4f6f8;
            color: #222;
          }

          .page {
            max-width: 1200px;
            margin: 32px auto;
            padding: 0 20px 40px;
          }

          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 24px;
          }

          .header h1 {
            margin: 0;
            font-size: 36px;
          }

          .back-btn {
            text-decoration: none;
            background: #222;
            color: white;
            padding: 10px 16px;
            border-radius: 10px;
          }

          .section {
            background: white;
            border-radius: 16px;
            padding: 24px;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
            margin-bottom: 24px;
          }

          .file-list-section {
            padding-bottom: 20px;
          }

          .file-list-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            cursor: pointer;
          }

          .file-list-header h2 {
            margin: 0;
          }

          .toggle-hint {
            font-size: 28px;
            color: #222;
            transition: transform 0.3s ease;
          }

          .file-list-content {
            max-height: 0;
            overflow: hidden;
            opacity: 0;
            margin-top: 0;
            transition: max-height 0.35s ease, opacity 0.25s ease, margin-top 0.25s ease;
          }

          .file-list-section.open .file-list-content {
            max-height: 260px;
            opacity: 1;
            margin-top: 18px;
          }

          .file-list-section.open .toggle-hint {
            transform: rotate(180deg);
          }

          .carousel-wrapper {
            display: flex;
            align-items: center;
            gap: 12px;
          }

          .arrow-btn {
            border: none;
            background: #222;
            color: white;
            width: 42px;
            height: 42px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 20px;
            flex-shrink: 0;
          }

          .file-row {
            overflow-x: auto;
            display: flex;
            gap: 16px;
            scroll-behavior: smooth;
            padding: 8px 4px 18px;
            flex: 1;
            align-items: stretch;
          }

          .file-row::-webkit-scrollbar {
            height: 10px;
          }

          .file-row::-webkit-scrollbar-thumb {
            background: #ccc;
            border-radius: 10px;
          }

          .file-card {
            min-width: 220px;
            max-width: 220px;
            background: #f8f9fb;
            border: 1px solid #e5e7eb;
            border-radius: 14px;
            padding: 18px;
            cursor: pointer;
            transition: 0.2s;
            flex-shrink: 0;
          }

          .file-card:hover {
            background: #eef2f7;
            transform: translateY(-2px);
          }

          .file-card.active {
            border: 2px solid #222;
            background: #eef2f7;
          }

          .file-title {
            font-size: 16px;
            font-weight: bold;
            margin-bottom: 8px;
            word-break: break-word;
          }

          .file-ext {
            font-size: 13px;
            color: #666;
          }

          .preview-box {
            min-height: 520px;
            border: 1px solid #e5e7eb;
            border-radius: 14px;
            background: #fafafa;
            padding: 16px;
          }

          .preview-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 16px;
            margin-bottom: 16px;
          }

          .preview-title {
            font-size: 22px;
            margin: 0;
            word-break: break-word;
          }

          .preview-frame {
            width: 100%;
            height: 420px;
            border: none;
            border-radius: 10px;
            background: white;
          }

          .preview-empty {
            color: #666;
          }

          .download-link {
            display: inline-block;
            text-decoration: none;
            background: #222;
            color: white;
            padding: 10px 16px;
            border-radius: 10px;
            white-space: nowrap;
            flex-shrink: 0;
          }

          video.preview-frame {
            object-fit: contain;
            background: black;
          }

          .comment-box {
            border: 1px solid #e5e7eb;
            border-radius: 14px;
            background: #fafafa;
            padding: 16px;
          }

          .comment-item {
            background: white;
            border: 1px solid #e5e7eb;
            border-radius: 12px;
            padding: 12px 14px;
            margin-bottom: 12px;
          }

          .comment-meta {
            font-size: 13px;
            color: #666;
            margin-bottom: 6px;
          }

          .comment-text {
            font-size: 15px;
            white-space: pre-wrap;
            word-break: break-word;
          }

          .comment-form {
            margin-top: 16px;
          }

          .comment-form textarea {
            width: 100%;
            min-height: 100px;
            border: 1px solid #d1d5db;
            border-radius: 10px;
            padding: 12px;
            font-size: 15px;
            font-family: Arial, "Microsoft JhengHei", sans-serif;
            box-sizing: border-box;
            resize: vertical;
            margin-bottom: 12px;
          }

          .comment-form button {
            border: none;
            background: #222;
            color: white;
            padding: 10px 16px;
            border-radius: 10px;
            cursor: pointer;
          }

          .layout {
            display: flex;
          }

          /* 左側欄 */
          .sidebar {
            width: 260px;
            background: #222;
            color: white;
            min-height: 100vh;
            padding: 20px;
            box-sizing: border-box;
          }

          .sidebar h2 {
            margin-top: 0;
          }

          .sidebar-section {
            margin-top: 20px;
          }

          .sidebar-section h3 {
            font-size: 16px;
            margin-bottom: 8px;
          }

          .sidebar ul {
            list-style: none;
            padding: 0;
            margin: 0;
          }

          .sidebar li {
            font-size: 14px;
            margin-bottom: 6px;
            color: #ddd;
          }

          /* 按鈕 */
          .sidebar-btn {
            display: block;
            margin-top: 20px;
            text-decoration: none;
            background: white;
            color: #222;
            padding: 10px;
            border-radius: 8px;
            text-align: center;
          }

          /* 右側內容 */
          .main-content {
            flex: 1;
          }

          .layout {
            display: flex;
          }

          /* 左側欄 */
          .sidebar {
            width: 260px;
            background: #222;
            color: white;
            min-height: 100vh;
          }

          .sidebar h2 {
            margin-top: 0;
          }

          .sidebar-section {
            margin-top: 20px;
          }

          .sidebar-section h3 {
            font-size: 16px;
            margin-bottom: 8px;
          }

          .sidebar ul {
            list-style: none;
            padding: 0;
            margin: 0;
          }

          .sidebar li {
            font-size: 14px;
            margin-bottom: 6px;
            color: #ddd;
          }

          /* 按鈕 */
          .sidebar-btn {
            display: block;
            margin-top: 20px;
            text-decoration: none;
            background: white;
            color: #222;
            padding: 10px;
            border-radius: 8px;
            text-align: center;
          }

          /* 右側內容 */
          .main-content {
            flex: 1;
          }

        </style>
      </head>
      <body>
        <div class="layout">

          <!-- 左側欄 -->
          <aside class="sidebar">
            <h2>👤 ${req.session.user.username}</h2>

            <div class="sidebar-section">
              <h3>⭐ 收藏</h3>
              <ul id="favoriteList">
                <li>尚未有收藏</li>
              </ul>
            </div>

            <div class="sidebar-section">
              <h3>🕒 瀏覽紀錄</h3>
              <ul id="historyList">
                <li>尚未有紀錄</li>
              </ul>
            </div>

            <a href="/materials" class="sidebar-btn">回分類</a>
            <a href="/logout" class="sidebar-btn">登出</a>
          </aside>

          <!-- 右側主內容 -->
          <main class="main-content">
            <div class="page">
          <div class="header">
            <h1>${category.replace(/^\\d+\\./, '')}</h1>
            <a class="back-btn" href="/materials">回學習資料列表</a>
          </div>

          <div class="section file-list-section" id="fileListSection">
            <div class="file-list-header">
              <h2>檔案列表</h2>
              <div class="toggle-hint">⌄</div>
            </div>

            <div class="file-list-content">
              <div class="carousel-wrapper">
                <button class="arrow-btn" onclick="scrollFiles(-300)">‹</button>
                <div class="file-row" id="fileRow">
                  ${cardsHtml || '<p>此分類目前沒有檔案</p>'}
                </div>
                <button class="arrow-btn" onclick="scrollFiles(300)">›</button>
              </div>
            </div>
          </div>

          <div class="section">
            <h2>檔案預覽</h2>
            <div class="preview-box" id="previewBox">
              <p class="preview-empty">請點選上方檔案進行預覽。</p>
            </div>
          </div>

          <div class="section">
            <h2>留言區</h2>
            <div class="comment-box">
              <div id="commentList">
                <p class="preview-empty">請先選擇檔案。</p>
              </div>

              <div class="comment-form">
                <textarea id="commentInput" placeholder="輸入你的留言..."></textarea>
                <button id="commentBtn">送出留言</button>
              </div>
            </div>
          </div>
        </div>

        <script>
          const fileRow = document.getElementById('fileRow');
          const previewBox = document.getElementById('previewBox');
          const cards = document.querySelectorAll('.file-card');
          const commentList = document.getElementById('commentList');
          const commentInput = document.getElementById('commentInput');
          const commentBtn = document.getElementById('commentBtn');
          const fileListSection = document.getElementById('fileListSection');
          let closeTimer = null;

          fileListSection.addEventListener('mouseenter', () => {
            clearTimeout(closeTimer);
            fileListSection.classList.add('open');
          });

          fileListSection.addEventListener('mouseleave', () => {
            closeTimer = setTimeout(() => {
              fileListSection.classList.remove('open');
            }, 180);
          });

          const currentCategory = ${JSON.stringify(category)};
          let currentFileName = '';


          async function loadComments(fileName) {
            try {
              const res = await fetch(
                '/api/comments?category=' + encodeURIComponent(currentCategory) +
                '&file=' + encodeURIComponent(fileName)
              );

              if (res.status === 401) {
                alert('登入已失效，請重新登入');
                window.location.href = '/';
                return;
              }

              if (!res.ok) {
                throw new Error('留言 API 請求失敗');
              }

              const comments = await res.json();

              if (!comments.length) {
                commentList.innerHTML = '<p class="preview-empty">目前還沒有留言。</p>';
                return;
              }

              commentList.innerHTML = comments.map(comment =>
                '<div class="comment-item">' +
                  '<div class="comment-meta">' + comment.user + '｜' + comment.time + '</div>' +
                  '<div class="comment-text">' + comment.text + '</div>' +
                '</div>'
              ).join('');
            } catch (error) {
              commentList.innerHTML = '<p class="preview-empty">留言讀取失敗。</p>';
              console.error(error);
            }
          }

          async function submitComment() {
            const text = commentInput.value.trim();

            if (!currentFileName) {
              alert('請先選擇檔案');
              return;
            }

            if (!text) {
              alert('請輸入留言內容');
              return;
            }

            try {
              const res = await fetch('/api/comments', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  category: currentCategory,
                  file: currentFileName,
                  text
                })
              });

              if (res.status === 401) {
                alert('登入已失效，請重新登入');
                window.location.href = '/';
                return;
              }

              const result = await res.json();

              if (!res.ok) {
                alert(result.error || '留言送出失敗');
                return;
              }

              commentInput.value = '';
              loadComments(currentFileName);
            } catch (error) {
              alert('留言送出失敗');
              console.error(error);
            }
          }
          

          function scrollFiles(amount) {
            fileRow.scrollBy({ left: amount, behavior: 'smooth' });
          }

          function renderPreview(fileUrl, fileName, ext) {
            let html =
              '<div class="preview-header">' +
                '<h3 class="preview-title">' + fileName + '</h3>' +
                '<a class="download-link" href="' + fileUrl + '" target="_blank">開啟 / 下載檔案</a>' +
              '</div>';

            if (['.pdf'].includes(ext)) {
              html += '<iframe class="preview-frame" src="' + fileUrl + '"></iframe>';
            } else if (['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext)) {
              html += '<img class="preview-frame" src="' + fileUrl + '" style="object-fit:contain;">';
            } else if (['.mp4', '.webm', '.ogg'].includes(ext)) {
              html += '<video class="preview-frame" controls src="' + fileUrl + '"></video>';
            } else if (['.txt'].includes(ext)) {
              html += '<iframe class="preview-frame" src="' + fileUrl + '"></iframe>';
            } else {
              html += '<p class="preview-empty">此檔案格式無法直接在瀏覽器預覽，請下載後開啟。</p>';
            }

            previewBox.innerHTML = html;
          }

          cards.forEach(card => {
            card.addEventListener('click', () => {
              cards.forEach(c => c.classList.remove('active'));
              card.classList.add('active');

              const fileUrl = card.dataset.file;
              const fileName = card.dataset.name;
              const ext = card.dataset.ext;

              currentFileName = fileName;

              renderPreview(fileUrl, fileName, ext);
              loadComments(fileName);
            });
          });

          commentBtn.addEventListener('click', submitComment);

        </script>
          </div>
        </main>
      </div>
      </body>
      </html>
    `);
  });
});


app.get('/admin/users', checkAdmin, (req, res) => {
  const users = JSON.parse(fs.readFileSync('users.json'));

  let list = users.map(u => {
    return `<li>${u.username} (${u.role})</li>`;
  }).join('');

  res.send(`
    <h1>帳號管理</h1>
    <ul>${list}</ul>
    <a href="/admin">回管理員頁</a>
  `);
});

app.get('/admin/upload', checkAdmin, (req, res) => {
  const folderPath = path.join(__dirname, 'database');

  fs.readdir(folderPath, { withFileTypes: true }, (err, items) => {
    if (err) {
      return res.send('讀取分類失敗');
    }

    const folders = items.filter(item => item.isDirectory());

    let options = folders.map(folder => {
      return `<option value="${folder.name}">${folder.name}</option>`;
    }).join('');

    options += `<option value="其他">其他</option>`;

    res.send(`
      <h1>上傳檔案</h1>

      <form action="/admin/upload" method="POST" enctype="multipart/form-data">
        <label>選擇分類：</label>
        <select name="category">
          ${options}
        </select>
        <br><br>

        <label>新增分類：</label>
        <input type="text" name="newCategory" placeholder="如果要新增分類，請輸入名稱">
        <br><br>

        <input type="file" name="file">
        <br><br>

        <button type="submit">上傳</button>
      </form>

      <a href="/admin">回管理員頁</a>
    `);
  });
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/');
  });
});

app.listen(PORT, () => { // 啟動伺服器並監聽指定的 PORT
  console.log(`伺服器啟動：http://localhost:${PORT}`); // 在終端機顯示啟動訊息
});

// 48