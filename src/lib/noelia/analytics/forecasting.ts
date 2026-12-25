/**
 * NOELIA — DETERMINISTIC FORECASTING WITH TIME-AWARE BACKTESTING.
 *
 * WHY THIS MODULE EXISTS
 *   BEYU already carries recorded financial figures, a scenario engine and
 *   post-hoc metrics, but nothing in the repository could produce a FORECAST and
 *   defend it. A search for "backtest" over `src/` returned zero hits. Without
 *   backtesting, "our model forecasts cash flow" is an assertion about code that
 *   has never been scored against reality.
 *
 *   This module is the smallest thing that can be honest about the future:
 *   transparent statistical baselines, rolled forward over the series' own
 *   history, with the naive model as the thing to beat.
 *
 * WHAT IT WILL NOT DO
 *   • It does not call a model, a provider or the network. It is arithmetic.
 *   • It does not read a database. Callers pass a series; provenance of that
 *     series is the caller's responsibility and is recorded in `inputProvenance`.
 *   • It does not upgrade an estimate to a fact. Every output is `PREDICTED`, and
 *     prediction intervals are labelled as empirical residual quantiles, not
 *     calibrated probabilities.
 *   • It does not touch CAP_POSTING, treasury allocation or Finance OS writes. A
 *     forecast is advisory; it cannot become a journal entry.
 *
 * THE GUARD THAT MATTERS MOST
 *   Backtesting uses an EXPANDING window with a strict origin split: a model
 *   fitted at origin `t` sees points `0..t` and is scored on `t+1..t+h`. It never
 *   sees the point it is predicting. `tests/noelia/forecasting.test.ts` proves
 *   this by perturbing the future and asserting the fitted forecast is unchanged —
 *   a leakage bug is the single easiest way to make a forecasting result look
 *   excellent and be worthless.
 *
 * METHOD SELECTION IS ALLOWED TO SAY "NO"
 *   `verdict` compares the requested method against NAIVE on the same folds. If the
 *   method does not beat the baseline by a documented margin, the report says
 *   `NO_MEASURABLE_IMPROVEMENT` and recommends NAIVE. Complexity is not evidence.
 */

/** Every method here is deterministic and inspectable. No trained weights. */
export const FORECAST_METHODS = ["NAIVE", "SEASONAL_NAIVE", "DRIFT", "SES", "OLS_TREND"] as const;
export type ForecastMethod = (typeof FORECAST_METHODS)[number];

/**
 * Method identity for provenance. Bump when the ARITHMETIC changes, so a stored
 * forecast can never be silently re-interpreted under new maths.
 */
export const FORECAST_MODEL_VERSION = "beyu-deterministic-forecast-v1";

/** Hard bounds. A 10,000-step horizon from 9 observations is not a forecast. */
const MIN_OBSERVATIONS = 8;
const MAX_HORIZON = 60;
const MAX_SEASON_LENGTH = 24;
/** Folds used by the rolling-origin backtest. */
const MAX_FOLDS = 12;
/** Relative MAE reduction required before a method is preferred over NAIVE. */
const MATERIAL_IMPROVEMENT = 0.05;

export type SeriesPoint = {
  /** Period label (e.g. "2026-01" or "FY2026-Q1"). Ordering of the array is authoritative. */
  period: string;
  /** A missing period is `null` — never 0, which would fabricate a measurement. */
  value: number | null;
};

export type ForecastRequest = {
  series: SeriesPoint[];
  horizon: number;
  method: ForecastMethod;
  /** Required for SEASONAL_NAIVE. Must be 2..24. */
  seasonLength?: number;
  /** Optional SES smoothing constant in (0,1). Omitted → fitted by grid search. */
  alpha?: number;
  /** Where the series came from. Recorded verbatim; not interpreted. */
  inputProvenance: "RECORDED" | "ESTIMATED" | "SIMULATED" | "UNKNOWN";
  /** Optional: what the series is, for the report. */
  metric?: string;
};

export type DataQuality = {
  observations: number;
  missing: number;
  /** True when the usable points are contiguous in the supplied order. */
  contiguous: boolean;
  zeroVariance: boolean;
  /** Periods where a value was present but not finite. Counted, never silently dropped. */
  nonFinite: number;
};

export type BacktestMetrics = {
  mae: number;
  rmse: number;
  /** Mean absolute scaled error against the in-sample naive forecast. <1 beats naive. */
  mase: number;
  folds: number;
};

export type BacktestOutcome = {
  method: ForecastMethod;
  metrics: BacktestMetrics | null;
  /** NAIVE baseline measured on the SAME folds. */
  baseline: BacktestMetrics | null;
  /** True when this method's MAE is at least MATERIAL_IMPROVEMENT below the baseline. */
  improvesBaseline: boolean;
  reason: string;
};

export type ForecastOutput = {
  period: string;
  /** Always a PREDICTED value — never presented as recorded. */
  value: number;
  /** Empirical residual quantiles. Absent when residuals could not be computed. */
  interval: { lower: number; upper: number; level: number; basis: "EMPIRICAL_RESIDUAL_QUANTILE" } | null;
};

export type ForecastResult = {
  status: "OK" | "REFUSED";
  /** Present only when status is REFUSED. Empty string otherwise. */
  refusalReason: string;
  /** Literal type: a forecast is never a record. */
  resultClass: "PREDICTED";
  method: ForecastMethod;
  modelVersion: string;
  metric: string | null;
  inputProvenance: ForecastRequest["inputProvenance"];
  inputPeriod: { from: string | null; to: string | null };
  horizon: number;
  dataQuality: DataQuality;
  /** The values used, after the documented cleaning rule. */
  usedValues: number[];
  forecast: ForecastOutput[];
  backtest: BacktestOutcome;
  /** Which method the evidence supports for THIS series. */
  recommendation: { method: ForecastMethod; basis: string };
  assumptions: string[];
  limitations: string[];
};

/* --------------------------------------------------------------------------
 * Data preparation
 * ------------------------------------------------------------------------ */

function prepare(series: SeriesPoint[]): {
  values: number[];
  quality: DataQuality;
  from: string | null;
  to: string | null;
} {
  const values: number[] = [];
  let missing = 0;
  let nonFinite = 0;
  let firstPeriod: string | null = null;
  let lastPeriod: string | null = null;

  for (const point of series) {
    if (point.value === null || point.value === undefined) {
      // A missing period is counted, not interpolated. Interpolation invents a
      // measurement; the limitation is surfaced instead.
      missing += 1;
      continue;
    }
    if (!Number.isFinite(point.value)) {
      nonFinite += 1;
      continue;
    }
    if (firstPeriod === null) firstPeriod = point.period;
    lastPeriod = point.period;
    values.push(point.value);
  }

  let contiguous = true;
  let seenMissing = false;
  for (const point of series) {
    if (point.value === null || point.value === undefined) {
      seenMissing = true;
    } else if (seenMissing) {
      // A null BETWEEN two observations makes the usable sequence non-contiguous;
      // the periods either side are not adjacent in time even though they are
      // adjacent in the filtered array.
      contiguous = false;
    }
  }

  return {
    values,
    from: firstPeriod,
    to: lastPeriod,
    quality: {
      observations: values.length,
      missing,
      contiguous,
      zeroVariance: values.length > 1 && new Set(values).size === 1,
      nonFinite,
    },
  };
}

/* --------------------------------------------------------------------------
 * Methods: fit at an origin, produce h steps ahead
 * ------------------------------------------------------------------------ */

export function fitForecast(input: {
  history: number[];
  horizon: number;
  method: ForecastMethod;
  seasonLength?: number;
  alpha?: number;
}): number[] {
  const { history, horizon, method } = input;
  const n = history.length;
  if (n === 0 || horizon <= 0) return [];

  switch (method) {
    case "NAIVE": {
      const last = history[n - 1];
      return Array.from({ length: horizon }, () => last);
    }
    case "DRIFT": {
      if (n < 2) return Array.from({ length: horizon }, () => history[n - 1]);
      const drift = (history[n - 1] - history[0]) / (n - 1);
      return Array.from({ length: horizon }, (_, index) => history[n - 1] + drift * (index + 1));
    }
    case "SEASONAL_NAIVE": {
      const seasonLength = input.seasonLength ?? 0;
      if (seasonLength < 2 || n < seasonLength) {
        throw new Error(`SEASONAL_NAIVE requires at least one full season of history (seasonLength=${seasonLength}, observations=${n}).`);
      }
      return Array.from({ length: horizon }, (_, index) => history[n - seasonLength + (index % seasonLength)]);
    }
    case "SES": {
      const alpha = input.alpha ?? fitAlpha(history);
      let level = history[0];
      for (let t = 1; t < n; t += 1) level = alpha * history[t] + (1 - alpha) * level;
      return Array.from({ length: horizon }, () => level);
    }
    case "OLS_TREND": {
      if (n < 2) return Array.from({ length: horizon }, () => history[n - 1]);
      const { intercept, slope } = ordinaryLeastSquares(history);
      return Array.from({ length: horizon }, (_, index) => intercept + slope * (n + index));
    }
    default: {
      const exhaustive: never = method;
      throw new Error(`Unsupported forecast method: ${String(exhaustive)}`);
    }
  }
}

/** Ordinary least squares on x = 0..n-1. Closed form; no iterative fitting. */
function ordinaryLeastSquares(values: number[]): { intercept: number; slope: number } {
  const n = values.length;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((total, value) => total + value, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i += 1) {
    numerator += (i - meanX) * (values[i] - meanY);
    denominator += (i - meanX) ** 2;
  }
  const slope = denominator === 0 ? 0 : numerator / denominator;
  return { intercept: meanY - slope * meanX, slope };
}

/** Grid search over a fixed, documented grid — deterministic, never random. */
function fitAlpha(history: number[]): number {
  const grid = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
  let bestAlpha = 0.5;
  let bestError = Number.POSITIVE_INFINITY;
  for (const alpha of grid) {
    let level = history[0];
    let error = 0;
    for (let t = 1; t < history.length; t += 1) {
      error += Math.abs(history[t] - level);
      level = alpha * history[t] + (1 - alpha) * level;
    }
    if (error < bestError) {
      bestError = error;
      bestAlpha = alpha;
    }
  }
  return bestAlpha;
}

/* --------------------------------------------------------------------------
 * Backtesting
 * ------------------------------------------------------------------------ */

function metricsFromErrors(errors: number[], scale: number): BacktestMetrics {
  const folds = errors.length;
  const mae = errors.reduce((total, error) => total + Math.abs(error), 0) / folds;
  const rmse = Math.sqrt(errors.reduce((total, error) => total + error * error, 0) / folds);
  return {
    mae,
    rmse,
    // MASE divides MAE by the in-sample naive MAE. When the scale is 0 (a flat
    // series) MASE is undefined; Infinity is the honest answer: you cannot beat
    // naive on a series that never moved.
    mase: scale === 0 ? Number.POSITIVE_INFINITY : mae / scale,
    folds,
  };
}

/**
 * Naive in-sample MAE used as the MASE denominator.
 *
 * Computed from the FIRST window only (the same window the model first fits on),
 * so the scale is a property of the training history rather than of the test
 * points being scored.
 */
function naiveScale(history: number[]): number {
  if (history.length < 2) return 0;
  let total = 0;
  for (let t = 1; t < history.length; t += 1) total += Math.abs(history[t] - history[t - 1]);
  return total / (history.length - 1);
}

/**
 * Rolling-origin cross-validation with an expanding window.
 *
 * `foldCount` origins are taken at the END of the series so that each fold has at
 * least `MIN_OBSERVATIONS` training points. For each origin the model is fitted on
 * `values[0..origin]` and scored one step ahead on `values[origin+1]` — a strict
 * split, verified by the leakage test.
 */
function backtest(input: {
  values: number[];
  method: ForecastMethod;
  seasonLength?: number;
  alpha?: number;
}): { metrics: BacktestMetrics | null; baseline: BacktestMetrics | null; folds: number } {
  const n = input.values.length;
  const available = n - MIN_OBSERVATIONS;
  if (available < 1) return { metrics: null, baseline: null, folds: 0 };

  const foldCount = Math.min(available, MAX_FOLDS);
  const errors: number[] = [];
  const baselineErrors: number[] = [];
  // Fixed ONCE from the first training window. Recomputing it per fold would make
  // MASE depend on which fold happened to be last, so two runs over the same
  // series could disagree about how good the model is.
  let scale = naiveScale(input.values.slice(0, n - foldCount + 1));

  for (let step = 0; step < foldCount; step += 1) {
    const origin = n - foldCount + step; // index of the LAST training point
    const history = input.values.slice(0, origin + 1);
    const actual = input.values[origin + 1];
    if (history.length < MIN_OBSERVATIONS || actual === undefined) continue;

    try {
      const predicted = fitForecast({
        history,
        horizon: 1,
        method: input.method,
        seasonLength: input.seasonLength,
        alpha: input.alpha,
      });
      if (predicted.length !== 1 || !Number.isFinite(predicted[0])) continue;
      errors.push(actual - predicted[0]);
    } catch {
      // A method that cannot fit at this origin (for example SEASONAL_NAIVE before
      // a full season exists) contributes no fold. It does not invent one.
      continue;
    }

    const naive = fitForecast({ history, horizon: 1, method: "NAIVE" });
    baselineErrors.push(actual - naive[0]);
  }

  if (errors.length === 0) return { metrics: null, baseline: null, folds: 0 };
  return {
    metrics: metricsFromErrors(errors, scale),
    baseline: metricsFromErrors(baselineErrors, scale),
    folds: errors.length,
  };
}

/* --------------------------------------------------------------------------
 * Entry point
 * ------------------------------------------------------------------------ */

function refuse(reason: string, request: ForecastRequest, prepared: ReturnType<typeof prepare>): ForecastResult {
  return {
    status: "REFUSED",
    refusalReason: reason,
    resultClass: "PREDICTED",
    method: request.method,
    modelVersion: FORECAST_MODEL_VERSION,
    metric: request.metric ?? null,
    inputProvenance: request.inputProvenance,
    inputPeriod: { from: prepared.from, to: prepared.to },
    horizon: request.horizon,
    dataQuality: prepared.quality,
    usedValues: prepared.values,
    forecast: [],
    backtest: { method: request.method, metrics: null, baseline: null, improvesBaseline: false, reason: "Not computed: the request was refused." },
    recommendation: { method: request.method, basis: "No recommendation is made from a refused request." },
    assumptions: [],
    limitations: [reason],
  };
}

/**
 * Produce a forecast, its backtest, and an evidence-based recommendation.
 *
 * Refuses — rather than guessing — when the series is too short, the horizon is
 * outside bounds, the method's parameters are invalid, or the series never moved
 * (in which case every method "works" and none is informative).
 */
export function forecast(request: ForecastRequest): ForecastResult {
  const prepared = prepare(request.series);

  if (!Number.isInteger(request.horizon) || request.horizon < 1 || request.horizon > MAX_HORIZON) {
    return refuse(`Horizon must be an integer between 1 and ${MAX_HORIZON}; received ${request.horizon}.`, request, prepared);
  }
  if (prepared.quality.nonFinite > 0) {
    return refuse(
      `${prepared.quality.nonFinite} non-finite value(s) were supplied. A forecast over an undefined number is not a forecast; correct the series first.`,
      request,
      prepared,
    );
  }
  if (prepared.quality.observations < MIN_OBSERVATIONS) {
    return refuse(
      `At least ${MIN_OBSERVATIONS} usable observations are required; ${prepared.quality.observations} were supplied.`,
      request,
      prepared,
    );
  }
  if (prepared.quality.zeroVariance) {
    return refuse(
      "Every supplied observation is identical. No method has information here, and reporting a flat line as a forecast would imply an analysis that did not happen.",
      request,
      prepared,
    );
  }
  if (request.method === "SEASONAL_NAIVE") {
    const seasonLength = request.seasonLength ?? 0;
    if (!Number.isInteger(seasonLength) || seasonLength < 2 || seasonLength > MAX_SEASON_LENGTH) {
      return refuse(
        `SEASONAL_NAIVE requires seasonLength between 2 and ${MAX_SEASON_LENGTH}; received ${seasonLength}.`,
        request,
        prepared,
      );
    }
    if (prepared.quality.observations < seasonLength * 2) {
      return refuse(
        `SEASONAL_NAIVE needs at least two full seasons (${seasonLength * 2} observations) to be backtestable; ${prepared.quality.observations} were supplied.`,
        request,
        prepared,
      );
    }
    if (!prepared.quality.contiguous) {
      // A missing period shifts the seasonal phase, so the "same period last
      // season" identity is false. Refusing is more honest than forecasting on a
      // broken phase.
      return refuse(
        "The series contains missing periods, so the seasonal phase cannot be established. Supply an explicit value for each period (or accept ESTIMATED provenance) before seasonally forecasting.",
        request,
        prepared,
      );
    }
  }
  if (request.alpha !== undefined && (!Number.isFinite(request.alpha) || request.alpha <= 0 || request.alpha >= 1)) {
    return refuse(`SES alpha must be strictly between 0 and 1; received ${request.alpha}.`, request, prepared);
  }

  const values = prepared.values;
  const forecasted = fitForecast({
    history: values,
    horizon: request.horizon,
    method: request.method,
    seasonLength: request.seasonLength,
    alpha: request.alpha,
  });

  const tested = backtest({
    values,
    method: request.method,
    seasonLength: request.seasonLength,
    alpha: request.alpha,
  });

  // In-sample residuals drive the intervals. They describe how wrong this method
  // has been on THIS series — they are not calibrated probabilities and the output
  // says so.
  const inSampleErrors: number[] = [];
  const fittedAlpha = request.method === "SES" ? (request.alpha ?? fitAlpha(values)) : undefined;
  for (let t = MIN_OBSERVATIONS - 1; t < values.length - 1; t += 1) {
    const history = values.slice(0, t + 1);
    try {
      const [predicted] = fitForecast({
        history,
        horizon: 1,
        method: request.method,
        seasonLength: request.seasonLength,
        alpha: fittedAlpha,
      });
      if (Number.isFinite(predicted)) inSampleErrors.push(values[t + 1] - predicted);
    } catch {
      // Skip steps where the method cannot fit; never substitute zero.
    }
  }

  const interval = residualInterval(inSampleErrors);

  const improvesBaseline =
    tested.metrics !== null &&
    tested.baseline !== null &&
    tested.baseline.mae > 0 &&
    (tested.baseline.mae - tested.metrics.mae) / tested.baseline.mae >= MATERIAL_IMPROVEMENT;

  const reason =
    tested.metrics === null || tested.baseline === null
      ? "Backtesting could not produce folds, so no comparison against the naive baseline exists."
      : improvesBaseline
        ? `Backtest MAE ${tested.metrics.mae.toFixed(3)} is at least ${(MATERIAL_IMPROVEMENT * 100).toFixed(0)}% below the naive baseline ${tested.baseline.mae.toFixed(3)} across ${tested.metrics.folds} fold(s).`
        : `Backtest MAE ${tested.metrics.mae.toFixed(3)} does not beat the naive baseline ${tested.baseline.mae.toFixed(3)} by ${(MATERIAL_IMPROVEMENT * 100).toFixed(0)}% across ${tested.metrics.folds} fold(s).`;

  return {
    status: "OK",
    refusalReason: "",
    resultClass: "PREDICTED",
    method: request.method,
    modelVersion: FORECAST_MODEL_VERSION,
    metric: request.metric ?? null,
    inputProvenance: request.inputProvenance,
    inputPeriod: { from: prepared.from, to: prepared.to },
    horizon: request.horizon,
    dataQuality: prepared.quality,
    usedValues: values,
    forecast: forecasted.map((value, index) => ({
      period: `+${index + 1}`,
      value,
      interval: interval
        ? { lower: value + interval.lower, upper: value + interval.upper, level: 0.8, basis: "EMPIRICAL_RESIDUAL_QUANTILE" as const }
        : null,
    })),
    backtest: {
      method: request.method,
      metrics: tested.metrics,
      baseline: tested.baseline,
      improvesBaseline,
      reason,
    },
    recommendation: improvesBaseline
      ? { method: request.method, basis: reason }
      : {
          method: "NAIVE",
          basis: `${reason} The naive model is recommended until this method demonstrates an improvement.`,
        },
    assumptions: [
      "The supplied series is correctly ordered and its period labels are accurate; ordering is taken from the array, not parsed from the labels.",
      "The relationship learned from the backtest window persists over the requested horizon.",
      request.inputProvenance === "RECORDED"
        ? "Inputs are recorded figures as supplied by the caller."
        : `Inputs are ${request.inputProvenance} — the forecast inherits that epistemic status and is weaker than one built on recorded figures.`,
    ],
    limitations: [
      "Forecasts are PREDICTED values, not records. They must never be rendered as actuals or posted to a ledger.",
      ...(interval
        ? ["Intervals are empirical residual quantiles from this method's own historical errors. They are not calibrated probabilities and they assume the error distribution is stable."]
        : ["No interval is reported because insufficient residuals existed to compute one."]),
      ...(prepared.quality.missing > 0
        ? [`${prepared.quality.missing} period(s) had no value and were excluded. Interpolation was NOT performed, so the usable series is not evenly spaced.`]
        : []),
      ...(prepared.quality.contiguous ? [] : ["The usable series is not contiguous; trend and seasonal components may be distorted by the excluded periods."]),
      "This engine is deterministic and univariate. It does not model covariates, regime changes, or events unknown to the series.",
      "Backtesting on a short series produces few folds; treat the metrics as indicative, not as a performance guarantee.",
    ],
  };
}

/** Symmetric 80% empirical interval from residuals. Null when there are too few. */
function residualInterval(errors: number[]): { lower: number; upper: number } | null {
  if (errors.length < 4) return null;
  const sorted = [...errors].sort((a, b) => a - b);
  const quantile = (q: number) => {
    const position = (sorted.length - 1) * q;
    const lowerIndex = Math.floor(position);
    const upperIndex = Math.ceil(position);
    if (lowerIndex === upperIndex) return sorted[lowerIndex];
    const weight = position - lowerIndex;
    return sorted[lowerIndex] * (1 - weight) + sorted[upperIndex] * weight;
  };
  return { lower: quantile(0.1), upper: quantile(0.9) };
}
