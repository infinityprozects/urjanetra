"""Run with python evaluate_household.py PATH_TO_UCI_235_ZIP, from apps/api."""
import argparse
import csv
from collections import defaultdict
from datetime import datetime, timezone
from io import TextIOWrapper
import json
from pathlib import Path
from statistics import median
from zipfile import ZipFile

from app.submetering import _estimate, _slot
from app.simulation import INTERVAL_SECONDS, OFFSET_SECONDS


def evaluate(archive):
    # Use local calendar labels as supplied by UCI. Map them to the model's
    # calendar bins without treating French wall time as an Indian measurement.
    buckets = defaultdict(list)
    with ZipFile(archive) as data, data.open("household_power_consumption.txt") as raw:
        for row in csv.DictReader(TextIOWrapper(raw, encoding="ascii"), delimiter=";"):
            day, month, year = map(int, row["Date"].split("/"))
            if year < 2007:
                continue
            if (year, month, day) > (2007, 1, 21):
                break
            instant = datetime.strptime(row["Date"] + " " + row["Time"], "%d/%m/%Y %H:%M:%S").replace(tzinfo=timezone.utc)
            tick = (int(instant.timestamp()) - OFFSET_SECONDS) // INTERVAL_SECONDS
            try:
                # A submeter channel is Wh over one minute. Its mean kW is Wh * .06.
                record = (float(row["Global_active_power"]), *(float(row["Sub_metering_" + str(i)]) * .06 for i in (1, 2, 3)))
            except ValueError:
                continue
            buckets[tick].append(record)
    training = defaultdict(list)
    errors = [0., 0., 0.]
    baseline = [0., 0., 0.]
    prev_tick = previous = None
    count = 0
    split = (int(datetime(2007, 1, 15, tzinfo=timezone.utc).timestamp()) - OFFSET_SECONDS) // INTERVAL_SECONDS
    for tick, samples in sorted(buckets.items()):
        if len(samples) != 5:
            continue
        total, *labels = [sum(channel) / 5 for channel in zip(*samples)]
        if prev_tick == tick - 1:
            key = _slot(tick)
            if tick < split:
                training[key].append((total, previous, labels))
            elif training[key]:
                estimated, _ = _estimate(training, total, previous, tick)
                for i, actual in enumerate(labels):
                    errors[i] += abs(estimated[i] - actual)
                    baseline[i] += abs(median(item[2][i] for item in training[key]) - actual)
                count += 1
        prev_tick, previous = tick, total
    return {"dataset": "UCI Individual Household Electric Power Consumption", "doi": "10.24432/C58K54",
            "train": "1–14 January 2007", "test": "15–21 January 2007",
            "training_samples": sum(map(len, training.values())), "test_samples": count,
            "circuits": [{"name": name, "mae_kw": errors[i] / count, "calendar_mae_kw": baseline[i] / count}
                         for i, name in enumerate(("Kitchen", "Laundry", "Water heating and air conditioning"))]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = json.dumps(evaluate(args.archive), ensure_ascii=False, indent=2)
    if args.output:
        args.output.write_text(result + "\n", encoding="utf-8")
    else:
        print(result)
