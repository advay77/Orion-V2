import type { AgentType } from '@/lib/orion/types';

/** One colour per agent, used everywhere that agent appears (cards, timeline, activity). */
export const AGENT_META: Record<
  AgentType,
  { label: string; blurb: string; dot: string; text: string; border: string; bar: string }
> = {
  planner: {
    label: 'Planner',
    blurb: 'Breaks it down',
    dot: 'bg-agent-planner',
    text: 'text-agent-planner',
    border: 'border-agent-planner/40',
    bar: 'bg-agent-planner',
  },
  research: {
    label: 'Research',
    blurb: 'Reads your links',
    dot: 'bg-agent-research',
    text: 'text-agent-research',
    border: 'border-agent-research/40',
    bar: 'bg-agent-research',
  },
  engineering: {
    label: 'Engineering',
    blurb: 'Writes the files',
    dot: 'bg-agent-engineering',
    text: 'text-agent-engineering',
    border: 'border-agent-engineering/40',
    bar: 'bg-agent-engineering',
  },
  marketing: {
    label: 'Marketing',
    blurb: 'Writes the copy',
    dot: 'bg-agent-marketing',
    text: 'text-agent-marketing',
    border: 'border-agent-marketing/40',
    bar: 'bg-agent-marketing',
  },
};

export function AgentDot({ agent, className = '' }: { agent: AgentType; className?: string }) {
  return <span aria-hidden="true" className={`inline-block size-2.5 rounded-[3px] ${AGENT_META[agent].dot} ${className}`} />;
}

export function OrionMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none" aria-hidden="true">
      <path d="M4 20 L11 12 L16 15 L22 5" stroke="var(--orion-ink)" strokeWidth="1.5" />
      <circle cx="4" cy="20" r="2.5" fill="var(--agent-planner)" />
      <circle cx="11" cy="12" r="2.5" fill="var(--agent-research)" />
      <circle cx="16" cy="15" r="2.5" fill="var(--agent-engineering)" />
      <circle cx="22" cy="5" r="2.5" fill="var(--agent-marketing)" />
    </svg>
  );
}

export function Wordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span className="flex items-center gap-2.5">
      <OrionMark size={size === 'lg' ? 40 : 26} />
      <span className={`font-display font-bold tracking-tight ${size === 'lg' ? 'text-[28px]' : 'text-[19px]'}`}>
        Orion
      </span>
    </span>
  );
}
