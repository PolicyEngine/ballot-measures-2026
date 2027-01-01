import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import AggregateImpact from '../components/AggregateImpact';
import MeasureDashboard from '../components/MeasureDashboard';
import PolicyOverview from '../components/PolicyOverview';
import { parseHashParams } from '../lib/embedding';
import { getMeasure } from '../lib/registry';
import { fixtureFiles, mockDataFiles, renderWithQuery } from './testUtils';

const published = (name: string) => readFileSync(join(__dirname, '../public/data', name), 'utf8');
const manifest = JSON.parse(published('manifest.json'));
const files = { ...fixtureFiles(), 'metrics.csv': published('metrics.csv') };

beforeEach(() => {
  mockDataFiles({ ...files, 'manifest.json': manifest });
});

const cases = [
  ['co-amendment-87', 2027, '84.2K / 2.4M', '2.34'],
  ['ca-prop-3', 2031, '553K / 0', '2.11'],
  ['wa-i-645', 2028, '0 / 59.6K', '2.29'],
  ['wa-i-645', 2029, '0 / 61.5K', '2.29'],
] as const;

async function checkCard(counts: string, ratio: string, state: string) {
  const value = await screen.findByText(counts);
  const card = within(value.closest<HTMLElement>('[data-testid="stat-card"]')!);
  const note = await card.findByTestId('card-footnote');
  expect(note).toHaveTextContent(ratio);
  expect(note).toHaveTextContent(state);
  expect(note).toHaveTextContent('$1 million or more');
  expect(note).toHaveTextContent('2024 model');
  expect(note).toHaveTextContent('2023 IRS');
  expect(note).toHaveTextContent(/counts are unadjusted/i);
  expect(note).toHaveTextContent(/may overstate/i);
  expect(within(note).getByRole('link', { name: /see the comparison/i })).toBeInTheDocument();
}

it.each(cases)('explains Statewide counts for %s in %i', async (slug, year, counts, ratio) => {
  const measure = getMeasure(slug);
  renderWithQuery(<AggregateImpact measure={measure} year={year} />);
  await checkCard(counts, ratio, measure.state_name);
});

it.each(cases.filter(([slug, year]) => getMeasure(slug).headline_year === year))(
  'explains Overview counts for %s in %i',
  async (slug, year, counts, ratio) => {
    const measure = getMeasure(slug);
    renderWithQuery(<PolicyOverview measure={measure} />);
    await checkCard(counts, ratio, measure.state_name);
  },
);

it('scrolls to the IRS comparison and keeps the year and household', async () => {
  window.location.hash = '#year=2029&tab=statewide&income=75000&age=42';
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  try {
    renderWithQuery(<MeasureDashboard slug="wa-i-645" />);
    fireEvent.click(await screen.findByRole('link', { name: /see the comparison/i }));
    const heading = await screen.findByRole('heading', { name: 'Top incomes compared with IRS data' });
    await waitFor(() => expect(scroll.mock.instances).toContain(heading.closest('section')));
    expect(parseHashParams(window.location.hash)).toMatchObject({
      tab: 'validation', year: 2029, income: 75000, age: 42,
    });
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});

it('uses the manifest ratio', async () => {
  const changed = structuredClone(manifest);
  changed.top_tail.CO.coverage.returns_1m_plus = 1.73;
  mockDataFiles({ ...files, 'manifest.json': changed });
  renderWithQuery(<PolicyOverview measure={getMeasure('co-amendment-87')} />);
  await checkCard('84.2K / 2.4M', '1.73', 'Colorado');
});

it.each([undefined, 1, 0.85])('omits the note for missing or low coverage (%s)', async (ratio) => {
  const changed = structuredClone(manifest);
  if (ratio === undefined) delete changed.top_tail;
  else changed.top_tail.CO.coverage.returns_1m_plus = ratio;
  mockDataFiles({ ...files, 'manifest.json': changed });
  renderWithQuery(<PolicyOverview measure={getMeasure('co-amendment-87')} />);
  await screen.findByText('84.2K / 2.4M');
  expect(screen.queryByTestId('card-footnote')).toBeNull();
});

it('omits the note on both Proposition NN tabs', async () => {
  const measure = getMeasure('co-prop-nn');
  const overview = renderWithQuery(<PolicyOverview measure={measure} />);
  await screen.findByText(/per return on average/);
  expect(screen.queryByTestId('card-footnote')).toBeNull();
  overview.unmount();
  renderWithQuery(<AggregateImpact measure={measure} year={2027} />);
  await screen.findAllByTestId('stat-card');
  expect(screen.queryByTestId('card-footnote')).toBeNull();
});
