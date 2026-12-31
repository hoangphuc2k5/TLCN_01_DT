"""Read the supplied survey ZIP and print aggregate metrics only (stdlib)."""
import hashlib
import io
import json
import statistics
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter

NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def read_sheet(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as book:
        shared = []
        if "xl/sharedStrings.xml" in book.namelist():
            root = ET.fromstring(book.read("xl/sharedStrings.xml"))
            shared = ["".join(t.text or "" for t in s.findall(".//s:t", NS))
                      for s in root.findall("s:si", NS)]
        workbook = ET.fromstring(book.read("xl/workbook.xml"))
        sheet = workbook.find(".//s:sheet", NS)
        relations = ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))
        target = next(r.get("Target") for r in relations
                      if r.get("Id") == sheet.get("{" + REL + "}id")).lstrip("/")
        path = target if target.startswith("xl/") else "xl/" + target
        rows = []
        for row in ET.fromstring(book.read(path)).findall(".//s:sheetData/s:row", NS):
            values = {}
            for cell in row.findall("s:c", NS):
                col = "".join(c for c in cell.get("r") if c.isalpha())
                value = cell.find("s:v", NS)
                text = value.text if value is not None else ""
                if cell.get("t") == "s" and text:
                    text = shared[int(text)]
                elif cell.get("t") == "inlineStr":
                    text = "".join(t.text or "" for t in cell.findall(".//s:t", NS))
                values[col] = text or ""
            rows.append(values)
        return rows[1:]


def summarize(path):
    uat_name = "Khao_sat_EduMoet_30_phan_hoi.xlsx"
    context_name = "PHIẾU KHẢO SÁT THỰC TRẠNG_TLCN_01_ĐT (Câu trả lời).xlsx"
    with zipfile.ZipFile(path) as bundle:
        raw_uat, raw_context = bundle.read(uat_name), bundle.read(context_name)
    uat, context = read_sheet(raw_uat), read_sheet(raw_context)
    scores = []
    for row in uat:
        answers = [int(row[c]) for c in "EFGHIJKLMN"]
        if any(v < 1 or v > 5 for v in answers):
            raise ValueError("SUS answer outside 1..5")
        scores.append(sum(v - 1 if i % 2 == 0 else 5 - v
                          for i, v in enumerate(answers)) * 2.5)
    if not scores:
        raise ValueError("No UAT responses")
    names = [r.get("C", "") for r in context if r.get("C", "").strip()]
    return {
        "source_sha256": {uat_name: hashlib.sha256(raw_uat).hexdigest(),
                          context_name: hashlib.sha256(raw_context).hexdigest()},
        "uat": {"responses": len(uat), "completion_self_report": dict(Counter(r.get("D", "") for r in uat)),
                "sus_mean": statistics.mean(scores), "sus_median": statistics.median(scores),
                "sus_min": min(scores), "sus_max": max(scores),
                "sus_at_least_80": sum(s >= 80 for s in scores)},
        "context": {"responses": len(context), "organization_strings_raw": len(set(names)),
                    "organization_strings_trimmed": len({s.strip() for s in names})},
        "limitations": ["No verified date for UAT responses", "No retest data included",
                        "Organization strings are self-declared and not verified entity IDs"]
    }


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python survey-metrics.py <survey-bundle.zip>")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(summarize(sys.argv[1]), ensure_ascii=False, indent=2))
