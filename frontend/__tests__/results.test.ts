import { describe, expect, it } from 'vitest';
import parseCSV from '../lib/parseCSV';
import {
  buildDistricts,
  buildStatewide,
  districtNumber,
  foldTopBands,
  metric,
  metricsFor,
  rowsFor,
  type StatewideFiles,
} from '../lib/results';
import { getMeasure } from '../lib/registry';
import { fixtureText } from './testUtils';

const files: StatewideFiles = {
  metrics: parseCSV(fixtureText('metrics.csv')),
  distributional: parseCSV(fixtureText('distributional_impact.csv')),
  winnersLosers: parseCSV(fixtureText('winners_losers.csv')),
  incomeBrackets: parseCSV(fixtureText('income_brackets.csv')),
};

describe('rowsFor and metricsFor', () => {
  it('filter on both measure and year', () => {
    const rows = rowsFor(files.metrics, 'wa-i-645', 2029);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.every((r) => r.measure === 'wa-i-645' && r.year === 2029)).toBe(true);
    expect(rowsFor(files.metrics, 'wa-i-645', 2031)).toEqual([]);
    expect(rowsFor(null, 'wa-i-645', 2028)).toEqual([]);
  });

  it('builds a metric lookup and skips blank values', () => {
    const rows = parseCSV('measure,year,metric,value\nx,2028,a,1.5\nx,2028,b,\nx,2029,a,9\n');
    expect(metricsFor(rows, 'x', 2028)).toEqual({ a: 1.5 });
    expect(metricsFor(rows, 'x', 2030)).toBeNull();
    expect(metric({ a: 1 }, 'b')).toBeNull();
    expect(metric(null, 'a')).toBeNull();
  });
});

function incomeRows(slug: string, year: number) {
  const labels = getMeasure(slug).income_bands.map((band) => band.label);
  return buildStatewide(files, slug, year, labels)!.incomeBrackets!;
}

describe('foldTopBands', () => {
  it('combines the top California bands using the change per household', () => {
    const rows = incomeRows('ca-prop-3', 2031);
    const original = structuredClone(rows);
    const folded = foldTopBands(rows);
    expect(rows).toEqual(original);
    expect(rows).toHaveLength(7);
    expect(folded).toHaveLength(5);
    expect(folded.slice(0, 4)).toEqual(rows.slice(0, 4));
    const top = folded[4];
    expect(top.bracket).toBe('$1M+');
    expect(top.households).toBeCloseTo(1_803_795.8, 1);
    expect(top.losers).toBeCloseTo(53_031.6, 1);
    expect(top.total_change).toBeCloseTo(-5_760_000_000, 0);
    expect(top.average_change).toBeCloseTo(-3_193.27, 2);
  });

  it('preserves every additive column', () => {
    const rows = incomeRows('ca-prop-3', 2031);
    const folded = foldTopBands(rows);
    for (const key of ['households', 'winners', 'losers', 'total_change', 'state_budget_impact'] as const) {
      const sum = (bands: typeof rows) => bands.reduce((total, row) => total + row[key], 0);
      expect(Math.abs(sum(rows) - sum(folded))).toBeLessThan(0.01);
    }
  });

  it('leaves Colorado and incomplete sets of top bands unchanged', () => {
    const co = incomeRows('co-amendment-87', 2027);
    expect(co).toHaveLength(9);
    expect(foldTopBands(co)).toEqual(co);
    const ca = incomeRows('ca-prop-3', 2031);
    for (const missing of ca.slice(-3)) {
      const partial = ca.filter((row) => row !== missing);
      expect(foldTopBands(partial)).toEqual(partial);
    }
  });

  it('uses the first top position and a zero average for an empty band', () => {
    const rows = incomeRows('ca-prop-3', 2031);
    const [a, b, c] = rows.slice(-3).map((row) => ({ ...row, households: 0, total_change: 0 }));
    expect(foldTopBands([rows[0], c, rows[1], a, b])).toEqual([
      rows[0], expect.objectContaining({ bracket: '$1M+', average_change: 0 }), rows[1],
    ]);
  });
});

describe('buildStatewide', () => {
  it.each([
    ['ca-prop-3', 2031],
    ['wa-i-645', 2028],
  ] as const)('keeps all seven %s bands in registry order', (slug, year) => {
    const labels = incomeRows(slug, year).map((row) => row.bracket);
    expect(labels).toHaveLength(7);
    expect(labels).toEqual(getMeasure(slug).income_bands.map((band) => band.label));
    expect(labels.slice(-3)).toEqual(['$1M - $2M', '$2M - $5M', '$5M+']);
  });

  it('assembles one measure-year from the four statewide files', () => {
    const co = getMeasure('co-amendment-87');
    const data = buildStatewide(files, co.slug, 2027, co.income_bands.map((b) => b.label))!;
    expect(data.metrics.state_budget_impact).toBeGreaterThan(0);
    expect(data.deciles?.map((d) => d.decile)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(data.winnersLosers?.deciles).toHaveLength(10);
    const all = data.winnersLosers!.all;
    expect(all.gain_more_5pct + all.gain_less_5pct + all.no_change + all.lose_less_5pct + all.lose_more_5pct).toBeCloseTo(1, 5);
    // Income bands follow the registry's order.
    expect(data.incomeBrackets?.map((b) => b.bracket)).toEqual(co.income_bands.map((b) => b.label));
  });

  it('returns null when metrics.csv has no rows for the measure-year', () => {
    expect(buildStatewide(files, 'co-amendment-87', 2031)).toBeNull();
    expect(buildStatewide({ ...files, metrics: null }, 'co-amendment-87', 2027)).toBeNull();
  });

  it('marks missing sections as null', () => {
    const data = buildStatewide({ ...files, distributional: null, incomeBrackets: null }, 'nd-measure-2', 2028)!;
    expect(data.deciles).toBeNull();
    expect(data.incomeBrackets).toBeNull();
    expect(data.winnersLosers).not.toBeNull();
  });
});

describe('buildDistricts', () => {
  const rows = parseCSV(fixtureText('congressional_districts.csv'));

  it('returns each state’s districts in order', () => {
    expect(buildDistricts(rows, 'co-amendment-87', 2027, 'CO').map((d) => d.district)).toEqual([
      'CO-01',
      'CO-02',
      'CO-03',
      'CO-04',
      'CO-05',
      'CO-06',
      'CO-07',
      'CO-08',
    ]);
    expect(buildDistricts(rows, 'co-prop-nn', 2028, 'CO')).toHaveLength(8);
    // District rows exist only for the Colorado measures.
    expect(buildDistricts(rows, 'ca-prop-3', 2031, 'CA')).toEqual([]);
    expect(buildDistricts(rows, 'nd-measure-2', 2028, 'ND')).toEqual([]);
  });

  it('reads district labels and geoids', () => {
    expect(districtNumber('CO-01')).toBe('1');
    expect(districtNumber('CA-52')).toBe('52');
    expect(districtNumber(801)).toBe('1');
    expect(districtNumber('5310')).toBe('10');
    expect(districtNumber('n/a')).toBe('');
  });
});
