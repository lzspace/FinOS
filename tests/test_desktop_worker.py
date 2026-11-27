from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from uuid import uuid4

from cryptography.fernet import Fernet

from finance_extension.desktop_worker import (
    DESKTOP_CONTRACT_VERSION,
    DesktopRequestHandler,
    _recover_interrupted_desktop_session,
    serve,
)
from finance_extension.workspace_lock import inspect_workspace_lock, lock_path


FIXTURE = (
    Path(__file__).parents[1]
    / "extensions/finance/tests/fixtures/synthetic/multi-account-december-2024.csv"
)


class _FakeApplication:
    def query(self, name: str, payload: dict[str, object] | None = None, *, request_id: str | None = None) -> dict[str, object]:
        assert request_id
        return {"name": name, "payload": payload or {}}

    def command(self, name: str, payload: dict[str, object], *, request_id: str | None = None) -> dict[str, object]:
        assert request_id
        return {"name": name, "payload": payload}


class _FailingApplication(_FakeApplication):
    def __init__(self, code: str) -> None:
        self.code = code

    def command(self, name: str, payload: dict[str, object], *, request_id: str | None = None) -> dict[str, object]:
        raise ValueError(self.code)


class DesktopWorkerContractTests(unittest.TestCase):
    def request(
        self,
        operation: str,
        payload: dict[str, object],
        *,
        version: str = DESKTOP_CONTRACT_VERSION,
    ) -> dict[str, object]:
        return {
            "request_id": f"req_{uuid4().hex}",
            "operation": operation,
            "contract_version": version,
            "payload": payload,
        }

    def test_dispatches_structured_application_requests(self) -> None:
        handler = DesktopRequestHandler(_FakeApplication())  # type: ignore[arg-type]
        request = self.request(
            "query",
            {"name": "GetStartupStatus", "payload": {}},
        )
        response = handler.handle(request)
        self.assertEqual(response["request_id"], request["request_id"])
        self.assertEqual(response["operation"], "query")
        self.assertEqual(response["contract_version"], DESKTOP_CONTRACT_VERSION)
        self.assertEqual(response["status"], "OK")
        self.assertEqual(response["result"], {"name": "GetStartupStatus", "payload": {}})

    def test_rejects_contract_incompatibility_without_dispatch(self) -> None:
        handler = DesktopRequestHandler(_FakeApplication())  # type: ignore[arg-type]
        response = handler.handle(self.request("query", {}, version="2.0.0"))
        self.assertEqual(response["status"], "ERROR")
        self.assertEqual(response["error"]["code"], "DESKTOP_CONTRACT_INCOMPATIBLE")

    def test_invalid_input_never_echoes_financial_payload(self) -> None:
        from io import StringIO

        source = StringIO('{"amount":"987654.32","account":"secret"}\n')
        destination = StringIO()
        serve(DesktopRequestHandler(_FakeApplication()), source, destination)  # type: ignore[arg-type]
        response = destination.getvalue()
        self.assertNotIn("987654.32", response)
        self.assertNotIn("secret", response)
        self.assertIn("DESKTOP_PROTOCOL_INVALID", response)

    def test_preserves_all_stable_local_model_registration_errors(self) -> None:
        codes = (
            "LOCAL_MODEL_FILE_NOT_FOUND",
            "LOCAL_MODEL_MANIFEST_INVALID",
            "LOCAL_MODEL_MANIFEST_INCOMPATIBLE",
            "LOCAL_MODEL_HASH_MISMATCH",
            "LOCAL_MODEL_FORMAT_UNSUPPORTED",
            "LOCAL_MODEL_PURPOSE_UNSUPPORTED",
            "LOCAL_MODEL_RUNTIME_NOT_FOUND",
            "LOCAL_MODEL_RUNTIME_NOT_EXECUTABLE",
            "LOCAL_MODEL_RUNTIME_INCOMPATIBLE",
            "LOCAL_MODEL_REGISTRATION_FAILED",
            "LOCAL_AI_RUNTIME_NOT_FOUND",
            "LOCAL_AI_RUNTIME_NOT_EXECUTABLE",
            "LOCAL_AI_RUNTIME_INCOMPATIBLE",
            "LOCAL_AI_RUNTIME_HASH_MISMATCH",
            "LOCAL_AI_RUNTIME_START_FAILED",
            "LOCAL_AI_GRAMMAR_INITIALIZATION_FAILED",
            "LOCAL_AI_INVALID_OUTPUT",
            "LOCAL_AI_JSON_PARSE_FAILED",
            "LOCAL_AI_SCHEMA_VALIDATION_FAILED",
            "LOCAL_AI_SEMANTIC_VALIDATION_FAILED",
            "LOCAL_AI_TIMEOUT",
            "CATEGORY_SHADOW_DISABLED",
            "CATEGORY_TRANSACTION_NOT_ELIGIBLE",
            "CATEGORY_TAXONOMY_UNAVAILABLE",
            "CATEGORY_EVALUATION_ALREADY_RUNNING",
            "CATEGORY_EVALUATION_NOT_FOUND",
            "CATEGORY_EVALUATION_INCOMPATIBLE_MODEL",
            "CATEGORY_SUGGESTION_NOT_FOUND",
            "CATEGORY_SUGGESTION_NOT_PENDING",
            "CATEGORY_SUGGESTION_STALE",
            "CATEGORY_SUGGESTION_CATEGORY_INVALID",
            "CATEGORY_SUGGESTION_DECISION_REQUIRED",
            "CATEGORY_SUGGESTION_RULE_VALUE_MISSING",
            "CATEGORY_TRANSACTION_ALREADY_CLASSIFIED",
        )
        for code in codes:
            with self.subTest(code=code):
                request = self.request("command", {"name": "RegisterLocalModel", "payload": {}})
                response = DesktopRequestHandler(_FailingApplication(code)).handle(request)  # type: ignore[arg-type]
                self.assertEqual(response["request_id"], request["request_id"])
                self.assertEqual(response["error"]["code"], code)

    def test_unknown_error_is_safely_collapsed(self) -> None:
        request = self.request("command", {"name": "RegisterLocalModel", "payload": {}})
        response = DesktopRequestHandler(_FailingApplication("PRIVATE_PATH_/Users/example")).handle(request)  # type: ignore[arg-type]
        self.assertEqual(response["error"]["code"], "DESKTOP_OPERATION_FAILED")
        self.assertNotIn("/Users/example", json.dumps(response))

    def test_startup_recovers_only_a_verified_stale_workspace_lock(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            data_dir = Path(temporary) / "store"
            path = lock_path(data_dir)
            path.write_text(
                json.dumps(
                    {
                        "pid": 2_147_483_647,
                        "started_at": "2026-07-25T10:00:00+00:00",
                        "instance_id": "stale-desktop-session",
                    }
                ),
                encoding="utf-8",
            )

            self.assertEqual(inspect_workspace_lock(data_dir)["status"], "STALE")
            self.assertTrue(_recover_interrupted_desktop_session(data_dir))
            self.assertEqual(inspect_workspace_lock(data_dir)["status"], "UNLOCKED")
            self.assertFalse(_recover_interrupted_desktop_session(data_dir))


class DesktopImportEndToEndTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory(prefix="finance-desktop-e2e-")
        self.data_dir = Path(self.temporary.name) / "data"
        self.fixture = Path(self.temporary.name) / "synthetic-export.csv"
        self.fixture.write_bytes(FIXTURE.read_bytes())
        self.key = Fernet.generate_key().decode("ascii")
        self.process: subprocess.Popen[str] | None = None
        self.start()

    def tearDown(self) -> None:
        self.stop()
        self.temporary.cleanup()

    def start(self) -> None:
        environment = {
            **os.environ,
            "FINANCE_DESKTOP_E2E": "1",
            "FINANCE_TEST_KEY": self.key,
            "PYTHONPATH": str(Path(__file__).parents[1] / "src"),
        }
        bundled_worker = os.environ.get("FINANCE_E2E_WORKER")
        command = (
            [bundled_worker]
            if bundled_worker
            else [sys.executable, "-m", "finance_extension.desktop_worker"]
        )
        self.process = subprocess.Popen(
            [
                *command,
                "--data-dir",
                str(self.data_dir),
                "--e2e-test-key-env",
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            env=environment,
        )

    def stop(self) -> None:
        if not self.process:
            return
        if self.process.poll() is None:
            try:
                self.call("shutdown", {})
                self.process.wait(timeout=10)
            except (BrokenPipeError, TimeoutError, subprocess.TimeoutExpired):
                self.process.kill()
                self.process.wait(timeout=10)
        self.process = None

    def call(self, operation: str, payload: dict[str, object]) -> dict[str, object]:
        assert self.process and self.process.stdin and self.process.stdout
        request = {
            "request_id": f"req_{uuid4().hex}",
            "operation": operation,
            "contract_version": DESKTOP_CONTRACT_VERSION,
            "payload": payload,
        }
        self.process.stdin.write(json.dumps(request, separators=(",", ":")) + "\n")
        self.process.stdin.flush()
        response = json.loads(self.process.stdout.readline())
        self.assertEqual(response["request_id"], request["request_id"])
        self.assertEqual(response["status"], "OK", response)
        return response["result"]

    def command(self, name: str, payload: dict[str, object]) -> dict[str, object]:
        return self.call("command", {"name": name, "payload": payload})

    def query(self, name: str, payload: dict[str, object] | None = None) -> dict[str, object]:
        return self.call("query", {"name": name, "payload": payload or {}})

    def test_local_name_and_category_run_survives_worker_restart(self) -> None:
        root = Path(self.temporary.name)
        executable = root / "synthetic-llama"
        executable.write_text(
            """#!/bin/sh
if [ "$1" = "--version" ]; then
  printf '%s\n' 'llama.cpp b11794-f84909536'
else
  case "$*" in
    *'merchant_name'*) printf '%s\n' '{"merchant_name":"Beispielmarkt"}' ;;
    *'category_code'*) printf '%s\n' '{"category_code":"FOOD_GROCERIES","raw_confidence":0.9,"alternatives":[],"reason_codes":["MERCHANT_SEMANTICS"]}' ;;
    *) printf '%s\n' '{"status":"READY"}' ;;
  esac
fi
""",
            encoding="utf-8",
        )
        executable.chmod(0o700)
        model = root / "synthetic.gguf"
        model.write_bytes(b"GGUFsynthetic-for-suggestion-run")
        manifest = root / "model-manifest.json"
        manifest.write_text(json.dumps({
            "model_id": "synthetic-model", "model_version": "1.0.0", "format": "GGUF",
            "runtime": "llama.cpp", "purpose": ["CATEGORY_SUGGESTION"],
            "sha256": hashlib.sha256(model.read_bytes()).hexdigest(),
        }), encoding="utf-8")
        self.command("RegisterLocalAIRuntime", {"runtime_path": str(executable)})
        self.command("RegisterLocalModel", {
            "model_path": str(model), "manifest_path": str(manifest),
        })
        source = root / "synthetic-transactions.csv"
        source.write_text(
            "booking_date,value_date,amount,currency,counterparty,description\n"
            "2026-07-01,2026-07-01,-15.00,EUR,BEISPIELMARKT FILIALE 0042,Kartenzahlung\n",
            encoding="utf-8",
        )
        self.command("ImportTransactions", {"account_id": "acc_synthetic", "source_file_path": str(source)})
        run = self.command("StartLocalSuggestionRun", {"period": "2026-07"})["result"]
        first = self.command("AdvanceLocalAIJob", {
            "job_id": run["run_id"], "processed": 0,
        })["result"]
        self.assertEqual((first["processed"], first["category_generated"]), (1, 1))

        assert self.process and self.process.stdin and self.process.stdout
        if os.environ.get("FINANCE_E2E_WORKER"):
            self.stop()
        else:
            self.process.kill()
            self.process.wait(timeout=10)
            self.process.stdin.close()
            self.process.stdout.close()
            self.process = None
        self.start()
        status = self.query("GetLocalModelStatus")["data"]
        deadline = time.monotonic() + 5
        while status["status"] != "READY":
            if status["status"] == "AI_UNAVAILABLE" or time.monotonic() >= deadline:
                self.fail(f"Synthetic local model is not ready after restart: {status['error_code']}")
            time.sleep(0.05)
            status = self.query("GetLocalModelStatus")["data"]

        restored = self.query("ListLocalAIJobs")["data"]["jobs"][0]
        self.assertEqual(restored, first)
        self.command("ControlLocalAIJob", {"job_id": run["run_id"], "action": "RESUME"})
        completed = self.command("AdvanceLocalAIJob", {
            "job_id": run["run_id"], "processed": restored["processed"],
        })["result"]
        self.assertEqual((completed["status"], completed["processed"]), ("COMPLETED", 2))
        self.assertEqual((completed["category_generated"], completed["merchant_generated"]), (1, 1))
        pending = self.query("ListPendingMerchantNameSuggestions", {"period": "2026-07"})["data"]["suggestions"]
        self.assertEqual(len(pending), 1)
        self.assertEqual(pending[0]["suggested_name"], "Beispielmarkt")
        self.command("DecideMerchantNameSuggestion", {
            "suggestion_id": pending[0]["suggestion_id"], "action": "CONFIRM",
        })
        detail = self.query("GetTransactionDetails", {"transaction_id": pending[0]["transaction_id"]})["data"]
        self.assertEqual(detail["merchant_display_name"], "Beispielmarkt")
        self.assertEqual(detail["category_code"], "UNCLASSIFIED")
        source = root / "synthetic-next-month.csv"
        source.write_text(
            "booking_date,value_date,amount,currency,counterparty,description\n"
            "2026-08-02,2026-08-02,-19.00,EUR,BEISPIELMARKT KARTENZAHLUNG 1234,Kartenzahlung\n",
            encoding="utf-8",
        )
        self.command("ImportTransactions", {"account_id": "acc_synthetic", "source_file_path": str(source)})
        next_run = self.command("StartLocalSuggestionRun", {"period": "2026-08"})["result"]
        while next_run["status"] == "RUNNING":
            next_run = self.command("AdvanceLocalSuggestionRun", {
                "run_id": next_run["run_id"], "processed": next_run["processed"],
            })["result"]
        next_rows = self.query("ListPendingMerchantNameSuggestions", {"period": "2026-08"})["data"]["suggestions"]
        self.assertEqual((next_rows[0]["suggested_name"], next_rows[0]["source"]),
                         ("Beispielmarkt", "MEMORY"))
        report = self.query("GetProviderMemoryReport", {"period": "2026-08"})["data"]
        self.assertEqual(report["llm_avoidance_rate"], 1)
        self.assertEqual(report["sources"]["LLM"]["attempts"], 0)

        self.command("ConfirmClassification", {
            "transaction_id": next_rows[0]["transaction_id"], "category_code": "FOOD_GROCERIES",
        })
        self.command("EnableCategoryShadowMode", {})
        evaluation = self.command("StartLocalAIEvaluationJob", {"holdout_month": "2026-08"})["result"]
        self.assertEqual((evaluation["period"], evaluation["total"]), ("2026-08", 1))
        evaluation = self.command("AdvanceLocalAIJob", {
            "job_id": evaluation["run_id"], "processed": 0,
        })["result"]
        self.assertEqual(evaluation["status"], "COMPLETED")
        temporal = self.query("GetTemporalCategoryEvaluation", {"month": "2026-08"})["data"]
        self.assertEqual(temporal["cohorts"][0]["accuracy"], 1)
        self.assertLess(temporal["cohorts"][0]["lower_bound"], 0.97)

    def test_full_import_reconciliation_relations_and_restart(self) -> None:
        runtime = self.call("runtime_status", {})
        self.assertEqual(runtime["data"]["status"], "READY")
        accounts: dict[str, str] = {}
        for account_type, display_name in (
            ("CHECKING", "Synthetisches Giro"),
            ("SAVINGS", "Synthetisches Tagesgeld"),
            ("BROKERAGE", "Synthetisches Depot"),
        ):
            created = self.command(
                "CreateAccount",
                {
                    "display_name": display_name,
                    "account_type": account_type,
                    "institution": "SYNTHETIC_BANK",
                    "currency": "EUR",
                    "opened_at": "2024-01-01",
                },
            )
            accounts[account_type] = str(created["result"])

        analyzed = self.command(
            "AnalyzeImportFile",
            {
                "source_file_path": str(self.fixture),
                "requested_profile": "GermanMultiAccountCsvV1",
            },
        )["result"]
        self.command(
            "MapImportSections",
            {
                "analysis_id": analyzed["analysis_id"],
                "section_mappings": [
                    {
                        "section_id": section["section_id"],
                        "account_id": accounts[section["section_type"]],
                        "action": "USE_EXISTING_ACCOUNT",
                    }
                    for section in analyzed["sections"]
                ],
            },
        )
        for account_type, opening, closing in (
            ("CHECKING", "2000.00", "2246.15"),
            ("SAVINGS", "5000.00", "4999.00"),
        ):
            account_id = accounts[account_type]
            self.command(
                "RecordOpeningBalance",
                {
                    "account_id": account_id,
                    "balance_date": "2024-11-30",
                    "booked_balance": opening,
                    "available_balance": None,
                    "currency": "EUR",
                    "source": "MANUAL_ENTRY",
                    "confirmation": True,
                    "comment": "synthetic e2e",
                },
            )
            self.command(
                "RecordClosingBalance",
                {
                    "account_id": account_id,
                    "balance_date": "2024-12-31",
                    "booked_balance": closing,
                    "available_balance": None,
                    "currency": "EUR",
                    "source": "BANK_EXPORT",
                    "confirmation": True,
                },
            )
        self.command(
            "ConfirmEmptyOpeningSecurityPositions",
            {
                "account_id": accounts["BROKERAGE"],
                "valuation_date": "2024-11-30",
            },
        )
        validated = self.command(
            "ImportMappedSections",
            {
                "analysis_id": analyzed["analysis_id"],
                "parser_profile": "GermanMultiAccountCsvV1",
                "parser_version": "1.0.0",
                "import_mode": "VALIDATE_ONLY",
            },
        )["result"]
        self.assertEqual(validated["status"], "VALIDATED")
        imported = self.command(
            "ImportMappedSections",
            {
                "analysis_id": analyzed["analysis_id"],
                "parser_profile": "GermanMultiAccountCsvV1",
                "parser_version": "1.0.0",
                "import_mode": "IMPORT_NEW",
            },
        )["result"]
        self.assertEqual(imported["status"], "COMPLETED")

        self.command(
            "RecordClosingSecurityPosition",
            {
                "account_id": accounts["BROKERAGE"],
                "valuation_date": "2024-12-31",
                "security_identifier_type": "WKN",
                "security_identifier": "ABC123",
                "security_name": "Synthetischer Fonds",
                "quantity": "10",
                "confirmation": True,
            },
        )
        checking = self.command(
            "ReconcileImportedPeriodBalance",
            {
                "account_id": accounts["CHECKING"],
                "section_id": next(
                    section["section_id"]
                    for section in analyzed["sections"]
                    if section["section_type"] == "CHECKING"
                ),
                "period_start": "2024-12-01",
                "period_end": "2024-12-31",
            },
        )["result"]
        savings = self.command(
            "ReconcileImportedPeriodBalance",
            {
                "account_id": accounts["SAVINGS"],
                "section_id": next(
                    section["section_id"]
                    for section in analyzed["sections"]
                    if section["section_type"] == "SAVINGS"
                ),
                "period_start": "2024-12-01",
                "period_end": "2024-12-31",
            },
        )["result"]
        positions = self.command(
            "ReconcileImportedPeriodPositions",
            {
                "account_id": accounts["BROKERAGE"],
                "section_id": next(
                    section["section_id"]
                    for section in analyzed["sections"]
                    if section["section_type"] == "BROKERAGE"
                ),
                "period_start": "2024-12-01",
                "period_end": "2024-12-31",
            },
        )["result"]
        relations = self.command("DetectInvestmentFundingRelations", {})["result"]
        self.assertEqual(checking["status"], "MATCHED")
        self.assertEqual(savings["status"], "DIFFERENCE")
        self.assertEqual(positions["status"], "MATCHED")
        self.assertGreaterEqual(relations, 1)

        export_id = analyzed["export_id"]
        self.stop()
        self.start()
        resumed = self.query("GetImportWizardState", {"export_id": export_id})["data"]
        result = self.query("GetImportExecutionResult", {"export_id": export_id})["data"]
        self.assertEqual(resumed["status"], "COMPLETED")
        self.assertEqual(result["normalized_transaction_count"], 4)
        self.assertTrue(result["relations"])
