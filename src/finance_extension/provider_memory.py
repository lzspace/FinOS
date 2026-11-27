"""Provider aliases derived from explicit, current merchant-name decisions."""

from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from typing import Any

from .store import LocalFinanceStore

PROVIDER_MEMORY_POLICY = "provider-memory@1.0.0"
_GENERIC = frozenset(
    {
        "zahlung",
        "kartenzahlung",
        "lastschrift",
        "überweisung",
        "gutschrift",
        "sepa",
        "paypal",
        "unbekannt",
        "unknown",
        "einkauf",
        "kauf",
        "umsatz",
        "filiale",
        "redacted",
    }
)
_SUFFIX = frozenset(
    {
        "gmbh",
        "kg",
        "ag",
        "ltd",
        "se",
        "markt",
        "city",
        "kartenzahlung",
        "filiale",
    }
)


def _tokens(value: str) -> list[str]:
    return re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", value).casefold())


def _identity(value: str) -> str:
    return " ".join(_tokens(value))


def _signatures(transaction: dict[str, Any]) -> tuple[str, str, str] | None:
    for field in ("counterparty", "normalized_description"):
        text = str(transaction.get(field) or "")[:240]
        text = re.sub(r"\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}\b", "", text, flags=re.I)
        text = re.sub(r"\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b", "", text)
        words = _tokens(text)
        while words and words[-1].isascii() and words[-1].isdigit() and len(words[-1]) >= 3:
            words.pop()
        if not any(word not in _GENERIC and any(char.isalpha() for char in word) for word in words):
            continue
        exact = " ".join(words)
        # Expand aliases only from counterparty fields. A description is weaker
        # evidence and must match exactly after removing trailing references.
        if field == "normalized_description":
            return field, exact, ""
        while len(words) > 1 and words[-1] in _SUFFIX:
            words.pop()
        if len(words) > 2 and words[-2:] == ["sagt", "danke"]:
            del words[-2:]
        return field, exact, " ".join(words)
    return None


def confirmed_provider_decisions(store: LocalFinanceStore) -> dict[str, dict[str, Any]]:
    """Latest explicit decision per transaction, with no pending suggestions."""
    result = {}
    for event in store.events("MerchantNameSuggestionDecided"):
        row = event["payload"]
        if row["status"] in {"CONFIRMED", "CORRECTED"}:
            result[row["transaction_id"]] = {
                "name": row["selected_name"],
                "decision_id": event["event_id"],
                "suggestion_id": event["aggregate_id"],
            }
    return result


def merchant_display_names(store: LocalFinanceStore) -> dict[str, str]:
    return {
        identifier: decision["name"]
        for identifier, decision in confirmed_provider_decisions(store).items()
    }


class ProviderMemory:
    """Index replayed from normalized bank entries and explicit decisions."""

    def __init__(self, store: LocalFinanceStore) -> None:
        transactions = {
            event["payload"]["transaction_id"]: event["payload"]
            for event in store.events("TransactionNormalized")
        }
        self.exact: dict[tuple[str, str], dict[str, str]] = defaultdict(dict)
        self.families: dict[str, dict[str, str]] = defaultdict(dict)
        for identifier, decision in confirmed_provider_decisions(store).items():
            keys = _signatures(transactions.get(identifier, {}))
            if not keys:
                continue
            field, exact, family = keys
            name = decision["name"]
            identity = _identity(name)
            self.exact[field, exact][identity] = name
            if family:
                self.families[family][identity] = name

    def lookup(self, transaction: dict[str, Any]) -> tuple[str, str | None]:
        keys = _signatures(transaction)
        if not keys:
            return "MISS", None
        field, exact, family = keys
        exact_names = self.exact.get((field, exact), {})
        family_names = self.families.get(family, {})
        if len(exact_names) > 1 or len(family_names) > 1:
            return "CONFLICT", None
        if exact_names:
            return "HIT", next(iter(exact_names.values()))
        # Require the confirmed name itself to anchor a new spelling. A
        # manually renamed exact alias alone cannot generalize to other text.
        if family and family in family_names:
            return "HIT", family_names[family]
        return "MISS", None


def provider_memory_report(store: LocalFinanceStore, period: str) -> dict[str, Any]:
    memory = ProviderMemory(store)
    all_attempts = [event["payload"] for event in store.events("MerchantNameResolutionMeasured")]
    attempts = [entry for entry in all_attempts if entry["period"] == period]
    decisions = confirmed_provider_decisions(store)
    latest_reviews = {
        event["aggregate_id"]: event["payload"]["status"]
        for event in store.events("MerchantNameSuggestionDecided")
    }
    # Include already reviewed pre-metrics proposals in the source comparison.
    generated = {
        event["aggregate_id"]: event["payload"] for event in store.events("MerchantNameSuggested")
    }
    transactions = {
        event["payload"]["transaction_id"]: event["payload"]["booking_date"]
        for event in store.events("TransactionNormalized")
    }
    rows = [
        entry
        for entry in generated.values()
        if transactions.get(entry["transaction_id"], "").startswith(period)
    ]
    source_metrics = {}
    for source in ("MEMORY", "LLM"):
        source_attempts = [entry for entry in attempts if entry["source"] == source]
        source_suggestions = [row for row in rows if row.get("source", "LLM") == source]
        reviewed = [
            row
            for row in source_suggestions
            if decisions.get(row["transaction_id"], {}).get("suggestion_id") == row["suggestion_id"]
        ]
        correct = sum(
            _identity(row["suggested_name"]) == _identity(decisions[row["transaction_id"]]["name"])
            for row in reviewed
        )
        source_metrics[source] = {
            "attempts": len(source_attempts),
            "suggestions": len(source_suggestions),
            "verified": len(reviewed),
            "rejected": sum(
                latest_reviews.get(row["suggestion_id"]) == "REJECTED" for row in source_suggestions
            ),
            "accuracy": correct / len(reviewed) if reviewed else None,
            "correction_rate": (len(reviewed) - correct) / len(reviewed) if reviewed else None,
            "mean_duration_ms": (
                sum(entry["duration_ms"] for entry in source_attempts) / len(source_attempts)
                if source_attempts
                else None
            ),
        }
    hits = sum(entry["match"] == "HIT" for entry in attempts)
    conflicts = sum(entry["match"] == "CONFLICT" for entry in attempts)
    avoided = sum(entry["source"] == "MEMORY" for entry in attempts)
    count = len(attempts)
    return {
        "policy_version": PROVIDER_MEMORY_POLICY,
        "period": period,
        "periods": sorted(
            {entry["period"] for entry in all_attempts}
            | {
                transactions[row["transaction_id"]][:7]
                for row in generated.values()
                if row["transaction_id"] in transactions
            },
            reverse=True,
        ),
        "aliases": len(memory.exact),
        "conflicting_aliases": sum(len(names) > 1 for names in memory.exact.values()),
        "conflicting_families": sum(len(names) > 1 for names in memory.families.values()),
        "hit_rate": hits / count if count else None,
        "conflict_rate": conflicts / count if count else None,
        "llm_avoidance_rate": avoided / count if count else None,
        "sources": source_metrics,
    }
