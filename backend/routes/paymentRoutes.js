const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { authMiddleware, requireRole } = require('../middleware/authMiddleware');

// Plans read accessible to all authenticated staff
router.get('/plans', authMiddleware, paymentController.getPlans);
// Plans create/update/delete restricted to owner
router.post('/plans', authMiddleware, requireRole('owner'), paymentController.createPlan);
router.put('/plans/:id', authMiddleware, requireRole('owner'), paymentController.updatePlan);
router.delete('/plans/:id', authMiddleware, requireRole('owner'), paymentController.deletePlan);

// Global Admission Fee settings (separate from individual plans)
router.get('/admission-fee', authMiddleware, paymentController.getAdmissionFee);
router.put('/admission-fee', authMiddleware, requireRole('owner'), paymentController.updateAdmissionFee);

// Member can view their own payment records
router.get('/member/:memberId', authMiddleware, paymentController.getMemberPayments);

// Staff-only payment management routes
router.get('/summary', authMiddleware, requireRole('owner', 'manager'), paymentController.getPaymentSummary);
router.get('/dues', authMiddleware, requireRole('owner', 'manager'), paymentController.getMemberDues);
router.get('/export', authMiddleware, requireRole('owner', 'manager'), paymentController.exportPaymentsCsv);
router.get('/:id/receipt.pdf', authMiddleware, requireRole('owner', 'manager'), paymentController.downloadReceiptPdf);
router.get('/', authMiddleware, requireRole('owner', 'manager'), paymentController.getPayments);
router.post('/', authMiddleware, requireRole('owner', 'manager'), paymentController.createPayment);
router.post('/:id/settle', authMiddleware, requireRole('owner', 'manager'), paymentController.settlePayment);
router.put('/:id', authMiddleware, requireRole('owner', 'manager'), paymentController.updatePayment);
router.delete('/:id', authMiddleware, requireRole('owner'), paymentController.deletePayment);

module.exports = router;
