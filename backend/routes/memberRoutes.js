const express = require('express');
const router = express.Router();
const memberController = require('../controllers/memberController');
const { authMiddleware, requireRole } = require('../middleware/authMiddleware');

// Get stats (handles both owner/manager global stats and member personal stats)
router.get('/stats', authMiddleware, memberController.getDashboardStats);

// Members Directory base queries
router.get('/', authMiddleware, memberController.getMembers);
router.get('/:id', authMiddleware, memberController.getMemberById);

// Staff-only modifications
router.post('/', authMiddleware, requireRole('owner', 'manager'), memberController.createMember);
router.put('/:id', authMiddleware, requireRole('owner', 'manager'), memberController.updateMember);

// Owner-only deletions
router.delete('/:id', authMiddleware, requireRole('owner'), memberController.deleteMember);

// Check-ins & Check-outs (accessible by staff for all, members for themselves)
router.post('/:id/checkin', authMiddleware, memberController.checkInMember);
router.post('/:id/checkout', authMiddleware, memberController.checkOutMember);
router.get('/:id/checkins', authMiddleware, memberController.getMemberCheckins);

module.exports = router;
