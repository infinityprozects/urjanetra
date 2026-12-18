from datetime import datetime

from .billing import BillInputs, Charge, IST, Tariff, bill_metadata
from .rationing import SLOT_SECONDS, STANDBY_W, baseline_assignments, describe_schedule, valid_schedules

START_MIN = 17 * 60


def remaining_exercise_days(inputs: BillInputs) -> int:
    local_midnight = inputs.month_start
    return sum(
        datetime.fromtimestamp(day, IST).weekday() < 5 and day + START_MIN * 60 >= inputs.as_of
        for day in range(local_midnight, inputs.month_end, 86400)
    )


def scheduled_activity_charge(loads, workdays: int, tariff: Tariff) -> Charge:
    energy = cost = 0.0
    for index, load in enumerate(loads):
        kwh = (load - STANDBY_W) * SLOT_SECONDS * workdays / 3600000
        energy += kwh
        cost += kwh * tariff.rate_paise(START_MIN + index * SLOT_SECONDS // 60)
    return Charge(energy, cost)


def _schedules(inputs: BillInputs, tariff: Tariff):
    workdays = remaining_exercise_days(inputs)
    meter = inputs.month_to_date.rounded() + inputs.remaining_meter.rounded()
    original = baseline_assignments()
    for assignments, loads in valid_schedules():
        add_on = scheduled_activity_charge(loads, workdays, tariff).rounded()
        changed = sum(before != after for before, after in zip(original, assignments))
        moved = sum(before[0] != after[0] for before, after in zip(original, assignments))
        shifted = sum(after[1] - before[1] for before, after in zip(original, assignments))
        yield (meter + add_on, (changed, moved, shifted), assignments, add_on)


def _baseline(schedules):
    return next(item for item in schedules if item[2] == baseline_assignments())


def monthly_bill(inputs: BillInputs, tariff: Tariff) -> dict:
    total, _, _, activities = _baseline(_schedules(inputs, tariff))
    return {
        **bill_metadata(inputs, tariff),
        "month_to_date": inputs.month_to_date.view(),
        "forecast_meter": inputs.remaining_meter.view(),
        "planned_activities": activities.view(),
        "month_end": total.view(),
        "workdays": remaining_exercise_days(inputs),
    }


def plan_monthly_budget(inputs: BillInputs, tariff: Tariff, budget_paise: int) -> dict:
    schedules = list(_schedules(inputs, tariff))
    baseline = _baseline(schedules)[0]
    cheapest = min(schedules, key=lambda item: (round(item[0].paise), item[1], item[2]))
    within_budget = [item for item in schedules if round(item[0].paise) <= budget_paise]
    selected = min(within_budget, key=lambda item: (item[1], round(item[0].paise), item[2])) if within_budget else cheapest
    proposed = selected[0]
    baseline_schedule = describe_schedule(baseline_assignments())
    proposed_schedule = describe_schedule(selected[2])
    return {
        **bill_metadata(inputs, tariff),
        "workdays": remaining_exercise_days(inputs),
        "exercise_start_min": START_MIN,
        "budget_inr": budget_paise / 100,
        "month_to_date_cost_inr": inputs.month_to_date.view()["cost_inr"],
        "baseline_cost_inr": baseline.view()["cost_inr"],
        "baseline_kwh": baseline.kwh,
        "minimum_cost_inr": cheapest[0].view()["cost_inr"],
        "proposed_cost_inr": proposed.view()["cost_inr"],
        "proposed_kwh": proposed.kwh,
        "savings_inr": (round(baseline.paise) - round(proposed.paise)) / 100,
        "budget_balance_inr": (budget_paise - round(proposed.paise)) / 100,
        "feasible": bool(within_budget),
        "reason": None if within_budget else (
            "The target is below the simulated month-to-date cost already incurred."
            if budget_paise < round(inputs.month_to_date.paise) else
            "The target is below the lowest projection that retains background meter demand and serves the remaining required activities."
        ),
        "schedule": [{
            "baseline": before,
            "proposed": after,
            "change": "move" if before["room_id"] != after["room_id"] else "shift" if before["start_min"] != after["start_min"] else "none",
            "type": "energy" if before["load_kw"] != after["load_kw"] else "tariff" if before["start_min"] != after["start_min"] else "none",
        } for before, after in zip(baseline_schedule, proposed_schedule)],
    }
