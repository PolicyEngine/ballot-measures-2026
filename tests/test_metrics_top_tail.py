"""IRS SOI coverage and model revenue by AGI band."""

from __future__ import annotations

import numpy as np
import pytest

from ballot_calc.metrics.top_tail import (
    SOI,
    coverage,
    revenue_change_by_agi_band,
    state_summary,
    tabulate,
)


def test_soi_above_threshold_income():
    for figures in SOI.values():
        assert figures["agi_above_1m"] == pytest.approx(
            figures["agi_1m_plus"] - 1e6 * figures["returns_1m_plus"]
        )
        assert 0 < figures["agi_above_1m"] < figures["agi_1m_plus"]
    # TY2023 Historic Table 2: CO $1M+ returns and AGI.
    assert SOI["CO"]["returns_1m_plus"] == 15_610
    assert SOI["CO"]["agi_1m_plus"] == 47_266_883_000


def test_tabulate_bands():
    agi = np.array([100e3, 600e3, 1.5e6, 3e6])
    weight = np.array([10.0, 2.0, 1.0, 1.0])
    tab = tabulate(agi, weight)
    assert tab["returns"] == 14
    assert tab["returns_500k_1m"] == 2
    assert tab["agi_500k_1m"] == pytest.approx(1.2e6)
    assert tab["returns_1m_plus"] == 2
    assert tab["agi_1m_plus"] == pytest.approx(4.5e6)
    assert tab["agi_above_1m"] == pytest.approx(0.5e6 + 2e6)
    assert tab["records_1m_plus"] == 2


def test_revenue_change_by_agi_band():
    bands = revenue_change_by_agi_band(
        [499_999, 500_000, 999_999, 1_000_000, 2_000_000],
        [2, 3, 1, 4, 5],
        [-10, 20, 30, 40, 50],
    )
    assert bands == {"under_500k": -20, "500k_1m": 90, "1m_plus": 410}


def test_state_summary():
    tab = dict(SOI["CA"])
    summary = state_summary("CA", tab)
    assert set(summary) == {
        "filer_year",
        "soi_year",
        "model_filers",
        "soi",
        "coverage",
    }
    assert summary["filer_year"] == 2024
    assert summary["soi_year"] == 2023
    assert coverage(tab, SOI["CA"])["returns_1m_plus"] == pytest.approx(1.0)
    assert summary["coverage"]["agi_above_1m"] == pytest.approx(1.0)
