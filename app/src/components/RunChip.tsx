import type { RunStatus } from '@open-proactive-agent/protocol';
import { Chip } from './ui';

const labels: Record<RunStatus | 'idle', string> = {
  idle: 'Idle',
  queued: 'Queued',
  running: 'Working',
  waiting_approval: 'Needs approval',
  paused: 'Paused',
  done: 'Done',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export function RunChip({ status }: { status: RunStatus | 'idle' }) {
  const tone =
    status === 'running' || status === 'queued'
      ? 'accent'
      : status === 'waiting_approval'
        ? 'warning'
        : status === 'failed'
          ? 'danger'
          : status === 'done'
            ? 'success'
            : 'muted';
  return <Chip label={labels[status]} tone={tone} />;
}
