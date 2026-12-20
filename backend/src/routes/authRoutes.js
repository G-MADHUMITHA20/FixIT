const express = require('express');
const { login, getMe, updateProfile } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/register', (req, res) => {
  res.status(403).json({
    success: false,
    message: 'Public registration is disabled. Please contact your campus administrator.',
  });
});
router.post('/login', login);
router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfile);

module.exports = router;
