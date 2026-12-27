import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { FlaskConical, Pencil, Play, Plus, Wand2 } from 'lucide-react';
import { ActionError, useWorkspace } from '../../context/WorkspaceContext';
import type { AppNotification, Rule, RuleTrigger, WorkTask } from '../../types/workspace';
import { addDays, dateTime, patch, plural, today, uid } from '../../lib/format';
import { useCreateFlag } from '../../lib/hooks';
import { TRIGGERS, freshMatches } from '../../lib/rules';
import { Badge, Button, Empty, Field, Input, Notice, Page, Panel, Row, RowList, Select, Toggle, rise, stagger } from '../../components/ui/kit';
import { Drawer, Modal } from '../../components/ui/overlay';

const ACTIONS: Record<Rule['action'], string> = { notify_owner: 'send its owner a notification', create_task: 'create a task for its owner' };

const RuleForm: React.FC<{ rule: Rule | null; onClose: () => void }> = ({ rule, onClose }) => {
  const { view, act } = useWorkspace();
  const [draft, setDraft] = useState<Rule | null>(rule);
  useEffect(() => { if (rule) setDraft(rule); }, [rule]);
  if (!draft) return null;
  const set = (change: Partial<Rule>) => setDraft({ ...draft, ...change });
  const isNew = !draft.id;
  const save = () => {
    const ok = act(isNew ? 'Created a rule' : 'Changed a rule', draft.name, (data, context) => {
      if (!context.can('settings.manage')) throw new ActionError('Your role cannot change rules.');
      if (!draft.name.trim()) throw new ActionError('Give the rule a name.');
      if (!(draft.value >= 0)) throw new ActionError('Enter a number of zero or more.');
      const saved = { ...draft, id: draft.id || uid('ru'), name: draft.name.trim(), version: isNew ? 1 : draft.version + 1 };
      return { ...data, rules: isNew ? [...data.rules, saved] : patch(data.rules, draft.id, saved) };
    }, isNew ? 'Rule created. Test it, then switch it on' : `Saved as version ${draft.version + 1}`);
    if (ok) onClose();
  };
  return (
    <Modal open={rule !== null} onClose={onClose} title={isNew ? 'New rule' : 'Edit rule'} footer={<><Button onClick={onClose}>Cancel</Button><Button tone="ink" onClick={save}>{isNew ? 'Create rule' : 'Save new version'}</Button></>}>
      <div className="ob-form">
        <Field label="Name" wide><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="When" wide><Select value={draft.trigger} onChange={(e) => set({ trigger: e.target.value as RuleTrigger })}>{(Object.keys(TRIGGERS) as RuleTrigger[]).map((t) => <option key={t} value={t}>{TRIGGERS[t].label}</option>)}</Select></Field>
        <Field label={`How many ${TRIGGERS[draft.trigger].unit}`}><Input type="number" min={0} value={draft.value} onChange={(e) => set({ value: Number(e.target.value) })} /></Field>
        <Field label="Only for"><Select value={draft.unitId} onChange={(e) => set({ unitId: e.target.value })}><option value="all">Every unit</option>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Then" wide><Select value={draft.action} onChange={(e) => set({ action: e.target.value as Rule['action'] })}><option value="notify_owner">Send the owner a notification</option><option value="create_task">Create a task for the owner</option></Select></Field>
      </div>
      <Notice>When {TRIGGERS[draft.trigger].sentence(draft.value)}, {ACTIONS[draft.action]}.</Notice>
    </Modal>
  );
};

const Rules: React.FC = () => {
  const { view, me, can, act, personName, unit } = useWorkspace();
  const manage = can('settings.manage');
  const [creating, setCreating] = useCreateFlag(manage);
  const [editing, setEditing] = useState<Rule | null>(null);
  const [testing, setTesting] = useState('');
  const tested = view.rules.find((r) => r.id === testing);
  const results = useMemo(() => new Map(view.rules.map((r) => [r.id, freshMatches(r, view)])), [view]);
  const preview = tested && results.get(tested.id);
  const blank: Rule = { id: '', name: '', trigger: 'task_overdue', value: 2, unitId: 'all', action: 'notify_owner', enabled: false, ownerId: me.id, version: 1 };
  const [fresh] = useState(blank);

  /** Safe to press twice: each match has a key, and a key only ever acts once. */
  const run = (rules: Rule[]) => {
    let created = 0;
    const ok = act('Ran rules', rules.map((r) => r.name).join(', '), (data, context) => {
      let next = data;
      for (const rule of rules) {
        const { all, fresh: todo } = freshMatches(rule, next);
        created += todo.length;
        const notes: AppNotification[] = rule.action === 'notify_owner' ? todo.map((m) => ({ id: uid('n'), to: m.to, title: m.title, body: m.detail, at: context.now, read: false, link: m.link, ruleId: rule.id })) : [];
        const tasks: WorkTask[] = rule.action === 'create_task'
          ? todo.map((m) => ({ id: uid('k'), title: m.title, description: m.detail, unitId: m.unitId, assigneeId: m.to, createdBy: context.me.id, status: 'Ready', priority: 'High', due: addDays(today(), 2), estimateHours: 1, actualHours: 0, dependsOn: [], subtasks: [], acceptance: [], comments: [], source: `the rule "${rule.name}"`, history: [{ at: context.now, by: context.me.id, text: `Created by the rule "${rule.name}", version ${rule.version}` }] }))
          : [];
        next = {
          ...next, notifications: [...notes, ...next.notifications], tasks: [...tasks, ...next.tasks],
          ruleRuns: [{ id: uid('rr'), ruleId: rule.id, at: context.now, by: context.me.id, matched: all.length, created: todo.length, skipped: all.length - todo.length, keys: todo.map((m) => m.key) }, ...next.ruleRuns],
        };
      }
      return next;
    });
    return ok ? created : 0;
  };
  const enabled = view.rules.filter((r) => r.enabled);
  const [last, setLast] = useState('');
  const runAll = (rules: Rule[]) => { const n = run(rules); setLast(n ? `${plural(n, 'new item')} created.` : 'Nothing new. Everything found was already handled by an earlier run.'); };

  return (
    <Page title="Rules" lead="Reminders and follow-ups that run on fixed conditions you can read, test and switch off. There is no AI in them." aside={manage && <><Button icon={Play} disabled={!enabled.length} onClick={() => runAll(enabled)}>Run all that are on</Button><Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New rule</Button></>}>
      {last && <Notice tone="good" action={<Button size="sm" tone="quiet" onClick={() => setLast('')}>Dismiss</Button>}>{last}</Notice>}
      {view.rules.length === 0 ? <Empty icon={Wand2} title="No rules yet">Start with one reminder, such as an invoice that is a week late.</Empty> : (
        <motion.div className="ob-rules" variants={stagger}>
          {view.rules.map((rule) => {
            const found = results.get(rule.id);
            return (
              <motion.article key={rule.id} className={`ob-rule ${rule.enabled ? '' : 'is-off'}`} variants={rise}>
                <Toggle label={`${rule.name} on or off`} checked={rule.enabled} disabled={!manage} onChange={(on) => act(on ? 'Switched a rule on' : 'Switched a rule off', rule.name, (data) => ({ ...data, rules: patch(data.rules, rule.id, { enabled: on }) }))} />
                <div>
                  <h2>{rule.name}</h2>
                  <p>When {TRIGGERS[rule.trigger].sentence(rule.value)}, {ACTIONS[rule.action]}.</p>
                  <small>{rule.unitId === 'all' ? 'Every unit' : unit(rule.unitId)?.name}, version {rule.version}, owned by {personName(rule.ownerId)}</small>
                </div>
                <div className="ob-rule-end">
                  <Badge tone={found?.fresh.length ? 'warn' : 'neutral'}>{found?.fresh.length ? `${found.fresh.length} waiting` : 'Nothing new'}</Badge>
                  <Button size="sm" icon={FlaskConical} onClick={() => setTesting(rule.id)}>Test</Button>
                  {manage && <Button size="sm" tone="quiet" icon={Pencil} aria-label={`Edit ${rule.name}`} onClick={() => setEditing(rule)} />}
                </div>
              </motion.article>
            );
          })}
        </motion.div>
      )}
      <Panel title="Run log" note="Every run, what it found and what it skipped">
        {view.ruleRuns.length === 0 ? <p className="ob-muted">No runs yet. In this sample workspace a rule runs only when you press Run.</p> : (
          <RowList>{view.ruleRuns.slice(0, 12).map((r) => <Row key={r.id} title={view.rules.find((x) => x.id === r.ruleId)?.name ?? 'Deleted rule'} detail={`${dateTime(r.at)}, by ${personName(r.by)}`} end={<><span className="ob-muted">{r.matched} found, {r.skipped} skipped</span><Badge tone={r.created ? 'good' : 'neutral'}>{`${r.created} created`}</Badge></>} />)}</RowList>
        )}
      </Panel>
      <Drawer open={Boolean(tested)} onClose={() => setTesting('')} title={tested?.name ?? ''} note="A test changes nothing. It shows what the rule finds right now." footer={manage && tested && <Button tone="ink" icon={Play} disabled={!preview?.fresh.length} onClick={() => { runAll([tested]); setTesting(''); }}>Run now</Button>}>
        {preview && preview.all.length === 0 && <p className="ob-muted">Nothing matches today.</p>}
        <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.03 } } }}>
          <RowList>{preview?.all.map((m) => <Row key={m.key} title={m.title} detail={`${m.detail}, goes to ${personName(m.to)}`} end={preview.fresh.includes(m) ? <Badge tone="warn">New</Badge> : <Badge>Done before</Badge>} />)}</RowList>
        </motion.div>
      </Drawer>
      <RuleForm rule={creating ? fresh : editing} onClose={() => (creating ? setCreating(false) : setEditing(null))} />
    </Page>
  );
};

export default Rules;
