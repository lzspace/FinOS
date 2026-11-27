import type { Envelope } from "./contracts/generated";

const envelope = <T>(
  data: T,
  state: Envelope<T>["state"] = "READY",
  projectionVersion = "1.0.0",
): Envelope<T> => ({
  schema_version: "1.0.0",
  state,
  projection_sequence: 892,
  event_store_sequence: 892,
  projection_version: projectionVersion,
  freshness_status: "CURRENT",
  generated_at: "2026-07-25T09:00:00Z",
  data,
});

const MOCK_PERIOD = {
  mode: "MONTH" as const,
  start_date: "2026-07-01",
  end_date: "2026-07-31",
  timezone: "Europe/Berlin",
  display_label: "Juli 2026",
  aggregation: "DAY" as const,
  comparison_period: null,
};

export function mockQuery(name: string, payload: Record<string, unknown> = {}): Envelope<unknown> {
  const month = String(payload.month ?? "2026-07");
  const responses: Record<string, Envelope<unknown>> = {
    GetCapabilityManifest: envelope({
      extension_version: "1.5.0",
      product_version: "1.5.0",
      contract_version: "1.5.0",
      store_schema_version: 3,
      ui_contract_version: "1.5.0",
      schema_version: "1.0.0",
      capabilities: {
        imports: true,
        import_capability: true,
        multi_account_import_capability: true,
        balance_reconciliation_capability: true,
        position_reconciliation_capability: true,
        investment_funding_capability: true,
        classification: true,
        reconciliation: true,
        review_inbox: true,
        recurring_patterns: true,
        forecasting: true,
        forecast_evaluation: true,
        accounts: true,
        balances: true,
        liquidity: true,
        net_worth: true,
        wealth: true,
        backup: true,
        restore: true,
        data_export: true,
        migrations: true,
        period_control: true,
        account_workspace: true,
        tax: false,
        receipts: false,
        cloud_sync: false,
        external_models: false,
      },
      projection_versions: {
        account_overview: "1.0.0",
        account_detail: "1.0.0",
        financial_time_series: "1.0.0",
        balance_history: "1.0.0",
        account_reconciliations: "1.0.0",
        account_imports: "1.0.0",
        account_positions: "1.0.0",
        account_audit_trail: "1.0.0",
        available_periods: "1.0.0",
      },
    }),
    GetStartupStatus: envelope({
      status: "READY",
      error_code: null,
      checks: { workspace_lock: "LOCKED", key: "AVAILABLE", store_integrity: "VALID", migration: "CURRENT", free_space: "SUFFICIENT", bundle_integrity: "VALID" },
      read_only_diagnostics_available: true,
      recovery_document: "RECOVERY.md",
    }),
    GetRuntimeSecurityStatus: envelope({
      extension_version: "1.2.0",
      schema_version: "1.0.0",
      last_event_sequence: 892,
      checks: {
        data_path_local: "PASSED",
        git_path_protection: "PASSED",
        cloud_sync_check: "PASSED",
        keychain_available: "NOT_CHECKED",
        snapshot_loaded: "PASSED",
        snapshot_integrity: "PASSED",
        network_egress_disabled: "PASSED",
        schema_compatibility: "PASSED",
      },
    }),
    GetDashboard: envelope({
      month,
      period: MOCK_PERIOD,
      effective_income: "4320.00",
      effective_expenses: "2598.40",
      net_cashflow: "1721.60",
      expected_month_end_surplus: "1438.20",
      remaining_expected_income: "320.00",
      remaining_expected_expenses: "603.40",
      savings_rate: "39.85",
      open_reviews: 6,
      liquid_balance: "18420.00",
      liquid_balance_as_of: "2026-07-20",
      projected_month_end_balance: "18136.60",
      net_worth: "86420.00",
      net_worth_as_of: "2026-07-20",
    }),
    GetFinancialTimeSeries: envelope({
      period: MOCK_PERIOD,
      aggregation: "DAY",
      points: [
        { bucket_start: "2026-07-01", bucket_end: "2026-07-01", income: "4000.00", expenses: "0.00", net_cashflow: "4000.00", transaction_count: 1, has_data: true },
        { bucket_start: "2026-07-02", bucket_end: "2026-07-02", income: null, expenses: null, net_cashflow: null, transaction_count: 0, has_data: false },
        { bucket_start: "2026-07-03", bucket_end: "2026-07-03", income: "0.00", expenses: "14.99", net_cashflow: "-14.99", transaction_count: 1, has_data: true },
        { bucket_start: "2026-07-15", bucket_end: "2026-07-15", income: "320.00", expenses: "0.00", net_cashflow: "320.00", transaction_count: 1, has_data: true },
        { bucket_start: "2026-07-16", bucket_end: "2026-07-16", income: "0.00", expenses: "49.00", net_cashflow: "-49.00", transaction_count: 1, has_data: true },
        { bucket_start: "2026-07-17", bucket_end: "2026-07-17", income: null, expenses: null, net_cashflow: null, transaction_count: 0, has_data: false },
        { bucket_start: "2026-07-18", bucket_end: "2026-07-18", income: "0.00", expenses: "2534.41", net_cashflow: "-2534.41", transaction_count: 1, has_data: true },
      ],
      summary: { has_data: true, effective_income: "4320.00", effective_expenses: "2598.40", net_cashflow: "1721.60", covered_bucket_count: 5, missing_bucket_count: 2 },
    }),
    GetReviewInbox: envelope({
      total_open: 6,
      items_by_type: { CATEGORY: 1, AI_SUGGESTION: 1, BALANCE: 1, IMPORT: 1, RELATION: 1, FORMAT_CHANGE: 1 },
      severity: { ERROR: 1, WARNING: 4, INFO: 1 },
      items: [
        { review_id: "review:category:txn_104", review_type: "CATEGORY", severity: "WARNING", entity_id: "txn_104", entity_type: "TRANSACTION", account_ids: ["acc_main"], period: "2026-07", title: "Kategorie für Markthalle Süd festlegen", description: "Diese Buchung besitzt noch keine bestätigte Kategorie.", action_target: { page: "transactions", view: "detail", entity_id: "txn_104" }, created_at: "2026-07-18T10:24:01Z" },
        { review_id: "review:ai:csg_1", review_type: "AI_SUGGESTION", severity: "INFO", entity_id: "csg_11111111111111111111111111111111", entity_type: "CATEGORY_SUGGESTION", account_ids: ["acc_main"], period: "2026-07", title: "AI-Vorschlag für Café Morgen", description: "Der lokale Kategorievorschlag wartet auf Bestätigung oder Korrektur.", action_target: { page: "categories", view: "suggestions", entity_id: "csg_11111111111111111111111111111111" }, created_at: "2026-07-20T10:00:00Z" },
        { review_id: "review:balance:acc_card", review_type: "BALANCE", severity: "WARNING", entity_id: "acc_card:difference", entity_type: "ACCOUNT", account_ids: ["acc_card"], period: "2026-07", title: "Saldenabweichung prüfen: Kreditkarte", description: "Der Kontostand benötigt eine fachliche Prüfung oder Aktualisierung.", action_target: { page: "accounts", view: "detail", entity_id: "acc_card" }, created_at: "2026-07-20T10:00:00Z" },
        { review_id: "review:import:export_july", review_type: "IMPORT", severity: "ERROR", entity_id: "export_july", entity_type: "IMPORT", account_ids: ["acc_main"], period: "2026-07", title: "Import Juli prüfen", description: "Der Import wurde nicht vollständig abgeschlossen.", action_target: { page: "imports", view: "detail", entity_id: "export_july" }, created_at: "2026-07-20T10:00:00Z" },
        { review_id: "review:relation:rel_1", review_type: "RELATION", severity: "WARNING", entity_id: "rel_1", entity_type: "TRANSACTION_RELATION", account_ids: ["acc_main"], period: "2026-07", title: "Mögliche Dublette prüfen", description: "Die vorgeschlagene Beziehung ist noch offen.", action_target: { page: "transactions", view: "duplicates", entity_id: "txn_104" }, created_at: "2026-07-20T10:00:00Z" },
        { review_id: "review:format:analysis_1", review_type: "FORMAT_CHANGE", severity: "WARNING", entity_id: "analysis_1", entity_type: "IMPORT_FORMAT", account_ids: [], period: "2026-07", title: "Geändertes Importformat prüfen", description: "Die erkannten Spalten benötigen eine bestätigte Zuordnung.", action_target: { page: "imports", view: "format_mapping", entity_id: "analysis_1" }, created_at: "2026-07-20T10:00:00Z" },
      ],
    }),
    ListAccounts: envelope({ accounts: [
      { account_id: "acc_main", display_name: "Girokonto", account_type: "CHECKING", institution: "Lokale Bank", currency: "EUR", status: "ACTIVE", include_in_cashflow: true, include_in_liquidity: true, include_in_net_worth: true, opened_at: "2022-03-01", closed_at: null, masked_reference: "•••• 4821", latest_balance: "6420.00", available_balance: "6180.00", balance_date: "2026-07-20", balance_source: "IMPORT_SOURCE", reconciliation_status: "MATCHED", freshness: "CURRENT" },
      { account_id: "acc_savings", display_name: "Rücklage", account_type: "SAVINGS", institution: "Lokale Bank", currency: "EUR", status: "ACTIVE", include_in_cashflow: false, include_in_liquidity: true, include_in_net_worth: true, opened_at: "2021-01-01", closed_at: null, masked_reference: "•••• 1288", latest_balance: "12000.00", available_balance: "12000.00", balance_date: "2026-07-18", balance_source: "MANUAL_ENTRY", reconciliation_status: "NOT_RECONCILED", freshness: "CURRENT" },
      { account_id: "acc_depot", display_name: "Wertpapierdepot", account_type: "BROKERAGE", institution: "Direktbank", currency: "EUR", status: "ACTIVE", include_in_cashflow: false, include_in_liquidity: false, include_in_net_worth: true, opened_at: "2020-05-01", closed_at: null, masked_reference: "•••• 7704", latest_balance: "72500.00", available_balance: null, balance_date: "2026-07-01", balance_source: "MANUAL_ENTRY", reconciliation_status: "NOT_RECONCILED", freshness: "CURRENT" },
      { account_id: "acc_card", display_name: "Kreditkarte", account_type: "CREDIT_CARD", institution: "Kartenbank", currency: "EUR", status: "ACTIVE", include_in_cashflow: true, include_in_liquidity: false, include_in_net_worth: true, opened_at: "2023-06-01", closed_at: null, masked_reference: "•••• 9012", latest_balance: "-2480.00", available_balance: null, balance_date: "2026-05-31", balance_source: "IMPORT_SOURCE", reconciliation_status: "REVIEW_REQUIRED", freshness: "STALE" },
    ] }, "STALE"),
    GetAccount: envelope({ account: { account_id: String(payload.account_id ?? "acc_main"), display_name: payload.account_id === "acc_card" ? "Kreditkarte" : "Girokonto", account_type: payload.account_id === "acc_card" ? "CREDIT_CARD" : "CHECKING", institution: payload.account_id === "acc_card" ? "Kartenbank" : "Lokale Bank", currency: "EUR", status: "ACTIVE", include_in_cashflow: true, include_in_liquidity: payload.account_id !== "acc_card", include_in_net_worth: true, opened_at: "2022-03-01", closed_at: null, masked_reference: payload.account_id === "acc_card" ? "•••• 9012" : "•••• 4821", latest_balance: payload.account_id === "acc_card" ? "-2480.00" : "6420.00", available_balance: payload.account_id === "acc_card" ? null : "6180.00", balance_date: payload.account_id === "acc_card" ? "2026-05-31" : "2026-07-20", balance_source: "IMPORT_SOURCE", reconciliation_status: payload.account_id === "acc_card" ? "REVIEW_REQUIRED" : "MATCHED", freshness: payload.account_id === "acc_card" ? "STALE" : "CURRENT" }, balance_history: payload.account_id === "acc_card" ? [{ snapshot_id: "bal_card", balance_date: "2026-05-31", booked_balance: "-2480.00", currency: "EUR", source: "IMPORT_SOURCE" }] : [{ snapshot_id: "bal_02", balance_date: "2026-07-20", booked_balance: "6420.00", currency: "EUR", source: "IMPORT_SOURCE" }, { snapshot_id: "bal_01", balance_date: "2026-07-01", booked_balance: "5200.00", currency: "EUR", source: "RECONCILED" }], reconciliation: payload.account_id === "acc_card" ? { status: "REVIEW_REQUIRED", calculated_balance: "-2437.20", reported_balance: "-2480.00", balance_difference: "-42.80" } : { status: "MATCHED", calculated_balance: "6420.00", reported_balance: "6420.00", balance_difference: "0.00" } }),
    GetAccountBalanceHistory: envelope({ account_id: String(payload.account_id ?? "acc_main"), snapshots: [{ snapshot_id: "bal_02", balance_date: "2026-07-20", booked_balance: "6420.00", currency: "EUR", source: "IMPORT_SOURCE" }] }),
    GetBalanceReconciliation: envelope({ account_id: String(payload.account_id ?? "acc_main"), status: "MATCHED", calculated_balance: "6420.00", reported_balance: "6420.00", balance_difference: "0.00" }),
    GetAvailablePeriods: envelope({
      earliest_date: "2024-11-01",
      latest_date: "2026-07-25",
      available_months: ["2026-05", "2026-06", "2026-07"],
      available_years: [2024, 2025, 2026],
      max_custom_range_days: 1096,
      supported_modes: ["MONTH", "YEAR", "CUSTOM_RANGE"],
      reserved_modes: ["QUARTER", "ALL_TIME"],
    }),
    GetMonthlyWorkspaceStatus: envelope({
      as_of: "2026-10-24", current_month: "2026-10", earliest_month: "2024-11",
      latest_data_month: "2026-07", latest_complete_month: "2026-06", unscoped_review_count: 0,
      months: [
        { month: "2024-11", status: "COMPLETE", import_status: "COMPLETE", expected_account_count: 1, completed_account_count: 1, expected_account_ids: ["acc_main"], completed_account_ids: ["acc_main"], open_review_count: 0, review_counts: { CATEGORY: 0, AI_SUGGESTION: 0, BALANCE: 0, IMPORT: 0, RELATION: 0, FORMAT_CHANGE: 0 }, primary_action: null },
        { month: "2025-01", status: "COMPLETE", import_status: "COMPLETE", expected_account_count: 1, completed_account_count: 1, expected_account_ids: ["acc_main"], completed_account_ids: ["acc_main"], open_review_count: 0, review_counts: { CATEGORY: 0, AI_SUGGESTION: 0, BALANCE: 0, IMPORT: 0, RELATION: 0, FORMAT_CHANGE: 0 }, primary_action: null },
        { month: "2026-05", status: "COMPLETE", import_status: "COMPLETE", expected_account_count: 2, completed_account_count: 2, expected_account_ids: ["acc_main", "acc_card"], completed_account_ids: ["acc_main", "acc_card"], open_review_count: 0, review_counts: { CATEGORY: 0, AI_SUGGESTION: 0, BALANCE: 0, IMPORT: 0, RELATION: 0, FORMAT_CHANGE: 0 }, primary_action: null },
        { month: "2026-06", status: "COMPLETE", import_status: "COMPLETE", expected_account_count: 2, completed_account_count: 2, expected_account_ids: ["acc_main", "acc_card"], completed_account_ids: ["acc_main", "acc_card"], open_review_count: 0, review_counts: { CATEGORY: 0, AI_SUGGESTION: 0, BALANCE: 0, IMPORT: 0, RELATION: 0, FORMAT_CHANGE: 0 }, primary_action: null },
        { month: "2026-07", status: "REVIEW", import_status: "COMPLETE", expected_account_count: 2, completed_account_count: 2, expected_account_ids: ["acc_main", "acc_card"], completed_account_ids: ["acc_main", "acc_card"], open_review_count: 6, review_counts: { CATEGORY: 1, AI_SUGGESTION: 1, BALANCE: 1, IMPORT: 1, RELATION: 1, FORMAT_CHANGE: 1 }, primary_action: { page: "imports", view: "detail", entity_id: "export_july" } },
        { month: "2026-08", status: "MISSING", import_status: "MISSING", expected_account_count: 2, completed_account_count: 0, expected_account_ids: ["acc_main", "acc_card"], completed_account_ids: [], open_review_count: 0, review_counts: { CATEGORY: 0, AI_SUGGESTION: 0, BALANCE: 0, IMPORT: 0, RELATION: 0, FORMAT_CHANGE: 0 }, primary_action: { page: "imports", view: "month", entity_id: "2026-08" } },
        { month: "2026-09", status: "MISSING", import_status: "MISSING", expected_account_count: 2, completed_account_count: 0, expected_account_ids: ["acc_main", "acc_card"], completed_account_ids: [], open_review_count: 0, review_counts: { CATEGORY: 0, AI_SUGGESTION: 0, BALANCE: 0, IMPORT: 0, RELATION: 0, FORMAT_CHANGE: 0 }, primary_action: { page: "imports", view: "month", entity_id: "2026-09" } },
        { month: "2026-10", status: "MISSING", import_status: "MISSING", expected_account_count: 2, completed_account_count: 0, expected_account_ids: ["acc_main", "acc_card"], completed_account_ids: [], open_review_count: 0, review_counts: { CATEGORY: 0, AI_SUGGESTION: 0, BALANCE: 0, IMPORT: 0, RELATION: 0, FORMAT_CHANGE: 0 }, primary_action: { page: "imports", view: "month", entity_id: "2026-10" } }
      ],
    }),
    ListAccountOverviews: envelope({
      period: MOCK_PERIOD,
      accounts: [
        { account_id: "acc_main", display_name: "Girokonto", account_type: "CHECKING", institution: "Lokale Bank", currency: "EUR", status: "ACTIVE", reported_balance: "6420.00", reported_balance_date: "2026-07-20", calculated_balance: "6420.00", calculated_balance_date: "2026-07-20", balance_difference: "0.00", reconciliation_status: "MATCHED", period_income: "4320.00", period_expenses: "2598.40", period_net_cashflow: "1721.60", last_import_month: "2026-07", last_import_status: "IMPORTED", open_review_count: 4, data_freshness: "CURRENT", position_count: null, acquisition_value: null, open_investment_funding_relations: 0, overview_status: "MATCHED" },
        { account_id: "acc_savings", display_name: "Rücklage", account_type: "SAVINGS", institution: "Lokale Bank", currency: "EUR", status: "ACTIVE", reported_balance: "12000.00", reported_balance_date: "2026-07-18", calculated_balance: null, calculated_balance_date: null, balance_difference: null, reconciliation_status: "NOT_RECONCILED", period_income: "0.00", period_expenses: "0.00", period_net_cashflow: "0.00", last_import_month: null, last_import_status: null, open_review_count: 0, data_freshness: "CURRENT", position_count: null, acquisition_value: null, open_investment_funding_relations: 0, overview_status: "REVIEW_REQUIRED" },
        { account_id: "acc_depot", display_name: "Wertpapierdepot", account_type: "BROKERAGE", institution: "Direktbank", currency: "EUR", status: "ACTIVE", reported_balance: "72500.00", reported_balance_date: "2026-07-01", calculated_balance: "72500.00", calculated_balance_date: "2026-07-01", balance_difference: "0.00", reconciliation_status: "MATCHED", position_reconciliation_status: "MATCHED", period_income: "0.00", period_expenses: "0.00", period_net_cashflow: "0.00", last_import_month: "2026-07", last_import_status: "IMPORTED", open_review_count: 0, data_freshness: "CURRENT", position_count: 2, acquisition_value: "68000.00", open_investment_funding_relations: 0, overview_status: "MATCHED" },
        { account_id: "acc_card", display_name: "Kreditkarte", account_type: "CREDIT_CARD", institution: "Kartenbank", currency: "EUR", status: "ACTIVE", reported_balance: "-2480.00", reported_balance_date: "2026-05-31", calculated_balance: "-2437.20", calculated_balance_date: "2026-05-31", balance_difference: "-42.80", reconciliation_status: "REVIEW_REQUIRED", period_income: "0.00", period_expenses: "0.00", period_net_cashflow: "0.00", last_import_month: "2026-05", last_import_status: "IMPORTED", open_review_count: 1, data_freshness: "STALE", position_count: null, acquisition_value: null, open_investment_funding_relations: 0, overview_status: "STALE" },
      ],
    }, "STALE"),
    GetAccountDetail: envelope({
      account: { account_id: String(payload.account_id ?? "acc_main"), display_name: "Girokonto", account_type: "CHECKING", institution: "Lokale Bank", currency: "EUR", status: "ACTIVE", reported_balance: "6420.00", reported_balance_date: "2026-07-20", calculated_balance: "6420.00", calculated_balance_date: "2026-07-20", balance_difference: "0.00", reconciliation_status: "MATCHED", period_income: "4320.00", period_expenses: "2598.40", period_net_cashflow: "1721.60", last_import_month: "2026-07", last_import_status: "IMPORTED", open_review_count: 0, data_freshness: "CURRENT", position_count: null, acquisition_value: null, open_investment_funding_relations: 0, overview_status: "MATCHED" },
      overview_status: "MATCHED",
      period: MOCK_PERIOD,
      period_summary: { account_id: String(payload.account_id ?? "acc_main"), period: MOCK_PERIOD, period_income: "4320.00", period_expenses: "2598.40", period_net_cashflow: "1721.60", transaction_count: 5, balance_point_count: 2 },
      balance_history: [
        { balance_type: "OPENING", balance_date: "2026-06-30", reported_value: "5200.00", calculated_value: "5200.00", currency: "EUR", source: "MANUAL_ENTRY", confirmation_status: "CONFIRMED", correction_status: "AS_SUGGESTED", adjustment_reason: null, carry_forward_source_reconciliation_id: "balrec_prev", carry_forward_source_period_end: "2026-06-30", carry_forward_source_reported_balance: "5200.00", sequence_number: 810 },
        { balance_type: "CLOSING", balance_date: "2026-07-20", reported_value: "6420.00", calculated_value: null, currency: "EUR", source: "IMPORT_SOURCE", confirmation_status: "CONFIRMED", correction_status: "MANUAL", adjustment_reason: null, carry_forward_source_reconciliation_id: null, sequence_number: 891 },
        { balance_type: "CALCULATED", balance_date: "2026-07-20", reported_value: "6420.00", calculated_value: "6420.00", currency: "EUR", source: "RECONCILED", confirmation_status: "CONFIRMED", correction_status: "MATCHED", adjustment_reason: null, carry_forward_source_reconciliation_id: null, sequence_number: 892 },
      ],
      reconciliation: { status: "MATCHED", calculated_balance: "6420.00", reported_balance: "6420.00", balance_difference: "0.00" },
      open_review_count: 4,
      open_reviews: [],
    }),
    GetOpeningBalanceSuggestion: envelope({
      eligible: true,
      status: "AVAILABLE",
      reason_code: "ELIGIBLE",
      period_start: "2026-06-01",
      period_end: "2026-06-30",
      suggested_value: "5200.00",
      value: "5200.00",
      currency: "EUR",
      source: "REPORTED_PRIOR_CLOSING_BALANCE",
      source_period: "2026-06",
      source_account_id: String(payload.account_id ?? "acc_main"),
      source_projection_sequence: 809,
      source_reconciliation_id: "balrec_prev",
      calculation: {
        opening_balance: "4100.00",
        balance_relevant_movements: "1100.00",
        calculated_closing_balance: "5200.00",
        relevant_transaction_count: 18,
      },
    }),
    GetAccountPeriodSummary: envelope({ account_id: String(payload.account_id ?? "acc_main"), period: MOCK_PERIOD, period_income: "4320.00", period_expenses: "2598.40", period_net_cashflow: "1721.60", transaction_count: 5, balance_point_count: 2 }),
    ListAccountTransactions: envelope({
      account_id: String(payload.account_id ?? "acc_main"),
      period: MOCK_PERIOD,
      transactions: [
        { transaction_id: "txn_104", account_id: String(payload.account_id ?? "acc_main"), booking_date: "2026-07-18", amount: "-83.42", currency: "EUR", direction: "DEBIT", counterparty: "Markthalle Süd", normalized_description: "Lebensmittel", category_code: "FOOD_GROCERIES", duplicate_status: "NONE", transfer_status: "NONE", refund_status: "NONE", export_id: "export_july" },
        { transaction_id: "txn_100", account_id: String(payload.account_id ?? "acc_main"), booking_date: "2026-07-01", amount: "4000.00", currency: "EUR", direction: "CREDIT", counterparty: "Beispiel GmbH", normalized_description: "Gehalt", category_code: "INCOME_SALARY", duplicate_status: "NONE", transfer_status: "NONE", refund_status: "NONE", export_id: "export_july" },
      ],
    }),
    ListAccountReconciliations: envelope({
      account_id: String(payload.account_id ?? "acc_main"),
      reconciliations: [
        { reconciliation_id: "import_balance_01", account_id: String(payload.account_id ?? "acc_main"), report_month: "2026-07", period_start: "2026-07-01", period_end: "2026-07-31", opening_balance: "5200.00", relevant_transaction_count: 12, calculated_closing_balance: "6420.00", reported_closing_balance: "6420.00", balance_difference: "0.00", status: "MATCHED", raw_status: "MATCHED", explanation: null, export_id: "export_july" },
        { reconciliation_id: "import_balance_00", account_id: String(payload.account_id ?? "acc_main"), report_month: "2026-06", period_start: "2026-06-01", period_end: "2026-06-30", opening_balance: "4980.00", relevant_transaction_count: 9, calculated_closing_balance: "5245.00", reported_closing_balance: "5200.00", balance_difference: "-45.00", status: "REVIEW_REQUIRED", raw_status: "DIFFERENCE", explanation: null, export_id: "export_june" },
      ],
    }),
    ListAccountImports: envelope({
      account_id: String(payload.account_id ?? "acc_main"),
      imports: [
        { export_id: "export_july", section_id: "section_checking_july", section_type: "CHECKING", bank_identifier: "BANK_A", report_month: "2026-07", period_start: "2026-07-01", period_end: "2026-07-31", import_status: "IMPORTED", record_count: 12, parser_version: "GermanMultiAccountCsvV1@1.0.1", profile_version: "1.0.0", content_hash: "a421…9bf0", imported_at: "2026-07-20T10:24:00Z" },
        { export_id: "export_june", section_id: "section_checking_june", section_type: "CHECKING", bank_identifier: "BANK_A", report_month: "2026-06", period_start: "2026-06-01", period_end: "2026-06-30", import_status: "IMPORTED", record_count: 9, parser_version: "GermanMultiAccountCsvV1@1.0.1", profile_version: "1.0.0", content_hash: "c038…7a12", imported_at: "2026-06-20T09:05:00Z" },
      ],
    }),
    ListAccountPositions: envelope({
      account_id: String(payload.account_id ?? "acc_depot"),
      positions: [
        { position_id: "position_01", account_id: String(payload.account_id ?? "acc_depot"), security_identifier_type: "WKN", security_identifier: "ABC123", security_name: "Synthetischer Fonds", opening_quantity: "8.00000000", purchased_quantity: "2.00000000", sold_quantity: "0.00000000", closing_quantity: "10.00000000", reported_closing_quantity: "10.00000000", position_difference: "0.00000000", market_value: "45000.00", acquisition_value: "42000.00", currency: "EUR" },
        { position_id: "position_02", account_id: String(payload.account_id ?? "acc_depot"), security_identifier_type: "ISIN", security_identifier: "DE0001234567", security_name: "Beispiel-ETF", opening_quantity: "50.00000000", purchased_quantity: "0.00000000", sold_quantity: "5.00000000", closing_quantity: "45.00000000", reported_closing_quantity: "45.00000000", position_difference: "0.00000000", market_value: "27500.00", acquisition_value: "26000.00", currency: "EUR" },
      ],
    }),
    GetAccountPositionHistory: envelope({
      account_id: String(payload.account_id ?? "acc_depot"),
      period: MOCK_PERIOD,
      transactions: [
        { transaction_id: "sec_txn_01", account_id: String(payload.account_id ?? "acc_depot"), booking_date: "2026-07-05", security_identifier: "ABC123", security_name: "Synthetischer Fonds", transaction_type: "INVESTMENT_PURCHASE", quantity: "2.00000000", price_currency: "EUR" },
      ],
    }),
    GetAccountAuditTrail: envelope({
      account_id: String(payload.account_id ?? "acc_main"),
      period: null,
      audit_history: [
        { sequence_number: 891, event_id: "evt_891", event_type: "ImportedPeriodBalanceReconciled", occurred_at: "2026-07-20T10:24:00Z", aggregate_type: "ImportedPeriodBalance", aggregate_id: "import_balance_01", account_id: String(payload.account_id ?? "acc_main"), related_import_id: "export_july", related_balance_id: "import_balance_01", payload: { status: "MATCHED" } },
        { sequence_number: 812, event_id: "evt_812", event_type: "OpeningBalanceCarryForwardAdjusted", occurred_at: "2026-06-30T21:10:00Z", aggregate_type: "OpeningBalance", aggregate_id: "openingbalance_acc_main", account_id: String(payload.account_id ?? "acc_main"), related_import_id: null, related_balance_id: "openingbalance_acc_main", payload: { reason: "Ausstehende Korrekturbuchung", previous_value: "5245.24", value: "5200.00" } },
      ],
    }),
    GetLiquidityOverview: envelope({ valuation_currency: "EUR", as_of: "2026-07-20", liquid_funds: "18420.00", accounts: [], stale_account_ids: [], currency_conflicts: [] }),
    GetNetWorthOverview: envelope({ valuation_currency: "EUR", as_of: "2026-07-20", liquid_funds: "18420.00", savings: "12000.00", investments: "72500.00", other_assets: "0.00", total_assets: "90920.00", liabilities: "4500.00", net_worth: "86420.00", investable_assets: "84500.00", currency_conflicts: [], source_snapshot_ids: ["bal_01", "bal_02", "bal_03", "bal_04"] }),
    GetNetWorthHistory: envelope({ history: [{ as_of: "2026-05-31", net_worth: "82100.00" }, { as_of: "2026-06-30", net_worth: "84280.00" }, { as_of: "2026-07-20", net_worth: "86420.00" }] }),
    GetLiabilityOverview: envelope({ valuation_currency: "EUR", total_liabilities: "4500.00", liabilities: [{ item_id: "acc_card", display_name: "Kreditkarte", item_type: "CREDIT_CARD", amount: "2480.00", currency: "EUR", valuation_date: "2026-05-31" }, { item_id: "lia_loan", display_name: "Privatkredit", item_type: "LOAN", amount: "2020.00", currency: "EUR", valuation_date: "2026-07-20" }], currency_conflicts: [] }),
    GetAssetAllocation: envelope({ valuation_currency: "EUR", total_assets: "90920.00", allocation: { LIQUIDITY: "18420.00", INVESTMENTS: "72500.00", OTHER_ASSETS: "0.00" }, currency_conflicts: [] }),
    GetProjectedMonthEndBalance: envelope({ month, status: "READY", latest_confirmed_liquid_balance: "18420.00", realized_cashflow_since_snapshots: "0.00", remaining_expected_income: "320.00", remaining_expected_expenses: "603.40", projected_month_end_balance: "18136.60", snapshot_dates: ["2026-07-18", "2026-07-20"], source_event_sequence: 892 }),
    ListAccountReviews: envelope({ reviews: [
      { review_type: "BALANCE_DIFFERENCE", account_id: "acc_card", display_name: "Kreditkarte", reconciliation: { balance_difference: "-42.80", currency: "EUR" } },
      { review_type: "STALE_BALANCE", account_id: "acc_card", display_name: "Kreditkarte", balance_date: "2026-05-31" },
      { review_type: "OPENING_BALANCE_MISSING", account_id: "acc_cash", display_name: "Bargeld" },
    ] }),
    ListTransactions: envelope({
      transactions: [
        { transaction_id: "txn_104", account_id: "acc_main", export_id: "export_july", booking_date: "2026-07-18", amount: "-83.42", currency: "EUR", counterparty: "Markthalle Süd", description: "Lebensmittel", category_code: "FOOD_GROCERIES", duplicate_status: "NONE", transfer_status: "NONE", refund_status: "NONE", cashflow_relevant: true },
        { transaction_id: "txn_103", account_id: "acc_main", export_id: "export_july", booking_date: "2026-07-16", amount: "-49.00", currency: "EUR", counterparty: "Stadtwerke Mobil", description: "Monatskarte", category_code: "MOBILITY_PUBLIC_TRANSPORT", duplicate_status: "NONE", transfer_status: "NONE", refund_status: "NONE", cashflow_relevant: true },
        { transaction_id: "txn_102", account_id: "acc_main", export_id: "export_july", booking_date: "2026-07-15", amount: "320.00", currency: "EUR", counterparty: "Nebentätigkeit", description: "Honorar", category_code: "INCOME_OTHER", duplicate_status: "NONE", transfer_status: "NONE", refund_status: "NONE", cashflow_relevant: true },
        { transaction_id: "txn_101", account_id: "acc_card", export_id: "export_july", booking_date: "2026-07-03", amount: "-14.99", currency: "EUR", counterparty: "Stream AG", description: "Abo Juli", category_code: "SUBSCRIPTIONS", duplicate_status: "NONE", transfer_status: "NONE", refund_status: "NONE", cashflow_relevant: true },
        { transaction_id: "txn_100", account_id: "acc_main", export_id: "export_july", booking_date: "2026-07-01", amount: "4000.00", currency: "EUR", counterparty: "Beispiel GmbH", description: "Gehalt", category_code: "INCOME_SALARY", duplicate_status: "NONE", transfer_status: "NONE", refund_status: "NONE", cashflow_relevant: true },
      ],
    }),
    GetTransactionDetails: envelope({
      transaction_id: String(payload.transaction_id ?? ""),
      booking_date: "2026-07-18",
      amount: "-83.42",
      currency: "EUR",
      counterparty: "Markthalle Süd",
      description: "Lebensmittel",
      category_code: "FOOD_GROCERIES",
      classification: { event_type: "TransactionClassificationConfirmed" },
      reconciliation: { duplicate_status: "NONE", transfer_status: "NONE", refund_status: "NONE", cashflow_relevant: true },
      event_history: [
        { sequence_number: 820, event_type: "TransactionNormalized", occurred_at: "2026-07-18T10:24:01Z" },
        { sequence_number: 828, event_type: "TransactionClassificationConfirmed", occurred_at: "2026-07-18T10:26:14Z" },
      ],
    }),
    GetCategoryBreakdown: envelope({
      period: month,
      categories: {
        HOUSING_RENT: { category_code: "HOUSING_RENT", gross_expense: "1180.00", refund_amount: "0", effective_expense: "1180.00", transaction_count: 1 },
        FOOD_GROCERIES: { category_code: "FOOD_GROCERIES", gross_expense: "412.80", refund_amount: "0", effective_expense: "412.80", transaction_count: 8 },
        MOBILITY_PUBLIC_TRANSPORT: { category_code: "MOBILITY_PUBLIC_TRANSPORT", gross_expense: "49.00", refund_amount: "0", effective_expense: "49.00", transaction_count: 1 },
        SUBSCRIPTIONS: { category_code: "SUBSCRIPTIONS", gross_expense: "47.96", refund_amount: "0", effective_expense: "47.96", transaction_count: 3 },
        UNCLASSIFIED: { category_code: "UNCLASSIFIED", gross_expense: "27.40", refund_amount: "0", effective_expense: "27.40", transaction_count: 2 },
      },
    }),
    ListCategories: envelope({
      categories: [
        "INCOME_SALARY", "INCOME_OTHER", "HOUSING_RENT", "HOUSING_UTILITIES",
        "FOOD_GROCERIES", "FOOD_RESTAURANTS", "MOBILITY_PUBLIC_TRANSPORT",
        "MOBILITY_FUEL", "HEALTH", "INSURANCE", "LEISURE", "SUBSCRIPTIONS",
        "EDUCATION", "FEES", "TAXES", "OTHER_EXPENSE", "UNCLASSIFIED",
      ].map((category_code) => ({
        category_code,
        display_name: category_code === "FOOD_GROCERIES" ? "Lebensmittel" : category_code === "UNCLASSIFIED" ? "Nicht kategorisiert" : category_code.toLowerCase().replaceAll("_", " ").replace(/(^|\s)\S/g, (value) => value.toUpperCase()),
        category_type: category_code.startsWith("INCOME_") ? "INCOME" : "EXPENSE",
        status: "ACTIVE", system_category: true, parent_category_code: null,
        color: null, icon: null, legacy: false,
      })),
    }),
    GetCategorySuggestionReviewSummary: envelope({ unclassified_count: 2, pending_count: 2, confirmed_today_count: 1, corrected_count: 1, stale_count: 0, automatic_acceptance: false }),
    GetLocalSuggestionRun: envelope(null),
    ListLocalAIJobs: envelope({ jobs: [] }),
    GetTemporalCategoryEvaluation: envelope({ status: "NO_COMPLETED_RUN" }),
    GetProviderMemoryReport: envelope({
      periods: [], aliases: 0, conflicting_families: 0, hit_rate: null, conflict_rate: null,
      llm_avoidance_rate: null, sources: Object.fromEntries(["MEMORY", "LLM"].map((source) => [source, {
        attempts: 0, suggestions: 0, verified: 0, rejected: 0, accuracy: null, correction_rate: null, mean_duration_ms: null,
      }])),
    }),
    PreviewLocalSuggestionRun: envelope({ transaction_count: 0, category_count: 0, merchant_count: 0 }),
    ListPendingMerchantNameSuggestions: envelope({ suggestions: [] }, "EMPTY"),
    ListPendingCategorySuggestions: payload.period === "2026-07" ? envelope({ suggestions: [
      { suggestion_id: "csg_11111111111111111111111111111111", transaction_id: "txn_108", category_code: "FOOD_RESTAURANTS", status: "PENDING", raw_confidence: 0.982, confidence_kind: "MODEL_SELF_REPORTED_CONFIDENCE", alternatives: [{ category_code: "FOOD_GROCERIES", confidence: 0.012 }, { category_code: "OTHER_EXPENSE", confidence: 0.006 }], reason_codes: ["MERCHANT_SEMANTICS", "DESCRIPTION_SEMANTICS"], model_id: "finance-assistant-small", model_version: "1.0.0", merchant: "Café Morgen", description: "Kartenzahlung", amount: "-11.80", currency: "EUR", historical_accuracy: null },
    ] }) : payload.period ? envelope({ suggestions: [] }, "EMPTY") : envelope({ suggestions: [
      { suggestion_id: "csg_11111111111111111111111111111111", transaction_id: "txn_108", category_code: "FOOD_RESTAURANTS", status: "PENDING", raw_confidence: 0.982, confidence_kind: "MODEL_SELF_REPORTED_CONFIDENCE", alternatives: [{ category_code: "FOOD_GROCERIES", confidence: 0.012 }, { category_code: "OTHER_EXPENSE", confidence: 0.006 }], reason_codes: ["MERCHANT_SEMANTICS", "DESCRIPTION_SEMANTICS"], model_id: "finance-assistant-small", model_version: "1.0.0", merchant: "Café Morgen", description: "Kartenzahlung", amount: "-11.80", currency: "EUR", historical_accuracy: null },
      { suggestion_id: "csg_22222222222222222222222222222222", transaction_id: "txn_109", category_code: "SUBSCRIPTIONS", status: "PENDING", raw_confidence: 0.913, confidence_kind: "MODEL_SELF_REPORTED_CONFIDENCE", alternatives: [{ category_code: "LEISURE", confidence: 0.061 }, { category_code: "OTHER_EXPENSE", confidence: 0.026 }], reason_codes: ["KNOWN_SERVICE_TYPE", "RECURRING_PATTERN"], model_id: "finance-assistant-small", model_version: "1.0.0", merchant: "Digital Services", description: "Monatlicher Dienst", amount: "-8.99", currency: "EUR", historical_accuracy: null },
    ] }),
    GetCategorySuggestion: envelope(null, "EMPTY"),
    GetTransactionCategorySuggestion: envelope(null, "EMPTY"),
    ListClassificationRules: envelope({ rules: [
      { rule_id: "rule_rewe", field: "counterparty", operator: "EQUALS", value: "REWE", category_code: "FOOD_GROCERIES", priority: 250, source: "USER_FROM_AI_SUGGESTION", suggestion_id: "csg_11111111111111111111111111111111" },
    ] }),
    ListClassificationReviews: envelope({ reviews: [
      { transaction_id: "txn_108", counterparty: "Café Morgen", amount: "-11.80", proposed_category: "FOOD_RESTAURANTS", confidence: "MEDIUM" },
      { transaction_id: "txn_109", counterparty: "Digital Services", amount: "-8.99", proposed_category: "SUBSCRIPTIONS", confidence: "LOW" },
    ] }),
    ListReconciliationReviews: envelope({ type: payload.type ?? "duplicates", reviews: [
      { relation_id: `rel_${String(payload.type ?? "duplicate")}_01`, title: "Mögliche Übereinstimmung", detail: "Betrag und Buchungsdatum liegen innerhalb der Policy-Toleranz.", confidence: "MEDIUM" },
    ] }),
    ListRecurringPatterns: envelope({ patterns: [
      { pattern_id: "pat_rent", merchant_key: "wohnraum eg", frequency: "MONTHLY", expected_amount: "1180.00", category_code: "HOUSING_RENT", account_id: "Giro", direction: "EXPENSE", amount_tolerance: "15.00", next_expected_date: "2026-08-01", expected_day_from: 1, expected_day_to: 3, status: "CONFIRMED", confidence: "HIGH", policy_version: "recurrence-v1" },
      { pattern_id: "pat_salary", merchant_key: "beispiel gmbh", frequency: "MONTHLY", expected_amount: "4000.00", category_code: "INCOME_SALARY", account_id: "Giro", direction: "INCOME", amount_tolerance: "50.00", next_expected_date: "2026-08-01", expected_day_from: 28, expected_day_to: 2, status: "CONFIRMED", confidence: "HIGH", policy_version: "recurrence-v1" },
      { pattern_id: "pat_stream", merchant_key: "stream ag", frequency: "MONTHLY", expected_amount: "14.99", category_code: "SUBSCRIPTIONS", account_id: "Giro", direction: "EXPENSE", amount_tolerance: "1.00", next_expected_date: "2026-08-03", expected_day_from: 2, expected_day_to: 5, status: "PROPOSED", confidence: "MEDIUM", policy_version: "recurrence-v1" },
    ] }),
    ListExpectedTransactions: envelope({ expected_transactions: [
      { expected_transaction_id: "exp_01", recurring_pattern_id: "pat_rent", merchant_key: "wohnraum eg", expected_date: "2026-08-01", expected_amount: "1180.00", amount_tolerance: "15.00", account_id: "Giro", category_code: "HOUSING_RENT", direction: "EXPENSE", status: "EXPECTED" },
      { expected_transaction_id: "exp_02", recurring_pattern_id: "pat_salary", merchant_key: "beispiel gmbh", expected_date: "2026-08-01", expected_amount: "4000.00", amount_tolerance: "50.00", account_id: "Giro", category_code: "INCOME_SALARY", direction: "INCOME", status: "MATCHED", matched_transaction_id: "txn_100", amount_deviation: "0", date_deviation: 0 },
      { expected_transaction_id: "exp_03", recurring_pattern_id: "pat_stream", merchant_key: "stream ag", expected_date: "2026-07-03", expected_amount: "14.99", amount_tolerance: "1.00", account_id: "Giro", category_code: "SUBSCRIPTIONS", direction: "EXPENSE", status: "MISSED" },
    ] }),
    GetForecast: envelope({ month, scenarios: {
      CONSERVATIVE: { forecast_id: "fc_31", scenario: "CONSERVATIVE", predicted_surplus: "1088.20", expected_income: "288.00", expected_fixed_expenses: "603.40", predicted_variable_expenses: "318.00", lower_bound: "1038.20", upper_bound: "1138.20", confidence: "MEDIUM", assumptions: ["Bestätigte aktive Muster", "Variable Ausgaben + 15 %"], source_event_sequence: 892, forecast_policy_version: "forecast-v1", status: "ACTIVE" },
      BASE: { forecast_id: "fc_32", scenario: "BASE", predicted_surplus: "1438.20", expected_income: "320.00", expected_fixed_expenses: "603.40", predicted_variable_expenses: "0.00", lower_bound: "1428.20", upper_bound: "1448.20", confidence: "MEDIUM", assumptions: ["Bestätigte aktive Muster", "Median historischer variabler Ausgaben"], source_event_sequence: 892, forecast_policy_version: "forecast-v1", status: "ACTIVE" },
      OPTIMISTIC: { forecast_id: "fc_33", scenario: "OPTIMISTIC", predicted_surplus: "1608.20", expected_income: "352.00", expected_fixed_expenses: "603.40", predicted_variable_expenses: "-138.00", lower_bound: "1598.20", upper_bound: "1618.20", confidence: "LOW", assumptions: ["Bestätigte aktive Muster", "Variable Ausgaben − 15 %"], source_event_sequence: 892, forecast_policy_version: "forecast-v1", status: "ACTIVE" },
    } }),
    ListForecastVersions: envelope({ month, versions: [
      { sequence_number: 892, event_type: "ForecastCreated", occurred_at: "2026-07-20T09:42:00Z", payload: { forecast_id: "fc_32", scenario: "BASE", predicted_surplus: "1438.20", status: "ACTIVE" } },
      { sequence_number: 861, event_type: "ForecastSuperseded", occurred_at: "2026-07-16T08:10:00Z", payload: { forecast_id: "fc_21", scenario: "BASE", predicted_surplus: "1284.00", status: "SUPERSEDED" } },
      { sequence_number: 804, event_type: "ForecastEvaluated", occurred_at: "2026-07-01T07:03:00Z", payload: { forecast_id: "fc_12", scenario: "BASE", predicted_surplus: "970.00", status: "EVALUATED" } },
    ] }),
    GetForecastEvaluation: envelope({ month, evaluations: [{
      forecast_id: "fc_12", actual_income: "3200.00", actual_expenses: "2350.00", actual_surplus: "850.00", absolute_error: "120.00", percentage_error: "14.12", expected_transactions_matched: 8, expected_transactions_missed: 1, unexpected_transactions: 2,
      component_accuracy: { recurring_income_matched: "3200.00", recurring_expenses_matched: "1490.00", predicted_variable_expenses: "780.00", actual_variable_expenses: "860.00", surplus_absolute_error: "120.00" },
    }] }),
    ListImportBatches: envelope({ imports: [
      { import_id: "imp_20260718", created_at: "2026-07-18T10:24:00Z", parser_version: "generic-v1", status: "IMPORTED", content_hash: "a421…9bf0" },
      { import_id: "imp_20260702", created_at: "2026-07-02T08:03:00Z", parser_version: "generic-v1", status: "IMPORTED", content_hash: "c038…7a12" },
    ] }),
    ListBackups: envelope({ backups: [
      { archive_id: "bkp_a73e3e8f2e4b4f9d84cb140f0a84cf41", path: "/Lokale Daten/finance-backups/finance-20260720.finance-backup", size: 168422, created_at: "2026-07-20T21:42:00Z", event_store_sequence: 892, verification_status: "VALID" },
      { archive_id: "bkp_49fddff733e4499a8f6844f0f8fd705e", path: "/Lokale Daten/finance-backups/finance-20260713.finance-backup", size: 163984, created_at: "2026-07-13T08:15:00Z", event_store_sequence: 841, verification_status: "VALID" },
    ] }),
    GetStoreIntegrity: envelope({ status: "VALID", checked_at: "2026-07-20T21:42:03Z", store_schema_version: 2, event_count: 892, last_event_sequence: 892, import_file_count: 6, storage_encryption: "FERNET_AUTHENTICATED" }),
    GetKeyStatus: envelope({ database_key: { strategy: "KeychainKeyProvider", status: "AVAILABLE", fingerprint: "7f4a8bc2e19dd431" }, archive_key: { strategy: "KeychainKeyProvider", status: "AVAILABLE", fingerprint: "b9a0c14e383fed80", independent_from_store: true } }),
    GetMigrationStatus: envelope({ current_store_schema_version: 3, supported_store_schema_version: 3, status: "CURRENT", history: [{ migration_id: "store_v2_to_v3", from_version: 2, to_version: 3, applied_at: "2026-07-20T21:40:00Z", application_version: "0.9.0" }], downgrade_protection: "ENABLED" }),
    GetLocalModelStatus: envelope({ status: "DISABLED", available: false, runtime: "llama.cpp", runtime_details: { runtime_id: null, provider: "LLAMA_CPP", version: null, binary_sha256: null, capabilities: [], registered_at: null, source: null, integrity_status: "MISSING", error_code: "LOCAL_AI_RUNTIME_NOT_FOUND" }, model: null, trust_zone: "PRIVATE_LOCAL", processing_location: "LOCAL_DEVICE", network_egress: "DENY", network_ingress: "DENY", import_mapping: false, category_suggestions: false, automatic_classification: false, error_code: null }),
    GetCategoryShadowStatus: envelope({ enabled: false, mode: "SHADOW_ONLY", predictions: 0, evaluated: 0, pending_ground_truth: 0, max_concurrent_inferences: 1, classification_side_effects: "FORBIDDEN", local_model: { status: "DISABLED", available: false } }),
    PreviewCategoryEvaluationRun: envelope({ eligible_transaction_count: 0, processing_location: "LOCAL_DEVICE", network_egress: "DENY", max_concurrent_inferences: 1 }),
    GetCategoryEvaluationSummary: envelope({
      prediction_count: 0, evaluated_count: 0, pending_ground_truth_count: 0, correct_count: 0, incorrect_count: 0, overall_accuracy: null, overall_status: "INSUFFICIENT_DATA", coverage: 0, invalid_output_rate: 0, timeout_rate: 0,
      thresholds: { "0.90": { sample_count: 0, accuracy: null, status: "INSUFFICIENT_DATA" }, "0.95": { sample_count: 0, accuracy: null, status: "INSUFFICIENT_DATA" }, "0.97": { sample_count: 0, accuracy: null, status: "INSUFFICIENT_DATA" }, "0.99": { sample_count: 0, accuracy: null, status: "INSUFFICIENT_DATA" } },
      categories: [], confidence_kind: "MODEL_SELF_REPORTED_CONFIDENCE", minimum_sample: 30,
      calibration_groups: [{ model_id: "finance-assistant-small", model_version: "1.0.0", inference_policy_version: "2.0.0", retrieval_policy_version: "classification-memory-retrieval@1.0.0", taxonomy_version: "1.0.0", memory_mode: "WITH_CLASSIFICATION_MEMORY", historical: false, sample_count: 0, accuracy: null, precision: null, llm_calls: 0, user_correction_rate: null, status: "INSUFFICIENT_DATA" }],
      comparison: { accuracy_without_memory: null, accuracy_with_memory: null, precision_without_memory: null, precision_with_memory: null, llm_calls_without_memory: 0, llm_calls_with_memory: 0, user_correction_rate: null, user_correction_rate_without_memory: null, user_correction_rate_with_memory: null, memory_hit_rate: 0, memory_conflict_rate: 0, without_memory_sample_count: 0, with_memory_sample_count: 0 },
    }),
  };
  if (name === "GetReviewInbox" && (payload.review_type || payload.account_id)) {
    const base = responses.GetReviewInbox.data as {
      items: Array<{ review_type: string; severity: string; account_ids: string[] }>;
    };
    const items = base.items.filter((item) =>
      (!payload.review_type || item.review_type === payload.review_type)
      && (!payload.account_id || item.account_ids.includes(String(payload.account_id))),
    );
    const types = ["CATEGORY", "AI_SUGGESTION", "BALANCE", "IMPORT", "RELATION", "FORMAT_CHANGE"];
    return envelope({
      total_open: items.length,
      items_by_type: Object.fromEntries(types.map((type) => [type, items.filter((item) => item.review_type === type).length])),
      severity: Object.fromEntries(["ERROR", "WARNING", "INFO"].map((severity) => [severity, items.filter((item) => item.severity === severity).length])),
      items,
      next_cursor: null,
      has_more: false,
      page_size: 200,
      pagination_version: "1.0.0",
    });
  }
  return responses[name] ?? envelope(null, "EMPTY");
}
