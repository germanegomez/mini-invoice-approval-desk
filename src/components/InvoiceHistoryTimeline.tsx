import { ChevronDown, History } from "lucide-react";
import type { InvoiceHistoryEvent } from "@/types/invoice";

const timeZone = "America/Argentina/Buenos_Aires";
const date = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" });
const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const tones = {
  complete: "text-emerald-700 dark:text-emerald-300",
  attention: "text-amber-800 dark:text-amber-300",
  neutral: "text-zinc-700 dark:text-zinc-300",
};

function groupHistory(events: InvoiceHistoryEvent[]) {
  const groups = new Map<number, { latest: InvoiceHistoryEvent; actions: InvoiceHistoryEvent[] }>();
  // The server returns events and any nested field decisions newest first.
  for (const [index, event] of events.entries()) {
    const key = event.stage?.group ?? -(index + 1);
    const group = groups.get(key) ?? { latest: event, actions: [] };
    if (event.decisions?.length) {
      for (const decision of event.decisions) group.actions.push({ ...event, ...decision });
    } else {
      group.actions.push({ ...event, title: event.stage?.action ?? event.title });
    }
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    group.actions.reverse().sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  }
  return [...groups.values()];
}

export function InvoiceHistoryTimeline({ events, currentRevision, invoiceNumber }: {
  events: InvoiceHistoryEvent[];
  currentRevision: number;
  invoiceNumber?: string;
}) {
  const groups = groupHistory(events);
  return <section aria-labelledby="invoice-history-heading" className="min-w-0 space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
      <h3 id="invoice-history-heading" className="flex items-center gap-2 text-base font-semibold tracking-tight">
        <History size={16} aria-hidden="true" className="text-zinc-500"/>Audit History Timeline
      </h3>
      {invoiceNumber && <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">{invoiceNumber}</span>}
    </header>
    {!groups.length && <p className="text-xs italic text-zinc-500">No visible audit events for this invoice.</p>}
    <ol className="space-y-2">
      {groups.map(({ latest, actions }, index) => {
        const day = date.format(new Date(latest.occurredAt));
        const newDay = !index || day !== date.format(new Date(groups[index - 1].latest.occurredAt));
        const actor = actions.at(-1)?.actor;
        const area = latest.stage?.area ?? "Invoice history";
        return <li key={area + "|" + actions[0].occurredAt + "|" + (latest.stage?.group ?? index)}>
          {newDay && <div className="mb-2 flex flex-wrap justify-between gap-x-3 pt-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
            <span>{day}</span><span>Buenos Aires · UTC−3</span>
          </div>}
          <div className="relative ml-1 border-l border-zinc-200 pl-4 dark:border-zinc-800">
            <span aria-hidden="true" className={`absolute -left-1 top-4 h-2 w-2 rounded-full ring-4 ring-white dark:ring-zinc-950 ${index ? "border border-zinc-500 bg-white dark:bg-zinc-950" : "bg-amber-400"}`}/>
            <details className="group overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/60">
              <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-1 px-3.5 py-2.5 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-500 dark:hover:bg-zinc-800/60 [&::-webkit-details-marker]:hidden">
                <span className="text-base font-semibold leading-tight">{area}</span>
                <time dateTime={latest.occurredAt} className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">{time.format(new Date(latest.occurredAt))}</time>
                <ChevronDown aria-hidden="true" size={14} className="-rotate-90 text-zinc-500 group-open:rotate-0"/>
                <span className="col-span-3 break-words text-xs leading-relaxed">
                  <span className={tones[latest.stage?.tone ?? "neutral"]}>{latest.stage?.summary ?? latest.title}</span>
                  {actor && <span className="text-zinc-600 dark:text-zinc-400"> · {actor}</span>}
                </span>
              </summary>
              <ol className="mx-3.5 border-t border-zinc-200 py-1.5 dark:border-zinc-800">
                {actions.map((action, i) => {
                  const when = new Date(action.occurredAt);
                  const actionDay = date.format(when);
                  return <li key={i} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-1.5 text-xs">
                    <time dateTime={action.occurredAt} className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                      {actionDay !== day && <span className="block">{actionDay}</span>}{time.format(when)}
                    </time>
                    <div className="space-y-0.5 [overflow-wrap:anywhere]">
                      <p className="font-semibold">{action.title}</p>
                      {action.actor && <p className="text-zinc-600 dark:text-zinc-400">{action.actor}</p>}
                      {action.toStatus && <p className="text-zinc-500 dark:text-zinc-400">{action.fromStatus && action.fromStatus + " → "}{action.toStatus}</p>}
                      {action.reason && <p className="whitespace-pre-wrap">{action.reason}</p>}
                      {action.revision !== null && action.revision !== currentRevision && <p>Revision {action.revision}</p>}
                      {action.invalidated && <p className={tones.attention}>Invalidated by a later correction</p>}
                    </div>
                  </li>;
                })}
              </ol>
            </details>
          </div>
        </li>;
      })}
    </ol>
  </section>;
}
