const express = require('express');
const { getPortalConfig, updatePortalConfig } = require('../controllers/portalController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/', getPortalConfig);
router.put('/', protect, authorize('admin'), updatePortalConfig);

module.exports = router;
