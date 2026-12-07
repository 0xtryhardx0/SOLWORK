#!/usr/bin/env python3
"""
SolWork Protocol v2 — Zero-Dependency Programmatic Artifact Verifier

Deterministically audits Python, Word (.docx), and Excel (.xlsx) submissions
before (or alongside) LLM-as-a-Judge evaluation and Ed25519 escrow attestation.
Eliminates live screenshares and unpaid webcam interviews by verifying real
work artifacts asynchronously.

Note: Prototype Python test execution uses an isolated subprocess (`python -I`)
with AST call/import filtering inside a temporary directory. Production deployments
must execute untrusted code inside hardened Docker or gVisor containers.
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import asdict, dataclass, field
from typing import Any, Literal

AIPolicyMode = Literal["AI_ASSISTED_ALLOWED", "HUMAN_GROUNDED_ONLY"]

DEFAULT_BANNED_CALLS = frozenset({
    "eval",
    "exec",
    "__import__",
    "open",
    "compile",
    "breakpoint",
})

DEFAULT_BANNED_IMPORTS = frozenset({
    "os",
    "subprocess",
    "socket",
    "shutil",
    "ctypes",
    "importlib",
    "multiprocessing",
    "pty",
})

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
S_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"

SLOP_PATTERNS = [
    (re.compile(r"```(?:python|py|json|docx|xlsx)?", re.IGNORECASE), "Unstripped markdown code fence in artifact"),
    (re.compile(r"\bas an ai(?: language)? model\b", re.IGNORECASE), "Generic AI assistant refusal/disclaimer phrase"),
    (re.compile(r"\b(?:certainly|sure)!?\s+here(?:'s| is)\s+(?:the|your|an)\s+(?:updated|complete|requested)", re.IGNORECASE), "Unedited conversational LLM preamble"),
    (re.compile(r"#\s*TODO\s*:\s*implement\b", re.IGNORECASE), "Unfinished TODO placeholder stub"),
    (re.compile(r"\braise\s+NotImplementedError\b"), "Unimplemented stub raising NotImplementedError"),
]


@dataclass
class ComplianceItem:
    rule: str
    passed: bool
    detail: str = ""


@dataclass
class VerificationScores:
    deterministicCheckScore: float
    qualityAndAccuracy: float
    negativeConstraintPass: bool
    aiSlopSignalScore: int
    compositeScore: float


@dataclass
class VerificationResult:
    taskId: str
    workerPubkey: str
    artifactType: str
    rubricVersion: str
    aiPolicyMode: str
    scores: VerificationScores
    complianceChecklist: list[ComplianceItem] = field(default_factory=list)
    decision: str = "REJECTED"
    hostActionRequired: bool = False
    artifactSha256: str = ""
    attestationPayloadHash: str = ""
    feedback: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), indent=2, sort_keys=False)


def _sha256_file(file_path: str) -> str:
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _finalize_result(
    *,
    task_id: str,
    worker_pubkey: str,
    artifact_type: str,
    rubric_version: str,
    ai_policy_mode: str,
    det_score: float,
    quality_score: float,
    negative_pass: bool,
    slop_score: int,
    checklist: list[ComplianceItem],
    feedback: list[str],
    artifact_sha256: str,
) -> VerificationResult:
    """Computes composite score, applies negative-constraint cap, and hashes attestation payload."""
    det_clamped = max(0.0, min(100.0, round(det_score, 2)))
    qual_clamped = max(0.0, min(100.0, round(quality_score, 2)))
    composite = round(0.70 * det_clamped + 0.30 * qual_clamped, 2)

    if not negative_pass:
        composite = min(composite, 40.0)
        decision = "REJECTED"
        host_action = False
    elif composite >= 85.0:
        decision = "APPROVED"
        host_action = False
    elif composite >= 60.0:
        decision = "REVIEW_REQUIRED"
        host_action = True
    else:
        decision = "REJECTED"
        host_action = False

    scores = VerificationScores(
        deterministicCheckScore=det_clamped,
        qualityAndAccuracy=qual_clamped,
        negativeConstraintPass=negative_pass,
        aiSlopSignalScore=slop_score,
        compositeScore=composite,
    )

    canonical_payload = json.dumps(
        {
            "taskId": task_id,
            "workerPubkey": worker_pubkey,
            "artifactType": artifact_type,
            "rubricVersion": rubric_version,
            "aiPolicyMode": ai_policy_mode,
            "scores": asdict(scores),
            "decision": decision,
            "artifactSha256": artifact_sha256,
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    attestation_hash = hashlib.sha256(canonical_payload).hexdigest()

    return VerificationResult(
        taskId=task_id,
        workerPubkey=worker_pubkey,
        artifactType=artifact_type,
        rubricVersion=rubric_version,
        aiPolicyMode=ai_policy_mode,
        scores=scores,
        complianceChecklist=checklist,
        decision=decision,
        hostActionRequired=host_action,
        artifactSha256=artifact_sha256,
        attestationPayloadHash=attestation_hash,
        feedback=feedback,
    )


def _detect_ai_slop(text: str, rationale: str = "") -> tuple[int, list[str]]:
    """
    Detects lazy, unreviewed AI slop markers (markdown fences, conversational preambles,
    placeholder stubs) without penalizing genuine engineering output.
    Returns (slop_score 0..100, list of flag descriptions).
    """
    flags: list[str] = []
    combined = f"{text}\n{rationale}"
    for pattern, label in SLOP_PATTERNS:
        if pattern.search(combined):
            flags.append(label)

    # Extra check for excessively repetitive generic filler phrases in rationales
    if rationale:
        lower_rat = rationale.strip().lower()
        if any(p in lower_rat for p in ("in conclusion,", "overall, this solution", "delves into")):
            flags.append("Generic template phrasing in human rationale")

    slop_score = min(100, len(flags) * 30)
    return slop_score, flags


def _safe_read_ooxml_entries(
    zip_path: str,
    target_prefixes: tuple[str, ...],
    max_bytes: int = 25 * 1024 * 1024,
    max_entries: int = 500,
) -> dict[str, bytes]:
    """
    Safely reads selected XML entries from an OOXML (.docx/.xlsx) ZIP archive in memory.
    Blocks path traversal, zip bombs, excessive entry counts, and XML DOCTYPE/ENTITY payloads.
    """
    if not zipfile.is_zipfile(zip_path):
        raise ValueError("Invalid OOXML container: file is not a valid ZIP archive")

    entries: dict[str, bytes] = {}
    total_uncompressed = 0

    with zipfile.ZipFile(zip_path, "r") as zf:
        infos = zf.infolist()
        if len(infos) > max_entries:
            raise ValueError(f"ZIP entry limit exceeded ({len(infos)} > {max_entries})")

        for info in infos:
            name = info.filename
            # Reject absolute paths or traversal segments
            if name.startswith("/") or name.startswith("\\") or ".." in name.split("/") or ".." in name.split("\\"):
                raise ValueError(f"Unsafe ZIP entry path detected: {name}")

            total_uncompressed += info.file_size
            if total_uncompressed > max_bytes:
                raise ValueError(f"ZIP uncompressed size limit exceeded (>{max_bytes} bytes)")

            if any(name == p or name.startswith(p) for p in target_prefixes) and not info.is_dir():
                raw = zf.read(name)
                if len(raw) > max_bytes:
                    raise ValueError(f"Single XML entry exceeds size limit: {name}")
                upper_head = raw[:4096].upper()
                if b"<!DOCTYPE" in upper_head or b"<!ENTITY" in upper_head:
                    raise ValueError(f"Unsafe XML DOCTYPE/ENTITY declaration rejected in {name}")
                entries[name] = raw

    return entries


def _validate_rationale(
    rationale: str,
    ai_policy_mode: str,
    require_rationale: bool,
    checklist: list[ComplianceItem],
    feedback: list[str],
) -> tuple[bool, float]:
    """Validates optional/required human trade-off rationale. Returns (passed, quality_penalty)."""
    if not require_rationale:
        return True, 0.0

    cleaned = rationale.strip()
    if len(cleaned) < 25:
        checklist.append(
            ComplianceItem(
                rule="Human engineering rationale provided (>= 25 chars)",
                passed=False,
                detail=f"Received {len(cleaned)} characters",
            )
        )
        feedback.append("Provide a concise rationale (>= 25 chars) explaining your design choice or trade-off.")
        return False, 25.0

    # Check for concrete reasoning indicators rather than empty filler
    slop_score, _ = _detect_ai_slop("", cleaned)
    if ai_policy_mode == "HUMAN_GROUNDED_ONLY" and slop_score > 0:
        checklist.append(
            ComplianceItem(
                rule="Human rationale free of synthetic boilerplate",
                passed=False,
                detail="Boilerplate markers detected in rationale",
            )
        )
        feedback.append("Human rationale appears boilerplate/synthetic under HUMAN_GROUNDED_ONLY policy.")
        return False, 30.0

    checklist.append(
        ComplianceItem(
            rule="Human engineering rationale provided (>= 25 chars)",
            passed=True,
            detail=f"{len(cleaned)} chars verified",
        )
    )
    return True, 0.0


def verify_python_code(
    file_path: str,
    rubric: dict[str, Any],
    task_id: str = "task_py_001",
    worker_pubkey: str = "worker_default",
    ai_policy_mode: AIPolicyMode = "AI_ASSISTED_ALLOWED",
    worker_rationale: str = "",
) -> VerificationResult:
    """
    Verifies a Python submission using AST parsing, security constraint checks,
    isolated hidden-test execution, and AI-slop / rationale checks.
    """
    rubric_version = str(rubric.get("rubricVersion", "v1.0"))
    artifact_sha = _sha256_file(file_path)
    checklist: list[ComplianceItem] = []
    feedback: list[str] = []
    negative_pass = True

    with open(file_path, "r", encoding="utf-8", errors="replace") as f:
        source = f.read()

    slop_score, slop_flags = _detect_ai_slop(source, worker_rationale)
    slop_threshold = 0 if ai_policy_mode == "HUMAN_GROUNDED_ONLY" else 29
    if slop_score > slop_threshold:
        negative_pass = False
        checklist.append(
            ComplianceItem(
                rule="No unreviewed AI slop or placeholder stubs",
                passed=False,
                detail="; ".join(slop_flags),
            )
        )
        feedback.append(f"Artifact flagged for AI slop/placeholders: {'; '.join(slop_flags)}")
    else:
        checklist.append(
            ComplianceItem(
                rule="No unreviewed AI slop or placeholder stubs",
                passed=True,
                detail="Clean code artifact",
            )
        )

    # 1. AST Parsing
    try:
        tree = ast.parse(source, filename=os.path.basename(file_path))
        checklist.append(ComplianceItem(rule="Valid Python syntax (AST parse)", passed=True, detail="Parsed cleanly"))
    except SyntaxError as exc:
        checklist.append(
            ComplianceItem(rule="Valid Python syntax (AST parse)", passed=False, detail=f"Line {exc.lineno}: {exc.msg}")
        )
        feedback.append(f"Python SyntaxError at line {exc.lineno}: {exc.msg}")
        return _finalize_result(
            task_id=task_id,
            worker_pubkey=worker_pubkey,
            artifact_type="python",
            rubric_version=rubric_version,
            ai_policy_mode=ai_policy_mode,
            det_score=0.0,
            quality_score=0.0,
            negative_pass=False,
            slop_score=slop_score,
            checklist=checklist,
            feedback=feedback,
            artifact_sha256=artifact_sha,
        )

    # 2. Forbidden calls / imports check (Negative Constraint)
    banned_calls = set(rubric.get("banned_calls", DEFAULT_BANNED_CALLS))
    banned_imports = set(rubric.get("banned_imports", DEFAULT_BANNED_IMPORTS))
    violations: list[str] = []

    defined_funcs: dict[str, ast.FunctionDef | ast.AsyncFunctionDef] = {}
    defined_classes: set[str] = set()

    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            defined_funcs[node.name] = node
        elif isinstance(node, ast.ClassDef):
            defined_classes.add(node.name)
        elif isinstance(node, ast.Import):
            for alias in node.names:
                root_mod = alias.name.split(".")[0]
                if root_mod in banned_imports:
                    violations.append(f"import {alias.name}")
        elif isinstance(node, ast.ImportFrom) and node.module:
            root_mod = node.module.split(".")[0]
            if root_mod in banned_imports:
                violations.append(f"from {node.module} import ...")
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in banned_calls:
                violations.append(f"call {node.func.id}()")
            elif isinstance(node.func, ast.Attribute) and node.func.attr in banned_calls:
                violations.append(f"call .{node.func.attr}()")

    if violations:
        negative_pass = False
        detail = ", ".join(sorted(set(violations)))
        checklist.append(ComplianceItem(rule="No banned calls or unsafe imports", passed=False, detail=detail))
        feedback.append(f"Negative constraint violation (forbidden API/import): {detail}")
    else:
        checklist.append(ComplianceItem(rule="No banned calls or unsafe imports", passed=True, detail="Zero violations"))

    # 3. Required functions / classes & quality checks
    required_funcs = list(rubric.get("required_functions", []))
    missing_funcs = [fn for fn in required_funcs if fn not in defined_funcs and fn not in defined_classes]
    if required_funcs:
        if missing_funcs:
            checklist.append(
                ComplianceItem(
                    rule="Required functions/classes present",
                    passed=False,
                    detail=f"Missing: {', '.join(missing_funcs)}",
                )
            )
            feedback.append(f"Missing required symbol(s): {', '.join(missing_funcs)}")
        else:
            checklist.append(
                ComplianceItem(
                    rule="Required functions/classes present",
                    passed=True,
                    detail=", ".join(required_funcs),
                )
            )

    # Check type hints & docstrings for quality score
    quality_score = 100.0
    if rubric.get("require_docstrings", False):
        missing_docs = [
            name for name in (required_funcs or list(defined_funcs.keys()))
            if name in defined_funcs and not ast.get_docstring(defined_funcs[name])
        ]
        if missing_docs:
            quality_score -= 20.0
            checklist.append(
                ComplianceItem(rule="Docstrings present on functions", passed=False, detail=f"Missing: {', '.join(missing_docs)}")
            )
            feedback.append(f"Add concise docstrings to: {', '.join(missing_docs)}")
        else:
            checklist.append(ComplianceItem(rule="Docstrings present on functions", passed=True, detail="Verified"))

    if rubric.get("require_type_hints", False):
        untyped = []
        for name in (required_funcs or list(defined_funcs.keys())):
            if name in defined_funcs:
                fn = defined_funcs[name]
                args_to_check = [a for a in fn.args.args if a.arg != "self"]
                if any(a.annotation is None for a in args_to_check) or fn.returns is None:
                    untyped.append(name)
        if untyped:
            quality_score -= 15.0
            checklist.append(
                ComplianceItem(rule="Type annotations present", passed=False, detail=f"Incomplete on: {', '.join(untyped)}")
            )
            feedback.append(f"Add parameter and return type annotations to: {', '.join(untyped)}")
        else:
            checklist.append(ComplianceItem(rule="Type annotations present", passed=True, detail="Verified"))

    _, rat_penalty = _validate_rationale(
        worker_rationale,
        ai_policy_mode,
        bool(rubric.get("require_human_rationale", False)),
        checklist,
        feedback,
    )
    quality_score -= rat_penalty

    # 4. Isolated hidden-test execution
    hidden_tests: list[str] = list(rubric.get("hidden_tests", []))
    passed_tests = 0
    if hidden_tests and not violations:
        timeout_sec = float(rubric.get("timeout_seconds", 3.0))
        with tempfile.TemporaryDirectory(prefix="solwork_py_") as tmpdir:
            sub_path = os.path.join(tmpdir, "submission.py")
            with open(sub_path, "w", encoding="utf-8") as sf:
                sf.write(source)

            runner_lines = [
                "import json, sys",
                f"sys.path.insert(0, {tmpdir!r})",
                "import submission as sub",
                "results = []",
            ]
            for idx, expr in enumerate(hidden_tests):
                runner_lines.append("try:")
                runner_lines.append(f"    assert ({expr})")
                runner_lines.append(f"    results.append({{'idx': {idx}, 'ok': True, 'err': ''}})")
                runner_lines.append("except Exception as e:")
                runner_lines.append(f"    results.append({{'idx': {idx}, 'ok': False, 'err': repr(e)}})")
            runner_lines.append("print(json.dumps(results))")

            runner_path = os.path.join(tmpdir, "_runner.py")
            with open(runner_path, "w", encoding="utf-8") as rf:
                rf.write("\n".join(runner_lines))

            try:
                proc = subprocess.run(
                    [sys.executable, "-I", runner_path],
                    capture_output=True,
                    text=True,
                    timeout=timeout_sec,
                    cwd=tmpdir,
                    env={"PYTHONDONTWRITEBYTECODE": "1", "PATH": os.environ.get("PATH", "")},
                )
                if proc.returncode == 0 and proc.stdout.strip():
                    test_outcomes = json.loads(proc.stdout.strip().splitlines()[-1])
                    passed_tests = sum(1 for item in test_outcomes if item.get("ok"))
                    failed_msgs = [
                        f"Test #{item['idx'] + 1} failed ({item['err']})"
                        for item in test_outcomes
                        if not item.get("ok")
                    ]
                    all_ok = passed_tests == len(hidden_tests)
                    checklist.append(
                        ComplianceItem(
                            rule=f"Hidden unit tests ({passed_tests}/{len(hidden_tests)} passed)",
                            passed=all_ok,
                            detail="All hidden assertions passed" if all_ok else "; ".join(failed_msgs[:3]),
                        )
                    )
                    if not all_ok:
                        feedback.extend(failed_msgs[:3])
                else:
                    err_msg = (proc.stderr or "Non-zero exit").strip().splitlines()[-1]
                    checklist.append(
                        ComplianceItem(rule="Hidden unit tests execution", passed=False, detail=err_msg)
                    )
                    feedback.append(f"Submission crashed during hidden tests: {err_msg}")
            except subprocess.TimeoutExpired:
                checklist.append(
                    ComplianceItem(rule="Hidden unit tests execution", passed=False, detail=f"Timed out after {timeout_sec}s")
                )
                feedback.append(f"Execution timed out (>{timeout_sec}s); optimize algorithmic complexity.")
    elif hidden_tests and violations:
        checklist.append(
            ComplianceItem(
                rule="Hidden unit tests execution",
                passed=False,
                detail="Skipped due to forbidden API/import violation",
            )
        )

    # Calculate deterministic score
    det_components: list[float] = [100.0]  # Syntax passed
    if required_funcs:
        found_ratio = (len(required_funcs) - len(missing_funcs)) / len(required_funcs)
        det_components.append(100.0 * found_ratio)
    if hidden_tests:
        det_components.append(100.0 * (passed_tests / len(hidden_tests)))

    det_score = sum(det_components) / len(det_components)
    if slop_score > 0 and negative_pass:
        quality_score -= min(20.0, slop_score * 0.5)

    return _finalize_result(
        task_id=task_id,
        worker_pubkey=worker_pubkey,
        artifact_type="python",
        rubric_version=rubric_version,
        ai_policy_mode=ai_policy_mode,
        det_score=det_score,
        quality_score=quality_score,
        negative_pass=negative_pass,
        slop_score=slop_score,
        checklist=checklist,
        feedback=feedback,
        artifact_sha256=artifact_sha,
    )


def verify_docx_artifact(
    file_path: str,
    rubric: dict[str, Any],
    task_id: str = "task_docx_001",
    worker_pubkey: str = "worker_default",
    ai_policy_mode: AIPolicyMode = "AI_ASSISTED_ALLOWED",
    worker_rationale: str = "",
) -> VerificationResult:
    """
    Verifies a Microsoft Word (.docx) artifact via safe OOXML inspection of
    semantic Heading styles, Auto-TOC fields, Track Changes, section breaks,
    tables, word count, and manual spacing abuse.
    """
    rubric_version = str(rubric.get("rubricVersion", "v1.0"))
    artifact_sha = _sha256_file(file_path)
    checklist: list[ComplianceItem] = []
    feedback: list[str] = []
    negative_pass = True

    try:
        entries = _safe_read_ooxml_entries(file_path, target_prefixes=("word/",))
    except ValueError as exc:
        checklist.append(ComplianceItem(rule="Valid & safe OOXML (.docx) container", passed=False, detail=str(exc)))
        feedback.append(str(exc))
        return _finalize_result(
            task_id=task_id,
            worker_pubkey=worker_pubkey,
            artifact_type="docx",
            rubric_version=rubric_version,
            ai_policy_mode=ai_policy_mode,
            det_score=0.0,
            quality_score=0.0,
            negative_pass=False,
            slop_score=0,
            checklist=checklist,
            feedback=feedback,
            artifact_sha256=artifact_sha,
        )

    if "word/document.xml" not in entries:
        checklist.append(ComplianceItem(rule="Valid word/document.xml present", passed=False, detail="Missing main document XML"))
        feedback.append("Invalid .docx: missing word/document.xml")
        return _finalize_result(
            task_id=task_id,
            worker_pubkey=worker_pubkey,
            artifact_type="docx",
            rubric_version=rubric_version,
            ai_policy_mode=ai_policy_mode,
            det_score=0.0,
            quality_score=0.0,
            negative_pass=False,
            slop_score=0,
            checklist=checklist,
            feedback=feedback,
            artifact_sha256=artifact_sha,
        )

    root = ET.fromstring(entries["word/document.xml"])

    heading_styles = 0
    has_toc = False
    has_track_changes = bool(root.findall(f".//{{{W_NS}}}ins") or root.findall(f".//{{{W_NS}}}del"))
    has_section_break = False
    has_table = bool(root.findall(f".//{{{W_NS}}}tbl"))
    words: list[str] = []
    max_consecutive_empty_paras = 0
    cur_empty_run = 0

    for p in root.findall(f".//{{{W_NS}}}p"):
        p_pr = p.find(f"{{{W_NS}}}pPr")
        if p_pr is not None:
            p_style = p_pr.find(f"{{{W_NS}}}pStyle")
            if p_style is not None:
                val = p_style.attrib.get(f"{{{W_NS}}}val", "")
                if re.match(r"^(Heading|Title|Subtitle)\s*\d*$", val, re.IGNORECASE) or val.startswith("Heading"):
                    heading_styles += 1
            if p_pr.find(f"{{{W_NS}}}sectPr") is not None:
                has_section_break = True

        # Check TOC fields inside paragraph
        for instr in p.findall(f".//{{{W_NS}}}instrText"):
            if instr.text and "TOC" in instr.text.upper():
                has_toc = True
        for fld in p.findall(f".//{{{W_NS}}}fldSimple"):
            if "TOC" in fld.attrib.get(f"{{{W_NS}}}instr", "").upper():
                has_toc = True

        p_text = "".join(t.text or "" for t in p.findall(f".//{{{W_NS}}}t")).strip()
        if p_text:
            cur_empty_run = 0
            words.extend(p_text.split())
        else:
            cur_empty_run += 1
            max_consecutive_empty_paras = max(max_consecutive_empty_paras, cur_empty_run)

    full_text = " ".join(words)
    slop_score, slop_flags = _detect_ai_slop(full_text, worker_rationale)
    if slop_score > (0 if ai_policy_mode == "HUMAN_GROUNDED_ONLY" else 29):
        negative_pass = False
        checklist.append(ComplianceItem(rule="No AI boilerplate markers", passed=False, detail="; ".join(slop_flags)))
        feedback.append(f"Document flagged for unedited AI text: {'; '.join(slop_flags)}")

    checks: list[bool] = []

    min_headings = int(rubric.get("min_headings", 1))
    if min_headings > 0:
        ok = heading_styles >= min_headings
        checks.append(ok)
        checklist.append(
            ComplianceItem(
                rule=f"Semantic Heading styles used (>= {min_headings})",
                passed=ok,
                detail=f"Found {heading_styles} Heading-styled paragraphs",
            )
        )
        if not ok:
            feedback.append(f"Apply real Word Heading styles (found {heading_styles}, need >= {min_headings}) instead of manual bold/font sizing.")

    if rubric.get("require_toc", False):
        checks.append(has_toc)
        checklist.append(ComplianceItem(rule="Automatic Table of Contents field present", passed=has_toc, detail="TOC field detected" if has_toc else "No TOC field found"))
        if not has_toc:
            feedback.append("Insert an automatic Table of Contents field (References -> Table of Contents).")

    if rubric.get("require_track_changes", False):
        checks.append(has_track_changes)
        checklist.append(ComplianceItem(rule="Track Changes revisions (w:ins / w:del) present", passed=has_track_changes, detail="Revision markup found" if has_track_changes else "No tracked revisions found"))
        if not has_track_changes:
            feedback.append("Enable Track Changes and include substantive edits/redlines.")

    if rubric.get("require_section_break", False):
        checks.append(has_section_break)
        checklist.append(ComplianceItem(rule="Section break (w:sectPr) present", passed=has_section_break, detail="Detected" if has_section_break else "Missing"))
        if not has_section_break:
            feedback.append("Use a proper Layout Section Break rather than blank lines.")

    if rubric.get("require_table", False):
        checks.append(has_table)
        checklist.append(ComplianceItem(rule="Structured Word table (w:tbl) present", passed=has_table, detail="Detected" if has_table else "Missing"))
        if not has_table:
            feedback.append("Include a structured Word table as specified.")

    min_words = int(rubric.get("min_words", 20))
    words_ok = len(words) >= min_words
    checks.append(words_ok)
    checklist.append(ComplianceItem(rule=f"Minimum word count (>= {min_words})", passed=words_ok, detail=f"{len(words)} words"))
    if not words_ok:
        feedback.append(f"Document too short ({len(words)} words; minimum {min_words}).")

    # Negative constraint: manual Enter-spam spacing (>3 consecutive blank paragraphs)
    max_blank_allowed = int(rubric.get("max_consecutive_blank_paragraphs", 3))
    spacing_ok = max_consecutive_empty_paras <= max_blank_allowed
    if not spacing_ok:
        negative_pass = False
        feedback.append(f"Avoid manual blank-line spacing ({max_consecutive_empty_paras} consecutive empty paragraphs); use Page/Section breaks.")
    checklist.append(
        ComplianceItem(
            rule=f"No manual blank-line spacing abuse (<= {max_blank_allowed} consecutive empty lines)",
            passed=spacing_ok,
            detail=f"Max consecutive empty paragraphs: {max_consecutive_empty_paras}",
        )
    )

    quality_score = 100.0
    _, rat_penalty = _validate_rationale(
        worker_rationale,
        ai_policy_mode,
        bool(rubric.get("require_human_rationale", False)),
        checklist,
        feedback,
    )
    quality_score -= rat_penalty

    det_score = 100.0 * (sum(1 for c in checks if c) / max(1, len(checks)))
    return _finalize_result(
        task_id=task_id,
        worker_pubkey=worker_pubkey,
        artifact_type="docx",
        rubric_version=rubric_version,
        ai_policy_mode=ai_policy_mode,
        det_score=det_score,
        quality_score=quality_score,
        negative_pass=negative_pass,
        slop_score=slop_score,
        checklist=checklist,
        feedback=feedback,
        artifact_sha256=artifact_sha,
    )


def verify_xlsx_artifact(
    file_path: str,
    rubric: dict[str, Any],
    task_id: str = "task_xlsx_001",
    worker_pubkey: str = "worker_default",
    ai_policy_mode: AIPolicyMode = "AI_ASSISTED_ALLOWED",
    worker_rationale: str = "",
) -> VerificationResult:
    """
    Verifies a Microsoft Excel (.xlsx) workbook via safe OOXML inspection of
    formula cells (<f>), required Excel functions (XLOOKUP, SUMIFS, etc.),
    worksheet structure, PivotTables, and Data Validation rules.
    """
    rubric_version = str(rubric.get("rubricVersion", "v1.0"))
    artifact_sha = _sha256_file(file_path)
    checklist: list[ComplianceItem] = []
    feedback: list[str] = []
    negative_pass = True

    try:
        entries = _safe_read_ooxml_entries(file_path, target_prefixes=("xl/",))
    except ValueError as exc:
        checklist.append(ComplianceItem(rule="Valid & safe OOXML (.xlsx) container", passed=False, detail=str(exc)))
        feedback.append(str(exc))
        return _finalize_result(
            task_id=task_id,
            worker_pubkey=worker_pubkey,
            artifact_type="xlsx",
            rubric_version=rubric_version,
            ai_policy_mode=ai_policy_mode,
            det_score=0.0,
            quality_score=0.0,
            negative_pass=False,
            slop_score=0,
            checklist=checklist,
            feedback=feedback,
            artifact_sha256=artifact_sha,
        )

    if "xl/workbook.xml" not in entries:
        checklist.append(ComplianceItem(rule="Valid xl/workbook.xml present", passed=False, detail="Missing workbook XML"))
        feedback.append("Invalid .xlsx: missing xl/workbook.xml")
        return _finalize_result(
            task_id=task_id,
            worker_pubkey=worker_pubkey,
            artifact_type="xlsx",
            rubric_version=rubric_version,
            ai_policy_mode=ai_policy_mode,
            det_score=0.0,
            quality_score=0.0,
            negative_pass=False,
            slop_score=0,
            checklist=checklist,
            feedback=feedback,
            artifact_sha256=artifact_sha,
        )

    wb_root = ET.fromstring(entries["xl/workbook.xml"])
    sheet_elems = wb_root.findall(f".//{{{S_NS}}}sheet")
    sheet_count = len(sheet_elems)

    formula_texts: list[str] = []
    has_data_validations = False
    has_pivot_table = any(k.startswith("xl/pivotTables/") for k in entries)

    for name, raw in entries.items():
        if name.startswith("xl/worksheets/sheet") and name.endswith(".xml"):
            s_root = ET.fromstring(raw)
            for f_elem in s_root.findall(f".//{{{S_NS}}}f"):
                if f_elem.text:
                    formula_texts.append(f_elem.text.strip())
            if s_root.findall(f".//{{{S_NS}}}dataValidations"):
                has_data_validations = True

    checks: list[bool] = []

    min_sheets = int(rubric.get("min_sheets", 1))
    sheets_ok = sheet_count >= min_sheets
    checks.append(sheets_ok)
    checklist.append(
        ComplianceItem(rule=f"Minimum worksheet count (>= {min_sheets})", passed=sheets_ok, detail=f"{sheet_count} sheet(s)")
    )
    if not sheets_ok:
        feedback.append(f"Workbook has {sheet_count} sheet(s); expected at least {min_sheets}.")

    min_formulas = int(rubric.get("min_formulas", 1))
    formulas_ok = len(formula_texts) >= min_formulas
    checks.append(formulas_ok)
    if min_formulas > 0 and len(formula_texts) == 0:
        negative_pass = False
        feedback.append("Negative constraint failed: zero Excel formulas found (hardcoded static values are rejected).")
    elif not formulas_ok:
        feedback.append(f"Found {len(formula_texts)} formula(s); expected >= {min_formulas}.")

    checklist.append(
        ComplianceItem(
            rule=f"Dynamic formula cells present (>= {min_formulas}, no hardcoding)",
            passed=formulas_ok,
            detail=f"{len(formula_texts)} formula cell(s) found",
        )
    )

    req_funcs = [fn.upper() for fn in rubric.get("required_functions", [])]
    if req_funcs:
        all_formulas_upper = "\n".join(formula_texts).upper()
        missing_xl = [fn for fn in req_funcs if not re.search(rf"\b{re.escape(fn)}\s*\(", all_formulas_upper)]
        xl_ok = len(missing_xl) == 0
        checks.append(xl_ok)
        checklist.append(
            ComplianceItem(
                rule=f"Required Excel functions used ({', '.join(req_funcs)})",
                passed=xl_ok,
                detail="All required functions detected" if xl_ok else f"Missing: {', '.join(missing_xl)}",
            )
        )
        if not xl_ok:
            feedback.append(f"Use required Excel function(s): {', '.join(missing_xl)}")

    if rubric.get("require_data_validation", False):
        checks.append(has_data_validations)
        checklist.append(
            ComplianceItem(
                rule="Excel Data Validation rules present",
                passed=has_data_validations,
                detail="Detected" if has_data_validations else "Missing",
            )
        )
        if not has_data_validations:
            feedback.append("Add Data Validation constraints as requested in the rubric.")

    if rubric.get("require_pivot_table", False):
        checks.append(has_pivot_table)
        checklist.append(
            ComplianceItem(
                rule="PivotTable definition present",
                passed=has_pivot_table,
                detail="Detected" if has_pivot_table else "Missing",
            )
        )
        if not has_pivot_table:
            feedback.append("Include a PivotTable summarizing the dataset.")

    slop_score, slop_flags = _detect_ai_slop("", worker_rationale)
    quality_score = 100.0
    _, rat_penalty = _validate_rationale(
        worker_rationale,
        ai_policy_mode,
        bool(rubric.get("require_human_rationale", False)),
        checklist,
        feedback,
    )
    quality_score -= rat_penalty
    if slop_flags:
        quality_score -= min(20.0, slop_score * 0.5)

    det_score = 100.0 * (sum(1 for c in checks if c) / max(1, len(checks)))
    return _finalize_result(
        task_id=task_id,
        worker_pubkey=worker_pubkey,
        artifact_type="xlsx",
        rubric_version=rubric_version,
        ai_policy_mode=ai_policy_mode,
        det_score=det_score,
        quality_score=quality_score,
        negative_pass=negative_pass,
        slop_score=slop_score,
        checklist=checklist,
        feedback=feedback,
        artifact_sha256=artifact_sha,
    )


def evaluate_contributor_access(
    audition_score: float,
    recent_scores: list[float] | None = None,
    honeypot_scores: list[float] | None = None,
) -> dict[str, Any]:
    """
    Fast-Track Paid Audition + Rolling Honeypot Accuracy evaluator.
    Replaces grindy multi-month tier ladders and geo-blocks with instant track
    access upon passing a paid 3-minute micro-audition, weighted 2x by hidden
    ground-truth honeypots.
    """
    recent = list(recent_scores or [])
    honeypots = list(honeypot_scores or [])

    if audition_score < 85.0:
        return {
            "auditionPassed": False,
            "auditionPayoutUnlocked": False,
            "trackUnlocked": False,
            "rollingAccuracy": round(audition_score, 2),
            "payoutMode": "REVISION_OR_RETRY",
            "accessStatus": "AUDITION_RETRY_ELIGIBLE",
        }

    # Weighted rolling accuracy (honeypots weighted 2x to catch silent drift/slop)
    weighted_sum = sum(recent) + 2.0 * sum(honeypots)
    weight_total = len(recent) + 2.0 * len(honeypots)
    rolling = round(weighted_sum / weight_total, 2) if weight_total > 0 else round(audition_score, 2)

    if rolling >= 90.0:
        payout_mode = "INSTANT_ESCROW_RELEASE"
        access_status = "FAST_TRACK_ACTIVE"
    elif rolling >= 80.0:
        payout_mode = "STANDARD_24H_SPOTCHECK"
        access_status = "ACTIVE"
    else:
        payout_mode = "HOLD_REAUDITION"
        access_status = "COOLDOWN_24H"

    return {
        "auditionPassed": True,
        "auditionPayoutUnlocked": True,
        "trackUnlocked": rolling >= 80.0,
        "rollingAccuracy": rolling,
        "payoutMode": payout_mode,
        "accessStatus": access_status,
    }


def _load_rubric_arg(rubric_arg: str) -> dict[str, Any]:
    if os.path.isfile(rubric_arg):
        with open(rubric_arg, "r", encoding="utf-8") as f:
            return json.load(f)
    return json.loads(rubric_arg)


def main() -> None:
    parser = argparse.ArgumentParser(description="SolWork v2 Programmatic Artifact Verifier")
    parser.add_argument("--type", required=True, choices=["python", "docx", "xlsx"], help="Artifact type")
    parser.add_argument("--file", required=True, help="Path to submitted artifact file")
    parser.add_argument("--rubric-json", default="{}", help="JSON string or path to rubric JSON file")
    parser.add_argument("--task-id", default="task_cli_001", help="Task identifier")
    parser.add_argument("--worker-pubkey", default="worker_cli_pubkey", help="Worker Solana pubkey")
    parser.add_argument(
        "--ai-mode",
        default="AI_ASSISTED_ALLOWED",
        choices=["AI_ASSISTED_ALLOWED", "HUMAN_GROUNDED_ONLY"],
        help="AI policy mode for this bounty",
    )
    parser.add_argument("--rationale", default="", help="Optional human engineering rationale")

    args = parser.parse_args()
    rubric = _load_rubric_arg(args.rubric_json)

    verifiers = {
        "python": verify_python_code,
        "docx": verify_docx_artifact,
        "xlsx": verify_xlsx_artifact,
    }
    result = verifiers[args.type](
        args.file,
        rubric,
        task_id=args.task_id,
        worker_pubkey=args.worker_pubkey,
        ai_policy_mode=args.ai_mode,
        worker_rationale=args.rationale,
    )
    print(result.to_json())


if __name__ == "__main__":
    main()

