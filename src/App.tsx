import { useMemo, useState } from 'react';
import {
  ALL_SKILLS,
  Need,
  Skill,
  SwarmProposal,
  addLedgerEntry,
  computeHiveHealth,
  computeReciprocityHealth,
  evaluateSwarm,
  rankHelpers,
  sampleLedger,
  sampleNeeds,
  sampleResidents
} from './lib/apicola';

const skillOptions = ALL_SKILLS;

function parseList(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function App() {
  const [residents] = useState(sampleResidents);
  const [needs, setNeeds] = useState<Need[]>(sampleNeeds);
  const [ledger, setLedger] = useState(sampleLedger);
  const [selectedNeedId, setSelectedNeedId] = useState(sampleNeeds[0]?.id ?? '');
  const [newNeed, setNewNeed] = useState({
    title: 'Pet sitting during appointment',
    requesterId: 'maya',
    skills: 'pet-sitting',
    resources: 'dog crate',
    urgency: 7,
    day: 'Saturday',
    startHour: 13,
    endHour: 16,
    honeyCost: 2
  });
  const [swarm, setSwarm] = useState<SwarmProposal>({
    id: 'mulch-buy',
    title: 'Bulk mulch group buy',
    threshold: 3,
    commitments: ['maya', 'omar'],
    minimumTrust: 0.6
  });

  const selectedNeed = needs.find((need) => need.id === selectedNeedId) ?? needs[0];
  const matches = useMemo(() => (selectedNeed ? rankHelpers(residents, selectedNeed, ledger) : []), [selectedNeed, residents, ledger]);
  const hiveHealth = useMemo(() => computeHiveHealth(residents, needs, ledger), [residents, needs, ledger]);
  const reciprocity = useMemo(() => computeReciprocityHealth(ledger, residents), [ledger, residents]);
  const swarmReadiness = useMemo(() => evaluateSwarm(swarm, residents), [swarm, residents]);

  const topMatch = matches[0];

  function submitNeed(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requester = residents.find((resident) => resident.id === newNeed.requesterId) ?? residents[0];
    const need: Need = {
      id: `need-${Date.now()}`,
      requesterId: requester.id,
      title: newNeed.title,
      requiredSkills: parseList(newNeed.skills).filter((skill): skill is Skill => skillOptions.includes(skill as Skill)),
      requiredResources: parseList(newNeed.resources),
      location: requester.location,
      urgency: Number(newNeed.urgency),
      desiredWindow: { day: newNeed.day, startHour: Number(newNeed.startHour), endHour: Number(newNeed.endHour) },
      honeyCost: Number(newNeed.honeyCost)
    };
    setNeeds((current) => [need, ...current]);
    setSelectedNeedId(need.id);
  }

  function recordTopMatch() {
    if (!selectedNeed || !topMatch) return;
    setLedger((current) =>
      addLedgerEntry(current, {
        giverId: topMatch.resident.id,
        receiverId: selectedNeed.requesterId,
        needId: selectedNeed.id,
        honeyUnits: selectedNeed.honeyCost,
        note: selectedNeed.title
      })
    );
    setNeeds((current) => current.map((need) => (need.id === selectedNeed.id ? { ...need, fulfilled: true } : need)));
  }

  function toggleCommitment(residentId: string) {
    setSwarm((current) => ({
      ...current,
      commitments: current.commitments.includes(residentId)
        ? current.commitments.filter((id) => id !== residentId)
        : [...current.commitments, residentId]
    }));
  }

  return (
    <main className="shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Apis mellifera × mutual aid</p>
          <h1>Apicola Hive Coordinator</h1>
          <p>
            Match neighbors to needs with waggle-dance scoring, track honey-credit reciprocity, and know when a swarm has
            enough commitments to act.
          </p>
        </div>
        <div className="score-card">
          <span>Hive health</span>
          <strong>{hiveHealth.overallScore}</strong>
          <small>/ 100</small>
        </div>
      </header>

      <section className="grid two">
        <article className="panel">
          <h2>Post a need</h2>
          <form onSubmit={submitNeed} className="form-grid">
            <label>
              Title
              <input value={newNeed.title} onChange={(event) => setNewNeed({ ...newNeed, title: event.target.value })} />
            </label>
            <label>
              Requester
              <select value={newNeed.requesterId} onChange={(event) => setNewNeed({ ...newNeed, requesterId: event.target.value })}>
                {residents.map((resident) => (
                  <option key={resident.id} value={resident.id}>
                    {resident.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Skills (comma-separated)
              <input value={newNeed.skills} onChange={(event) => setNewNeed({ ...newNeed, skills: event.target.value })} />
            </label>
            <label>
              Resources (comma-separated)
              <input value={newNeed.resources} onChange={(event) => setNewNeed({ ...newNeed, resources: event.target.value })} />
            </label>
            <label>
              Urgency
              <input type="number" min="1" max="10" value={newNeed.urgency} onChange={(event) => setNewNeed({ ...newNeed, urgency: Number(event.target.value) })} />
            </label>
            <label>
              Honey cost
              <input type="number" min="0.5" step="0.5" value={newNeed.honeyCost} onChange={(event) => setNewNeed({ ...newNeed, honeyCost: Number(event.target.value) })} />
            </label>
            <label>
              Day
              <input value={newNeed.day} onChange={(event) => setNewNeed({ ...newNeed, day: event.target.value })} />
            </label>
            <label>
              Window
              <span className="inline-inputs">
                <input type="number" min="0" max="24" value={newNeed.startHour} onChange={(event) => setNewNeed({ ...newNeed, startHour: Number(event.target.value) })} />
                <input type="number" min="0" max="24" value={newNeed.endHour} onChange={(event) => setNewNeed({ ...newNeed, endHour: Number(event.target.value) })} />
              </span>
            </label>
            <button type="submit">Send waggle dance</button>
          </form>
        </article>

        <article className="panel">
          <h2>Waggle dance matches</h2>
          <label>
            Need
            <select value={selectedNeed?.id ?? ''} onChange={(event) => setSelectedNeedId(event.target.value)}>
              {needs.map((need) => (
                <option key={need.id} value={need.id}>
                  {need.fulfilled ? '✓ ' : ''}{need.title}
                </option>
              ))}
            </select>
          </label>
          <div className="match-list">
            {matches.map((match) => (
              <div key={match.resident.id} className="match-card">
                <div>
                  <strong>{match.resident.name}</strong>
                  <p>{match.reasons.join(' • ')}</p>
                </div>
                <meter min="0" max="1" value={match.totalScore} />
                <span>{Math.round(match.totalScore * 100)}%</span>
              </div>
            ))}
          </div>
          <button onClick={recordTopMatch} disabled={!topMatch || selectedNeed?.fulfilled}>
            Record top helper + transfer honey
          </button>
        </article>
      </section>

      <section className="grid three">
        <article className="panel">
          <h2>Honey credit ledger</h2>
          <p className="big">{reciprocity.score}/100 reciprocity</p>
          {residents.map((resident) => {
            const balance = reciprocity.balances[resident.id] ?? 0;
            return (
              <div className="balance" key={resident.id}>
                <span>{resident.name}</span>
                <strong className={balance >= 0 ? 'positive' : 'negative'}>{balance.toFixed(1)} honey</strong>
              </div>
            );
          })}
          <small>Gini of honey distribution: {reciprocity.gini.toFixed(2)}</small>
        </article>

        <article className="panel">
          <h2>Swarm threshold planner</h2>
          <input value={swarm.title} onChange={(event) => setSwarm({ ...swarm, title: event.target.value })} />
          <label>
            Threshold
            <input type="number" min="1" value={swarm.threshold} onChange={(event) => setSwarm({ ...swarm, threshold: Number(event.target.value) })} />
          </label>
          <div className="commitments">
            {residents.map((resident) => (
              <label key={resident.id} className="checkbox">
                <input type="checkbox" checked={swarm.commitments.includes(resident.id)} onChange={() => toggleCommitment(resident.id)} />
                {resident.name}
              </label>
            ))}
          </div>
          <progress max="1" value={swarmReadiness.progress} />
          <p className={`status ${swarmReadiness.status}`}>{swarmReadiness.ready ? 'Swarm ready to launch' : `${swarmReadiness.missingCommitments} more commitments needed`}</p>
        </article>

        <article className="panel">
          <h2>Hive health dashboard</h2>
          <dl className="metrics">
            <div><dt>Coverage</dt><dd>{Math.round(hiveHealth.coverageRate * 100)}%</dd></div>
            <div><dt>Average match</dt><dd>{Math.round(hiveHealth.averageMatchScore * 100)}%</dd></div>
            <div><dt>Active residents</dt><dd>{Math.round(hiveHealth.activeResidentRate * 100)}%</dd></div>
            <div><dt>Urgent unmet</dt><dd>{hiveHealth.unmetUrgentNeeds.length}</dd></div>
          </dl>
          <p><strong>Bottlenecks:</strong> {hiveHealth.bottleneckSkills.length ? hiveHealth.bottleneckSkills.join(', ') : 'none'}</p>
        </article>
      </section>
    </main>
  );
}

export default App;
