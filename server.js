const express = require('express');
const path = require('path');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const bodyParser = require('body-parser');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'shop.db');

// create DB if not exists
const dbExists = fs.existsSync(DB_FILE);
const db = new sqlite3.Database(DB_FILE);

if (!dbExists) {
  db.serialize(() => {
    db.run(`CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE,
      password TEXT
    )`);
    db.run(`CREATE TABLE products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game TEXT,
      title TEXT,
      description TEXT,
      price INTEGER
    )`);
    db.run(`CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      product_id INTEGER,
      created_at TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id),
      FOREIGN KEY(product_id) REFERENCES products(id)
    )`);
    // insert demo products
    const stmt = db.prepare("INSERT INTO products (game,title,description,price) VALUES (?,?,?,?)");
    stmt.run("Liên Quân", "Acc Liên Quân VIP", "Rank: Cao Thủ | Nhiều skin", 500000);
    stmt.run("Free Fire", "Acc Free Fire Kim Cương", "Rank: Huyền Thoại | Full đồ", 300000);
    stmt.run("Đột Kích", "Acc Đột Kích Full Kít", "Rank: Siêu Cấp | Vũ khí hiếm", 600000);
    stmt.finalize();
  });
}

// view engine
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

app.use(express.static(path.join(__dirname, 'public')));
app.use(bodyParser.urlencoded({ extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET || 'devshopsecret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24*60*60*1000 }
}));

// middleware to pass user to views
app.use((req, res, next) => {
  res.locals.user = req.session.user;
  next();
});

// Routes
app.get('/', (req, res) => {
  db.all("SELECT * FROM products", [], (err, rows) => {
    if (err) return res.status(500).send('DB error');
    res.render('index', { products: rows, shopName: 'Shop Bán Acc Trùng Khánh' });
  });
});

app.get('/product/:id', (req, res) => {
  const id = req.params.id;
  db.get("SELECT * FROM products WHERE id=?", [id], (err, p) => {
    if (err || !p) return res.status(404).send('Not found');
    res.render('product', { p });
  });
});

app.post('/buy/:id', (req, res) => {
  if (!req.session.user) {
    req.session.redirect_after_login = '/product/' + req.params.id;
    return res.redirect('/login');
  }
  const product_id = req.params.id;
  const user_id = req.session.user.id;
  const created_at = new Date().toISOString();
  db.run("INSERT INTO orders (user_id, product_id, created_at) VALUES (?,?,?)",
    [user_id, product_id, created_at], function(err) {
      if (err) return res.status(500).send('DB error');
      res.redirect('/orders');
    });
});

app.get('/orders', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  const uid = req.session.user.id;
  db.all(`SELECT o.id as oid, o.created_at, p.title, p.price
          FROM orders o JOIN products p ON o.product_id = p.id
          WHERE o.user_id = ? ORDER BY o.id DESC`, [uid], (err, rows) => {
    if (err) return res.status(500).send('DB error');
    res.render('orders', { orders: rows });
  });
});

// auth
app.get('/register', (req, res) => {
  res.render('register');
});

app.post('/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.render('register', { error: 'Nhập đầy đủ' });
  const hash = bcrypt.hashSync(password, 8);
  db.run("INSERT INTO users (username, password) VALUES (?,?)", [username, hash], function(err) {
    if (err) {
      return res.render('register', { error: 'Tên đăng nhập đã có' });
    }
    // auto login
    req.session.user = { id: this.lastID, username };
    const redirect_to = req.session.redirect_after_login || '/';
    delete req.session.redirect_after_login;
    res.redirect(redirect_to);
  });
});

app.get('/login', (req, res) => {
  res.render('login');
});

app.post('/login', (req, res) => {
  const { username, password } = req.body;
  db.get("SELECT * FROM users WHERE username=?", [username], (err, user) => {
    if (err || !user) return res.render('login', { error: 'Sai tài khoản' });
    if (!bcrypt.compareSync(password, user.password)) return res.render('login', { error: 'Sai mật khẩu' });
    req.session.user = { id: user.id, username: user.username };
    const redirect_to = req.session.redirect_after_login || '/';
    delete req.session.redirect_after_login;
    res.redirect(redirect_to);
  });
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

// admin quick route to view DB (for demo only) - in production protect it
app.get('/admin/db', (req, res) => {
  db.all("SELECT * FROM users", [], (err, users) => {
    db.all("SELECT * FROM products", [], (err2, products) => {
      db.all("SELECT o.*, u.username, p.title FROM orders o LEFT JOIN users u ON o.user_id=u.id LEFT JOIN products p ON o.product_id=p.id", [], (err3, orders) => {
        res.json({ users, products, orders });
      });
    });
  });
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
