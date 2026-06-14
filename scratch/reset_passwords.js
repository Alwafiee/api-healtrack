const mysql = require('mysql2');
const bcrypt = require('bcryptjs');
const SALT_ROUNDS = 10;

const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'healtrack'
});

// Update admin password to plain text 'admin'
const adminEmail = 'admin@mail.com';
const newPassword = 'admin';

db.query(
  'UPDATE users SET password = ? WHERE email = ?',
  [newPassword, adminEmail],
  (err, result) => {
    if (err) {
      console.error('Error updating admin password:', err);
      process.exit(1);
    } else {
      console.log('Admin password updated successfully');
      process.exit(0);
    }
  }
);
