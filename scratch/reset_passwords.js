const mysql = require('mysql2');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const SALT_ROUNDS = 10;

// Konfigurasi database - support environment variables
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'healtrack',
  port: process.env.DB_PORT || 3306,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};

// Support DATABASE_URL dari Railway
let db;
if (process.env.DATABASE_URL) {
  db = mysql.createConnection(process.env.DATABASE_URL);
} else {
  db = mysql.createConnection(dbConfig);
}

db.connect(function (err) {
  if (err) {
    console.error('Database connection error:', err);
    process.exit(1);
  }
  console.log('Connected to database.');

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@mail.com';
  const newPassword = process.env.ADMIN_PASSWORD || 'admin';

  // Hash password dengan bcrypt
  const hashedPassword = bcrypt.hashSync(newPassword, SALT_ROUNDS);

  // Cek apakah admin sudah ada
  db.query('SELECT id FROM users WHERE email = ?', [adminEmail], function (err, results) {
    if (err) {
      console.error('Error checking admin:', err);
      db.end();
      process.exit(1);
    }

    if (results.length === 0) {
      // Buat admin baru jika belum ada
      const insertQuery = 'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)';
      db.query(insertQuery, ['Admin', adminEmail, hashedPassword, 'admin'], function (err, result) {
        if (err) {
          console.error('Error creating admin:', err);
          db.end();
          process.exit(1);
        }
        console.log('Admin created successfully.');
        console.log('Email:', adminEmail);
        console.log('Password:', newPassword);
        db.end();
        process.exit(0);
      });
    } else {
      // Update password admin
      const updateQuery = 'UPDATE users SET password = ? WHERE email = ?';
      db.query(updateQuery, [hashedPassword, adminEmail], function (err, result) {
        if (err) {
          console.error('Error updating admin password:', err);
          db.end();
          process.exit(1);
        }
        console.log('Admin password updated successfully.');
        console.log('Email:', adminEmail);
        console.log('Password:', newPassword);
        db.end();
        process.exit(0);
      });
    }
  });
});