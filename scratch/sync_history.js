const mysql = require('mysql2');
require('dotenv').config();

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
    console.error('Connection error:', err);
    process.exit(1);
  }
  console.log('Connected to database.');
  console.log('Syncing daily_history from activities and water_logs...');

  // Sync dari activities
  var syncAct = `
    INSERT INTO daily_history (user_id, email, record_date, total_steps, total_calories, total_distance, total_duration) 
    SELECT user_id, email, DATE(created_at), SUM(steps), SUM(calories), SUM(distance), SUM(duration) 
    FROM activities 
    GROUP BY user_id, email, DATE(created_at) 
    ON DUPLICATE KEY UPDATE 
      total_steps = VALUES(total_steps), 
      total_calories = VALUES(total_calories), 
      total_distance = VALUES(total_distance), 
      total_duration = VALUES(total_duration)
  `;

  db.query(syncAct, function (err) {
    if (err) {
      console.error('Error syncing activities:', err.message);
    } else {
      console.log('Activities synced successfully.');
    }

    // Sync dari water_logs
    var syncWater = `
      INSERT INTO daily_history (user_id, email, record_date, total_water_ml) 
      SELECT user_id, email, DATE(created_at), SUM(amount_ml) 
      FROM water_logs 
      GROUP BY user_id, email, DATE(created_at) 
      ON DUPLICATE KEY UPDATE 
        total_water_ml = VALUES(total_water_ml)
    `;

    db.query(syncWater, function (err2) {
      if (err2) {
        console.error('Error syncing water logs:', err2.message);
      } else {
        console.log('Water logs synced successfully.');
      }

      // Tampilkan total rows
      db.query('SELECT COUNT(*) as total FROM daily_history', function (err3, rows) {
        if (err3) {
          console.error('Error counting rows:', err3.message);
        } else {
          console.log('Total rows in daily_history:', rows ? rows[0].total : 0);
        }
        db.end();
        console.log('Sync completed.');
      });
    });
  });
});