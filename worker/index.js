const HTML = __INDEX_HTML__;
const SUMMARY_HTML = __SUMMARY_HTML__;
const CSS = __STYLE_CSS__;
const PROGRAMMER_CSS = __PROGRAMMER_CSS__;
const WRAPPED_CSS = __WRAPPED_CSS__;
const SUMMARY_CSS = __SUMMARY_CSS__;
const SUMMARY_JS = __SUMMARY_JS__;
const JS = __APP_JS__;
const LI_HTML = __LINKEDIN_HTML__;
const LI_THEME_CSS = __LINKEDIN_THEME_CSS__;
const LI_CSS = __LINKEDIN_CSS__;
const LI_JS = __LINKEDIN_MJS__;
const LI_PARSE_JS = __LINKEDIN_PARSE_MJS__;
const SESSION = '__Host-ghw_session';
const FLOW = '__Host-ghw_flow';
const aiCache = new Map();
const aiRate = new Map();
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {status, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers}});
const redirect = (url, headers = {}) => new Response(null,{status:302,headers:{location:url,'cache-control':'no-store',...headers}});
const cookie = (name, value, maxAge) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const clearCookie = name => cookie(name,'',0);
const getCookie = (request, name) => (request.headers.get('cookie') || '').split(';').map(x=>x.trim()).find(x=>x.startsWith(`${name}=`))?.slice(name.length+1);
const encoder = new TextEncoder();
const b64 = data => btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64 = value => Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
const random = (bytes=32) => b64(crypto.getRandomValues(new Uint8Array(bytes)));
async function key(env){const digest=await crypto.subtle.digest('SHA-256',encoder.encode(env.SESSION_SECRET));return crypto.subtle.importKey('raw',digest,'AES-GCM',false,['encrypt','decrypt']);}
async function seal(data,env){const iv=crypto.getRandomValues(new Uint8Array(12));const bytes=encoder.encode(JSON.stringify(data));const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(env),bytes);return `${b64(iv)}.${b64(encrypted)}`;}
async function open(value,env){try{if(!value)return null;const [iv,body]=value.split('.');const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},await key(env),unb64(body));return JSON.parse(new TextDecoder().decode(bytes));}catch{return null;}}
async function digest(value){return b64(await crypto.subtle.digest('SHA-256',encoder.encode(value)));}
function configured(env){return !!(env.GITHUB_APP_CLIENT_ID && env.GITHUB_APP_CLIENT_SECRET && env.SESSION_SECRET);}
function secureHeaders(type){return {'content-type':type,'cache-control':'public, max-age=300','x-content-type-options':'nosniff','referrer-policy':'strict-origin-when-cross-origin'};}
async function tokenExchange(params,env){const body=new URLSearchParams({...params,client_id:env.GITHUB_APP_CLIENT_ID,client_secret:env.GITHUB_APP_CLIENT_SECRET});const response=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},body});const result=await response.json();if(!response.ok||!result.access_token)throw new Error(result.error_description||'GitHub token exchange failed');return result;}
async function github(path,token,method='GET',body){const response=await fetch(`https://api.github.com${path}`,{method,headers:{accept:'application/vnd.github+json',authorization:`Bearer ${token}`,'content-type':'application/json','user-agent':'github-wrapped-site'},body:body?JSON.stringify(body):undefined});const data=await response.json();if(!response.ok)throw new Error(data.message||`GitHub returned ${response.status}`);return data;}
async function sessionFrom(request,env){let data=await open(getCookie(request,SESSION),env);if(!data?.access_token)return null;let changed=false;if(data.expires_at&&Date.now()>data.expires_at-120000){if(!data.refresh_token)return null;const refreshed=await tokenExchange({grant_type:'refresh_token',refresh_token:data.refresh_token},env);data={...data,access_token:refreshed.access_token,refresh_token:refreshed.refresh_token||data.refresh_token,expires_at:Date.now()+(refreshed.expires_in||28800)*1000};changed=true;}return {data,changed};}
const query = `query Wrapped($from: DateTime!, $to: DateTime!, $prevFrom: DateTime!, $prevTo: DateTime!) { viewer { login name avatarUrl createdAt current: contributionsCollection(from:$from,to:$to) { totalCommitContributions totalPullRequestContributions totalPullRequestReviewContributions totalIssueContributions totalRepositoryContributions restrictedContributionsCount contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } commitContributionsByRepository(maxRepositories:100) { repository { name nameWithOwner isPrivate stargazerCount primaryLanguage { name } } contributions { totalCount } } } previous: contributionsCollection(from:$prevFrom,to:$prevTo) { contributionCalendar { totalContributions } } } }`;
function yearRange(year){return {from:`${year}-01-01T00:00:00Z`,to:`${year}-12-31T23:59:59Z`};}
async function installedRepositories(token,appSlug){
  const installations=await github('/user/installations?per_page=100',token);
  const own=(installations.installations||[]).filter(x=>x.app_slug===appSlug);
  const repos=[];let incomplete=own.length>10;
  for(const installation of own.slice(0,10)){
    let fetched=0;
    for(let page=1;page<=10;page++){
      const batch=await github(`/user/installations/${installation.id}/repositories?per_page=100&page=${page}`,token);
      repos.push(...(batch.repositories||[]));
      fetched+=(batch.repositories||[]).length;
      if(fetched>=batch.total_count||!batch.repositories?.length)break;
      if(page===10)incomplete=true;
    }
  }
  return {repos:[...new Map(repos.map(repo=>[repo.full_name,repo])).values()],incomplete};
}
async function privateCommitCount(repo,login,year,token){
  const params=new URLSearchParams({author:login,since:`${year}-01-01T00:00:00Z`,until:`${year}-12-31T23:59:59Z`,per_page:'1'});
  const response=await fetch(`https://api.github.com/repos/${encodeURIComponent(repo.full_name).replace('%2F','/')}/commits?${params}`,{headers:{accept:'application/vnd.github+json',authorization:`Bearer ${token}`,'user-agent':'github-wrapped-site'}});
  if(response.status===409)return 0;
  if(!response.ok)throw new Error(`GitHub could not count commits in ${repo.full_name}`);
  const page=await response.json();
  if(!page.length)return 0;
  const last=response.headers.get('link')?.match(/[?&]page=(\d+)>; rel="last"/);
  return last?Number(last[1]):1;
}
function calendarStats(weeks,year){
  const days=(weeks||[]).flatMap(w=>w.contributionDays||[]).filter(d=>d.date.startsWith(String(year))).map(d=>({date:d.date,count:d.contributionCount||0}));
  let streak=0,longestStreak=0,peakDate=null,peakCount=0;
  const monthly=new Map(),weekdays=new Array(7).fill(0);
  for(const day of days){
    streak=day.count?streak+1:0;longestStreak=Math.max(longestStreak,streak);
    if(day.count>peakCount){peakCount=day.count;peakDate=day.date;}
    const month=day.date.slice(0,7);monthly.set(month,(monthly.get(month)||0)+day.count);
    weekdays[new Date(`${day.date}T00:00:00Z`).getUTCDay()]+=day.count;
  }
  const peak=[...monthly].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const peakMonth=peak?new Date(`${peak}-01T00:00:00Z`).toLocaleString('en',{month:'long',timeZone:'UTC'}):null;
  const peakWeekday=Math.max(...weekdays)>0?['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][weekdays.indexOf(Math.max(...weekdays))]:null;
  return {calendar:days,activeDays:days.filter(d=>d.count>0).length,longestStreak,peakMonth,peakDate,peakCount,peakWeekday};
}
async function privateWrapped(token,year,env){
  const current=yearRange(year),previous=yearRange(year-1);
  const result=await github('/graphql',token,'POST',{query,variables:{...current,prevFrom:previous.from,prevTo:previous.to}});
  if(result.errors?.length)throw new Error(result.errors[0].message||'GitHub could not prepare this recap');
  const viewer=result.data?.viewer;
  const c=viewer?.current;
  if(!c)throw new Error('GitHub returned no contribution data');
  const repoContributions=c.commitContributionsByRepository||[];
  const known=new Set(repoContributions.map(x=>x.repository.nameWithOwner));
  const installed=await installedRepositories(token,env.GITHUB_APP_SLUG).catch(()=>({repos:[],incomplete:true}));
  const privateRepos=installed.repos.filter(x=>x.private);
  const extraRepos=privateRepos.filter(x=>!known.has(x.full_name));
  let incomplete=installed.incomplete||extraRepos.length>80;
  const extras=[];
  for(let index=0;index<Math.min(extraRepos.length,80);index+=5){
    const batch=await Promise.all(extraRepos.slice(index,index+5).map(async repo=>{
      try{return {repo,count:await privateCommitCount(repo,viewer.login,year,token)};}
      catch{return {repo,count:0,failed:true};}
    }));
    extras.push(...batch);
    if(batch.some(x=>x.failed))incomplete=true;
  }
  const extraCommits=extras.reduce((sum,x)=>sum+x.count,0);
  const ranked=[...repoContributions.map(x=>({count:x.contributions.totalCount,repo:{name:x.repository.name,description:null,stargazers_count:x.repository.stargazerCount,language:x.repository.primaryLanguage?.name,isPrivate:x.repository.isPrivate}})),...extras.map(x=>({count:x.count,repo:{name:x.repo.name,description:x.repo.description,stargazers_count:x.repo.stargazers_count,language:x.repo.language,isPrivate:true}}))].sort((a,b)=>b.count-a.count);
  const langCounts=new Map();
  for(const item of repoContributions){const name=item.repository.primaryLanguage?.name;if(name)langCounts.set(name,(langCounts.get(name)||0)+(item.contributions.totalCount||0));}
  for(const item of extras){if(item.repo.language)langCounts.set(item.repo.language,(langCounts.get(item.repo.language)||0)+item.count);}
  const languages=[...langCounts].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,count])=>({name,count}));
  const addedRepos=extraRepos.filter(x=>x.created_at?.startsWith(String(year))).length;
  const prior=viewer.previous?.contributionCalendar?.totalContributions||0;
  const reported=c.contributionCalendar?.totalContributions??null;
  const growthPercent=prior&&reported!==null?Math.round((reported-prior)/prior*100):null;
  const ownRepos=installed.repos.filter(x=>x.owner?.login?.toLowerCase()===viewer.login.toLowerCase());
  const starsOnOwnRepos=ownRepos.reduce((sum,x)=>sum+(x.stargazers_count||0),0);
  return {user:{login:viewer.login,name:viewer.name||viewer.login,avatar_url:viewer.avatarUrl,created_at:viewer.createdAt},year,reportedContributions:reported,growthPercent,totalRepositories:installed.repos.length,starsOnOwnRepos,commits:(c.totalCommitContributions||0)+extraCommits,privateRepoCommits:extraCommits,accessiblePrivateRepos:privateRepos.length,prs:c.totalPullRequestContributions||0,reviews:c.totalPullRequestReviewContributions||0,issues:c.totalIssueContributions||0,repos:(c.totalRepositoryContributions||0)+addedRepos,privateContributions:c.restrictedContributionsCount||0,topRepo:ranked[0]?.repo||null,languages,languageBasis:'PRIMARY REPO LANGUAGES WEIGHTED BY COMMIT COUNTS',...calendarStats(c.contributionCalendar?.weeks,year),private:true,incomplete};
}
async function personalizedRecap(data,env){
  const facts={profile:data.user?.login||null,year:data.year,visibility:data.private?'signed-in contribution data':'searchable public GitHub data',commits:data.commits,pullRequests:data.prs,reviews:data.reviews,issues:data.issues,newRepositories:data.repos,activeDays:data.activeDays,longestStreak:data.longestStreak,peakMonth:data.peakMonth,growthPercent:data.growthPercent,topLanguages:(data.languages||[]).slice(0,3).map(x=>x.name)};
  const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{authorization:`Bearer ${env.OPENROUTER_API_KEY}`,'content-type':'application/json','HTTP-Referer':env.PUBLIC_BASE_URL||'https://wrapped.iamhaziqhalifi.my','X-Title':'Code Wrapped by Haziq'},body:JSON.stringify({model:env.OPENROUTER_MODEL||'openai/gpt-4.1-mini',temperature:0.65,max_tokens:220,response_format:{type:'json_object'},messages:[{role:'system',content:'Write a concise, specific GitHub recap for the selected year. It may still be in progress. Return only JSON with headline (3-7 words), narrative (one or two sentences, max 190 characters), and shareLine (one sentence, max 110 characters). Use only supplied facts and preserve whether the data is public or signed-in. Do not invent metrics, infer work habits or health, or claim repository impact. Make the tone witty and recognizable to developers, without generic praise. Do not include repository names.'},{role:'user',content:JSON.stringify(facts)}]})});
  if(!response.ok){const problem=await response.json().catch(()=>({}));console.error('OpenRouter request failed',{status:response.status,code:problem?.error?.code||null,message:String(problem?.error?.message||'').slice(0,160)});throw new Error(`AI personalization is temporarily unavailable (OpenRouter ${response.status}).`);}
  const payload=await response.json();
  let copy;
  try{copy=JSON.parse(payload.choices?.[0]?.message?.content||'');}catch{throw new Error('AI personalization returned an unreadable result.');}
  const clean=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
  const ai={headline:clean(copy.headline,80),narrative:clean(copy.narrative,190),shareLine:clean(copy.shareLine,110)};
  if(!ai.headline||!ai.narrative||!ai.shareLine)throw new Error('AI personalization returned an incomplete result.');
  return ai;
}
export default {async fetch(request,env){const url=new URL(request.url);const path=url.pathname;
  if(path==='/')return new Response(HTML,{headers:secureHeaders('text/html; charset=utf-8')});
  if(path==='/summary')return new Response(SUMMARY_HTML,{headers:secureHeaders('text/html; charset=utf-8')});
  if(path==='/style.css')return new Response(CSS,{headers:secureHeaders('text/css; charset=utf-8')});
  if(path==='/programmer.css')return new Response(PROGRAMMER_CSS,{headers:secureHeaders('text/css; charset=utf-8')});
  if(path==='/wrapped.css')return new Response(WRAPPED_CSS,{headers:secureHeaders('text/css; charset=utf-8')});
  if(path==='/summary.css')return new Response(SUMMARY_CSS,{headers:secureHeaders('text/css; charset=utf-8')});
  if(path==='/summary.js')return new Response(SUMMARY_JS,{headers:secureHeaders('text/javascript; charset=utf-8')});
  if(path==='/app.js')return new Response(JS,{headers:secureHeaders('text/javascript; charset=utf-8')});
  if(path==='/linkedin')return new Response(LI_HTML,{headers:secureHeaders('text/html; charset=utf-8')});
  if(path==='/linkedin-theme.css')return new Response(LI_THEME_CSS,{headers:secureHeaders('text/css; charset=utf-8')});
  if(path==='/linkedin.css')return new Response(LI_CSS,{headers:secureHeaders('text/css; charset=utf-8')});
  if(path==='/linkedin.mjs')return new Response(LI_JS,{headers:secureHeaders('text/javascript; charset=utf-8')});
  if(path==='/linkedin-parse.mjs')return new Response(LI_PARSE_JS,{headers:secureHeaders('text/javascript; charset=utf-8')});
  if(path==='/api/github/status')return json({configured:configured(env)});
  if(path==='/api/github/public-personalize'){
    if(request.method!=='POST')return json({error:'Use POST to personalize.'},405);
    if(request.headers.get('origin')!==url.origin)return json({error:'This request must come from the Wrapped site.'},403);
    if(!env.OPENROUTER_API_KEY)return json({error:'AI personalization is not configured.'},503);
    if(Number(request.headers.get('content-length')||0)>4096)return json({error:'Request is too large.'},413);
    try{
      const body=await request.text();if(body.length>4096)return json({error:'Request is too large.'},413);const input=JSON.parse(body);
      const login=String(input?.login||'');const year=Number(input?.year);
      if(!/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login)||![2025,2026].includes(year))return json({error:'Invalid profile or year.'},400);
      const metric=value=>Math.max(0,Math.min(10000000,Math.floor(Number(value)||0)));
      const languages=Array.isArray(input.languages)?input.languages.slice(0,3).map(x=>({name:String(x?.name||'').replace(/[^a-zA-Z0-9+#. ]/g,'').slice(0,30)})).filter(x=>x.name):[];
      const data={user:{login},year,private:false,commits:metric(input.commits),prs:metric(input.prs),issues:metric(input.issues),repos:metric(input.repos),languages};
      const key=`public:${login.toLowerCase()}:${year}:${data.commits}:${data.prs}:${data.issues}:${data.repos}`;
      const cached=aiCache.get(key);if(cached&&Date.now()-cached.at<12*60*60*1000)return json({ai:cached.ai});
      const ip=request.headers.get('cf-connecting-ip')||'unknown';const rate=aiRate.get(ip);if(rate&&Date.now()-rate.at<60*60*1000&&rate.count>=20)return json({error:'AI recap limit reached. Try later.'},429);
      aiRate.set(ip,{at:rate&&Date.now()-rate.at<60*60*1000?rate.at:Date.now(),count:rate&&Date.now()-rate.at<60*60*1000?rate.count+1:1});
      const ai=await personalizedRecap(data,env);if(aiCache.size>500)aiCache.clear();aiCache.set(key,{ai,at:Date.now()});return json({ai});
    }catch(error){return json({error:error.message||'AI recap is unavailable.'},502);}
  }
  if(!path.startsWith('/api/github/'))return new Response('Not found',{status:404});
  if(!configured(env))return json({error:'GitHub sign-in is being set up.'},503);
  try{
    if(path==='/api/github/install'){
      if(!/^[a-z0-9-]+$/.test(env.GITHUB_APP_SLUG||''))return json({error:'Repository access is not configured.'},503);
      return redirect(`https://github.com/apps/${env.GITHUB_APP_SLUG}/installations/new`);
    }
    if(path==='/api/github/login'){
      const state=random();const verifier=random(48);const challenge=await digest(verifier);const flow=await seal({state,verifier,created:Date.now()},env);const auth=new URL('https://github.com/login/oauth/authorize');auth.searchParams.set('client_id',env.GITHUB_APP_CLIENT_ID);auth.searchParams.set('redirect_uri',`${url.origin}/api/github/callback`);auth.searchParams.set('state',state);auth.searchParams.set('code_challenge',challenge);auth.searchParams.set('code_challenge_method','S256');return redirect(auth.toString(),{'set-cookie':cookie(FLOW,flow,600)});
    }
    if(path==='/api/github/callback'){
      const flow=await open(getCookie(request,FLOW),env);const state=url.searchParams.get('state');const code=url.searchParams.get('code');if(!flow||!state||!code||flow.state!==state||Date.now()-flow.created>600000)return json({error:'GitHub sign-in expired. Please try again.'},400,{'set-cookie':clearCookie(FLOW)});
      const exchanged=await tokenExchange({code,redirect_uri:`${url.origin}/api/github/callback`,code_verifier:flow.verifier},env);const session={access_token:exchanged.access_token,refresh_token:exchanged.refresh_token||null,expires_at:Date.now()+(exchanged.expires_in||28800)*1000};const sealed=await seal(session,env);const headers=new Headers({location:'/?private=1&year=2026','cache-control':'no-store'});headers.append('set-cookie',clearCookie(FLOW));headers.append('set-cookie',cookie(SESSION,sealed,60*60*24*30));return new Response(null,{status:302,headers});
    }
    if(path==='/api/github/logout')return redirect('/',{'set-cookie':clearCookie(SESSION)});
    const session=await sessionFrom(request,env);if(!session)return json({error:'Sign in with GitHub to view private activity.'},401);
    const extra=session.changed?{'set-cookie':cookie(SESSION,await seal(session.data,env),60*60*24*30)}:{};
    if(path==='/api/github/me'){const me=await github('/user',session.data.access_token);return json({login:me.login,name:me.name,avatar_url:me.avatar_url},200,extra);}
    if(path==='/api/github/wrapped') {const year=Number(url.searchParams.get('year'));if(![2025,2026].includes(year))return json({error:'Choose 2025 or 2026.'},400);return json(await privateWrapped(session.data.access_token,year,env),200,extra);}
    if(path==='/api/github/personalize'){
      if(request.method!=='POST')return json({error:'Use POST to personalize.'},405);
      if(request.headers.get('origin')!==url.origin)return json({error:'This request must come from the Wrapped site.'},403);
      if(!env.OPENROUTER_API_KEY)return json({error:'AI personalization is being set up.'},503);
      const year=Number(url.searchParams.get('year'));
      if(![2025,2026].includes(year))return json({error:'Choose 2025 or 2026.'},400);
      const wrapped=await privateWrapped(session.data.access_token,year,env);
      const cacheKey=`${wrapped.user.login.toLowerCase()}:${year}:${wrapped.reportedContributions}:${wrapped.commits}`;
      const cached=aiCache.get(cacheKey);
      if(cached&&Date.now()-cached.at<12*60*60*1000)return json({ai:cached.ai},200,extra);
      const ai=await personalizedRecap(wrapped,env);
      if(aiCache.size>500)aiCache.clear();
      aiCache.set(cacheKey,{ai,at:Date.now()});
      return json({ai},200,extra);
    }
    return json({error:'Not found'},404);
  }catch(error){return json({error:error.message||'Something went wrong with GitHub sign-in.'},502);}
}};
