const mysql = require('mysql2');

const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'healtrack'
});

db.connect(function(err) {
  if (err) { console.error('Connection error:', err); return; }
  console.log('Connected. Syncing activities...');

  var syncAct = 'INSERT INTO daily_history (user_id, email, record_date, total_steps, total_calories, total_distance, total_duration) SELECT user_id, email, DATE(created_at), SUM(steps), SUM(calories), SUM(distance), SUM(duration) FROM activities GROUP BY user_id, email, DATE(created_at) ON DUPLICATE KEY UPDATE total_steps = VALUES(total_steps), total_calories = VALUES(total_calories), total_distance = VALUES(total_distance), total_duration = VALUES(total_duration)';

  db.query(syncAct, function(err) {
    if (err) { console.error('Error activities:', err.message); }
    else { console.log('Activities synced!'); }

    var syncWater = 'INSERT INTO daily_history (user_id, email, record_date, total_water_ml) SELECT user_id, email, DATE(created_at), SUM(amount_ml) FROM water_logs GROUP BY user_id, email, DATE(created_at) ON DUPLICATE KEY UPDATE total_water_ml = VALUES(total_water_ml)';

    db.query(syncWater, function(err2) {
      if (err2) { console.error('Error water:', err2.message); }
      else { console.log('Water logs synced!'); }

      db.query('SELECT COUNT(*) as total FROM daily_history', function(err3, rows) {
        console.log('Total rows in daily_history:', rows ? rows[0].total : 0);
        db.end();
      });
    });
  });
});
