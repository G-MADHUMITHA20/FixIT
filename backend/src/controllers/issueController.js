const mongoose = require('mongoose');
const MaintenanceIssue = require('../models/MaintenanceIssue');
const IssueUpdate = require('../models/IssueUpdate');
const Notification = require('../models/Notification');
const SupportingReport = require('../models/SupportingReport');
const User = require('../models/User');
const duplicateDetection = require('../utils/duplicateDetection');
const { findDuplicate } = duplicateDetection;
const {
  findFallbackMatch,
  findResolvedReference,
  buildLocationFilter,
  ACTIVE_STATUSES,
} = require('../services/duplicateDetectionService');
const { evaluateSLA, evaluateSingleSLA } = require('../utils/slaService');
const { classifyComplaint } = require('../services/aiService');
const { assignBestWorker, releaseWorkerAssignment } = require('../services/assignmentService');
const { getComplaintStats } = require('../services/complaintStatsService');
const { createUniqueNotification } = require('../services/notificationService');
const eventService = require('../services/eventService');

/**
 * Strip reporter-identifying fields from an issue object for non-admin users.
 */
function sanitizeIssueForRole(issueObj, user, { includeOwnReporter = false } = {}) {
  if (!issueObj || user?.role === 'admin') return issueObj;
  const reporterId = issueObj.reportedBy?._id
    ? issueObj.reportedBy._id.toString()
    : issueObj.reportedBy?.toString();
  const isOwn = Boolean(reporterId && user?.id && reporterId === user.id.toString());

  delete issueObj.supportedBy;
  if (!(includeOwnReporter && isOwn)) {
    delete issueObj.reportedBy;
    delete issueObj.reporterType;
  }
  return issueObj;
}

/**
 * Strip reporter identity from timeline updates for non-admin users.
 */
function sanitizeUpdatesForRole(updates, user) {
  if (!Array.isArray(updates)) return updates;
  const isAdmin = user?.role === 'admin';
  return updates.map((u) => {
    const obj = typeof u.toObject === 'function' ? u.toObject() : { ...u };
    if (typeof obj.note === 'string') {
      obj.note = obj.note
        .replace(/,\s*Active Load:\s*\d+(?:\s*\/\s*\d+)?/gi, '')
        .replace(/Active Load:\s*(\d+)\s*\/\s*\d+/gi, 'Active Load: $1');
    }
    if (isAdmin) return obj;

    if (obj.updatedBy && ['student', 'staff'].includes(obj.updatedBy.role)) {
      obj.updatedBy = { name: 'Campus Reporter' };
    }
    if (typeof obj.note === 'string') {
      obj.note = obj.note
        .replace(/^Complaint submitted by .+?(?:\s*\(([^)]+)\))?\.?$/i, (_, cat) =>
          cat ? `Complaint submitted (${cat}).` : 'Complaint submitted.'
        )
        .replace(/^Issue reopened by [^.]+\.?/i, 'Issue reopened.');
    }
    return obj;
  });
}

// @desc    Create new issue with Gemma 4 intelligence & automatic worker assignment
// @route   POST /api/issues
// @access  Private
exports.createIssue = async (req, res) => {
  try {
    req.body.reportedBy = req.user.id;
    req.body.reporterType = req.user.role === 'staff' ? 'staff' : 'student';

    // Rapid double-click guard (within 5 seconds for identical title + location by same user)
    if (!req.body.bypassDuplicateCheck && req.body.title && req.body.location) {
      const fiveSecsAgo = new Date(Date.now() - 5000);
      const recentIdentical = await MaintenanceIssue.findOne({
        reportedBy: req.user.id,
        title: req.body.title,
        location: req.body.location,
        createdAt: { $gte: fiveSecsAgo },
      })
        .populate('assignedTechnician', 'name technicianId specialization')
        .lean();
      if (recentIdentical) {
        const dupSupportCount = await SupportingReport.countDocuments({ masterIssue: recentIdentical._id });
        return res.status(409).json({
          success: false,
          isDuplicate: true,
          message: 'A similar issue has already been reported on campus. Are you also experiencing this problem?',
          existingIssue: {
            id: recentIdentical._id,
            title: recentIdentical.title,
            description: recentIdentical.description,
            category: recentIdentical.category,
            location: recentIdentical.location,
            status: recentIdentical.status,
            supportCount: dupSupportCount,
            affectedUsers: 1 + dupSupportCount,
            assignedTechnician: recentIdentical.assignedTechnician
              ? {
                  name: recentIdentical.assignedTechnician.name,
                  technicianId: recentIdentical.assignedTechnician.technicianId,
                  specialization: recentIdentical.assignedTechnician.specialization,
                }
              : null,
          },
        });
      }
    }

    // 1 & 2. Run AI classification, duplicate detection, and recurring reference check in parallel
    const dupPromise = !req.body.bypassDuplicateCheck
      ? (async () => {
          let duplicate = null;
          let isUncertain = false;
          let decisionData = null;
          try {
            if (typeof duplicateDetection.findDuplicateWithDetails === 'function') {
              const duplicateResult = await duplicateDetection.findDuplicateWithDetails(
                req.body.category,
                req.body.location,
                req.body.title,
                req.body.description
              );
              if (duplicateResult && duplicateResult.isDuplicate && duplicateResult.matchingIssue) {
                duplicate = duplicateResult.matchingIssue;
                decisionData = duplicateResult.decisionData;
              } else if (duplicateResult && duplicateResult.isUncertain && duplicateResult.matchingIssue) {
                duplicate = duplicateResult.matchingIssue;
                isUncertain = true;
                decisionData = duplicateResult.decisionData;
              }
            } else if (typeof findDuplicate === 'function') {
              duplicate = await findDuplicate(
                req.body.category,
                req.body.location,
                req.body.title,
                req.body.description
              );
            }
          } catch (dupErr) {
            console.warn('[Duplicate Detection Fallback]', dupErr.message);
            const locFilter = buildLocationFilter(req.body.location, req.body.category);
            const activeCandidates = await MaintenanceIssue.find({
              ...locFilter,
              status: { $in: ACTIVE_STATUSES },
            })
              .populate('assignedTechnician', 'name technicianId specialization')
              .sort({ createdAt: -1 })
              .limit(5)
              .lean();
            const fb = findFallbackMatch(req.body, activeCandidates);
            if (fb.isDuplicate && fb.matchingIssue) {
              duplicate = fb.matchingIssue;
            }
          }
          return { duplicate, isUncertain, decisionData };
        })()
      : Promise.resolve({ duplicate: null, isUncertain: false, decisionData: null });

    const resolvedRefPromise = findResolvedReference(
      req.body.location,
      req.body.title,
      req.body.description
    ).catch(() => null);

    const [aiResult, dupOutcome, prevResolved] = await Promise.all([
      classifyComplaint(req.body.title, req.body.description, req.body.location),
      dupPromise,
      resolvedRefPromise,
    ]);

    if (dupOutcome.duplicate) {
      let populatedDup = dupOutcome.duplicate;
      if (!populatedDup.assignedTechnician?.name && populatedDup.assignedTechnician) {
        populatedDup =
          (await MaintenanceIssue.findById(populatedDup._id || populatedDup.id)
            .populate('assignedTechnician', 'name technicianId specialization')
            .lean()) || populatedDup;
      }
      const dupId = populatedDup._id || populatedDup.id;
      const dupSupportCount = await SupportingReport.countDocuments({ masterIssue: dupId });
      return res.status(409).json({
        success: false,
        isDuplicate: true,
        isUncertain: dupOutcome.isUncertain,
        message: 'A similar issue has already been reported on campus. Are you also experiencing this problem?',
        decisionData: dupOutcome.decisionData,
        existingIssue: {
          id: dupId,
          title: populatedDup.title,
          description: populatedDup.description,
          category: populatedDup.category,
          location: populatedDup.location,
          status: populatedDup.status,
          supportCount: dupSupportCount,
          affectedUsers: 1 + dupSupportCount,
          assignedTechnician: populatedDup.assignedTechnician
            ? {
                name: populatedDup.assignedTechnician.name,
                technicianId: populatedDup.assignedTechnician.technicianId,
                specialization: populatedDup.assignedTechnician.specialization,
              }
            : null,
        },
      });
    }

    // Apply AI predictions if user didn't explicitly specify, or enhance
    if (!req.body.category || req.body.category === 'Other') {
      req.body.category = aiResult.category;
    }

    if (aiResult.is_dangerous) {
      req.body.priority = 'Critical';
      req.body.isSafetyHazard = true;
      req.body.safetyHazardReason = aiResult.danger_reason;
      req.body.isEscalated = true;
      req.body.escalatedAt = new Date();
    } else if (!req.body.priority) {
      const urgencyMap = { low: 'Low', normal: 'Medium', high: 'High', critical: 'Critical' };
      if (aiResult.urgency && urgencyMap[aiResult.urgency]) {
        req.body.priority = urgencyMap[aiResult.urgency];
      }
    }

    if ((!req.body.location || req.body.location.trim() === '') && aiResult.location_extracted) {
      req.body.location = aiResult.location_extracted;
    }

    req.body.aiClassification = {
      predictedCategory: aiResult.category,
      issueSummary: aiResult.issue_summary,
      urgency: aiResult.urgency,
      locationExtracted: aiResult.location_extracted,
      isDangerous: aiResult.is_dangerous,
      dangerReason: aiResult.danger_reason,
      usedFallback: aiResult.usedFallback,
      classifiedAt: new Date(),
      rawOutput: aiResult.rawOutput,
    };

    req.body.status = 'Pending Assignment';
    req.body.assignmentStatus = 'unassigned';

    const recurringReference = prevResolved
      ? {
          id: prevResolved._id,
          title: prevResolved.title,
          location: prevResolved.location,
          status: prevResolved.status,
        }
      : null;

    // 3. Save Issue in Database
    const issue = await MaintenanceIssue.create(req.body);

    // 4 & 5. Create initial timeline entry, fetch admins, and run auto-assignment in parallel
    const assignPromise = assignBestWorker(issue).catch(async (assignErr) => {
      console.error('Automatic assignment error (complaint preserved):', assignErr.message);
      await MaintenanceIssue.findByIdAndUpdate(issue._id, {
        status: 'Pending Assignment',
        assignmentStatus: 'failed_no_worker',
        assignmentFailureReason: 'Automatic assignment encountered an error; queued for retry.',
      });
      return { assigned: false, reason: 'Pending automatic assignment' };
    });

    const [, admins, assignmentResult] = await Promise.all([
      IssueUpdate.create({
        issueId: issue._id,
        updatedBy: req.user.id,
        note: `Complaint submitted by ${req.user.name} (${issue.category}).`,
      }),
      User.find({ role: 'admin' }).select('_id').lean(),
      assignPromise,
    ]);

    // Notify admins in parallel
    const submittedTime = new Date(issue.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const ticketRef = issue._id.toString().slice(-6).toUpperCase();
    if (issue.isSafetyHazard) {
      await Promise.all(
        admins.map((admin) =>
          createUniqueNotification({
            recipient: admin._id,
            type: 'safety_alert',
            title: 'Critical Safety Escalation',
            message: `Ticket #${ticketRef}: "${issue.title}" reported by ${req.user.name} at ${submittedTime} (${issue.location}). ${issue.safetyHazardReason}`,
            issue: issue._id,
          })
        )
      );
      eventService.broadcast('safety_alert', {
        issueId: issue._id,
        title: issue.title,
        location: issue.location,
        reason: issue.safetyHazardReason,
      });
    } else {
      await Promise.all(
        admins.map((admin) =>
          createUniqueNotification({
            recipient: admin._id,
            type: 'new_complaint',
            title: 'New complaint submitted',
            message: `Ticket #${ticketRef}: "${issue.title}" (${issue.priority} Priority) reported by ${req.user.name} at ${submittedTime}.`,
            issue: issue._id,
          })
        )
      );
    }

    // Refetch the issue with all assignment fields populated
    const populatedIssue = await MaintenanceIssue.findById(issue._id)
      .populate('assignedTechnician', 'name email specialization phone availabilityStatus activeAssignmentsCount completedAssignmentsCount maxAssignments technicianId designation department')
      .populate('reportedBy', 'name email role');

    // Broadcast new issue event via SSE (admin gets full reporter details; others get sanitized payload)
    eventService.broadcast('issue_created', {
      issue: populatedIssue,
      assignment: assignmentResult,
    }, { role: 'admin' });
    const sanitizedSseIssue = sanitizeIssueForRole(populatedIssue.toObject(), { role: 'student' });
    for (const r of ['student', 'staff', 'technician']) {
      eventService.broadcast('issue_created', {
        issue: sanitizedSseIssue,
        assignment: assignmentResult,
      }, { role: r });
    }

    res.status(201).json({
      success: true,
      data: populatedIssue,
      assignment: assignmentResult,
      recurringReference,
    });
  } catch (error) {
    console.error('Error in createIssue:', error);
    const statusCode = error.statusCode || (error.name === 'GemmaAPIError' ? 503 : 400);
    res.status(statusCode).json({
      success: false,
      message: error.message,
      code: error.code || 'BAD_REQUEST',
    });
  }
};

// @desc    Get all issues with role-based filtering and security
// @route   GET /api/issues
// @access  Private
exports.getIssues = async (req, res) => {
  try {
    let queryObj = {};

    // Strict access control:
    // Students and staff can only see their own private issues when ?my=true
    // or issues they explicitly supported in SupportingReport when ?supported=true
    if (req.query.my === 'true') {
      queryObj.reportedBy = req.user.id;
    } else if (req.query.supported === 'true') {
      const supportedMasterIds = await SupportingReport.find({ user: req.user.id }).distinct('masterIssue');
      queryObj._id = { $in: supportedMasterIds };
      queryObj.reportedBy = { $ne: req.user.id };
    } else if (req.user.role === 'student' || req.user.role === 'staff') {
      // Campus-wide visibility: all students and staff see all campus complaints
    }

    // Workers/technicians see issues assigned to them when looking at their tasks
    if (req.user.role === 'technician') {
      if (req.query.campus !== 'true') {
        queryObj.assignedTechnician = req.user.id;
      }
    }

    if (req.query.search) {
      const searchRegex = new RegExp(req.query.search, 'i');
      queryObj.$or = [
        { title: searchRegex },
        { description: searchRegex },
        { location: searchRegex },
        { assignedWorkerName: searchRegex },
      ];
    }

    if (req.query.category && req.query.category !== 'All Categories') {
      queryObj.category = req.query.category;
    }
    if (req.query.status && req.query.status !== 'All Statuses') {
      queryObj.status = req.query.status;
    }
    if (req.query.priority && req.query.priority !== 'All Priorities') {
      queryObj.priority = req.query.priority;
    }
    if (req.query.location && req.query.location !== 'All Locations') {
      queryObj.location = req.query.location;
    }
    if (req.query.unassigned === 'true') {
      queryObj.assignedTechnician = null;
      queryObj.status = { $nin: ['Work Done', 'Resolved', 'Closed'] };
    }

    let query = MaintenanceIssue.find(queryObj).populate(
      'assignedTechnician',
      'name email specialization phone availabilityStatus activeAssignmentsCount completedAssignmentsCount maxAssignments technicianId designation department'
    );

    if (req.query.my === 'true' || req.user.role === 'admin') {
      query = query.populate('reportedBy', 'name email role');
    }

    if (req.query.sort) {
      let sortBy = {};
      if (req.query.sort === 'newest') sortBy = { createdAt: -1 };
      else if (req.query.sort === 'oldest') sortBy = { createdAt: 1 };
      else if (req.query.sort === 'highestPriority') sortBy = { priorityWeight: -1, createdAt: -1 };
      else if (req.query.sort === 'mostAffected') sortBy = { affectedUsers: -1, createdAt: -1 };
      query = query.sort(sortBy);
    } else {
      query = query.sort('-createdAt');
    }

    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 0;
    const startIndex = (page - 1) * limit;

    if (limit > 0) {
      query = query.skip(startIndex).limit(limit);
    }

    let issues = await query;
    issues = await evaluateSLA(issues);

    const issueIds = issues.map((i) => i._id);
    const [supportCountsAgg, mySupportedIds] = await Promise.all([
      SupportingReport.aggregate([
        { $match: { masterIssue: { $in: issueIds } } },
        { $group: { _id: '$masterIssue', count: { $sum: 1 } } },
      ]),
      SupportingReport.find({ user: req.user.id, masterIssue: { $in: issueIds } }).distinct('masterIssue'),
    ]);

    const supportCountMap = new Map(supportCountsAgg.map((r) => [r._id.toString(), r.count]));
    const mySupportedSet = new Set(mySupportedIds.map((id) => id.toString()));

    const enrichedIssues = issues.map((issue) => {
      const obj = typeof issue.toObject === 'function' ? issue.toObject() : { ...issue };
      const idStr = obj._id.toString();
      const reporterId = obj.reportedBy?._id ? obj.reportedBy._id.toString() : obj.reportedBy?.toString();
      const supportCount = supportCountMap.get(idStr) || 0;

      obj.supportCount = supportCount;
      obj.affectedUsers = 1 + supportCount;
      obj.isSupportedByMe = mySupportedSet.has(idStr);
      obj.isReportedByMe = reporterId === req.user.id;

      // Sanitize private fields for non-admins
      return sanitizeIssueForRole(obj, req.user, {
        includeOwnReporter: req.query.my === 'true',
      });
    });

    const total = await MaintenanceIssue.countDocuments(queryObj);

    res.status(200).json({
      success: true,
      count: enrichedIssues.length,
      total,
      page,
      pages: limit > 0 ? Math.ceil(total / limit) : 1,
      data: enrichedIssues,
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// @desc    Get single issue
// @route   GET /api/issues/:id
// @access  Private
exports.getIssue = async (req, res) => {
  try {
    let issue = await MaintenanceIssue.findById(req.params.id)
      .populate('assignedTechnician', 'name email specialization phone availabilityStatus activeAssignmentsCount completedAssignmentsCount maxAssignments technicianId designation department')
      .populate('reportedBy', 'name email role');

    if (!issue) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    const reporterId = issue.reportedBy?._id
      ? issue.reportedBy._id.toString()
      : issue.reportedBy?.toString();
    const isReportedByMe = Boolean(reporterId && reporterId === req.user.id);

    issue = await evaluateSingleSLA(issue);

    const rawUpdates = await IssueUpdate.find({ issueId: issue._id })
      .populate('updatedBy', 'name role specialization')
      .sort('createdAt');
    const updates = sanitizeUpdatesForRole(rawUpdates, req.user);

    let supportingReports = [];
    if (req.user.role === 'admin') {
      supportingReports = await SupportingReport.find({ masterIssue: issue._id })
        .populate('user', 'name email role')
        .sort('createdAt')
        .lean();
    }

    const issueObj = sanitizeIssueForRole(issue.toObject(), req.user, {
      includeOwnReporter: false,
    });
    issueObj.isReportedByMe = isReportedByMe;

    res.status(200).json({
      success: true,
      data: { ...issueObj, updates, supportingReports },
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// @desc    Start work on an assigned issue (Worker action)
// @route   POST /api/issues/:id/start-work
// @access  Private/Technician or Admin
exports.startWork = async (req, res) => {
  try {
    const issue = await MaintenanceIssue.findById(req.params.id);

    if (!issue) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    // Only the assigned technician can start work
    if (req.user.role !== 'technician') {
      return res.status(403).json({ success: false, message: 'Only technicians can start work on maintenance tasks' });
    }
    const isAssignedWorker = issue.assignedTechnician && issue.assignedTechnician.toString() === req.user.id;
    if (!isAssignedWorker) {
      return res.status(403).json({ success: false, message: 'Only the assigned technician can start work on this task' });
    }
    if (!['Assigned', 'Reopened'].includes(issue.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot start work from status "${issue.status}". Task must be Assigned or Reopened.`,
      });
    }

    const previousStatus = issue.status;
    issue.status = 'In Progress';
    issue.startedAt = new Date();
    await issue.save();

    const note = req.body.note || `Worker ${req.user.name} has started work on this task.`;

    await IssueUpdate.create({
      issueId: issue._id,
      updatedBy: req.user.id,
      previousStatus,
      newStatus: 'In Progress',
      note,
    });

    // Notify the original reporter and supporting users
    const supporterIds = await SupportingReport.find({ masterIssue: issue._id }).distinct('user');
    const recipientIds = new Set([
      ...(issue.reportedBy ? [issue.reportedBy.toString()] : []),
      ...supporterIds.map((id) => id.toString()),
    ]);
    for (const rid of recipientIds) {
      await createUniqueNotification({
        recipient: rid,
        type: 'work_started',
        title: 'Work Started',
        message: `Technician ${req.user.name} has started work on ticket #${issue._id.toString().slice(-6)}: "${issue.title}".`,
        issue: issue._id,
      });
    }

    eventService.broadcast('work_started', {
      issueId: issue._id,
      workerName: req.user.name,
      status: 'In Progress',
      startedAt: issue.startedAt,
    });

    const updatedIssue = await MaintenanceIssue.findById(issue._id)
      .populate('assignedTechnician', 'name email specialization phone availabilityStatus');

    const rawUpdates = await IssueUpdate.find({ issueId: issue._id })
      .populate('updatedBy', 'name role')
      .sort('createdAt');

    res.status(200).json({
      success: true,
      data: {
        ...sanitizeIssueForRole(updatedIssue.toObject(), req.user),
        updates: sanitizeUpdatesForRole(rawUpdates, req.user),
      },
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// @desc    Mark work as done (Worker action)
// @route   POST /api/issues/:id/complete-work
// @access  Private/Technician or Admin
exports.completeWork = async (req, res) => {
  try {
    const issue = await MaintenanceIssue.findById(req.params.id);

    if (!issue) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    // Only the assigned technician can mark work done
    if (req.user.role !== 'technician') {
      return res.status(403).json({ success: false, message: 'Only technicians can mark maintenance tasks as done' });
    }
    const isAssignedWorker = issue.assignedTechnician && issue.assignedTechnician.toString() === req.user.id;
    if (!isAssignedWorker) {
      return res.status(403).json({ success: false, message: 'Only the assigned technician can complete this task' });
    }
    if (issue.status !== 'In Progress') {
      return res.status(400).json({
        success: false,
        message: `Cannot mark work as done from status "${issue.status}". Task must be In Progress.`,
      });
    }

    const previousStatus = issue.status;
    const now = new Date();
    issue.status = 'Work Done';
    issue.completedAt = now;
    issue.resolvedAt = now;
    await issue.save();

    // Release worker workload count atomically & increment completed count
    if (issue.assignedTechnician) {
      await releaseWorkerAssignment(issue.assignedTechnician, true);
    }

    const completionNote = req.body.note || `Work completed and verified by ${req.user.name}.`;

    await IssueUpdate.create({
      issueId: issue._id,
      updatedBy: req.user.id,
      previousStatus,
      newStatus: 'Work Done',
      note: completionNote,
    });

    // Notify original reporter, supporting users, and admins
    const supporterIds = await SupportingReport.find({ masterIssue: issue._id }).distinct('user');
    const admins = await User.find({ role: 'admin' }).select('_id');
    const reporterRecipients = new Set([
      ...(issue.reportedBy ? [issue.reportedBy.toString()] : []),
      ...supporterIds.map((id) => id.toString()),
    ]);
    for (const rid of reporterRecipients) {
      await createUniqueNotification({
        recipient: rid,
        type: 'work_completed',
        title: 'Maintenance Work Resolved',
        message: `Ticket #${issue._id.toString().slice(-6)}: "${issue.title}" has been marked as Work Done by ${req.user.name}.`,
        issue: issue._id,
      });
    }
    for (const admin of admins) {
      await createUniqueNotification({
        recipient: admin._id,
        type: 'work_completed',
        title: 'Technician Completed Task',
        message: `Ticket #${issue._id.toString().slice(-6)}: "${issue.title}" was completed by ${req.user.name}.`,
        issue: issue._id,
      });
    }

    // Broadcast real-time update
    eventService.broadcast('work_completed', {
      issueId: issue._id,
      workerName: req.user.name,
      status: 'Work Done',
      completedAt: issue.completedAt,
    });

    const updatedIssue = await MaintenanceIssue.findById(issue._id)
      .populate('assignedTechnician', 'name email specialization phone availabilityStatus activeAssignmentsCount completedAssignmentsCount maxAssignments technicianId designation department');

    const rawUpdates = await IssueUpdate.find({ issueId: issue._id })
      .populate('updatedBy', 'name role')
      .sort('createdAt');

    res.status(200).json({
      success: true,
      data: {
        ...sanitizeIssueForRole(updatedIssue.toObject(), req.user),
        updates: sanitizeUpdatesForRole(rawUpdates, req.user),
      },
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// @desc    Reopen an unresolved issue
// @route   POST /api/issues/:id/reopen
// @access  Private (Reporter or Admin)
exports.reopenIssue = async (req, res) => {
  try {
    const issue = await MaintenanceIssue.findById(req.params.id);

    if (!issue) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    const isReporter = issue.reportedBy && issue.reportedBy.toString() === req.user.id;
    if (req.user.role !== 'admin' && !isReporter) {
      return res.status(403).json({ success: false, message: 'Only the complaint reporter or administrator can reopen this issue' });
    }

    const previousStatus = issue.status;
    issue.status = 'Reopened';
    issue.completedAt = null;
    issue.resolvedAt = null;
    await issue.save();

    const note = req.body.note || `Issue reopened by ${req.user.name}. Issue requires further maintenance attention.`;

    await IssueUpdate.create({
      issueId: issue._id,
      updatedBy: req.user.id,
      previousStatus,
      newStatus: 'Reopened',
      note,
    });

    // Notify assigned worker or admin
    if (issue.assignedTechnician) {
      await Notification.create({
        recipient: issue.assignedTechnician,
        type: 'status_update',
        title: 'Ticket Reopened',
        message: `Ticket #${issue._id.toString().slice(-6)}: "${issue.title}" has been reopened for further work.`,
        issue: issue._id,
      });
    }

    eventService.broadcast('issue_reopened', {
      issueId: issue._id,
      status: 'Reopened',
      reopenedBy: req.user.name,
    }, { role: 'admin' });
    for (const r of ['student', 'staff', 'technician']) {
      eventService.broadcast('issue_reopened', {
        issueId: issue._id,
        status: 'Reopened',
      }, { role: r });
    }

    const updatedIssue = await MaintenanceIssue.findById(issue._id)
      .populate('assignedTechnician', 'name email specialization phone availabilityStatus');

    const rawUpdates = await IssueUpdate.find({ issueId: issue._id })
      .populate('updatedBy', 'name role')
      .sort('createdAt');

    res.status(200).json({
      success: true,
      data: {
        ...sanitizeIssueForRole(updatedIssue.toObject(), req.user),
        updates: sanitizeUpdatesForRole(rawUpdates, req.user),
      },
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// @desc    Trigger automatic worker assignment for an unassigned issue
// @route   POST /api/issues/:id/auto-assign
// @access  Private/Admin
exports.autoAssignIssue = async (req, res) => {
  try {
    const issue = await MaintenanceIssue.findById(req.params.id);

    if (!issue) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only administrators can trigger auto-assignment' });
    }

    const assignmentResult = await assignBestWorker(issue, req.user.id);

    const updatedIssue = await MaintenanceIssue.findById(issue._id)
      .populate('assignedTechnician', 'name email specialization phone availabilityStatus activeAssignmentsCount maxAssignments');

    res.status(200).json({
      success: assignmentResult.success,
      message: assignmentResult.message,
      data: updatedIssue,
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// @desc    Update issue (Admin or technician status update)
// @route   PUT /api/issues/:id
// @access  Private
exports.updateIssue = async (req, res) => {
  try {
    let issue = await MaintenanceIssue.findById(req.params.id);

    if (!issue) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    if (req.user.role !== 'admin') {
      if (req.user.role === 'technician') {
        if (!issue.assignedTechnician || issue.assignedTechnician.toString() !== req.user.id) {
          return res.status(403).json({ success: false, message: 'Not authorized to update this issue' });
        }
        // Technician can only update status (except Resolved) and technicianCompletion
        if (req.body.status === 'Resolved') {
          return res.status(403).json({ success: false, message: 'Technicians cannot mark as Resolved directly. Use Work Done.' });
        }
        delete req.body.priority;
        delete req.body.category;
        delete req.body.location;
        delete req.body.title;
        delete req.body.description;
      } else {
        return res.status(403).json({ success: false, message: 'Not authorized to update this issue' });
      }
    }

    const previousStatus = issue.status;
    const newStatus = req.body.status || previousStatus;
    const note = req.body.note;

    if (newStatus === 'Work Done' || newStatus === 'Resolved') {
      if (previousStatus !== 'Work Done' && previousStatus !== 'Resolved') {
        req.body.resolvedAt = new Date();
        req.body.completedAt = new Date();
        req.body.technicianCompletion = true;
        if (issue.assignedTechnician) {
          await releaseWorkerAssignment(issue.assignedTechnician);
        }
      }
    }

    if (newStatus !== previousStatus || note || (req.body.technicianCompletion && !issue.technicianCompletion)) {
      let customNote = note;
      if (req.body.technicianCompletion && !issue.technicianCompletion) {
        customNote = 'Technician Work Completed. Awaiting Admin Confirmation.' + (note ? `\nNote: ${note}` : '');
      }

      await IssueUpdate.create({
        issueId: issue._id,
        updatedBy: req.user.id,
        previousStatus: newStatus !== previousStatus ? previousStatus : undefined,
        newStatus: newStatus !== previousStatus ? newStatus : undefined,
        note: customNote || note,
      });
    }

    issue = await MaintenanceIssue.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    }).populate('assignedTechnician', 'name email specialization phone availabilityStatus');

    const rawUpdates = await IssueUpdate.find({ issueId: issue._id })
      .populate('updatedBy', 'name role')
      .sort('createdAt');

    eventService.broadcast('issue_updated', {
      issueId: issue._id,
      status: issue.status,
      priority: issue.priority,
    });

    res.status(200).json({
      success: true,
      data: {
        ...sanitizeIssueForRole(issue.toObject(), req.user),
        updates: sanitizeUpdatesForRole(rawUpdates, req.user),
      },
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// @desc    Manually assign or reassign technician to issue
// @route   POST /api/issues/:id/assign
// @access  Private/Admin
exports.assignTechnician = async (req, res) => {
  try {
    const issue = await MaintenanceIssue.findById(req.params.id);

    if (!issue) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorized to assign technicians' });
    }

    const { technicianId } = req.body;

    if (!technicianId) {
      return res.status(400).json({ success: false, message: 'Please provide technicianId' });
    }

    const newWorker = await User.findById(technicianId);
    if (!newWorker || newWorker.role !== 'technician') {
      return res.status(400).json({ success: false, message: 'Invalid technician' });
    }

    if (newWorker.isActive === false) {
      return res.status(400).json({ success: false, message: 'Selected technician account is inactive' });
    }

    if (newWorker.availabilityStatus !== 'Available') {
      return res.status(400).json({
        success: false,
        message: `Selected technician is currently ${newWorker.availabilityStatus} and unavailable for assignment`,
      });
    }

    if ((newWorker.activeAssignmentsCount || 0) >= (newWorker.maxAssignments || 4)) {
      return res.status(400).json({
        success: false,
        message: `Selected technician has reached maximum workload (Active Load: ${newWorker.activeAssignmentsCount})`,
      });
    }

    const previousTechnician = issue.assignedTechnician;

    if (previousTechnician && previousTechnician.toString() === technicianId.toString()) {
      return res.status(400).json({ success: false, message: 'Technician is already assigned to this issue' });
    }

    // Release previous worker's workload count
    if (previousTechnician) {
      await releaseWorkerAssignment(previousTechnician);
    }

    // Increment new worker's workload count
    await User.findByIdAndUpdate(technicianId, {
      $inc: { activeAssignmentsCount: 1 },
    });

    issue.assignedTechnician = technicianId;
    issue.assignedWorkerName = newWorker.name;
    issue.assignedBy = req.user.id;
    issue.assignedAt = new Date();
    issue.status = 'Assigned';
    issue.assignmentStatus = previousTechnician ? 'reassigned' : 'assigned';
    issue.assignmentFailureReason = null;

    await issue.save();

    let updateNote = `Assigned to Worker: ${newWorker.name} (${newWorker.specialization})`;
    if (previousTechnician) {
      const prevTech = await User.findById(previousTechnician);
      updateNote = `Reassigned from ${prevTech ? prevTech.name : 'Previous Worker'} to ${newWorker.name} (${newWorker.specialization})`;
    }

    await IssueUpdate.create({
      issueId: issue._id,
      updatedBy: req.user.id,
      newStatus: 'Assigned',
      note: updateNote,
    });

    await createUniqueNotification({
      recipient: technicianId,
      type: 'issue_assigned',
      title: 'Maintenance Issue Assigned',
      message: `Ticket #${issue._id.toString().slice(-6)}: "${issue.title}" at ${issue.location} has been assigned to you.`,
      issue: issue._id,
    });
    if (previousTechnician) {
      await createUniqueNotification({
        recipient: previousTechnician,
        type: 'issue_reassigned',
        title: 'Task Reassigned',
        message: `Ticket #${issue._id.toString().slice(-6)}: "${issue.title}" has been reassigned to another technician.`,
        issue: issue._id,
      });
    }

    eventService.broadcast('issue_assigned', {
      issueId: issue._id,
      workerId: newWorker._id,
      workerName: newWorker.name,
      status: 'Assigned',
    });

    const populatedIssue = await MaintenanceIssue.findById(issue._id)
      .populate('assignedTechnician', 'name email specialization phone availabilityStatus activeAssignmentsCount completedAssignmentsCount maxAssignments technicianId designation department');

    res.status(200).json({
      success: true,
      data: populatedIssue,
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// @desc    Delete issue
// @route   DELETE /api/issues/:id
// @access  Private/Admin
exports.deleteIssue = async (req, res) => {
  try {
    const issue = await MaintenanceIssue.findById(req.params.id);

    if (!issue) {
      return res.status(404).json({ success: false, message: 'Issue not found' });
    }

    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorized to delete' });
    }

    if (issue.assignedTechnician && issue.status !== 'Work Done' && issue.status !== 'Resolved') {
      await releaseWorkerAssignment(issue.assignedTechnician);
    }

    await Promise.all([
      SupportingReport.deleteMany({ masterIssue: issue._id }),
      Notification.deleteMany({ issue: issue._id }),
      IssueUpdate.deleteMany({ issueId: issue._id }),
      issue.deleteOne(),
    ]);

    eventService.broadcast('issue_deleted', { issueId: req.params.id });

    res.status(200).json({
      success: true,
      data: {},
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// @desc    Check duplicate
// @route   POST /api/issues/check-duplicate
// @access  Private
exports.checkDuplicate = async (req, res) => {
  try {
    const { title, description, category, location } = req.body;
    const result = await duplicateDetection.findDuplicateWithDetails(category, location, title, description);
    if (result.isDuplicate) {
      res.status(200).json({
        success: true,
        isDuplicate: true,
        matchingIssue: result.matchingIssue,
        decisionData: result.decisionData
      });
    } else {
      res.status(200).json({
        success: true,
        isDuplicate: false,
        decisionData: result.decisionData
      });
    }
  } catch (error) {
    const statusCode = error.statusCode || (error.name === 'GemmaAPIError' ? 503 : 400);
    res.status(statusCode).json({
      success: false,
      message: error.message,
      code: error.code || 'BAD_REQUEST'
    });
  }
};

// @desc    Get dashboard statistics
// @route   GET /api/issues/stats
// @access  Private
exports.getStats = async (req, res) => {
  try {
    const data = await getComplaintStats({
      id: req.user?.id || req.user?._id,
      role: req.user?.role,
    });
    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Support an existing master issue
// @route   POST /api/issues/:id/support
// @access  Private
exports.supportIssue = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID' });
    }

    const issue = await MaintenanceIssue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });

    const userId = req.user.id;
    if (['Work Done', 'Resolved', 'Closed'].includes(issue.status)) {
      return res.status(400).json({ success: false, message: 'Cannot support a resolved or closed issue' });
    }
    if (issue.reportedBy.toString() === userId) {
      return res.status(400).json({ success: false, message: 'You cannot support your own submitted complaint' });
    }

    const existingSupport = await SupportingReport.findOne({ masterIssue: issue._id, user: userId });
    if (existingSupport) {
      return res.status(400).json({ success: false, message: 'Already supporting this issue' });
    }

    const { title, description, category, location, priority } = req.body || {};

    await SupportingReport.create({
      masterIssue: issue._id,
      user: userId,
      originalTitle: (title || issue.title || '').trim(),
      originalDescription: (description || '').trim(),
      category: (category || issue.category || '').trim(),
      location: (location || issue.location || '').trim(),
      priority: priority || issue.priority || 'Medium',
      reporterType: req.user.role === 'staff' ? 'staff' : 'student',
    });

    const supportCount = await SupportingReport.countDocuments({ masterIssue: issue._id });
    const updatedIssue = await MaintenanceIssue.findByIdAndUpdate(
      req.params.id,
      {
        $addToSet: { supportedBy: userId },
        $set: { affectedUsers: 1 + supportCount },
      },
      { new: true }
    ).populate(
      'assignedTechnician',
      'name email specialization phone availabilityStatus technicianId designation department'
    );

    eventService.broadcast('issue_updated', { issueId: issue._id, action: 'supported', supportCount });

    const obj = updatedIssue.toObject();
    obj.supportCount = supportCount;
    obj.isSupportedByMe = true;
    delete obj.supportedBy;

    res.status(200).json({
      success: true,
      message: 'You are now supporting this issue.',
      data: obj,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ success: false, message: 'Already supporting this issue' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Withdraw support from an existing master issue
// @route   DELETE /api/issues/:id/support
// @access  Private
exports.withdrawSupport = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID' });
    }

    const issue = await MaintenanceIssue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found' });

    const deleted = await SupportingReport.findOneAndDelete({
      masterIssue: issue._id,
      user: req.user.id,
    });

    if (!deleted) {
      return res.status(400).json({ success: false, message: 'You are not currently supporting this issue' });
    }

    const supportCount = await SupportingReport.countDocuments({ masterIssue: issue._id });
    const updatedIssue = await MaintenanceIssue.findByIdAndUpdate(
      req.params.id,
      {
        $pull: { supportedBy: req.user.id },
        $set: { affectedUsers: 1 + supportCount },
      },
      { new: true }
    );

    eventService.broadcast('issue_updated', { issueId: issue._id, action: 'support_withdrawn', supportCount });

    res.status(200).json({
      success: true,
      message: 'Support withdrawn.',
      data: {
        _id: updatedIssue._id,
        supportCount,
        affectedUsers: updatedIssue.affectedUsers,
        isSupportedByMe: false,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
