import { nextId } from '../lib/ids.js';

export const defaultPhases = [
  { name: 'Pre-Design / Programming',     defaultDurationWeeks: 4 },
  { name: 'Schematic Design',             defaultDurationWeeks: 6 },
  { name: 'Design Development',           defaultDurationWeeks: 8 },
  { name: 'Construction Documents',       defaultDurationWeeks: 12 },
  { name: 'Permitting',                   defaultDurationWeeks: 8 },
  { name: 'Bidding / Negotiation',        defaultDurationWeeks: 4 },
  { name: 'Construction Administration',  defaultDurationWeeks: 26 },
  { name: 'Closeout',                     defaultDurationWeeks: 4 },
];

export const milestoneLibrary = [
  { name: 'SD Submittal' },
  { name: 'DD Submittal' },
  { name: '50% CD' },
  { name: '100% CD / Permit Set' },
  { name: 'Bid Set' },
  { name: 'NTP' },
  { name: 'Substantial Completion' },
  { name: 'Final Completion' },
];

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const toIsoDate = (d) => {
  if (!d) return null;
  const dt = d instanceof Date ? d : new Date(d);
  return dt.toISOString().slice(0, 10);
};

export function newProject({ name = 'Untitled Project', startDate } = {}) {
  const start = startDate ? new Date(startDate) : new Date();
  start.setHours(0, 0, 0, 0);

  const items = [];
  let cursor = new Date(start);
  const seedItems = [];
  defaultPhases.forEach((phase, i) => {
    const phaseStart = new Date(cursor);
    const phaseEnd = new Date(cursor.getTime() + phase.defaultDurationWeeks * 7 * MS_PER_DAY);
    seedItems.push({
      id: nextId(seedItems),
      type: 'phase',
      name: phase.name,
      startDate: toIsoDate(phaseStart),
      endDate: toIsoDate(phaseEnd),
      parentId: null,
      sortOrder: i,
      status: 'in_progress',
      progress: 0,
      wbsCode: String(i + 1),
      description: '',
      isManualCritical: false,
    });
    cursor = phaseEnd;
  });
  items.push(...seedItems);

  return {
    meta: {
      name,
      projectNumber: '',
      client: '',
      address: '',
      architect: '',
      principal: '',
      contractDate: null,
      targetCompletion: toIsoDate(cursor),
    },
    items,
    dependencies: [],
    baselines: [],
    settings: {
      columnVisibility: {},
      viewMode: 'master',
    },
  };
}
