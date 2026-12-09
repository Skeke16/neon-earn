import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

function App() {
  const [tab, setTab] = useState('home');
  const [me, setMe] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [proofs, setProofs] = useState({});
  const [withdrawAmount, setWithdrawAmount] = useState('5');
  const [method, setMethod] = useState('PayPal');
  const [details, setDetails] = useState('');
  const [notice, setNotice] = useState('');

  const headers = () => {
    const initData = tg?.initData || '';
    return {
      'Content-Type': 'application/json',
      ...(initData ? { 'x-telegram-init-data': initData } : {}),
      ...(!initData && import.meta.env.DEV ? { 'x-demo-user': 'local-preview' } : {})
    };
  };

  async function api(path, options = {}) {
    const response = await fetch(`${API}${path}`, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  async function refresh() {
    setBusy(true); setError('');
    try {
      const [user, taskList, entries, requests] = await Promise.all([
        api('/api/me'), api('/api/tasks'), api('/api/ledger'), api('/api/withdrawals')
      ]);
      setMe(user); setTasks(taskList); setLedger(entries); setWithdrawals(requests);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { refresh(); }, []);

  async function submitTask(id) {
    try {
      await api(`/api/tasks/${id}/submit`, { method: 'POST', body: JSON.stringify({ proof: proofs[id] || '' }) });
      setNotice('Proof sent for review.'); setProofs(p => ({ ...p, [id]: '' })); await refresh();
    } catch (e) { setNotice(e.message); }
  }

  async function requestWithdrawal(e) {
    e.preventDefault();
    try {
      await api('/api/withdrawals', { method: 'POST', body: JSON.stringify({ amount: Number(withdrawAmount), method, details }) });
      setNotice('Withdrawal request submitted for manual review.'); setDetails(''); await refresh();
    } catch (e) { setNotice(e.message); }
  }

  const money = n => `$${Number(n || 0).toFixed(2)}`;
  const firstName = me?.firstName || tg?.initDataUnsafe?.user?.first_name || 'Member';

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">✦</span><span>NEON<span className="cyan">EARN</span></span></div>
      <div className="live"><i /> LIVE</div>
    </header>

    {error && <div className="alert error">{error}{' '}<button onClick={refresh}>Retry</button></div>}
    {notice && <div className="alert" onClick={() => setNotice('')}>{notice} <span>×</span></div>}

    <main>
      {tab === 'home' && <>
        <section className="welcome"><div className="eyebrow">YOUR CONTROL CENTER</div><h1>Welcome back,<br/><span>{firstName}</span></h1><p>Complete campaigns. Earn rewards.</p></section>
        <section className="balance-card">
          <div className="card-glow" />
          <div className="muted small">AVAILABLE BALANCE</div>
          <div className="balance">{busy ? '—' : money(me?.balance)}</div>
          <div className="balance-foot"><span>USD WALLET</span><span className="chip">● VERIFIED SESSION</span></div>
        </section>
        <div className="stats">
          <div className="stat"><span>APPROVED TASKS</span><b>{me?.completed ?? '—'}</b></div>
          <div className="stat"><span>ACTIVE TASKS</span><b>{tasks.filter(t => t.user_status === 'available').length}</b></div>
        </div>
        <div className="section-head"><div><div className="eyebrow">CAMPAIGNS</div><h2>Featured tasks</h2></div><button className="text-btn" onClick={() => setTab('tasks')}>VIEW ALL ↗</button></div>
        {tasks.slice(0, 2).map(t => <TaskCard key={t.id} task={t} proof={proofs[t.id] || ''} setProof={v => setProofs(p => ({ ...p, [t.id]: v }))} submit={() => submitTask(t.id)} money={money}/>)}
      </>}

      {tab === 'tasks' && <>
        <div className="eyebrow">EARN WITH PARTNERS</div><h1 className="page-title">Available tasks<span className="cyan">.</span></h1>
        <p className="subtext">Follow each campaign brief and submit honest proof. Rewards are credited after review.</p>
        {tasks.map(t => <TaskCard key={t.id} task={t} proof={proofs[t.id] || ''} setProof={v => setProofs(p => ({ ...p, [t.id]: v }))} submit={() => submitTask(t.id)} money={money}/>)}
        {!tasks.length && <div className="empty">No campaigns available right now.</div>}
      </>}

      {tab === 'wallet' && <>
        <div className="eyebrow">YOUR FUNDS</div><h1 className="page-title">Wallet<span className="cyan">.</span></h1>
        <div className="balance-card compact"><div className="muted small">AVAILABLE BALANCE</div><div className="balance">{money(me?.balance)}</div></div>
        <form className="panel form-panel" onSubmit={requestWithdrawal}>
          <h2>Request withdrawal</h2><p className="muted">Minimum request: $5.00. Every request is manually reviewed.</p>
          <label>Amount (USD)<input type="number" min="5" step="0.01" value={withdrawAmount} onChange={e => setWithdrawAmount(e.target.value)} required /></label>
          <label>Payout method<select value={method} onChange={e => setMethod(e.target.value)}><option>PayPal</option><option>Bank transfer</option><option>USDT (TRC20)</option><option>Other</option></select></label>
          <label>Payout details<textarea value={details} onChange={e => setDetails(e.target.value)} placeholder="Your payment account / wallet details" required /></label>
          <button className="primary" type="submit">SUBMIT REQUEST ↗</button>
        </form>
        <div className="section-head"><h2>Withdrawal requests</h2></div>
        {withdrawals.map(w => <div className="list-row" key={w.id}><div><b>{money(w.amount)}</b><small>{w.method} · {new Date(w.createdAt + 'Z').toLocaleDateString()}</small></div><Status value={w.status}/></div>)}
        <div className="section-head"><h2>Transaction history</h2></div>
        {ledger.map(l => <div className="list-row" key={l.id}><div><b>{l.description}</b><small>{new Date(l.createdAt + 'Z').toLocaleDateString()}</small></div><strong className={l.amount >= 0 ? 'positive' : 'negative'}>{l.amount >= 0 ? '+' : ''}{money(l.amount)}</strong></div>)}
        {!ledger.length && <div className="empty">No transactions yet.</div>}
      </>}

      {tab === 'profile' && <>
        <div className="eyebrow">ACCOUNT</div><h1 className="page-title">Profile<span className="cyan">.</span></h1>
        <div className="panel profile-panel"><div className="avatar">{firstName.slice(0,1).toUpperCase()}</div><h2>{firstName}</h2><p className="muted">@{me?.username || 'telegram_user'}</p><div className="profile-line"><span>Telegram ID</span><b>{me?.id || '—'}</b></div><div className="profile-line"><span>Approved tasks</span><b>{me?.completed ?? 0}</b></div><div className="profile-line"><span>Account currency</span><b>USD ($)</b></div></div>
        <div className="panel"><h3>How NEON EARN works</h3><p className="muted">Choose advertiser campaigns, complete the stated action, submit proof and wait for moderator review. Approved rewards are added to your wallet.</p></div>
      </>}
    </main>

    <nav className="bottom-nav">
      <NavItem icon="⌂" label="HOME" active={tab==='home'} onClick={() => setTab('home')}/>
      <NavItem icon="▤" label="TASKS" active={tab==='tasks'} onClick={() => setTab('tasks')}/>
      <NavItem icon="＄" label="WALLET" active={tab==='wallet'} onClick={() => setTab('wallet')}/>
      <NavItem icon="◉" label="PROFILE" active={tab==='profile'} onClick={() => setTab('profile')}/>
    </nav>
  </div>;
}

function TaskCard({ task, proof, setProof, submit, money }) {
  return <article className="task-card">
    <div className="task-top"><span className="task-icon">✧</span><span className="reward">{money(task.reward)}</span></div>
    <h3>{task.title}</h3><p>{task.description}</p>
    {task.url && <a className="campaign-link" href={task.url} target="_blank" rel="noreferrer">OPEN CAMPAIGN ↗</a>}
    {task.user_status === 'available' || task.user_status === 'rejected' ? <><textarea value={proof} onChange={e => setProof(e.target.value)} placeholder="Describe what you completed or provide proof reference..." /><button className="primary" onClick={submit}>{task.user_status === 'rejected' ? 'RESUBMIT FOR REVIEW' : 'SUBMIT FOR REVIEW'}</button></> :
      <div className="task-status"><Status value={task.user_status}/></div>}
  </article>;
}
function Status({ value }) {
  const labels = { pending: 'PENDING', approved: 'APPROVED', rejected: 'REJECTED', available: 'AVAILABLE' };
  return <span className={`status ${value}`}>{labels[value] || value}</span>;
}
function NavItem({ icon, label, active, onClick }) {
  return <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick}><span>{icon}</span><small>{label}</small></button>;
}

createRoot(document.getElementById('root')).render(<App />);
