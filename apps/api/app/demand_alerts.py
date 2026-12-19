"""Group measured and predicted site-demand breaches using the same saved limit."""
from .clock import parse_timestamp
from .forecast import predicted_breaches
from .simulation import INTERVAL_SECONDS


def _severity(peak, limit):
    return "High" if peak >= limit * 1.25 else "Warning"


def observed_windows(frames, policy, end):
    alerts = []
    streak = []
    for frame in frames:
        stamp = frame["start"]
        kw = sum(frame["actual"])
        if kw <= policy.limit_kw:
            streak = []
            continue
        streak.append({"at": stamp, "kw": kw})
        if len(streak) == policy.consecutive:
            alerts.append({"id": f"observed-{streak[0]['at']}", "kind": "observed",
                           "start": streak[0]["at"], "samples": streak,
                           "peak_kw": max(p["kw"] for p in streak)})
        if len(streak) >= policy.consecutive:
            alert = alerts[-1]
            alert["end"] = stamp + INTERVAL_SECONDS
            alert["peak_kw"] = max(kw, alert["peak_kw"])
            alert["severity"] = _severity(alert["peak_kw"], policy.limit_kw)
            alert["status"] = "Active" if alert["end"] == end else "Recovered"
    return list(reversed(alerts))


def forecast_windows(hours, policy):
    values = [{**hour, "predicted_kw": hour["total_kw"]} for hour in hours]
    alerts = []
    for window in predicted_breaches(values, policy.limit_kw):
        samples = [{"at": int(parse_timestamp(h["starts_at"]).timestamp()), "kw": h["predicted_kw"]}
                   for h in values if window["starts_at"] <= h["starts_at"] < window["ends_at"]]
        alerts.append({"id": f"forecast-{samples[0]['at']}", "kind": "forecast", "status": "Predicted",
                       "start": samples[0]["at"], "end": int(parse_timestamp(window["ends_at"]).timestamp()),
                       "peak_kw": window["peak_kw"], "severity": _severity(window["peak_kw"], policy.limit_kw),
                       "samples": samples})
    return alerts
