"""Isolated, repeatable stress exercises built on the existing five-minute meter engine."""
from collections import defaultdict
from datetime import datetime, timezone
from itertools import groupby
from statistics import median
from typing import Literal
from uuid import UUID, NAMESPACE_URL, uuid5

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator

from .alerts import REQUIRED_INTERVALS, STANDBY_MARGIN_KW, after_hours_alerts
from .billing import Tariff
from .budget_search import Plan, Move, keep_best, efficient, choose_plan
from .forecast import HOUR, hour_start, _accuracy
from .room_forecast import _room_models
from .schedule_preview import apply_approved_forecast
from .investigations import detect_rising_demand
from .simulation import INTERVAL_SECONDS as STEP, OFFSET_SECONDS, RoomReading, is_scheduled, room_reading, room_load_components, shift_affects
from .site_setup import Site, SavedTariff, configured_rooms, presets
from .site_rationing import SupplyRequest, plan_supply

router = APIRouter(prefix="/v1/chaos")
Kind = Literal["left_on", "failure", "degradation", "occupancy", "heatwave",
               "capacity_loss", "tariff_hike", "budget_cut", "expansion", "workload_shift"]
PHYSICAL = {"left_on", "failure", "degradation", "occupancy", "heatwave", "expansion"}
REPAIR = {"left_on", "failure", "degradation"}
CAPACITY = {"capacity_loss", "workload_shift"}


class Exercise(BaseModel):
    site: Site
    seed: int = Field(ge=0, le=2147483647)
    start: int = Field(ge=0, le=4102444800, multiple_of=STEP)
    lead_min: int = Field(ge=0, le=120, multiple_of=5)
    duration_min: int = Field(ge=15, le=360, multiple_of=5)
    kind: Kind
    room_id: UUID | None = None
    magnitude: float = Field(ge=0, le=1000000, allow_inf_nan=False)
    flexible: set[UUID] = Field(default_factory=set, max_length=16)
    delay_min: int = Field(default=60, ge=0, le=180, multiple_of=5)
    allow_repair: bool = False
    destination: UUID | None = None
    headcount: int = Field(default=1, ge=1, le=10000)
    seats: int = Field(default=0, ge=0, le=10000)

    @model_validator(mode="after")
    def validate_exercise(self):
        ids = {room.id for room in self.site.rooms}
        if self.flexible - ids or (self.room_id is not None and self.room_id not in ids):
            raise ValueError("Choose rooms from the captured site.")
        if self.destination and (self.destination not in ids or self.destination in self.flexible):
            raise ValueError("Choose a separate authorized destination room.")
        if self.kind in PHYSICAL - {"heatwave"} and self.room_id is None:
            raise ValueError("Select the affected room.")
        if self.kind in PHYSICAL | {"tariff_hike"} and self.magnitude <= 0:
            raise ValueError("Enter a positive stress magnitude.")
        if self.kind == "failure" and self.magnitude > 100:
            raise ValueError("Failure percentage must be between 0 and 100.")
        if self.kind in {"degradation", "heatwave", "tariff_hike"} and self.magnitude > 300:
            raise ValueError("Percentage increase must not exceed 300%.")
        if self.kind in {"left_on", "occupancy", "expansion"} and self.magnitude > 2000:
            raise ValueError("Added load must not exceed 2,000 kW.")
        return self


@router.get("/preset/{sector}")
def preset_source(sector: Literal["education", "residential", "industrial", "commercial"]):
    preset = presets()[sector]
    rooms = [{**r, "id": str(uuid5(NAMESPACE_URL, f"urja-sandbox:{sector}:{r['schedule_from']}"))}
             for r in preset["rooms"]]
    return Site(name=preset["name"], location="Sandbox", sector=sector, rooms=rooms).model_dump(mode="json")


def rates_for(exercise, stamps, first, finish):
    tariff = Tariff(**(exercise.site.tariff or SavedTariff()).model_dump())
    rates = [tariff.rate_paise((stamp+OFFSET_SECONDS) % 86400 // 60)/100 for stamp in stamps]
    stressed = [rate * (1 + exercise.magnitude/100) if exercise.kind == "tariff_hike" and first <= stamp < finish else rate
                for stamp, rate in zip(stamps, rates)]
    return rates, stressed


def meter_branches(exercise, rooms, stamps, shifts, first, finish):
    original, stressed, scheduled, standby, lost = {}, {}, {}, {}, {}
    targets = {str(room.id): room for room in exercise.site.rooms}
    for room in rooms:
        moves = tuple(s for s in shifts if shift_affects(s, room.id))
        original[room.id], stressed[room.id], scheduled[room.id], standby[room.id], lost[room.id] = [], [], [], [], []
        cooling = sum(e.additional_kw for e in targets[room.id].equipment
                      if e.name.casefold() == "ac" or any(word in e.name.casefold() for word in ("air condition", "cooling", "hvac")))
        share = cooling/room.active_kw if room.active_kw else 0
        for stamp in stamps:
            tick = stamp//STEP
            reading = room_reading(exercise.site.sector, room, tick, (), moves, seed=exercise.seed)
            base = room_load_components(exercise.site.sector, room, tick, seed=exercise.seed)[0]
            active = max(0, reading.power_kw-base)
            delta = failure = 0.
            if first <= stamp < finish and (exercise.kind == "heatwave" or room.id == str(exercise.room_id)):
                if exercise.kind == "left_on" and not reading.scheduled:
                    delta = exercise.magnitude
                elif exercise.kind == "failure" and reading.scheduled:
                    failure = exercise.magnitude/100
                    delta = -active*failure
                elif exercise.kind == "degradation":
                    delta = active*exercise.magnitude/100*(stamp-first+STEP)/(finish-first)
                elif exercise.kind == "heatwave":
                    delta = active*share*exercise.magnitude/100
                elif exercise.kind in {"occupancy", "expansion"}:
                    delta = exercise.magnitude
            original[room.id].append(reading.power_kw)
            stressed[room.id].append(max(0, reading.power_kw+delta))
            scheduled[room.id].append(reading.scheduled)
            standby[room.id].append(base)
            lost[room.id].append(failure if active > 0 else 0.)
    return original, stressed, scheduled, standby, lost


def detect(sector, seed, rooms, stamps, stressed, scheduled, standby):
    """The detector receives only observed kW, open/closed context and past matched readings."""
    flags, notices, production = {}, [], []
    for room in rooms:
        streak, readings, references = [], [], []
        flags[room.id] = []
        for i, stamp in enumerate(stamps):
            tick = stamp//STEP
            expected = median(room_reading(sector, room, tick-week*7*86400//STEP,
                                           seed=seed).power_kw for week in range(1, 5))
            measured = stressed[room.id][i]
            readings.append(RoomReading(room.id, stamp, measured, scheduled[room.id][i], room.base_kw))
            references.append(expected)
            # A known schedule exception changes the expected state; avoid treating normal
            # approved relocation as a fault solely because last week's schedule was different.
            if not scheduled[room.id][i]:
                expected = standby[room.id][i]
                outside = measured > room.base_kw + STANDBY_MARGIN_KW
            elif not is_scheduled(room, stamp):
                outside = False
            else:
                outside = abs(measured-expected) > max(.25, .14*expected)
            if outside:
                streak.append(i)
            else:
                streak.clear()
            flagged = len(streak) >= REQUIRED_INTERVALS
            flags[room.id].append(flagged)
            if len(streak) == REQUIRED_INTERVALS:
                notices.append({"room_id": room.id, "room": room.name, "first": stamps[streak[0]],
                                "detected": stamp+STEP, "observed_kw": measured, "expected_kw": expected})
        production.extend({"room":room.name,"kind":"After-hours demand","detected":a["detected_ts"]}
                          for a in after_hours_alerts(readings))
        for i in range(6,len(readings)+1):
            alert = detect_rising_demand(readings[i-6:i],references[i-6:i])
            if alert:
                production.append({"room":room.name,"kind":"Rising demand","detected":alert["detected_ts"]})
                break
    return flags, notices, production


def optimize_cost(exercise, rooms, stamps, first, finish, stressed, rates, shifts):
    """Use the budget planner's Pareto search with complete, continuous work blocks."""
    options, profiles = [], {}
    for room in rooms:
        if UUID(room.id) not in exercise.flexible or not room.active_kw:
            continue
        reserved = [(s.start, s.end+s.delay) for s in shifts if shift_affects(s, room.id)]
        def available(i):
            stamp = stamps[i]
            return first <= stamp < finish and is_scheduled(room, stamp) and not any(a<=stamp<b for a,b in reserved)
        previous = {0: {0: Plan()}}
        for active, indices in groupby(range(len(stamps)), key=available):
            block = list(indices)
            if not active:
                continue
            left, right = block[0], block[-1]+1
            power = tuple(room_load_components(exercise.site.sector, room, stamps[i]//STEP, seed=exercise.seed)[1] for i in block)
            profiles[(room.id, stamps[left])] = power
            next_states = {}
            for delay in range(min(exercise.delay_min//5, len(stamps)-right)+1):
                if any((is_scheduled(room, stamps[i]) or any(a<=stamps[i]<b for a,b in reserved))
                       and not left<=i<right for i in range(left+delay,right+delay)):
                    continue
                eligible = {}
                for previous_end, states in previous.items():
                    if previous_end <= left+delay:
                        for total, plan in states.items():
                            keep_best(eligible,total,plan.saving,plan.moves)
                if not eligible:
                    continue
                gain = sum(kw*(rates[i]-rates[i+delay])/12 for i,kw in zip(block,power))
                move = (Move(room.id,stamps[left],stamps[right-1]+STEP,delay*STEP),) if delay else ()
                next_states[right+delay] = {total+delay:Plan(plan.saving+gain,plan.moves+move)
                                            for total,plan in efficient(eligible).items()}
            previous = next_states
        combined = {}
        for states in previous.values():
            for total, plan in states.items():
                keep_best(combined,total,plan.saving,plan.moves)
        options.append(efficient(combined))
    initial = sum(sum(values[i] for values in stressed.values())*rate/12 for i,rate in enumerate(rates))
    target = exercise.magnitude if exercise.kind == "budget_cut" else 0.
    choice = choose_plan(options,lambda saving:initial-saving,target)
    optimized = {key:values.copy() for key,values in stressed.items()}
    actions = []
    for move in choice.moves:
        first_index = (move.start-stamps[0])//STEP
        delay = move.delay//STEP
        power = profiles[(move.room,move.start)]
        for i,kw in enumerate(power,first_index):
            optimized[move.room][i] -= kw
            optimized[move.room][i+delay] += kw
        actions.append({"room_id":move.room,"from":move.start,"to":move.start+move.delay,
                        "end":move.end+move.delay,"kind":"Deferred work"})
    return optimized,actions,target


def forecast_scores(sector, seed, rooms, stamps, stressed, shifts):
    # Fit the production seasonal models on the same seed, ending before the exercise.
    cutoff = hour_start(stamps[0])-HOUR
    forecast_hours, seasonal = {}, defaultdict(float)
    for room in rooms:
        model, _ = _room_models(sector, room, cutoff, seed)
        for hour in model["hours"]:
            stamp = int(datetime.fromisoformat(hour["starts_at"]).timestamp())
            item = forecast_hours.setdefault(stamp, {"starts_at":hour["starts_at"],"ends_at":hour["ends_at"],"rooms_kw":{},"total_kw":0.})
            item["rooms_kw"][room.id] = hour["predicted_kw"]
            item["total_kw"] += hour["predicted_kw"]
            seasonal[stamp] += hour["baseline_kw"]
    if shifts:
        apply_approved_forecast({"hours":list(forecast_hours.values())},sector,rooms,shifts)
    projected = {stamp:item["total_kw"] for stamp,item in forecast_hours.items()}
    grouped = defaultdict(list)
    for i,stamp in enumerate(stamps):
        grouped[hour_start(stamp)].append(sum(v[i] for v in stressed.values()))
    hours = list(grouped)
    actual = [sum(grouped[h])/len(grouped[h]) for h in hours]
    predictions = [projected[h] for h in hours]
    baseline = [seasonal[h] for h in hours]
    return {"model":_accuracy(actual,predictions),"seasonal":_accuracy(actual,baseline),
            "hours":len(hours),"rows":[{"start":h,"observed_kw":a,"forecast_kw":p,"seasonal_kw":b}
                                      for h,a,p,b in zip(hours,actual,predictions,baseline)]}


def evaluate(exercise):
    site = exercise.site
    rooms = configured_rooms(site)
    first = exercise.start + exercise.lead_min*60
    finish = first+exercise.duration_min*60
    end = finish+max(30,exercise.delay_min)*60
    stamps = list(range(exercise.start,end,STEP))
    shifts = tuple(site.approved_shifts)
    normal, stressed, scheduled, standby, lost = meter_branches(exercise,rooms,stamps,shifts,first,finish)
    flags, notices, production = detect(site.sector,exercise.seed,rooms,stamps,stressed,scheduled,standby)
    normal_rates,rates = rates_for(exercise,stamps,first,finish)
    optimized = {key:values.copy() for key,values in stressed.items()}
    remaining_lost = {key:values.copy() for key,values in lost.items()}
    actions, allocation = [], None
    reason = "Required service stays protected. Review the impact before changing the operating plan."
    capacity = exercise.magnitude if exercise.kind in CAPACITY else None
    target = exercise.magnitude if exercise.kind == "budget_cut" else None
    if exercise.kind in CAPACITY:
        rules = {key:dict(people=exercise.headcount,priority=3,max_delay_min=exercise.delay_min,
                          destinations=[exercise.destination] if exercise.destination else []) for key in exercise.flexible}
        seats = {exercise.destination:exercise.seats} if exercise.destination else {}
        plan = plan_supply(site,SupplyRequest(start=first,duration_min=exercise.duration_min,
                           capacity_kw=capacity,flexible=rules,seats=seats),shifts,(),seed=exercise.seed)
        allocation = {k:v for k,v in plan.items() if k not in ("baseline_rooms","proposed_rooms","standby_rooms","schedule")}
        reason = plan.get("reason") or "All flexible work can be served within the power limit and finish deadlines."
        if plan["feasible"]:
            offset = exercise.lead_min//5
            for key,values in plan["proposed_rooms"].items():
                optimized[key][offset:offset+len(values)] = values
            actions = [{"room_id":m["source"],"destination":m["destination"],"from":m["start"],"to":m["start"]+m["delay"],
                        "end":m["end"]+m["delay"],"kind":"Relocated work" if m["source"]!=m["destination"] else "Deferred work"} for m in plan["schedule"]
                       if m["delay"] or m["destination"]!=m["source"]]
    elif exercise.kind in {"tariff_hike","budget_cut"}:
        optimized,actions,_ = optimize_cost(exercise,rooms,stamps,first,finish,stressed,rates,shifts)
        reason = "Flexible work retains its duration and room; only authorized work is moved to lower-cost times."
    elif exercise.kind in REPAIR and exercise.allow_repair:
        reason = "No sustained deviation was detected in time for a simulated repair. The observed schedule is retained."
        for notice in notices:
            key = notice["room_id"]
            if key != str(exercise.room_id) or not first<notice["detected"]<finish:
                continue
            start = (notice["detected"]-exercise.start)//STEP
            stop = (finish-exercise.start)//STEP
            optimized[key][start:stop] = normal[key][start:stop]
            remaining_lost[key][start:stop] = [0.]*(stop-start)
            actions.append({"room_id":key,"from":notice["detected"],"to":notice["detected"],"end":finish,
                            "kind":"Simulated verified repair"})
            reason = "After a sustained meter deviation, the approved sandbox intervention restores the normal load."
            break
    elif exercise.kind in REPAIR:
        reason = "The fault remains in the comparison unless the operator authorizes a simulated repair."
    truth = [(abs(stressed[k][i]-normal[k][i])>1e-8,flags[k][i])
             for k in normal for i in range(len(stamps))]
    tp = sum(a and b for a,b in truth)
    fp = sum(not a and b for a,b in truth)
    fn = sum(a and not b for a,b in truth)
    first_truth = min((stamps[i] for k in normal for i in range(len(stamps)) if abs(stressed[k][i]-normal[k][i])>1e-8),default=None)
    true_detection = min((stamps[i]+STEP for k in normal for i in range(len(stamps))
                          if abs(stressed[k][i]-normal[k][i])>1e-8 and flags[k][i]),default=None)
    def summarize(series,price,loss):
        powers = list(map(sum,zip(*series.values())))
        demand_over = [max(0,p-capacity) if capacity is not None and first<=s<finish else 0.
                       for p,s in zip(powers,stamps)]
        return {"energy_kwh":sum(powers)/12,"cost_inr":sum(p*r/12 for p,r in zip(powers,price)),
                "peak_kw":max(powers),"event_peak_kw":max(p for p,s in zip(powers,stamps) if first<=s<finish),
                "limit_shortfall_kw":max(demand_over),"energy_above_limit_kwh":sum(demand_over)/12,
                "lost_service_equivalent_min":sum(sum(v) for v in loss.values())*5}
    zero = {key:[0.]*len(stamps) for key in normal}
    metrics = {"baseline":summarize(normal,normal_rates,zero),"stressed":summarize(stressed,rates,lost),
               "optimized":summarize(optimized,rates,remaining_lost)}
    if target is not None:
        for item in metrics.values():
            item["budget_shortfall_inr"] = max(0,item["cost_inr"]-target)
        if metrics["stressed"]["budget_shortfall_inr"] <= 1e-8:
            reason = "The current schedule already meets the exercise budget."
        elif metrics["optimized"]["budget_shortfall_inr"] > 1e-8:
            reason = "The deadline-constrained search could not meet the target. The lowest achievable exercise cost and remaining shortfall are shown."
    if allocation and allocation["feasible"] and not actions:
        reason = "The original schedule already meets the power limit."
    if exercise.kind in PHYSICAL and not any(a for a,_ in truth):
        reason = "The selected stress condition produced no load change in this window. Choose an affected room and matching operating or off-hours period."
    frames = [{"at":stamp,"baseline":sum(v[i] for v in normal.values()),"stressed":sum(v[i] for v in stressed.values()),
               "optimized":sum(v[i] for v in optimized.values()),"rate":rates[i],
               "rooms":[{"id":r.id,"baseline":normal[r.id][i],"stressed":stressed[r.id][i],"optimized":optimized[r.id][i],
                         "deviation":flags[r.id][i]} for r in rooms]}
              for i,stamp in enumerate(stamps)]
    return {"start":exercise.start,"event_start":first,"event_end":finish,"end":end,"kind":exercise.kind,"seed":exercise.seed,
            "site":site.name,"rooms":[{"id":r.id,"name":r.name} for r in rooms],"frames":frames,
            "metrics":metrics,"actions":actions,"reason":reason,"allocation":allocation,"capacity_kw":capacity,"target_inr":target,
            "evaluation":{"detection":{"tp":tp,"fp":fp,"fn":fn,"precision":tp/(tp+fp) if tp+fp else None,
                                       "recall":tp/(tp+fn) if tp+fn else None,
                                       "latency_min":(true_detection-first_truth)/60 if true_detection is not None else None,
                                       "notices":notices,"production_alerts":production,"physical":exercise.kind in PHYSICAL},
                          "forecast":forecast_scores(site.sector,exercise.seed,rooms,stamps,stressed,shifts)}}


@router.post("/evaluate")
def evaluate_exercise(exercise: Exercise):
    try:
        return evaluate(exercise)
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc
