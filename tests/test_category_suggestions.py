from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from typing import Any
from unittest.mock import patch

from cryptography.fernet import Fernet

from finance_extension.application import FinanceApplicationService
from finance_extension.category_shadow import (
    category_evaluation_summary,
    category_suggestion_review_summary,
    category_suggestion_states,
    confirm_category_suggestion,
    correct_category_suggestion,
    create_classification_rule_from_suggestion,
    generate_category_shadow_suggestion,
    generate_visible_category_suggestions,
    list_category_suggestions,
    reject_category_suggestion,
)
from finance_extension.classification import (
    active_classifications,
    category_breakdown,
    classify_transactions,
    confirm_classification,
    create_rule,
)
from finance_extension.crypto import StaticKeyProvider
from finance_extension.importer import import_csv, normalize_batch
from finance_extension.recovery import create_backup, restore_backup
from finance_extension.reconciliation import reconciled_monthly_cashflow
from finance_extension.store import LocalFinanceStore, StoreInvariantError
from finance_extension.suggestion_runs import (
    advance_suggestion_run,
    correct_confirmed_merchant_name,
    decide_merchant_name,
    pending_merchant_names,
    start_suggestion_run,
)
from finance_extension.provider_memory import (
    ProviderMemory,
    confirmed_provider_decisions,
    provider_memory_report,
)


CSV = """booking_date,value_date,amount,currency,counterparty,description
2026-07-01,2026-07-01,-64.32,EUR,REWE Markt,Kartenzahlung Filiale
2026-07-02,2026-07-02,3200.00,EUR,Arbeitgeber,Gehalt Juli
"""


class MockSuggestionProvider:
    def __init__(self, *, model_version: str = "1.0.0", available: bool = True) -> None:
        self.model_version = model_version
        self.available = available
        self.requests: list[Any] = []

    def status(self) -> dict[str, Any]:
        return {
            "available": self.available,
            "category_suggestions": self.available,
            "model": {
                "model_id": "finance-assistant-small",
                "model_version": self.model_version,
                "runtime_version": "llama.cpp test",
                "structured_output_backend": "GBNF",
                "inference_policy_version": "2.0.0",
            }
            if self.available
            else None,
        }

    def infer_structured(self, request: Any) -> dict[str, Any]:
        self.requests.append(request)
        return {
            "category_code": "FOOD_GROCERIES",
            "raw_confidence": 0.982,
            "alternatives": [
                {"category_code": "HOUSING_UTILITIES", "confidence": 0.012},
                {"category_code": "OTHER_EXPENSE", "confidence": 0.006},
            ],
            "reason_codes": ["MERCHANT_SEMANTICS", "DESCRIPTION_SEMANTICS"],
        }

    def start_async(self) -> None:
        return None


class MockMerchantProvider(MockSuggestionProvider):
    def __init__(self, merchant_name: str = "REWE") -> None:
        super().__init__()
        self.merchant_name = merchant_name

    def infer_structured(self, request: Any) -> dict[str, Any]:
        if request.purpose == "MERCHANT_NAME_SUGGESTION":
            self.requests.append(request)
            return {"merchant_name": self.merchant_name if "REWE" in request.prompt else None}
        return super().infer_structured(request)


class CategorySuggestionTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.data = self.root / "data"
        self.key = StaticKeyProvider(Fernet.generate_key())
        self.store = LocalFinanceStore(self.data, self.key).open()
        source = self.root / "transactions.csv"
        source.write_text(CSV, encoding="utf-8")
        batch = import_csv(self.store, source, "acc_giro")
        normalize_batch(self.store, batch)
        transactions = self.store.events("TransactionNormalized")
        self.debit = transactions[0]["payload"]["transaction_id"]
        self.credit = transactions[1]["payload"]["transaction_id"]
        classify_transactions(self.store)

    def tearDown(self) -> None:
        self.store.close()
        self.temporary.cleanup()

    def _generate(self, provider: MockSuggestionProvider | None = None) -> dict[str, Any]:
        provider = provider or MockSuggestionProvider()
        result = generate_visible_category_suggestions(self.store, provider)
        self.assertEqual(result["generated"], 1)
        return list_category_suggestions(self.store, {"status": "PENDING"})[0]

    def test_local_suggestion_run_recovers_durable_progress_and_keeps_decisions_separate(self) -> None:
        provider = MockMerchantProvider()
        api = FinanceApplicationService(self.store, local_model_service=provider)
        preview = api.query("PreviewLocalSuggestionRun", {"period": "2026-07"})["data"]
        self.assertEqual(preview["category_count"], 1)
        self.assertGreaterEqual(preview["merchant_count"], 1)
        run = api.command("StartLocalSuggestionRun", {"period": "2026-07"})["result"]
        request = {"run_id": run["run_id"], "processed": 0}
        first = api.command("AdvanceLocalSuggestionRun", request)["result"]
        self.assertEqual(first["processed"], 1)
        self.assertEqual(api.command("AdvanceLocalSuggestionRun", request)["result"], first)
        self.assertEqual(len(provider.requests), 1)
        self.assertEqual(api.command("StartLocalSuggestionRun", {"period": "2026-07"})["result"], first)

        # Reopen the encrypted checkpoint without allowing close() to flush the in-memory store.
        self.store.discard()
        self.store.close()
        self.store = LocalFinanceStore(self.data, self.key).open()
        api = FinanceApplicationService(self.store, local_model_service=provider)
        self.assertEqual(api.query("GetLocalSuggestionRun", {"period": "2026-07"})["data"], first)
        api.command("SetLocalSuggestionRunStatus", {"run_id": run["run_id"], "action": "PAUSE"})
        request["processed"] = 1
        paused = api.command("AdvanceLocalSuggestionRun", request)["result"]
        self.assertEqual((paused["status"], paused["processed"]), ("PAUSED", 1))
        api.command("SetLocalSuggestionRunStatus", {"run_id": run["run_id"], "action": "RESUME"})
        while paused["processed"] < paused["total"]:
            request["processed"] = paused["processed"]
            paused = api.command("AdvanceLocalSuggestionRun", request)["result"]
        self.assertEqual(paused["status"], "COMPLETED")
        self.assertEqual((paused["category_generated"], paused["merchant_generated"]), (1, 1))
        self.assertEqual(len(self.store.events("CategorySuggestionGenerated")), 1)
        self.assertEqual(len(self.store.events("MerchantNameSuggested")), 1)

        row = api.query("ListPendingMerchantNameSuggestions", {"period": "2026-07"})["data"]["suggestions"][0]
        detail = api.query("GetTransactionDetails", {"transaction_id": self.debit})["data"]
        self.assertNotIn("merchant_display_name", detail)
        api.command("DecideMerchantNameSuggestion", {
            "suggestion_id": row["suggestion_id"],
            "action": "CORRECT",
            "name": "REWE Hauptstraße",
        })
        detail = api.query("GetTransactionDetails", {"transaction_id": self.debit})["data"]
        self.assertEqual(detail["merchant_display_name"], "REWE Hauptstraße")
        self.assertEqual(detail["counterparty"], row["bank_counterparty"])
        self.assertEqual(detail["category_code"], "UNCLASSIFIED")
        self.assertEqual(len(list_category_suggestions(self.store, {"status": "PENDING"})), 1)

    def test_merchant_suggestion_is_independent_of_category_and_rejection_is_respected(self) -> None:
        confirm_classification(self.store, self.debit, "FOOD_GROCERIES")
        provider = MockMerchantProvider()
        run = start_suggestion_run(self.store, provider, "2026-07")
        while run["status"] == "RUNNING":
            run = advance_suggestion_run(self.store, provider, run["run_id"], run["processed"])
        self.assertEqual(run["category_generated"], 0)
        self.assertEqual(run["merchant_generated"], 1)
        suggestion = pending_merchant_names(self.store, "2026-07")[0]
        decide_merchant_name(self.store, suggestion["suggestion_id"], "REJECT", None)
        self.assertEqual(pending_merchant_names(self.store, "2026-07"), [])
        with self.assertRaisesRegex(StoreInvariantError, "ALREADY_DECIDED"):
            decide_merchant_name(self.store, suggestion["suggestion_id"], "CONFIRM", None)
        next_run = start_suggestion_run(self.store, provider, "2026-07")
        while next_run and next_run["status"] == "RUNNING":
            next_run = advance_suggestion_run(
                self.store, provider, next_run["run_id"], next_run["processed"],
            )
        self.assertEqual(len(self.store.events("MerchantNameSuggested")), 1)
        self.assertEqual(
            active_classifications(self.store)[self.debit]["payload"]["category_code"],
            "FOOD_GROCERIES",
        )

    def test_ungrounded_merchant_name_is_never_sent_for_review(self) -> None:
        provider = MockMerchantProvider("Erfundener Anbieter")
        run = start_suggestion_run(self.store, provider, "2026-07")
        while run["status"] == "RUNNING":
            run = advance_suggestion_run(self.store, provider, run["run_id"], run["processed"])
        self.assertEqual(run["failed"], 1)
        self.assertEqual(pending_merchant_names(self.store, "2026-07"), [])

    def _add_provider_booking(self, month: str, counterparty: str) -> str:
        source = self.root / f"{month}-{len(self.store.events('TransactionNormalized'))}.csv"
        source.write_text(
            "booking_date,value_date,amount,currency,counterparty,description\n"
            f"{month}-12,{month}-12,-19.00,EUR,{counterparty},Kartenzahlung\n",
            encoding="utf-8",
        )
        normalize_batch(self.store, import_csv(self.store, source, "acc_giro"))
        return self.store.events("TransactionNormalized")[-1]["payload"]["transaction_id"]

    def _run_provider_month(self, provider: MockMerchantProvider, month: str) -> list[dict[str, Any]]:
        run = start_suggestion_run(self.store, provider, month)
        while run and run["status"] == "RUNNING":
            run = advance_suggestion_run(self.store, provider, run["run_id"], run["processed"])
        return pending_merchant_names(self.store, month)

    def test_provider_memory_reuses_spellings_and_measures_calls_over_months(self) -> None:
        provider = MockMerchantProvider()
        july = self._run_provider_month(provider, "2026-07")[0]
        decide_merchant_name(self.store, july["suggestion_id"], "CONFIRM", None)
        provider.requests.clear()
        first = self._add_provider_booking("2026-08", "REWE SAGT DANKE 9382")
        second = self._add_provider_booking("2026-08", "REWE CITY KARTENZAHLUNG")
        rows = self._run_provider_month(provider, "2026-08")
        self.assertEqual({row["transaction_id"] for row in rows}, {first, second})
        self.assertTrue(all(row["source"] == "MEMORY" and row["suggested_name"] == "REWE"
                            for row in rows))
        self.assertFalse(any(request.purpose == "MERCHANT_NAME_SUGGESTION"
                             for request in provider.requests))
        api = FinanceApplicationService(self.store, local_model_service=provider)
        self.assertNotIn("merchant_display_name",
                         api.query("GetTransactionDetails", {"transaction_id": first})["data"])
        self.assertFalse(any("confirmed_provider_name" in request.prompt
                             for request in provider.requests))
        for row in rows:
            if row["transaction_id"] == first:
                decide_merchant_name(self.store, row["suggestion_id"], "CONFIRM", None)
            else:
                decide_merchant_name(self.store, row["suggestion_id"], "REJECT", None)
        report = api.query("GetProviderMemoryReport", {"period": "2026-08"})["data"]
        self.assertEqual(report["hit_rate"], 1)
        self.assertEqual(report["llm_avoidance_rate"], 1)
        self.assertEqual(report["sources"]["MEMORY"]["verified"], 1)
        self.assertEqual(report["sources"]["LLM"]["attempts"], 0)

        original = confirmed_provider_decisions(self.store)[first]
        api.command("CorrectConfirmedMerchantName", {
            "transaction_id": first, "expected_decision_id": original["decision_id"],
            "name": "Lokaler Markt",
        })
        detail = api.query("GetTransactionDetails", {"transaction_id": first})["data"]
        self.assertEqual(detail["counterparty"], "REWE SAGT DANKE 9382")
        self.assertEqual(detail["merchant_display_name"], "Lokaler Markt")
        self.store.close()
        self.store = LocalFinanceStore(self.data, self.key).open()
        september = self._add_provider_booking("2026-09", "REWE MARKT GMBH 4821")
        rows = self._run_provider_month(provider, "2026-09")
        self.assertEqual(rows[0]["transaction_id"], september)
        self.assertEqual((rows[0]["source"], rows[0]["memory_match"]), ("LLM", "CONFLICT"))
        report = provider_memory_report(self.store, "2026-09")
        self.assertEqual((report["conflict_rate"], report["llm_avoidance_rate"]), (1, 0))
        july_decision = confirmed_provider_decisions(self.store)[self.debit]
        correct_confirmed_merchant_name(
            self.store, self.debit, july_decision["decision_id"], "Lokaler Markt",
        )
        self.assertEqual(
            ProviderMemory(self.store).lookup({"counterparty": "REWE SAGT DANKE 1111"}),
            ("HIT", "Lokaler Markt"),
        )
        self.assertEqual(
            ProviderMemory(self.store).lookup({"counterparty": "REWE BANK 1111"}),
            ("MISS", None),
        )
        with self.assertRaisesRegex(StoreInvariantError, "DECISION_CHANGED"):
            correct_confirmed_merchant_name(
                self.store, first, original["decision_id"], "Veralteter Name",
            )

    def test_dashboard_can_retry_and_dismiss_cancelled_suggestion_jobs(self) -> None:
        api = FinanceApplicationService(self.store, local_model_service=MockMerchantProvider())
        first = api.command("StartLocalSuggestionRun", {"period": "2026-07"})["result"]
        run_id = first["run_id"]
        listed = api.query("ListLocalAIJobs")["data"]["jobs"]
        self.assertEqual((listed[0]["run_id"], listed[0]["status"]), (run_id, "RUNNING"))
        with self.assertRaisesRegex(StoreInvariantError, "FINANCE_AI_JOB_NOT_CANCELLED"):
            api.command("ControlLocalAIJob", {"job_id": run_id, "action": "DISMISS"})
        api.command("AdvanceLocalAIJob", {"job_id": run_id, "processed": 0})
        api.command("ControlLocalAIJob", {"job_id": run_id, "action": "CANCEL"})
        retry = api.command("ControlLocalAIJob", {"job_id": run_id, "action": "RETRY"})["result"]
        self.assertEqual(retry["dismissed_id"], run_id)
        replacement = retry["job"]
        self.assertNotEqual(replacement["run_id"], run_id)
        self.assertEqual(replacement["total"], first["total"] - 1)
        self.assertEqual(len(self.store.events("CategorySuggestionGenerated")), 1)
        api.command("ControlLocalAIJob", {"job_id": replacement["run_id"], "action": "CANCEL"})
        api.command("ControlLocalAIJob", {"job_id": replacement["run_id"], "action": "DISMISS"})
        self.store.discard()
        self.store.close()
        self.store = LocalFinanceStore(self.data, self.key).open()
        api = FinanceApplicationService(self.store)
        self.assertEqual(api.query("ListLocalAIJobs")["data"]["jobs"], [])
        self.assertEqual(len(self.store.events("LocalSuggestionRunStarted")), 2)
        self.assertEqual(len(self.store.events("CategorySuggestionGenerated")), 1)

    def test_dashboard_historical_job_advances_one_step_and_retries_only_remainder(self) -> None:
        provider = MockSuggestionProvider()
        api = FinanceApplicationService(self.store, local_model_service=provider)
        second = self._add_provider_booking("2026-08", "REWE CITY KARTENZAHLUNG")
        confirm_classification(self.store, self.debit, "FOOD_GROCERIES")
        confirm_classification(self.store, second, "FOOD_GROCERIES")
        api.command("EnableCategoryShadowMode", {})
        run = api.command("StartLocalAIEvaluationJob", {})["result"]
        self.assertEqual((run["kind"], run["total"], len(provider.requests)), ("EVALUATION", 2, 0))
        payload = {"job_id": run["run_id"], "processed": 0}
        checkpoint = api.command("AdvanceLocalAIJob", payload)["result"]
        self.assertEqual(checkpoint["processed"], 1)
        self.assertEqual(api.command("AdvanceLocalAIJob", payload)["result"], checkpoint)
        self.assertEqual(len(provider.requests), 1)
        api.command("ControlLocalAIJob", {"job_id": run["run_id"], "action": "CANCEL"})
        retry = api.command("ControlLocalAIJob", {"job_id": run["run_id"], "action": "RETRY"})["result"]
        self.assertEqual(retry["job"]["total"], 1)
        complete = api.command("AdvanceLocalAIJob", {
            "job_id": retry["job"]["run_id"], "processed": 0,
        })["result"]
        self.assertEqual(complete["status"], "COMPLETED")
        self.assertEqual(len(provider.requests), 2)
        self.assertEqual(len(self.store.events("CategorySuggestionEvaluated")), 2)

    def test_only_confirmed_provider_context_reaches_visible_category_prompt(self) -> None:
        provider = MockMerchantProvider()
        july = self._run_provider_month(provider, "2026-07")[0]
        category = list_category_suggestions(self.store, {"status": "PENDING"})[0]
        reject_category_suggestion(self.store, category["suggestion_id"])
        decide_merchant_name(self.store, july["suggestion_id"], "CORRECT", "Beispielanbieter")
        classified = generate_category_shadow_suggestion(
            self.store, provider, self.debit, mode="SUGGESTION",
        )["suggestion"]
        request = json.loads(provider.requests[-1].prompt)
        self.assertEqual(request["transaction"]["confirmed_provider_name"], "Beispielanbieter")
        self.assertEqual(request["transaction"]["merchant"], "REWE Markt")
        decision = confirmed_provider_decisions(self.store)[self.debit]
        self.assertEqual(classified["provider_name_decision_id"], decision["decision_id"])
        correct_confirmed_merchant_name(
            self.store, self.debit, decision["decision_id"], "Beispielmarkt",
        )
        self.assertEqual(category_suggestion_states(self.store)[classified["suggestion_id"]]["status"],
                         "STALE")
        self.assertEqual(active_classifications(self.store)[self.debit]["payload"]["category_code"],
                         "UNCLASSIFIED")

    def test_pending_suggestion_has_no_finance_projection_side_effect(self) -> None:
        before_breakdown = category_breakdown(self.store, "2026-07")
        before_cashflow = reconciled_monthly_cashflow(self.store, "2026-07")
        before_forecasts = len(self.store.events("ForecastCreated"))

        suggestion = self._generate()

        self.assertEqual(suggestion["status"], "PENDING")
        self.assertEqual(category_breakdown(self.store, "2026-07"), before_breakdown)
        self.assertEqual(reconciled_monthly_cashflow(self.store, "2026-07"), before_cashflow)
        self.assertEqual(len(self.store.events("ForecastCreated")), before_forecasts)
        self.assertEqual(len(self.store.events("ClassificationRuleCreated")), 0)

    def test_confirm_creates_exactly_one_user_confirmed_classification(self) -> None:
        suggestion = self._generate()

        first = confirm_category_suggestion(self.store, suggestion["suggestion_id"])
        second = confirm_category_suggestion(self.store, suggestion["suggestion_id"])

        confirmed = [
            event
            for event in self.store.events("TransactionClassificationConfirmed")
            if event["payload"]["transaction_id"] == self.debit
        ]
        self.assertEqual(first["status"], "CONFIRMED")
        self.assertEqual(second["status"], "CONFIRMED")
        self.assertEqual(len(confirmed), 1)
        self.assertEqual(confirmed[0]["payload"]["category_code"], "FOOD_GROCERIES")
        self.assertEqual(
            confirmed[0]["payload"]["confirmed_by"],
            "LOCAL_LLM_CONFIRMED_BY_USER",
        )
        self.assertEqual(
            confirmed[0]["payload"]["suggestion_id"], suggestion["suggestion_id"]
        )
        self.assertEqual(len(self.store.events("CategorySuggestionEvaluated")), 1)

    def test_correction_wins_and_rejection_keeps_transaction_unclassified(self) -> None:
        corrected = self._generate()
        result = correct_category_suggestion(
            self.store, corrected["suggestion_id"], "HOUSING_UTILITIES"
        )
        self.assertEqual(result["status"], "CORRECTED")
        self.assertEqual(
            active_classifications(self.store)[self.debit]["payload"]["category_code"],
            "HOUSING_UTILITIES",
        )

        self.store.close()
        second_data = self.root / "reject-data"
        self.store = LocalFinanceStore(second_data, self.key).open()
        source = self.root / "reject.csv"
        source.write_text(CSV, encoding="utf-8")
        batch = import_csv(self.store, source, "acc_giro")
        normalize_batch(self.store, batch)
        self.debit = self.store.events("TransactionNormalized")[0]["payload"]["transaction_id"]
        classify_transactions(self.store)
        rejected = self._generate()
        reject_category_suggestion(self.store, rejected["suggestion_id"])
        current = active_classifications(self.store)[self.debit]
        self.assertNotEqual(current["event_type"], "TransactionClassificationConfirmed")

    def test_user_decision_and_deterministic_rule_prevent_model_call(self) -> None:
        confirm_classification(self.store, self.debit, "FOOD_GROCERIES")
        provider = MockSuggestionProvider()
        generate_visible_category_suggestions(self.store, provider)
        self.assertEqual(len(provider.requests), 0)

        self.store.close()
        rule_data = self.root / "rule-data"
        self.store = LocalFinanceStore(rule_data, self.key).open()
        source = self.root / "rule.csv"
        source.write_text(CSV, encoding="utf-8")
        batch = import_csv(self.store, source, "acc_giro")
        normalize_batch(self.store, batch)
        self.debit = self.store.events("TransactionNormalized")[0]["payload"]["transaction_id"]
        create_rule(
            self.store,
            field="counterparty",
            operator="EQUALS",
            value="REWE Markt",
            category_code="FOOD_GROCERIES",
            priority=250,
        )
        classify_transactions(self.store)
        ruled_provider = MockSuggestionProvider()
        generate_visible_category_suggestions(self.store, ruled_provider)
        self.assertEqual(len(ruled_provider.requests), 0)

    def test_rule_creation_is_explicit_audited_and_idempotent(self) -> None:
        suggestion = self._generate()
        confirm_category_suggestion(self.store, suggestion["suggestion_id"])

        first = create_classification_rule_from_suggestion(
            self.store, suggestion["suggestion_id"]
        )
        second = create_classification_rule_from_suggestion(
            self.store, suggestion["suggestion_id"]
        )

        self.assertEqual(first, second)
        self.assertEqual(len(self.store.events("ClassificationRuleCreated")), 1)
        self.assertEqual(
            len(self.store.events("ClassificationRuleCreatedFromSuggestion")), 1
        )

    def test_new_model_supersedes_pending_without_overwriting_it(self) -> None:
        first = self._generate(MockSuggestionProvider(model_version="1.0.0"))
        second = self._generate(MockSuggestionProvider(model_version="1.1.0"))
        states = category_suggestion_states(self.store)

        self.assertEqual(states[first["suggestion_id"]]["status"], "SUPERSEDED")
        self.assertEqual(states[second["suggestion_id"]]["status"], "PENDING")
        self.assertEqual(len(self.store.events("CategorySuggestionGenerated")), 2)

    def test_stale_suggestion_is_blocked(self) -> None:
        suggestion = self._generate()
        with patch("finance_extension.category_shadow.TAXONOMY_VERSION", "2.0.0"):
            with self.assertRaisesRegex(StoreInvariantError, "CATEGORY_SUGGESTION_STALE"):
                confirm_category_suggestion(self.store, suggestion["suggestion_id"])

    def test_model_unavailable_does_not_block_manual_classification(self) -> None:
        result = generate_visible_category_suggestions(
            self.store, MockSuggestionProvider(available=False)
        )
        confirm_classification(self.store, self.debit, "FOOD_GROCERIES")

        self.assertGreater(result["skipped"], 0)
        self.assertEqual(
            active_classifications(self.store)[self.debit]["payload"]["category_code"],
            "FOOD_GROCERIES",
        )

    def test_restart_backup_restore_and_public_contract_keep_open_suggestion(self) -> None:
        suggestion = self._generate()
        backup_key = StaticKeyProvider(Fernet.generate_key())
        backup = create_backup(self.store, backup_key, self.root / "backups")
        self.store.close()
        self.store = LocalFinanceStore(self.data, self.key).open()
        self.assertEqual(
            category_suggestion_states(self.store)[suggestion["suggestion_id"]]["status"],
            "PENDING",
        )
        reject_category_suggestion(self.store, suggestion["suggestion_id"])
        restore_backup(self.store, backup["path"], backup_key)

        application = FinanceApplicationService(
            self.store, local_model_service=MockSuggestionProvider()  # type: ignore[arg-type]
        )
        pending = application.query("ListPendingCategorySuggestions")["data"]
        summary = application.query("GetCategorySuggestionReviewSummary")["data"]
        application.command(
            "ConfirmCategorySuggestion", {"suggestion_id": suggestion["suggestion_id"]}
        )

        self.assertEqual(len(pending["suggestions"]), 1)
        self.assertEqual(summary["pending_count"], 1)
        self.assertFalse(summary["automatic_acceptance"])

    def test_public_command_generates_missing_suggestions_for_selected_period(self) -> None:
        application = FinanceApplicationService(
            self.store, local_model_service=MockSuggestionProvider()  # type: ignore[arg-type]
        )

        result = application.command(
            "GenerateVisibleCategorySuggestions",
            {"period": "2026-07", "max_batch_size": 100},
        )["result"]

        self.assertEqual(result["generated"], 1)
        pending = application.query(
            "ListPendingCategorySuggestions", {"period": "2026-07"}
        )["data"]
        self.assertEqual(len(pending["suggestions"]), 1)

    def test_open_queue_reuses_transaction_and_evaluation_context(self) -> None:
        extra = self.root / "more-transactions.csv"
        extra.write_text(
            "booking_date,value_date,amount,currency,counterparty,description\n"
            "2026-08-03,2026-08-03,-18.40,EUR,Baeckerei Nord,Kartenzahlung\n",
            encoding="utf-8",
        )
        normalize_batch(self.store, import_csv(self.store, extra, "acc_giro"))
        classify_transactions(self.store)
        result = generate_visible_category_suggestions(
            self.store, MockSuggestionProvider()
        )
        self.assertEqual(result["generated"], 2)

        with patch(
            "finance_extension.category_shadow.category_evaluation_summary",
            wraps=category_evaluation_summary,
        ) as summary:
            rows = list_category_suggestions(self.store, {"status": "PENDING"})

        self.assertEqual(len(rows), 2)
        self.assertEqual(summary.call_count, 1)

    def test_review_summary_skips_expensive_suggestion_hydration(self) -> None:
        self._generate()

        with patch(
            "finance_extension.category_shadow.category_evaluation_summary",
            wraps=category_evaluation_summary,
        ) as evaluation_summary:
            result = category_suggestion_review_summary(self.store)

        self.assertEqual(result["pending_count"], 1)
        self.assertEqual(evaluation_summary.call_count, 0)


if __name__ == "__main__":
    unittest.main()
