import { describe, expect, it } from 'vitest';
import {
  Need,
  Resident,
  addLedgerEntry,
  availabilityOverlap,
  computeBalances,
  computeHiveHealth,
  computeReciprocityHealth,
  evaluateSwarm,
  rankHelpers
} from './apicola';

const residents: Resident[] = [
  {
    id: 'asker',
    name: 'Asker',
    location: { lat: 40, lng: -75 },
    skills: ['cooking'],
    resources: [],
    availability: [{ day: 'Saturday', startHour: 8, endHour: 10 }],
    trustScore: 0.9,
    active: true
  },
  {
    id: 'near-tool',
    name: 'Near Tool',
    location: { lat: 40.001, lng: -75.001 },
    skills: ['tool-lending', 'fixing'],
    resources: ['ladder', 'drill'],
    availability: [{ day: 'Saturday', startHour: 9, endHour: 13 }],
    trustScore: 0.95,
    active: true
  },
  {
    id: 'far-tool',
    name: 'Far Tool',
    location: { lat: 40.08, lng: -75.08 },
    skills: ['tool-lending'],
    resources: ['ladder'],
    availability: [{ day: 'Saturday', startHour: 9, endHour: 13 }],
    trustScore: 0.95,
    active: true
  },
  {
    id: 'inactive-tool',
    name: 'Inactive Tool',
    location: { lat: 40, lng: -75 },
    skills: ['tool-lending'],
    resources: ['ladder'],
    availability: [{ day: 'Saturday', startHour: 9, endHour: 13 }],
    trustScore: 1,
    active: false
  }
];

const ladderNeed: Need = {
  id: 'ladder',
  requesterId: 'asker',
  title: 'Need a ladder',
  requiredSkills: ['tool-lending'],
  requiredResources: ['ladder'],
  location: { lat: 40, lng: -75 },
  urgency: 9,
  desiredWindow: { day: 'Saturday', startHour: 10, endHour: 12 },
  honeyCost: 2
};

describe('Apicola waggle dance matching', () => {
  it('computes availability overlap by shared hours', () => {
    expect(availabilityOverlap([{ day: 'Saturday', startHour: 9, endHour: 11 }], ladderNeed.desiredWindow)).toBeCloseTo(0.5);
    expect(availabilityOverlap([{ day: 'Sunday', startHour: 9, endHour: 11 }], ladderNeed.desiredWindow)).toBe(0);
  });

  it('ranks active, skilled, nearby helpers above worse fits', () => {
    const matches = rankHelpers(residents, ladderNeed, []);
    expect(matches.map((match) => match.resident.id)).toEqual(['near-tool', 'far-tool']);
    expect(matches[0].components.skillFit).toBe(1);
    expect(matches[0].components.resourceFit).toBe(1);
    expect(matches[0].totalScore).toBeGreaterThan(matches[1].totalScore);
  });

  it('uses honey balance as a reciprocity nudge', () => {
    const ledger = [
      { id: 'l1', giverId: 'far-tool', receiverId: 'asker', honeyUnits: 8, note: 'many favors', createdAt: '2026-01-01T00:00:00Z' },
      { id: 'l2', giverId: 'asker', receiverId: 'near-tool', honeyUnits: 8, note: 'received favors', createdAt: '2026-01-02T00:00:00Z' }
    ];
    const matches = rankHelpers(residents, ladderNeed, ledger, { maxDistanceKm: 50 });
    const near = matches.find((match) => match.resident.id === 'near-tool');
    const far = matches.find((match) => match.resident.id === 'far-tool');
    expect(near?.components.honeyBalance).toBeGreaterThan(far?.components.honeyBalance ?? 0);
  });
});

describe('Honey Credit ledger', () => {
  it('tracks give and receive balances without money', () => {
    const ledger = addLedgerEntry([], {
      giverId: 'near-tool',
      receiverId: 'asker',
      needId: 'ladder',
      honeyUnits: 2,
      note: 'lent ladder'
    }, '2026-04-01T00:00:00Z');
    expect(ledger[0].id).toBe('ledger-1');
    expect(computeBalances(ledger, ['near-tool', 'asker'])).toEqual({ 'near-tool': 2, asker: -2 });
  });

  it('computes reciprocity health and flags extreme balances', () => {
    const health = computeReciprocityHealth([
      { id: 'l1', giverId: 'near-tool', receiverId: 'asker', honeyUnits: 7, note: 'support', createdAt: '2026-01-01T00:00:00Z' }
    ], residents);
    expect(health.score).toBeLessThan(100);
    expect(health.residentsAtRisk).toContain('near-tool');
    expect(health.residentsAtRisk).toContain('asker');
  });
});

describe('Swarm threshold planner', () => {
  it('deduplicates commitments and reports readiness', () => {
    const readiness = evaluateSwarm({ id: 'cleanup', title: 'Alley cleanup', threshold: 2, commitments: ['asker', 'asker', 'near-tool'] }, residents);
    expect(readiness.ready).toBe(true);
    expect(readiness.committedCount).toBe(2);
    expect(readiness.status).toBe('ready');
  });

  it('filters commitments below minimum trust', () => {
    const readiness = evaluateSwarm({ id: 'guard', title: 'Welcome circle', threshold: 2, commitments: ['asker', 'far-tool'], minimumTrust: 0.96 }, residents);
    expect(readiness.committedCount).toBe(0);
    expect(readiness.ready).toBe(false);
  });
});

describe('Hive Health dashboard', () => {
  it('reports coverage, bottlenecks, reciprocity, and urgent unmet needs', () => {
    const health = computeHiveHealth(residents, [ladderNeed, { ...ladderNeed, id: 'childcare', requiredSkills: ['childcare'], requiredResources: [], urgency: 10 }], []);
    expect(health.coverageRate).toBeGreaterThan(0);
    expect(health.bottleneckSkills).toContain('childcare');
    expect(health.reciprocity.score).toBe(100);
    expect(health.unmetUrgentNeeds.map((need) => need.id)).toContain('childcare');
  });
});
