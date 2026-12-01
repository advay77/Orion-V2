'use client';

import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import type { AgentType } from '@/lib/orion/types';
import type { Priority } from '@/lib/orion/client/run-state';
import { AGENT_META, AgentDot, Wordmark } from './brand';

export const PRIORITIES: { id: Priority; label: string; hint: string }[] = [
  { id: 'balanced', label: 'Balanced', hint: 'Cheapest model that clears the quality bar for each task' },
  { id: 'quality', label: 'Best quality', hint: 'Strongest model for each role; cost comes second' },
  { id: 'speed', label: 'Fastest', hint: 'Quickest models, shorter outputs' },
  { id: 'cost', label: 'Cheapest', hint: 'Budget models first, as long as they can do the job' },
];

const EXAMPLES: { title: string; blurb: string; agents: AgentType[]; prompt: string }[] = [
  {
    title: 'SaaS landing page',
    blurb: 'Pricing, testimonials and a contact form in Next.js',
    agents: ['research', 'engineering', 'marketing'],
    prompt:
      'Build a polished Next.js SaaS landing page with pricing, testimonials, and a contact form. Use clean typography and a restrained dark theme.',
  },
  {
    title: 'Market research brief',
    blurb: 'AI developer tools: strengths, gaps, positioning',
    agents: ['research', 'marketing'],
    prompt:
      'Research leading AI developer tools, summarize strengths and gaps, and propose a differentiation strategy for a new entrant.',
  },
  {
    title: 'Python data scraper',
    blurb: 'Rate-limited fetcher that exports clean CSV',
    agents: ['engineering'],
    prompt:
      'Write a production-minded Python scraper that fetches public market index pages, handles rate limits, and exports cleaned CSV.',
  },
];

interface HomeProps {
  objective: string;
  priority: Priority;
  onObjectiveChange: (value: string) => void;
  onPriorityChange: (value: Priority) => void;
  onRun: (objective?: string) => void;
  account?: ReactNode;
}

export function Home({ objective, priority, onObjectiveChange, onPriorityChange, onRun, account }: HomeProps) {
  const tooShort = objective.trim().length < 10;
  const hint = PRIORITIES.find((p) => p.id === priority)?.hint;

  return (
    <div className="min-h-screen flex flex-col items-center">
      {account && <div className="w-full flex justify-end px-5 pt-5">{account}</div>}
      <div className="w-full max-w-[1080px] px-6 sm:px-8 pt-4 pb-12 sm:pb-16 flex flex-col gap-10">
        <section className="flex flex-wrap items-center justify-between gap-8">
          <div className="flex-[1_1_520px] flex flex-col gap-4">
            <Wordmark size="lg" />
            <h1 className="font-display text-4xl sm:text-[52px] leading-[1.05] font-semibold tracking-[-0.02em]">
              One objective.
              <br />
              The right agent for every part.
            </h1>
            <p className="text-lg leading-relaxed text-muted-foreground max-w-[560px]">
              Orion plans the work, sends each task to the model that does it best for the least money, and shows
              you every decision as it happens.
            </p>
          </div>
          <ul className="flex-[0_1_320px] grid grid-cols-2 gap-2.5" aria-label="Agents">
            {(Object.keys(AGENT_META) as AgentType[]).map((agent) => (
              <li key={agent} className="p-3.5 rounded-xl bg-orion-elevated border border-orion-hairline flex flex-col gap-1.5">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <AgentDot agent={agent} />
                  {AGENT_META[agent].label}
                </span>
                <span className="text-xs text-muted-foreground">{AGENT_META[agent].blurb}</span>
              </li>
            ))}
          </ul>
        </section>

        <form
          className="flex flex-col gap-3.5 p-5 rounded-[18px] bg-orion-elevated border border-input focus-within:border-orion-ink/60 transition-colors"
          onSubmit={(e) => {
            e.preventDefault();
            if (!tooShort) onRun();
          }}
        >
          <label htmlFor="objective" className="text-[13px] font-medium text-muted-foreground">
            What should Orion do?
          </label>
          <textarea
            id="objective"
            rows={3}
            value={objective}
            onChange={(e) => onObjectiveChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !tooShort) onRun();
            }}
            placeholder="e.g. Build a landing page for a fintech waitlist in React"
            className="resize-none bg-transparent text-[19px] leading-normal placeholder:text-orion-dim focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3.5 pt-3.5 border-t border-orion-hairline">
            <div
              role="radiogroup"
              aria-label="How should Orion pick models?"
              className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-orion-surface border border-orion-hairline"
            >
              {PRIORITIES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={priority === p.id}
                  onClick={() => onPriorityChange(p.id)}
                  className={`h-10 px-3.5 rounded-[9px] text-[13px] font-medium transition-colors ${
                    priority === p.id ? 'bg-orion-ink/25 text-orion-brand-fg' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-[13px] text-muted-foreground">{hint}</span>
              <button
                type="submit"
                disabled={tooShort}
                className="h-12 px-6 rounded-xl bg-orion-ink text-primary-foreground font-semibold text-[15px] flex items-center gap-2 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                Run
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>

        <section className="flex flex-col gap-3">
          <h2 className="text-[13px] font-medium text-muted-foreground">Try one</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {EXAMPLES.map((ex) => (
              <button
                key={ex.title}
                type="button"
                onClick={() => onObjectiveChange(ex.prompt)}
                className="text-left p-4 rounded-[14px] border border-orion-hairline hover:border-input hover:bg-orion-elevated transition-colors flex flex-col gap-2.5"
              >
                <span className="flex gap-1" aria-hidden="true">
                  {ex.agents.map((a) => (
                    <span key={a} className={`size-2 rounded-[2px] ${AGENT_META[a].dot}`} />
                  ))}
                </span>
                <span className="text-[15px] font-semibold">{ex.title}</span>
                <span className="text-[13px] leading-snug text-muted-foreground">{ex.blurb}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
