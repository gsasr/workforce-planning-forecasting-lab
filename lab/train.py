import csv
import hashlib
import io
import json
import math
import random
from collections import defaultdict
from datetime import date
from pathlib import Path
from statistics import mean

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SEED = 6142
UNITS = ("Campinas", "Recife", "Curitiba", "Goiânia")
HORIZONS = (1, 3, 6, 12)
MODELS = ("naive", "seasonal", "moving", "trend", "ridge", "boost")
FEATURES = ("last", "mean3", "mean12", "lag12", "momentum", "sinMonth", "cosMonth", "time")
SINE = (0., .5, .866025403784, 1., .866025403784, .5, 0., -.5, -.866025403784, -1., -.866025403784, -.5)
COSINE = SINE[3:] + SINE[:3]


def generate(seed=SEED):
    rng = random.Random(seed)
    shared = [rng.gauss(0, 1) for _ in range(84)]
    data = {}
    for unit, name in enumerate(UNITS):
        rows = []
        level = (6800, 4500, 5600, 3900)[unit]
        local = 0
        capacity_signal = level
        for t in range(84):
            m = t % 12
            local = .54 * local + rng.gauss(0, .055 + .012 * unit)
            season = (.11 + .017 * unit) * math.cos(2 * math.pi * (m - 10 + unit) / 12)
            shock = {14: -.21, 15: -.16, 29: .22, 57: -.19, 74: .25, 75: .14, 80: -.23}.get(t, 0)
            regime = (max(t - 43 - 3 * unit, 0) * (.004 - .002 * unit)) + (.12 if t >= 66 and unit == 1 else 0)
            trend = (.0035 + unit * .0008) * t
            demand = round(level * math.exp(trend + season + local + .045 * shared[t] + shock + regime + .03 * math.sin(t / 4)**2))
            productivity = (3.3 + .28 * unit) * (1 + .09 * (t >= 48 + unit * 3)) * (1 + rng.gauss(0, .035))
            absent = min(.23, max(.02, .07 + .022 * math.sin(t * .6 + unit) + rng.gauss(0, .014) + .07 * (t == 80)))
            fte = round(capacity_signal / (160 * .84 * (1 - .075) * (3.4 + .27 * unit)), 1)
            capacity_signal = .80 * capacity_signal + .20 * demand
            paid = fte * 160
            productive = paid * .84 * (1 - absent)
            installed = round(paid * .87 * productivity)
            overtime = min(paid * .15, max(0, demand / productivity - productive))
            filled = round(min(demand, installed, (productive + overtime) * productivity))
            cost_fte = (4780 + 310 * unit) * 1.055 ** (t // 12)
            rows.append(dict(month=date(2019 + t // 12, m + 1, 1).isoformat()[:7],
                             unit=name, demand=None if (t + 7 * unit) % 31 == 6 else demand,
                             served=filled, revenue=round(filled * (66 + 3 * unit) * 1.038 ** (t // 12), 2),
                             headcount=math.ceil(fte * 1.09), fte=fte, paid_hours=paid,
                             productive_hours=round(productive, 2), productivity=round(productivity, 4),
                             absence=None if (t + unit) % 23 == 8 else round(absent, 4),
                             overtime_hours=round(overtime, 2), installed_orders=installed,
                             personnel_cost=round((fte + 1.5 * overtime / 160) * cost_fte * 1.38, 2),
                             cost_fte=round(cost_fte, 2), raise_rate=.055 if m == 0 and t else 0,
                             season=m + 1, event="shock" if shock else "regime" if t in (43 + 3 * unit, 66) else ""))
        data[name] = rows
    return data


def available(series):
    observed = []
    for value in series:
        # Initial observations are present by design. Later gaps use the last release.
        observed.append(value if value is not None else observed[-1])
    return observed


def inputs(history, horizon):
    anchors = available(history)
    level = mean(anchors[-12:])
    month = (len(history) + horizon - 1) % 12
    x = [anchors[-1] / level, mean(anchors[-3:]) / level, 1.,
         anchors[horizon - 13] / level, (mean(anchors[-3:]) - mean(anchors[-6:-3])) / level,
         SINE[month], COSINE[month], len(history) / 84]
    return level, x


def predict(model, history, h):
    scale, x = inputs(history, h)
    kind = model["kind"]
    if kind == "naive":
        ratio = x[0]
    elif kind == "seasonal":
        ratio = x[3]
    elif kind == "moving":
        ratio = x[1]
    elif kind == "trend":
        # Linear least squares over six observed months.
        last = available(history)[-6:]
        slope = sum((i - 2.5) * v for i, v in enumerate(last)) / 17.5
        ratio = (mean(last) + slope * (2.5 + h)) / scale
    elif kind == "ridge":
        theta = model["params"][h - 1]
        ratio = theta[0] + sum(a * b for a, b in zip(theta[1:], x))
    else:
        intercept, stumps = model["params"][h - 1]
        ratio = intercept + sum(left if x[j] <= threshold else right for j, threshold, left, right in stumps)
    return max(0., scale * ratio)


def fit(series, cutoff):
    models = {k: {"kind": k} for k in MODELS}
    models["ridge"]["params"] = []
    models["boost"]["params"] = []
    for h in range(1, 13):
        samples = [(scale, x, y[t + h]) for y in series.values() for t in range(17, cutoff - h + 1)
                   if y[t + h] is not None for scale, x in [inputs(y[:t + 1], h)]]
        matrix = np.array([v[1] for v in samples])
        target = np.array([y / s for s, _, y in samples])
        design = np.column_stack((np.ones(len(target)), matrix))
        penalty = np.diag([0.] + [.65] * len(FEATURES))
        theta = np.linalg.solve(design.T @ design + penalty, design.T @ target)
        models["ridge"]["params"].append(theta.tolist())
        intercept = float(target.mean())
        residual = target - intercept
        splits = []
        for j in range(matrix.shape[1]):
            for threshold in np.unique(np.quantile(matrix[:, j], [.2, .4, .6, .8])):
                mask = matrix[:, j] <= threshold
                if mask.sum() >= 8 and (~mask).sum() >= 8:
                    splits.append((j, float(threshold), mask))
        masks = np.array([s[2] for s in splits], dtype=float)
        sizes = masks.sum(axis=1)
        stumps = []
        for _ in range(24):
            totals = (masks * residual).sum(axis=1)
            gains = totals**2 / sizes + (residual.sum() - totals)**2 / (len(target) - sizes)
            j, threshold, mask = splits[int(gains.argmax())]
            left, right = float(.14 * residual[mask].mean()), float(.14 * residual[~mask].mean())
            residual -= np.where(mask, left, right)
            stumps.append([j, threshold, left, right])
        models["boost"]["params"].append([intercept, stumps])
    return models


def mase_scale(history):
    deltas = [abs(a - b) for a, b in zip(history[12:], history) if a is not None and b is not None]
    return mean(deltas) if deltas else 0.


def records(series, origins, fitted, target_limit, horizons=range(1, 13)):
    result = []
    for origin in origins:
        for name, values in series.items():
            history = values[:origin + 1]
            denom = mase_scale(history)
            for h in horizons:
                target = origin + h
                if target > target_limit or values[target] is None:
                    continue
                for kind, model in fitted(origin).items():
                    result.append(dict(origin=origin, target=target, h=h, unit=name, model=kind,
                                       actual=values[target], pred=predict(model, history, h), scale=denom))
    return result


def metrics(rows):
    errors = [r["pred"] - r["actual"] for r in rows]
    if not errors:
        return {"n": 0, **dict.fromkeys(("mae", "rmse", "wape", "mase", "bias"), None)}
    denominator = sum(abs(r["actual"]) for r in rows)
    scaled = [abs(e) / r["scale"] for e, r in zip(errors, rows) if r["scale"] > 1e-9]
    return dict(n=len(rows), mae=mean(map(abs, errors)), rmse=math.sqrt(mean(e*e for e in errors)),
                wape=sum(map(abs, errors)) / denominator if denominator > 1e-9 else None,
                mase=mean(scaled) if scaled else None, bias=mean(errors))


def group_metrics(rows):
    grouped = defaultdict(list)
    for r in rows:
        for unit in (r["unit"], "Todas"):
            for h in (r["h"], 0):
                grouped[(r["model"], unit, h)].append(r)
    return [dict(model=k, unit=u, h=h, **metrics(v)) for (k, u, h), v in sorted(grouped.items())]


def by_horizon(rows):
    return mean(metrics([r for r in rows if r["h"] == h])["wape"] for h in HORIZONS)


def residual_vectors(rows):
    aligned = defaultdict(dict)
    for r in rows:
        aligned[r["h"], r["origin"]][r["unit"]] = (r["actual"] - r["pred"]) / r["scale_level"]
    return {h: [[v[u] for u in UNITS] for (key, _), v in sorted(aligned.items())
                if h == key and len(v) == len(UNITS)] for h in range(1, 13)}


def bounds(samples, coverage):
    return [float(v) for v in np.quantile(samples, [(1 - coverage) / 2, (1 + coverage) / 2])]


def with_intervals(rows, draws, series, unit_name=None):
    groups = defaultdict(list)
    for r in rows:
        groups[(r["origin"], r["h"])].append(r)
    result = []
    for (origin, h), group in groups.items():
        subset = [r for r in group if r["unit"] == unit_name] if unit_name else group
        if len(subset) != (1 if unit_name else len(UNITS)):
            continue
        samples = [sum(max(0., r["pred"] + draw[UNITS.index(r["unit"])] * r["scale_level"]) for r in subset)
                   for draw in draws[h]]
        result.append(dict(origin=origin, target=origin+h, h=h, unit=unit_name or "Todas",
                           actual=sum(r["actual"] for r in subset), pred=sum(r["pred"] for r in subset),
                           i80=bounds(samples, .80), i95=bounds(samples, .95),
                           shock=any(series[r["unit"]][origin+h]["event"] == "shock" for r in subset)))
    return result


def interval_metrics(rows):
    result = {}
    for name, alpha in (("i80", .20), ("i95", .05)):
        scores, widths, hits = [], [], []
        for r in rows:
            low, high = r[name]
            y = r["actual"]
            widths.append(high - low)
            hits.append(low <= y <= high)
            scores.append(high - low + (2 / alpha) * (max(low - y, 0) + max(y - high, 0)))
        result[name] = dict(coverage=mean(hits), width=mean(widths), score=mean(scores)) if hits else None
    return dict(n=len(rows), **result)


def annotate(rows, series):
    for r in rows:
        r["scale_level"] = inputs(series[r["unit"]][:r["origin"] + 1], r["h"])[0]
    return rows


def monitor(rows, data):
    # Use one-month observations from the untouched test. Stress variants never enter training.
    base = [r for r in rows if r["h"] == 1]
    output = {}
    for case in ("observed", "demand_pattern", "productivity", "economic_shock"):
        scenario = []
        req_bias = []
        observed_productivity = defaultdict(list)
        for r in base:
            entry = dict(r)
            factor = 1.
            if case == "demand_pattern":
                factor += .22 if r["target"] % 12 < 6 else -.12
            if case == "economic_shock" and 74 <= r["target"] <= 76:
                factor += .38
            productivity = data[r["unit"]][r["target"]]["productivity"]
            productivity_factor = .77 if case == "productivity" else 1.
            observed = productivity * productivity_factor
            start = r["origin"] - 5
            assumed = mean(row["productivity"] for row in data[r["unit"]][start:r["origin"] + 1])
            observed_productivity[r["target"]].append(observed / assumed)
            entry["actual"] *= factor
            req_bias.append(r["pred"] / assumed - entry["actual"] / observed)
            scenario.append(entry)
        windows = []
        for t in sorted({r["target"] for r in scenario}):
            window = [r for r in scenario if t - 2 <= r["target"] <= t]
            if len(window) >= 8:
                point = metrics([dict(r, scale=0) for r in window])
                cover = interval_metrics(window)["i80"]["coverage"]
                windows.append(dict(target=t, wape=point["wape"], coverage=cover,
                                    alert=point["wape"] > .18 or cover < .60))
        drift_months = [month for month, ratios in sorted(observed_productivity.items()) if mean(ratios) < .85]
        sustained = any(b == a + 1 for a, b in zip(drift_months, drift_months[1:]))
        output[case] = dict(point=metrics([dict(r, scale=0) for r in scenario]),
                            interval=interval_metrics(scenario), hours_bias=mean(req_bias), windows=windows,
                            productivity_alert=sustained, productivity_drift_months=drift_months)
    return output


def direct_references(rows, data):
    result = []
    for model, metric in (("ultimo_fte", "fte"), ("ultimo_custo", "personnel_cost")):
        records_ = [dict(model=model, unit=r["unit"], h=r["h"], scale=0,
                         actual=data[r["unit"]][r["target"]][metric],
                         pred=data[r["unit"]][r["origin"]][metric]) for r in rows]
        result.extend(group_metrics(records_))
    return result


def make():
    data = generate()
    series = {u: [r["demand"] for r in rows] for u, rows in data.items()}
    validation = records(series, range(35, 44), lambda o: fit(series, o), 55, HORIZONS)
    scores = {k: by_horizon([r for r in validation if r["model"] == k]) for k in MODELS}
    minimum = min(scores.values())
    winner = next(k for k in MODELS if scores[k] <= minimum * 1.01)
    calibration = annotate(records(series, range(55, 71), lambda o: {winner: fit(series, o)[winner]}, 71), series)
    draws = residual_vectors(calibration)
    frozen = fit(series, 71)
    test = annotate(records(series, range(71, 83), lambda _: frozen, 83, HORIZONS), series)
    intervals = [r for unit in (*UNITS, None) for r in with_intervals([r for r in test if r["model"] == winner], draws, data, unit)]
    coverage = []
    for unit in (*UNITS, "Todas"):
        group = [r for r in intervals if r["unit"] == unit]
        for h in (0, *HORIZONS):
            coverage.append(dict(unit=unit, h=h, **interval_metrics([r for r in group if h in (0, r["h"])])))
    for label, shock in (("Choque", True), ("Outros meses", False)):
        coverage.append(dict(unit=label, h=0, **interval_metrics([r for r in intervals if r["unit"] != "Todas" and r["shock"] == shock])))
    serving = fit(series, 83)
    history = {u: [r["demand"] for r in rows] for u, rows in data.items()}
    policy = {}
    for u, rows in data.items():
        last = rows[-6:]
        policy[u] = dict(fte=mean(r["fte"] for r in last), productivity=mean(r["productivity"] for r in last),
                         absence=mean(r["absence"] for r in last if r["absence"] is not None),
                         cost_fte=rows[-1]["cost_fte"], availability=.84, paid=160, burden=1.38,
                         installed=mean(r["installed_orders"] for r in last))
    fixtures = {k: {u: [predict(model, ys, h) for h in range(1, 13)] for u, ys in history.items()}
                for k, model in serving.items()}
    all_rows = [r for rows in data.values() for r in rows]
    source = io.StringIO(newline="")
    writer = csv.DictWriter(source, all_rows[0].keys(), lineterminator="\n")
    writer.writeheader()
    writer.writerows(all_rows)
    data_bytes = source.getvalue().encode()
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "aranduva.csv").write_bytes(data_bytes)
    pack = dict(schema=1, seed=SEED, winner=winner, models=serving, history=history, policy=policy,
                draws=draws, features=FEATURES, months=[r["month"] for r in all_rows[:84]],
                selection=scores, validation=group_metrics(validation), test=group_metrics(test),
                coverage=coverage, monitor=monitor([r for r in intervals if r["unit"] != "Todas"], data),
                direct=direct_references([r for r in test if r["model"] == winner], data))
    def dump(path, item):
        payload = (json.dumps(item, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()
        path.write_bytes(payload)
        return hashlib.sha256(payload).hexdigest()
    (ROOT / "site").mkdir(exist_ok=True)
    (ROOT / "evidence").mkdir(exist_ok=True)
    model_hash = dump(ROOT / "site" / "lab.json", pack)
    dump(ROOT / "evidence" / "python-predictions.json", fixtures)
    dump(ROOT / "evidence" / "backtest-predictions.json", dict(validation=validation, calibration=calibration, test=test, intervals=intervals))
    dump(ROOT / "evidence" / "manifest.json", dict(schema=1, seed=SEED, data_sha256=hashlib.sha256(data_bytes).hexdigest(),
         artifact_sha256=model_hash, selection_origins=[35, 43], selection_last_target=55,
         calibration_origins=[55, 70], calibration_last_target=71, fixed_test_fit=71, test_last_target=83,
         release_fit=83, calibration_vectors={h: len(v) for h, v in draws.items()}))
    print(winner, scores)
    print("Calibration vectors", {h: len(v) for h, v in draws.items()})


if __name__ == "__main__":
    make()
