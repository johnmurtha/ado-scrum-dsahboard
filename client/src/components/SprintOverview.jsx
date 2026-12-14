import React, { useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ComposedChart,
  Bar,
} from 'recharts';
import { exportCsv, exportPng } from '../utils/exports.js';

function shortDay(key) {
  return new Date(key + 'T00:00:00.000Z').toLocaleDateString('en-US', {
    month: 'numeric',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function pct(v) {
  return v == null ? '—' : `${v}%`;
}

function fmt(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function isUnassigned(name) {
  return String(name || '').trim().toLowerCase() === 'unassigned';
}

function PersonSprintCard({ person, staleDays }) {
  const [hoverIndex, setHoverIndex] = useState(null);
  const hovered = hoverIndex == null ? null : person.series[hoverIndex] || null;
  const taskRows = hovered?.tasks || [];
  const offSprintRows = hovered?.offSprintTasks || [];
  const staleCount = person.metrics.staleImpededCount || 0;
  const staleTasks = person.metrics.staleImpededTasks || [];
  const staleTitle = staleCount
    ? `Impeded tasks with no update in more than ${staleDays} business ${staleDays === 1 ? 'day' : 'days'}:\n${staleTasks
      .map((t) => `#${t.id} ${t.title} — ${t.daysSinceUpdate} business days since update`)
      .join('\n')}`
    : `No impeded tasks have gone more than ${staleDays} business ${staleDays === 1 ? 'day' : 'days'} without an update.`;

  return (
    <div className="person-card">
      <div className="person-card-head">
        <h4>{person.name}</h4>
        <span className="pill">{pct(person.metrics.burnEfficiencyPct)} burn eff</span>
      </div>

      <div className="person-mini-metrics">
        <div><span className="muted">Cap/day</span><strong>{fmt(person.metrics.capacityPerDay)}</strong></div>
        <div><span className="muted">Worked</span><strong>{fmt(person.metrics.workedToDate)}h</strong></div>
        <div><span className="muted">Burned</span><strong>{fmt(person.metrics.burnedToDate)}h</strong></div>
        <div title="Hours added by increasing Remaining Work on a task"><span className="muted">Added</span><strong>{fmt(person.metrics.addedToDate)}h</strong></div>
        <div><span className="muted">Impeded</span><strong>{fmt(person.metrics.impededToday)}h</strong></div>
        <div className={staleCount > 0 ? 'stale-impediment' : ''} title={staleTitle}>
          <span className="muted">Stale &gt;{staleDays} bus. {staleDays === 1 ? 'day' : 'days'}</span>
          <strong>{staleCount}</strong>
        </div>
        <div><span className="muted">Remaining</span><strong>{person.metrics.remainingToday == null ? '—' : `${fmt(person.metrics.remainingToday)}h`}</strong></div>
        <div><span className="muted">Completed</span><strong>{fmt(person.metrics.completedToDate)}h</strong></div>
        <div><span className="muted">Avg worked/day</span><strong>{fmt(person.metrics.avgWorkedPerDay)}h</strong></div>
        <div><span className="muted">Avg burned/day</span><strong>{fmt(person.metrics.avgBurnedPerDay)}h</strong></div>
      </div>

      <div className="person-chart">
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart
            data={person.series}
            margin={{ top: 5, right: 10, bottom: 0, left: 0 }}
            onMouseMove={(state) => {
              if (state?.isTooltipActive && typeof state.activeTooltipIndex === 'number') {
                setHoverIndex(state.activeTooltipIndex);
              }
            }}
            onMouseLeave={() => setHoverIndex(null)}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <Bar dataKey="worked" name="Worked/day" fill="#93c5fd" />
            <Bar dataKey="burned" name="Burned/day" fill="#fdba74" />
            <Bar dataKey="added" name="Added/day" fill="#f87171" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="person-hover-tasks">
        <div className="person-hover-title">
          Day details {hovered ? `(${hovered.label})` : ''}
        </div>
        {!hovered && <div className="muted">Hover a chart day to see which tasks were worked/burned.</div>}
        {hovered && !taskRows.length && !offSprintRows.length && <div className="muted">No worked/burned task changes on this day.</div>}
        {hovered && taskRows.length > 0 && (
          <ul className="task-activity-list">
            {taskRows.map((t) => (
              <li key={`${t.id}-${hovered.day}`}>
                <span className="task-activity-name">#{t.id} {t.title}</span>
                <span className="task-activity-hours">W {fmt(t.worked)}h · B {fmt(t.burned)}h{t.added > 0 ? ` · +${fmt(t.added)}h added` : ''} · R {t.remaining == null ? '—' : `${fmt(t.remaining)}h`}</span>
              </li>
            ))}
          </ul>
        )}
        {hovered && offSprintRows.length > 0 && (
          <ul className="task-activity-list">
            {offSprintRows.map((t) => (
              <li key={`off-${t.id}-${hovered.day}`} className="task-activity-off">
                <span className="task-activity-name">
                  #{t.id} {t.title}
                </span>
                <span className="task-activity-hours">W {fmt(t.worked)}h · B {fmt(t.burned)}h · R {t.remaining == null ? '—' : `${fmt(t.remaining)}h`}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function SprintOverview({ dashboard }) {
  const teamChartRef = useRef(null);
  if (!dashboard) return null;

  const {
    teamMetrics,
    personMetrics = [],
    burndown,
    dailyHours,
    personDayTaskActivity,
    offSprintWork,
    offSprintDayTaskActivity,
    storyPoints,
  } = dashboard;
  const staleImpedimentDays = teamMetrics?.staleImpedimentDays ?? 1;
  const teamLineData = useMemo(() => {
    const base = burndown?.team || [];
    const dayCapacity = (dashboard.workingDays || []).map((_, i) =>
      (dailyHours?.people || []).reduce((sum, person) => sum + (person.cells?.[i]?.capacity || 0), 0),
    );
    let remainingCapacity = dayCapacity.reduce((sum, v) => sum + v, 0);
    return base.map((d, i) => {
      remainingCapacity = Math.max(0, remainingCapacity - (dayCapacity[i] || 0));
      return { ...d, label: shortDay(d.day), availableCapacity: fmt(remainingCapacity) };
    });
  }, [burndown?.team, dashboard.workingDays, dailyHours?.people]);

  const peopleCards = useMemo(() => {
    const byMetricName = new Map(personMetrics.map((p) => [p.name, p]));
    const byDailyName = new Map((dailyHours?.people || []).map((p) => [p.name, p]));
    const sourcePeople = dailyHours?.people || [];

    return sourcePeople
      .map((p) => {
        if (isUnassigned(p.name)) return null;
        const metrics = byMetricName.get(p.name);
        const daily = byDailyName.get(p.name);
        if (!metrics) return null;
        const series = (dashboard.workingDays || []).map((day, i) => ({
          day,
          label: shortDay(day),
          worked: daily?.cells?.[i]?.worked ?? 0,
          burned: daily?.cells?.[i]?.burned ?? 0,
          added: daily?.cells?.[i]?.added ?? 0,
          tasks: personDayTaskActivity?.[p.name]?.[day] || [],
          offSprintTasks: offSprintDayTaskActivity?.[p.name]?.[day] || [],
        }));
        return { name: p.name, metrics, series };
      })
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [dashboard.workingDays, dailyHours?.people, personMetrics, personDayTaskActivity, offSprintDayTaskActivity]);

  function exportTeamCsv() {
    const rows = [
      ['Day', 'Remaining', 'Unassigned', 'Ideal', 'Available capacity'],
      ...teamLineData.map((d) => [d.day, d.remaining, d.unassigned, d.ideal, d.availableCapacity]),
    ];
    exportCsv('team-burndown.csv', rows);
  }

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <h3>Team Sprint Analytics</h3>
        </div>
        <div className="metric-grid">
          <div className="metric-card"><div className="metric-label">Planned story points</div><div className="metric-value">{storyPoints?.planned ?? '—'}</div></div>
          <div className="metric-card"><div className="metric-label">Completed story points (to date)</div><div className="metric-value">{storyPoints?.completedToDate ?? '—'}</div></div>
          <div className="metric-card">
            <div className="metric-label">
              Velocity (previous sprint){storyPoints?.previousSprintName ? ` · ${storyPoints.previousSprintName}` : ''}
            </div>
            <div className="metric-value">{storyPoints?.velocityPreviousSprint ?? '—'}</div>
          </div>
          <div className="metric-card"><div className="metric-label">Working days elapsed</div><div className="metric-value">{teamMetrics?.elapsedWorkingDays}/{teamMetrics?.totalWorkingDays}</div></div>
          <div className="metric-card"><div className="metric-label">Working days remaining</div><div className="metric-value">{teamMetrics?.remainingWorkingDays ?? '—'}</div></div>
          <div className="metric-card"><div className="metric-label">Active contributors</div><div className="metric-value">{teamMetrics?.contributorsActive ?? '—'}</div></div>
          <div className="metric-card"><div className="metric-label">Worked to date</div><div className="metric-value">{fmt(teamMetrics?.workedToDate)}h</div></div>
          <div className="metric-card"><div className="metric-label">Burned to date</div><div className="metric-value">{fmt(teamMetrics?.burnedToDate)}h</div></div>
          <div className="metric-card"><div className="metric-label">Remaining today</div><div className="metric-value">{teamMetrics?.remainingToday == null ? '—' : `${fmt(teamMetrics?.remainingToday)}h`}</div></div>
          <div className="metric-card"><div className="metric-label">Burn efficiency</div><div className="metric-value">{pct(teamMetrics?.burnEfficiencyPct)}</div></div>
          <div className="metric-card"><div className="metric-label">Scope added to date</div><div className="metric-value">{fmt(teamMetrics?.scopeAddedToDate)}h</div></div>
          <div className="metric-card"><div className="metric-label">Scope removed to date</div><div className="metric-value">{fmt(teamMetrics?.scopeRemovedToDate)}h</div></div>
          <div className="metric-card"><div className="metric-label">Worked outside sprint</div><div className="metric-value">{fmt(offSprintWork?.totals?.worked)}h</div></div>
          <div className="metric-card"><div className="metric-label">Outside-sprint tasks worked</div><div className="metric-value">{offSprintWork?.totals?.taskCount || 0}</div></div>
          {offSprintWork?.skippedOnDayOne && (
            <div className="metric-card">
              <div className="metric-label">Outside-sprint watcher</div>
              <div className="metric-value">Skipped (day 1)</div>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h3>Team Burndown</h3>
          <div className="btn-row">
            <button onClick={exportTeamCsv}>CSV</button>
            <button onClick={() => exportPng(teamChartRef.current, 'team-burndown.png')}>PNG</button>
          </div>
        </div>
        <div ref={teamChartRef} className="chart-box">
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart data={teamLineData} margin={{ top: 10, right: 20, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} label={{ value: 'Hours', angle: -90, position: 'insideLeft', fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="remaining" name="Remaining" stroke="#2563eb" strokeWidth={2} dot={{ r: 2 }} />
              <Area
                type="monotone"
                dataKey="unassigned"
                name="Unassigned work"
                stroke="#f59e0b"
                fill="#fbbf24"
                fillOpacity={0.2}
                strokeWidth={1.8}
              />
              <Line
                type="monotone"
                dataKey="availableCapacity"
                name="Available capacity"
                stroke="#4ade80"
                strokeOpacity={0.7}
                strokeWidth={1.5}
                dot={false}
              />
              <Line type="monotone" dataKey="ideal" name="Ideal" stroke="#9ca3af" strokeDasharray="6 4" dot={false} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h3>Per-Person Sprint Cards <span className="muted">({peopleCards.length})</span></h3>
        </div>
        <div className="person-card-grid">
          {peopleCards.map((p) => (
            <PersonSprintCard key={p.name} person={p} staleDays={staleImpedimentDays} />
          ))}
          {!peopleCards.length && (
            <div className="muted">No person sprint metrics available for this team/iteration yet.</div>
          )}
        </div>
      </div>
    </div>
  );
}
