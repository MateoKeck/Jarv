import datetime as dt
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from src import apple_health as health

TODAY = dt.date(2026, 12, 28)
DAY = TODAY.isoformat()
DOCTYPE = '<!DOCTYPE HealthData [<!ELEMENT HealthData (Record*)><!ATTLIST Record type CDATA #REQUIRED>]>'


def record(kind, amount, unit="count", source="Phone", day=DAY):
    return (f'<Record type="HKQuantityTypeIdentifier{kind}" unit="{unit}" value="{amount}" '
            f'sourceName="{source}" startDate="{day} 08:00:00 -0800" endDate="{day} 09:00:00 -0800"/>')


def sleep(phase, start, end):
    return (f'<Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysis{phase}" '
            f'startDate="{start}:00 -0800" endDate="{end}:00 -0800"/>')


def wrap(content):
    return DOCTYPE + "<HealthData>" + content + "</HealthData>"


def parse(*content):
    xml = wrap("".join(content))
    return health.read_xml(io.BytesIO(xml.encode()), TODAY)["days"]


class DailyTotals(unittest.TestCase):
    def test_source_merge_and_privacy(self):
        rows = parse(record("StepCount", 240, source="Watch"),
                     record("StepCount", 420, source="Watch"),
                     record("StepCount", 480, source="Sensitive Name"),
                     "<Correlation>" + record("StepCount", 9900) + "</Correlation>",
                     record("DistanceWalkingRunning", 2, "mi"),
                     record("DistanceWalkingRunning", 500, "m"))
        self.assertEqual(rows, [{"date": DAY, "steps": 660, "distance": 3.72}])
        self.assertNotIn("Sensitive Name", json.dumps(rows))

    def test_activity_summary_overrides_raw_totals(self):
        rows = parse(record("AppleExerciseTime", 6, "min"),
                     record("ActiveEnergyBurned", 100, "kcal"),
                     f'<ActivitySummary dateComponents="{DAY}" activeEnergyBurned="418.4" '
                     'activeEnergyBurnedUnit="kJ" appleExerciseTime="38"/>')
        self.assertEqual(rows, [{"date": DAY, "energy": 100, "minutes": 38}])

    def test_zero_is_not_missing_and_units_matter(self):
        rows = parse(record("RestingHeartRate", 50, "count/min"), record("RestingHeartRate", 60, "bpm"),
                     record("StepCount", 0), record("StepCount", "bad"), record("StepCount", "nan"),
                     record("HeartRateVariabilitySDNN", ".0435", "s"),
                     record("HeartRateVariabilitySDNN", "inf", "ms"),
                     record("AppleExerciseTime", 99, "days"), record("BodyMass", 7))
        self.assertEqual(rows, [{"date": DAY, "steps": 0, "rhr": 55, "hrv": 43.5}])

    def test_overlapping_sleep_and_gaps(self):
        rows = parse(sleep("InBed", "2026-12-27 22:00", "2026-12-28 08:00"),
                     sleep("AsleepCore", "2026-12-27 23:00", "2026-12-28 02:00"),
                     sleep("Asleep", "2026-12-27 23:30", "2026-12-28 02:30"),
                     sleep("Awake", "2026-12-28 02:30", "2026-12-28 03:00"),
                     sleep("AsleepREM", "2026-12-28 03:00", "2026-12-28 06:00"),
                     sleep("AsleepDeep", "2026-12-28 16:00", "2026-12-28 16:30"))
        self.assertEqual(rows, [{"date": DAY, "sleep": 7.0}])

    def test_90_day_window_and_workout_duplicates(self):
        first = (TODAY - dt.timedelta(days=89)).isoformat()
        stale = (TODAY - dt.timedelta(days=90)).isoformat()
        workout = f'<Workout startDate="{DAY} 05:30:00 -0800" endDate="{DAY} 06:30:00 -0800"/>'
        rows = parse(record("StepCount", 2, day=first), record("StepCount", 9000, day=stale),
                     record("StepCount", 42, day="2031-01-01"), workout, workout)
        self.assertEqual(rows, [{"date": first, "steps": 2}, {"date": DAY, "workouts": 1}])

    def test_empty_or_unsupported(self):
        with self.assertRaisesRegex(health.ImportErrorMessage, "No supported"):
            parse(record("StepCount", 200001), record("RestingHeartRate", 0, "bpm"))

    def test_declarations_and_nesting(self):
        for xml in ('<!DOCTYPE HealthData [<!ENTITY bob "x">]><HealthData/>',
                    '<!DOCTYPE HealthData SYSTEM "missing"><HealthData/>', '<Other/>',
                    '<HealthData>' + '<X>' * 32):
            with self.assertRaises(health.ImportErrorMessage):
                health.read_xml(io.BytesIO(xml.encode()), TODAY)


class ExportFiles(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.file = Path(self.tmp.name) / "sensitive.zip"

    def write(self, entries):
        with zipfile.ZipFile(self.file, "w", zipfile.ZIP_DEFLATED) as z:
            for key, value in entries.items():
                z.writestr(key, value)

    def test_reads_only_export_without_extracting(self):
        self.write({"apple_health_export/export.xml": wrap(record("StepCount", 50)),
                    "apple_health_export/workout-routes/private.gpx": "private"})
        self.assertEqual(health.read_zip(self.file, TODAY),
                         {"schema": "jarv.health.v1", "days": [{"date": DAY, "steps": 50}]})
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [self.file])

    def test_ambiguous_wrong_and_large_files(self):
        for names in [("export.xml", "apple_health_export/export.xml"), ("../export.xml",)]:
            self.write({name: wrap(record("StepCount", 10)) for name in names})
            with self.assertRaises(health.ImportErrorMessage):
                health.read_zip(self.file, TODAY)
        self.write({"export.xml": wrap(record("StepCount", 50))})
        with patch.object(health, "MAX_XML", 64), self.assertRaises(health.ImportErrorMessage):
            health.read_zip(self.file, TODAY)

    def test_cli_errors_do_not_print_raw_input(self):
        self.write({"export.xml": "<HealthData><secret sensitive=oops></HealthData>"})
        run = subprocess.run([sys.executable, "-I", "-S", "-B", health.__file__, str(self.file)],
                             capture_output=True, text=True)
        self.assertEqual(run.returncode, 1)
        self.assertIn("Could not read", run.stdout)
        self.assertNotIn("sensitive", run.stdout + run.stderr)
        self.assertEqual(run.stderr, "")


if __name__ == "__main__":
    unittest.main()
