import type { Goal, GoalMeasure, GoalOutcome } from '../types/workspace';
import { money, today } from './format';

/** Share of the distance covered, 0 to 1. Works for targets that go down too. */
export const attainment = (goal: Goal): number => {
  if (goal.actual === null) return 0;
  const reached = goal.direction === 'increase' ? goal.actual >= goal.target : goal.actual <= goal.target;
  if (reached) return 1;
  const distance = goal.target - goal.baseline;
  if (distance === 0) return 0;
  return Math.min(1, Math.max(0, (goal.actual - goal.baseline) / distance));
};

/**
 * The outcome of a goal. While the deadline is still ahead a goal is either
 * achieved or on track; only after it passes can it be partial, missed or
 * overdue (nobody has recorded a result).
 */
export const outcomeOf = (goal: Goal, asOf = today()): GoalOutcome => {
  const share = attainment(goal);
  if (goal.actual !== null && share === 1) return 'achieved';
  const past = goal.deadline < asOf;
  if (goal.actual === null) return past ? 'overdue' : 'not_measured';
  if (!past) return 'on_track';
  return share >= goal.threshold ? 'partial' : 'missed';
};

export const OUTCOME_LABEL: Record<GoalOutcome, string> = {
  achieved: 'Achieved',
  partial: 'Partly achieved',
  missed: 'Missed',
  overdue: 'Overdue, no result',
  not_measured: 'Not measured',
  on_track: 'In progress',
};

/**
 * Success rate is fully achieved goals over every committed goal. Misses and
 * unmeasured goals stay in the denominator. Weighted progress is a different
 * number: it gives credit for partial distance.
 */
export const scorecard = (goals: Goal[], asOf = today()) => {
  const outcomes = goals.map((goal) => outcomeOf(goal, asOf));
  const achieved = outcomes.filter((o) => o === 'achieved').length;
  const weight = goals.reduce((sum, g) => sum + g.weight, 0);
  const earned = goals.reduce((sum, g) => sum + g.weight * attainment(g), 0);
  return {
    committed: goals.length,
    achieved,
    successRate: goals.length ? achieved / goals.length : null,
    weighted: weight ? earned / weight : null,
    outcomes,
  };
};

export const measureText = (value: number | null, measure: GoalMeasure): string => {
  if (value === null) return 'Not recorded';
  if (measure === 'money') return money(value);
  if (measure === 'percent') return `${value}%`;
  if (measure === 'days') return `${value} days`;
  if (measure === 'hours') return `${value} hrs`;
  return value.toLocaleString('en-NG');
};
