import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { financeBridge } from "./bridge";

export type LocalAIJob = {
  run_id: string;
  kind: "SUGGESTIONS" | "EVALUATION";
  period: string | null;
  status: "RUNNING" | "PAUSED" | "COMPLETED" | "CANCELLED" | "INTERRUPTED";
  total: number;
  processed: number;
  failed: number;
  skipped: number;
  category_generated: number;
  merchant_generated: number;
};
type Action = "PAUSE" | "RESUME" | "CANCEL" | "DISMISS" | "RETRY";

function useJobController() {
  const [jobs, setJobs] = useState<LocalAIJob[]>([]);
  const [queue, setQueue] = useState<string[]>([]);
  const [busy, setBusy] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [jobErrors, setJobErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const inFlight = useRef<Promise<void> | null>(null);
  const commands = useRef(new Set<string>());
  const activeJob = jobs.find((job) => job.run_id === queue[0]);

  const update = useCallback((job: LocalAIJob) => setJobs((current) =>
    [job, ...current.filter((item) => item.run_id !== job.run_id)]), []);
  const enqueue = useCallback((job: LocalAIJob) => {
    if (job.status === "RUNNING") setQueue((current) =>
      current.includes(job.run_id) ? current : [...current, job.run_id]);
  }, []);

  useEffect(() => {
    let mounted = true;
    void financeBridge.query<{ jobs: LocalAIJob[] }>("ListLocalAIJobs", { refresh: true })
      .then(({ data }) => {
        if (mounted) setJobs((current) => [
          ...current,
          ...(data.jobs ?? []).filter((job) => !current.some((item) => item.run_id === job.run_id)),
        ]);
      })
      .catch((problem: unknown) => { if (mounted) setError(message(problem)); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!activeJob || activeJob.status !== "RUNNING") return;
    let live = true;
    const timer = window.setTimeout(async () => {
      await inFlight.current;
      if (!live || commands.current.has(activeJob.run_id)) return;
      const request = (async () => {
        const jobId = activeJob.run_id;
        try {
          const { result: next } = await financeBridge.command("AdvanceLocalAIJob", {
            job_id: jobId, processed: activeJob.processed,
          }) as { result: LocalAIJob };
          update(next);
          setQueue((current) => current[0] !== jobId ? current : [
            ...current.slice(1), ...(next.status === "RUNNING" ? [jobId] : []),
          ]);
        } catch (problem) {
          setQueue((current) => current.filter((id) => id !== jobId));
          setJobErrors((current) => ({ ...current, [jobId]: message(problem) }));
        }
      })();
      inFlight.current = request;
      await request;
      if (inFlight.current === request) inFlight.current = null;
    }, 35);
    return () => { live = false; window.clearTimeout(timer); };
  }, [activeJob, update]);

  async function perform(key: string, action: () => Promise<void>) {
    if (commands.current.has(key)) return;
    commands.current.add(key);
    setBusy((current) => [...current, key]);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (problem) {
      setError(message(problem));
    } finally {
      commands.current.delete(key);
      setBusy((current) => current.filter((item) => item !== key));
    }
  }

  function start(period?: string, holdoutMonth?: string) {
    return perform(period ?? "evaluation", async () => {
      const command = period ? "StartLocalSuggestionRun" : "StartLocalAIEvaluationJob";
      const { result } = await financeBridge.command(command, period ? { period }
        : holdoutMonth ? { holdout_month: holdoutMonth } : {}) as {
        result: LocalAIJob | null;
      };
      if (!result) {
        setNotice("Für diesen Monat gibt es keine offenen Prüfungen.");
        return;
      }
      const job: LocalAIJob = period ? { ...result, period, kind: "SUGGESTIONS" } : result;
      update(job);
      enqueue(job);
    });
  }

  function control(job: LocalAIJob, action: Action) {
    return perform(job.run_id, async () => {
      if (action === "PAUSE" || action === "CANCEL") {
        setQueue((current) => current.filter((id) => id !== job.run_id));
        await inFlight.current;
      }
      const { result } = await financeBridge.command("ControlLocalAIJob", {
        job_id: job.run_id, action,
      }) as { result: { job: LocalAIJob | null; dismissed_id: string | null } };
      if (result.dismissed_id) {
        setJobs((current) => current.filter((item) => item.run_id !== result.dismissed_id));
      }
      if (result.job) {
        update(result.job);
        setJobErrors((current) => {
          const next = { ...current };
          delete next[job.run_id];
          return next;
        });
        if (action === "RESUME" || action === "RETRY") enqueue(result.job);
      } else if (action === "RETRY") {
        setNotice("Für diesen Lauf gibt es keine offenen Prüfungen mehr.");
      }
    });
  }

  return { jobs, queue, busy, error, jobErrors, notice, start, control };
}

const LocalAIJobsContext = createContext<ReturnType<typeof useJobController> | null>(null);

export function LocalAIJobsProvider({ children }: { children: ReactNode }) {
  const controller = useJobController();
  return <LocalAIJobsContext.Provider value={controller}>{children}</LocalAIJobsContext.Provider>;
}

export function useLocalAIJobs() {
  const controller = useContext(LocalAIJobsContext);
  if (!controller) throw new Error("Lokale KI-Jobsteuerung fehlt.");
  return controller;
}

export function DashboardAIJobs({ monthLabel, onOpenResults }: {
  monthLabel: (period: string) => string;
  onOpenResults: (job: LocalAIJob) => void;
}) {
  const { jobs, queue, busy, error, jobErrors, notice, control } = useLocalAIJobs();
  const active = queue.flatMap((id) => jobs.filter((job) => job.run_id === id));
  const interrupted = jobs.filter((job) => ["RUNNING", "PAUSED", "INTERRUPTED"].includes(job.status)
    && !queue.includes(job.run_id));
  const openJobs = [...active, ...interrupted];
  const history = jobs.filter((job) => job.status === "CANCELLED" || job.status === "COMPLETED");
  const [expanded, setExpanded] = useState(false);

  function row(job: LocalAIJob) {
    const title = job.kind === "SUGGESTIONS" && job.period ? `AI-Vorschläge · ${monthLabel(job.period)}`
      : job.period ? `Zeitgetrennte Kategorieprüfung · ${monthLabel(job.period)}` : "Historische Kategorie-Evaluation";
    const pending = busy.includes(job.run_id);
    const advancing = queue.includes(job.run_id);
    const failure = jobErrors[job.run_id];
    const failedAll = job.status === "COMPLETED" && job.failed > 0 && job.failed === job.processed;
    const [symbol, status, tone] = failure || failedAll ? ["!", "Fehlgeschlagen", "rejected"]
      : job.status === "COMPLETED" ? job.failed > 0 ? ["!", "Mit Fehlern abgeschlossen", "paused"]
        : ["✓", "Abgeschlossen", "confirmed"]
        : job.status === "CANCELLED" ? ["×", "Abgebrochen", "rejected"]
          : advancing ? queue[0] === job.run_id ? ["▶", "Läuft", "active"] : ["◷", "Wartet", "paused"]
            : job.status === "PAUSED" ? ["Ⅱ", "Pausiert", "paused"] : ["◷", "Unterbrochen", "paused"];
    const percent = job.total > 0 ? Math.round(100 * job.processed / job.total)
      : job.status === "COMPLETED" ? 100 : 0;
    return <li key={job.run_id} className="dashboard-ai-job">
      <div className="dashboard-ai-job-heading">
        <strong>{title}</strong>
        <span className={`status-badge ${tone}`}><span aria-hidden="true">{symbol} </span>{status}</span>
      </div>
      <div className="dashboard-ai-job-progress">
        <span>{job.processed} von {job.total} Prüfungen</span><strong>{percent} %</strong>
      </div>
      {job.total > 0 && <progress aria-label={`Fortschritt ${title}`} max={job.total} value={job.processed} />}
      <div className="dashboard-ai-job-footer">
        {!advancing && job.processed > 0 && job.status !== "COMPLETED" && <small>Fortschritt gespeichert</small>}
        <div className="section-actions">
          {job.status === "COMPLETED" ? <button className="text-button" onClick={() => onOpenResults(job)}>
            Ergebnisse ansehen
          </button> : job.status === "CANCELLED" ? <>
            <button className="text-button" disabled={pending} onClick={() => void control(job, "DISMISS")}>Entfernen</button>
            <button className="primary small" disabled={pending} onClick={() => void control(job, "RETRY")}>Erneut anstoßen</button>
          </> : <>
            <button className="text-button" disabled={pending} onClick={() => void control(job, "CANCEL")}>Abbrechen</button>
            {advancing
              ? <button className="secondary small" disabled={pending} onClick={() => void control(job, "PAUSE")}>Pausieren</button>
              : <button className="primary small" disabled={pending} onClick={() => void control(job, "RESUME")}>Fortsetzen</button>}
          </>}
        </div>
      </div>
      {failure && <details><summary>Details</summary><p>{failure}</p></details>}
      {!failure && job.status === "COMPLETED" && job.failed > 0 && <details>
        <summary>Details</summary><p>{job.failed} von {job.processed} Prüfungen fehlgeschlagen.</p>
      </details>}
    </li>;
  }

  return <>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {openJobs.length > 0 && <section className="panel dashboard-ai-jobs" aria-labelledby="dashboard-ai-jobs">
      <header className="panel-header"><h2 id="dashboard-ai-jobs">Lokale KI-Jobs</h2></header>
      <ul id="dashboard-ai-job-list">{(expanded ? openJobs : openJobs.slice(0, 1)).map(row)}</ul>
      {openJobs.length > 1 && <button className="text-button dashboard-ai-expand" aria-expanded={expanded}
        aria-controls="dashboard-ai-job-list" onClick={() => setExpanded((current) => !current)}>
        {expanded ? "Weniger Jobs anzeigen" : `Weitere Jobs anzeigen (${openJobs.length - 1})`}
      </button>}
    </section>}
    {history.length > 0 && <details className="dashboard-ai-history">
      <summary>KI-Jobverlauf ({history.length})</summary>
      <ul>{history.map(row)}</ul>
    </details>}
  </>;
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "Der lokale KI-Job konnte nicht verarbeitet werden.";
}
