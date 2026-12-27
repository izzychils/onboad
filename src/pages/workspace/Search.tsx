import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Bookmark, Search as SearchIcon, X } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { day, plural, uid } from '../../lib/format';
import { useOrgPath } from '../../lib/hooks';
import { buildIndex, runSearch, type Hit } from '../../lib/search';
import { HIT_ICON } from '../../components/shell/hitIcons';
import { Badge, Button, Empty, Group, Page, Row, RowList, SearchBox, Select, useParam } from '../../components/ui/kit';

type FacetKey = 'kind' | 'unitId' | 'ownerId' | 'status';

const Search: React.FC = () => {
  const { view, me, paid, act, personName, unit } = useWorkspace();
  const { to } = useOrgPath();
  const [query, setQuery] = useParam('q');
  const [facets, setFacets] = useState<Partial<Record<FacetKey, string>>>({});
  const [since, setSince] = useState('');
  const [limit, setLimit] = useState(30);
  const index = useMemo(() => buildIndex(view, me, paid), [view, me, paid]);
  const found = useMemo(() => runSearch(index, query), [index, query]);
  const passes = (hit: Hit, skip?: FacetKey) =>
    (Object.keys(facets) as FacetKey[]).every((key) => key === skip || !facets[key] || hit[key] === facets[key]) && (!since || (hit.date ?? '') >= since);
  const shown = found.filter((hit) => passes(hit));

  /** Each filter offers only values the other filters still allow. */
  const options = (key: FacetKey, label: (id: string) => string) => {
    const counts = new Map<string, number>();
    found.filter((hit) => passes(hit, key)).forEach((hit) => { const id = hit[key]; if (id) counts.set(id, (counts.get(id) ?? 0) + 1); });
    return Array.from(counts, ([id, count]) => ({ id, label: `${label(id)} (${count})` })).sort((a, b) => a.label.localeCompare(b.label));
  };
  const set = (key: FacetKey, value: string) => setFacets((prev) => ({ ...prev, [key]: value || undefined }));
  const picks: Array<{ key: FacetKey; any: string; label: (id: string) => string }> = [
    { key: 'unitId', any: 'Any unit', label: (id) => unit(id)?.name ?? id },
    { key: 'ownerId', any: 'Anyone', label: (id) => personName(id) },
    { key: 'status', any: 'Any status', label: (id) => id },
  ];
  const kinds = options('kind', (id) => id);
  const saved = view.savedSearches;
  const active = Object.values(facets).some(Boolean) || Boolean(since);

  return (
    <Page title="Search" lead="Searches everything your role can open. Private records never appear, not even as a count.">
      <div className="ob-toolbar">
        <SearchBox value={query} onChange={setQuery} placeholder="A name, number, phrase or amount" />
        {query && !saved.some((s) => s.query === query) && <Button size="sm" icon={Bookmark} onClick={() => act('Saved a search', query, (data) => ({ ...data, savedSearches: [...data.savedSearches, { id: uid('ss'), by: me.id, name: query, query }] }), 'Search saved')}>Save</Button>}
      </div>
      {saved.length > 0 && (
        <div className="ob-chips">
          {saved.map((s) => (
            <span key={s.id} className="ob-chip">
              <button type="button" className="ob-chip-text" onClick={() => setQuery(s.query)}>{s.name}</button>
              <button type="button" className="ob-chip-text" aria-label={`Forget ${s.name}`} onClick={() => act('Removed a saved search', s.name, (data) => ({ ...data, savedSearches: data.savedSearches.filter((x) => x.id !== s.id) }))}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      {!query ? (
        <Empty icon={SearchIcon} title="What are you looking for?">Try a school, an invoice number, a phrase from a chat or a colleague's name.</Empty>
      ) : found.length === 0 ? (
        <Empty icon={SearchIcon} title={`Nothing for "${query}"`}>Check the spelling or use fewer words. If you expected a private record, ask its owner for access.</Empty>
      ) : (
        <>
          <div className="ob-chips" role="group" aria-label="Kind">
            <button type="button" className={`ob-chip ${facets.kind ? '' : 'is-on'}`} aria-pressed={!facets.kind} onClick={() => set('kind', '')}>All</button>
            {kinds.map((k) => <button key={k.id} type="button" className={`ob-chip ${facets.kind === k.id ? 'is-on' : ''}`} aria-pressed={facets.kind === k.id} onClick={() => set('kind', facets.kind === k.id ? '' : k.id)}>{k.label}</button>)}
          </div>
          <div className="ob-toolbar">
            {picks.map((pick) => {
              const list = options(pick.key, pick.label);
              return list.length > 1 || facets[pick.key] ? <Select key={pick.key} aria-label={pick.any} value={facets[pick.key] ?? ''} onChange={(e) => set(pick.key, e.target.value)}><option value="">{pick.any}</option>{list.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</Select> : null;
            })}
            <label className="ob-date-pick">From <input type="date" className="ob-input" value={since} onChange={(e) => setSince(e.target.value)} /></label>
            {active && <Button size="sm" tone="quiet" onClick={() => { setFacets({}); setSince(''); }}>Clear filters</Button>}
          </div>
          <motion.div key={`${query}${facets.kind}`} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.02 } } }}>
            <Group label={plural(shown.length, 'result')}>
              <RowList>
                {shown.slice(0, limit).map((hit) => {
                  const Icon = HIT_ICON[hit.kind];
                  return <Row key={hit.kind + hit.id} lead={<Icon size={17} aria-hidden />} title={hit.title} detail={`${hit.kind}. ${hit.detail}`} to={to(hit.link)} end={<>{hit.date && <span className="ob-due ob-hide-small">{day(hit.date)}</span>}{hit.status && <Badge>{hit.status}</Badge>}</>} />;
                })}
              </RowList>
            </Group>
          </motion.div>
          {shown.length > limit && <div><Button onClick={() => setLimit(limit + 30)}>Show more</Button></div>}
        </>
      )}
    </Page>
  );
};

export default Search;
