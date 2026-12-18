import io
import json
import re
import shutil
import subprocess
import sys
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Optional

import pymupdf
from PIL import Image, ImageOps
from pydantic import BaseModel, Field

MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 16_000_000
MAX_PAGES = 6
TOTAL_TOLERANCE = Decimal("0.05")
USAGE_TOLERANCE = Decimal("0.01")

NUMBER = r"(?P<value>[+-]?\s*\d+(?:,\d+)*(?:\.\d{1,6})?)"
UNIT = r"(?:\s*(?:kwh|units?|/kwh|per kwh|cr|dr))?"
CURRENCY = r"(?:₹|INR|Rs\.?)?"
LABELS = {
    "units_kwh": r"(?:units? (?:consumed|billed)|energy (?:consumed|usage)|billed units|consumption)(?:\s*\((?:kwh|units?)\))?",
    "rate_inr_per_kwh": r"(?:flat (?:energy )?rate|energy rate|unit rate|rate per (?:kwh|unit))(?:\s*\([^)]{1,24}\))?",
    "energy_charge_inr": r"(?:energy|consumption) charges?",
    "fixed_charge_inr": r"fixed charges?",
    "demand_charge_inr": r"demand charges?",
    "other_charge_inr": r"(?:other|miscellaneous) charges?",
    "tax_inr": r"(?:total tax(?:es)?|tax(?:es)?|gst)",
    "adjustment_inr": r"(?:net )?adjustments?(?:\s*\([^)]{1,40}\))?",
    "total_inr": r"(?:total (?:current )?(?:amount due|amount payable|bill amount|payable|due)|amount (?:due|payable)|total bill|total)",
    "previous_reading": r"(?:previous|opening) (?:meter )?reading(?:\s*\(kwh\))?",
    "current_reading": r"(?:current|closing) (?:meter )?reading(?:\s*\(kwh\))?",
    "multiplier": r"(?:meter multiplier|multiplying factor|multiplier|mf)",
}

PATTERNS = {
    key: re.compile(
        rf"^\s*{label}\s*(?::|=)?\s*{CURRENCY}\s*{NUMBER}{UNIT}\s*$", re.I | re.M
    ) for key, label in LABELS.items()
}
PERIOD = re.compile(r"^\s*(?:billing period|bill period|supply period)\s*:?\s*(.{1,80})$", re.I | re.M)
METER = re.compile(r"^\s*meter\s*(?:number|no\.?|id)\s*:?\s*([A-Z0-9-]{4,40})\s*$", re.I | re.M)
DATE_TOKEN = r"\d{4}-\d{2}-\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{4}"


class BillFields(BaseModel):
    units_kwh: Optional[Decimal] = Field(default=None, ge=0, le=1000000000)
    rate_inr_per_kwh: Optional[Decimal] = Field(default=None, ge=0, le=10000)
    energy_charge_inr: Optional[Decimal] = Field(default=None, ge=0, le=1000000000)
    fixed_charge_inr: Optional[Decimal] = Field(default=None, ge=0, le=1000000000)
    demand_charge_inr: Optional[Decimal] = Field(default=None, ge=0, le=1000000000)
    other_charge_inr: Optional[Decimal] = Field(default=None, ge=-1000000000, le=1000000000)
    tax_inr: Optional[Decimal] = Field(default=None, ge=-1000000000, le=1000000000)
    adjustment_inr: Optional[Decimal] = Field(default=None, ge=-1000000000, le=1000000000)
    total_inr: Optional[Decimal] = Field(default=None, ge=-1000000000, le=1000000000)
    previous_reading: Optional[Decimal] = Field(default=None, ge=0, le=1000000000)
    current_reading: Optional[Decimal] = Field(default=None, ge=0, le=1000000000)
    multiplier: Optional[Decimal] = Field(default=None, gt=0, le=10000)
    period_start: Optional[date] = None
    period_end: Optional[date] = None
    flat_rate_confirmed: bool = False
    breakdown_confirmed: bool = False
    meter_confirmed: bool = False


def _parse_date(token: str) -> Optional[str]:
    for pattern in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(token, pattern).date().isoformat()
        except ValueError:
            pass
    return None


def extract_fields(text: str) -> dict:
    text = text.replace("\u2212", "-").replace("\u00a0", " ")
    # Keep labels and values on their own lines. Whitespace must never consume other rows.
    lines = [" ".join(line.split()) for line in text.splitlines() if line.strip()]
    text = "\n".join(lines)
    fields = {}
    ambiguous = []
    for key, pattern in PATTERNS.items():
        matches = set()
        for line in lines:
            match = pattern.fullmatch(line)
            if not match:
                continue
            value = Decimal(match["value"].replace(",", "").replace(" ", ""))
            if key in ("adjustment_inr", "other_charge_inr", "tax_inr", "total_inr") and match[0].lower().endswith("cr"):
                value = -abs(value)
            matches.add(value)
        if len(matches) == 1:
            fields[key] = format(matches.pop(), "f")
        elif len(matches) > 1:
            ambiguous.append(key)

    periods = set()
    for match in PERIOD.finditer(text):
        dates = re.findall(DATE_TOKEN, match[1])
        if len(dates) == 2:
            start, end = map(_parse_date, dates)
            if start and end:
                periods.add((start, end))
    if len(periods) == 1:
        fields["period_start"], fields["period_end"] = periods.pop()
    elif len(periods) > 1:
        ambiguous.extend(("period_start", "period_end"))

    meters = {match[1] for match in METER.finditer(text)}
    masked_meter = f"••••{next(iter(meters))[-4:]}" if len(meters) == 1 else None
    return {"fields": fields, "ambiguous_fields": ambiguous, "masked_meter": masked_meter}


def _read_image(data: bytes) -> bytes:
    with Image.open(io.BytesIO(data)) as image:
        if image.format not in ("PNG", "JPEG") or image.width * image.height > MAX_PIXELS:
            raise ValueError("Use a PNG or JPEG image of at most 16 megapixels.")
        prepared = ImageOps.exif_transpose(image).convert("RGB")
        prepared.thumbnail((2400, 2400))
        buffer = io.BytesIO()
        prepared.save(buffer, format="PNG")
        return buffer.getvalue()


def _ocr(png: bytes) -> str:
    executable = shutil.which("tesseract")
    if executable:
        command = [executable, "stdin", "stdout", "-l", "eng", "--psm", "6"]
    elif sys.platform == "darwin" and shutil.which("swift"):
        command = ["swift", str(Path(__file__).with_name("bill_ocr.swift"))]
    else:
        return ""
    try:
        result = subprocess.run(command, input=png, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=12, check=True)
        return result.stdout.decode("utf-8", errors="replace")
    except (OSError, subprocess.SubprocessError):
        return ""


def parse_bill(data: bytes) -> dict:
    if not data or len(data) > MAX_BYTES:
        raise ValueError("Select a nonempty file up to 5 MB.")
    if data.startswith(b"%PDF-"):
        with pymupdf.open(stream=data, filetype="pdf") as document:
            if document.needs_pass:
                raise ValueError("Remove the password before uploading this PDF.")
            if not 1 <= document.page_count <= MAX_PAGES:
                raise ValueError("Upload a PDF with one to six pages.")
            texts = [page.get_text(sort=True)[:24000] for page in document]
            scanned_pages = [index for index, text in enumerate(texts) if len(text.strip()) < 25]
            for index in scanned_pages[:2]:
                page = document[index]
                width = max(page.rect.width, page.rect.height, 1)
                scale = min(2.4, 2200 / width)
                texts[index] += "\n" + _ocr(page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False).tobytes("png"))
            text = "\n".join(texts)
            notices = ["OCR attempts up to two scanned pages. Verify all fields against the bill."] if scanned_pages else []
    elif data.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")):
        text = _ocr(_read_image(data))
        notices = ["Check OCR values against the original image."] if text.strip() else []
    else:
        raise ValueError("Upload a PDF, PNG, or JPEG bill.")

    extracted = extract_fields(text)
    if not extracted["fields"]:
        notices.append("No bill fields were recognized. Enter the values manually from the original document.")
        if not text.strip():
            notices.append("No readable text was found. Try a text-based PDF or a clearer scan.")
    return {**extracted, "notices": notices}


def reconcile_bill(bill: BillFields) -> dict:
    checks = []

    def add(name, status, message, expected=None, reported=None, unit=None):
        checks.append({
            "name": name, "status": status, "message": message,
            "expected": format(expected, "f") if expected is not None else None,
            "reported": format(reported, "f") if reported is not None else None,
            "difference": format(reported - expected, "f") if reported is not None and expected is not None else None,
            "unit": unit,
        })

    def compare(name, expected, reported, tolerance, unit):
        discrepancy = abs(reported - expected) > tolerance
        add(name, "discrepancy" if discrepancy else "match",
            "Review this difference against the bill and any unlisted charges or adjustments." if discrepancy else
            f"The values agree within {tolerance} {unit}.", expected, reported, unit)

    if bill.period_start is None or bill.period_end is None:
        add("Billing period", "not_checked", "Enter both dates to check their order.")
    elif bill.period_end < bill.period_start:
        add("Billing period", "discrepancy", "The end date is before the start date.")
    else:
        add("Billing period", "match", "The reviewed dates are in order.")

    if bill.flat_rate_confirmed and None not in (bill.units_kwh, bill.rate_inr_per_kwh, bill.energy_charge_inr):
        compare("Flat-rate energy charge", bill.units_kwh * bill.rate_inr_per_kwh,
                bill.energy_charge_inr, TOTAL_TOLERANCE, "INR")
    else:
        add("Flat-rate energy charge", "not_checked", "Confirm a single flat rate and enter billed units, rate, and energy charge.")

    if bill.breakdown_confirmed and bill.total_inr is not None and bill.energy_charge_inr is not None:
        other = (bill.fixed_charge_inr, bill.demand_charge_inr, bill.other_charge_inr, bill.tax_inr, bill.adjustment_inr)
        total = bill.energy_charge_inr + sum((amount for amount in other if amount is not None), Decimal(0))
        compare("Itemized charges vs. total", total, bill.total_inr, TOTAL_TOLERANCE, "INR")
    else:
        add("Itemized charges vs. total", "not_checked", "Enter the energy charge and total, and confirm you included all charges and credits.")

    if bill.meter_confirmed and None not in (bill.previous_reading, bill.current_reading, bill.multiplier, bill.units_kwh):
        if bill.current_reading < bill.previous_reading:
            add("Meter readings vs. units", "not_checked", "The register decreased. Check for a rollover, meter replacement, or a transposed reading.")
        else:
            compare("Meter readings vs. units", (bill.current_reading - bill.previous_reading) * bill.multiplier,
                    bill.units_kwh, USAGE_TOLERANCE, "kWh")
    else:
        add("Meter readings vs. units", "not_checked", "Confirm comparable readings and enter both readings, the multiplier, and billed units.")
    return {"checks": checks}


def parse_bill_in_worker(data: bytes) -> dict:
    try:
        result = subprocess.run(
            [sys.executable, "-m", "app.bill_review"], input=data,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=30, check=True,
        )
        reply = json.loads(result.stdout)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        raise ValueError("The document could not be read. Try a simpler PDF or a clearer image.") from error
    if "error" in reply:
        raise ValueError(reply["error"])
    return reply


if __name__ == "__main__":
    try:
        print(json.dumps(parse_bill(sys.stdin.buffer.read(MAX_BYTES + 1))))
    except ValueError as error:
        print(json.dumps({"error": str(error)}))
    except (OSError, RuntimeError, Image.DecompressionBombError):
        print(json.dumps({"error": "This PDF or image is damaged or exceeds the supported limits."}))
