import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useWorkspace } from '../../context/WorkspaceContext';
import { call } from '../../lib/api/client';
import type { OnboardingPhase, OnboardingPlan, OnboardingStep } from '../../types/api';
import { dayShort, relativeDay, today } from '../../lib/format';
import { useAct } from '../ui/forms';
import { Avatar, Group, Pill, Row, RowList, Tick } from '../ui/kit';

export const PHASES: OnboardingPhase[] = ['Before day 1', 'Week 1', 'Week 2', 'First month'];

export const planProgress = (plan: OnboardingPlan) => {
  const done = plan.tasks.filter((t) => t.done).length;
  const late = plan.tasks.filter((t) => !t.done && t.due < today()).length;
  return { done, total: plan.tasks.length, share: plan.tasks.length ? done / plan.tasks.length : 0, late };
};

/** The checklist from the landing page, with real ticks. */
export const OnboardingChecklist: React.FC<{ plan: OnboardingPlan; phases?: OnboardingPhase[] }> = ({ plan, phases = PHASES }) => {
  const { at } = useWorkspace();
  const { act } = useAct({ many: true });
  // A step shows its tick at once and loses it again if the save is refused.
  const [ticked, setTicked] = useState<Record<string, { from: OnboardingStep; done: boolean }>>({});
  const isDone = (step: OnboardingStep) => (ticked[step.id]?.from === step ? ticked[step.id].done : step.done);
  const tick = async (step: OnboardingStep) => {
    const done = !isDone(step);
    setTicked((prev) => ({ ...prev, [step.id]: { from: step, done } }));
    const saved = await act(() => call('PUT', at(`/onboarding/tasks/${step.id}/done`), { done }), '');
    if (!saved) setTicked(({ [step.id]: _refused, ...rest }) => rest);
  };
  return (
    <motion.div key={plan.memberId} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.04 } } }}>
      {phases.map((phase) => {
        const tasks = plan.tasks.filter((t) => t.phase === phase).map((step) => ({ step, ...step, done: isDone(step) }));
        if (tasks.length === 0) return null;
        return (
          <Group key={phase} label={phase} count={tasks.filter((t) => !t.done).length || undefined}>
            <RowList label={phase}>
              {tasks.map((task) => (
                <Row
                  key={task.id}
                  done={task.done}
                  lead={<Tick checked={task.done} label={task.title} onChange={task.canTick ? () => void tick(task.step) : undefined} />}
                  title={task.title}
                  detail={task.done ? undefined : task.description}
                  end={
                    <>
                      {!task.done && <span className={`ob-due ${task.due < today() ? 'is-late' : ''}`}>{task.due < today() ? `Was due ${dayShort(task.due)}` : relativeDay(task.due)}</span>}
                      <Pill>{task.owner}</Pill>
                    </>
                  }
                />
              ))}
            </RowList>
          </Group>
        );
      })}
    </motion.div>
  );
};

/** One button per new hire, showing how far along each of them is. */
export const CohortPicker: React.FC<{ plans: OnboardingPlan[]; value: string; onChange: (id: string) => void }> = ({ plans, value, onChange }) => {
  const { person, personName } = useWorkspace();
  return (
    <div className="ob-cohort" role="group" aria-label="New hires">
      {plans.map((plan) => {
        const { share } = planProgress(plan);
        const on = plan.memberId === value;
        return (
          <button key={plan.memberId} type="button" aria-pressed={on} className={on ? 'is-active' : ''} onClick={() => onChange(plan.memberId)}>
            {on && <motion.span layoutId="cohort-pick" className="ob-cohort-ring" transition={{ type: 'spring', stiffness: 460, damping: 36 }} />}
            <Avatar name={personName(plan.memberId)} photo={person(plan.memberId)?.photo} size="sm" title={false} />
            <span>{personName(plan.memberId).split(' ')[0]}</span>
            <em>{Math.round(share * 100)}%</em>
          </button>
        );
      })}
    </div>
  );
};
