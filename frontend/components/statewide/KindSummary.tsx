'use client';

/**
 * Headline cards and budget detail for each measure kind. Household gains
 * and losses use the gain (green) and loss (red) card styles; budget
 * figures stay neutral, since a change in state revenue or spending is not
 * a gain or loss to a household.
 */

import {
  formatCompactCount,
  formatCompactUSD,
  formatCount,
  formatPercent,
  formatShare,
  formatUSD,
  formatUSDWithSign,
} from '@/lib/format';
import {
  CORE_METRICS as C,
  INCOME_TAX_METRICS as IT,
  MEDICAID_METRICS as MC,
  SCHOOL_MEALS_METRICS as SM,
  TABOR_REFUND_METRICS as TR,
  stateCostCentral,
  type Metrics,
} from '@/lib/metrics';
import { TOP_TAIL_ID } from '@/lib/figureBasis';
import { topTailFor, useManifest, type Manifest } from '@/lib/measures';
import type { Measure } from '@/lib/registry';
import { metric } from '@/lib/results';
import { MethodsLink } from '../MethodsLink';
import { StatCard } from '../ui';

const DASH = '—';

/**
 * Participation rates are fractions in the data contract (0.79 = 79%);
 * read anything above 1.5 as already in percent, in case a run reports it so.
 */
export const asPercent = (v: number) => (Math.abs(v) <= 1.5 ? v * 100 : v);

/** Students newly qualifying for free meals, scaled to public enrollment when the scale exists. */
export function newlyFreeStudents(metrics: Metrics): { scaled: number | null; model: number | null } {
  const model = metric(metrics, SM.childrenNewlyFreeModel);
  const scale = metric(metrics, SM.enrollmentScale);
  return { model, scaled: model !== null && scale !== null ? model * scale : model };
}
const show = (value: number | null, f: (v: number) => string) => (value === null ? DASH : f(value));
// Model estimates: three significant digits.
const money = (v: number) => formatCompactUSD(v, { sig3: true });
const signedMoney = (v: number) => formatCompactUSD(v, { sig3: true, sign: true });

/** Average change in household net income. Statewide headline cards stay
 *  neutral for every measure; gain and loss colors mark individual
 *  households' changes on the household tab. */
function AverageChangeCard({ metrics }: { metrics: Metrics }) {
  const avg = metric(metrics, C.avgHouseholdNetIncomeChange);
  const total = metric(metrics, C.netIncomeChangeTotal);
  return (
    <StatCard
      label="Average change in household net income"
      value={show(avg, (v) => `${formatUSDWithSign(v)}/year`)}
      detail={total === null ? undefined : `Over all households; ${signedMoney(total)} in total`}
    />
  );
}

/** Shares of households whose net income rises or falls (neutral card). */
function GainingLosingCard({ metrics }: { metrics: Metrics }) {
  const winners = metric(metrics, C.winnersRate);
  const losers = metric(metrics, C.losersRate);
  return (
    <StatCard
      label="Households gaining / losing"
      value={
        winners === null || losers === null
          ? DASH
          : `${formatPercent(winners)} / ${formatPercent(losers)}`
      }
      detail="Net income up or down by more than $1"
    />
  );
}

/**
 * Note for the paying-more and paying-less counts: how the model's number of
 * $1 million-plus returns compares with the IRS count, from the manifest. Null
 * for measures without those counts and states without a comparison.
 */
export function highEarnerNote(measure: Measure, manifest: Manifest | null | undefined): React.ReactNode {
  // The income tax measures are the ones that change tax on these returns, and
  // the ones the Methodology tab compares with IRS data.
  if (measure.kind !== 'income_tax') return null;
  const state = topTailFor(manifest?.top_tail, measure.state);
  const ratio = state?.coverage?.returns_1m_plus;
  if (!state || ratio === undefined || !Number.isFinite(ratio)) return null;
  const filerYear = state.filer_year ?? state.model_year;
  return (
    <>
      The model has {ratio.toFixed(2)} times the IRS count of {measure.state_name} returns with
      income of $1 million or more ({filerYear ? `${filerYear} ` : ''}model data, {state.soi_year} IRS
      data). The counts above are not adjusted for this.{' '}
      <MethodsLink targetId={TOP_TAIL_ID}>See the comparison</MethodsLink>
    </>
  );
}

export function KindHeadlineCards({ measure, metrics }: { measure: Measure; metrics: Metrics }) {
  const { data: manifest } = useManifest();
  const m = metrics;
  switch (measure.kind) {
    case 'income_tax': {
      const more = metric(m, IT.taxUnitsPayingMore);
      const less = metric(m, IT.taxUnitsPayingLess);
      return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            highlight
            label="Change in individual income tax revenue"
            value={show(metric(m, C.stateBudgetImpact), signedMoney)}
            detail="Positive means the state collects more"
          />
          <GainingLosingCard metrics={m} />
          <StatCard
            label="Tax returns paying more / less"
            value={
              more === null || less === null
                ? DASH
                : `${formatCompactCount(more)} / ${formatCompactCount(less)}`
            }
            detail="Returns whose state income tax rises or falls (a joint return counts once)"
            footnote={more === null || less === null ? null : highEarnerNote(measure, manifest)}
          />
        </div>
      );
    }
    case 'tabor_refund': {
      const recipients = metric(m, TR.refundRecipientsBaseline);
      return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            highlight
            label="Sales tax refunds not paid"
            value={show(metric(m, C.stateBudgetImpact), money)}
            detail="Revenue the state keeps if the measure passes"
          />
          <AverageChangeCard metrics={m} />
          <StatCard
            label="Refunds under current law"
            value={show(metric(m, TR.refundTotalBaseline), money)}
            detail={
              recipients === null
                ? undefined
                : `${formatCount(recipients)} returns; ${show(
                    metric(m, TR.avgRefundBaseline),
                    formatUSD,
                  )} per return on average`
            }
          />
        </div>
      );
    }
    case 'school_meals': {
      const students = newlyFreeStudents(m);
      const { annual, biennium } = stateCostCentral(m);
      return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            highlight
            label="State cost per year"
            value={show(annual, money)}
            detail={biennium === null ? undefined : `${money(biennium)} per two-year budget`}
          />
          <StatCard
            label="Students newly qualifying for free meals"
            value={show(students.scaled, formatCount)}
            detail="Students who would pay full or reduced price under current law"
          />
          <StatCard
            label="Value of meals to families per year"
            value={show(metric(m, C.netIncomeChangeTotal), money)}
            detail="Meals newly served free"
          />
        </div>
      );
    }
    case 'medicaid':
      // The Medicaid scenario has its own coverage view (CoverageStatewide).
      return null;
  }
}

export interface DetailRow {
  label: string;
  value: string;
}

/** Kind-specific rows for the budget section's detail table. */
export function kindDetailRows(measure: Measure, metrics: Metrics): DetailRow[] {
  const m = metrics;
  switch (measure.kind) {
    case 'income_tax': {
      const baseline = metric(m, IT.baselineStateIncomeTax);
      const change = metric(m, C.stateRevenueImpact);
      return [
        { label: 'State income tax under current law', value: show(baseline, money) },
        {
          label: 'Change as a share of current-law income tax',
          value:
            baseline && change !== null ? formatPercent((change / baseline) * 100, 1, { sign: true }) : DASH,
        },
        {
          // Exceeds 100% when returns below $1 million pay less in total, so the label says so
          label: 'Share of the change from returns with income of $1 million or more (over 100% when returns below $1 million pay less in total)',
          value: show(metric(m, IT.revenueShareAgi1mPlus), (v) => formatShare(v)),
        },
        {
          label: 'Average tax change, returns paying more',
          value: show(metric(m, IT.avgTaxChangePayingMore), formatUSDWithSign),
        },
        {
          label: 'Average tax change, returns paying less',
          value: show(metric(m, IT.avgTaxChangePayingLess), formatUSDWithSign),
        },
      ];
    }
    case 'tabor_refund':
      return [
        { label: 'Sales tax refunds under current law', value: show(metric(m, TR.refundTotalBaseline), money) },
        {
          label: 'Recipients under current law',
          value: show(metric(m, TR.refundRecipientsBaseline), formatCount),
        },
        { label: 'Average refund per recipient', value: show(metric(m, TR.avgRefundBaseline), formatUSD) },
      ];
    case 'school_meals':
      return [];
    case 'medicaid':
      return [
        {
          label: 'Change in total Medicaid spending',
          value: show(metric(m, MC.medicaidCostChange), signedMoney),
        },
        { label: 'State share', value: show(metric(m, MC.medicaidStateCostChange), signedMoney) },
        { label: 'Federal share', value: show(metric(m, MC.medicaidFederalCostChange), signedMoney) },
        {
          label: 'Change in marketplace premium tax credits',
          value: show(metric(m, MC.ptcChange), signedMoney),
        },
        {
          label: 'People losing Medicaid whose premium tax credit rises',
          value: show(metric(m, MC.gainingPtc), formatCount),
        },
      ];
  }
}

export { DASH, show, money, signedMoney };
