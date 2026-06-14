const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bcrypt = require('bcryptjs');

const app = express();
const SALT_ROUNDS = 10;

app.use(cors());
app.use(express.json());

// Sambungan database MySQL
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'healtrack'
});

db.connect((err) => {
  if (err) {
    console.error('Database connection error:', err);
  } else {
    console.log('MySQL Connected to database "healtrack"');

    // Auto-create activities table if it doesn't exist
    const createActivitiesTable = `
      CREATE TABLE IF NOT EXISTS activities (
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
      )
    `;
    db.query(createActivitiesTable, (err) => {
      if (err) {
        console.error('Error creating activities table:', err.message);
      } else {
        console.log('Activities table ready.');
      }
    });

    // Auto-create water_logs table
    const createWaterLogsTable = `
      CREATE TABLE IF NOT EXISTS water_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT,
        email VARCHAR(100),
        amount_ml INT DEFAULT 250,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `;
    db.query(createWaterLogsTable, (err) => {
      if (err) {
        console.error('Error creating water_logs table:', err.message);
      } else {
        console.log('Water_logs table ready.');
      }
    });

    // Auto-create daily_history table
    const createDailyHistoryTable = `
      CREATE TABLE IF NOT EXISTS daily_history (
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
      )
    `;
    db.query(createDailyHistoryTable, (err) => {
      if (err) {
        console.error('Error creating daily_history table:', err.message);
      } else {
        console.log('Daily_history table ready.');
      }
    });
  }
});

// Helper: check if a string is already a bcrypt hash
function isBcryptHash(str) {
  return typeof str === 'string' && str.startsWith('$2');
}

// --- API AUTHENTICATION ROUTES ---

// 1. REGISTER USER (Password dienkripsi dengan Bcrypt)
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Nama, email, dan password wajib diisi.' });
  }

  // Cek duplikat email
  db.query('SELECT id FROM users WHERE email = ?', [email], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (results.length > 0) {
      return res.status(409).json({ message: 'Email sudah terdaftar.' });
    }

    // Hash password dengan Bcrypt sebelum disimpan
    const hashedPassword = bcrypt.hashSync(password, SALT_ROUNDS);
    const query = 'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)';

    db.query(query, [name, email, hashedPassword, 'user'], (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      res.status(200).json({ message: 'User registered successfully!' });
    });
  });
});

// 2. LOGIN USER (Mendukung Bcrypt baru & plain-text lama, lalu auto-migrate)
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  // Ambil semua data user termasuk password hash
  db.query('SELECT * FROM users WHERE email = ?', [email], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (results.length === 0) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

    const user = results[0];
    const storedPassword = user.password;
    let isPasswordValid = false;
    let needsMigration = false;

    if (isBcryptHash(storedPassword)) {
      // Password sudah dalam format Bcrypt — verifikasi dengan compareSync
      isPasswordValid = bcrypt.compareSync(password, storedPassword);
    } else {
      // Password masih plain-text (akun lama) — bandingkan langsung
      isPasswordValid = (password === storedPassword);
      if (isPasswordValid) {
        needsMigration = true; // Tandai untuk di-upgrade ke Bcrypt
      }
    }

    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

    // Auto-migrate: upgrade password lama ke Bcrypt tanpa mengganggu login
    if (needsMigration) {
      const newHash = bcrypt.hashSync(password, SALT_ROUNDS);
      db.query('UPDATE users SET password = ? WHERE id = ?', [newHash, user.id], (migrErr) => {
        if (migrErr) {
          console.error('Password migration failed for user:', user.email, migrErr.message);
        } else {
          console.log(`Password migrated to Bcrypt for user: ${user.email}`);
        }
      });
    }

    res.status(200).json({
      message: 'Login successful',
      name: user.name,
      email: user.email,
      role: user.role || 'user'
    });
  });
});

// 3. GET ALL USERS
app.get('/api/auth/users', (req, res) => {
  const query = 'SELECT id, name, email, role, steps, gender, birthday, weight, height FROM users';

  db.query(query, (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.status(200).json(results);
  });
});

// 4. DELETE USER
app.delete('/api/auth/users/:id', (req, res) => {
  const userId = req.params.id;
  const query = 'DELETE FROM users WHERE id = ?';

  db.query(query, [userId], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    res.status(200).json({ message: 'User deleted successfully!' });
  });
});

// 5. UPDATE USER
app.put('/api/auth/users/:email', (req, res) => {
  const email = req.params.email;
  const { steps, gender, birthday, weight, height } = req.body;
  const query = 'UPDATE users SET steps = ?, gender = ?, birthday = ?, weight = ?, height = ? WHERE email = ?';

  db.query(query, [steps, gender, birthday, weight, height, email], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    res.status(200).json({ message: 'User updated successfully!' });
  });
});

// 6. GET SINGLE USER BY EMAIL
app.get('/api/auth/users/email/:email', (req, res) => {
  const email = req.params.email;
  const query = `
    SELECT 
      u.id, u.name, u.email, u.role, u.gender, u.birthday, u.weight, u.height,
      (COALESCE(u.steps, 0) + COALESCE((SELECT SUM(a.steps) FROM activities a WHERE a.email = u.email), 0)) AS steps,
      COALESCE((SELECT SUM(a.calories) FROM activities a WHERE a.email = u.email), 0) AS calories,
      COALESCE((SELECT SUM(a.distance) FROM activities a WHERE a.email = u.email), 0) AS distance
    FROM users u
    WHERE u.email = ?
  `;
  db.query(query, [email], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (results.length > 0) {
      res.status(200).json(results[0]);
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  });
});

// --- ACTIVITY TRACKING ROUTES ---

// 7. SAVE ACTIVITY SESSION (+ Kalkulasi Heart Points otomatis)
app.post('/api/auth/activities', (req, res) => {
  const { email, activity_type, duration, distance, calories, steps, route_data } = req.body;

  // First get user_id from email
  db.query('SELECT id FROM users WHERE email = ?', [email], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (results.length === 0) return res.status(404).json({ message: 'User not found' });

    const userId = results[0].id;
    const query = 'INSERT INTO activities (user_id, email, activity_type, duration, distance, calories, steps, route_data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
    const routeJson = route_data ? JSON.stringify(route_data) : null;

    db.query(query, [userId, email, activity_type, duration, distance, calories, steps, routeJson], (err, result) => {
      if (err) return res.status(500).json({ error: err.message });

      // Update total steps on user profile
      const stepsToAdd = steps || 0;
      db.query('UPDATE users SET steps = steps + ? WHERE email = ?', [stepsToAdd, email], () => {});

      // Auto-update daily_history
      const today = new Date().toISOString().slice(0, 10);
      const upsertQuery = `
        INSERT INTO daily_history (user_id, email, record_date, total_steps, total_calories, total_distance, total_duration)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE 
        total_steps = total_steps + VALUES(total_steps),
        total_calories = total_calories + VALUES(total_calories),
        total_distance = total_distance + VALUES(total_distance),
        total_duration = total_duration + VALUES(total_duration)
      `;
      db.query(upsertQuery, [userId, email, today, steps || 0, calories || 0, distance || 0, duration || 0], (err) => {
        if (err) console.error('Failed to update daily_history:', err.message);
      });

      res.status(200).json({
        message: 'Activity saved successfully!',
        id: result.insertId
      });
    });
  });
});

// 8. GET USER ACTIVITIES
app.get('/api/auth/activities/:email', (req, res) => {
  const email = req.params.email;
  const query = 'SELECT id, activity_type, duration, distance, calories, steps, created_at FROM activities WHERE email = ? ORDER BY created_at DESC LIMIT 30';

  db.query(query, [email], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.status(200).json(results);
  });
});

// 9. TEST CHECK
app.get('/', (req, res) => {
  res.send('API HealTrack Running on Node.js - Secured with Bcrypt');
});

// ─── WATER LOGS ROUTES ───

// 10. SAVE WATER LOG
app.post('/api/auth/water-logs', (req, res) => {
  const { email, amount_ml } = req.body;
  if (!email) return res.status(400).json({ message: 'Email wajib diisi.' });

  db.query('SELECT id FROM users WHERE email = ?', [email], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (results.length === 0) return res.status(404).json({ message: 'User not found' });

    const userId = results[0].id;
    const ml = amount_ml || 250;
    db.query(
      'INSERT INTO water_logs (user_id, email, amount_ml) VALUES (?, ?, ?)',
      [userId, email, ml],
      (err, result) => {
        if (err) return res.status(500).json({ error: err.message });

        // Auto-update daily_history
        const today = new Date().toISOString().slice(0, 10);
        const upsertQuery = `
          INSERT INTO daily_history (user_id, email, record_date, total_water_ml)
          VALUES (?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
          total_water_ml = total_water_ml + VALUES(total_water_ml)
        `;
        db.query(upsertQuery, [userId, email, today, ml], (upsertErr) => {
          if (upsertErr) console.error('Failed to update daily_history for water:', upsertErr.message);
        });

        res.status(200).json({ message: 'Water log saved!', id: result.insertId, amount_ml: ml });
      }
    );
  });
});

// 11. GET WATER LOGS BY EMAIL (hari ini)
app.get('/api/auth/water-logs/:email', (req, res) => {
  const email = req.params.email;
  const query = `
    SELECT id, amount_ml, created_at
    FROM water_logs
    WHERE email = ?
    ORDER BY created_at DESC
    LIMIT 50
  `;
  db.query(query, [email], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    // Hitung total hari ini
    const today = new Date().toISOString().slice(0, 10);
    const totalToday = results
      .filter(r => r.created_at.toISOString().slice(0, 10) === today)
      .reduce((sum, r) => sum + r.amount_ml, 0);
    res.status(200).json({ logs: results, total_today_ml: totalToday });
  });
});

// ─── DAILY HISTORY ROUTES ───

// 12. GET DAILY HISTORY BY EMAIL
app.get('/api/auth/daily-history/:email', (req, res) => {
  const email = req.params.email;
  const query = `
    SELECT id, record_date, total_steps, total_calories, total_distance, total_duration, total_water_ml
    FROM daily_history
    WHERE email = ?
    ORDER BY record_date ASC
    LIMIT 365
  `;
  db.query(query, [email], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.status(200).json(results);
  });
});

app.listen(3000, () => {
  console.log('Server running on port 3000');
});