import React, { useMemo, useState } from 'react';
import { useStore } from './store.jsx';
import { Modal } from './ui.jsx';
import { TaskFields } from './Campaigns.jsx';
import { fmtINR, fmtNum, campaignName, taskStats } from './engine.js';

const COLS = [['todo', 'To do'], ['in_progress', 'In progress'], ['blocked', 'Blocked'], ['done', 'Done']];

export default function Execute({ ds, workspace, today, askCopilot }) {
  const store = useStore();
  const [edit, setEdit] = useState(null);
  const [filter, setFilter] = useState({ owner: '', initiative: '', q: '' });
  const [dragOver, setDragOver] = useState(null);
  const stats = taskStats(workspace, today);
  const tasks = useMemo(() => workspace.tasks.filter((t) => (!filter.owner || t.owner === filter.owner) && (!filter.initiative || t.initiative_id === filter.initiative) && (!filter.q || `${t.title} ${t.description}`.toLowerCase().includes(filter.q.toLowerCase()))), [workspace.tasks, filter]);
  const plan = workspace.plan || {};
  const bets = workspace.initiatives.filter((i) => i.rank);
  const kill = workspace.initiatives.find((i) => i.id === 'K');
  const budgetBase = bets.reduce((s, i) => s + (i.budget_base_inr || 0), 0);
  const visBase = bets.reduce((s, i) => s + (i.expected_visitors_base || 0), 0);
  const tasksFor = (id) => workspace.tasks.filter((t) => t.initiative_id === id);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Execute: {plan.name}</h1><p>{plan.event_dates}. Base target {fmtNum(plan.base_target_visitors)} visitors on {fmtINR(plan.base_budget_inr)}; stretch {fmtNum(plan.stretch_target_visitors)} on {fmtINR(plan.stretch_budget_inr)}. Plan figures are model estimates, not results.</p></div>
        <div className="row">
          <button className="btn" onClick={() => askCopilot('Which tasks are overdue or at risk, and what should each owner focus on this week?')}>Ask copilot for a stand-up</button>
          <button className="btn primary" onClick={() => setEdit({ title: '', description: '', owner: 'Aditi Sharma', due_date: '', priority: 'P1', kpi: '', status: 'todo', campaign_id: null, initiative_id: null })}>New task</button>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="panel kpi"><span className="k-label">Open tasks</span><span className="k-value">{stats.open}</span><span className="k-goal">{stats.total} total</span></div>
        <div className="panel kpi"><span className="k-label">Overdue</span><span className="k-value" style={{ color: stats.overdue ? 'var(--stop)' : 'inherit' }}>{stats.overdue}</span><span className="k-goal">due before {today}</span></div>
        <div className="panel kpi"><span className="k-label">Created by copilot</span><span className="k-value">{stats.ai_created}</span><span className="k-goal">confirmed by a person</span></div>
        <div className="panel kpi"><span className="k-label">Bets' expected uplift (base)</span><span className="k-value">+{fmtNum(visBase)}</span><span className="k-goal">for {fmtINR(budgetBase)}; kill list {fmtNum(kill?.expected_visitors_base)}</span></div>
      </div>

      <div className="panel">
        <header><div><h3>Ranked bets</h3><p>Ranked by expected visitors per rupee × confidence (see README). Status changes are saved and visible to the copilot.</p></div></header>
        {workspace.initiatives.map((i) => (
          <div className="bet" key={i.id}>
            <div className={`rank ${i.id === 'K' ? 'k' : ''}`}>{i.id === 'K' ? 'Cut' : i.rank}</div>
            <div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h3>{i.name}</h3>
                <div className="row">
                  <span className="small muted">Owner</span>
                  <select className="input" style={{ width: 'auto' }} value={i.owner} onChange={(e) => store.updateInitiative(i.id, { owner: e.target.value })}>{workspace.team.map((m) => <option key={m.id}>{m.name}</option>)}</select>
                  <select className="input" style={{ width: 'auto' }} value={i.status} onChange={(e) => store.updateInitiative(i.id, { status: e.target.value })}>{['planned', 'testing', 'scaling', 'paused', 'stopped', 'done'].map((s) => <option key={s}>{s}</option>)}</select>
                </div>
              </div>
              <p className="small" style={{ margin: '4px 0' }}>{i.concept}</p>
              <p className="small muted" style={{ margin: '0 0 4px' }}>Evidence: {i.evidence}</p>
              <div className="row small">
                <span className="tag">Budget {fmtINR(i.budget_base_inr)} base / {fmtINR(i.budget_stretch_inr)} stretch</span>
                <span className="tag">{i.expected_visitors_base > 0 ? '+' : ''}{fmtNum(i.expected_visitors_base)} / {i.expected_visitors_stretch > 0 ? '+' : ''}{fmtNum(i.expected_visitors_stretch)} visitors</span>
                <span className="tag">Leading indicator: {i.leading_indicator}</span>
                <span className="tag">{tasksFor(i.id).length} task{tasksFor(i.id).length === 1 ? '' : 's'}</span>
              </div>
              <div className="thr">
                <div style={{ background: 'var(--scale-soft)' }}><b>Scale</b> {i.thresholds.scale}</div>
                <div style={{ background: 'var(--fix-soft)' }}><b>Change</b> {i.thresholds.change}</div>
                <div style={{ background: 'var(--stop-soft)' }}><b>Stop</b> {i.thresholds.stop}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="panel mt">
        <header>
          <div><h3>Task board</h3><p>Drag cards between columns or open a card to edit. Every change is saved and logged.</p></div>
          <div className="row">
            <input className="input" style={{ width: 170 }} placeholder="Search tasks" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
            <select className="input" style={{ width: 'auto' }} value={filter.owner} onChange={(e) => setFilter({ ...filter, owner: e.target.value })}><option value="">All owners</option>{workspace.team.map((m) => <option key={m.id}>{m.name}</option>)}</select>
            <select className="input" style={{ width: 'auto' }} value={filter.initiative} onChange={(e) => setFilter({ ...filter, initiative: e.target.value })}><option value="">All initiatives</option>{workspace.initiatives.map((i) => <option key={i.id} value={i.id}>{i.id} {i.name}</option>)}</select>
          </div>
        </header>
        <div className="kanban">
          {COLS.map(([k, l]) => {
            const list = tasks.filter((t) => t.status === k).sort((x, y) => (x.priority || 'P9').localeCompare(y.priority || 'P9') || String(x.due_date || '9').localeCompare(String(y.due_date || '9')));
            return (
              <div key={k} className={`col ${dragOver === k ? 'drop' : ''}`} onDragOver={(e) => { e.preventDefault(); setDragOver(k); }} onDragLeave={() => setDragOver(null)} onDrop={(e) => { e.preventDefault(); setDragOver(null); const id = e.dataTransfer.getData('text/plain'); if (id) store.updateTask(id, { status: k }); }}>
                <h3><span>{l}</span><span className="muted">{list.length}</span></h3>
                {list.map((t) => {
                  const overdue = t.status !== 'done' && t.due_date && t.due_date < today;
                  return (
                    <div key={t.id} className={`card ${overdue ? 'overdue' : ''}`} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => setEdit({ ...t })} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEdit({ ...t })}>
                      <div className="title">{t.title}</div>
                      <div className="meta">
                        <span className={`prio ${t.priority}`}>{t.priority}</span>
                        <span>{t.id}</span>
                        <span>{t.owner}</span>
                        {t.due_date && <span style={{ color: overdue ? 'var(--stop)' : undefined }}>{overdue ? 'overdue ' : 'due '}{t.due_date}</span>}
                        {t.initiative_id && <span className="tag">{t.initiative_id}</span>}
                        {t.campaign_id && <span className="tag">{campaignName(ds, t.campaign_id)}</span>}
                        {t.created_by === 'ai-copilot' && <span className="tag ai">copilot</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="panel mt">
        <header><div><h3>Activity log</h3><p>Every saved change, including copilot actions confirmed by a person.</p></div></header>
        <table className="t">
          <tbody>
            {(workspace.activity || []).slice(0, 25).map((x, n) => <tr key={n}><td className="small muted" style={{ whiteSpace: 'nowrap' }}>{x.at.slice(0, 16).replace('T', ' ')}</td><td className="small">{x.actor === 'ai-copilot' ? <span className="tag ai">copilot</span> : <span className="tag">{x.actor}</span>}</td><td className="small">{x.action}</td></tr>)}
          </tbody>
        </table>
      </div>

      {edit && <TaskModal ds={ds} workspace={workspace} task={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function TaskModal({ ds, workspace, task, onClose }) {
  const store = useStore();
  const [t, setT] = useState(task);
  const isNew = !task.id;
  return (
    <Modal title={isNew ? 'New task' : `Edit ${task.id}`} onClose={onClose}>
      {task.created_by === 'ai-copilot' && <p className="small"><span className="tag ai">copilot</span> Proposed by the copilot and confirmed by a person.</p>}
      <TaskFields t={t} setT={setT} workspace={workspace} ds={ds} />
      <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
        <div className="row">
          <button className="btn primary" disabled={!t.title?.trim()} onClick={() => { if (isNew) store.addTask(t); else { const { id, ...patch } = t; store.updateTask(id, patch); } onClose(); }}>{isNew ? 'Create task' : 'Save task'}</button>
          <button className="btn" onClick={onClose}>Cancel</button>
        </div>
        {!isNew && <button className="btn danger" onClick={() => { if (window.confirm(`Delete ${task.id}?`)) { store.deleteTask(task.id); onClose(); } }}>Delete</button>}
      </div>
    </Modal>
  );
}
