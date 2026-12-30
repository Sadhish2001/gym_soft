const express = require('express');
const router = express.Router();
const memberController = require('../controllers/memberController');
const { authMiddleware, requireRole } = require('../middleware/authMiddleware');

// Staff-only access (Admin/Owner and Manager only)
router.use(authMiddleware, requireRole('owner', 'manager'));

// Get stats & next auto-generated biometric ID
router.get('/stats', memberController.getDashboardStats);
router.get('/next-biometric-id', memberController.getNextBiometricIdPreview);

// Members Directory base queries
router.get('/', memberController.getMembers);
router.get('/:id', memberController.getMemberById);

// Staff modifications
router.post('/', memberController.createMember);
router.put('/:id', memberController.updateMember);

// Owner-only deletions
router.delete('/:id', requireRole('owner'), memberController.deleteMember);

// Manual check-ins & check-outs
router.post('/:id/checkin', memberController.checkInMember);
router.post('/:id/checkout', memberController.checkOutMember);
router.get('/:id/checkins', memberController.getMemberCheckins);

module.exports = router;
