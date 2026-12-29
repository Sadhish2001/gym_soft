const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const biometricController = require('../controllers/biometricController');
const { authMiddleware, requireRole } = require('../middleware/authMiddleware');

// Public hardware webhook endpoint (secured by device API key, NOT staff JWT)
router.post('/biometric/punch', biometricController.receiveBiometricPunch);

// All remaining attendance endpoints are restricted to Owner and Manager
router.use(authMiddleware, requireRole('owner', 'manager'));

router.get('/summary', attendanceController.getAttendanceSummary);
router.get('/active', attendanceController.getCurrentlyInside);
router.get('/logs', attendanceController.getAttendanceLogs);
router.get('/report', attendanceController.getAttendanceReport);
router.get('/export', attendanceController.exportAttendanceCsv);

router.post('/check-in', attendanceController.quickCheckIn);
router.post('/check-out', attendanceController.quickCheckOut);
router.post('/bulk-checkout', attendanceController.bulkCheckOutAll);

// Biometric management & CSV import (Staff)
router.get('/biometric/devices', biometricController.getBiometricDevices);
router.post('/biometric/devices', requireRole('owner'), biometricController.createBiometricDevice);
router.post('/biometric/devices/:id/regenerate-key', requireRole('owner'), biometricController.regenerateDeviceKey);
router.delete('/biometric/devices/:id', requireRole('owner'), biometricController.deleteBiometricDevice);

router.get('/biometric/logs', biometricController.getBiometricLogs);
router.get('/biometric/commands', biometricController.getBiometricCommands);
router.post('/biometric/push-member/:memberId', biometricController.pushMemberToDevice);
router.post('/biometric/simulate', biometricController.simulateBiometricPunch);
router.post('/biometric/import', biometricController.importBiometricLogs);

module.exports = router;
