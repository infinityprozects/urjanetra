import unittest

import pymupdf

from app.bill_review import BillFields, extract_fields, parse_bill, reconcile_bill


class BillReviewTests(unittest.TestCase):
    def test_extract_masks_meter_and_leaves_conflicting_amount_blank(self):
        result = extract_fields("Meter No: IN-CAMP-1234\nBilling period: 01/12/2026 to 31/12/2026\n"
                                "Units consumed: 240 kWh\nEnergy charges: Rs. 1,800.00\n"
                                "Fixed charges: 150.00\nFixed charges: 175.00\nAdjustments: 25.00 CR")
        self.assertEqual(result["masked_meter"], "••••1234")
        self.assertEqual(result["fields"]["period_start"], "2026-12-01")
        self.assertEqual(result["fields"]["energy_charge_inr"], "1800.00")
        self.assertEqual(result["fields"]["adjustment_inr"], "-25.00")
        self.assertNotIn("fixed_charge_inr", result["fields"])
        self.assertIn("fixed_charge_inr", result["ambiguous_fields"])

    def test_text_pdf_bytes_extract_and_plain_text_upload_is_rejected(self):
        with pymupdf.open() as document:
            page = document.new_page()
            page.insert_text((72, 72), "Units consumed: 240 kWh\nAmount payable: INR 2,090.00")
            result = parse_bill(document.tobytes())
        self.assertEqual(result["fields"]["total_inr"], "2090.00")
        self.assertEqual(result["fields"]["units_kwh"], "240")
        with self.assertRaises(ValueError):
            parse_bill(b"Amount payable: 2090")

    def test_discrepancy_clears_after_correcting_total(self):
        fields = BillFields(
            period_start="2026-12-01", period_end="2026-12-31", units_kwh=240,
            previous_reading=10000, current_reading=10240, multiplier=1,
            rate_inr_per_kwh="7.5", energy_charge_inr=1800,
            fixed_charge_inr=150, other_charge_inr=25, tax_inr=90,
            adjustment_inr=-25, total_inr=2090, flat_rate_confirmed=True,
            breakdown_confirmed=True, meter_confirmed=True,
        )
        checks = reconcile_bill(fields)["checks"]
        self.assertEqual([check["status"] for check in checks], ["match", "match", "discrepancy", "match"])
        self.assertEqual(checks[2]["difference"], "50")
        corrected = fields.model_copy(update={"total_inr": fields.total_inr - 50})
        self.assertTrue(all(check["status"] == "match" for check in reconcile_bill(corrected)["checks"]))

    def test_missing_and_unconfirmed_checks_are_skipped(self):
        checks = reconcile_bill(BillFields(units_kwh=100, rate_inr_per_kwh=2, energy_charge_inr=300))["checks"]
        self.assertTrue(all(check["status"] == "not_checked" for check in checks))
        decreasing = BillFields(meter_confirmed=True, previous_reading=200, current_reading=100, multiplier=1, units_kwh=25)
        self.assertEqual(reconcile_bill(decreasing)["checks"][-1]["status"], "not_checked")
