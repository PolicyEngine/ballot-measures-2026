import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AggregateImpact from '../components/AggregateImpact';
import MeasureDashboard from '../components/MeasureDashboard';
import PolicyOverview from '../components/PolicyOverview';
import { MEASURE_SLUGS } from '../content/measures';
import publishedManifest from '../public/data/manifest.json';
import { TOP_TAIL_ID } from '../lib/figureBasis';
import { topTailFor, type Manifest } from '../lib/measures';
import { getMeasure } from '../lib/registry';
import { fixtureFiles, mockDataFiles, renderWithQuery } from './testUtils';

const published = publishedManifest as unknown as Manifest;
const NOTE = /times the IRS count/;
const WITH_NOTE = ['co-amendment-87', 'ca-prop-3', 'wa-i-645'];
const views = (slug: string) => {
  const measure = getMeasure(slug);
  return {
    overview: <PolicyOverview measure={measure} />,
    statewide: <AggregateImpact measure={measure} year={measure.headline_year} />,
  };
};
const VIEWS = ['overview', 'statewide'] as const;
const cases = (slugs: readonly string[]) => slugs.flatMap((slug) => VIEWS.map((view) => [slug, view] as const));

const serve = (manifest: Manifest) => mockDataFiles({ ...fixtureFiles(), 'manifest.json': manifest });

beforeEach(() => {
  serve(published);
});

afterEach(() => {
  window.location.hash = '';
});

describe('high-earner note beside the paying more / less counts', () => {
  it.each(cases(WITH_NOTE))('gives the published ratio for %s on the %s tab', async (slug, view) => {
    const measure = getMeasure(slug);
    const state = topTailFor(published.top_tail, measure.state)!;
    renderWithQuery(views(slug)[view]);
    const note = await screen.findByText(NOTE);
    expect(note).toHaveTextContent(
      `The model has ${state.coverage.returns_1m_plus.toFixed(2)} times the IRS count of ${measure.state_name} returns with income of $1 million or more (${state.filer_year} model data, ${state.soi_year} IRS data). The counts above are not adjusted for this.`,
    );
    const card = note.closest<HTMLElement>('[data-testid="stat-card"]')!;
    expect(card).toHaveTextContent('Tax returns paying more / less');
    expect(within(card).getByRole('link', { name: /See the comparison/ })).toBeInTheDocument();
  });

  it('follows the manifest after a data update', async () => {
    const manifest = structuredClone(published);
    topTailFor(manifest.top_tail, 'CO')!.coverage.returns_1m_plus = 1.279;
    serve(manifest);
    renderWithQuery(views('co-amendment-87').overview);
    expect(await screen.findByText(NOTE)).toHaveTextContent('The model has 1.28 times');
  });

  // Proposition NN is in Colorado, which has a comparison, but shows no such counts.
  it.each(cases(MEASURE_SLUGS.filter((s) => !WITH_NOTE.includes(s))))(
    'shows none for %s on the %s tab',
    async (slug, view) => {
      const { client } = renderWithQuery(views(slug)[view]);
      await screen.findAllByTestId('stat-card');
      await waitFor(() => expect(client.isFetching()).toBe(0));
      expect(screen.queryByText(NOTE)).toBeNull();
      expect(screen.queryByTestId('card-footnote')).toBeNull();
    },
  );

  it.each(VIEWS)('shows none on the %s tab when the state has no comparison', async (view) => {
    const manifest = structuredClone(published);
    delete manifest.top_tail!.CO;
    serve(manifest);
    const { client } = renderWithQuery(views('co-amendment-87')[view]);
    await screen.findByText('Tax returns paying more / less');
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(screen.queryByTestId('card-footnote')).toBeNull();
  });

  it('links to the comparison on the Methodology tab', async () => {
    const scrolled = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled(this.id);
    };
    try {
      renderWithQuery(<MeasureDashboard slug="co-amendment-87" />);
      fireEvent.click(await screen.findByRole('link', { name: /See the comparison/ }));
      expect(await screen.findByRole('heading', { name: 'Top incomes compared with IRS data' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Methodology' })).toHaveAttribute('aria-selected', 'true');
      await waitFor(() => expect(scrolled).toHaveBeenCalledWith(TOP_TAIL_ID));
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
