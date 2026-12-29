"""Stream one Apple Health export locally. Emit only daily totals for the last 90 days."""

import datetime as dt
import json
import math
import os
import sys
import zipfile
from collections import defaultdict
from xml.parsers import expat

MAX_XML = 6 * 1024**3
MAX_ZIP = 2 * 1024**3
LIMITS = dict(steps=200000, minutes=1500, energy=25000, distance=500,
              rhr=300, hrv=1000, sleep=25, workouts=100)
UNITS = {
    "steps": {"count": 1},
    "minutes": {"min": 1, "hr": 60, "s": 1/60},
    "energy": {"kcal": 1, "Cal": 1, "kJ": 1/4.184},
    "distance": {"km": 1, "mi": 1.609344, "m": 0.001},
    "rhr": {"count/min": 1, "bpm": 1},
    "hrv": {"ms": 1, "s": 1000},
}
FIELDS = {
    "HKQuantityTypeIdentifierStepCount": "steps",
    "HKQuantityTypeIdentifierAppleExerciseTime": "minutes",
    "HKQuantityTypeIdentifierActiveEnergyBurned": "energy",
    "HKQuantityTypeIdentifierDistanceWalkingRunning": "distance",
    "HKQuantityTypeIdentifierRestingHeartRate": "rhr",
    "HKQuantityTypeIdentifierHeartRateVariabilitySDNN": "hrv",
}
ASLEEP = {"HKCategoryValueSleepAnalysis" + x for x in
          ("Asleep", "AsleepUnspecified", "AsleepCore", "AsleepDeep", "AsleepREM")}


class ImportErrorMessage(ValueError):
    """Only these fixed messages may be shown to the user."""


def value_for(key, text, unit):
    factor = UNITS[key].get(unit)
    if factor is None or text is None or len(text) > 64:
        return None
    try:
        n = float(text) * factor
    except ValueError:
        return None
    if not math.isfinite(n) or n < (1 if key == "rhr" else 0) or n > LIMITS[key]:
        return None
    return n


def sleep_by_day(intervals):
    """Union overlaps. Group stages <=90 min apart on the final wake date."""
    days = defaultdict(float)
    last = None
    wake_date = None
    elapsed = 0.0
    for start, end, day in sorted(intervals):
        if last is None or start - last > 90 * 60:
            if wake_date:
                days[wake_date] += elapsed / 3600
            elapsed = end - start
            last, wake_date = end, day
        elif end > last:
            elapsed += end - max(last, start)
            last, wake_date = end, day
    if wake_date:
        days[wake_date] += elapsed / 3600
    return days


class Summary:
    def __init__(self, today):
        self.dates = {(today - dt.timedelta(days=n)).isoformat() for n in range(90)}
        self.sleep_dates = self.dates | {(today - dt.timedelta(days=90)).isoformat()}
        self.sums = defaultdict(lambda: defaultdict(float))
        self.means = defaultdict(lambda: [0.0, 0])
        self.activity = defaultdict(dict)
        self.workouts = defaultdict(set)
        self.sleep = []

    def ingest(self, tag, a):
        if tag == "ActivitySummary":
            date = a.get("dateComponents", "")
            if date not in self.dates:
                return
            for key, field, unit in (
                ("minutes", "appleExerciseTime", "min"),
                ("energy", "activeEnergyBurned", a.get("activeEnergyBurnedUnit", "kcal")),
            ):
                number = value_for(key, a.get(field), unit)
                if number is not None:
                    self.activity[date][key] = number
            return
        if tag not in ("Record", "Workout"):
            return
        start, end = a.get("startDate", ""), a.get("endDate", "")
        kind = a.get("type")
        if tag == "Record" and kind == "HKCategoryTypeIdentifierSleepAnalysis":
            if end[:10] in self.sleep_dates and a.get("value") in ASLEEP:
                self.add_sleep(start, end)
            return
        date = start[:10]
        if date not in self.dates:
            return
        if tag == "Workout":
            if 10 < len(start) < 40 and 10 < len(end) < 40:
                self.workouts[date].add((start, end))
                if len(self.workouts[date]) > LIMITS["workouts"]:
                    raise ImportErrorMessage("Too many workouts in one day.")
            return
        key = FIELDS.get(kind)
        if not key:
            return
        number = value_for(key, a.get("value"), a.get("unit"))
        if number is None:
            return
        if key in ("rhr", "hrv"):
            pool = self.means[(date, key)]
            pool[0] += number
            pool[1] += 1
        else:
            # HealthKit priority rules are not in the XML. Never sum phones and watches together.
            pool = self.sums[(date, key)]
            source = a.get("sourceName", "")[:128]
            pool[source] += number
            if len(pool) > 64:
                raise ImportErrorMessage("Too many sources in one day.")

    def add_sleep(self, start, end):
        if len(self.sleep) >= 100000:
            raise ImportErrorMessage("Too many sleep intervals. Try an iPhone summary.")
        try:
            pattern = "%Y-%m-%d %H:%M:%S %z"
            t1 = dt.datetime.strptime(start, pattern).timestamp()
            t2 = dt.datetime.strptime(end, pattern).timestamp()
        except (ValueError, OverflowError):
            return
        if 0 < t2 - t1 <= 25 * 3600:
            self.sleep.append((t1, t2, end[:10]))

    def result(self):
        days = defaultdict(dict)
        for (day, key), sources in self.sums.items():
            days[day][key] = max(sources.values())
        for (day, key), (total, count) in self.means.items():
            days[day][key] = total / count
        for day, values in self.activity.items():
            days[day].update(values)
        for day, sessions in self.workouts.items():
            days[day]["workouts"] = len(sessions)
        for day, hours in sleep_by_day(self.sleep).items():
            if day in self.dates:
                days[day]["sleep"] = hours
        rows = []
        for date, values in sorted(days.items()):
            row = {}
            for key, number in values.items():
                if 0 <= number <= LIMITS[key]:
                    row[key] = round(number) if key in ("steps", "workouts") else round(number, 2)
            if row:
                rows.append({"date": date, **row})
        if not rows:
            raise ImportErrorMessage("No supported measurements in the last 90 days.")
        return {"schema": "jarv.health.v1", "days": rows}


def read_xml(stream, today):
    summary = Summary(today)
    parser = expat.ParserCreate()
    depth = 0

    def unsafe(*args):
        raise ImportErrorMessage("Unexpected declarations in Health data.")

    def doctype(name, system_id, public_id, internal):
        # Apple's internal DTD lists element and attribute names.
        if name != "HealthData" or system_id or public_id:
            unsafe()

    def start(tag, attrs):
        nonlocal depth
        depth += 1
        if depth == 1 and tag != "HealthData":
            raise ImportErrorMessage("This is not an Apple Health export.")
        if depth > 30:
            unsafe()
        if depth == 2:  # Ignore embedded samples, routes and metadata.
            summary.ingest(tag, attrs)

    def end(tag):
        nonlocal depth
        depth -= 1

    parser.SetParamEntityParsing(expat.XML_PARAM_ENTITY_PARSING_NEVER)
    parser.StartDoctypeDeclHandler = doctype
    parser.EntityDeclHandler = unsafe
    parser.ExternalEntityRefHandler = unsafe
    parser.StartElementHandler = start
    parser.EndElementHandler = end
    count = 0
    while True:
        data = stream.read(256 * 1024)
        if not data:
            break
        count += len(data)
        if count > MAX_XML:
            raise ImportErrorMessage("Health data is too large. Use an iPhone summary.")
        parser.Parse(data, False)
        if count - parser.CurrentByteIndex > 4 * 1024**2:
            unsafe()
    parser.Parse(b"", True)
    return summary.result()


def read_zip(path, today=None):
    if not os.path.isfile(path) or not 0 < os.path.getsize(path) <= MAX_ZIP:
        raise ImportErrorMessage("Choose the original Health ZIP, up to 2 GB.")
    with zipfile.ZipFile(path) as book:
        names = {"apple_health_export/export.xml", "export.xml"}
        matches = [e for e in book.infolist() if e.filename in names]
        if len(matches) != 1:
            raise ImportErrorMessage("Choose an Apple Health ZIP with a single export.xml.")
        entry = matches[0]
        if (entry.flag_bits & 1 or entry.file_size > MAX_XML or
                entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
            raise ImportErrorMessage("The Health data is encrypted, too large, or uses an unsupported format.")
        with book.open(entry) as stream:
            return read_xml(stream, today or dt.date.today())


def main():
    try:
        print(json.dumps(read_zip(sys.argv[1]), allow_nan=False, separators=(",", ":")))
        return 0
    except ImportErrorMessage as exc:
        print(str(exc))
    except Exception:
        # Parser and system exceptions can contain filenames and raw patient data.
        print("Could not read that export. Try the original ZIP or the iPhone companion.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
