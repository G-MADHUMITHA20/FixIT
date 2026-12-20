const PortalConfig = require('../models/PortalConfig');
const portalDefaults = require('../config/portalDefaults');
const eventService = require('../services/eventService');

const EDITABLE_FIELDS = [
  'portalName',
  'portalSubtitle',
  'portalTagline',
  'organizationName',
  'supportEmail',
  'supportPhone',
  'adminPortalTitle',
  'adminPortalDescription',
  'staffPortalTitle',
  'staffPortalDescription',
  'technicianPortalTitle',
  'technicianPortalDescription',
];

// @desc    Get persisted portal configuration
// @route   GET /api/portal-config
// @access  Public
exports.getPortalConfig = async (req, res) => {
  try {
    let config = await PortalConfig.findOne({ key: 'default' });
    if (!config) {
      config = await PortalConfig.create({
        key: 'default',
        ...portalDefaults,
        lastEditedSource: 'seed',
      });
    }
    res.status(200).json({
      success: true,
      data: config,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update portal configuration and persist to MongoDB
// @route   PUT /api/portal-config
// @access  Private/Admin
exports.updatePortalConfig = async (req, res) => {
  try {
    let config = await PortalConfig.findOne({ key: 'default' });
    if (!config) {
      config = new PortalConfig({ key: 'default', ...portalDefaults });
    }

    for (const field of EDITABLE_FIELDS) {
      if (req.body[field] !== undefined) {
        const val = String(req.body[field]).trim();
        if ((field === 'portalName' || field === 'organizationName') && !val) {
          return res.status(400).json({
            success: false,
            message: `${field === 'portalName' ? 'Portal Name' : 'Organization Name'} cannot be empty`,
          });
        }
        config[field] = val;
      }
    }

    if (config.supportEmail && !/^\S+@\S+\.\S+$/.test(config.supportEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid support email address',
      });
    }

    config.lastEditedSource = 'ui';
    config.updatedBy = req.user._id || req.user.id;
    await config.save();

    eventService.broadcast('portal_config_updated', {
      source: 'ui',
      updatedBy: config.updatedBy,
    });

    res.status(200).json({
      success: true,
      message: 'Portal configuration saved to MongoDB',
      data: config,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
