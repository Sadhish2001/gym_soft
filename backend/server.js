const express = require('express');
const cors = require('cors');
require('dotenv').config();

const initSchema = require('./config/initSchema');
const { startReminderScheduler } = require('./services/reminderScheduler');
const { autoRestoreSession } = require('./services/whatsappSession');
const { startAutoPoll } = require('./services/zkDeviceService');
const { processBiometricPunch } = require('./controllers/biometricController');

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());

// Import Routes
const authRoutes = require('./routes/authRoutes');
const memberRoutes = require('./routes/memberRoutes');
const userRoutes = require('./routes/userRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const whatsappRoutes = require('./routes/whatsappRoutes');
const iclockRoutes = require('./routes/iclockRoutes');

// Mount Routes
app.use('/iclock', iclockRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/users', userRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/whatsapp', whatsappRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    roleSupport: true,
    modules: ['auth', 'members', 'attendance', 'payments', 'whatsapp', 'users'],
    timestamp: new Date()
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: 'Something went wrong on the server!' });
});

// Start Server & verify schema modules
const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', async () => {
  console.log(`🚀 Server is running on port ${PORT}`);
  await initSchema();
  startReminderScheduler();
  autoRestoreSession().catch((err) => console.error('WhatsApp auto-restore error:', err.message));
  startAutoPoll(processBiometricPunch);
});
