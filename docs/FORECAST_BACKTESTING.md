# MediBridge — Reproducible Forecast Backtesting Report

> **Provenance Notice (`SIMULATED`):** All backtesting metrics below are computed deterministically over the synthetic 90-day consumption dataset produced by `buildSyntheticDataset()` (`scripts/seed/dataset.ts`, `scenarioAsOf = 2026-12-06T00:00:00.000Z`). No operational inventory, replenishment recommendation, or database table is mutated.

## 1. Methodology & Reproducibility

- **Implementation:** `runForecastBacktest()` in [`src/domain/forecasting/backtest.ts`](../src/domain/forecasting/backtest.ts) (pure, side-effect-free).
- **Reproducible runner:** `npm run backtest` ([`scripts/backtest-forecasts.ts`](../scripts/backtest-forecasts.ts)) + automated unit test suite [`tests/unit/forecast-backtesting.test.ts`](../tests/unit/forecast-backtesting.test.ts).
- **Leakage prevention:** Every walk-forward prediction at origin date $t$ passes `asOfDate = t` into `normalizeConsumptionHistory()`, which strictly admits completed observations with `obs.date < t`. No future observations ever enter training features.
- **Missing-day discipline:** Consistent with [`IMPLEMENTATION_CONTRACT.md`](./IMPLEMENTATION_CONTRACT.md) and [`ALGORITHMS.md`](./ALGORITHMS.md), omitted or `null` consumption dates are never coerced to zero during either fitting or error scoring.
- **Evaluated production methods vs. baselines:**
  - `ROLLING_AVERAGE` (default `rollingWindowDays = 7`)
  - `EXPONENTIAL_SMOOTHING` (default `smoothingAlpha = 0.3`, `smoothingInitWindow = 3`)
  - `NAIVE_LAST_VALUE` baseline (most recent valid observation strictly prior to $t$)
  - `EXPANDING_MEAN` baseline (cumulative mean of all valid observations strictly prior to $t$)
- **Error metrics:**
  - **MAE** (Mean Absolute Error)
  - **RMSE** (Root Mean Squared Error)
  - **WMAPE (%)** ($\sum |y_i - \hat{y}_i| / \sum |y_i| \times 100$; `null` when $\sum |y_i| = 0$ to avoid division by zero on intermittent/zero-demand segments)
  - **sMAPE (%)** (Symmetric MAPE with `0` defined when both actual and prediction equal `0`)
  - **Bias (ME)** ($\frac{1}{n}\sum (\hat{y}_i - y_i)$; negative denotes under-forecasting, positive denotes over-forecasting)

## 2. Measured Results on Seeded Synthetic History (84 Series)

### A. Primary Operational Holdout (`holdoutDays = 14`, `evaluationHorizonDays = 7`, `stepDays = 1`)

Matches MediBridge's default 7-day rolling window and 7-day replenishment evaluation horizon across all `84` seeded facility–medicine series (`6,408` daily points, `1,173` forward horizon windows):

| Model | Horizon MAE (7d) | Horizon WMAPE | Horizon Bias | Horizon Skill vs Naive | Daily MAE | Daily RMSE | Daily WMAPE | Daily Bias | Daily Skill vs Expanding Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `ROLLING_AVERAGE` | **0.5183** | **2.27%** | -0.4143 | **+54.15%** | 0.2232 | 0.9510 | 5.34% | -0.0758 | +5.86% |
| `EXPONENTIAL_SMOOTHING` | 0.7405 | 3.24% | -0.3735 | +34.49% | 0.2193 | 0.9054 | 5.24% | -0.0684 | **+7.51%** |
| `NAIVE_LAST_VALUE` | 1.1304 | 4.95% | **-0.2711** | 0.00% | **0.2069** | **0.8853** | **4.95%** | **-0.0496** | +12.74% |
| `EXPANDING_MEAN` | 0.6053 | 2.65% | -0.4895 | +46.45% | 0.2371 | 1.0703 | 5.67% | -0.0896 | 0.00% |

### B. Regime Breakdown (14-Day Holdout, 7-Day Horizon)

Why does `NAIVE_LAST_VALUE` show lower pooled daily MAE while ranking worst (`1.1304`) over 7-day replenishment horizons? Breaking the 84 series into stationary/periodic vs. shifted/surged regimes explains both effects:

1. **Stationary / periodic series (`83 / 84` series, `6,331` daily points, `1,159` horizon windows):**
   - `ROLLING_AVERAGE`: daily `MAE = 0.1483`, `WMAPE = 3.62%`, `Bias = +0.0009` (`+5.18%` daily MAE reduction over `NAIVE_LAST_VALUE` `0.1564`), and horizon `MAE = 0.1001`, `WMAPE = 0.45%` (**`+88.28%` horizon MAE reduction over `NAIVE_LAST_VALUE` `0.8542`**).
   - `EXPONENTIAL_SMOOTHING`: daily `MAE = 0.1514`, `WMAPE = 3.70%` (`+3.20%` over Naive); horizon `MAE = 0.3643`, `WMAPE = 1.63%` (`+57.35%` over Naive).
2. **Shifted / emergency-surge series (`1 / 84` series, `77` daily points, `14` horizon windows):**
   - During a sharp synthetic step-increase inside the holdout window, `EXPONENTIAL_SMOOTHING` (`daily MAE = 5.7968`, `+23.07%` over `EXPANDING_MEAN` `7.5354`) adapts faster than `ROLLING_AVERAGE` (`6.3896`, `+15.21%` over `EXPANDING_MEAN`). Both trailing-weighted methods substantially reduce lag compared to an unweighted all-history mean (`7.5354`, `WMAPE = 64.76%`), while single-day persistence (`4.3636`) jumps earliest on an unsmoothed step-change at the cost of noisy multi-day variance elsewhere.

### C. Longer 28-Day Next-Day Holdout (`holdoutDays = 28`, `evaluationHorizonDays = 1`, `stepDays = 1`)

Across `2,331` next-day points over all `84` series:

| Model | Daily MAE | Daily RMSE | Daily WMAPE | Daily sMAPE | Daily Bias | Skill vs Naive | Skill vs Expanding Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `ROLLING_AVERAGE` | **0.1677** | 0.5000 | **4.06%** | **3.48%** | -0.0206 | **+5.09%** | **+8.31%** |
| `EXPONENTIAL_SMOOTHING` | 0.1807 | **0.4662** | 4.38% | 3.84% | -0.0158 | -2.26% | +1.20% |
| `NAIVE_LAST_VALUE` | 0.1767 | 0.4831 | 4.28% | 3.73% | **-0.0051** | 0.00% | +3.39% |
| `EXPANDING_MEAN` | 0.1829 | 0.6914 | 4.43% | 3.67% | -0.0348 | -3.51% | 0.00% |

## 3. Limitations & Operational Caveats

1. **Synthetic series structure:** Seeded series use low-noise piecewise-constant, periodic, or scenario-step schedules rather than real stochastic hospital dispensing logs (e.g., over-dispersed Poisson/negative-binomial counts, stockout censoring, or seasonal epidemics). Measured WMAPE (`~2–5%`) therefore reflects deterministic prototype fidelity, not expected real-world hospital forecast accuracy.
2. **Unobserved clinical disruptions:** Neither `ROLLING_AVERAGE` nor single exponential smoothing anticipates exogenous shocks (outbreaks, formulary changes, clinic closures) until post-onset consumption is recorded. Replenishment and stockout decisions therefore remain deterministic rule-based calculations backed by explicit safety stocks and confirmed inbound supply schedules rather than automated black-box ML actions.
3. **Intermittent / sparse demand:** Series with sporadic issues (or fewer than `minTrainObservations` valid entries before the holdout boundary) cannot be stably evaluated with short rolling windows and are explicitly surfaced as excluded rather than imputed as zeros.
