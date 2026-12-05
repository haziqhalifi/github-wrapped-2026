const root=document.getElementById('summary');
const copyButton=document.getElementById('copy-link');
const params=new URLSearchParams(location.search);
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=value=>new Intl.NumberFormat('en').format(Number(value)||0);
const validUser=value=>/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(value||'');
const get=async path=>{const r=await fetch(`https://api.github.com${path}`,{headers:{accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});if(!r.ok)throw new Error(r.status===403?'GitHub is rate limiting public requests. Try again shortly.':'GitHub could not load this summary.');return r.json();};
async function publicData(login,year){
  const user=await get(`/users/${encodeURIComponent(login)}`);
  const from=`${year}-01-01`,to=`${year}-12-31`;
  const [commits,prs,issues,repos]=await Promise.all([
    get(`/search/commits?q=${encodeURIComponent(`author:${user.login} author-date:${from}..${to}`)}&per_page=1`),
    get(`/search/issues?q=${encodeURIComponent(`is:pr author:${user.login} is:merged merged:${from}..${to}`)}&per_page=1`),
    get(`/search/issues?q=${encodeURIComponent(`is:issue author:${user.login} created:${from}..${to}`)}&per_page=1`),
    get(`/search/repositories?q=${encodeURIComponent(`user:${user.login} created:${from}..${to}`)}&sort=stars&order=desc&per_page=100`)
  ]);
  const languages=Object.entries((repos.items||[]).reduce((counts,repo)=>{if(repo.language)counts[repo.language]=(counts[repo.language]||0)+1;return counts;},{})).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([name,count])=>({name,count}));
  return {user,year,commits:commits.total_count||0,prs:prs.total_count||0,issues:issues.total_count||0,repos:repos.total_count||0,totalRepositories:user.public_repos||0,starsOnOwnRepos:(repos.items||[]).reduce((sum,repo)=>sum+(repo.stargazers_count||0),0),topRepo:repos.items?.[0]||null,languages,private:false,incomplete:[commits,prs,issues,repos].some(x=>x.incomplete_results)};
}
function privateSnapshot(){
  const fragment=location.hash.slice(9);
  if(!location.hash.startsWith('#wrapped=')||fragment.length>12000)throw new Error('That private summary link is incomplete.');
  const json=new TextDecoder().decode(Uint8Array.from(atob(fragment.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0)));
  const data=JSON.parse(json);
  if(!data?.private||!validUser(data.user?.login)||![2025,2026].includes(Number(data.year)))throw new Error('That private summary link is invalid.');
  data.calendar=String(data.calendarCounts||'').split(',').slice(0,366).map(count=>({count:Math.max(0,Math.min(999,Number(count)||0))}));
  return data;
}
const palette=['#79d5fa','#efa21d','#5a90c0','#d8eafa'];
function heatmap(data){
  if(!data.calendar?.length)return '<p class="activity-note">The detailed activity calendar is available in a signed-in recap. This public summary includes searchable GitHub activity.</p>';
  const cells=data.calendar.map(day=>`<i class="h${Math.min(4,Math.ceil((day.count||0)/3))}" title="${number(day.count)} contributions"></i>`).join('');
  return `<div class="heatmap" aria-label="${data.year} contribution activity">${cells}</div><p class="activity-note">${number(data.activeDays)} active days · longest streak ${number(data.longestStreak)} days · peak month ${safe(data.peakMonth||'—')}</p>`;
}
function render(data){
  const who=String(data.user.name||data.user.login).slice(0,70);
  const login=String(data.user.login).slice(0,39);
  const total=data.private&&Number.isFinite(Number(data.reportedContributions))&&data.reportedContributions!==null?Number(data.reportedContributions):Number(data.commits)||0;
  const label=data.private&&data.reportedContributions!==null?'GITHUB REPORTED CONTRIBUTIONS':'SEARCHABLE PUBLIC COMMITS';
  const joined=Number.parseInt(String(data.user.created_at||'').slice(0,4),10);
  const years=joined?Math.max(0,Number(data.year)-joined):null;
  const lang=data.languages?.slice(0,4)||[];
  const langTotal=lang.reduce((sum,x)=>sum+(Number(x.count)||0),0)||1;
  const avatar=/^https:\/\/avatars\.githubusercontent\.com\//.test(data.user.avatar_url||'')?`<img class="avatar" src="${safe(data.user.avatar_url)}" alt="${safe(who)} avatar">`:`<div class="avatar" aria-hidden="true"></div>`;
  const repo=data.topRepo;
  const player=data.private&&data.longestStreak>=30?['STREAK KEEPER',`${number(data.longestStreak)}-DAY STREAK`]:data.reviews>=50?['CODE REVIEWER',`${number(data.reviews)} REVIEWS`]:data.prs>=50?['PR SHIPPER',`${number(data.prs)} ${data.private?'PR CONTRIBUTIONS':'MERGED PRS'}`]:data.private&&data.activeDays>=200?['DAILY BUILDER',`${number(data.activeDays)} ACTIVE DAYS`]:['CODE BUILDER',`${number(data.commits)} ${data.private?'COUNTED':'PUBLIC'} COMMITS`];
  document.getElementById('mode-pill').textContent=data.private?'SHARED PRIVATE SNAPSHOT':'PUBLIC SUMMARY';
  root.innerHTML=`<article class="poster"><div class="poster-header"><div><div class="eyebrow">// YEAR_IN_CODE · ${data.private?'SIGNED SNAPSHOT':'PUBLIC BUILD'}</div><div class="identity">${avatar}<div><h1>${safe(who)}</h1><p>@${safe(login)}</p>${years?`<span class="tag">YEAR ${years} ON GITHUB</span>`:''}</div></div></div><div class="year-box"><small>BUILD ${data.year} // ${data.year>=new Date().getFullYear()?'IN PROGRESS':'COMPLETE'}</small><strong>${data.year}</strong></div></div><div class="hazard" aria-hidden="true"></div><div class="hero-grid"><div class="total-card"><div class="stat-label">${label}</div><div class="total-number">${number(total)}</div><div class="metrics-line"><span>${number(data.commits)} COMMITS</span><span>${number(data.prs)} PRS</span><span>${number(data.issues)} ISSUES</span><span>${number(data.reviews||0)} REVIEWS</span></div></div><div class="side-stats"><div><span>NEW REPOSITORIES</span><strong>${number(data.repos)}</strong></div><div><span>${data.private?'LONGEST STREAK':'TOP REPO STARS'}</span><strong>${data.private?`${number(data.longestStreak)} days`:number(repo?.stargazers_count)}</strong></div><div><span>${data.private?'ACTIVE DAYS':'TOP LANGUAGE'}</span><strong>${data.private?number(data.activeDays):safe(lang[0]?.name||'—')}</strong></div><div><span>${data.private?'PRIVATE REPOS IN APP':'PULL REQUESTS'}</span><strong>${data.private?number(data.accessiblePrivateRepos):number(data.prs)}</strong></div><div><span>${data.private?'RESTRICTED COUNT':'YEAR'}</span><strong>${data.private?number(data.privateContributions):data.year}</strong></div></div></div><div class="section-label">TOP LANGUAGES // ${data.private?'BY COUNTED COMMITS':'BY NEW PUBLIC REPOS'}</div><div class="language-bar" aria-label="Language breakdown">${lang.map((x,i)=>`<i style="width:${Math.max(2,(Number(x.count)||0)/langTotal*100)}%;background:${palette[i]}"></i>`).join('')}</div><div class="lang-legend">${lang.map((x,i)=>`<span><b style="background:${palette[i]}"></b>${safe(x.name)} ${Math.round((Number(x.count)||0)/langTotal*100)}%</span>`).join('')||'<span>No language data available</span>'}</div><div class="feature-grid"><div class="feature repo"><div class="small-label">TOP REPOSITORY</div><h2>${safe(repo?.name||'Still building')}</h2><p>${repo?`${safe(repo.isPrivate?'PRIVATE':'PUBLIC')} · ${number(repo.stargazers_count)} STARS · ${safe(repo.language||'UNKNOWN LANGUAGE')}`:'YOUR NEXT REPO IS WAITING'}</p></div><div class="feature player"><div class="small-label">DEVELOPER CLASS</div><h2>${player}</h2><p>${data.private?`${number(data.longestStreak)}-DAY STREAK`:'BUILT IN PUBLIC'}</p></div></div><div class="activity"><div class="activity-head"><span>${data.year} ACTIVITY</span><span>LESS ▪ ▪ ▪ ▪ MORE</span></div>${heatmap(data)}</div><div class="closing-line"><span>▶</span>${safe(login)}, ${data.private?`${number(data.reportedContributions??total)} reported contributions and a ${number(data.longestStreak)}-day streak tell your story.`:`${number(data.commits)} public commits and ${number(data.repos)} new repos tell your story.`}</div><div class="poster-foot"><span>⑂ main · ${data.private?'INCLUDES SHARED PRIVATE SNAPSHOT':'PUBLIC GITHUB DATA'}</span><span>GITHUB WRAPPED ${data.year}</span></div>${data.private?'<p class="privacy-note"><strong>Private snapshot:</strong> Anyone with this link can view the stats and repository name shown here. The link contains no GitHub access token.</p>':''}${data.incomplete?'<p class="privacy-note">Some GitHub data could not be counted; this summary may be incomplete.</p>':''}</article>`;
  const tag=root.querySelector('.tag');
  if(tag&&years!==null)tag.textContent=`${years} YEARS ON GITHUB`;
  root.querySelector('.feature.player h2').textContent=player[0];
  root.querySelector('.feature.player p').textContent=player[1];
  const stats=root.querySelector('.side-stats');
  const addStat=(label,value)=>{if(value===null||value===undefined||value==='')return;const row=document.createElement('div');const name=document.createElement('span');const fact=document.createElement('strong');name.textContent=label;fact.textContent=String(value);row.append(name,fact);stats.append(row);};
  if(data.private){
    addStat('PEAK WEEKDAY',data.peakWeekday);
    addStat('PEAK DATE',data.peakDate&&data.peakCount?`${data.peakDate.slice(5)} · ${number(data.peakCount)}`:null);
    addStat('ACCESSIBLE REPOS',data.totalRepositories==null?null:number(data.totalRepositories));
    addStat('STARS ON OWN REPOS',data.starsOnOwnRepos==null?null:number(data.starsOnOwnRepos));
    addStat(`VS ${data.year-1}`,data.growthPercent==null?null:`${data.growthPercent>=0?'+':''}${number(data.growthPercent)}%`);
  }else{
    addStat('PUBLIC REPOS NOW',data.totalRepositories==null?null:number(data.totalRepositories));
    addStat('STARS ON NEW REPOS',data.starsOnOwnRepos==null?null:number(data.starsOnOwnRepos));
  }
  if(data.private&&data.ai&&typeof data.ai.headline==='string'&&typeof data.ai.narrative==='string'){
    const panel=document.createElement('section');panel.className='summary-ai';
    const label=document.createElement('div');label.className='small-label';label.textContent='AI PERSONALIZED RECAP';
    const heading=document.createElement('h2');heading.textContent=data.ai.headline.slice(0,80);
    const copy=document.createElement('p');copy.textContent=data.ai.narrative.slice(0,190);
    panel.append(label,heading,copy);root.querySelector('.closing-line')?.before(panel);
  }
}
copyButton.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(location.href);copyButton.textContent='Link copied!';}catch{copyButton.textContent='Copy the address above';}});
async function decoratePublic(data){try{const response=await fetch('/api/github/public-personalize',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({login:data.user.login,year:data.year,commits:data.commits,prs:data.prs,issues:data.issues,repos:data.repos,languages:data.languages})});const result=await response.json();if(!response.ok)throw new Error(result.error||'AI profile line unavailable.');const panel=document.createElement('section');panel.className='summary-ai';const label=document.createElement('div');label.className='small-label';label.textContent='AI PROFILE NOTE';const heading=document.createElement('h2');heading.textContent=String(result.ai.headline||'').slice(0,80);const copy=document.createElement('p');copy.textContent=String(result.ai.narrative||'').slice(0,190);panel.append(label,heading,copy);root.querySelector('.closing-line')?.before(panel);}catch(error){const note=document.createElement('p');note.className='privacy-note';note.textContent=`AI profile note unavailable: ${error.message}`;root.querySelector('.closing-line')?.before(note);}}
(async()=>{try{if(location.hash.startsWith('#wrapped='))render(privateSnapshot());else{const login=params.get('u'),year=Number(params.get('year'));if(!validUser(login)||![2025,2026].includes(year))throw new Error('Choose a GitHub user and year from the home page.');const data=await publicData(login,year);render(data);decoratePublic(data);}}catch(error){root.innerHTML=`<div class="error">${safe(error.message||'Could not load this summary.')}<p><a href="/">Create a Wrapped →</a></p></div>`;}})();
