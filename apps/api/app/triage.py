"""Build case groups from observed occurrences and persisted workflow history."""


def group_occurrences(entries):
    """Keep a stable anchor for each case and preserve previously worked cases."""
    groups = []
    latest = {}
    for alert, state in sorted(entries, key=lambda pair: (pair[0]["detected_ts"], pair[0]["id"])):
        key = (alert["room_id"], alert.get("kind", "after_hours"))
        group = latest.get(key)
        closed_at = group["closed_at"] if group else None
        if group is None or state.get("version") or (closed_at and alert["detected_ts"] > closed_at):
            history = state.get("history", [])
            closed_at = next((entry["virtual_ts"] for entry in reversed(history)
                              if entry["status"] in ("verified", "inconclusive")), None)
            group = {"occurrences": [], "state": state, "closed_at": closed_at,
                     "previous_id": group["occurrences"][0]["id"] if group else None}
            latest[key] = group
            groups.append(group)
        group["occurrences"].append(alert)
    return sorted(groups, key=lambda group: group["occurrences"][-1]["detected_ts"], reverse=True)


def occurrence_summary(occurrences):
    return {"occurrence_count": len(occurrences),
            "latest_detected_ts": occurrences[-1]["detected_ts"]}


def grouped_alerts(groups):
    return [{**items[-1], "id": items[0]["id"], **occurrence_summary(items)}
            for group in groups if group["state"].get("status") not in ("verified", "inconclusive")
            for items in [group["occurrences"]]]
