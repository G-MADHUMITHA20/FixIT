const MaintenanceIssue = require('../models/MaintenanceIssue');
const gemmaHarness = require('./gemmaHarness');
const { getVerifiedInventory } = require('./equipmentInventory');

/**
 * Bounded candidate retrieval limit for high-speed evaluation
 */
const MAX_CANDIDATES = 5;

const ACTIVE_STATUSES = [
  'Submitted',
  'Pending',
  'Pending Assignment',
  'Assigned',
  'In Progress',
  'Reopened',
];

const RESOLVED_STATUSES = ['Work Done', 'Resolved', 'Closed'];

function buildLocationFilter(location, category) {
  const trimmedLoc = (location || '').trim();
  const roomMatch = trimmedLoc.match(/\b\d+[a-zA-Z]?\b/);
  const escapedLoc = trimmedLoc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  if (roomMatch) {
    return {
      $or: [
        { location: { $regex: new RegExp(escapedLoc, 'i') } },
        { location: { $regex: new RegExp(`\\b${roomMatch[0]}\\b`, 'i') } },
      ],
    };
  }
  if (escapedLoc) {
    return { location: { $regex: new RegExp(escapedLoc, 'i') } };
  }
  return { category: { $regex: new RegExp(`^${category}$`, 'i') } };
}

function extractAssetNumbers(text) {
  const matches = String(text || '').match(/\b(?:no\.?\s*|#)?(\d{1,4})\b/gi) || [];
  return new Set(matches.map((m) => m.replace(/[^0-9]/g, '')).filter(Boolean));
}

function extractEquipmentKeywords(text) {
  const keywords = [
    'computer', 'pc', 'system', 'monitor', 'keyboard', 'mouse', 'projector',
    'fan', 'light', 'tube', 'switch', 'socket', 'ac', 'air conditioner',
    'tap', 'pipe', 'sink', 'toilet', 'door', 'window', 'chair', 'desk', 'bench',
    'wifi', 'router', 'network', 'printer', 'scanner',
  ];
  const lower = String(text || '').toLowerCase();
  return keywords.filter((kw) => lower.includes(kw));
}

function findFallbackMatch(newComplaint, activeCandidates) {
  const newText = `${newComplaint.title || ''} ${newComplaint.description || ''}`;
  const newAssets = extractAssetNumbers(newText);
  const newEquipment = extractEquipmentKeywords(newText);

  for (const candidate of activeCandidates) {
    const candText = `${candidate.title || ''} ${candidate.description || ''}`;
    const candAssets = extractAssetNumbers(candText);
    const candEquipment = extractEquipmentKeywords(candText);

    if (newAssets.size > 0 && candAssets.size > 0) {
      const sharedAsset = [...newAssets].some((a) => candAssets.has(a));
      if (!sharedAsset) continue;
      return { isDuplicate: true, matchingIssue: candidate, isUncertain: false };
    }

    const sharedEquip = newEquipment.filter((eq) => candEquipment.includes(eq));
    if (sharedEquip.length > 0) {
      return { isDuplicate: true, matchingIssue: candidate, isUncertain: false };
    }
  }
  return { isDuplicate: false, matchingIssue: null, isUncertain: false };
}

async function findResolvedReference(location, title, description) {
  if (!location || !location.trim()) return null;
  const locationFilter = buildLocationFilter(location, '');
  const resolved = await MaintenanceIssue.find({
    ...locationFilter,
    status: { $in: RESOLVED_STATUSES },
  })
    .sort({ resolvedAt: -1, updatedAt: -1 })
    .limit(5)
    .lean();

  if (resolved.length === 0) return null;
  const match = findFallbackMatch({ title, description }, resolved);
  return match.matchingIssue || null;
}

/**
 * Searches for potential duplicate active complaints using Gemma 4 AI semantic reasoning.
 * Evaluates across ALL categories in the same location/room.
 *
 * @param {string} category - Complaint category
 * @param {string} location - Complaint location / room
 * @param {string} title - Complaint title
 * @param {string} description - Complaint description
 * @param {Object} [options] - Optional overrides (e.g. existingIssues for tests, mockProvider)
 * @returns {Promise<Object>} Detection result: { isDuplicate: boolean, matchingIssue: Object|null, decisionData: Object }
 */
const findDuplicate = async (category, location, title, description, options = {}) => {
  console.log(`[Duplicate Detection] Checking: "${title}" at "${location}" [${category}]`);

  const newComplaint = { category, location, title, description: description || '' };

  // 1. Retrieve active candidate complaints from database (or use supplied candidates for tests)
  let candidates = options.existingIssues;

  if (!candidates) {
    const locationFilter = buildLocationFilter(location, category);

    candidates = await MaintenanceIssue.find({
      ...locationFilter,
      status: { $in: ACTIVE_STATUSES }
    })
      .populate('assignedTechnician', 'name technicianId specialization')
      .sort({ createdAt: -1 })
      .limit(MAX_CANDIDATES)
      .lean();
  }

  // Filter candidates to ensure only active ones are evaluated
  const activeCandidates = candidates.filter((c) =>
    ACTIVE_STATUSES.includes(c.status)
  );

  console.log(`[Gemma 4 Duplicate Detection] Active candidate issues found: ${activeCandidates.length}`);

  // If no active candidates exist, it cannot be a duplicate
  if (activeCandidates.length === 0) {
    return {
      isDuplicate: false,
      matchingIssue: null,
      decisionData: {
        decision: 'NOT_DUPLICATE',
        reason: 'No active complaints exist in the same category or location.',
        uncertainty: []
      }
    };
  }

  // 2. Retrieve verified equipment inventory for location if available
  const inventoryInfo = getVerifiedInventory(location);

  // 3. Call Gemma 4 AI Model Harness
  const aiResult = await gemmaHarness.evaluateComplaint(
    newComplaint,
    activeCandidates,
    inventoryInfo,
    options
  );

  console.log(`[Gemma 4 Duplicate Detection] Decision: ${aiResult.decision} | Reason: ${aiResult.reason}`);

  // 4. Handle Decision
  if (aiResult.decision === 'DUPLICATE') {
    const matchedIssue = activeCandidates.find(
      (c) => String(c._id || c.id) === String(aiResult.matchedComplaintId)
    );

    if (matchedIssue) {
      return {
        isDuplicate: true,
        matchingIssue: matchedIssue,
        decisionData: aiResult
      };
    }

    // If matched ID was somehow not found, fall back to uncertainty policy
    console.warn(`[Gemma 4 Duplicate Detection] Matched complaint ID ${aiResult.matchedComplaintId} not found in active list. Applying uncertainty policy.`);
    return {
      isDuplicate: false,
      matchingIssue: null,
      decisionData: {
        ...aiResult,
        decision: 'UNCERTAIN',
        uncertainty: ['Matched ID not found in candidate set']
      },
      isUncertain: true
    };
  }

  if (aiResult.decision === 'UNCERTAIN') {
    // Documented Uncertainty Policy:
    // Missing asset identifiers, conflicting evidence, or uncertain incident identity
    // must NOT cause automatic rejection. Allow submission as a distinct complaint.
    console.log(`[Gemma 4 Duplicate Detection] Uncertainty policy applied: allowing submission. Reason: ${aiResult.reason}`);
    return {
      isDuplicate: false,
      matchingIssue: null,
      decisionData: aiResult,
      isUncertain: true
    };
  }

  // NOT_DUPLICATE
  return {
    isDuplicate: false,
    matchingIssue: null,
    decisionData: aiResult
  };
};

module.exports = {
  findDuplicate,
  findFallbackMatch,
  findResolvedReference,
  buildLocationFilter,
  ACTIVE_STATUSES,
  MAX_CANDIDATES
};
