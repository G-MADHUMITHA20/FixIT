const Notification = require('../models/Notification');
const eventService = require('./eventService');

/**
 * Creates a notification for a specific recipient while preventing duplicate
 * identical notifications from repeated API calls.
 */
async function createUniqueNotification({ recipient, type, title, message, issue = null }) {
  if (!recipient) return null;

  const recentWindow = new Date(Date.now() - 15 * 1000);
  const existing = await Notification.findOne({
    recipient,
    type,
    issue,
    message,
    isRead: false,
    createdAt: { $gte: recentWindow },
  });

  if (existing) {
    return existing;
  }

  const notification = await Notification.create({
    recipient,
    type,
    title,
    message,
    issue,
  });

  eventService.broadcast('notification', {
    id: notification._id,
    recipient: recipient.toString(),
    type,
    issueId: issue ? issue.toString() : null,
  });

  return notification;
}

module.exports = { createUniqueNotification };
