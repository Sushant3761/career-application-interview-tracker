import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, clearSession, hasSession, saveSession } from './api';
import { APPLICATION_STATUSES, Application, ApplicationStatus, DashboardData, SkillGapItem } from './types';

type Envelope<T> = { success: boolean; data: T; pagination?: { total: number } };
type View = 'overview' | 'applications';
type AuthResult = { userId: string; email: string; fullName: string; accessToken: string; refreshToken: string };

const NEXT_STATUSES: Record<ApplicationStatus, ApplicationStatus[]> = {
  SAVED: ['APPLYING', 'APPLIED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  APPLYING: ['APPLIED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  APPLIED: ['OA', 'TECHNICAL_INTERVIEW', 'HR_INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  OA: ['TECHNICAL_INTERVIEW', 'HR_INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  TECHNICAL_INTERVIEW: ['HR_INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  HR_INTERVIEW: ['OFFER', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  OFFER: ['WITHDRAWN'], REJECTED: [], WITHDRAWN: [], EXPIRED: [],
};

const pretty = (value: string) => value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const shortDate = (value?: string | null) => value ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not set';

export default function App() {
  const [authenticated, setAuthenticated] = useState(hasSession());
  const [name, setName] = useState(() => sessionStorage.getItem('careeros.name') || 'Your workspace');
  const [view, setView] = useState<View>('overview');
  const [error, setError] = useState('');

  useEffect(() => {
    const expire = () => {
      clearSession();
      sessionStorage.removeItem('careeros.name');
      setAuthenticated(false);
      setError('Your session expired. Sign in again to continue.');
    };
    window.addEventListener('careeros:session-expired', expire);
    return () => window.removeEventListener('careeros:session-expired', expire);
  }, []);

  const onAuthenticated = (result: AuthResult) => {
    saveSession(result.accessToken, result.refreshToken);
    sessionStorage.setItem('careeros.name', result.fullName);
    setName(result.fullName);
    setAuthenticated(true);
    setError('');
  };

  const logout = async () => {
    try { await api.post('/auth/logout', {}); } catch { /* Clear the local session even if the API is unavailable. */ }
    clearSession();
    sessionStorage.removeItem('careeros.name');
    setAuthenticated(false);
  };

  return authenticated
    ? <Workspace name={name} view={view} onViewChange={setView} onLogout={logout} />
    : <AuthScreen onAuthenticated={onAuthenticated} initialMessage={error} />;
}

function AuthScreen({ onAuthenticated, initialMessage }: { onAuthenticated: (result: AuthResult) => void; initialMessage: string }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialMessage);

  useEffect(() => setError(initialMessage), [initialMessage]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await api.post<Envelope<AuthResult>>(`/auth/${mode === 'login' ? 'login' : 'register'}`, {
        email: email.trim(), password, ...(mode === 'register' ? { fullName: fullName.trim() } : {}),
      });
      onAuthenticated(response.data);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Sign in failed.');
    } finally { setBusy(false); }
  };

  return <main className="auth-layout">
    <section className="auth-brand">
      <div className="brand-mark">C</div>
      <span className="eyebrow">CAREEROS</span>
      <h1>Make every application count.</h1>
      <p>A clear view of the work behind your next opportunity.</p>
      <div className="auth-note"><span className="note-dot" />Your career data stays yours.</div>
    </section>
    <section className="auth-panel">
      <div className="auth-card">
        <span className="eyebrow muted">WELCOME BACK</span>
        <h2>{mode === 'login' ? 'Sign in to CareerOS' : 'Create your account'}</h2>
        <p className="subtle">{mode === 'login' ? 'Pick up where you left off.' : 'A focused space to organize your search.'}</p>
        {error && <div className="alert" role="alert">{error}</div>}
        <form onSubmit={submit} className="stack-form">
          {mode === 'register' && <label>Full name<input autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={2} /></label>}
          <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label>Password<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} /></label>
          <button className="button primary full" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        </form>
        <p className="auth-switch">{mode === 'login' ? 'New to CareerOS?' : 'Already have an account?'} <button className="text-button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></p>
      </div>
    </section>
  </main>;
}

function Workspace({ name, view, onViewChange, onLogout }: { name: string; view: View; onViewChange: (view: View) => void; onLogout: () => void }) {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<Application | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [dashboardResponse, applicationResponse] = await Promise.all([
        api.get<Envelope<DashboardData>>('/dashboard'),
        api.get<Envelope<Application[]>>('/applications?limit=100&sortBy=updatedAt&order=desc'),
      ]);
      setDashboard(dashboardResponse.data);
      setApplications(applicationResponse.data);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load your workspace.');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return search ? applications.filter((item) => `${item.companyName} ${item.roleTitle} ${item.status}`.toLowerCase().includes(search)) : applications;
  }, [applications, query]);

  const onCreated = async () => {
    setShowCreate(false);
    setNotice('Application added to your tracker.');
    await load();
  };

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="sidebar-brand"><span className="brand-mark small">C</span><span>CareerOS</span></div>
      <div className="sidebar-label">WORKSPACE</div>
      <nav aria-label="Main navigation">
        <button className={`nav-item ${view === 'overview' ? 'active' : ''}`} onClick={() => onViewChange('overview')}><span className="nav-icon">⌂</span>Overview</button>
        <button className={`nav-item ${view === 'applications' ? 'active' : ''}`} onClick={() => onViewChange('applications')}><span className="nav-icon">▤</span>Applications<span className="nav-count">{applications.length}</span></button>
      </nav>
      <div className="sidebar-bottom"><div className="user-avatar">{name.slice(0, 1).toUpperCase()}</div><div className="user-meta"><strong>{name}</strong><span>Personal workspace</span></div><button className="icon-button logout-button" title="Sign out" aria-label="Sign out" onClick={onLogout}>↗</button></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div><span className="topbar-kicker">CAREER TRACKER</span><span className="topbar-divider">/</span><span>{view === 'overview' ? 'Overview' : 'Applications'}</span></div><button className="button primary" onClick={() => setShowCreate(true)}><span>＋</span> Add application</button></header>
      <div className="page-content">
        {error && <div className="alert page-alert" role="alert">{error}<button className="text-button" onClick={() => void load()}>Retry</button></div>}
        {notice && <div className="notice" role="status">{notice}<button aria-label="Dismiss" onClick={() => setNotice('')}>×</button></div>}
        {busy && !dashboard ? <LoadingState /> : view === 'overview' ? <DashboardView dashboard={dashboard} loading={busy} onOpenApplications={() => onViewChange('applications')} /> : <ApplicationsView items={filtered} query={query} onQuery={setQuery} onSelect={setSelected} onChange={load} />}
      </div>
    </main>

    {showCreate && <ApplicationModal onClose={() => setShowCreate(false)} onSaved={onCreated} />}
    {selected && <ApplicationDetails application={selected} onClose={() => setSelected(null)} onChanged={async (message) => { setSelected(null); setNotice(message); await load(); }} />}
  </div>;
}

function DashboardView({ dashboard, loading, onOpenApplications }: { dashboard: DashboardData | null; loading: boolean; onOpenApplications: () => void }) {
  if (!dashboard && !loading) return <EmptyState title="Your overview is ready" detail="Add an application to see your search activity here." />;
  const summary = dashboard?.summary;
  const counts = summary?.statusCounts;
  const active = counts ? (counts.SAVED + counts.APPLYING + counts.APPLIED + counts.OA + counts.TECHNICAL_INTERVIEW + counts.HR_INTERVIEW) : 0;
  const statusRows = APPLICATION_STATUSES.filter((status) => (counts?.[status] ?? 0) > 0);

  return <>
    <section className="page-heading"><div><span className="eyebrow muted">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</span><h1>Your search, at a glance.</h1><p>Keep the next step visible and the details in one place.</p></div><button className="button quiet" onClick={onOpenApplications}>View applications <span>→</span></button></section>
    <section className="metric-grid" aria-label="Application statistics">
      <MetricCard label="Total applications" value={summary?.totalApplications ?? 0} icon="▤" tone="blue" foot="All tracked opportunities" />
      <MetricCard label="In progress" value={active} icon="◷" tone="amber" foot="Active stages" />
      <MetricCard label="Interviews" value={(counts?.OA ?? 0) + (counts?.TECHNICAL_INTERVIEW ?? 0) + (counts?.HR_INTERVIEW ?? 0)} icon="◉" tone="violet" foot="Online assessments and interviews" />
      <MetricCard label="Open deadlines" value={summary?.openDeadlines ?? 0} icon="⌁" tone="rose" foot="Still pending" />
    </section>
    <div className="dashboard-grid">
      <section className="panel status-panel"><PanelHeading title="Application pipeline" detail="Current status across your applications" action={onOpenApplications} actionLabel="See all" />
        {statusRows.length === 0 ? <EmptyInline text="Your application stages will appear here." /> : <div className="pipeline-list">{statusRows.map((status) => {
          const count = counts?.[status] ?? 0;
          const width = Math.max(5, Math.round((count / Math.max(summary?.totalApplications ?? 1, 1)) * 100));
          return <div className="pipeline-row" key={status}><span className="pipeline-label">{pretty(status)}</span><div className="pipeline-track"><span className={`pipeline-fill status-${status.toLowerCase()}`} style={{ width: `${width}%` }} /></div><strong>{count}</strong></div>;
        })}</div>}
        <div className="pipeline-foot"><span><i className="legend-dot" />Tracked from your records</span><span>{dashboard?.sourceType === 'SYSTEM_CALCULATED' ? 'Updated just now' : ''}</span></div>
      </section>
      <section className="panel deadline-panel"><PanelHeading title="Upcoming deadlines" detail="Your next commitments" action={onOpenApplications} actionLabel="Manage" />
        {!dashboard?.upcomingDeadlines.length ? <EmptyInline text="No upcoming deadlines. Add one from an application." /> : <div className="deadline-list">{dashboard.upcomingDeadlines.map((item) => <div className="deadline-row" key={item.id}><div className="date-tile"><strong>{new Date(item.dueAt).toLocaleDateString(undefined, { day: '2-digit' })}</strong><span>{new Date(item.dueAt).toLocaleDateString(undefined, { month: 'short' }).toUpperCase()}</span></div><div className="deadline-copy"><strong>{item.description || pretty(item.deadlineType)}</strong><span>{item.companyName} · {item.roleTitle}</span></div><span className="deadline-type">{pretty(item.deadlineType)}</span></div>)}</div>}
      </section>
    </div>
    <section className="panel activity-panel"><PanelHeading title="Recent activity" detail="A short history of changes in your tracker" />
      {!dashboard?.recentActivity.length ? <EmptyInline text="Your updates will appear here as you use the tracker." /> : <div className="activity-list">{dashboard.recentActivity.map((item, index) => <div className="activity-row" key={`${item.entityId}-${item.createdAt}-${index}`}><span className="activity-marker">{item.action === 'CREATE' ? '+' : item.action === 'DELETE' ? '−' : '↻'}</span><div><strong>{pretty(item.action)} {pretty(item.entityName)}</strong><span>{item.sourceType === 'USER_PROVIDED' ? 'Entered by you' : pretty(item.sourceType)}</span></div><time>{shortDate(item.createdAt)}</time></div>)}</div>}
    </section>
  </>;
}

function MetricCard({ label, value, icon, tone, foot }: { label: string; value: number; icon: string; tone: string; foot: string }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}>{icon}</span></div><strong className="metric-value">{value}</strong><span className="metric-foot">{foot}</span></article>;
}

function ApplicationsView({ items, query, onQuery, onSelect, onChange }: { items: Application[]; query: string; onQuery: (value: string) => void; onSelect: (application: Application) => void; onChange: () => void }) {
  const [filter, setFilter] = useState('ALL');
  const visible = filter === 'ALL' ? items : items.filter((item) => item.status === filter);
  return <>
    <section className="page-heading applications-heading"><div><span className="eyebrow muted">YOUR OPPORTUNITIES</span><h1>Applications</h1><p>Keep company details, stages, and requirements together.</p></div><span className="count-chip">{visible.length} tracked</span></section>
    <section className="panel list-panel"><div className="list-toolbar"><label className="search-box"><span>⌕</span><input aria-label="Search applications" placeholder="Search company or role" value={query} onChange={(event) => onQuery(event.target.value)} /></label><label className="filter-select"><span className="sr-only">Filter by status</span><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="ALL">All stages</option>{APPLICATION_STATUSES.map((status) => <option value={status} key={status}>{pretty(status)}</option>)}</select></label></div>
      {!visible.length ? <EmptyState title={items.length ? 'No matching applications' : 'No applications yet'} detail={items.length ? 'Try another search or status.' : 'Add your first opportunity to start building your tracker.'} /> : <div className="table-scroll"><table><thead><tr><th>COMPANY / ROLE</th><th>STATUS</th><th>DATE ADDED</th><th>NEXT DEADLINE</th><th aria-label="Actions" /></tr></thead><tbody>{visible.map((item) => <tr key={item.id} onClick={() => onSelect(item)}><td><div className="company-cell"><span className="company-avatar">{item.companyName.slice(0, 1).toUpperCase()}</span><span><strong>{item.companyName}</strong><small>{item.roleTitle}{item.location ? ` · ${item.location}` : ''}</small></span></div></td><td><StatusBadge status={item.status} /></td><td>{shortDate(item.dateSaved)}</td><td>{item.deadline ? shortDate(item.deadline) : <span className="subtle">—</span>}</td><td><button className="icon-button row-open" aria-label={`Open ${item.companyName}`} onClick={(event) => { event.stopPropagation(); onSelect(item); }}>↗</button></td></tr>)}</tbody></table></div>}
    </section>
    <p className="page-footnote">Status changes follow the tracker’s progression rules. Open an application to review requirements and eligibility.</p>
  </>;
}

function StatusBadge({ status }: { status: ApplicationStatus }) {
  return <span className={`status-badge badge-${status.toLowerCase()}`}><i />{pretty(status)}</span>;
}

function ApplicationModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ companyName: '', roleTitle: '', location: '', jobUrl: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await api.post('/applications', { ...form, location: form.location || null, jobUrl: form.jobUrl || null });
      onSaved();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save the application.'); }
    finally { setBusy(false); }
  };
  return <Modal title="Add an application" onClose={onClose}><p className="modal-intro">Start with the company and role. You can add requirements and deadlines next.</p>{error && <div className="alert" role="alert">{error}</div>}
    <form className="stack-form" onSubmit={submit}><div className="form-grid"><label>Company<input autoFocus value={form.companyName} onChange={(event) => update('companyName', event.target.value)} required maxLength={120} /></label><label>Role<input value={form.roleTitle} onChange={(event) => update('roleTitle', event.target.value)} required maxLength={120} /></label><label>Location <span className="optional">Optional</span><input value={form.location} onChange={(event) => update('location', event.target.value)} /></label><label>Job posting URL <span className="optional">Optional</span><input type="url" value={form.jobUrl} onChange={(event) => update('jobUrl', event.target.value)} /></label></div><div className="modal-actions"><button type="button" className="button quiet" onClick={onClose}>Cancel</button><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save application'}</button></div></form>
  </Modal>;
}

function ApplicationDetails({ application, onClose, onChanged }: { application: Application; onClose: () => void; onChanged: (message: string) => void }) {
  const [requirements, setRequirements] = useState<any[]>([]);
  const [result, setResult] = useState<{ kind: 'eligibility' | 'skills'; data: any } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [skill, setSkill] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');
  const [deadlineType, setDeadlineType] = useState('APPLICATION');
  const [skillsText, setSkillsText] = useState('');
  const [showProfile, setShowProfile] = useState(false);

  const loadRequirements = useCallback(async () => {
    try { const response = await api.get<Envelope<any[]>>(`/applications/${application.id}/requirements`); setRequirements(response.data); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load requirements.'); }
  }, [application.id]);
  useEffect(() => { void loadRequirements(); }, [loadRequirements]);

  const check = async (kind: 'eligibility' | 'skills') => {
    setBusy(true); setError(''); setResult(null);
    try {
      const suffix = kind === 'eligibility' ? 'eligibility' : 'skill-gap';
      const response = await api.get<Envelope<any>>(`/applications/${application.id}/${suffix}`);
      setResult({ kind, data: response.data });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not evaluate this application.'); }
    finally { setBusy(false); }
  };

  const addSkillRequirement = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    try {
      await api.post(`/applications/${application.id}/requirements`, { reqCategory: 'SKILL', reqValue: skill.trim(), operator: 'EXACT_MATCH', isMandatory: true, sourceType: 'USER_PROVIDED', humanVerified: true });
      setSkill(''); await loadRequirements(); setResult(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add the skill requirement.'); }
  };

  const addDeadline = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    try {
      await api.post('/deadlines', { applicationId: application.id, deadlineType, dueAt: new Date(deadlineDate).toISOString(), description: `${pretty(deadlineType)} for ${application.companyName}` });
      onChanged('Deadline added.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add the deadline.'); }
  };

  const updateStatus = async (status: ApplicationStatus) => {
    setError('');
    try { await api.patch(`/applications/${application.id}/status`, { status }); onChanged(`Status updated to ${pretty(status)}.`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update the status.'); }
  };

  const saveSkills = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    try {
      const profile = await api.get<Envelope<any>>('/users/me');
      await api.put('/users/me', { skillsList: skillsText.split(/[\n,;]/).map((value) => value.trim()).filter(Boolean), fullName: profile.data.fullName });
      setShowProfile(false); setResult(null); setError('');
      setResult({ kind: 'skills', data: null });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update your profile skills.'); }
  };

  const loadProfileSkills = async () => {
    try { const profile = await api.get<Envelope<any>>('/users/me'); setSkillsText(Array.isArray(profile.data.skillsList) ? profile.data.skillsList.join('\n') : ''); setShowProfile(true); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load your profile.'); }
  };

  return <Modal title={application.companyName} subtitle={application.roleTitle} onClose={onClose} wide>
    {error && <div className="alert" role="alert">{error}</div>}
    <div className="detail-status-row"><StatusBadge status={application.status} /><label className="status-change">Move to<select aria-label="Change application status" value="" onChange={(event) => event.target.value && void updateStatus(event.target.value as ApplicationStatus)}><option value="">Choose a valid stage</option>{NEXT_STATUSES[application.status].map((status) => <option value={status} key={status}>{pretty(status)}</option>)}</select></label></div>
    <div className="detail-columns"><section className="detail-section"><h3>Requirements</h3><p className="subtle">Verified facts from the job posting or your notes.</p>
      {requirements.length ? <ul className="requirement-list">{requirements.map((item) => <li key={item.id}><span className="req-category">{pretty(item.reqCategory)}</span><span>{item.reqValue}</span>{!item.humanVerified && <span className="unknown-chip">Needs review</span>}</li>)}</ul> : <EmptyInline text="No requirements added yet." />}
      <form className="inline-add" onSubmit={addSkillRequirement}><input aria-label="Skill requirement" placeholder="Add a required skill" value={skill} onChange={(event) => setSkill(event.target.value)} required /><button className="button quiet" type="submit">Add skill</button></form>
      <div className="deadline-add"><h3>Set a deadline</h3><form className="inline-add" onSubmit={addDeadline}><select aria-label="Deadline type" value={deadlineType} onChange={(event) => setDeadlineType(event.target.value)}><option value="APPLICATION">Application</option><option value="OA">Online assessment</option><option value="INTERVIEW">Interview</option><option value="DOCUMENT">Document</option></select><input aria-label="Deadline date and time" type="datetime-local" value={deadlineDate} onChange={(event) => setDeadlineDate(event.target.value)} required /><button className="button quiet" type="submit">Add</button></form></div>
      <button className="text-button profile-edit" onClick={() => void loadProfileSkills()}>Update my profile skills</button>
      {showProfile && <form onSubmit={saveSkills} className="profile-skills-form"><label>Your recorded skills<textarea rows={4} value={skillsText} onChange={(event) => setSkillsText(event.target.value)} placeholder="One skill per line" /></label><button className="button primary" type="submit">Save skills</button></form>}
    </section><section className="detail-section evaluation-section"><h3>Evaluate fit</h3><p className="subtle">Results use only your recorded profile and verified requirements.</p>
      <div className="evaluation-actions"><button className="button quiet" disabled={busy} onClick={() => void check('eligibility')}>Check eligibility</button><button className="button primary" disabled={busy} onClick={() => void check('skills')}>Analyze skill gap</button></div>
      {busy && <div className="inline-loading">Evaluating…</div>}
      {result?.kind === 'eligibility' && <EligibilityResult data={result.data} />}
      {result?.kind === 'skills' && result.data && <SkillResult data={result.data} />}
      {result?.kind === 'skills' && !result.data && <div className="notice compact">Profile skills saved. Run the analysis again to refresh this result.</div>}
    </section></div>
    <div className="detail-meta"><span>Added {shortDate(application.dateSaved)}</span><span>Next deadline {shortDate(application.deadline)}</span>{application.jobUrl && <a href={application.jobUrl} target="_blank" rel="noreferrer">Open job posting ↗</a>}</div>
  </Modal>;
}

function EligibilityResult({ data }: { data: any }) {
  const summary = data.summary || {};
  const count = summary.metCount ?? summary.metRequirements ?? data.metRequirements?.length ?? 0;
  return <div className="result-card"><span className={`result-state result-${String(data.result || 'UNKNOWN').toLowerCase()}`}>{pretty(data.result || 'UNKNOWN')}</span><p>{data.reason || 'Based on the profile information and verified requirements available.'}</p><div className="result-counts"><span>Met <strong>{typeof count === 'number' ? count : '—'}</strong></span><span>Missing <strong>{data.missingRequirements?.length ?? 0}</strong></span><span>Unclear <strong>{data.unclearRequirements?.length ?? 0}</strong></span></div></div>;
}

function SkillResult({ data }: { data: any }) {
  const items: SkillGapItem[] = ['matched', 'partiallyMatched', 'missing', 'unknown'].flatMap((key) => (data[key] || []).map((item: SkillGapItem) => item));
  if (!items.length) return <div className="empty-inline">No skill requirements have been recorded for this application.</div>;
  return <div className="skill-results"><div className="result-counts"><span>Matched <strong>{data.summary.matchedCount}</strong></span><span>Partial <strong>{data.summary.partiallyMatchedCount}</strong></span><span>Missing <strong>{data.summary.missingCount}</strong></span><span>Unknown <strong>{data.summary.unknownCount}</strong></span></div>{items.map((item) => <div className="skill-result-row" key={item.requirementId}><span className={`skill-status status-text-${item.status.toLowerCase()}`}>{pretty(item.status)}</span><strong>{item.skillName}</strong><small>{item.userEvidence?.join(', ') || item.reason}</small></div>)}</div>;
}

function Modal({ title, subtitle, onClose, wide = false, children }: { title: string; subtitle?: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`modal-card ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><header className="modal-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button modal-close" onClick={onClose} aria-label="Close dialog">×</button></header>{children}</section></div>;
}

function PanelHeading({ title, detail, action, actionLabel }: { title: string; detail: string; action?: () => void; actionLabel?: string }) {
  return <div className="panel-heading"><div><h2>{title}</h2><p>{detail}</p></div>{action && <button className="text-button" onClick={action}>{actionLabel} →</button>}</div>;
}

function EmptyInline({ text }: { text: string }) { return <div className="empty-inline">{text}</div>; }
function EmptyState({ title, detail }: { title: string; detail: string }) { return <div className="empty-state"><span className="empty-art">✳</span><h2>{title}</h2><p>{detail}</p></div>; }
function LoadingState() { return <div className="loading-state"><span className="loader" />Loading your workspace…</div>; }
