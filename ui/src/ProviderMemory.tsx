import { useState } from "react";
import { financeBridge } from "./bridge";

type SourceMetrics = {
  attempts: number;
  suggestions: number;
  verified: number;
  rejected: number;
  accuracy: number | null;
  correction_rate: number | null;
  mean_duration_ms: number | null;
};

export type ProviderMemoryReport = {
  periods: string[];
  aliases: number;
  conflicting_families: number;
  hit_rate: number | null;
  conflict_rate: number | null;
  llm_avoidance_rate: number | null;
  sources: Record<"MEMORY" | "LLM", SourceMetrics>;
};

const ratio = (value: number | null) => value === null
  ? "–"
  : new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 1 }).format(value);

export function ProviderMemoryMetrics({ month, onMonth, monthLabel, data, error }: {
  month: string;
  onMonth: (value: string) => void;
  monthLabel: (value: string) => string;
  data?: ProviderMemoryReport;
  error?: string;
}) {
  const periods = [...new Set([month, ...(data?.periods ?? [])])].sort().reverse();
  return <article className="panel recovery-card category-evaluation-card provider-metrics">
    <header>
      <div><h3>Provider Memory</h3><p>Anbietererkennung nach Buchungsmonat</p></div>
      <label>Monat der Anbietererkennung<select value={month} onChange={(event) => onMonth(event.target.value)}>
        {periods.map((period) => <option key={period} value={period}>{monthLabel(period)}</option>)}
      </select></label>
    </header>
    {error && <p role="alert">{error}</p>}
    {data && <>
      <p>{data.aliases} gelernte Schreibweisen · {data.conflicting_families} widersprüchliche Anbietergruppen</p>
      <dl className="provider-rates">
        <div><dt>Memory-Trefferquote</dt><dd>{ratio(data.hit_rate)}</dd></div>
        <div><dt>Konfliktrate</dt><dd>{ratio(data.conflict_rate)}</dd></div>
        <div><dt>Eingesparte LLM-Aufrufe</dt><dd>{ratio(data.llm_avoidance_rate)}</dd></div>
      </dl>
      <div className="table-panel"><table>
        <thead><tr><th>Quelle</th><th>Versuche</th><th>Vorschläge</th><th>Mit Zielname geprüft</th><th>Abgelehnt</th><th>Übereinstimmung</th><th>Korrekturrate</th><th>Ø Dauer</th></tr></thead>
        <tbody>{(["MEMORY", "LLM"] as const).map((source) => {
          const row = data.sources[source];
          return <tr key={source}><th scope="row">{source === "MEMORY" ? "Provider Memory" : "Lokales Modell"}</th>
            <td>{row.attempts}</td><td>{row.suggestions}</td><td>{row.verified}</td><td>{row.rejected}</td>
            <td>{ratio(row.accuracy)}</td><td>{ratio(row.correction_rate)}</td>
            <td>{row.mean_duration_ms === null ? "–" : `${Math.round(row.mean_duration_ms)} ms`}</td>
          </tr>;
        })}</tbody>
      </table></div>
      <p>Übereinstimmung und Korrekturrate beziehen sich auf Vorschläge mit einem bestätigten oder korrigierten Zielnamen.</p>
    </>}
  </article>;
}

export function ConfirmedMerchantNameEditor({ transactionId, decisionId, name, onSaved }: {
  transactionId: string;
  decisionId: string;
  name: string;
  onSaved: (name: string) => void;
}) {
  const [draft, setDraft] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await financeBridge.command("CorrectConfirmedMerchantName", {
        transaction_id: transactionId, expected_decision_id: decisionId, name: draft.trim(),
      }) as { result: { name: string } };
      onSaved(response.result.name);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Der Anbietername konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  return <details className="merchant-name-editor">
    <summary>Anbietername ändern</summary>
    <label>Bestätigter Anbietername<input value={draft} maxLength={100} disabled={busy}
      onChange={(event) => setDraft(event.target.value)} /></label>
    <button className="primary small" disabled={busy || !draft.trim() || draft.trim() === name}
      onClick={() => void save()}>Anbietername speichern</button>
    {error && <p role="alert">{error}</p>}
  </details>;
}
