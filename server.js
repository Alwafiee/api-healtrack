const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bcrypt = require('bcryptjs');

const app = express();
const SALT_ROUNDS = 10;
const PORT = process.env.PORT || 3000;

app.use(cors({
  origin: '*', // Allow all origins for production
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

// ============ KONEKSI DATABASE ============
// Gunakan environment variable untuk production
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'healtrack',
  port: process.env.DB_PORT || 3306,
  // Tambahkan untuk production
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};

// Untuk Railway, biasanya menggunakan DATABASE_URL
// Format: mysql://user:password@host:port/database
let db;
if (process.env.DATABASE_URL) {
  // Jika menggunakan DATABASE_URL dari Railway
  db = mysql.createPool(process.env.DATABASE_URL);
} else {
  db = mysql.createPool(dbConfig);
}

// Test koneksi pool
db.getConnection((err, connection) => {
  if (err) {
    console.error('Database connection error:', err);
    // Jangan exit, biarkan server tetap jalan tapi log error
  } else {
    console.log('MySQL Connected to database:', dbConfig.database || 'healtrack');
    connection.release();
    createTables();
  }
});

// ============ FUNGSI CREATE TABLES ============
function createTables() {
  // Create users table
  const createUsersTable = `
    CREATE TABLE IF NOT EXISTS users (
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
    )
  `;
  db.query(createUsersTable, (err) => {
    if (err) {
      console.error('Error creating users table:', err.message);
    } else {
      console.log('Users table ready.');
    }
  });

  // Create activities table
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

  // Create water_logs table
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

  // Create daily_history table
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

// ============ HELPER FUNCTIONS ============
function isBcryptHash(str) {
  return typeof str === 'string' && str.startsWith('$2');
}

// ============ API ROUTES ============

// 1. REGISTER USER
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
    const query = 'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)';

    db.query(query, [name, email, hashedPassword, 'user'], (err, result) => {
      if (err) {
        console.error('Register insert error:', err);
        return res.status(500).json({ error: err.message });
      }
      res.status(201).json({
        message: 'User registered successfully!',
        user: { name, email, role: 'user' }
      });
    });
  });
});

// 2. LOGIN USER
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
    let needsMigration = false;

    if (isBcryptHash(storedPassword)) {
      isPasswordValid = bcrypt.compareSync(password, storedPassword);
    } else {
      isPasswordValid = (password === storedPassword);
      if (isPasswordValid) {
        needsMigration = true;
      }
    }

    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

    if (needsMigration) {
      const newHash = bcrypt.hashSync(password, SALT_ROUNDS);
      db.query('UPDATE users SET password = ? WHERE id = ?', [newHash, user.id], (migrErr) => {
        if (migrErr) {
          console.error('Password migration failed:', migrErr.message);
        } else {
          console.log(`Password migrated for user: ${user.email}`);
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
    if (err) {
      console.error('Get users error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.status(200).json(results);
  });
});

// 4. DELETE USER
app.delete('/api/auth/users/:id', (req, res) => {
  const userId = req.params.id;
  const query = 'DELETE FROM users WHERE id = ?';

  db.query(query, [userId], (err, result) => {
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

// 5. UPDATE USER
app.put('/api/auth/users/:email', (req, res) => {
  const email = req.params.email;
  const { name, steps, gender, birthday, weight, height } = req.body;

  const query = 'UPDATE users SET name = ?, steps = ?, gender = ?, birthday = ?, weight = ?, height = ? WHERE email = ?';
  const values = [
    name || null,
    steps || 0,
    gender || null,
    birthday || null,
    weight || null,
    height || null,
    email
  ];

  db.query(query, values, (err, result) => {
    if (err) {
      console.error('Update user error:', err);
      return res.status(500).json({ error: err.message });
    }
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.status(200).json({ message: 'User updated successfully!' });
  });
});

// 6. GET SINGLE USER BY EMAIL
app.get('/api/auth/users/email/:email', (req, res) => {
  const email = req.params.email;
  const query = `
    SELECT 
      u.id, u.name, u.email, u.role, u.gender, u.birthday, u.weight, u.height,
      u.steps,
      COALESCE((SELECT SUM(a.calories) FROM activities a WHERE a.email = u.email), 0) AS calories,
      COALESCE((SELECT SUM(a.distance) FROM activities a WHERE a.email = u.email), 0) AS distance,
      COALESCE((SELECT SUM(a.duration) FROM activities a WHERE a.email = u.email), 0) AS duration
    FROM users u
    WHERE u.email = ?
  `;
  db.query(query, [email], (err, results) => {
    if (err) {
      console.error('Get user error:', err);
      return res.status(500).json({ error: err.message });
    }
    if (results.length > 0) {
      res.status(200).json(results[0]);
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  });
});

// 7. SAVE ACTIVITY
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
    const routeJson = route_data ? JSON.stringify(route_data) : null;
    const query = `
      INSERT INTO activities (user_id, email, activity_type, duration, distance, calories, steps, route_data) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(query, [userId, email, activity_type, duration, distance, calories, steps, routeJson], (err, result) => {
      if (err) {
        console.error('Save activity error:', err);
        return res.status(500).json({ error: err.message });
      }

      // Update steps
      if (steps && steps > 0) {
        db.query('UPDATE users SET steps = steps + ? WHERE email = ?', [steps, email], () => { });
      }

      // Update daily_history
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

      res.status(201).json({
        message: 'Activity saved successfully!',
        id: result.insertId
      });
    });
  });
});

// 8. GET USER ACTIVITIES
app.get('/api/auth/activities/:email', (req, res) => {
  const email = req.params.email;
  const query = `
    SELECT id, activity_type, duration, distance, calories, steps, created_at 
    FROM activities 
    WHERE email = ? 
    ORDER BY created_at DESC 
    LIMIT 30
  `;

  db.query(query, [email], (err, results) => {
    if (err) {
      console.error('Get activities error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.status(200).json(results);
  });
});

// 9. SAVE WATER LOG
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
        const upsertQuery = `
          INSERT INTO daily_history (user_id, email, record_date, total_water_ml)
          VALUES (?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
          total_water_ml = total_water_ml + VALUES(total_water_ml)
        `;
        db.query(upsertQuery, [userId, email, today, ml], (upsertErr) => {
          if (upsertErr) console.error('Failed to update daily_history for water:', upsertErr.message);
        });

        res.status(201).json({
          message: 'Water log saved!',
          id: result.insertId,
          amount_ml: ml
        });
      }
    );
  });
});

// 10. GET WATER LOGS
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
    if (err) {
      console.error('Get water logs error:', err);
      return res.status(500).json({ error: err.message });
    }
    const today = new Date().toISOString().slice(0, 10);
    const totalToday = results
      .filter(r => r.created_at && r.created_at.toISOString().slice(0, 10) === today)
      .reduce((sum, r) => sum + (r.amount_ml || 0), 0);
    res.status(200).json({ logs: results, total_today_ml: totalToday });
  });
});

// 11. GET DAILY HISTORY
app.get('/api/auth/daily-history/:email', (req, res) => {
  const email = req.params.email;
  const query = `
    SELECT id, record_date, total_steps, total_calories, total_distance, total_duration, total_water_ml
    FROM daily_history
    WHERE email = ?
    ORDER BY record_date DESC
    LIMIT 365
  `;
  db.query(query, [email], (err, results) => {
    if (err) {
      console.error('Get daily history error:', err);
      return res.status(500).json({ error: err.message });
    }
    res.status(200).json(results);
  });
});

// 12. HEALTH CHECK
app.get('/', (req, res) => {
  res.json({
    status: 'OK',
    message: 'API HealTrack Running on Node.js',
    timestamp: new Date().toISOString()
  });
});

// 13. TEST DATABASE CONNECTION
app.get('/health/db', (req, res) => {
  db.query('SELECT 1', (err, results) => {
    if (err) {
      return res.status(500).json({ status: 'error', message: err.message });
    }
    res.json({ status: 'ok', message: 'Database connected' });
  });
});

// ============ START SERVER ============
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});