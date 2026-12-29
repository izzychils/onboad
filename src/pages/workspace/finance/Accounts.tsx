import React, { useEffect, useState } from 'react';
import { BookText, Plus } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call, changed } from '../../../lib/api/client';
import type { Account, AccountType, CurrencyCode } from '../../../types/api';
import { money, moneyInput, parseMoney } from '../../../lib/format';
import { useAccounts } from '../../../components/finance/accounts';
import { LinesDrawer, TYPE_LABEL } from '../../../components/finance/Lines';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { FormDialog, Waiting, useForm } from '../../../components/ui/forms';
import { Badge, Button, Empty, Field, Input, Notice, Page, SearchBox, Select, useParam } from '../../../components/ui/kit';

const CURRENCIES: CurrencyCode[] = ['NGN', 'USD', 'EUR', 'GBP'];

const AccountForm: React.FC<{ open: boolean; onClose: () => void; account?: Account; groups: string[] }> = ({ open, onClose, account, groups }) => {
  const { at, can } = useWorkspace();
  const form = useForm();
  const blank = { code: '', name: '', type: 'expense' as AccountType, group: '', currency: 'NGN' as CurrencyCode, isBank: false, opening: '', openingRate: '', active: true };
  const [draft, setDraft] = useState(blank);
  useEffect(() => {
    if (!open) return;
    setDraft(account ? { code: account.code, name: account.name, type: account.type, group: account.group, currency: account.currency, isBank: account.isBank, opening: account.opening ? moneyInput(account.opening) : '', openingRate: account.openingRate ? String(Number(account.openingRate)) : '', active: account.active } : blank);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<typeof blank>) => setDraft((prev) => ({ ...prev, ...change }));
  const foreign = draft.currency !== 'NGN';
  const asksOpening = draft.isBank && can('ledger.view');

  const save = async () => {
    if (!draft.code.trim()) return form.refuse('Give it a code, such as 6080.', 'code');
    if (!draft.name.trim()) return form.refuse('Give it a name.', 'name');
    if (foreign && !Number(draft.openingRate)) return form.refuse(`Add the naira rate for one ${draft.currency} on the opening day.`, 'openingRate');
    const shared = {
      code: draft.code.trim(), name: draft.name.trim(), group: draft.group.trim(),
      ...(asksOpening ? { opening: parseMoney(draft.opening) ?? 0, ...(foreign ? { openingRate: Number(draft.openingRate) } : {}) } : {}),
    };
    const done = await form.submit(() =>
      account
        ? call('PATCH', at(`/accounts/${account.id}`), { version: account.version, ...changed<object>({ ...account, openingRate: Number(account.openingRate) || undefined }, { ...shared, ...(account.systemRole ? {} : { active: draft.active }) }) })
        : call('POST', at('/accounts'), { ...shared, type: draft.type, currency: draft.currency, isBank: draft.isBank })
    );
    if (done) onClose();
  };

  return (
    <FormDialog open={open} onClose={onClose} title={account ? `Change ${account.name}` : 'New account'} note="Accounts are the categories your money is sorted into." form={form} save={account ? 'Save changes' : 'Add account'} onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Code" error={form.errorOf('code')} hint="Up to 10 letters or digits"><Input value={draft.code} maxLength={10} onChange={(e) => set({ code: e.target.value })} /></Field>
        <Field label="Name" error={form.errorOf('name')}><Input value={draft.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></Field>
        {!account && <Field label="Kind" error={form.errorOf('type')}><Select value={draft.type} disabled={draft.isBank} onChange={(e) => set({ type: e.target.value as AccountType })}>{Object.entries(TYPE_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select></Field>}
        <Field label="Heading" hint="Where it sits in lists and reports"><Input value={draft.group} maxLength={60} list="account-groups" onChange={(e) => set({ group: e.target.value })} /></Field>
      </div>
      <datalist id="account-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
      {!account && <label className="ob-check"><input type="checkbox" checked={draft.isBank} onChange={(e) => set({ isBank: e.target.checked, type: e.target.checked ? 'asset' : 'expense', currency: 'NGN' })} /> It holds money, such as a bank account or a cash box</label>}
      {(draft.isBank || foreign) && (
        <div className="ob-form">
          {!account && <Field label="Currency" error={form.errorOf('currency')}><Select value={draft.currency} onChange={(e) => set({ currency: e.target.value as CurrencyCode })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>}
          {asksOpening && <Field label="Balance when your books start" error={form.errorOf('opening')}><Input inputMode="decimal" value={draft.opening} onChange={(e) => set({ opening: e.target.value })} placeholder="0.00" /></Field>}
          {foreign && <Field label={`Naira for one ${draft.currency} on that day`} error={form.errorOf('openingRate')}><Input inputMode="decimal" value={draft.openingRate} onChange={(e) => set({ openingRate: e.target.value.replace(/,/g, '') })} /></Field>}
        </div>
      )}
      {account && !account.systemRole && <label className="ob-check"><input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} /> In use. When this is off, nobody can choose it</label>}
      {account?.systemRole && <Notice>Onboad uses this account itself, so it cannot be switched off.</Notice>}
      {form.errorOf('active') && <p className="ob-problem" role="alert">{form.errorOf('active')}</p>}
    </FormDialog>
  );
};

const Accounts: React.FC = () => {
  const { at, can, me } = useWorkspace();
  const { accounts, page } = useAccounts();
  const [open, setOpen] = useParam('open');
  const [text, setText] = useState('');
  const [form, setForm] = useState<'new' | 'edit' | null>(null);
  const manage = can('settings.manage');
  const figures = accounts.some((a) => a.balance !== undefined);
  const picked = accounts.find((a) => a.id === open);
  const shown = accounts.filter((a) => `${a.code} ${a.name} ${a.group}`.toLowerCase().includes(text.trim().toLowerCase()));
  const columns: Column<Account>[] = [
    { id: 'code', label: 'Code', cell: (a) => a.code, sort: (a) => a.code },
    { id: 'name', label: 'Account', cell: (a) => <span className="ob-cell-two">{a.name}<small>{a.group}</small></span>, sort: (a) => a.name },
    { id: 'type', label: 'Kind', cell: (a) => TYPE_LABEL[a.type], sort: (a) => a.type, minor: true },
    { id: 'state', label: 'Use', cell: (a) => (!a.active ? <Badge>Switched off</Badge> : a.isBank ? <Badge tone="good">Holds money</Badge> : a.systemRole ? <Badge>Used by Onboad</Badge> : <Badge tone="good">In use</Badge>), minor: true },
    ...(figures ? [{ id: 'balance', label: 'Balance', align: 'end' as const, cell: (a: Account) => <span className="ob-cell-two">{money(a.balance ?? 0, a.currency)}{a.currency !== 'NGN' && <small>{money(a.balanceInNaira ?? 0)}</small>}</span>, sort: (a: Account) => a.balanceInNaira ?? 0 }] : []),
  ];
  return (
    <Page title="Accounts" lead="Every place money can sit, and every category it can count under." aside={manage && <Button tone="ink" icon={Plus} onClick={() => setForm('new')}>New account</Button>}>
      <div className="ob-toolbar"><SearchBox value={text} onChange={setText} placeholder="Name, code or heading" /></div>
      <Waiting of={page} rows={10}>
        <DataTable label="Accounts" rows={shown} columns={columns} rowId={(a) => a.id} onOpen={(a) => setOpen(a.id)} pageSize={20} initialSort={{ id: 'code' }} empty={<Empty icon={BookText} title="No account matches">Try another word.</Empty>} />
      </Waiting>
      {!figures && me.unitIds !== 'all' && <Notice>Balances belong to the whole company, so they show only for people who see every unit.</Notice>}
      <LinesDrawer key={at(open)} account={picked?.id ?? ''} title={picked ? `${picked.code} ${picked.name}` : ''} note={picked && `${TYPE_LABEL[picked.type]}, ${picked.group}`} onClose={() => setOpen('')} footer={manage && picked && <Button onClick={() => setForm('edit')}>Change</Button>}>
        {picked?.balance !== undefined && <div className="ob-amount-hero"><strong>{money(picked.balance, picked.currency)}</strong>{picked.currency !== 'NGN' && <span className="ob-muted">{money(picked.balanceInNaira ?? 0)} in the books</span>}</div>}
      </LinesDrawer>
      <AccountForm open={form !== null} onClose={() => setForm(null)} account={form === 'edit' ? picked : undefined} groups={Array.from(new Set(accounts.map((a) => a.group)))} />
    </Page>
  );
};

export default Accounts;
