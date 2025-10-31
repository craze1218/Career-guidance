// Smart Career Guidance - Single-file Node.js backend (native http), service-style
// No controllers; all logic lives here as small services

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------------------- In-memory Data Services ----------------------
// Unique Problem Statement:
// "Signal-Driven Career Pathway Advisor": Given a user's skills, interests, and constraints,
// compute a personalized path to an emerging role using labor-market signals (demand, salary),
// skill-gap analysis, learning steps, and a 90-day action plan.

const DataService = (() => {
	// Very small mock datasets for demo. In real life, source from DB/APIs.
	const roles = [
		{
			id: 'data-analyst',
			title: 'Data Analyst',
			coreSkills: ['sql', 'excel', 'python', 'data-visualization', 'statistics'],
			adjacentSkills: ['power-bi', 'tableau', 'etl'],
			demandIndex: 0.82,
			medianSalaryUsd: 82000
		},
		{
			id: 'frontend-engineer',
			title: 'Frontend Engineer',
			coreSkills: ['javascript', 'react', 'html', 'css', 'testing'],
			adjacentSkills: ['typescript', 'accessibility', 'performance'],
			demandIndex: 0.88,
			medianSalaryUsd: 105000
		},
		{
			id: 'ml-engineer',
			title: 'ML Engineer',
			coreSkills: ['python', 'ml', 'data-engineering', 'model-serving', 'cloud'],
			adjacentSkills: ['mlops', 'feature-stores', 'vector-db'],
			demandIndex: 0.76,
			medianSalaryUsd: 135000
		}
	];

	const skillsCatalog = [
		{id: 'sql', label: 'SQL'},
		{id: 'excel', label: 'Excel'},
		{id: 'python', label: 'Python'},
		{id: 'data-visualization', label: 'Data Visualization'},
		{id: 'statistics', label: 'Statistics'},
		{id: 'power-bi', label: 'Power BI'},
		{id: 'tableau', label: 'Tableau'},
		{id: 'etl', label: 'ETL'},
		{id: 'javascript', label: 'JavaScript'},
		{id: 'react', label: 'React'},
		{id: 'html', label: 'HTML'},
		{id: 'css', label: 'CSS'},
		{id: 'testing', label: 'Testing'},
		{id: 'typescript', label: 'TypeScript'},
		{id: 'accessibility', label: 'Accessibility'},
		{id: 'performance', label: 'Performance'},
		{id: 'ml', label: 'Machine Learning'},
		{id: 'data-engineering', label: 'Data Engineering'},
		{id: 'model-serving', label: 'Model Serving'},
		{id: 'cloud', label: 'Cloud'},
		{id: 'mlops', label: 'MLOps'},
		{id: 'feature-stores', label: 'Feature Stores'},
		{id: 'vector-db', label: 'Vector Databases'}
	];

	return {
		getRoles: () => roles,
		getSkills: () => skillsCatalog
	};
})();

// ---------------------- Scoring & Recommendation Services ----------------------
const CareerService = (() => {
	function jaccardSimilarity(a, b) {
		const setA = new Set(a);
		const setB = new Set(b);
		const intersection = [...setA].filter(x => setB.has(x)).length;
		const union = new Set([...a, ...b]).size;
		return union === 0 ? 0 : intersection / union;
	}

	function skillGap(targetSkills, userSkills) {
		const missing = targetSkills.filter(s => !new Set(userSkills).has(s));
		return missing;
	}

	function weightedRoleScore({ role, userSkills, interests, timePerWeekHours, experienceYears }) {
		const coreSim = jaccardSimilarity(role.coreSkills, userSkills);
		const interestBoost = interests.includes(role.id) ? 0.1 : 0;
		const demandWeight = role.demandIndex * 0.25;
		const timeFactor = Math.min(1, (timePerWeekHours || 5) / 10) * 0.15;
		const expFactor = Math.min(1, Math.max(0, (experienceYears || 0)) / 5) * 0.1; // up to +0.1 boost for 5+ yrs
		const base = coreSim * 0.5 + demandWeight + interestBoost + timeFactor + expFactor;
		return Math.min(1, base);
	}

	function plan90Days({ missingCore, missingAdjacent, timePerWeekHours }) {
		const totalFocus = Math.max(1, missingCore.length + Math.ceil(missingAdjacent.length / 2));
		const weeks = 12;
		const hours = Math.max(3, timePerWeekHours || 5);
		const focusPerBlock = Math.ceil(totalFocus / 3);
		const blocks = [
			{ label: 'Weeks 1-4', items: [] },
			{ label: 'Weeks 5-8', items: [] },
			{ label: 'Weeks 9-12', items: [] }
		];
		const ordered = [...missingCore, ...missingAdjacent.slice(0, Math.max(0, 3 - missingCore.length))];
		for (let i = 0; i < ordered.length; i++) {
			const blockIndex = Math.min(2, Math.floor(i / focusPerBlock));
			blocks[blockIndex].items.push(ordered[i]);
		}
		return {
			weeks,
			hoursPerWeek: hours,
			blocks
		};
	}

	function analyze({ userSkills, interests, timePerWeekHours, experienceYears }) {
		const roles = DataService.getRoles();
		const scored = roles.map(r => ({
			role: r,
			score: weightedRoleScore({ role: r, userSkills, interests, timePerWeekHours, experienceYears })
		})).sort((a, b) => b.score - a.score);

		const USD_TO_INR = 83;
		const top = scored.slice(0, 3).map(entry => {
			const missingCore = skillGap(entry.role.coreSkills, userSkills);
			const missingAdjacent = skillGap(entry.role.adjacentSkills, userSkills);
			const plan = plan90Days({ missingCore, missingAdjacent, timePerWeekHours });
			return {
				id: entry.role.id,
				title: entry.role.title,
				score: Number(entry.score.toFixed(2)),
				demandIndex: entry.role.demandIndex,
				medianSalaryUsd: entry.role.medianSalaryUsd,
				medianSalaryInr: Math.round(entry.role.medianSalaryUsd * USD_TO_INR),
				missingCore,
				missingAdjacent,
				plan
			};
		});

		return { topMatches: top };
	}

	return { analyze };
})();

// ---------------------- Auth (in-memory demo only) ----------------------
const AuthService = (() => {
    // Simple in-memory user store for demo; DO NOT use in production
    const usersByEmail = new Map();
    const tokensToEmail = new Map();

    function hashPassword(pw) {
        return crypto.createHash('sha256').update(String(pw || '')) .digest('hex');
    }

    function signup({ name, email, password }) {
        email = String(email || '').toLowerCase().trim();
        if (!email || !password || !name) return { ok: false, error: 'Missing fields' };
        if (usersByEmail.has(email)) return { ok: false, error: 'User already exists' };
        const user = { name: String(name).trim(), email, passwordHash: hashPassword(password), createdAt: Date.now() };
        usersByEmail.set(email, user);
        const token = crypto.randomBytes(16).toString('hex');
        tokensToEmail.set(token, email);
        return { ok: true, token, user: { name: user.name, email: user.email } };
    }

    function login({ email, password }) {
        email = String(email || '').toLowerCase().trim();
        const user = usersByEmail.get(email);
        if (!user) return { ok: false, error: 'Invalid credentials' };
        if (user.passwordHash !== hashPassword(password)) return { ok: false, error: 'Invalid credentials' };
        const token = crypto.randomBytes(16).toString('hex');
        tokensToEmail.set(token, email);
        return { ok: true, token, user: { name: user.name, email: user.email } };
    }

    function me(token) {
        const email = tokensToEmail.get(String(token || ''));
        if (!email) return null;
        const u = usersByEmail.get(email);
        if (!u) return null;
        return { name: u.name, email: u.email };
    }

    function logout(token) {
        tokensToEmail.delete(String(token || ''));
        return { ok: true };
    }

    return { signup, login, me, logout };
})();

// ---------------------- Resume Analysis Services ----------------------
const ResumeService = (() => {
	function normalize(text) {
		return (text || '').toString().replace(/\r/g, '').trim();
	}

	function tokenize(text) {
		return normalize(text).toLowerCase().split(/[^a-z0-9+#.]+/).filter(Boolean);
	}

	function containsAll(textTokens, keywords) {
		const set = new Set(textTokens);
		return keywords.every(k => set.has(k.toLowerCase()));
	}

	function sectionPresence(text) {
		const t = normalize(text).toLowerCase();
		return {
			contact: /email|phone|linkedin|github|portfolio/.test(t),
			summary: /summary|objective/.test(t),
			skills: /skills/.test(t),
			experience: /experience|work history|employment/.test(t),
			education: /education|b\.sc|m\.sc|bachelor|master|university|college/.test(t),
			projects: /projects|project experience/.test(t)
		};
	}

	function structureScore(presence) {
		const keys = Object.keys(presence);
		const have = keys.filter(k => presence[k]).length;
		return have / keys.length; // 0..1
	}

	function quantificationScore(text) {
		// Count bullets with numbers/metrics
		const lines = normalize(text).split(/\n+/);
		const bullets = lines.filter(l => /^\s*[-*•]/.test(l));
		if (bullets.length === 0) return 0;
		const quantified = bullets.filter(l => /\b(\d+%?|\$\d+|\d+\s*(months|years|users|clients|ms|s))\b/i.test(l));
		return Math.min(1, quantified.length / bullets.length);
	}

	function lengthScore(text) {
		const words = tokenize(text).length;
		// Optimal ~450-750 words for 1-2 pages (rough heuristic)
		if (words < 250) return words / 250; // too short
		if (words > 900) return Math.max(0, 1 - (words - 900) / 600); // too long
		return 1;
	}

	function extractKeywordsForRole(roleId) {
		const roles = DataService.getRoles();
		const role = roles.find(r => r.id === roleId);
		if (!role) return [];
		return [...role.coreSkills, ...role.adjacentSkills].map(s => s.toLowerCase());
	}

	function parseJobDescriptionKeywords(jobDescription) {
		const tokens = tokenize(jobDescription || '');
		// Keep top frequent relevant tokens minus stop-words
		const stop = new Set(['and','or','with','the','for','to','of','in','on','a','an','as','is','are','be']);
		const freq = new Map();
		tokens.forEach(t => { if (!stop.has(t) && t.length > 2) freq.set(t, (freq.get(t) || 0) + 1); });
		return [...freq.entries()].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([k])=>k);
	}

	function keywordCoverage(text, targetKeywords) {
		const tokens = tokenize(text);
		const set = new Set(tokens);
		let covered = 0;
		const missing = [];
		targetKeywords.forEach(k => { if (set.has(k)) covered++; else missing.push(k); });
		const coverage = targetKeywords.length ? covered / targetKeywords.length : 0;
		return { coverage, missing: missing.slice(0, 10) };
	}

	function scoreResume({ text, roleId, jobDescription }) {
		const presence = sectionPresence(text);
		const sScore = structureScore(presence);
		const qScore = quantificationScore(text);
		const lScore = lengthScore(text);
		const roleKeywords = extractKeywordsForRole(roleId);
		const jdKeywords = parseJobDescriptionKeywords(jobDescription);
		const combinedKeywords = [...new Set([...roleKeywords, ...jdKeywords])];
		const kw = keywordCoverage(text, combinedKeywords);
		const overall = Number((sScore*0.3 + qScore*0.25 + lScore*0.15 + kw.coverage*0.3).toFixed(2));
		const suggestions = [];
		if (sScore < 0.9) suggestions.push('Add or improve sections: ' + Object.entries(presence).filter(([,v])=>!v).map(([k])=>k).join(', '));
		if (qScore < 0.6) suggestions.push('Quantify more achievements with numbers, percentages, time, or scale.');
		if (kw.coverage < 0.7 && kw.missing.length) suggestions.push('Include relevant keywords: ' + kw.missing.slice(0,7).join(', '));
		if (lScore < 0.6) suggestions.push('Adjust length to ~1 page (early) or 1-2 pages (experienced).');
		return {
			sectionPresence: presence,
			structureScore: Number(sScore.toFixed(2)),
			quantificationScore: Number(qScore.toFixed(2)),
			lengthScore: Number(lScore.toFixed(2)),
			keywordCoverage: Number(kw.coverage.toFixed(2)),
			topMissingKeywords: kw.missing,
			overallScore: overall,
			suggestions
		};
	}

	function outlineForRole(roleId, extraKeywords) {
		const roleKeywords = extractKeywordsForRole(roleId);
		const top = [...new Set([...(extraKeywords || []), ...roleKeywords])].slice(0,12);
		return {
			titleSuggestion: 'Your Name — ' + (DataService.getRoles().find(r=>r.id===roleId)?.title || 'Target Role'),
			sections: [
				{ name: 'Contact', tips: ['Email, phone, LinkedIn, GitHub/Portfolio, city'] },
				{ name: 'Professional Summary', tips: ['2-3 lines; align with JD; include 2-3 top keywords'] },
				{ name: 'Skills', tips: ['Group by category; include: ' + top.join(', ')] },
				{ name: 'Experience', tips: ['3-5 bullets each; quantify impact; action verbs; metrics'] },
				{ name: 'Projects', tips: ['Role, stack, problem, your impact; link if possible'] },
				{ name: 'Education & Certifications', tips: ['Most recent first; relevant certs'] }
			]
		};
	}

	return { scoreResume, outlineForRole };
})();

// ---------------------- HTTP Server (Static + API) ----------------------
const server = http.createServer((req, res) => {
	// Static assets
	if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/public/'))) {
		const filePath = req.url === '/' ? path.join(__dirname, 'public', 'index.html') : path.join(__dirname, req.url);
		fs.readFile(filePath, (err, data) => {
			if (err) {
				res.writeHead(404, { 'Content-Type': 'text/plain' });
				res.end('Not found');
				return;
			}
			const ext = path.extname(filePath);
			const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
			res.writeHead(200, { 'Content-Type': type });
			res.end(data);
		});
		return;
	}

	// API routes
	if (req.url === '/api/roles' && req.method === 'GET') {
		const roles = DataService.getRoles().map(r => ({ id: r.id, title: r.title }));
		res.writeHead(200, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ roles }));
		return;
	}

	if (req.url === '/api/skills' && req.method === 'GET') {
		res.writeHead(200, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ skills: DataService.getSkills() }));
		return;
	}

	if (req.url === '/api/analyze' && req.method === 'POST') {
		let body = '';
		req.on('data', chunk => { body += chunk; });
		req.on('end', () => {
			try {
				const parsed = body ? JSON.parse(body) : {};
				const userSkills = Array.isArray(parsed.userSkills) ? parsed.userSkills : [];
				const interests = Array.isArray(parsed.interests) ? parsed.interests : [];
				const timePerWeekHours = Number(parsed.timePerWeekHours || 5);
				const experienceYears = Number(parsed.experienceYears || 0);
				const result = CareerService.analyze({ userSkills, interests, timePerWeekHours, experienceYears });
				res.writeHead(200, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify(result));
			} catch (e) {
				res.writeHead(400, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ error: 'Invalid JSON' }));
			}
		});
		return;
	}

	if (req.url === '/api/signup' && req.method === 'POST') {
		let body = '';
		req.on('data', chunk => { body += chunk; });
		req.on('end', () => {
			try {
				const parsed = body ? JSON.parse(body) : {};
				const { name, email, password } = parsed;
				const out = AuthService.signup({ name, email, password });
				if (!out.ok) { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: out.error })); return; }
				res.writeHead(200, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify(out));
			} catch (e) {
				res.writeHead(400, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ error: 'Invalid JSON' }));
			}
		});
		return;
	}

	if (req.url === '/api/login' && req.method === 'POST') {
		let body = '';
		req.on('data', chunk => { body += chunk; });
		req.on('end', () => {
			try {
				const parsed = body ? JSON.parse(body) : {};
				const { email, password } = parsed;
				const out = AuthService.login({ email, password });
				if (!out.ok) { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: out.error })); return; }
				res.writeHead(200, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify(out));
			} catch (e) {
				res.writeHead(400, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ error: 'Invalid JSON' }));
			}
		});
		return;
	}

	if (req.url === '/api/me' && req.method === 'GET') {
		const token = (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');
		const user = AuthService.me(token);
		if (!user) { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Not authenticated' })); return; }
		res.writeHead(200, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ user }));
		return;
	}

	if (req.url === '/api/logout' && req.method === 'POST') {
		let body = '';
		req.on('data', chunk => { body += chunk; });
		req.on('end', () => {
			try {
				const parsed = body ? JSON.parse(body) : {};
				const token = String(parsed.token || '');
				AuthService.logout(token);
				res.writeHead(200, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ ok: true }));
			} catch (e) {
				res.writeHead(400, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ error: 'Invalid JSON' }));
			}
		});
		return;
	}

	if (req.url === '/api/compare-resumes' && req.method === 'POST') {
		let body = '';
		req.on('data', chunk => { body += chunk; });
		req.on('end', () => {
			try {
				const parsed = body ? JSON.parse(body) : {};
				const roleId = parsed.roleId || 'frontend-engineer';
				const jobDescription = parsed.jobDescription || '';
				const resumeA = parsed.resumeA || '';
				const resumeB = parsed.resumeB || '';
				const a = ResumeService.scoreResume({ text: resumeA, roleId, jobDescription });
				const b = ResumeService.scoreResume({ text: resumeB, roleId, jobDescription });
				const diff = {
					scoreDelta: Number((a.overallScore - b.overallScore).toFixed(2)),
					missingKeywordsA: a.topMissingKeywords.filter(k => !b.topMissingKeywords.includes(k)),
					missingKeywordsB: b.topMissingKeywords.filter(k => !a.topMissingKeywords.includes(k))
				};
				res.writeHead(200, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ roleId, a, b, diff }));
			} catch (e) {
				res.writeHead(400, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ error: 'Invalid JSON' }));
			}
		});
		return;
	}

	if (req.url === '/api/resume-outline' && req.method === 'POST') {
		let body = '';
		req.on('data', chunk => { body += chunk; });
		req.on('end', () => {
			try {
				const parsed = body ? JSON.parse(body) : {};
				const roleId = parsed.roleId || 'frontend-engineer';
				const extraKeywords = Array.isArray(parsed.extraKeywords) ? parsed.extraKeywords : [];
				const outline = ResumeService.outlineForRole(roleId, extraKeywords);
				res.writeHead(200, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify(outline));
			} catch (e) {
				res.writeHead(400, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ error: 'Invalid JSON' }));
			}
		});
		return;
	}

	res.writeHead(404, { 'Content-Type': 'application/json' });
	res.end(JSON.stringify({ error: 'Route not found' }));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
	console.log(`Smart Career Guidance server running on http://localhost:${PORT}`);
});


