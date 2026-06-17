const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bcrypt = require('bcryptjs');

const app = express();
const SALT_ROUNDS = 10;
const PORT = process.env.PORT || 3000;

app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

// ============ KONEKSI DATABASE ============
let db;

console.log('Checking environment variables...');
console.log('DATABASE_URL:', process.env.DATABASE_URL ? 'EXISTS' : 'NOT FOUND');
console.log('PORT:', PORT);

try {
  if (process.env.DATABASE_URL) {
    db = mysql.createPool({
      uri: process.env.DATABASE_URL,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 0
    });
    console.log('Database pool created with DATABASE_URL');
  } else {
    const dbConfig = {
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'healtrack',
      port: parseInt(process.env.DB_PORT) || 3306,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0
    };
    db = mysql.createPool(dbConfig);
    console.log('Database pool created with individual config');
  }
} catch (error) {
  console.error('Failed to create database pool:', error.message);
  process.exit(1);
}

// Test koneksi
db.getConnection((err, connection) => {
  if (err) {
    console.error('DATABASE CONNECTION FAILED:', err.message);
    console.error('Error Code:', err.code);
    console.error('Please check your DATABASE_URL or DB_* variables');
    // Server tetap jalan meskipun database error
  } else {
    console.log('DATABASE CONNECTED SUCCESSFULLY');
    connection.release();
    createTables();
  }
});

// ============ CREATE TABLES ============
function createTables() {
  const tables = [
    {
      name: 'users',
      sql: `CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        role VARCHAR(20) DEFAULT 'user',
        gender VARCHAR(10),
        birthday DATE,
        weight DOUBLE,
        height DOUBLE,
        steps INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`
    },
    {
      name: 'activities',
      sql: `CREATE TABLE IF NOT EXISTS activities (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        email VARCHAR(100),
        activity_type VARCHAR(50),
        duration INT DEFAULT 0,
        distance DOUBLE DEFAULT 0,
        calories INT DEFAULT 0,
        steps INT DEFAULT 0,
        route_data TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    },
    {
      name: 'water_logs',
      sql: `CREATE TABLE IF NOT EXISTS water_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        email VARCHAR(100),
        amount_ml INT DEFAULT 250,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    },
    {
      name: 'daily_history',
      sql: `CREATE TABLE IF NOT EXISTS daily_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        email VARCHAR(100),
        record_date DATE,
        total_steps INT DEFAULT 0,
        total_calories INT DEFAULT 0,
        total_distance DOUBLE DEFAULT 0,
        total_duration INT DEFAULT 0,
        total_water_ml INT DEFAULT 0,
        UNIQUE KEY unique_date_user (email, record_date),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    }
  ];

  tables.forEach((table) => {
    db.query(table.sql, (err) => {
      if (err) {
        console.error('Error creating', table.name, 'table:', err.message);
      } else {
        console.log(table.name, 'table ready.');
      }
    });
  });
}

// ============ HELPER ============
function isBcryptHash(str) {
  return typeof str === 'string' && str.startsWith('$2');
}

// ============ TEST ENDPOINTS ============
app.get('/test-env', (req, res) => {
  res.json({
    status: 'ok',
    database_url: process.env.DATABASE_URL ? 'SET' : 'NOT SET',
    port: process.env.PORT || 'NOT SET'
  });
});

// ============ API ROUTES ============

app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Nama, email, dan password wajib diisi.' });
  }

  db.query('SELECT id FROM users WHERE email = ?', [email], (err, results) => {
    if (err) {
      console.error('Register error:', err);
      return res.status(500).json({ error: err.message });
    }
    if (results.length > 0) {
      return res.status(409).json({ message: 'Email sudah terdaftar.' });
    }

    const hashedPassword = bcrypt.hashSync(password, SALT_ROUNDS);
    db.query(
      'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [name, email, hashedPassword, 'user'],
      (err, result) => {
        if (err) {
          console.error('Register insert error:', err);
          return res.status(500).json({ error: err.message });
        }
        res.status(201).json({
          message: 'User registered successfully!',
          user: { name, email, role: 'user' }
        });
      }
    );
  });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'Email dan password wajib diisi.' });
  }

  db.query('SELECT * FROM users WHERE email = ?', [email], (err, results) => {
    if (err) {
      console.error('Login error:', err);
      return res.status(500).json({ error: err.message });
    }
    if (results.length === 0) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

    const user = results[0];
    const storedPassword = user.password;
    let isPasswordValid = false;

    if (isBcryptHash(storedPassword)) {
      isPasswordValid = bcrypt.compareSync(password, storedPassword);
    } else {
      isPasswordValid = (password === storedPassword);
      if (isPasswordValid) {
        const newHash = bcrypt.hashSync(password, SALT_ROUNDS);
        db.query('UPDATE users SET password = ? WHERE id = ?', [newHash, user.id]);
      }
    }

    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

    res.status(200).json({
      message: 'Login successful',
      name: user.name,
      email: user.email,
      role: user.role || 'user'
    });
  });
});

app.get('/api/auth/users', (req, res) => {
  db.query('SELECT id, name, email, role, steps, gender, birthday, weight, height FROM users', (err, results) => {
    if (err) {
      console.error('Get users error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.status(200).json(results);
  });
});

app.delete('/api/auth/users/:id', (req, res) => {
  db.query('DELETE FROM users WHERE id = ?', [req.params.id], (err, result) => {
    if (err) {
      console.error('Delete user error:', err);
      return res.status(500).json({ error: err.message });
    }
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.status(200).json({ message: 'User deleted successfully!' });
  });
});

app.put('/api/auth/users/:email', (req, res) => {
  const { name, steps, gender, birthday, weight, height } = req.body;
  const email = req.params.email;

  db.query(
    'UPDATE users SET name = ?, steps = ?, gender = ?, birthday = ?, weight = ?, height = ? WHERE email = ?',
    [name || null, steps || 0, gender || null, birthday || null, weight || null, height || null, email],
    (err, result) => {
      if (err) {
        console.error('Update user error:', err);
        return res.status(500).json({ error: err.message });
      }
      if (result.affectedRows === 0) {
        return res.status(404).json({ message: 'User not found' });
      }
      res.status(200).json({ message: 'User updated successfully!' });
    }
  );
});

app.get('/api/auth/users/email/:email', (req, res) => {
  const email = req.params.email;
  db.query(
    `SELECT u.id, u.name, u.email, u.role, u.gender, u.birthday, u.weight, u.height, u.steps,
    COALESCE((SELECT SUM(a.calories) FROM activities a WHERE a.email = u.email), 0) AS calories,
    COALESCE((SELECT SUM(a.distance) FROM activities a WHERE a.email = u.email), 0) AS distance
    FROM users u WHERE u.email = ?`,
    [email],
    (err, results) => {
      if (err) {
        console.error('Get user error:', err);
        return res.status(500).json({ error: err.message });
      }
      if (results.length > 0) {
        res.status(200).json(results[0]);
      } else {
        res.status(404).json({ message: 'User not found' });
      }
    }
  );
});

app.post('/api/auth/activities', (req, res) => {
  const { email, activity_type, duration, distance, calories, steps, route_data } = req.body;

  if (!email) {
    return res.status(400).json({ message: 'Email wajib diisi.' });
  }

  db.query('SELECT id FROM users WHERE email = ?', [email], (err, results) => {
    if (err) {
      console.error('Get user for activity error:', err);
      return res.status(500).json({ error: err.message });
    }
    if (results.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    const userId = results[0].id;
    db.query(
      `INSERT INTO activities (user_id, email, activity_type, duration, distance, calories, steps, route_data) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, email, activity_type, duration, distance, calories, steps, route_data ? JSON.stringify(route_data) : null],
      (err, result) => {
        if (err) {
          console.error('Save activity error:', err);
          return res.status(500).json({ error: err.message });
        }

        if (steps && steps > 0) {
          db.query('UPDATE users SET steps = steps + ? WHERE email = ?', [steps, email]);
        }

        const today = new Date().toISOString().slice(0, 10);
        db.query(
          `INSERT INTO daily_history (user_id, email, record_date, total_steps, total_calories, total_distance, total_duration)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE 
           total_steps = total_steps + VALUES(total_steps),
           total_calories = total_calories + VALUES(total_calories),
           total_distance = total_distance + VALUES(total_distance),
           total_duration = total_duration + VALUES(total_duration)`,
          [userId, email, today, steps || 0, calories || 0, distance || 0, duration || 0],
          () => {}
        );

        res.status(201).json({
          message: 'Activity saved successfully!',
          id: result.insertId
        });
      }
    );
  });
});

app.get('/api/auth/activities/:email', (req, res) => {
  db.query(
    `SELECT id, activity_type, duration, distance, calories, steps, created_at 
     FROM activities WHERE email = ? ORDER BY created_at DESC LIMIT 30`,
    [req.params.email],
    (err, results) => {
      if (err) {
        console.error('Get activities error:', err);
        return res.status(500).json({ error: err.message });
      }
      res.status(200).json(results);
    }
  );
});

app.post('/api/auth/water-logs', (req, res) => {
  const { email, amount_ml } = req.body;
  if (!email) {
    return res.status(400).json({ message: 'Email wajib diisi.' });
  }

  db.query('SELECT id FROM users WHERE email = ?', [email], (err, results) => {
    if (err) {
      console.error('Get user for water error:', err);
      return res.status(500).json({ error: err.message });
    }
    if (results.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    const userId = results[0].id;
    const ml = amount_ml || 250;
    db.query(
      'INSERT INTO water_logs (user_id, email, amount_ml) VALUES (?, ?, ?)',
      [userId, email, ml],
      (err, result) => {
        if (err) {
          console.error('Save water error:', err);
          return res.status(500).json({ error: err.message });
        }

        const today = new Date().toISOString().slice(0, 10);
        db.query(
          `INSERT INTO daily_history (user_id, email, record_date, total_water_ml)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE total_water_ml = total_water_ml + VALUES(total_water_ml)`,
          [userId, email, today, ml],
          () => {}
        );

        res.status(201).json({
          message: 'Water log saved!',
          id: result.insertId,
          amount_ml: ml
        });
      }
    );
  });
});

app.get('/api/auth/water-logs/:email', (req, res) => {
  db.query(
    'SELECT id, amount_ml, created_at FROM water_logs WHERE email = ? ORDER BY created_at DESC LIMIT 50',
    [req.params.email],
    (err, results) => {
      if (err) {
        console.error('Get water logs error:', err);
        return res.status(500).json({ error: err.message });
      }
      const today = new Date().toISOString().slice(0, 10);
      const totalToday = results
        .filter(r => r.created_at && r.created_at.toISOString().slice(0, 10) === today)
        .reduce((sum, r) => sum + (r.amount_ml || 0), 0);
      res.status(200).json({ logs: results, total_today_ml: totalToday });
    }
  );
});

app.get('/api/auth/daily-history/:email', (req, res) => {
  db.query(
    `SELECT id, record_date, total_steps, total_calories, total_distance, total_duration, total_water_ml
     FROM daily_history WHERE email = ? ORDER BY record_date DESC LIMIT 365`,
    [req.params.email],
    (err, results) => {
      if (err) {
        console.error('Get daily history error:', err);
        return res.status(500).json({ error: err.message });
      }
      res.status(200).json(results);
    }
  );
});

app.put('/api/auth/change-password', (req, res) => {
  const { email, currentPassword, newPassword } = req.body;

  if (!email || !currentPassword || !newPassword) {
    return res.status(400).json({ message: 'Email, current password, and new password are required.' });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ message: 'New password must be at least 6 characters.' });
  }

  db.query('SELECT * FROM users WHERE email = ?', [email], (err, results) => {
    if (err) {
      console.error('Change password error:', err);
      return res.status(500).json({ error: err.message });
    }

    if (results.length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const user = results[0];
    const storedPassword = user.password;
    let isPasswordValid = false;

    if (storedPassword.startsWith('$2')) {
      isPasswordValid = bcrypt.compareSync(currentPassword, storedPassword);
    } else {
      isPasswordValid = (currentPassword === storedPassword);
    }

    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Current password is incorrect.' });
    }

    const hashedNewPassword = bcrypt.hashSync(newPassword, SALT_ROUNDS);
    db.query('UPDATE users SET password = ? WHERE email = ?', [hashedNewPassword, email], (err) => {
      if (err) {
        console.error('Update password error:', err);
        return res.status(500).json({ error: err.message });
      }
      res.status(200).json({ message: 'Password changed successfully.' });
    });
  });
});

app.get('/', (req, res) => {
  res.json({
    status: 'OK',
    message: 'API HealTrack Running',
    timestamp: new Date().toISOString()
  });
});

app.get('/health/db', (req, res) => {
  db.query('SELECT 1 + 1 AS result', (err, results) => {
    if (err) {
      return res.status(500).json({ status: 'error', message: err.message });
    }
    res.json({ status: 'ok', message: 'Database connected', result: results[0].result });
  });
});

// ============ START SERVER ============
app.listen(PORT, () => {
  console.log('Server running on port', PORT);
  console.log('Health check: /');
  console.log('DB test: /health/db');
  console.log('Env test: /test-env');
});