import htm from 'https://unpkg.com/htm@3.1.1/dist/htm.module.js';

const { useEffect, useState, useMemo } = React;
const html = htm.bind(React.createElement);

function Chip({ label, selected, onToggle, keyProp }) {
    return html`<button
        key=${keyProp}
        className=${`chip ${selected ? 'chip--selected' : ''}`}
        onClick=${onToggle}
        type="button"
    >${label}</button>`;
}

function Section({ title, children }) {
    return html`<section className="section">
        <h2>${title}</h2>
        ${children}
    </section>`;
}

function useFetch(url) {
    const [data, setData] = useState(null);
    useEffect(() => {
        let cancel = false;
        fetch(url).then(r => r.json()).then(j => { if (!cancel) setData(j); });
        return () => { cancel = true; };
    }, [url]);
    return data;
}

function renderBarRow(label, value, colorClass) {
    const pct = Math.max(0, Math.min(100, Math.round(value)));
    return html`<div style=${{ margin: '6px 0' }}>
        <div style=${{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--muted)' }}>
            <span>${label}</span>
            <span>${pct}%</span>
        </div>
        <div className=${`bar ${colorClass||''}`}>
            <div className="bar__fill" style=${{ width: pct + '%' }}></div>
        </div>
    </div>`;
}

function Navbar({ current, onNavigate, user, onLogout }) {
    const links = [
        { id: 'home', label: 'Home' },
        { id: 'about', label: 'About' }
    ];
    return html`<nav className="nav">
        <div className="nav__left">
            <div className="brand-logo" aria-label="logo"></div>
        </div>
        <div className="nav__center">
            ${links.map(l => html`<a key=${l.id} href="#${l.id}" className=${`nav__link ${current===l.id?'nav__link--active':''}`}>${l.label}</a>`)}
        </div>
        <div className="nav__right">
            ${!user ? html`<a href="#login" className="button button--ghost">Log in</a>
                <a href="#signup" className="button button--primary">Sign up</a>` : html`<div className="nav__user">
                <span className="nav__user__name">${user?.name || user?.email}</span>
                <button className="button" onClick=${onLogout}>Log out</button>
            </div>`}
        </div>
    </nav>`;
}

function App() {
    const skillsData = useFetch('/api/skills');
    const rolesData = useFetch('/api/roles');
    const allSkills = skillsData?.skills ?? [];
    const allRoles = rolesData?.roles ?? [];

    const [userSkills, setUserSkills] = useState([]);
    const [interests, setInterests] = useState([]);
    const [timePerWeekHours, setTimePerWeekHours] = useState(5);
    const [skillsInput, setSkillsInput] = useState('');
    const [roleInput, setRoleInput] = useState('');
    const [skillLiveSugs, setSkillLiveSugs] = useState([]);
    const [roleLiveSugs, setRoleLiveSugs] = useState([]);
    const [result, setResult] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [skillHints, setSkillHints] = useState([]); // [{input, suggestion}]
    const [roleHint, setRoleHint] = useState('');
    const [route, setRoute] = useState((location.hash || '#home').replace('#',''));
    const [authToken, setAuthToken] = useState(localStorage.getItem('scg_token') || '');
    const [currentUser, setCurrentUser] = useState(null);

    useEffect(() => {
        const onHash = () => setRoute((location.hash || '#home').replace('#',''));
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);

    useEffect(() => {
        if (!authToken) { setCurrentUser(null); return; }
        fetch('/api/me', { headers: { 'Authorization': 'Bearer ' + authToken } })
            .then(r => r.ok ? r.json() : Promise.reject())
            .then(j => setCurrentUser(j.user))
            .catch(() => setCurrentUser(null));
    }, [authToken]);

    function toggle(arr, value) {
        return arr.includes(value) ? arr.filter(v => v !== value) : [...arr, value];
    }

    // simple string distance for suggestions
    function distance(a, b) {
        a = (a||'').toLowerCase(); b = (b||'').toLowerCase();
        const dp = Array.from({length: a.length+1}, (_,i)=>Array(b.length+1).fill(0));
        for (let i=0;i<=a.length;i++) dp[i][0]=i;
        for (let j=0;j<=b.length;j++) dp[0][j]=j;
        for (let i=1;i<=a.length;i++) {
            for (let j=1;j<=b.length;j++) {
                const cost = a[i-1]===b[j-1]?0:1;
                dp[i][j] = Math.min(dp[i-1][j]+1, dp[i][j-1]+1, dp[i-1][j-1]+cost);
            }
        }
        return dp[a.length][b.length];
    }

    function suggestClosest(term, options) {
        if (!term) return '';
        let best = ''; let bestScore = Infinity;
        options.forEach(opt => {
            const d = distance(term, opt.toLowerCase());
            if (d < bestScore) { bestScore = d; best = opt; }
        });
        return bestScore <= 3 ? best : '';
    }

    function suggestMany(term, options, limit = 5) {
        if (!term) return [];
        return options
            .map(o => ({ o, d: distance(term, o.toLowerCase()) }))
            .sort((a,b)=> a.d - b.d)
            .filter(x => x.d <= 3)
            .slice(0, limit)
            .map(x => x.o);
    }

    function submitAnalysis(e) {
        e?.preventDefault?.();
        setError('');
        setSkillHints([]);
        setRoleHint('');
        // Parse inputs
        const parsedSkills = (skillsInput || '')
            .split(',')
            .map(s => s.trim().toLowerCase())
            .filter(Boolean);
        // Map role input to a known role id by title; fall back to id if it matches
        const roleTitleMap = new Map(allRoles.map(r => [r.title.toLowerCase(), r.id]));
        const typedRole = (roleInput || '').trim().toLowerCase();
        const resolvedRoleId = roleTitleMap.get(typedRole) || allRoles.find(r => r.id === typedRole)?.id || '';

        // Spell suggestions for skills
        const catalogLabels = (skillsData?.skills || []).map(s => s.label);
        const unknown = parsedSkills.filter(sk => !(skillsData?.skills || []).some(s => s.id === sk || s.label.toLowerCase() === sk));
        if (unknown.length) {
            const hints = unknown.map(u => ({ input: u, suggestion: suggestClosest(u, catalogLabels) }));
            setSkillHints(hints.filter(h => h.suggestion));
        }

        // Role suggestion if invalid
        if (!resolvedRoleId) {
            const titles = (rolesData?.roles || []).map(r => r.title);
            const guess = suggestClosest(typedRole, titles);
            if (guess) setRoleHint(guess);
        }

        if (parsedSkills.length < 3) { setError('Enter at least 3 skills (comma-separated).'); return; }
        if (!resolvedRoleId) { setError('Enter a valid role (pick from suggestions).'); return; }
        if (!timePerWeekHours || Number(timePerWeekHours) <= 0) { setError('Enter a positive number of hours/week.'); return; }

        setUserSkills(parsedSkills);
        setInterests([resolvedRoleId]);
        setSubmitting(true);
        fetch('/api/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userSkills: parsedSkills, interests: [resolvedRoleId], timePerWeekHours })
        }).then(r => {
            if (!r.ok) throw new Error('Request failed');
            return r.json();
        }).then(json => setResult(json)).catch(() => setError('Failed to analyze. Please try again.')).finally(() => setSubmitting(false));
    }

    function quickFillDemo() {
        const demoSkills = ['javascript','react','html','css'];
        const demoRoles = ['frontend-engineer'];
        setUserSkills(demoSkills);
        setInterests(demoRoles);
        setTimePerWeekHours(6);
    }

    function HomePage() {
        return html`<div>
            <header className="header">
                <h1>Smart Career Guidance</h1>
                <p>Signal-driven career pathways with skill-gap analysis and a 90-day plan.</p>
            </header>

        ${Section({
            title: '1) Your Skills (comma-separated)',
            children: html`<div className="stack">
                <input
                    type="text"
                    placeholder="e.g., JavaScript, React, HTML"
                    value=${skillsInput}
                    onInput=${e => {
                        const raw = e.target.value || '';
                        // Allow letters, spaces, and commas only (no digits)
                        const sanitized = raw.replace(/[^a-zA-Z ,]/g, '');
                        setSkillsInput(sanitized);
                        const last = sanitized.split(',').pop().trim().toLowerCase();
                        const catalog = (skillsData?.skills || []).map(s => s.label);
                        setSkillLiveSugs(last && last.length >= 2 ? catalog.map(s=>s).filter(Boolean).length ? suggestMany(last, catalog) : [] : []);
                    }}
                />
                <div className="meter">Required. Separate skills with commas. Only letters and ',' allowed.</div>
                ${skillLiveSugs.length ? html`<div className="ta__list">
                    ${skillLiveSugs.map(s => html`<div className="ta__item" key=${s} onMouseDown=${() => {
                        const parts = (skillsInput||'').split(',');
                        parts[parts.length-1] = ' ' + s;
                        const next = parts.join(',').replace(/^\s+/, '').replace(/\s+,/g, ',');
                        setSkillsInput(next);
                        setSkillLiveSugs([]);
                    }}>${s}</div>`) }
                </div>` : ''}
                ${skillHints.length ? html`<div className="meter">Did you mean: ${skillHints.map(h => html`<span key=${h.input}><strong>${h.input}</strong> → ${h.suggestion}</span>`).reduce((acc, el, i) => acc.concat(i? [', ', el]: [el]), [])}</div>` : ''}
            </div>`
        })}

        ${Section({
            title: '2) Target Role (exact title)',
            children: html`<div className="stack">
                <input
                    type="text"
                    placeholder="e.g., Frontend Engineer"
                    list="roles-list"
                    value=${roleInput}
                    onInput=${e => {
                        const raw = e.target.value || '';
                        // Allow letters, spaces, and commas only; disallow digits
                        const sanitized = raw.replace(/[^a-zA-Z ,]/g, '');
                        setRoleInput(sanitized);
                        const term = sanitized.trim().toLowerCase();
                        const titles = (rolesData?.roles || []).map(r => r.title);
                        setRoleLiveSugs(term && term.length >= 2 ? suggestMany(term, titles) : []);
                    }}
                />
                <datalist id="roles-list">
                    ${allRoles.map(r => html`<option value=${r.title} key=${r.id}></option>`) }
                </datalist>
                <div className="meter">Required. Choose one role. Only letters and ',' allowed.</div>
                ${roleLiveSugs.length ? html`<div className="ta__list">
                    ${roleLiveSugs.map(t => html`<div className="ta__item" key=${t} onMouseDown=${() => { setRoleInput(t); setRoleLiveSugs([]); }}>${t}</div>`) }
                </div>` : ''}
                ${roleHint ? html`<div className="meter">Did you mean: <strong>${roleHint}</strong></div>` : ''}
            </div>`
        })}

        ${Section({
            title: '3) Time You Can Invest (hours/week)',
            children: html`<input
                type="number"
                min="1"
                max="40"
                step="1"
                placeholder="e.g., 6"
                value=${timePerWeekHours}
                onInput=${e => setTimePerWeekHours(Number(e.target.value || 0))}
            />
            <div className="meter">Required. Enter hours/week.</div>`
        })}



        <div className="actions">
            <button className="primary" onClick=${submitAnalysis} disabled=${submitting}>
                ${submitting ? 'Analyzing…' : 'Get Recommendations'}
            </button>
            
        </div>

        ${error ? html`<div className="card" style=${{ borderColor: '#3b1a1a', background: '#1a0f0f', color: '#ffb4b4' }}>${error}</div>` : ''}

        ${result && Array.isArray(result.topMatches) && result.topMatches.length ? html`<div className="results">
            <h2>Recommendation</h2>
            ${(() => {
                const selectedId = interests?.[0];
                const chosen = result.topMatches.find(m => m.id === selectedId) || result.topMatches[0];
                if (!chosen) return '';
                const totalGaps = (chosen.missingCore?.length || 0) + (chosen.missingAdjacent?.length || 0);
                const corePct = totalGaps ? (chosen.missingCore.length/totalGaps)*100 : 0;
                const adjPct = totalGaps ? (chosen.missingAdjacent.length/totalGaps)*100 : 0;
                return html`<div>
                    <div className="card">
                        <h3>Dashboard</h3>
                        <div>
                            ${renderBarRow(chosen.title + ' (Fit)', chosen.score*100)}
                            <div style=${{ marginTop: '12px' }}>
                                <strong>${chosen.title} gap mix</strong>
                                ${renderBarRow('Core gaps', corePct, 'bar--orange')}
                                ${renderBarRow('Adjacent gaps', adjPct, 'bar--green')}
                            </div>
                        </div>
                    </div>
                    <div className="card" key=${chosen.id}>
                        <div className="card__header">
                            <h3>${chosen.title}</h3>
                            <div className="score">Fit: ${(chosen.score * 100).toFixed(0)}%</div>
                        </div>
                        <div className="meta">
                            <span>Demand: ${(chosen.demandIndex * 100).toFixed(0)}%</span>
                        </div>
                        <div className="gaps">
                            <strong>Core gaps:</strong> ${chosen.missingCore.length ? chosen.missingCore.join(', ') : 'None'}<br/>
                            <strong>Adjacent gaps:</strong> ${chosen.missingAdjacent.length ? chosen.missingAdjacent.join(', ') : 'None'}
                        </div>
                        <div className="plan">
                            <h4>90-day Plan (${chosen.plan.hoursPerWeek} hrs/week)</h4>
                            <div className="plan__blocks">
                                ${chosen.plan.blocks.map(b => html`<div className="plan__block" key=${b.label}>
                                    <div className="plan__label">${b.label}</div>
                                    <ul>
                                        ${b.items.length ? b.items.map(it => html`<li key=${it}>${it}</li>`) : html`<li key="fallback">Consolidate fundamentals and build a portfolio project</li>`}
                                    </ul>
                                </div>`) }
                            </div>
                            ${(() => {
                                const steps = [];
                                if (chosen.missingCore.length) steps.push(`Master core: ${chosen.missingCore.join(', ')}`);
                                if (chosen.missingAdjacent.length) steps.push(`Add adjacent skills: ${chosen.missingAdjacent.join(', ')}`);
                                steps.push('Build 1 portfolio project demonstrating end-to-end skills.');
                                steps.push('Write weekly learnings; refine resume keywords to match role.');
                                steps.push('Apply to 3–5 roles/week; iterate based on feedback.');
                                // Topic roadmap with starting points and driving guide
                                const topicStart = chosen.missingCore.length ? chosen.missingCore[0] : 'fundamentals';
                                const roadmap = [
                                    { title: 'Start here', desc: `Begin with ${topicStart}. Learn basics from official docs. Practice daily with 30–60 min focused sessions.` },
                                    { title: 'Drive with projects', desc: 'Build a small project weekly. Each should have setup, core feature, testing, and a README with learnings.' },
                                    { title: 'Level up', desc: `Tackle adjacent skills next: ${chosen.missingAdjacent.slice(0,3).join(', ') || 'job-readiness topics'}. Use them in your projects.` },
                                    { title: 'Validate & iterate', desc: 'Take a timed mock task. Identify gaps, write down fixes, and update your plan. Repeat bi-weekly.' },
                                ];
                                return html`<div style=${{ marginTop: '10px' }}>
                                    <h4>Step-by-step upgrade</h4>
                                    <ol>
                                        ${steps.map((s,i)=> html`<li key=${'s'+i}>${s}</li>`) }
                                    </ol>
                                    <h4 style=${{ marginTop: '10px' }}>Detailed topics roadmap</h4>
                                    <ul>
                                        ${roadmap.map((r,i)=> html`<li key=${'r'+i}><strong>${r.title}:</strong> ${r.desc}</li>`) }
                                    </ul>
                                </div>`;
                            })()}
                        </div>
                    </div>
                </div>`;
            })()}
        </div>` : ''}
        </div>`;
    }

    function AboutPage() {
        return html`<div className="page">
            <h2>About</h2>
            <div className="card">
                <h3>What is Smart Career Guidance?</h3>
                <p>It’s a lightweight advisor that turns your current skills and a target role into a measurable fit score, a gap breakdown, and a focused 90‑day plan.</p>
            </div>
            <div className="card">
                <h3>How it works</h3>
                <ul>
                    <li>Compares your skills to each role’s core and adjacent skills using similarity scoring.</li>
                    <li>Weights by labor signals like demand index and your available time per week.</li>
                    <li>Builds a 12‑week roadmap grouped in 3 blocks with concrete topics.</li>
                    <li>Optional resume tools: outline suggestions and two‑resume comparison by keyword coverage and structure.</li>
                </ul>
            </div>
            <div className="card">
                <h3>Main features</h3>
                <ul>
                    <li>Role fit dashboard with core vs. adjacent gap mix</li>
                    <li>Actionable, time‑bounded 90‑day plan</li>
                    <li>Spelling‑aware inputs with live suggestions</li>
                    <li>Simple signup/login to save a session token locally</li>
                </ul>
            </div>
            <div className="card">
                <h3>Get started</h3>
                <ol>
                    <li>Enter at least three skills and pick a target role.</li>
                    <li>Choose weekly time you can invest; generate recommendations.</li>
                    <li>Follow the plan blocks; build one portfolio project; iterate weekly.</li>
                </ol>
            </div>
            <div className="card">
                <h3>Privacy note</h3>
                <p>This demo uses an in‑memory server; no data is persisted. Tokens are stored only in your browser’s localStorage.</p>
            </div>
        </div>`;
    }

    function SignupPage() {
        const [name, setName] = useState('');
        const [email, setEmail] = useState('');
        const [password, setPassword] = useState('');
        const [err, setErr] = useState('');
        const [loading, setLoading] = useState(false);
        function submit(e){
            e?.preventDefault?.(); setErr('');
            if (!name || !email || !password) { setErr('All fields required.'); return; }
            setLoading(true);
            fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, password }) })
                .then(r => r.ok ? r.json() : r.json().then(j=>Promise.reject(j)))
                .then(j => { localStorage.setItem('scg_token', j.token); setAuthToken(j.token); location.hash = '#home'; })
                .catch(j => setErr(j?.error || 'Signup failed'))
                .finally(()=> setLoading(false));
        }
        return html`<div className="page narrow">
            <h2>Create your account</h2>
            <form className="form-grid" onSubmit=${submit}>
                <label>Name<input type="text" value=${name} onInput=${e=>setName(e.target.value)} /></label>
                <label>Email<input type="text" value=${email} onInput=${e=>setEmail(e.target.value)} /></label>
                <label>Password<input type="password" value=${password} onInput=${e=>setPassword(e.target.value)} /></label>
                ${err ? html`<div className="card" style=${{color:'#ffb4b4', background:'#1a0f0f', borderColor:'#3b1a1a'}}>${err}</div>` : ''}
                <div className="actions"><button className="button button--primary" disabled=${loading} type="submit">${loading?'Creating…':'Sign up'}</button></div>
            </form>
        </div>`;
    }

    function LoginPage() {
        const [email, setEmail] = useState('');
        const [password, setPassword] = useState('');
        const [err, setErr] = useState('');
        const [loading, setLoading] = useState(false);
        function submit(e){
            e?.preventDefault?.(); setErr('');
            if (!email || !password) { setErr('Email and password required.'); return; }
            setLoading(true);
            fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
                .then(r => r.ok ? r.json() : r.json().then(j=>Promise.reject(j)))
                .then(j => { localStorage.setItem('scg_token', j.token); setAuthToken(j.token); location.hash = '#home'; })
                .catch(j => setErr(j?.error || 'Login failed'))
                .finally(()=> setLoading(false));
        }
        return html`<div className="page narrow">
            <h2>Welcome back</h2>
            <form className="form-grid" onSubmit=${submit}>
                <label>Email<input type="text" value=${email} onInput=${e=>setEmail(e.target.value)} /></label>
                <label>Password<input type="password" value=${password} onInput=${e=>setPassword(e.target.value)} /></label>
                ${err ? html`<div className="card" style=${{color:'#ffb4b4', background:'#1a0f0f', borderColor:'#3b1a1a'}}>${err}</div>` : ''}
                <div className="actions"><button className="button button--primary" disabled=${loading} type="submit">${loading?'Logging in…':'Log in'}</button></div>
            </form>
        </div>`;
    }

    function logout(){
        const token = localStorage.getItem('scg_token');
        if (!token) { setAuthToken(''); setCurrentUser(null); localStorage.removeItem('scg_token'); return; }
        fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
            .finally(() => { localStorage.removeItem('scg_token'); setAuthToken(''); setCurrentUser(null); location.hash = '#home'; });
    }

    const page = useMemo(() => {
        switch(route){
            case 'about': return html`<${AboutPage} />`;
            case 'signup': return html`<${SignupPage} />`;
            case 'login': return html`<${LoginPage} />`;
            case 'home':
            default: return html`<${HomePage} />`;
        }
    }, [route, result, skillsInput, roleInput, timePerWeekHours, submitting, error, skillHints, roleHint, skillsData, rolesData]);

    return html`<div className="container">
        ${Navbar({ current: route || 'home', onNavigate: (r)=>{ location.hash = '#' + r; }, user: currentUser, onLogout: logout })}
        ${page}
    </div>`;
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(html`<${App} />`);


