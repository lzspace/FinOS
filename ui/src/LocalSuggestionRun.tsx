import { useEffect, useState } from "react";
import { financeBridge } from "./bridge";
import { useLocalAIJobs, type LocalAIJob } from "./LocalAIJobs";

type Preview = { transaction_count: number; category_count: number; merchant_count: number };

const runStatus: Record<LocalAIJob["status"], string> = {
  RUNNING: "Läuft",
  PAUSED: "Pausiert",
  COMPLETED: "Abgeschlossen",
  CANCELLED: "Abgebrochen",
  INTERRUPTED: "Unterbrochen",
};

export function LocalSuggestionRunPanel({ month, monthLabel, ready, onChanged }: {
  month: string;
  monthLabel: string;
  ready: boolean;
  onChanged: () => void;
}) {
  const controller = useLocalAIJobs();
  const run = controller.jobs.find((job) => job.kind === "SUGGESTIONS" && job.period === month);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const driving = !!run && controller.queue.includes(run.run_id);
  const busy = controller.busy.includes(month) || (!!run && controller.busy.includes(run.run_id));
  const status = run?.status;
  const open = status === "RUNNING" || status === "PAUSED" || status === "INTERRUPTED";
  const generated = (run?.category_generated ?? 0) + (run?.merchant_generated ?? 0);

  useEffect(() => {
    if (open) return;
    let active = true;
    setPreviewError("");
    void financeBridge.query<Preview>("PreviewLocalSuggestionRun", { period: month, refresh: true })
      .then(({ data }) => { if (active) setPreview(data); })
      .catch((problem: unknown) => { if (active) setPreviewError(message(problem)); });
    return () => { active = false; };
  }, [month, open, status]);

  useEffect(() => { if (generated > 0) onChanged(); }, [generated, onChanged]);
  return <section className="panel local-suggestion-run" aria-label="Lokaler Vorschlagslauf">
    <div>
      <h3>Vorschläge für {monthLabel}</h3>
      {preview && !open && <p>
        {preview.transaction_count} Buchungen geeignet · {preview.category_count} für Kategorien · {preview.merchant_count} für Anbieternamen
      </p>}
      {run && <div role="status">
        <p><strong>{run.status === "RUNNING" && !driving ? "Bereit zum Fortsetzen" : driving && controller.queue[0] !== run.run_id ? "Wartet" : runStatus[run.status]}</strong>
          {" · "}{run.processed} von {run.total} Prüfungen verarbeitet</p>
        <p>{run.category_generated} Kategorien · {run.merchant_generated} Anbieternamen · {run.failed} Fehler · {run.skipped} übersprungen</p>
      </div>}
      {run && open && <progress aria-label="Fortschritt der AI-Vorschläge" max={run.total} value={run.processed} />}
      {driving && <p>Der Lauf bleibt beim Wechsel zum Dashboard aktiv.</p>}
      {!ready && !driving && <p>Zum Erstellen und Fortsetzen muss das lokale Modell bereit sein.</p>}
      {(previewError || controller.error || (run && controller.jobErrors[run.run_id])) &&
        <p role="alert">{previewError || controller.error || (run && controller.jobErrors[run.run_id])}</p>}
      {controller.notice && <p role="status">{controller.notice}</p>}
    </div>
    <div className="section-actions">
      {open && run
        ? <>
          {driving
            ? <button className="secondary small" disabled={busy} onClick={() => void controller.control(run, "PAUSE")}>Pausieren</button>
            : <button className="primary small" disabled={busy || !ready} onClick={() => void controller.control(run, "RESUME")}>Fortsetzen</button>}
          <button className="secondary small" disabled={busy} onClick={() => void controller.control(run, "CANCEL")}>Lauf abbrechen</button>
        </>
        : <button className="primary small" disabled={busy || !ready || !preview?.transaction_count}
          onClick={() => void controller.start(month)}>Neue Vorschläge für {monthLabel} erstellen</button>}
    </div>
  </section>;
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "Der lokale Vorgang ist fehlgeschlagen.";
}

export type MerchantSuggestion = {
  suggestion_id: string;
  suggested_name: string;
  bank_counterparty: string;
  description: string;
  booking_date: string;
  source?: "MEMORY" | "LLM";
  memory_match?: "MISS" | "CONFLICT";
  model_id?: string;
  model_version?: string;
};

export function MerchantNameReview({ suggestion, onChanged }: {
  suggestion: MerchantSuggestion;
  onChanged: () => void;
}) {
  const [name, setName] = useState(suggestion.suggested_name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const corrected = name.trim() !== suggestion.suggested_name;

  async function decide(action: "CONFIRM" | "CORRECT" | "REJECT") {
    setBusy(true);
    setError("");
    try {
      await financeBridge.command("DecideMerchantNameSuggestion", {
        suggestion_id: suggestion.suggestion_id,
        action,
        ...(action === "CORRECT" ? { name: name.trim() } : {}),
      });
      onChanged();
    } catch (problem) {
      setError(message(problem));
    } finally {
      setBusy(false);
    }
  }

  return <article className="panel merchant-name-review">
    <div>
      <small>{suggestion.booking_date} · {suggestion.source === "MEMORY"
        ? "Provider Memory" : [suggestion.model_id, suggestion.model_version].filter(Boolean).join(" ")}</small>
      <p>Bank-Gegenpartei: <strong>{suggestion.bank_counterparty || "Nicht angegeben"}</strong></p>
      {suggestion.description && <p>Buchungstext: {suggestion.description}</p>}
      {suggestion.memory_match === "CONFLICT" && <p>Für diese Schreibweise gibt es widersprüchliche bestätigte Zuordnungen.</p>}
      <label>Anbietername<input value={name} maxLength={100} disabled={busy}
        onChange={(event) => setName(event.target.value)} /></label>
    </div>
    <div className="section-actions">
      <button className="primary small" disabled={busy || !name.trim()}
        onClick={() => void decide(corrected ? "CORRECT" : "CONFIRM")}>
        {corrected ? "Korrigierten Namen übernehmen" : "Namen bestätigen"}
      </button>
      <button className="secondary small" disabled={busy} onClick={() => void decide("REJECT")}>
        Namensvorschlag ablehnen
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
  </article>;
}
