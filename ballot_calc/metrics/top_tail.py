"""Top-income coverage against IRS SOI and model revenue changes by AGI band.

The CO, CA and WA income tax measures turn on income above $500k and $1M,
where survey-based microdata are thin. The pipeline tabulates each state's
filers in the dataset's own year (``FILER_YEAR``) and compares them with
IRS SOI Historic Table 2 for the latest published tax year (``SOI``).
"""

from __future__ import annotations

import numpy as np

FILER_YEAR = 2024
SOI_YEAR = 2023
TOP = 1_000_000.0

# IRS SOI Historic Table 2, tax year 2023 (released August 2026), "All
# returns" column, AGI in dollars: https://www.irs.gov/pub/irs-soi/
# 23in06co.xlsx, 23in05ca.xlsx and 23in48wa.xlsx (rows "Number of returns"
# and "Adjusted gross income (AGI)"; columns "$500,000 under $1,000,000"
# and "$1,000,000 or more").
SOI: dict[str, dict[str, float]] = {
    "CO": {
        "returns": 3_086_830,
        "agi": 314_115_675_000,
        "returns_500k_1m": 38_030,
        "agi_500k_1m": 25_370_899_000,
        "returns_1m_plus": 15_610,
        "agi_1m_plus": 47_266_883_000,
    },
    "CA": {
        "returns": 18_482_300,
        "agi": 2_050_805_047_000,
        "returns_500k_1m": 317_160,
        "agi_500k_1m": 213_715_326_000,
        "returns_1m_plus": 132_720,
        "agi_1m_plus": 400_221_114_000,
    },
    "WA": {
        "returns": 3_781_890,
        "agi": 434_342_159_000,
        "returns_500k_1m": 67_020,
        "agi_500k_1m": 44_630_153_000,
        "returns_1m_plus": 23_370,
        "agi_1m_plus": 60_595_722_000,
    },
}
for _figures in SOI.values():
    _figures["agi_above_1m"] = (
        _figures["agi_1m_plus"] - TOP * _figures["returns_1m_plus"]
    )

COVERAGE_KEYS = (
    "returns",
    "agi",
    "returns_500k_1m",
    "agi_500k_1m",
    "returns_1m_plus",
    "agi_1m_plus",
    "agi_above_1m",
)

METRICS: tuple[str, ...] = (
    "soi_coverage_returns_1m_plus",
    "soi_coverage_agi_above_1m",
)


def tabulate(agi, weight) -> dict:
    """Weighted returns and AGI, overall and at $500k-$1M and $1M+."""
    agi = np.asarray(agi, dtype=float)
    weight = np.asarray(weight, dtype=float)
    out = {"returns": float(weight.sum()), "agi": float((weight * agi).sum())}
    for name, low, high in (("500k_1m", 5e5, TOP), ("1m_plus", TOP, np.inf)):
        band = (agi >= low) & (agi < high)
        out[f"returns_{name}"] = float(weight[band].sum())
        out[f"agi_{name}"] = float((weight * agi)[band].sum())
        out[f"records_{name}"] = int(band.sum())
    top = agi >= TOP
    out["agi_above_1m"] = float((weight * (agi - TOP))[top].sum())
    return out


def coverage(model: dict, soi: dict) -> dict:
    """Model / SOI for each tabulated quantity."""
    return {key: model[key] / soi[key] for key in COVERAGE_KEYS}


def revenue_change_by_agi_band(agi, weight, delta) -> dict:
    """Sum weighted tax changes by current-law AGI."""
    agi = np.asarray(agi, dtype=float)
    weight = np.asarray(weight, dtype=float)
    delta = np.asarray(delta, dtype=float)
    below = agi < 5e5
    middle = (agi >= 5e5) & (agi < TOP)
    top = agi >= TOP
    weighted = weight * delta
    return {
        "under_500k": float(weighted[below].sum()),
        "500k_1m": float(weighted[middle].sum()),
        "1m_plus": float(weighted[top].sum()),
    }


def top_tail_metrics(state: str, filers: dict, base: dict, reform: dict):
    """metrics.csv values for one income tax measure-year.

    ``filers`` is ``tabulate`` of the state's filers in ``FILER_YEAR``.
    """
    soi = SOI[state]
    ratios = coverage(filers, soi)
    change = revenue_change_by_agi_band(
        base["tu_agi"],
        base["tu_weight"],
        np.asarray(reform["tu_state_tax"], dtype=float)
        - np.asarray(base["tu_state_tax"], dtype=float),
    )
    metrics = {
        "soi_coverage_returns_1m_plus": ratios["returns_1m_plus"],
        "soi_coverage_agi_above_1m": ratios["agi_above_1m"],
    }
    return metrics, {"revenue_change_by_agi_band": change}


def state_summary(state: str, filers: dict) -> dict:
    """Manifest record of model filers, SOI totals and coverage ratios."""
    soi = SOI[state]
    return {
        "filer_year": FILER_YEAR,
        "soi_year": SOI_YEAR,
        "model_filers": filers,
        "soi": soi,
        "coverage": coverage(filers, soi),
    }
