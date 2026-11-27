"""Dashboard projection and commands for local AI runs."""

from __future__ import annotations

from typing import Any

from .category_shadow import (
    cancel_category_evaluation_run,
    get_category_evaluation_run,
    list_category_evaluation_runs,
    pause_category_evaluation_run,
    process_category_evaluation_run,
    resume_category_evaluation_run,
    start_category_evaluation_run,
)
from .local_model import LocalModelProvider
from .store import LocalFinanceStore, StoreInvariantError
from .suggestion_runs import (
    _require_run,
    _runs,
    _write,
    advance_suggestion_run,
    set_suggestion_run_status,
    start_suggestion_run,
)


def _job(run: dict[str, Any], kind: str) -> dict[str, Any]:
    return {
        "run_id": run["run_id"],
        "kind": kind,
        "period": run.get("period") or run.get("holdout_month"),
        "status": run["status"],
        "total": run["total"],
        "processed": run["processed"],
        "failed": run["failed"],
        "skipped": run["skipped"],
        "category_generated": run.get("category_generated", run.get("succeeded", 0)),
        "merchant_generated": run.get("merchant_generated", 0),
    }


def _dismissed(store: LocalFinanceStore) -> set[str]:
    return {event["aggregate_id"] for event in store.events("LocalAIJobDismissed")}


def list_local_ai_jobs(store: LocalFinanceStore) -> list[dict[str, Any]]:
    hidden = _dismissed(store)
    jobs = []
    seen_periods = set()
    for run in reversed(list(_runs(store).values())):
        if run["run_id"] not in hidden and (
            run["status"] != "COMPLETED" or run["period"] not in seen_periods
        ):
            jobs.append(_job(run, "SUGGESTIONS"))
        seen_periods.add(run["period"])
    seen_evaluations: set[str | None] = set()
    for run in list_category_evaluation_runs(store):
        month = run.get("holdout_month")
        if run["run_id"] not in hidden and (
            run["status"] != "COMPLETED" or month not in seen_evaluations
        ):
            jobs.append(_job(run, "EVALUATION"))
        seen_evaluations.add(month)
    return jobs


def start_evaluation_job(
    store: LocalFinanceStore,
    model: LocalModelProvider,
    *,
    holdout_month: str | None = None,
) -> dict[str, Any]:
    run = start_category_evaluation_run(store, model, process=False, holdout_month=holdout_month)
    store.persist_snapshot()
    return _job(run, "EVALUATION")


def advance_local_ai_job(
    store: LocalFinanceStore,
    model: LocalModelProvider,
    run_id: str,
    processed: int,
) -> dict[str, Any]:
    if run_id.startswith("lsr_"):
        return _job(advance_suggestion_run(store, model, run_id, processed), "SUGGESTIONS")
    run = process_category_evaluation_run(
        store,
        model,
        run_id,
        step_limit=1,
        expected_processed=processed,
    )
    if run["processed"] != processed or run["status"] == "COMPLETED":
        store.persist_snapshot()
    return _job(run, "EVALUATION")


def _dismiss(store: LocalFinanceStore, run_id: str) -> None:
    if run_id not in _dismissed(store):
        _write(store, "LocalAIJob", run_id, "LocalAIJobDismissed", {})
        store.persist_snapshot()


def control_local_ai_job(
    store: LocalFinanceStore,
    model: LocalModelProvider,
    run_id: str,
    action: str,
) -> dict[str, Any]:
    is_suggestion = run_id.startswith("lsr_")
    kind = "SUGGESTIONS" if is_suggestion else "EVALUATION"
    run = (
        _require_run(store, run_id) if is_suggestion else get_category_evaluation_run(store, run_id)
    )
    if action in {"DISMISS", "RETRY"}:
        if run["status"] != "CANCELLED":
            raise StoreInvariantError("FINANCE_AI_JOB_NOT_CANCELLED")
        if action == "DISMISS":
            _dismiss(store, run_id)
            return {"job": None, "dismissed_id": run_id}
        if run_id in _dismissed(store):
            raise StoreInvariantError("FINANCE_AI_JOB_DISMISSED")
        if is_suggestion:
            successor = start_suggestion_run(store, model, run["period"])
        elif run.get("holdout_month"):
            # A new calibration run needs a full, coherent holdout sample.
            successor = start_category_evaluation_run(
                store, model, process=False, holdout_month=run["holdout_month"],
            )
        else:
            remaining = run["transaction_ids"][run["processed"] :]
            successor = (
                start_category_evaluation_run(
                    store,
                    model,
                    process=False,
                    retry_transaction_ids=remaining,
                )
                if remaining
                else None
            )
        if successor is None:
            return {"job": None, "dismissed_id": None}
        _dismiss(store, run_id)
        return {"job": _job(successor, kind), "dismissed_id": run_id}

    if is_suggestion:
        updated = set_suggestion_run_status(store, model, run_id, action)
    elif action == "PAUSE":
        updated = pause_category_evaluation_run(store, run_id)
    elif action == "CANCEL":
        updated = cancel_category_evaluation_run(store, run_id)
    else:
        updated = resume_category_evaluation_run(store, model, run_id, process=False)
    if not is_suggestion:
        store.persist_snapshot()
    return {"job": _job(updated, kind), "dismissed_id": None}
