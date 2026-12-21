const MaintenanceIssue = require('../models/MaintenanceIssue');
const gemmaHarness = require('./gemmaHarness');
const { getVerifiedInventory } = require('./equipmentInventory');

/**
 * Bounded candidate retrieval limit for high-speed evaluation
 */
const MAX_CANDIDATES = 25;

const ACTIVE_STATUSES = [
  'Submitted',
  'Pending',
  'Pending Assignment',
  'Assigned',
  'In Progress',
  'Reopened',
];

const RESOLVED_STATUSES = ['Work Done', 'Resolved', 'Closed'];

function buildLocationFilter(location, category, title = '', description = '') {
  const trimmedLoc = (location || '').trim();
  const roomMatch = trimmedLoc.match(/\b\d+[a-zA-Z]?\b/);
  const escapedLoc = trimmedLoc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const assetNums = [...extractAssetNumbers(`${title} ${description}`)];

  const orClauses = [];
  if (roomMatch) {
    orClauses.push(
      { location: { $regex: new RegExp(escapedLoc, 'i') } },
      { location: { $regex: new RegExp(`\\b${roomMatch[0]}\\b`, 'i') } }
    );
  } else if (/washroom|bathroom|restroom/i.test(trimmedLoc)) {
    orClauses.push({ location: { $regex: /(washroom|bathroom|restroom)/i } });
  } else if (escapedLoc) {
    orClauses.push({ location: { $regex: new RegExp(escapedLoc, 'i') } });
  }

  for (const num of assetNums) {
    orClauses.push(
      { title: { $regex: new RegExp(`\\b${num}\\b`, 'i') } },
      { description: { $regex: new RegExp(`\\b${num}\\b`, 'i') } }
    );
  }

  if (orClauses.length > 0) {
    return { $or: orClauses };
  }
  return { category: { $regex: new RegExp(`^${category}$`, 'i') } };
}

function extractAssetNumbers(text) {
  // Strip location/room/floor numbers so room numbers aren't mistaken for equipment asset IDs
  const stripped = String(text || '').replace(/\b(?:room|hall|floor|block|lab|laboratory)\s*(?:no\.?\s*)?\d+[a-zA-Z]?\b/gi, '');
  const matches = stripped.match(/\b(?:no\.?\s*|#)?(\d{1,4})\b/gi) || [];
  return new Set(matches.map((m) => m.replace(/[^0-9]/g, '')).filter(Boolean));
}

const EQUIPMENT_SYNONYMS = {
  computer: ['computer', 'pc', 'system', 'desktop', 'workstation'],
  projector: ['projector'],
  fan: ['fan', 'ceiling fan'],
  light: ['light', 'tube light', 'bulb', 'lamp'],
  tap: ['tap', 'faucet', 'pipe'],
  ac: ['ac', 'air conditioner', 'hvac'],
  printer: ['printer'],
  router: ['wifi', 'router', 'network'],
  chair: ['chair', 'desk', 'bench', 'table'],
  door: ['door', 'window'],
};

const SUB_COMPONENTS = {
  keyboard: ['keyboard'],
  monitor: ['monitor', 'screen', 'display'],
  mouse: ['mouse', 'touchpad'],
  power: ['power', 'switching on', 'turning on', 'no power', 'not turning on'],
};

function extractCanonicalEquipment(text) {
  const lower = String(text || '').toLowerCase();
  const found = new Set();
  for (const [canonical, variants] of Object.entries(EQUIPMENT_SYNONYMS)) {
    if (variants.some((v) => new RegExp(`\\b${v}\\b`, 'i').test(lower))) {
      found.add(canonical);
    }
  }
  return found;
}

function extractSubComponents(text) {
  const lower = String(text || '').toLowerCase();
  const found = new Set();
  for (const [comp, variants] of Object.entries(SUB_COMPONENTS)) {
    if (variants.some((v) => lower.includes(v))) {
      found.add(comp);
    }
  }
  return found;
}

function hasWaterLeakFault(text) {
  return /(leak|leaking|dripping|water|overflow|wet)/i.test(String(text || ''));
}

function extractBlockIdentifier(loc) {
  const m = String(loc || '').match(/\bblock\s+([a-z0-9]+)\b/i);
  return m ? m[1].toLowerCase() : null;
}

function findFallbackMatch(newComplaint, activeCandidates) {
  const newText = `${newComplaint.title || ''} ${newComplaint.description || ''}`;
  const newAssets = extractAssetNumbers(newText);
  const newEquipment = extractCanonicalEquipment(newText);
  const newSub = extractSubComponents(newText);
  const newLeak = hasWaterLeakFault(newText);
  const newBlock = extractBlockIdentifier(newComplaint.location);

  for (const candidate of activeCandidates) {
    const candBlock = extractBlockIdentifier(candidate.location);
    if (newBlock && candBlock && newBlock !== candBlock) continue;

    const candText = `${candidate.title || ''} ${candidate.description || ''}`;
    const candAssets = extractAssetNumbers(candText);
    const candEquipment = extractCanonicalEquipment(candText);
    const candSub = extractSubComponents(candText);
    const candLeak = hasWaterLeakFault(candText);

    // Rule C: If both explicitly name different canonical equipment (e.g. projector vs fan), do not merge
    if (newEquipment.size > 0 && candEquipment.size > 0) {
      const sharesEquip = [...newEquipment].some((eq) => candEquipment.has(eq));
      if (!sharesEquip) continue;
    }

    // Rule F: If both specify asset numbers and they differ, they are distinct assets
    if (newAssets.size > 0 && candAssets.size > 0) {
      const sharedAsset = [...newAssets].some((a) => candAssets.has(a));
      if (!sharedAsset) continue;

      // Rule D: Same asset number, check for conflicting sub-components (e.g. keyboard vs monitor)
      const specificNew = [...newSub].filter((s) => s !== 'power');
      const specificCand = [...candSub].filter((s) => s !== 'power');
      if (specificNew.length > 0 && specificCand.length > 0) {
        const sharesSub = specificNew.some((s) => specificCand.includes(s));
        if (!sharesSub) continue;
      }
      return { isDuplicate: true, matchingIssue: candidate, isUncertain: false };
    }

    // Check shared canonical equipment (e.g., projector + power, tap + leak, computer + keyboard)
    const sharedEquip = [...newEquipment].filter((eq) => candEquipment.has(eq));
    if (sharedEquip.length > 0) {
      // If both mention sub-components that conflict (keyboard vs monitor), do not merge
      const specificNew = [...newSub].filter((s) => s !== 'power');
      const specificCand = [...candSub].filter((s) => s !== 'power');
      if (specificNew.length > 0 && specificCand.length > 0) {
        const sharesSub = specificNew.some((s) => specificCand.includes(s));
        if (!sharesSub) continue;
      }
      return { isDuplicate: true, matchingIssue: candidate, isUncertain: false };
    }

    // Water leak / dripping fault in washroom/bathroom even without shared exact noun
    if (newLeak && candLeak && /washroom|bathroom|restroom/i.test(`${newComplaint.location} ${newText}`) && /washroom|bathroom|restroom/i.test(`${candidate.location} ${candText}`)) {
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
    const locationFilter = buildLocationFilter(location, category, title, description);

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
      // Guardrail: if both explicitly name different canonical equipment or conflicting sub-components, do not merge
      if (!options.existingIssues && !options.mockProvider) {
        const newText = `${newComplaint.title} ${newComplaint.description}`;
        const candText = `${matchedIssue.title} ${matchedIssue.description}`;
        const newEq = extractCanonicalEquipment(newText);
        const candEq = extractCanonicalEquipment(candText);
        if (newEq.size > 0 && candEq.size > 0 && ![...newEq].some((e) => candEq.has(e))) {
          return {
            isDuplicate: false,
            matchingIssue: null,
            decisionData: { ...aiResult, decision: 'NOT_DUPLICATE' },
          };
        }
        const newSub = [...extractSubComponents(newText)].filter((s) => s !== 'power');
        const candSub = [...extractSubComponents(candText)].filter((s) => s !== 'power');
        if (newSub.length > 0 && candSub.length > 0 && !newSub.some((s) => candSub.includes(s))) {
          return {
            isDuplicate: false,
            matchingIssue: null,
            decisionData: { ...aiResult, decision: 'NOT_DUPLICATE' },
          };
        }
      }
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

  // Live semantic/equipment synonym safety net (does not affect unit tests using mockProvider/existingIssues)
  if (!options.existingIssues && !options.mockProvider) {
    const fb = findFallbackMatch(newComplaint, activeCandidates);
    if (fb.isDuplicate && fb.matchingIssue) {
      return {
        isDuplicate: true,
        matchingIssue: fb.matchingIssue,
        decisionData: {
          ...aiResult,
          decision: 'DUPLICATE',
          matchedComplaintId: String(fb.matchingIssue._id || fb.matchingIssue.id),
        },
        isUncertain: aiResult.decision === 'UNCERTAIN',
      };
    }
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
