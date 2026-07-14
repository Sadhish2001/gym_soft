const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'gym_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Test connection
pool.getConnection()
  .then(conn => {
    console.log('✅ Connected to MySQL Database successfully.');
    conn.release();
  })
  .catch(err => {
    console.error('❌ Database connection failed!');
    console.error('Please verify that:');
    console.error('1. Your MySQL server is running.');
    console.error('2. You have created the database (or run schema.sql).');
    console.error('3. The credentials in backend/.env match your MySQL setup.');
    console.error('Error Details:', err.message);
  });

module.exports = pool;
