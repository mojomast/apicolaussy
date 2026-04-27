export type Skill =
  | 'cooking'
  | 'driving'
  | 'tutoring'
  | 'tool-lending'
  | 'pet-sitting'
  | 'fixing'
  | 'gardening'
  | 'childcare';

export interface Location {
  lat: number;
  lng: number;
}

export interface TimeWindow {
  day: string;
  startHour: number;
  endHour: number;
}

export interface Resident {
  id: string;
  name: string;
  location: Location;
  skills: Skill[];
  resources: string[];
  availability: TimeWindow[];
  trustScore: number; // 0..1
  active: boolean;
}

export interface Need {
  id: string;
  requesterId: string;
  title: string;
  requiredSkills: Skill[];
  requiredResources: string[];
  location: Location;
  urgency: number; // 1..10
  desiredWindow: TimeWindow;
  honeyCost: number;
  fulfilled?: boolean;
}

export interface LedgerEntry {
  id: string;
  giverId: string;
  receiverId: string;
  needId?: string;
  honeyUnits: number;
  note: string;
  createdAt: string;
}

export interface HelperMatch {
  resident: Resident;
  totalScore: number;
  reasons: string[];
  components: {
    distance: number;
    urgency: number;
    skillFit: number;
    resourceFit: number;
    trust: number;
    availability: number;
    honeyBalance: number;
  };
}

export interface SwarmProposal {
  id: string;
  title: string;
  threshold: number;
  commitments: string[];
  minimumTrust?: number;
  dueDate?: string;
}

export interface SwarmReadiness {
  proposal: SwarmProposal;
  committedCount: number;
  threshold: number;
  progress: number;
  ready: boolean;
  missingCommitments: number;
  eligibleCommitments: string[];
  status: 'forming' | 'nearly-ready' | 'ready';
}

export interface ReciprocityHealth {
  balances: Record<string, number>;
  gini: number;
  averageAbsoluteBalance: number;
  residentsAtRisk: string[];
  score: number;
}

export interface HiveHealth {
  coverageRate: number;
  averageMatchScore: number;
  bottleneckSkills: Skill[];
  reciprocity: ReciprocityHealth;
  unmetUrgentNeeds: Need[];
  activeResidentRate: number;
  overallScore: number;
}

export const ALL_SKILLS: Skill[] = [
  'cooking',
  'driving',
  'tutoring',
  'tool-lending',
  'pet-sitting',
  'fixing',
  'gardening',
  'childcare'
];

const clamp = (value: number, min = 0, max = 1): number => Math.min(max, Math.max(min, value));

export function distanceKm(a: Location, b: Location): number {
  const radiusKm = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * radiusKm * Math.asin(Math.sqrt(h));
}

export function availabilityOverlap(a: TimeWindow[], desired: TimeWindow): number {
  const sameDay = a.filter((window) => window.day.toLowerCase() === desired.day.toLowerCase());
  if (sameDay.length === 0) return 0;

  const desiredLength = Math.max(0.25, desired.endHour - desired.startHour);
  const overlapHours = sameDay.reduce((sum, window) => {
    const overlap = Math.max(0, Math.min(window.endHour, desired.endHour) - Math.max(window.startHour, desired.startHour));
    return sum + overlap;
  }, 0);

  return clamp(overlapHours / desiredLength);
}

export function computeBalances(entries: LedgerEntry[], residentIds: string[] = []): Record<string, number> {
  const balances: Record<string, number> = Object.fromEntries(residentIds.map((id) => [id, 0]));

  for (const entry of entries) {
    if (entry.honeyUnits < 0) throw new Error('Honey units must be non-negative');
    balances[entry.giverId] = (balances[entry.giverId] ?? 0) + entry.honeyUnits;
    balances[entry.receiverId] = (balances[entry.receiverId] ?? 0) - entry.honeyUnits;
  }

  return balances;
}

export function addLedgerEntry(
  ledger: LedgerEntry[],
  entry: Omit<LedgerEntry, 'id' | 'createdAt'>,
  createdAt = new Date().toISOString()
): LedgerEntry[] {
  if (entry.giverId === entry.receiverId) throw new Error('A resident cannot give honey credits to themselves');
  if (entry.honeyUnits <= 0) throw new Error('Honey units must be positive');
  return [
    ...ledger,
    {
      ...entry,
      id: `ledger-${ledger.length + 1}`,
      createdAt
    }
  ];
}

function setFit(required: string[], offered: string[]): number {
  if (required.length === 0) return 1;
  const offeredSet = new Set(offered.map((item) => item.toLowerCase()));
  const matches = required.filter((item) => offeredSet.has(item.toLowerCase())).length;
  return matches / required.length;
}

function honeyBalanceFit(balance: number): number {
  // People with negative balances have recently received help and are nudged to reciprocate.
  // Very positive balances are still eligible, but do not dominate the matching queue.
  return clamp(0.55 - balance / 20, 0.15, 1);
}

export function rankHelpers(
  residents: Resident[],
  need: Need,
  ledger: LedgerEntry[],
  options: { maxDistanceKm?: number; weights?: Partial<Record<keyof HelperMatch['components'], number>> } = {}
): HelperMatch[] {
  const maxDistanceKm = options.maxDistanceKm ?? 8;
  const weights = {
    distance: 0.15,
    urgency: 0.1,
    skillFit: 0.28,
    resourceFit: 0.12,
    trust: 0.15,
    availability: 0.15,
    honeyBalance: 0.05,
    ...options.weights
  } satisfies Record<keyof HelperMatch['components'], number>;
  const totalWeight = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
  const balances = computeBalances(ledger, residents.map((resident) => resident.id));

  return residents
    .filter((resident) => resident.id !== need.requesterId && resident.active)
    .map((resident) => {
      const km = distanceKm(resident.location, need.location);
      const components: HelperMatch['components'] = {
        distance: clamp(1 - km / maxDistanceKm),
        urgency: clamp(need.urgency / 10),
        skillFit: setFit(need.requiredSkills, resident.skills),
        resourceFit: setFit(need.requiredResources, resident.resources),
        trust: clamp(resident.trustScore),
        availability: availabilityOverlap(resident.availability, need.desiredWindow),
        honeyBalance: honeyBalanceFit(balances[resident.id] ?? 0)
      };
      const totalScore = Object.entries(components).reduce(
        (sum, [key, value]) => sum + value * weights[key as keyof HelperMatch['components']],
        0
      ) / totalWeight;
      const reasons = [
        `${Math.round(components.skillFit * 100)}% skill fit`,
        `${Math.round(components.resourceFit * 100)}% resource fit`,
        `${km.toFixed(1)} km away`,
        `${Math.round(components.availability * 100)}% availability overlap`,
        `trust ${Math.round(components.trust * 100)}%`
      ];

      return { resident, totalScore, reasons, components };
    })
    .filter((match) => {
      const requiresSkills = need.requiredSkills.length > 0;
      const requiresResources = need.requiredResources.length > 0;
      if (!requiresSkills && !requiresResources) return true;
      return (requiresSkills && match.components.skillFit > 0) || (requiresResources && match.components.resourceFit > 0);
    })
    .sort((a, b) => b.totalScore - a.totalScore);
}

export function giniCoefficient(values: number[]): number {
  if (values.length === 0) return 0;
  const absolute = values.map(Math.abs).sort((a, b) => a - b);
  const total = absolute.reduce((sum, value) => sum + value, 0);
  if (total === 0) return 0;
  const weighted = absolute.reduce((sum, value, index) => sum + (index + 1) * value, 0);
  return (2 * weighted) / (absolute.length * total) - (absolute.length + 1) / absolute.length;
}

export function computeReciprocityHealth(
  entries: LedgerEntry[],
  residents: Resident[],
  riskThreshold = 6
): ReciprocityHealth {
  const balances = computeBalances(entries, residents.map((resident) => resident.id));
  const balanceValues = residents.map((resident) => balances[resident.id] ?? 0);
  const gini = giniCoefficient(balanceValues);
  const averageAbsoluteBalance =
    balanceValues.reduce((sum, balance) => sum + Math.abs(balance), 0) / Math.max(1, balanceValues.length);
  const residentsAtRisk = residents
    .filter((resident) => Math.abs(balances[resident.id] ?? 0) >= riskThreshold)
    .map((resident) => resident.id);
  const score = Math.round(clamp(1 - gini * 0.65 - averageAbsoluteBalance / (riskThreshold * 4)) * 100);

  return { balances, gini, averageAbsoluteBalance, residentsAtRisk, score };
}

export function evaluateSwarm(proposal: SwarmProposal, residents: Resident[] = []): SwarmReadiness {
  const knownResidents = new Map(residents.map((resident) => [resident.id, resident]));
  const eligibleCommitments = proposal.commitments.filter((id, index, all) => {
    if (all.indexOf(id) !== index) return false;
    const resident = knownResidents.get(id);
    if (!resident) return true;
    return resident.active && resident.trustScore >= (proposal.minimumTrust ?? 0);
  });
  const committedCount = eligibleCommitments.length;
  const progress = proposal.threshold <= 0 ? 1 : clamp(committedCount / proposal.threshold);
  const ready = committedCount >= proposal.threshold;
  const missingCommitments = Math.max(0, proposal.threshold - committedCount);
  const status: SwarmReadiness['status'] = ready ? 'ready' : progress >= 0.75 ? 'nearly-ready' : 'forming';

  return { proposal, committedCount, threshold: proposal.threshold, progress, ready, missingCommitments, eligibleCommitments, status };
}

export function computeHiveHealth(residents: Resident[], needs: Need[], ledger: LedgerEntry[]): HiveHealth {
  const activeResidents = residents.filter((resident) => resident.active);
  const matchLists = needs.filter((need) => !need.fulfilled).map((need) => rankHelpers(residents, need, ledger));
  const coveredNeeds = matchLists.filter((matches) => matches.length > 0 && matches[0].totalScore >= 0.45).length;
  const openNeeds = needs.filter((need) => !need.fulfilled);
  const coverageRate = openNeeds.length === 0 ? 1 : coveredNeeds / openNeeds.length;
  const topScores = matchLists.flatMap((matches) => (matches[0] ? [matches[0].totalScore] : []));
  const averageMatchScore = topScores.length === 0 ? 1 : topScores.reduce((sum, score) => sum + score, 0) / topScores.length;

  const demandedSkillCounts = new Map<Skill, number>();
  for (const need of openNeeds) {
    for (const skill of need.requiredSkills) demandedSkillCounts.set(skill, (demandedSkillCounts.get(skill) ?? 0) + 1);
  }
  const suppliedSkillCounts = new Map<Skill, number>();
  for (const resident of activeResidents) {
    for (const skill of resident.skills) suppliedSkillCounts.set(skill, (suppliedSkillCounts.get(skill) ?? 0) + 1);
  }
  const bottleneckSkills = [...demandedSkillCounts.entries()]
    .filter(([skill, demand]) => demand > (suppliedSkillCounts.get(skill) ?? 0))
    .sort((a, b) => b[1] - a[1])
    .map(([skill]) => skill);

  const reciprocity = computeReciprocityHealth(ledger, residents);
  const unmetUrgentNeeds = openNeeds.filter((need) => {
    const topScore = rankHelpers(residents, need, ledger)[0]?.totalScore ?? 0;
    return need.urgency >= 8 && topScore < 0.55;
  });
  const activeResidentRate = residents.length === 0 ? 1 : activeResidents.length / residents.length;
  const overallScore = Math.round(
    clamp(coverageRate * 0.3 + averageMatchScore * 0.25 + (reciprocity.score / 100) * 0.25 + activeResidentRate * 0.2) * 100
  );

  return { coverageRate, averageMatchScore, bottleneckSkills, reciprocity, unmetUrgentNeeds, activeResidentRate, overallScore };
}

export const sampleResidents: Resident[] = [
  {
    id: 'maya',
    name: 'Maya',
    location: { lat: 40.7128, lng: -74.006 },
    skills: ['cooking', 'gardening'],
    resources: ['soup pot', 'mulch cart'],
    availability: [{ day: 'Saturday', startHour: 9, endHour: 13 }],
    trustScore: 0.92,
    active: true
  },
  {
    id: 'omar',
    name: 'Omar',
    location: { lat: 40.715, lng: -74.004 },
    skills: ['driving', 'tool-lending', 'fixing'],
    resources: ['ladder', 'pickup truck', 'drill'],
    availability: [{ day: 'Saturday', startHour: 8, endHour: 17 }],
    trustScore: 0.87,
    active: true
  },
  {
    id: 'lin',
    name: 'Lin',
    location: { lat: 40.707, lng: -74.011 },
    skills: ['tutoring', 'childcare'],
    resources: ['math books', 'car seat'],
    availability: [{ day: 'Sunday', startHour: 10, endHour: 15 }],
    trustScore: 0.78,
    active: true
  },
  {
    id: 'rosa',
    name: 'Rosa',
    location: { lat: 40.72, lng: -74.015 },
    skills: ['pet-sitting', 'cooking'],
    resources: ['dog crate'],
    availability: [{ day: 'Saturday', startHour: 12, endHour: 18 }],
    trustScore: 0.66,
    active: false
  }
];

export const sampleNeeds: Need[] = [
  {
    id: 'need-ladder',
    requesterId: 'maya',
    title: 'Borrow a ladder Saturday morning',
    requiredSkills: ['tool-lending'],
    requiredResources: ['ladder'],
    location: sampleResidents[0].location,
    urgency: 8,
    desiredWindow: { day: 'Saturday', startHour: 10, endHour: 12 },
    honeyCost: 1.5
  },
  {
    id: 'need-meal',
    requesterId: 'lin',
    title: 'Two freezer meals for a new parent',
    requiredSkills: ['cooking'],
    requiredResources: [],
    location: sampleResidents[2].location,
    urgency: 6,
    desiredWindow: { day: 'Saturday', startHour: 11, endHour: 14 },
    honeyCost: 3
  }
];

export const sampleLedger: LedgerEntry[] = [
  {
    id: 'ledger-1',
    giverId: 'maya',
    receiverId: 'omar',
    honeyUnits: 2,
    note: 'Meal train contribution',
    createdAt: '2026-04-01T10:00:00Z'
  },
  {
    id: 'ledger-2',
    giverId: 'lin',
    receiverId: 'maya',
    honeyUnits: 1,
    note: 'Tutoring swap',
    createdAt: '2026-04-03T10:00:00Z'
  }
];
