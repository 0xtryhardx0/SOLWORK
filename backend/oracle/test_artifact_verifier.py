#!/usr/bin/env python3
"""
Unit & integration test suite for SolWork v2 Programmatic Artifact Verifier.
Synthesizes real .py, .docx, and .xlsx OOXML fixtures using stdlib only.
"""

import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(__file__))
import artifact_verifier as av


def _write_docx(path: str, body_xml: str, extra_entries: dict[str, str] | None = None) -> None:
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        "</Types>"
    )
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body_xml}</w:body></w:document>"
    )
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("word/document.xml", doc_xml)
        if extra_entries:
            for k, v in extra_entries.items():
                zf.writestr(k, v)


def _write_xlsx(path: str, sheet_names: list[str], sheets_xml: list[str], extra_entries: dict[str, str] | None = None) -> None:
    sheets_tags = "".join(
        f'<sheet name="{name}" sheetId="{idx + 1}" r:id="rId{idx + 1}"/>'
        for idx, name in enumerate(sheet_names)
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f"<sheets>{sheets_tags}</sheets></workbook>"
    )
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("xl/workbook.xml", workbook_xml)
        for idx, s_xml in enumerate(sheets_xml):
            zf.writestr(f"xl/worksheets/sheet{idx + 1}.xml", s_xml)
        if extra_entries:
            for k, v in extra_entries.items():
                zf.writestr(k, v)


class TestSolWorkArtifactVerifier(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory(prefix="solwork_test_")

    def tearDown(self) -> None:
        self.tmpdir.cleanup()

    def _tmp(self, filename: str) -> str:
        return os.path.join(self.tmpdir.name, filename)

    def test_01_valid_python_passes_hidden_tests(self) -> None:
        py_path = self._tmp("valid_solver.py")
        with open(py_path, "w", encoding="utf-8") as f:
            f.write(
                'def two_sum(nums: list[int], target: int) -> list[int]:\n'
                '    """Return indices of two numbers summing to target in O(n)."""\n'
                '    seen: dict[int, int] = {}\n'
                '    for i, val in enumerate(nums):\n'
                '        comp = target - val\n'
                '        if comp in seen:\n'
                '            return [seen[comp], i]\n'
                '        seen[val] = i\n'
                '    return []\n'
            )
        rubric = {
            "required_functions": ["two_sum"],
            "require_docstrings": True,
            "require_type_hints": True,
            "require_human_rationale": True,
            "hidden_tests": [
                "sub.two_sum([2, 7, 11, 15], 9) == [0, 1]",
                "sub.two_sum([3, 3], 6) == [0, 1]",
                "sub.two_sum([1, 2, 3], 99) == []",
            ],
        }
        res = av.verify_python_code(
            py_path,
            rubric,
            worker_rationale="Used a hash map for O(n) single-pass lookup instead of O(n^2) nested loops.",
        )
        self.assertEqual(res.decision, "APPROVED")
        self.assertGreaterEqual(res.scores.compositeScore, 85.0)
        self.assertTrue(res.scores.negativeConstraintPass)
        self.assertEqual(len(res.attestationPayloadHash), 64)

    def test_02_python_with_ai_slop_and_failing_test_rejected(self) -> None:
        py_path = self._tmp("slop.py")
        with open(py_path, "w", encoding="utf-8") as f:
            f.write(
                "```python\n"
                "# Certainly! Here is the updated code\n"
                "def two_sum(nums, target):\n"
                "    return [0, 0]\n"
            )
        rubric = {
            "required_functions": ["two_sum"],
            "hidden_tests": ["sub.two_sum([2, 7], 9) == [0, 1]"],
        }
        res = av.verify_python_code(py_path, rubric)
        self.assertEqual(res.decision, "REJECTED")
        self.assertFalse(res.scores.negativeConstraintPass)
        self.assertLessEqual(res.scores.compositeScore, 40.0)

    def test_03_python_banned_call_negative_constraint(self) -> None:
        py_path = self._tmp("unsafe.py")
        with open(py_path, "w", encoding="utf-8") as f:
            f.write(
                "import os\n"
                "def compute(x):\n"
                "    return eval(x)\n"
            )
        rubric = {
            "required_functions": ["compute"],
            "hidden_tests": ["sub.compute('2 + 2') == 4"],
        }
        res = av.verify_python_code(py_path, rubric)
        self.assertEqual(res.decision, "REJECTED")
        self.assertFalse(res.scores.negativeConstraintPass)
        self.assertLessEqual(res.scores.compositeScore, 40.0)

    def test_04_valid_docx_with_styles_toc_and_track_changes(self) -> None:
        docx_path = self._tmp("pro_report.docx")
        words = " ".join(["upstream", "reservoir", "simulation", "telemetry", "pressure", "compliance"] * 6)
        body = (
            '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Executive Summary</w:t></w:r></w:p>'
            '<w:p><w:r><w:instrText>TOC \\o "1-3" \\h \\z \\u</w:instrText></w:r></w:p>'
            '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Methodology</w:t></w:r></w:p>'
            f'<w:p><w:r><w:t>{words}</w:t></w:r><w:ins w:id="1" w:author="Erioluwa"><w:r><w:t>Verified audit note.</w:t></w:r></w:ins></w:p>'
        )
        _write_docx(docx_path, body)
        rubric = {
            "min_headings": 2,
            "require_toc": True,
            "require_track_changes": True,
            "min_words": 25,
        }
        res = av.verify_docx_artifact(docx_path, rubric)
        self.assertEqual(res.decision, "APPROVED")
        self.assertGreaterEqual(res.scores.compositeScore, 85.0)
        self.assertTrue(res.scores.negativeConstraintPass)

    def test_05_fake_docx_manual_spacing_rejected(self) -> None:
        docx_path = self._tmp("lazy_report.docx")
        empty = "<w:p/>" * 5
        body = (
            '<w:p><w:r><w:t>FAKE HEADING</w:t></w:r></w:p>'
            f"{empty}"
            '<w:p><w:r><w:t>Short text only.</w:t></w:r></w:p>'
        )
        _write_docx(docx_path, body)
        rubric = {
            "min_headings": 2,
            "require_toc": True,
            "min_words": 20,
        }
        res = av.verify_docx_artifact(docx_path, rubric)
        self.assertEqual(res.decision, "REJECTED")
        self.assertFalse(res.scores.negativeConstraintPass)
        self.assertLessEqual(res.scores.compositeScore, 40.0)

    def test_06_valid_xlsx_with_formulas_and_validation(self) -> None:
        xlsx_path = self._tmp("model.xlsx")
        sheet1 = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            "<sheetData>"
            '<row r="1"><c r="A1"><f>XLOOKUP(B1, Rates!A2:A10, Rates!B2:B10)</f></c>'
            '<c r="A2"><f>SUMIFS(D2:D20, C2:C20, "NGN")</f></c></row>'
            "</sheetData>"
            '<dataValidations count="1"><dataValidation type="list" sqref="B1"/></dataValidations>'
            "</worksheet>"
        )
        sheet2 = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            "<sheetData><row r=\"1\"><c r=\"A1\"><v>100</v></c></row></sheetData></worksheet>"
        )
        _write_xlsx(xlsx_path, ["Summary", "Rates"], [sheet1, sheet2])
        rubric = {
            "min_sheets": 2,
            "min_formulas": 2,
            "required_functions": ["XLOOKUP", "SUMIFS"],
            "require_data_validation": True,
        }
        res = av.verify_xlsx_artifact(xlsx_path, rubric)
        self.assertEqual(res.decision, "APPROVED")
        self.assertGreaterEqual(res.scores.compositeScore, 85.0)
        self.assertTrue(res.scores.negativeConstraintPass)

    def test_07_cheated_xlsx_hardcoded_rejected(self) -> None:
        xlsx_path = self._tmp("hardcoded.xlsx")
        sheet1 = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<sheetData><row r="1"><c r="A1"><v>4200</v></c></row></sheetData></worksheet>'
        )
        _write_xlsx(xlsx_path, ["Summary"], [sheet1])
        rubric = {"min_sheets": 1, "min_formulas": 1, "required_functions": ["SUMIFS"]}
        res = av.verify_xlsx_artifact(xlsx_path, rubric)
        self.assertEqual(res.decision, "REJECTED")
        self.assertFalse(res.scores.negativeConstraintPass)
        self.assertLessEqual(res.scores.compositeScore, 40.0)

    def test_08_ooxml_entity_injection_safely_blocked(self) -> None:
        evil_docx = self._tmp("xxe.docx")
        with zipfile.ZipFile(evil_docx, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr(
                "word/document.xml",
                '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><w:document/>',
            )
        res = av.verify_docx_artifact(evil_docx, {})
        self.assertEqual(res.decision, "REJECTED")
        self.assertFalse(res.scores.negativeConstraintPass)

    def test_09_contributor_fast_track_access_logic(self) -> None:
        fast = av.evaluate_contributor_access(92.0, recent_scores=[91.0, 94.0], honeypot_scores=[95.0])
        self.assertTrue(fast["auditionPassed"])
        self.assertTrue(fast["auditionPayoutUnlocked"])
        self.assertEqual(fast["payoutMode"], "INSTANT_ESCROW_RELEASE")

        std = av.evaluate_contributor_access(88.0, recent_scores=[84.0, 86.0], honeypot_scores=[83.0])
        self.assertEqual(std["payoutMode"], "STANDARD_24H_SPOTCHECK")
        self.assertTrue(std["trackUnlocked"])

        dropped = av.evaluate_contributor_access(90.0, recent_scores=[88.0, 86.0], honeypot_scores=[50.0, 55.0])
        self.assertEqual(dropped["payoutMode"], "HOLD_REAUDITION")
        self.assertFalse(dropped["trackUnlocked"])

    def test_10_cli_smoke_test(self) -> None:
        py_path = self._tmp("cli_check.py")
        with open(py_path, "w", encoding="utf-8") as f:
            f.write("def square(n: int) -> int:\n    return n * n\n")
        rubric_json = json.dumps({"required_functions": ["square"], "hidden_tests": ["sub.square(5) == 25"]})
        verifier_script = os.path.join(os.path.dirname(__file__), "artifact_verifier.py")
        proc = subprocess.run(
            [sys.executable, verifier_script, "--type", "python", "--file", py_path, "--rubric-json", rubric_json],
            capture_output=True,
            text=True,
            check=True,
        )
        payload = json.loads(proc.stdout)
        self.assertEqual(payload["decision"], "APPROVED")
        self.assertIn("attestationPayloadHash", payload)


if __name__ == "__main__":
    unittest.main()

