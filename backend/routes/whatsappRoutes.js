const express = require('express');
const router = express.Router();
const whatsappController = require('../controllers/whatsappController');
const { authMiddleware, requireRole } = require('../middleware/authMiddleware');

// All WhatsApp endpoints are restricted to Owner and Manager
router.use(authMiddleware, requireRole('owner', 'manager'));

router.get('/session/status', whatsappController.getSessionStatus);
router.post('/session/connect', whatsappController.connectSession);
router.post('/session/pair-code', whatsappController.requestPairCode);
router.post('/session/disconnect', requireRole('owner'), whatsappController.disconnectSession);

router.get('/settings', whatsappController.getWhatsAppSettings);
router.put('/settings', requireRole('owner'), whatsappController.updateWhatsAppSettings);

router.get('/expiring', whatsappController.getExpiringMembersForReminder);
router.get('/logs', whatsappController.getWhatsAppLogs);

router.post('/reminders/run', whatsappController.runRemindersNow);
router.post('/reminders/send/:memberId', whatsappController.sendSingleExpiryReminder);
router.post('/receipt/send/:paymentId', whatsappController.sendPaymentReceipt);
router.post('/test', requireRole('owner'), whatsappController.sendTestMessage);

module.exports = router;
