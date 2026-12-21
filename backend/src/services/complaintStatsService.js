const MaintenanceIssue = require('../models/MaintenanceIssue');
const SupportingReport = require('../models/SupportingReport');
const User = require('../models/User');

const RESOLVED_STATUSES = new Set(['Work Done', 'Resolved', 'Closed']);
const PENDING_STATUSES = new Set(['Pending', 'Pending Assignment', 'Submitted', 'Reopened']);

function normalizeStatus(status) {
  return String(status || '').trim();
}

function isResolvedStatus(status) {
  return RESOLVED_STATUSES.has(normalizeStatus(status));
}

function isPendingStatus(status) {
  return PENDING_STATUSES.has(normalizeStatus(status));
}

function isAssignedStatus(status) {
  return normalizeStatus(status) === 'Assigned';
}

function isInProgressStatus(status) {
  return normalizeStatus(status) === 'In Progress';
}

/**
 * Single source of truth for calculating complaint and technician metrics
 * directly from MongoDB records.
 */
async function getComplaintStats(currentUser = null) {
  const [issues, technicians] = await Promise.all([
    MaintenanceIssue.find().lean(),
    User.find({ role: 'technician' }).select('_id isActive availabilityStatus').lean(),
  ]);

  const validTechIds = new Set(technicians.map((t) => t._id.toString()));
  const hasValidTechnician = (issue) =>
    Boolean(issue.assignedTechnician && validTechIds.has(issue.assignedTechnician.toString()));

  const total = issues.length;
  const pending = issues.filter((i) => isPendingStatus(i.status)).length;
  const assigned = issues.filter((i) => isAssignedStatus(i.status)).length;
  const inProgress = issues.filter((i) => isInProgressStatus(i.status)).length;
  const resolved = issues.filter((i) => isResolvedStatus(i.status)).length;

  // Assignment counts are independent of lifecycle status and only count open (unresolved) complaints
  const assignedCount = issues.filter((i) => hasValidTechnician(i) && !isResolvedStatus(i.status)).length;
  const unassignedCount = issues.filter((i) => !hasValidTechnician(i) && !isResolvedStatus(i.status)).length;

  const validIssueIds = issues.map((i) => i._id);
  const totalSupportingUsers = await SupportingReport.countDocuments({
    masterIssue: { $in: validIssueIds },
  });

  const critical = issues.filter((i) => normalizeStatus(i.priority) === 'Critical').length;
  const resolutionPercentage = total === 0 ? 0 : Math.round((resolved / total) * 100);

  const availableTechnicians = technicians.filter(
    (t) => t.isActive !== false && t.availabilityStatus === 'Available'
  ).length;
  const totalTechnicians = technicians.length;

  const issuesByCategory = issues.reduce((acc, curr) => {
    const cat = curr.category || 'Uncategorized';
    acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, {});

  const issuesByPriority = issues.reduce((acc, curr) => {
    const pri = curr.priority || 'Medium';
    acc[pri] = (acc[pri] || 0) + 1;
    return acc;
  }, {});

  const issuesByStatus = {
    Pending: pending,
    Assigned: assigned,
    'In Progress': inProgress,
    Resolved: resolved,
  };

  const issuesByLocation = issues.reduce((acc, curr) => {
    const loc = curr.location || 'Unknown';
    acc[loc] = (acc[loc] || 0) + 1;
    return acc;
  }, {});

  const mostAffectedLocations = Object.entries(issuesByLocation)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const mostReportedCategories = Object.entries(issuesByCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const now = new Date();
  const activeBreaches = issues
    .filter((i) => !isResolvedStatus(i.status) && i.isEscalated)
    .map((i) => {
      const breachHours = i.slaDeadline
        ? Math.round((now - new Date(i.slaDeadline)) / (1000 * 60 * 60))
        : 0;
      return {
        _id: i._id,
        title: i.title,
        category: i.category,
        location: i.location,
        priority: i.priority,
        breachHours,
        reporterType: i.reporterType,
      };
    });

  const criticalUnresolved = issues
    .filter((i) => !isResolvedStatus(i.status) && normalizeStatus(i.priority) === 'Critical')
    .map((i) => ({
      _id: i._id,
      title: i.title,
      location: i.location,
      reporterType: i.reporterType,
      isSafetyHazard: i.isSafetyHazard,
      safetyHazardReason: i.safetyHazardReason,
    }));

  const unassignedIssues = issues
    .filter((i) => !hasValidTechnician(i) && !isResolvedStatus(i.status))
    .map((i) => ({
      _id: i._id,
      title: i.title,
      category: i.category,
      location: i.location,
      priority: i.priority,
      reportedAt: i.reportedAt,
      assignmentStatus: i.assignmentStatus,
    }));

  const studentReports = issues.filter((i) => i.reporterType === 'student').length;
  const staffReports = issues.filter((i) => i.reporterType === 'staff').length;

  // User-scoped metrics for Student, Staff, and Technician dashboards
  let myStats = null;
  if (currentUser && currentUser.id) {
    const uid = currentUser.id.toString();
    if (currentUser.role === 'technician') {
      const techIssues = issues.filter(
        (i) => i.assignedTechnician && i.assignedTechnician.toString() === uid
      );
      myStats = {
        total: techIssues.length,
        assigned: techIssues.filter((i) => isAssignedStatus(i.status) || isPendingStatus(i.status)).length,
        inProgress: techIssues.filter((i) => isInProgressStatus(i.status)).length,
        resolved: techIssues.filter((i) => isResolvedStatus(i.status)).length,
      };
    } else {
      const reported = issues.filter(
        (i) => i.reportedBy && i.reportedBy.toString() === uid
      );
      const reportedIds = new Set(reported.map((i) => i._id.toString()));
      const supportedMasterIds = await SupportingReport.distinct('masterIssue', {
        user: uid,
        masterIssue: { $in: validIssueIds },
      });
      const supported = supportedMasterIds.filter((id) => !reportedIds.has(id.toString())).length;
      myStats = {
        myActive: reported.filter((i) => !isResolvedStatus(i.status)).length,
        myResolved: reported.filter((i) => isResolvedStatus(i.status)).length,
        supported,
        campusActive: issues.filter((i) => !isResolvedStatus(i.status)).length,
        campusTotal: total,
      };
    }
  }

  return {
    total,
    totalIssues: total,
    submittedComplaints: total,
    totalSupportingUsers,
    pending,
    assigned,
    assignedCount,
    unassignedCount,
    inProgress,
    activeIssues: inProgress,
    resolved,
    resolvedIssues: resolved,
    workDone: resolved,
    critical,
    resolutionPercentage,
    availableTechnicians,
    totalTechnicians,
    issuesByCategory: Object.entries(issuesByCategory).map(([name, value]) => ({ name, value })),
    issuesByPriority: Object.entries(issuesByPriority).map(([name, value]) => ({ name, value })),
    issuesByStatus: Object.entries(issuesByStatus).map(([name, value]) => ({ name, value })),
    reportsByUserType: {
      student: studentReports,
      staff: staffReports,
    },
    mostAffectedLocations,
    mostReportedCategories,
    activeBreaches,
    criticalUnresolved,
    unassignedIssues,
    myStats,
  };
}

module.exports = {
  getComplaintStats,
  isResolvedStatus,
  isPendingStatus,
  isAssignedStatus,
  isInProgressStatus,
};
