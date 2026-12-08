import { useState } from 'react';
import { currentTask, NO_TASK_NAME, useStore } from '../store/useStore';
import { breakForSeconds, longBreakForSeconds, NEXT_DURATIONS } from '../core/pomodoro';
import { Sheet } from './Sheet';
import { Words } from './Words';
import { NextStepInput } from './NextStepInput';

const WORD = 'text-[14px] text-faint transition-colors hover:text-ink';

/** Shown when a focus block ends. A choice is required, so it does not close on its own. */
export function ReviewSheet({ open }: { open: boolean }) {
  const active = useStore((s) => currentTask(s));
  const lastFocusSec = useStore((s) => s.lastFocusSec);
  const longBreak = useStore((s) => s.longBreak);
  const lastSessionId = useStore((s) => s.lastSessionId);
  const setSessionNote = useStore((s) => s.setSessionNote);
  const durationSec = useStore((s) => s.setup.durationSec);
  const reviewMarkDone = useStore((s) => s.reviewMarkDone);
  const startBreak = useStore((s) => s.startBreak);
  const focusAgain = useStore((s) => s.focusAgain);
  const stopAllSessions = useStore((s) => s.stopAllSessions);
  // Name of the task marked done here; empty until then.
  const [doneName, setDoneName] = useState('');
  const [pickDuration, setPickDuration] = useState(false);
  const [note, setNote] = useState(() =>
    lastSessionId ? (useStore.getState().sessions.find((x) => x.id === lastSessionId)?.note ?? '') : '',
  );
  // Reset when the sheet opens or a new session lands while open.
  const [seen, setSeen] = useState({ open, lastSessionId });
  if (seen.open !== open || seen.lastSessionId !== lastSessionId) {
    setSeen({ open, lastSessionId });
    if (open) {
      setDoneName('');
      setPickDuration(false);
      setNote(lastSessionId ? (useStore.getState().sessions.find((x) => x.id === lastSessionId)?.note ?? '') : '');
    }
  }

  const breakMin = Math.round((longBreak ? longBreakForSeconds(lastFocusSec) : breakForSeconds(lastFocusSec)) / 60);
  const line = doneName ? `${doneName} · done` : (active?.name ?? NO_TASK_NAME);

  return (
    <Sheet open={open} label="Session complete" testId="review-sheet">
      <h2 className="text-[17px] font-medium">Session complete</h2>
      <p className="mt-1 truncate text-[15px] text-muted">{line}</p>

      {lastSessionId && (
        <input
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setSessionNote(lastSessionId, e.target.value);
          }}
          placeholder="What got done? (optional)"
          aria-label="Session note"
          className="mt-4 w-full border-b border-line bg-transparent py-2 text-[14px] placeholder:text-faint focus:border-line-strong"
        />
      )}

      {!doneName && active && (
        <div className="mt-3">
          <NextStepInput key={`${active.id}-${open}`} taskId={active.id} />
        </div>
      )}

      {!doneName && active && (
        <div className="mt-5 flex items-baseline gap-4">
          <button
            type="button"
            className="text-[14px] text-ink"
            onClick={() => {
              setDoneName(active.name);
              reviewMarkDone(true);
            }}
            data-testid="review-mark-done"
          >
            Mark done
          </button>
          <button type="button" className={WORD} onClick={() => reviewMarkDone(false)} data-testid="review-keep-working">
            Keep working
          </button>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button
          type="button"
          onClick={startBreak}
          className="rounded-full bg-ink px-5 py-2 text-[14px] text-bg transition-opacity hover:opacity-85"
          data-testid="review-take-break"
        >
          {longBreak ? 'Long break' : 'Take a break'} · {breakMin}m
        </button>
        <button type="button" className={WORD} onClick={() => setPickDuration((v) => !v)} data-testid="review-focus-again">
          Focus again
        </button>
        <button type="button" className={WORD} onClick={stopAllSessions} data-testid="review-stop">
          Stop
        </button>
      </div>

      {pickDuration && (
        <div className="fade-in mt-4">
          <Words
            label="Next duration"
            options={NEXT_DURATIONS.map((d) => ({ value: d.seconds, label: d.label }))}
            value={durationSec}
            onChange={focusAgain}
          />
        </div>
      )}
    </Sheet>
  );
}
