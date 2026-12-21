const express = require('express');
const {
  createIssue,
  getIssues,
  getIssue,
  updateIssue,
  deleteIssue,
  checkDuplicate,
  supportIssue,
  withdrawSupport,
  getStats,
  assignTechnician,
  startWork,
  completeWork,
  reopenIssue,
} = require('../controllers/issueController');

const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/stats', protect, getStats);
router.post('/check-duplicate', protect, checkDuplicate);
router.post('/:id/support', protect, supportIssue);
router.delete('/:id/support', protect, withdrawSupport);
router.post('/:id/assign', protect, authorize('admin'), assignTechnician);

// Worker & Lifecycle actions
router.post('/:id/start-work', protect, authorize('technician'), startWork);
router.post('/:id/complete-work', protect, authorize('technician'), completeWork);
router.post('/:id/reopen', protect, reopenIssue);

router.route('/')
  .post(protect, createIssue)
  .get(protect, getIssues);

router.route('/:id')
  .get(protect, getIssue)
  .put(protect, updateIssue)
  .delete(protect, deleteIssue);

module.exports = router;
