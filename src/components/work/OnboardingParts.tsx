import React from 'react';
import { motion } from 'framer-motion';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { OnboardingPhase, OnboardingPlan, OnboardingTask } from '../../types/workspace';
import { dayShort, relativeDay, today } from '../../lib/format';
import { Avatar, Group, Pill, Row, RowList, Tick } from '../ui/kit';

export const PHASES: OnboardingPhase[] = ['Before day 1', 'Week 1', 'Week 2', 'First month'];

export const planProgress = (plan: OnboardingPlan) => {
  const done = plan.tasks.filter((t) => t.done).length;
  const late = plan.tasks.filter((t) => !t.done && t.due < today()).length;
  return { done, total: plan.tasks.length, share: plan.tasks.length ? done / plan.tasks.length : 0, late };
};

export const useOnboardingTick = () => {
  const { act } = useWorkspace();
  return (plan: OnboardingPlan, task: OnboardingTask) =>
    act(
      task.done ? 'Reopened an onboarding step' : 'Finished an onboarding step',
      task.title,
      (data) => ({
        ...data,
        onboarding: data.onboarding.map((p) => (p.memberId === plan.memberId ? { ...p, tasks: p.tasks.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)) } : p)),
      })
    );
};

/** The checklist from the landing page, with real ticks. */
export const OnboardingChecklist: React.FC<{ plan: OnboardingPlan; phases?: OnboardingPhase[] }> = ({ plan, phases = PHASES }) => {
  const { me, can } = useWorkspace();
  const tick = useOnboardingTick();
  // New hires tick their own steps. HR and managers can tick any of them.
  const mayTick = (task: OnboardingTask) => can('people.manage') || can('work.all') || (plan.memberId === me.id && task.owner === 'New hire');
  return (
    <motion.div key={plan.memberId} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.04 } } }}>
      {phases.map((phase) => {
        const tasks = plan.tasks.filter((t) => t.phase === phase);
        if (tasks.length === 0) return null;
        return (
          <Group key={phase} label={phase} count={tasks.filter((t) => !t.done).length || undefined}>
            <RowList label={phase}>
              {tasks.map((task) => (
                <Row
                  key={task.id}
                  done={task.done}
                  lead={<Tick checked={task.done} label={task.title} onChange={mayTick(task) ? () => tick(plan, task) : undefined} />}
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
  const { personName } = useWorkspace();
  return (
    <div className="ob-cohort" role="group" aria-label="New hires">
      {plans.map((plan) => {
        const { share } = planProgress(plan);
        const on = plan.memberId === value;
        return (
          <button key={plan.memberId} type="button" aria-pressed={on} className={on ? 'is-active' : ''} onClick={() => onChange(plan.memberId)}>
            {on && <motion.span layoutId="cohort-pick" className="ob-cohort-ring" transition={{ type: 'spring', stiffness: 460, damping: 36 }} />}
            <Avatar name={personName(plan.memberId)} size="sm" title={false} />
            <span>{personName(plan.memberId).split(' ')[0]}</span>
            <em>{Math.round(share * 100)}%</em>
          </button>
        );
      })}
    </div>
  );
};
