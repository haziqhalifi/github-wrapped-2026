const form = document.getElementById('wrap-form');
const usernameInput = document.getElementById('username');
const yearInput = document.getElementById('year');
const statusEl = document.getElementById('form-status');
const signinButton = document.getElementById('signin-button');
const signinLabel = document.getElementById('signin-label');
const signoutButton = document.getElementById('signout-button');
const recapLoading = document.getElementById('recap-loading');
const recapLoadingDetail = document.getElementById('recap-loading-detail');
const recapLoadingActions = document.getElementById('recap-loading-actions');
const story = document.getElementById('story');
const shell = story.querySelector('.story-shell');
const slideEl = document.getElementById('story-slide');
const progressEl = document.getElementById('story-progress');
const countEl = document.getElementById('story-count');
const nextButton = document.getElementById('story-next');
const prevButton = document.getElementById('story-prev');
let wrap = null;
let slideIndex = 0;
let returnFocus = null;
let paused = false;
let held = false;
let elapsed = 0;
let lastFrame = 0;
let frame = 0;
let aiPromise = null;
const storyDuration = 15000;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const cardThemes={lime:{name:'Terminal Lime',accent:'#b7ff79',edge:'#2d5140'},coral:{name:'Merge Coral',accent:'#ffad7c',edge:'#75513f'},violet:{name:'Syntax Violet',accent:'#aebcff',edge:'#454c76'}};
let cardTheme='lime';
let cardSelections=[];
let cardCaption='';

const safe = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = (value) => new Intl.NumberFormat('en').format(value || 0);
const urlFor = (username, year) => `${location.origin}${location.pathname}?u=${encodeURIComponent(username)}&year=${year}`;
const summaryUrl = (username, year) => `${location.origin}/summary?u=${encodeURIComponent(username)}&year=${year}`;
const validName = name => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(name);
function metricChoices(data){const rows=[{key:'commits',label:'Commits',value:number(data.commits)},{key:'prs',label:'Pull requests',value:number(data.prs)},{key:'issues',label:'Issues',value:number(data.issues)},{key:'repos',label:'New repositories',value:number(data.repos)},{key:'language',label:'Top language',value:data.languages?.[0]?.name||'—'}];if(data.private){rows.push({key:'reviews',label:'Reviews',value:number(data.reviews)},{key:'streak',label:'Longest streak',value:`${number(data.longestStreak)} days`},{key:'active',label:'Active days',value:number(data.activeDays)},{key:'private',label:'Private contributions',value:number(data.privateContributions)});if(data.reportedContributions!=null)rows.push({key:'contributions',label:'GitHub contributions',value:number(data.reportedContributions)});}return rows;}

async function github(path) {
  const response = await fetch(`https://api.github.com${path}`, {headers:{'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  if (!response.ok) {
    if (response.status === 404) throw new Error('That GitHub username was not found. Check the spelling and try again.');
    if (response.status === 403 || response.status === 429) throw new Error('GitHub’s public API is busy or rate limited. Please try again later.');
    throw new Error(`GitHub could not load this recap (${response.status}). Please try again.`);
  }
  return response.json();
}

async function generate(username, year) {
  const cacheKey = `ghw-public:${username.toLowerCase()}:${year}`;
  try { const cached=JSON.parse(sessionStorage.getItem(cacheKey)||'null'); if(cached?.until>Date.now())return cached.data; } catch {}
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  statusEl.textContent = `Gathering ${username}'s ${year} public activity…`;
  const user = await github(`/users/${encodeURIComponent(username)}`);
  const queries = [
    github(`/search/commits?q=${encodeURIComponent(`author:${user.login} author-date:${start}..${end}`)}&per_page=1`),
    github(`/search/issues?q=${encodeURIComponent(`is:pr author:${user.login} is:merged merged:${start}..${end}`)}&per_page=1`),
    github(`/search/issues?q=${encodeURIComponent(`is:issue author:${user.login} created:${start}..${end}`)}&per_page=1`),
    github(`/search/repositories?q=${encodeURIComponent(`user:${user.login} created:${start}..${end}`)}&sort=stars&order=desc&per_page=100`)
  ];
  const [commits, prs, issues, repos] = await Promise.all(queries);
  const languages = Object.entries((repos.items||[]).reduce((counts,repo)=>{if(repo.language)counts[repo.language]=(counts[repo.language]||0)+1;return counts;},{})).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,count])=>({name,count}));
  const data={user, year, commits:commits.total_count || 0, prs:prs.total_count || 0, issues:issues.total_count || 0, repos:repos.total_count || 0, topRepo:repos.items?.[0] || null, languages,languageBasis:`PRIMARY LANGUAGES OF ${Math.min(repos.items?.length||0,100)} NEW PUBLIC REPOS`,incomplete:[commits,prs,issues,repos].some(x=>x.incomplete_results)};
  try { sessionStorage.setItem(cacheKey,JSON.stringify({until:Date.now()+15*60*1000,data})); } catch {}
  return data;
}

function stackSlide(data){const rows=(data.languages||[]).slice(0,4);const max=Math.max(1,...rows.map(x=>x.count));return {theme:'story-theme-violet',html:`<div class="slide-kicker">stack.json</div><div class="code-comment">// the languages behind your commits</div><h2 class="slide-title">Your runtime<br>fingerprint.</h2>${rows.length?`<div class="language-list">${rows.map(x=>`<div class="language-row"><div><strong>${safe(x.name)}</strong><span>${number(x.count)} ${data.private?'commits':'repos'}</span></div><div class="language-track"><i style="width:${Math.round(x.count/max*100)}%"></i></div></div>`).join('')}</div>`:'<p class="slide-copy">No primary languages were reported for this year’s repositories.</p>'}<div class="slide-meta">${safe(data.languageBasis||'PRIMARY REPOSITORY LANGUAGES')}</div>`};}
function rhythmSlide(data){const days=data.calendar||[];const cells=days.map(d=>`<span class="heat-cell heat-${Math.min(4,Math.ceil(d.count/3))}" title="${safe(d.date)}: ${number(d.count)} contributions"></span>`).join('');return {theme:'story-theme-night',html:`<div class="slide-kicker">activity.log</div><div class="terminal-command"><span class="prompt">❯</span> git log --since=${data.year}-01-01 --oneline</div><h2 class="slide-title">${number(data.activeDays)} days<br>in the zone.</h2><p class="slide-copy">Longest green streak: ${number(data.longestStreak)} ${data.longestStreak===1?'day':'days'}.</p><div class="heatmap" aria-label="Contribution calendar for ${data.year}">${cells}</div><div class="slide-meta">PEAK MONTH: ${safe(data.peakMonth||'—')} · GITHUB CONTRIBUTION CALENDAR</div>`};}

function slides(data) {
  const login = safe(data.user.login);
  const display = safe(data.user.name || data.user.login);
  const repo = data.topRepo;
  const pages = [
    {theme:'', html:`<div class="slide-kicker">overview.ts · ${data.year}</div><div class="terminal-command"><span class="prompt">❯</span> ./wrap --user ${login} --year ${data.year}</div><div class="code-statement"><span class="kw">const</span> developer = <span class="str">"${display}"</span>;</div><h2 class="slide-title">Your year.<br>Compiled.</h2><p class="slide-copy">A changelog of what you shipped, fixed, and built together.</p><div class="slide-meta">${data.private?'SIGNED-IN VIEW · PRIVATE DETAILS STAY IN THIS SESSION':'PUBLIC GITHUB ACTIVITY'} · BUILD ${data.year}</div>`},
    {theme:'story-theme-coral', html:`<div class="slide-kicker">commits.log</div><div class="terminal-command"><span class="prompt">❯</span> git log --author=${login} --since=${data.year}-01-01 --oneline</div><div class="slide-number">${number(data.commits)}</div><h2 class="slide-title">${data.private?'counted commits.':'public commits.'}</h2><p class="slide-copy">Every commit was a little proof that you kept building.</p><div class="slide-meta">${data.private?`${number(data.privateRepoCommits)} FROM ADDITIONAL ACCESSIBLE PRIVATE REPOS · ${data.incomplete?'PARTIAL COVERAGE':'DEFAULT BRANCH HISTORY'}`:'SEARCHABLE PUBLIC COMMITS AUTHORED IN '+data.year}</div>`},
    {theme:'story-theme-violet', html:`<div class="slide-kicker">collaboration.diff</div><div class="code-comment">// good code is a team sport</div><h2 class="slide-title">You didn't<br>ship alone.</h2><div class="diff-panel"><div>+ ${number(data.prs)} ${data.private?'pull request contributions':'merged pull requests'}</div><div>+ ${number(data.issues)} issues opened</div>${data.private?`<div>+ ${number(data.reviews)} code reviews</div>`:''}</div><div class="slide-meta">PULL REQUESTS · ISSUES · REVIEWS</div>`},
    ...(data.private&&data.calendar?.length?[rhythmSlide(data)]:[]),
    {theme:'', html:`<div class="slide-kicker">repositories.new</div><div class="terminal-command"><span class="prompt">❯</span> gh repo list ${login} --created ${data.year}</div><div class="slide-number">${number(data.repos)}</div><h2 class="slide-title">new ${data.private?'':'public '}${data.repos === 1 ? 'repo' : 'repos'}.</h2><p class="slide-copy">From "what if" to git init.</p><div class="slide-meta">REPOSITORIES CREATED IN ${data.year}</div>`},
    stackSlide(data),
    {theme:'story-theme-night', html:repo ? `<div class="slide-kicker">featured.repository</div><div class="terminal-command"><span class="prompt">❯</span> git remote -v</div><h2 class="slide-title slide-repo">${safe(repo.name)}</h2><p class="slide-repo-detail">${safe(repo.description || (repo.isPrivate?'Your private build space.':'A project you shipped to the world.'))}</p><div class="diff-panel"><div class="diff-plain">★ ${number(repo.stargazers_count)} stars</div><div class="diff-plain">⌁ ${safe(repo.language || 'Unknown')} · ${repo.isPrivate?'private':'public'}</div></div><div class="slide-meta">${data.private?'MOST COUNTED COMMITS IN '+data.year:'MOST STARRED PUBLIC REPO CREATED IN '+data.year}</div>` : `<div class="slide-kicker">featured.repository</div><h2 class="slide-title">Every idea<br>starts somewhere.</h2><p class="slide-copy">Your next project might be just around the corner.</p>`},
    ...(data.private&&data.privateContributions?[{theme:'story-theme-violet',html:`<div class="slide-kicker">restricted.count</div><div class="code-comment">// GitHub keeps this number separate</div><div class="slide-number">${number(data.privateContributions)}</div><h2 class="slide-title">private contributions.</h2><p class="slide-copy">This may overlap accessible repositories, so it stays separate from your counted commits.</p><div class="slide-meta">${number(data.accessiblePrivateRepos)} PRIVATE REPOS ACCESSIBLE TO THIS INSTALLATION · ${data.year}</div>`}]:[]),
    {theme:'story-theme-coral', html:`<div class="slide-kicker">recap.md</div><div class="terminal-command"><span class="prompt">❯</span> git status --short</div><h2 class="slide-title">Still building.<br>Always shipping.</h2><div class="diff-panel"><div>+ ${number(data.commits)} counted commits</div><div>+ ${number(data.prs)} pull requests</div><div>+ ${number(data.repos)} new repos</div></div><div class="story-actions"><button class="story-action" id="summary-button" type="button">Open summary page</button><button class="story-action" id="share-button" type="button">Copy public summary</button>${data.private?'<button class="story-action" id="private-share-button" type="button">Share private snapshot</button>':''}<button class="story-action" id="download-button" type="button">Download card</button></div><div class="slide-meta">${data.private?'PRIVATE SNAPSHOT REQUIRES YOUR EXPLICIT CHOICE · PUBLIC LINK SHOWS PUBLIC DATA':'PUBLIC GITHUB DATA · '+(data.incomplete ? 'SEARCH RESULTS MAY BE INCOMPLETE' : 'PRIVATE ACTIVITY IS NOT INCLUDED')}</div>`}
  ];
  const overall=[...(data.private&&data.reportedContributions!=null?[['GitHub contributions',number(data.reportedContributions)]]:[]),['Commits',number(data.commits)],['Pull requests',number(data.prs)],['Issues',number(data.issues)],['New repositories',number(data.repos)],...(data.private?[['Reviews',number(data.reviews)],['Longest streak',`${number(data.longestStreak)} days`],['Active days',number(data.activeDays)],['Private contributions',number(data.privateContributions)]]:[])];
  const overallHtml=overall.map(([name,value])=>`<div><span>${safe(name)}</span><strong>${safe(value)}</strong></div>`).join('');
  const languageHtml=(data.languages||[]).slice(0,3).map(x=>safe(x.name)).join(' · ')||'No language data';
  const options=metricChoices(data).map(x=>`<option value="${x.key}">${safe(x.label)}</option>`).join('');
  const selectors=[0,1,2,3].map(i=>`<label>Highlight ${i+1}<select data-highlight="${i}">${options}</select></label>`).join('');
  pages.push({theme:'story-theme-night card-page',html:`<div class="card-studio"><div class="card-preview"><canvas id="card-canvas" width="1080" height="1350" role="img" aria-label="Preview of your overall Wrapped summary card"></canvas></div><div class="card-options"><div class="slide-kicker">overall-summary.ts</div><h2 class="slide-title">Your ${data.year}<br>overall summary.</h2><div class="overall-stats">${overallHtml}</div><p class="overall-languages">TOP LANGUAGES · ${languageHtml}</p><p id="profile-analysis" class="profile-analysis">OpenRouter is analyzing this profile…</p><div class="card-themes" role="group" aria-label="Card colourway"><span>COLOURWAY</span><button type="button" data-card-theme="lime">Terminal Lime</button><button type="button" data-card-theme="coral">Merge Coral</button><button type="button" data-card-theme="violet">Syntax Violet</button></div><div class="card-customize"><div class="customize-title">CHOOSE FOUR POSTER HIGHLIGHTS</div><div class="highlight-selectors">${selectors}</div><label class="caption-label" for="card-caption">Poster caption <span>(AI suggestion is used when blank)</span></label><textarea id="card-caption" maxlength="110" rows="2" placeholder="Add your own words to the poster">${safe(cardCaption)}</textarea><button type="button" id="reset-caption">Use AI suggestion</button></div><div class="story-actions"><button class="story-action" id="download-button" type="button">Download PNG</button><button class="story-action" id="share-card-button" type="button">Share card</button><button class="story-action" id="share-button" type="button">Copy public link</button><button class="story-action" id="summary-button" type="button">Open summary</button>${data.private?'<button class="story-action" id="private-share-button" type="button">Share private snapshot</button>':''}</div><div class="social-actions"><button class="story-action" id="share-x-button" type="button">Post on X</button><button class="story-action" id="share-linkedin-button" type="button">Share on LinkedIn</button></div><p class="slide-meta">${data.private?'PRIVATE DATA IS INCLUDED IN THIS CARD. THE PUBLIC LINK SHOWS PUBLIC DATA ONLY.':'PUBLIC GITHUB DATA · READY TO SHARE'} · PROFILE NOTE BY OPENROUTER</p><p id="card-status" role="status" aria-live="polite"></p></div></div>`});
  return pages;
}

function render() {
  const pages = slides(wrap);
  const page = pages[slideIndex];
  shell.className = `story-shell ${page.theme}`;
  slideEl.innerHTML = page.html;
  const bigNumber=slideEl.querySelector('.slide-number');
  if(bigNumber&&!reducedMotion.matches){const target=Number(bigNumber.textContent.replace(/[^\d]/g,''));if(Number.isFinite(target)&&target>0){const duration=1100,start=performance.now();const animate=now=>{if(!bigNumber.isConnected)return;const progress=Math.min(1,(now-start)/duration);bigNumber.textContent=number(Math.round(target*(1-Math.pow(1-progress,4))));if(progress<1)requestAnimationFrame(animate);};requestAnimationFrame(animate);}}
  if(wrap.private&&slideIndex===pages.length-1){
    const actions=slideEl.querySelector('.story-actions');
    const detail=document.createElement('p');detail.className='ai-disclosure';detail.textContent='Sends aggregate GitHub stats to OpenRouter. No repo names or access token are sent.';actions?.after(detail);
    if(wrap.ai&&!wrap.ai.error){const panel=document.createElement('div');panel.className='ai-recap';const title=document.createElement('strong');const body=document.createElement('p');title.textContent=wrap.ai.headline;body.textContent=wrap.ai.narrative;panel.append(title,body);detail.after(panel);}
  }
  progressEl.innerHTML = pages.map((_, i) => `<span class="${i < slideIndex ? 'done' : i === slideIndex ? 'current' : ''}"><i></i></span>`).join('');
  countEl.textContent = `${slideIndex + 1} / ${pages.length}`;
  prevButton.disabled = slideIndex === 0;
  nextButton.textContent = slideIndex === pages.length - 1 ? 'Replay story' : 'Next';
  document.getElementById('story-skip').hidden = slideIndex === pages.length - 1;
  document.getElementById('story-pause').hidden = slideIndex === pages.length - 1;
  document.getElementById('share-button')?.addEventListener('click', share);
  document.getElementById('summary-button')?.addEventListener('click',()=>{location.href=summaryUrl(wrap.user.login,wrap.year);});
  document.getElementById('private-share-button')?.addEventListener('click',sharePrivateSnapshot);
  document.getElementById('download-button')?.addEventListener('click', download);
  document.getElementById('share-card-button')?.addEventListener('click', shareCard);
  document.getElementById('share-x-button')?.addEventListener('click', () => shareSocial('x'));
  document.getElementById('share-linkedin-button')?.addEventListener('click', () => shareSocial('linkedin'));
  slideEl.querySelectorAll('[data-card-theme]').forEach(button=>{button.setAttribute('aria-pressed',String(button.dataset.cardTheme===cardTheme));button.addEventListener('click',()=>{cardTheme=button.dataset.cardTheme;slideEl.querySelectorAll('[data-card-theme]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));drawCard(document.getElementById('card-canvas'));});});
  slideEl.querySelectorAll('[data-highlight]').forEach(select=>{const index=Number(select.dataset.highlight);select.value=cardSelections[index]||'commits';select.addEventListener('change',()=>{cardSelections[index]=select.value;drawCard(document.getElementById('card-canvas'));});});
  document.getElementById('card-caption')?.addEventListener('input',event=>{cardCaption=event.target.value.slice(0,110);drawCard(document.getElementById('card-canvas'));});
  document.getElementById('reset-caption')?.addEventListener('click',()=>{cardCaption='';document.getElementById('card-caption').value='';drawCard(document.getElementById('card-canvas'));});
  const preview = document.getElementById('card-canvas');
  if (preview) {drawCard(preview);const analysis=document.getElementById('profile-analysis');if(analysis&&wrap.ai?.narrative)analysis.textContent=wrap.ai.narrative;const cardStatus=document.getElementById('card-status');if(cardStatus&&wrap.ai?.error)cardStatus.textContent=wrap.ai.error;}
  updateProgress();
}
function updateProgress(){const bar=progressEl.querySelector('.current i');if(bar)bar.style.transform=`scaleX(${Math.min(1,elapsed/storyDuration)})`;}
function tick(now){if(story.classList.contains('hidden'))return;if(!lastFrame)lastFrame=now;if(!paused&&!held&&!document.hidden&&!reducedMotion.matches&&slideIndex<slides(wrap).length-1){elapsed+=Math.min(100,now-lastFrame);updateProgress();if(elapsed>=storyDuration){navigate(1);}}lastFrame=now;frame=requestAnimationFrame(tick);}
function openStory(data) {wrap=data;slideIndex=0;elapsed=0;paused=false;cardTheme='lime';cardSelections=data.private?['commits','prs','streak','repos']:['prs','repos','issues','language'];cardCaption='';returnFocus=document.activeElement;story.classList.remove('hidden');document.body.style.overflow='hidden';render();lastFrame=0;cancelAnimationFrame(frame);frame=requestAnimationFrame(tick);document.getElementById('story-close').focus();}
function closeStory(){cancelAnimationFrame(frame);story.classList.add('hidden');document.body.style.overflow='';returnFocus?.focus();}
function navigate(delta){if(!wrap)return;const max=slides(wrap).length;slideIndex=slideIndex===max-1&&delta>0?0:Math.max(0,Math.min(max-1,slideIndex+delta));elapsed=0;render();}
async function share(){const url=summaryUrl(wrap.user.login,wrap.year);try{await navigator.clipboard.writeText(url);statusEl.textContent='Public summary link copied.';document.getElementById('share-button').textContent='Link copied!';}catch{statusEl.textContent='Open the summary page and copy its address.';}}
function sharePrivateSnapshot(){
  if(!confirm('This share link will show your private contribution numbers and top repository name to anyone who has it. Continue?'))return;
  const fields=['year','commits','prs','issues','reviews','repos','reportedContributions','privateContributions','privateRepoCommits','accessiblePrivateRepos','activeDays','longestStreak','peakMonth','peakWeekday','peakDate','peakCount','growthPercent','totalRepositories','starsOnOwnRepos','incomplete'];
  const data={private:true,user:{login:wrap.user.login,name:wrap.user.name,avatar_url:wrap.user.avatar_url,created_at:wrap.user.created_at},topRepo:wrap.topRepo,languages:wrap.languages,calendarCounts:(wrap.calendar||[]).map(day=>day.count||0).join(',')};
  if(wrap.ai)data.ai=wrap.ai;
  for(const field of fields)data[field]=wrap[field];
  const binary=String.fromCharCode(...new TextEncoder().encode(JSON.stringify(data)));
  location.href=`/summary#wrapped=${btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}`;
}
function aiStorageKey(data){return `github-wrapped:ai:v1:${data.private?'private':'public'}:${data.user.login.toLowerCase()}:${data.year}`;}
function cachedAI(data){try{const value=JSON.parse(localStorage.getItem(aiStorageKey(data))||'null');if(value&&typeof value.headline==='string'&&typeof value.narrative==='string'&&typeof value.shareLine==='string')return value;}catch{}return null;}
function saveAI(data,ai){try{localStorage.setItem(aiStorageKey(data),JSON.stringify(ai));}catch{}}
function showAI(data,ai){data.ai=ai;if(wrap!==data)return;const analysis=document.getElementById('profile-analysis');if(analysis)analysis.textContent=ai.narrative;const canvas=document.getElementById('card-canvas');if(canvas)drawCard(canvas);if(slideIndex===slides(data).length-1)render();}
async function personalize(data){const cached=cachedAI(data);if(cached){showAI(data,cached);return;}try{const response=await fetch(`/api/github/personalize?year=${data.year}`,{method:'POST',credentials:'same-origin',headers:{accept:'application/json'}});const result=await response.json();if(!response.ok)throw new Error(result.error||'AI recap is unavailable.');saveAI(data,result.ai);showAI(data,result.ai);statusEl.textContent='Your AI recap is ready.';}catch(error){data.ai={headline:'Profile note unavailable',narrative:'OpenRouter could not prepare this profile note right now.',shareLine:'AI profile note unavailable right now.',error:error.message};if(wrap===data){const analysis=document.getElementById('profile-analysis');if(analysis)analysis.textContent=data.ai.narrative;const canvas=document.getElementById('card-canvas');if(canvas)drawCard(canvas);const status=document.getElementById('card-status');if(status)status.textContent=error.message;statusEl.textContent=error.message;}}}
function drawCard(canvas){
  canvas.width=1080;canvas.height=1350;
  const palette=cardThemes[cardTheme]||cardThemes.lime;
  const c=canvas.getContext('2d');
  const fill=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const label=(value,x,y,size=32,color='#e7f2ea',weight=500)=>{c.fillStyle=color;c.font=`${weight} ${size}px "DM Mono", monospace`;c.fillText(value,x,y);};
  fill('#070d12',0,0,1080,1350);fill('#14211f',42,42,996,1268);fill(palette.edge,42,42,996,2);
  fill('#1c2c30',44,44,992,72);['#fa6b69','#f2c760','#74d592'].forEach((color,i)=>{c.beginPath();c.arc(80+i*27,80,9,0,Math.PI*2);c.fillStyle=color;c.fill();});
  label('github-wrapped / recap.ts',320,90,25,'#a8c2b4');
  fill('#0d181b',44,116,992,68);fill(palette.accent,74,116,224,4);label('TS  wrapped.ts',75,159,26,'#d9eee0');
  label('// OVERALL SUMMARY',90,246,28,'#80a68b');
  label(`@${wrap.user.login.slice(0,26)} · ${wrap.year}`,90,300,30,'#dcefe0');
  const hero=wrap.private&&wrap.reportedContributions!=null?number(wrap.reportedContributions):number(wrap.commits);
  const heroLabel=wrap.private&&wrap.reportedContributions!=null?'GITHUB REPORTED CONTRIBUTIONS':'SEARCHABLE PUBLIC COMMITS';
  fill('#152b24',90,330,900,265);fill(palette.accent,90,330,6,265);
  label(heroLabel,120,387,25,'#a9c9ae');
  label(hero,115,525,hero.length>6?112:140,palette.accent,700);
  label('YEAR IN CODE · '+wrap.year,122,569,23,'#d9ebdc');
  const choices=metricChoices(wrap);
  for(let i=0;i<4;i++){const item=choices.find(x=>x.key===cardSelections[i])||choices[i];const x=90+(i%2)*455,y=625+Math.floor(i/2)*170;fill('#172621',x,y,445,150);fill(palette.edge,x,y,445,2);label(item.label.toUpperCase(),x+18,y+42,21,'#a7c1ae');const value=String(item.value);label(value.length>17?value.slice(0,17)+'…':value,x+18,y+112,value.length>12?29:43,palette.accent,700);}
  label('TOP LANGUAGES',90,1005,22,'#9fbeaa');
  const langs=(wrap.languages||[]).slice(0,3).map(x=>x.name).join(' · ')||'No language data';
  label(langs.slice(0,43),90,1043,23,'#dcefe0');
  fill('#314f43',90,1072,900,2);
  label(wrap.private?'PRIVATE RECAP · SHARE WITH CARE':'PUBLIC RECAP · MADE TO SHARE',90,1110,22,'#9fbeaa');
  c.fillStyle='#e0f3e4';c.font='500 25px "DM Mono", monospace';
  const words=String(cardCaption.trim()||wrap.ai?.shareLine||'Analyzing this GitHub profile…').split(/\s+/);let line='',lines=[];
  for(const word of words){const next=line?`${line} ${word}`:word;if(c.measureText(next).width>880&&line){lines.push(line);line=word;}else line=next;}
  if(line)lines.push(line);for(const [i,text] of lines.slice(0,2).entries())c.fillText(text,90,1152+i*31);
  label('wrapped.iamhaziqhalifi.my',90,1240,18,palette.accent);
  fill(palette.accent,44,1272,992,36);label('⑂ main    ● 0 problems                         ✓ compiled',65,1297,21,'#0a1b13');
}
async function cardBlob(){if(aiPromise&&!cardCaption.trim())await aiPromise;const canvas=document.createElement('canvas');drawCard(canvas);return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG export failed')),'image/png'));}
async function personalizePublic(data){const cached=cachedAI(data);if(cached){showAI(data,cached);return;}try{const response=await fetch('/api/github/public-personalize',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({login:data.user.login,year:data.year,commits:data.commits,prs:data.prs,issues:data.issues,repos:data.repos,languages:data.languages})});const result=await response.json();if(!response.ok)throw new Error(result.error||'AI profile line is unavailable.');saveAI(data,result.ai);showAI(data,result.ai);const status=document.getElementById('card-status');if(status)status.textContent='Profile line ready.';}catch(error){data.ai={narrative:'OpenRouter could not prepare a profile note right now.',shareLine:'AI profile note unavailable right now.',error:error.message};if(wrap===data){const canvas=document.getElementById('card-canvas');if(canvas)drawCard(canvas);const analysis=document.getElementById('profile-analysis');if(analysis)analysis.textContent=data.ai.narrative;const status=document.getElementById('card-status');if(status)status.textContent=`AI profile line unavailable: ${error.message}`;}}}
async function download(){const button=document.getElementById('download-button');if(button)button.disabled=true;try{const blob=await cardBlob();const url=URL.createObjectURL(blob);const link=document.createElement('a');link.download=`github-wrapped-${wrap.user.login}-${wrap.year}-${cardTheme}.png`;link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);const status=document.getElementById('card-status');if(status)status.textContent='PNG downloaded.';}catch(error){const status=document.getElementById('card-status');if(status)status.textContent=error.message;}finally{if(button)button.disabled=false;}}
async function shareCard(){const button=document.getElementById('share-card-button');if(button)button.disabled=true;try{const blob=await cardBlob();const file=new File([blob],`github-wrapped-${wrap.user.login}-${wrap.year}-${cardTheme}.png`,{type:'image/png'});const url=summaryUrl(wrap.user.login,wrap.year);if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({title:`${wrap.user.login}'s GitHub Wrapped ${wrap.year}`,text:`My ${wrap.year} GitHub Wrapped`,files:[file]});return;}if(navigator.share){await navigator.share({title:`GitHub Wrapped ${wrap.year}`,url});return;}await navigator.clipboard.writeText(url);const status=document.getElementById('card-status');if(status)status.textContent='Public summary link copied. Download the PNG to attach it to a post.';}catch(error){if(error.name!=='AbortError'){const status=document.getElementById('card-status');if(status)status.textContent='Sharing is unavailable here. Download the PNG or copy the link.';}}finally{if(button)button.disabled=false;}}
function shareSocial(network){const url=summaryUrl(wrap.user.login,wrap.year);const text=`My GitHub Wrapped ${wrap.year}: ${number(wrap.commits)} commits, ${number(wrap.prs)} PRs. See your own year in code.`;const target=network==='x'?`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`:`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;window.open(target,'_blank','noopener,noreferrer,width=680,height=620');}
form.addEventListener('submit',async event=>{event.preventDefault();const username=usernameInput.value.trim();const year=Number(yearInput.value);if(!validName(username)){statusEl.textContent='Enter a valid GitHub username.';return;}const button=form.querySelector('button[type=submit]');button.disabled=true;button.textContent='Unwrapping…';try{const data=await generate(username,year);history.replaceState(null,'',urlFor(data.user.login,year));statusEl.textContent='Your Wrapped is ready.';openStory(data);aiPromise=personalizePublic(data);}catch(error){statusEl.textContent=error.message;}finally{button.disabled=false;button.textContent='Unwrap my year';}});
nextButton.addEventListener('click',()=>navigate(1));prevButton.addEventListener('click',()=>navigate(-1));document.getElementById('story-close').addEventListener('click',closeStory);
document.getElementById('story-skip').addEventListener('click',()=>{slideIndex=slides(wrap).length-1;elapsed=0;render();});
document.getElementById('story-pause').addEventListener('click',()=>{paused=!paused;const button=document.getElementById('story-pause');button.textContent=paused?'Play':'Pause';button.setAttribute('aria-label',paused?'Play story':'Pause story');button.setAttribute('aria-pressed',String(paused));});
story.addEventListener('click',event=>{if(event.target===story)closeStory();});
document.addEventListener('keydown',event=>{if(story.classList.contains('hidden'))return;if(event.key==='Escape')closeStory();if(event.key==='ArrowRight')navigate(1);if(event.key==='ArrowLeft')navigate(-1);if(event.key===' '&&event.target===document.body){event.preventDefault();document.getElementById('story-pause').click();}});
let touchStart=null;slideEl.addEventListener('touchstart',event=>{if(event.touches.length===1)touchStart={x:event.touches[0].clientX,y:event.touches[0].clientY,time:performance.now()};},{passive:true});slideEl.addEventListener('touchend',event=>{if(!touchStart||event.target.closest('button,a'))return;const dx=event.changedTouches[0].clientX-touchStart.x,dy=event.changedTouches[0].clientY-touchStart.y;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.2&&performance.now()-touchStart.time<600)navigate(dx<0?1:-1);touchStart=null;},{passive:true});
slideEl.addEventListener('pointerdown',event=>{if(!event.target.closest('button,a'))held=true;});['pointerup','pointercancel','pointerleave'].forEach(type=>slideEl.addEventListener(type,()=>held=false));
const params=new URLSearchParams(location.search);const privateReturn=params.get('private')==='1';const requested=params.get('u');if(!privateReturn&&requested&&validName(requested)){usernameInput.value=requested;const requestedYear=params.get('year');if(['2025','2026'].includes(requestedYear))yearInput.value=requestedYear;form.requestSubmit();}
const loadingSteps=['session','profile','contributions','render'];
function loadingStep(step,message){document.documentElement.classList.add('awaiting-private-recap');recapLoading.setAttribute('aria-hidden','false');recapLoading.classList.remove('failed');recapLoadingActions.hidden=true;recapLoadingDetail.textContent=message;const index=loadingSteps.indexOf(step);recapLoading.querySelectorAll('[data-loading-step]').forEach(item=>{const position=loadingSteps.indexOf(item.dataset.loadingStep);item.classList.toggle('done',position<index);item.classList.toggle('active',position===index);});}
function loadingError(message,retry){recapLoading.classList.add('failed');recapLoadingDetail.textContent=message;recapLoadingActions.hidden=false;const button=document.getElementById('recap-loading-retry');button.textContent=retry==='login'?'Sign in again':'Try again';button.onclick=retry==='login'?()=>{location.href='/api/github/login';}:()=>initPrivate();button.focus();}
function hideLoading(){document.documentElement.classList.remove('awaiting-private-recap');recapLoading.setAttribute('aria-hidden','true');recapLoadingActions.hidden=true;recapLoading.classList.remove('failed');}
document.getElementById('recap-loading-exit').addEventListener('click',()=>{hideLoading();history.replaceState(null,'',location.pathname);statusEl.textContent='You can try your signed-in Wrapped again from here.';});
async function privateRequest(path){const response=await fetch(path,{credentials:'same-origin',headers:{accept:'application/json'}});const data=await response.json();if(!response.ok)throw new Error(data.error||'Private recap is unavailable.');return data;}
async function privateRecap(){loadingStep('contributions','Counting your private and public contributions…');statusEl.textContent='Compiling your private and public contributions…';try{const data=await privateRequest(`/api/github/wrapped?year=${yearInput.value}`);loadingStep('render','Building your story and shareable poster…');statusEl.textContent='Your signed-in Wrapped is ready.';openStory(data);aiPromise=personalize(data);history.replaceState(null,'',location.pathname);hideLoading();}catch(error){statusEl.textContent=error.message;loadingError(error.message,'retry');}}
async function initPrivate(){const returning=new URLSearchParams(location.search).get('private')==='1';if(returning)loadingStep('session','Checking your GitHub session…');try{const state=await privateRequest('/api/github/status');if(!state.configured){signinButton.hidden=true;document.getElementById('private-help').textContent='GitHub sign-in is being configured.';if(returning)loadingError('GitHub sign-in is being configured. Please try again later.','retry');return;}if(returning)loadingStep('profile','Reading your GitHub profile…');try{const me=await privateRequest('/api/github/me');usernameInput.value=me.login;signinLabel.textContent=`View ${me.login}'s full Wrapped`;signinButton.href='#';signinButton.removeAttribute('target');if(!signinButton.dataset.privateReady){signinButton.addEventListener('click',event=>{event.preventDefault();privateRecap();});signinButton.dataset.privateReady='1';}document.getElementById('install-button').hidden=false;signoutButton.hidden=false;document.getElementById('private-help').textContent='Private stats include repositories you grant to the GitHub App. Shared links remain public-only.';}catch(error){if(returning)loadingError(error.message,'login');return;}if(returning){const year=params.get('year');if(['2025','2026'].includes(year))yearInput.value=year;await privateRecap();}}catch(error){signinButton.hidden=true;document.getElementById('private-help').textContent='GitHub sign-in is temporarily unavailable.';if(returning)loadingError(error.message||'Could not connect to GitHub.','retry');}}
signoutButton.addEventListener('click',()=>{location.href='/api/github/logout';});
initPrivate();
