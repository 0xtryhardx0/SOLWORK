#!/usr/bin/env python3
"""
SolWork Protocol v2 — Live Programmatic Artifact Verifier Serverless Endpoint
Endpoint: GET/POST /api/verify_artifact

Security controls:
- Strict CORS origin allow-list (no wildcard '*')
- Per-IP in-memory rate limiter (TODO(security): replace with distributed Redis/Upstash rate limit in prod)
- Strict file-type allow-list (.py, .xlsx, .docx) & 2 MB decoded payload cap
- Filename sanitization via os.path.basename() + UUID random filename inside TemporaryDirectory
- ZIP magic-byte verification (PK\x03\x04) & zip member path traversal check for OOXML (.xlsx/.docx)
- Hardened XML entity/DTD blocking inside _artifact_verifier.py
- TODO(security): In production multi-tenant deployment, execute untrusted .py code inside hardened
  gVisor/Docker sandboxes and scan uploaded Office files with AV/CDR macro-stripping.
"""

from __future__ import annotations

import base64
import binascii
from collections import defaultdict, deque
import io
import json
import os
import sys
import tempfile
import time
import uuid
import zipfile
from http.server import BaseHTTPRequestHandler
from typing import Any

API_DIR = os.path.dirname(os.path.abspath(__file__))
if API_DIR not in sys.path:
    sys.path.insert(0, API_DIR)

import _artifact_verifier as av  # noqa: E402

ALLOWED_ORIGINS = frozenset({
    "https://solwork-eight.vercel.app",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
})

MAX_REQUEST_BYTES = 3 * 1024 * 1024  # ~2 MB base64 + JSON envelope
MAX_DECODED_BYTES = 2 * 1024 * 1024  # 2 MB raw file cap
RATE_LIMIT_WINDOW_SEC = 60.0
RATE_LIMIT_MAX_REQUESTS = 40
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)

ALLOWED_EXTENSIONS = {
    "python": ".py",
    "xlsx": ".xlsx",
    "docx": ".docx",
}

PRESET_CATALOG = [
    {
        "id": "valid_python",
        "label": "Valid Python (Passes Hidden Tests)",
        "artifactType": "python",
        "expected": "APPROVED",
        "description": "O(n) two_sum with type hints, docstring, human rationale, and 3/3 hidden unit tests passing.",
    },
    {
        "id": "slop_python",
        "label": "Cheated Python (AI Slop + Stub)",
        "artifactType": "python",
        "expected": "REJECTED",
        "description": "Unstripped markdown fence, LLM conversational preamble, and broken return value.",
    },
    {
        "id": "banned_python",
        "label": "Unsafe Python (eval / import os)",
        "artifactType": "python",
        "expected": "REJECTED",
        "description": "Triggers AST negative constraint blocker on banned os import and eval() call.",
    },
    {
        "id": "valid_xlsx",
        "label": "Valid Excel (Real XLOOKUP/SUMIFS XML)",
        "artifactType": "xlsx",
        "expected": "APPROVED",
        "description": "Multi-sheet OOXML workbook with dynamic XLOOKUP/SUMIFS formula cells and Data Validation.",
    },
    {
        "id": "cheated_xlsx",
        "label": "Cheated Excel (Hardcoded Static Values)",
        "artifactType": "xlsx",
        "expected": "REJECTED",
        "description": "Static hardcoded cell values with zero <f> formula nodes in worksheet XML.",
    },
    {
        "id": "valid_docx",
        "label": "Valid Styled Word (.docx)",
        "artifactType": "docx",
        "expected": "APPROVED",
        "description": "OOXML document with Heading1/Heading2 styles, Auto-TOC field, and Track Changes.",
    },
    {
        "id": "fake_docx",
        "label": "Fake Word (Manual Spacing, No Styles)",
        "artifactType": "docx",
        "expected": "REJECTED",
        "description": "Manual blank paragraphs instead of Heading styles and missing required Auto-TOC.",
    },
]


def _check_rate_limit(client_ip: str) -> bool:
    now = time.monotonic()
    bucket = _RATE_BUCKETS[client_ip]
    while bucket and (now - bucket[0]) > RATE_LIMIT_WINDOW_SEC:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT_MAX_REQUESTS:
        return False
    bucket.append(now)
    return True


def _write_docx(path: str, body_xml: str) -> None:
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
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


def _write_xlsx(path: str, sheet_names: list[str], sheets_xml: list[str]) -> None:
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


def _run_preset(preset_id: str, worker_pubkey: str) -> tuple[dict[str, Any], dict[str, Any]]:
    with tempfile.TemporaryDirectory(prefix="solwork_preset_") as tmpdir:
        if preset_id == "valid_python":
            fpath = os.path.join(tmpdir, "valid_solver.py")
            with open(fpath, "w", encoding="utf-8") as f:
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
                fpath,
                rubric,
                task_id="preset_valid_python",
                worker_pubkey=worker_pubkey,
                worker_rationale="Used a hash map for O(n) single-pass lookup instead of O(n^2) nested loops.",
            )
            return res.to_dict(), {"presetId": preset_id, "filename": "valid_solver.py"}

        if preset_id == "slop_python":
            fpath = os.path.join(tmpdir, "slop_solver.py")
            with open(fpath, "w", encoding="utf-8") as f:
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
            res = av.verify_python_code(
                fpath,
                rubric,
                task_id="preset_slop_python",
                worker_pubkey=worker_pubkey,
            )
            return res.to_dict(), {"presetId": preset_id, "filename": "slop_solver.py"}

        if preset_id == "banned_python":
            fpath = os.path.join(tmpdir, "unsafe_eval.py")
            with open(fpath, "w", encoding="utf-8") as f:
                f.write("import os\ndef compute(x):\n    return eval(x)\n")
            rubric = {
                "required_functions": ["compute"],
                "hidden_tests": ["sub.compute('2 + 2') == 4"],
            }
            res = av.verify_python_code(
                fpath,
                rubric,
                task_id="preset_banned_python",
                worker_pubkey=worker_pubkey,
            )
            return res.to_dict(), {"presetId": preset_id, "filename": "unsafe_eval.py"}

        if preset_id == "valid_xlsx":
            fpath = os.path.join(tmpdir, "fx_model.xlsx")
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
                '<sheetData><row r="1"><c r="A1"><v>100</v></c></row></sheetData></worksheet>'
            )
            _write_xlsx(fpath, ["Summary", "Rates"], [sheet1, sheet2])
            rubric = {
                "min_sheets": 2,
                "min_formulas": 2,
                "required_functions": ["XLOOKUP", "SUMIFS"],
                "require_data_validation": True,
            }
            res = av.verify_xlsx_artifact(
                fpath,
                rubric,
                task_id="preset_valid_xlsx",
                worker_pubkey=worker_pubkey,
            )
            return res.to_dict(), {"presetId": preset_id, "filename": "fx_model.xlsx"}

        if preset_id == "cheated_xlsx":
            fpath = os.path.join(tmpdir, "hardcoded.xlsx")
            sheet1 = (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                '<sheetData><row r="1"><c r="A1"><v>4200</v></c></row></sheetData></worksheet>'
            )
            _write_xlsx(fpath, ["Summary"], [sheet1])
            rubric = {"min_sheets": 1, "min_formulas": 1, "required_functions": ["SUMIFS"]}
            res = av.verify_xlsx_artifact(
                fpath,
                rubric,
                task_id="preset_cheated_xlsx",
                worker_pubkey=worker_pubkey,
            )
            return res.to_dict(), {"presetId": preset_id, "filename": "hardcoded.xlsx"}

        if preset_id == "valid_docx":
            fpath = os.path.join(tmpdir, "audit_report.docx")
            words = " ".join(["upstream", "reservoir", "simulation", "telemetry", "pressure", "compliance"] * 6)
            body = (
                '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Executive Summary</w:t></w:r></w:p>'
                '<w:p><w:r><w:instrText>TOC \\o "1-3" \\h \\z \\u</w:instrText></w:r></w:p>'
                '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Methodology</w:t></w:r></w:p>'
                f'<w:p><w:r><w:t>{words}</w:t></w:r>'
                '<w:ins w:id="1" w:author="SolWorkQA"><w:r><w:t>Verified audit note.</w:t></w:r></w:ins></w:p>'
            )
            _write_docx(fpath, body)
            rubric = {
                "min_headings": 2,
                "require_toc": True,
                "require_track_changes": True,
                "min_words": 25,
            }
            res = av.verify_docx_artifact(
                fpath,
                rubric,
                task_id="preset_valid_docx",
                worker_pubkey=worker_pubkey,
            )
            return res.to_dict(), {"presetId": preset_id, "filename": "audit_report.docx"}

        if preset_id == "fake_docx":
            fpath = os.path.join(tmpdir, "lazy_report.docx")
            empty = "<w:p/>" * 5
            body = (
                '<w:p><w:r><w:t>FAKE HEADING</w:t></w:r></w:p>'
                f"{empty}"
                '<w:p><w:r><w:t>Short text only.</w:t></w:r></w:p>'
            )
            _write_docx(fpath, body)
            rubric = {"min_headings": 2, "require_toc": True, "min_words": 20}
            res = av.verify_docx_artifact(
                fpath,
                rubric,
                task_id="preset_fake_docx",
                worker_pubkey=worker_pubkey,
            )
            return res.to_dict(), {"presetId": preset_id, "filename": "lazy_report.docx"}

        raise ValueError("Unsupported preset")


def _validate_zip_members(raw_bytes: bytes) -> None:
    if not raw_bytes.startswith(b"PK\x03\x04"):
        raise ValueError("Invalid OOXML magic bytes: expected ZIP archive")
    with zipfile.ZipFile(io.BytesIO(raw_bytes), "r") as zf:
        for member in zf.namelist():
            norm = member.replace("\\", "/")
            if norm.startswith("/") or ".." in norm.split("/"):
                raise ValueError("Unsafe ZIP member path detected")


def _run_upload(payload: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any], int]:
    raw_filename = str(payload.get("filename") or "")
    safe_name = os.path.basename(raw_filename.replace("\\", "/")).strip()
    if not safe_name:
        return {"error": "Filename is required"}, {}, 400

    artifact_type = str(payload.get("artifactType") or "").lower().strip()
    if artifact_type not in ALLOWED_EXTENSIONS:
        return {"error": "Unsupported artifactType. Allowed: python, xlsx, docx"}, {}, 400

    expected_ext = ALLOWED_EXTENSIONS[artifact_type]
    if not safe_name.lower().endswith(expected_ext):
        return {"error": f"File extension must be {expected_ext} for {artifact_type}"}, {}, 400

    b64_str = payload.get("contentBase64")
    if not isinstance(b64_str, str) or not b64_str.strip():
        return {"error": "contentBase64 is required"}, {}, 400

    if "," in b64_str and b64_str.strip().startswith("data:"):
        b64_str = b64_str.split(",", 1)[1]

    # Quick pre-check before decode to block oversized payloads early
    if len(b64_str) > (MAX_DECODED_BYTES * 4 // 3) + 64:
        return {"error": "File exceeds 2 MB upload limit"}, {}, 413

    try:
        raw_bytes = base64.b64decode(b64_str, validate=True)
    except (binascii.Error, ValueError):
        return {"error": "Invalid base64 payload"}, {}, 400

    if len(raw_bytes) == 0:
        return {"error": "Uploaded file is empty"}, {}, 400
    if len(raw_bytes) > MAX_DECODED_BYTES:
        return {"error": "File exceeds 2 MB upload limit"}, {}, 413

    if artifact_type in ("xlsx", "docx"):
        try:
            _validate_zip_members(raw_bytes)
        except (zipfile.BadZipFile, ValueError) as exc:
            return {"error": str(exc)}, {}, 400
    else:
        try:
            raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            return {"error": "Python file must be valid UTF-8 text"}, {}, 400

    ai_mode = str(payload.get("aiPolicyMode") or "AI_ASSISTED_ALLOWED")
    if ai_mode not in ("AI_ASSISTED_ALLOWED", "HUMAN_GROUNDED_ONLY"):
        return {"error": "Invalid aiPolicyMode"}, {}, 400

    worker_pubkey = str(payload.get("workerPubkey") or "worker_sandbox")[:64]
    worker_rationale = str(payload.get("workerRationale") or "")[:2000]
    rubric = payload.get("rubric") if isinstance(payload.get("rubric"), dict) else {}
    if not rubric:
        if artifact_type == "python":
            rubric = {"require_docstrings": False, "require_type_hints": False}
        elif artifact_type == "xlsx":
            rubric = {"min_sheets": 1, "min_formulas": 1}
        elif artifact_type == "docx":
            rubric = {"min_headings": 1, "min_words": 10}

    with tempfile.TemporaryDirectory(prefix="solwork_upload_") as tmpdir:
        unique_name = f"{uuid.uuid4().hex}{expected_ext}"
        target_path = os.path.realpath(os.path.join(tmpdir, unique_name))
        tmpdir_real = os.path.realpath(tmpdir) + os.sep
        if not target_path.startswith(tmpdir_real):
            return {"error": "Invalid storage path"}, {}, 400

        with open(target_path, "wb") as f:
            f.write(raw_bytes)

        if artifact_type == "python":
            res = av.verify_python_code(
                target_path,
                rubric,
                task_id=f"upload_{uuid.uuid4().hex[:8]}",
                worker_pubkey=worker_pubkey,
                ai_policy_mode=ai_mode,  # type: ignore[arg-type]
                worker_rationale=worker_rationale,
            )
        elif artifact_type == "xlsx":
            res = av.verify_xlsx_artifact(
                target_path,
                rubric,
                task_id=f"upload_{uuid.uuid4().hex[:8]}",
                worker_pubkey=worker_pubkey,
                ai_policy_mode=ai_mode,  # type: ignore[arg-type]
                worker_rationale=worker_rationale,
            )
        else:
            res = av.verify_docx_artifact(
                target_path,
                rubric,
                task_id=f"upload_{uuid.uuid4().hex[:8]}",
                worker_pubkey=worker_pubkey,
                ai_policy_mode=ai_mode,  # type: ignore[arg-type]
                worker_rationale=worker_rationale,
            )

        return res.to_dict(), {"originalFilename": safe_name, "bytes": len(raw_bytes)}, 200


def process_verify_request(payload: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """Pure request processor reusable by HTTP handler and unit tests."""
    if not isinstance(payload, dict):
        return {"error": "Invalid JSON body"}, 400

    worker_pubkey = str(payload.get("workerPubkey") or "worker_sandbox")[:64]
    preset = payload.get("preset")
    if preset is not None:
        preset_id = str(preset).strip()
        valid_ids = {p["id"] for p in PRESET_CATALOG}
        if preset_id not in valid_ids:
            return {"error": "Unknown preset identifier"}, 400
        result, meta = _run_preset(preset_id, worker_pubkey)
        return {"ok": True, "mode": "preset", "meta": meta, "result": result}, 200

    result_or_err, meta, status = _run_upload(payload)
    if status != 200:
        return result_or_err, status
    return {"ok": True, "mode": "upload", "meta": meta, "result": result_or_err}, 200


class handler(BaseHTTPRequestHandler):
    def _send_security_headers(self) -> None:
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json; charset=utf-8")

    def _send_json(self, status: int, body: dict[str, Any]) -> None:
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self._send_security_headers()
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def _client_ip(self) -> str:
        fwd = self.headers.get("X-Forwarded-For", "")
        if fwd:
            return fwd.split(",")[0].strip()
        return self.client_address[0] if self.client_address else "unknown"

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._send_security_headers()
        self.end_headers()

    def do_GET(self) -> None:
        if not _check_rate_limit(self._client_ip()):
            self._send_json(429, {"error": "Rate limit exceeded. Try again shortly."})
            return
        self._send_json(
            200,
            {
                "ok": True,
                "service": "SolWork Deterministic Artifact Verifier",
                "supportedTypes": list(ALLOWED_EXTENSIONS.keys()),
                "maxFileSizeBytes": MAX_DECODED_BYTES,
                "presets": PRESET_CATALOG,
            },
        )

    def do_POST(self) -> None:
        if not _check_rate_limit(self._client_ip()):
            self._send_json(429, {"error": "Rate limit exceeded. Try again shortly."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length header"})
            return

        if length <= 0 or length > MAX_REQUEST_BYTES:
            self._send_json(413 if length > MAX_REQUEST_BYTES else 400, {"error": "Invalid request payload size"})
            return

        try:
            raw = self.rfile.read(length)
            payload = json.loads(raw.decode("utf-8"))
            response_body, status = process_verify_request(payload)
            self._send_json(status, response_body)
        except json.JSONDecodeError:
            self._send_json(400, {"error": "Malformed JSON payload"})
        except Exception:
            self._send_json(500, {"error": "Artifact verification service encountered an internal error"})

