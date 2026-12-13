/* Elytraflight's Skill Tree: pure, DOM-free learning-plan simulation + timing helpers.
   Loaded as window.SkillSim in the page; the tests also run this exact block under node. */
(function(root){
'use strict';
var READY_TIER=3;
var DEFAULT_MIN=10, MIN_SAMPLES=3, MIN_SEC=20, CAP_SEC=1800, MAX_SAMPLES=200;

function numOr(v,d){v=Number(v);return isFinite(v)&&v>=0?v:d}
function round2(x){return Math.round(x*100)/100}

function simulate(graph,start,opts){
  opts=opts||{};
  var tp=numOr(opts.practiceMin,DEFAULT_MIN),tc=numOr(opts.challengeMin,DEFAULT_MIN);
  var ids=graph.ids.slice(),inSet={};ids.forEach(function(i){inSet[i]=1});
  var pre={},top={},tier={};
  ids.forEach(function(id){
    pre[id]=(graph.prereqs[id]||[]).filter(function(p){return inSet[p]&&p!==id});
    var m=graph.maxTier&&graph.maxTier[id];top[id]=m==null?4:Math.max(0,Math.min(4,m|0));
    var t=(start&&start[id])|0;tier[id]=Math.max(0,Math.min(top[id],t));
  });
  var need=function(p){return Math.min(READY_TIER,top[p])};
  function counts(){var c=[0,0,0,0,0];ids.forEach(function(id){c[tier[id]]++});return c}
  var practicedAt={},reachedAt={};
  ids.forEach(function(id){reachedAt[id]={};for(var t=0;t<=tier[id];t++)reachedAt[id][t]=0});
  var startCounts=counts(),rows=[],cum=0,guard=1000;
  var layers=opts.rowLayers;
  function finished(){return ids.every(function(id){return tier[id]>=top[id]})}
  var out={ok:true,stuck:false,scope:ids.length,startCounts:startCounts,practiceMin:tp,challengeMin:tc};
  while(!finished()){
    if(rows.length>=guard){out.ok=false;out.stuck=true;break}
    var snap={};ids.forEach(function(id){snap[id]=tier[id]});
    var ready=ids.filter(function(id){return snap[id]===0&&top[id]>=1&&pre[id].every(function(p){return snap[p]>=need(p)})});
    // Every mode passes rowLayers. A ready skill joins this session only when
    // its row is at most one above the lowest row that still has an unfinished
    // skill. Without the map, every ready skill stays in this session.
    if(layers&&ready.length){
      var minL=Infinity;
      ids.forEach(function(id){
        if(snap[id]>=top[id])return;
        var L=layers[id];
        if(typeof L!=='number'||!isFinite(L))L=0;
        if(L<minL)minL=L;
      });
      if(!(minL<Infinity))minL=0;
      var cap=minL+1;
      ready=ready.filter(function(id){
        var L=layers[id];
        if(typeof L!=='number'||!isFinite(L))L=0;
        return L<=cap;
      });
    }
    var chal=ids.filter(function(id){return snap[id]>=1&&snap[id]<top[id]});
    if(!ready.length&&!chal.length){out.ok=false;out.stuck=true;break}
    var n=rows.length+1;
    ready.forEach(function(id){tier[id]=1;practicedAt[id]=n;reachedAt[id][1]=n});
    var ch=chal.map(function(id){var from=snap[id];tier[id]=from+1;reachedAt[id][from+1]=n;return {id:id,from:from,to:from+1}});
    var minutes=ready.length*tp+ch.length*tc;cum+=minutes;
    rows.push({n:n,practiced:ready,challenges:ch,minutes:round2(minutes),cumulative:round2(cum),tiers:counts()});
  }
  out.rows=rows;out.sessions=rows.length;out.totalMinutes=round2(cum);out.endCounts=counts();
  out.practiceCount=rows.reduce(function(a,r){return a+r.practiced.length},0);
  out.challengeCount=rows.reduce(function(a,r){return a+r.challenges.length},0);
  out.critical={chain:[],sessions:rows.length};
  if(out.ok&&rows.length){
    var finish={};ids.forEach(function(id){finish[id]=reachedAt[id][top[id]]!=null?reachedAt[id][top[id]]:0});
    var last=Math.max.apply(null,ids.map(function(id){return finish[id]}));
    var memo={};
    var trace=function(id){
      if(memo[id])return memo[id];
      var ps=practicedAt[id],best=[id];
      if(ps&&ps>1){
        pre[id].forEach(function(p){
          var prior=reachedAt[p][need(p)];
          // With row layers, a ready skill can wait more than one session, so
          // any earlier session still counts. Without them, the predecessor
          // is the previous session.
          var onPath=layers?prior>0&&prior<ps:prior===ps-1;
          if(onPath){var c=trace(p).concat([id]);if(c.length>best.length)best=c}
        });
      }
      return memo[id]=best;
    };
    var bestChain=[];
    ids.forEach(function(id){if(finish[id]===last){var c=trace(id);if(c.length>bestChain.length)bestChain=c}});
    out.critical={chain:bestChain,sessions:rows.length};
  }
  return out;
}

function sampleList(l){return Array.isArray(l)?l.filter(function(x){return x&&isFinite(Number(x.s))&&Number(x.s)>=MIN_SEC&&isFinite(Number(x.t))}).map(function(x){return {s:Math.min(CAP_SEC,Math.round(Number(x.s))),t:Number(x.t)}}).slice(-MAX_SAMPLES):[]}

function addSample(list,seconds,t){
  var s=Number(seconds);list=sampleList(list);
  if(!isFinite(s)||s<MIN_SEC)return {list:list,added:false};
  list=list.concat([{s:Math.min(CAP_SEC,Math.round(s)),t:isFinite(Number(t))?Number(t):0}]).slice(-MAX_SAMPLES);
  return {list:list,added:true};
}

function estimate(list,dflt,minN){
  list=sampleList(list);dflt=dflt==null?DEFAULT_MIN:dflt;minN=minN==null?MIN_SAMPLES:minN;
  var n=list.length;
  if(n>=minN){var mean=list.reduce(function(a,x){return a+x.s},0)/n/60;return {minutes:Math.round(mean*10)/10,n:n,source:'measured',need:minN}}
  return {minutes:dflt,n:n,source:'default',need:minN};
}

function normalizeTiming(raw){
  var o={version:1,practice:[],challenge:[],override:{practice:null,challenge:null}};
  if(!raw||typeof raw!=='object')return o;
  o.practice=sampleList(raw.practice);o.challenge=sampleList(raw.challenge);
  var ov=raw.override&&typeof raw.override==='object'?raw.override:{};
  ['practice','challenge'].forEach(function(k){var v=Number(ov[k]);o.override[k]=ov[k]!=null&&isFinite(v)&&v>0&&v<=600?v:null});
  return o;
}

function mergeSamples(a,b){
  var seen={},out=[];
  sampleList(a).concat(sampleList(b)).forEach(function(x){var k=x.t+':'+x.s;if(!seen[k]){seen[k]=1;out.push(x)}});
  return out.sort(function(x,y){return x.t-y.t}).slice(-MAX_SAMPLES);
}

function fmtDuration(min){
  var m=Math.round(min);if(m<60)return m+' min';
  var h=Math.floor(m/60),r=m%60;return h+' h'+(r?' '+r+' min':'');
}

/* Calendar dates are YYYY-MM-DD in the learner's local zone. A far exam is
   spread across at most ten years so a bad date cannot build a huge list. */
var MAX_STUDY_DAYS=3660;

function localISODate(d){
  if(typeof d==='string')return /^\d{4}-\d{2}-\d{2}$/.test(d)?d:'';
  d=d||new Date();
  var y=d.getFullYear(),m=d.getMonth()+1,day=d.getDate();
  return y+'-'+(m<10?'0':'')+m+'-'+(day<10?'0':'')+day;
}

function parseISODate(s){
  var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');
  if(!m)return null;
  var y=+m[1],mo=+m[2],d=+m[3];
  var dt=new Date(y,mo-1,d);
  if(dt.getFullYear()!==y||dt.getMonth()!==mo-1||dt.getDate()!==d)return null;
  return dt;
}

function addISODays(s,n){
  var dt=parseISODate(s);
  if(!dt)return '';
  dt.setDate(dt.getDate()+n);
  return localISODate(dt);
}

function daysBetween(a,b){
  var da=parseISODate(a),db=parseISODate(b);
  if(!da||!db)return NaN;
  var ua=Date.UTC(da.getFullYear(),da.getMonth(),da.getDate());
  var ub=Date.UTC(db.getFullYear(),db.getMonth(),db.getDate());
  return Math.round((ub-ua)/86400000);
}

function studyDayCount(today,examDate){
  var diff=daysBetween(today,examDate);
  if(!isFinite(diff))return 0;
  var n=diff>0?diff:1;
  return n>MAX_STUDY_DAYS?MAX_STUDY_DAYS:n;
}

function studyDates(today,examDate){
  var n=studyDayCount(today,examDate),out=[],i;
  for(i=0;i<n;i++)out.push(addISODays(today,i));
  return out;
}

function examCountdown(today,examDate){
  var diff=daysBetween(today,examDate);
  if(!isFinite(diff))return {days:null,text:''};
  if(diff===0)return {days:0,text:'Exam today'};
  if(diff===1)return {days:1,text:'Exam tomorrow'};
  if(diff>1)return {days:diff,text:'Exam in '+diff+' days'};
  var ago=-diff;
  if(ago===1)return {days:diff,text:'Exam was yesterday'};
  return {days:diff,text:'Exam was '+ago+' days ago'};
}

/* Session i lands on a study day. Fewer sessions than days leave gaps so the
   steps stay spaced. More sessions than days pack earlier steps onto earlier days. */
function sessionDayIndex(i,sessionCount,dayCount){
  if(!sessionCount||!dayCount||i<0||i>=sessionCount)return -1;
  if(sessionCount<=dayCount){
    if(sessionCount===1)return 0;
    return Math.round(i*(dayCount-1)/(sessionCount-1));
  }
  return Math.min(dayCount-1,Math.floor(i*dayCount/sessionCount));
}

function sessionsOnDay(sessionCount,dayCount,day){
  var out=[],i;
  for(i=0;i<sessionCount;i++)if(sessionDayIndex(i,sessionCount,dayCount)===day)out.push(i);
  return out;
}

function nextSessionDay(sessionCount,dayCount,afterDay){
  var best=-1,i,d;
  for(i=0;i<sessionCount;i++){
    d=sessionDayIndex(i,sessionCount,dayCount);
    if(d>afterDay&&(best<0||d<best))best=d;
  }
  return best;
}

function spreadSessionIndexes(sessionCount,dayCount){
  var days=[],d,i,day;
  for(d=0;d<dayCount;d++)days.push([]);
  for(i=0;i<sessionCount;i++){
    day=sessionDayIndex(i,sessionCount,dayCount);
    if(day>=0&&day<dayCount)days[day].push(i);
  }
  return days;
}

/* New skills keep the plan's order. Mastery challenges follow the spaced-review
   queue: least recently practiced first. Missing times count as never. */
/* One date per simulated session, spread with sessionsOnDay over the study
   days from today through the day before the exam. A future exam therefore
   never receives a session on or after its date. An exam dated today has a
   single study day (today), which is the exam day itself. */
function datesForExamSessions(sessionCount,today,examDate){
  var dayCount=studyDayCount(today,examDate),out=[],i,day;
  if(!sessionCount||sessionCount<0)return out;
  for(i=0;i<sessionCount;i++){
    day=sessionDayIndex(i,sessionCount,dayCount);
    if(day<0)day=0;
    out.push(addISODays(today,day)||today);
  }
  return out;
}

/* Interleave per-exam plans. Each plan's sessions already belong to one exam.
   They are dated on that exam's own study days, then grouped by date.
   Order on a date: earlier exam date, then the order the exams were saved,
   then the session index inside that exam. A step is type+id+from. The same
   step is kept once, at its earliest occurrence (so a skill shared by two
   exams is not scheduled twice). A session left with no items is dropped. */
function mergeExamSessionPlans(plans){
  var placed=[],seen={},sessions=[];
  (Array.isArray(plans)?plans:[]).forEach(function(plan){
    if(!plan)return;
    var rows=Array.isArray(plan.rows)?plan.rows:[];
    var dates=datesForExamSessions(rows.length,plan.today,plan.examDate);
    rows.forEach(function(row,i){
      var items=[],practiced=row&&Array.isArray(row.practiced)?row.practiced:[];
      var challenges=row&&Array.isArray(row.challenges)?row.challenges:[];
      practiced.forEach(function(id){
        if(typeof id==='string'&&id)items.push({type:'skill',id:id,from:0});
      });
      challenges.forEach(function(c){
        var id=typeof c==='string'?c:(c&&c.id);
        var from=c&&typeof c.from==='number'&&isFinite(c.from)?c.from:1;
        if(typeof id==='string'&&id)items.push({type:'challenge',id:id,from:from});
      });
      placed.push({
        date:dates[i]||plan.today,
        examId:plan.examId,
        examDate:plan.examDate,
        savedIndex:plan.savedIndex|0,
        sessionIndex:i,
        items:items
      });
    });
  });
  placed.sort(function(a,b){
    if(a.date<b.date)return -1;
    if(a.date>b.date)return 1;
    if(a.examDate<b.examDate)return -1;
    if(a.examDate>b.examDate)return 1;
    if(a.savedIndex!==b.savedIndex)return a.savedIndex-b.savedIndex;
    return a.sessionIndex-b.sessionIndex;
  });
  placed.forEach(function(p){
    var items=[];
    p.items.forEach(function(it){
      var key=it.type+'\0'+it.id+'\0'+it.from;
      if(seen[key])return;
      seen[key]=1;
      items.push({type:it.type,id:it.id,from:it.from});
    });
    if(!items.length)return;
    var session={n:sessions.length+1,date:p.date,examId:p.examId,items:items};
    sessions.push(session);
  });
  return sessions;
}

/* Pace against a saved plan. `sessions` are {date, complete}. Incomplete
   sessions before today count as behind; else incomplete sessions today;
   else completed sessions after today. */
/* A plan is stale when the upcoming exams differ from the snapshot in id,
   date, box, or skills. An exam whose date has passed is no longer upcoming
   on either side, so the calendar rolling forward is not a change. A label
   is not part of the comparison. */
function savedExamPlanStale(savedExams,currentExams,today){
  function stamp(snap){
    var skills=Array.isArray(snap&&snap.skills)?snap.skills.join('\0'):'';
    return [snap&&snap.id,snap&&snap.date,(snap&&snap.box)||'',skills].join('|');
  }
  function upcoming(list){
    return (Array.isArray(list)?list:[]).filter(function(exam){
      var days=daysBetween(today,exam&&exam.date);
      return isFinite(days)&&days>=0;
    }).map(stamp);
  }
  var current=upcoming(currentExams),prev=upcoming(savedExams),i;
  if(current.length!==prev.length)return true;
  for(i=0;i<current.length;i++)if(current[i]!==prev[i])return true;
  return false;
}

/* Pack items into parts of at most 60 minutes. One skill or challenge stays
   whole, so a single estimate over an hour is its own part. */
function splitSessionItems(items,practiceMin,challengeMin){
  var cap=60,tp=numOr(practiceMin,DEFAULT_MIN),tc=numOr(challengeMin,DEFAULT_MIN);
  var parts=[],batch=[],mins=0,i,it,m;
  items=Array.isArray(items)?items:[];
  for(i=0;i<items.length;i++){
    it=items[i];
    m=it&&it.type==='challenge'?tc:tp;
    if(batch.length&&mins+m>cap){parts.push(batch);batch=[];mins=0}
    batch.push(it);
    mins+=m;
  }
  if(batch.length)parts.push(batch);
  return parts;
}

function planPaceStatus(sessions,today,unit){
  var behind=0,todayLeft=0,ahead=0,i,s;
  var word=unit==='part'?'part':'session';
  sessions=Array.isArray(sessions)?sessions:[];
  for(i=0;i<sessions.length;i++){
    s=sessions[i];
    if(!s||typeof s.date!=='string')continue;
    if(s.date<today){if(!s.complete)behind++;}
    else if(s.date===today){if(!s.complete)todayLeft++;}
    else if(s.complete)ahead++;
  }
  function noun(n){return n===1?word:word+'s';}
  if(behind>0)return {kind:'behind',n:behind,text:behind+' '+noun(behind)+' behind'};
  if(todayLeft>0)return {kind:'today',n:todayLeft,text:todayLeft+' '+noun(todayLeft)+' left to complete today'};
  if(ahead===0)return {kind:'caught',n:0,text:'✓ all caught up!'};
  return {kind:'ahead',n:ahead,text:'⭐ '+ahead+' '+noun(ahead)+' ahead'};
}

/* ignore: don't schedule outside prerequisites. level2: cap them at READY_TIER.
   master: plan them to the top tier. Anything else is level2. */
function knownOutsidePrereqs(raw){
  return raw==='ignore'||raw==='level2'||raw==='master'?raw:null;
}

/* targetIds are the exam skills. lookup.prereqs(id), lookup.playable(id),
   lookup.top(id) describe the catalog. Outside prerequisites are playable
   prerequisites not in the target set, walked depth-first. In ignore mode
   they are left out of the graph, so simulate treats them as already met. */
function planSkillGraph(targetIds,lookup,mode){
  lookup=lookup||{};
  mode=knownOutsidePrereqs(mode)||'level2';
  var prereqOf=typeof lookup.prereqs==='function'?lookup.prereqs:function(){return []};
  var playable=typeof lookup.playable==='function'?lookup.playable:function(){return true};
  var topOf=typeof lookup.top==='function'?lookup.top:function(){return 4};
  var targets=[],inSet={},i,id;
  (Array.isArray(targetIds)?targetIds:[]).forEach(function(raw){
    if(typeof raw!=='string'||!raw||inSet[raw]||!playable(raw))return;
    inSet[raw]=1;
    targets.push(raw);
  });
  var extraList=[],extras={};
  function need(from){
    (prereqOf(from)||[]).forEach(function(p){
      // start-here is a display prerequisite. Gating already treats it as
      // satisfied, so a plan must not pull it in or hold a root for it.
      if(p==='start-here')return;
      if(typeof p!=='string'||!p||!playable(p)||inSet[p]||extras[p])return;
      extras[p]=1;
      extraList.push(p);
      need(p);
    });
  }
  if(mode!=='ignore')targets.forEach(need);
  var ids=targets.concat(extraList),prereqs={},maxTier={};
  for(i=0;i<ids.length;i++){
    id=ids[i];
    prereqs[id]=(prereqOf(id)||[]).filter(function(p){return p!=='start-here'&&ids.indexOf(p)!==-1});
    var t=Number(topOf(id));
    if(!isFinite(t))t=0;
    t=Math.max(0,Math.min(4,t|0));
    maxTier[id]=extras[id]&&mode!=='master'?Math.min(READY_TIER,t):t;
  }
  return {ids:ids,prereqs:prereqs,maxTier:maxTier,extras:extraList.slice()};
}

/* An outside skill that any exam targets is a target, not an extra.
   graphs are {ids, extras} from planSkillGraph, one per exam. */
function untargetedExtras(graphs){
  var order=[],extra={},target={};
  (Array.isArray(graphs)?graphs:[]).forEach(function(g){
    var ex={};
    (g&&g.extras||[]).forEach(function(id){
      if(typeof id!=='string'||!id)return;
      ex[id]=1;
      if(!extra[id]){extra[id]=1;order.push(id)}
    });
    (g&&g.ids||[]).forEach(function(id){if(!ex[id])target[id]=1});
  });
  return order.filter(function(id){return !target[id]});
}

/* New skills keep the plan's order. Mastery challenges follow the spaced-review
   queue: least recently practiced first. Missing times count as never. */
function orderSessionItems(items,lastPracticed){
  items=Array.isArray(items)?items:[];
  var skills=[],challenges=[],last=lastPracticed||{};
  items.forEach(function(it,i){
    if(!it||(it.type!=='skill'&&it.type!=='challenge')||typeof it.id!=='string'||!it.id)return;
    if(it.type==='challenge')challenges.push({it:it,i:i});
    else skills.push(it);
  });
  challenges.sort(function(a,b){
    var la=Number(last[a.it.id]);if(!isFinite(la))la=0;
    var lb=Number(last[b.it.id]);if(!isFinite(lb))lb=0;
    return la-lb||a.i-b.i;
  });
  return skills.concat(challenges.map(function(c){return c.it}));
}

// Adventurous is the longest prerequisite chain: layer 0 is the bottom.
// Balanced, the default, then pulls a skill with follow-ups up to the row
// just under its nearest follow-up. Leaves stay put, so the row count does
// not change. Methodical is that longest chain measured through follow-ups:
// a skill with none sits on the top row, and chain length 1 sits one row
// below that. A saved "structured" value is Balanced.
function assignRowLayers(ids, edges, mode) {
  if (mode === 'structured') mode = 'balanced';
  var par = {}, kids = {}, i, id, p, c;
  ids = Array.isArray(ids) ? ids : [];
  edges = Array.isArray(edges) ? edges : [];
  for (i = 0; i < ids.length; i++) { par[ids[i]] = []; kids[ids[i]] = []; }
  for (i = 0; i < edges.length; i++) {
    p = edges[i][0];
    c = edges[i][1];
    if (!par[c] || !kids[p]) continue;
    par[c].push(p);
    kids[p].push(c);
  }
  var layerOf = {};
  function longest(node) {
    if (layerOf[node] != null) return layerOf[node];
    var ps = par[node], best = 0, k, up;
    for (k = 0; k < ps.length; k++) {
      up = 1 + longest(ps[k]);
      if (up > best) best = up;
    }
    layerOf[node] = best;
    return best;
  }
  for (i = 0; i < ids.length; i++) longest(ids[i]);
  if (mode === 'methodical') {
    var down = {};
    function depth(node) {
      if (down[node] != null) return down[node];
      var ch = kids[node], best = 0, k, d;
      for (k = 0; k < ch.length; k++) {
        d = 1 + depth(ch[k]);
        if (d > best) best = d;
      }
      down[node] = best;
      return best;
    }
    var maxD = 0;
    for (i = 0; i < ids.length; i++) {
      var dpt = depth(ids[i]);
      if (dpt > maxD) maxD = dpt;
    }
    var flipped = {};
    for (i = 0; i < ids.length; i++) flipped[ids[i]] = maxD - down[ids[i]];
    return flipped;
  }
  if (mode === 'adventurous') return layerOf;
  var floor = {}, maxL = 0;
  for (i = 0; i < ids.length; i++) {
    floor[ids[i]] = layerOf[ids[i]];
    if (floor[ids[i]] > maxL) maxL = floor[ids[i]];
  }
  var buckets = [];
  for (i = 0; i <= maxL; i++) buckets.push([]);
  for (i = 0; i < ids.length; i++) buckets[floor[ids[i]]].push(ids[i]);
  for (var l = maxL; l >= 0; l--) {
    var bucket = buckets[l];
    for (i = 0; i < bucket.length; i++) {
      id = bucket[i];
      var ch = kids[id];
      if (!ch.length) continue;
      var next = layerOf[ch[0]];
      for (var k = 1; k < ch.length; k++) if (layerOf[ch[k]] < next) next = layerOf[ch[k]];
      next -= 1;
      if (next > layerOf[id]) layerOf[id] = next;
    }
  }
  return layerOf;
}

/* Course order minimizes overlap(a,b) * |pos(a)-pos(b)|.
   Eight courses or fewer: every permutation, lex-smallest on a tie.
   More than eight: greedy insertion, then best-improvement 2-opt. */
function arrangementCost(order, overlap) {
  var cost = 0, i, j, w;
  for (i = 0; i < order.length; i++) {
    for (j = i + 1; j < order.length; j++) {
      w = Number(overlap(order[i], order[j])) || 0;
      if (w) cost += w * (j - i);
    }
  }
  return cost;
}
function lexLess(a, b) {
  var i;
  for (i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return true;
    if (a[i] > b[i]) return false;
  }
  return false;
}
function reverseRange(arr, i, j) {
  var t;
  while (i < j) {
    t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    i++; j--;
  }
}
function bruteCourseOrder(courses, overlap) {
  var best = null, bestCost = Infinity, used = {}, cur = [];
  function rec() {
    var c, i, id;
    if (cur.length === courses.length) {
      c = arrangementCost(cur, overlap);
      if (best == null || c < bestCost || (c === bestCost && lexLess(cur, best))) {
        bestCost = c;
        best = cur.slice();
      }
      return;
    }
    for (i = 0; i < courses.length; i++) {
      id = courses[i];
      if (used[id]) continue;
      used[id] = 1;
      cur.push(id);
      rec();
      cur.pop();
      used[id] = 0;
    }
  }
  rec();
  return best;
}
function greedyCourseOrder(courses, overlap) {
  var i, j, ov, bestOv = -1, bestPair = null, order, used, id, score, pick, pickScore, slot, trial, c, best;
  for (i = 0; i < courses.length; i++) {
    for (j = i + 1; j < courses.length; j++) {
      ov = Number(overlap(courses[i], courses[j])) || 0;
      if (ov > bestOv) { bestOv = ov; bestPair = [courses[i], courses[j]]; }
    }
  }
  order = bestPair ? bestPair.slice() : [courses[0]];
  used = {};
  order.forEach(function(cid) { used[cid] = 1; });
  while (order.length < courses.length) {
    pick = null;
    pickScore = -1;
    for (i = 0; i < courses.length; i++) {
      id = courses[i];
      if (used[id]) continue;
      score = 0;
      for (j = 0; j < order.length; j++) score += Number(overlap(id, order[j])) || 0;
      if (!pick || score > pickScore || (score === pickScore && id < pick)) {
        pick = id;
        pickScore = score;
      }
    }
    best = null;
    for (slot = 0; slot <= order.length; slot++) {
      trial = order.slice();
      trial.splice(slot, 0, pick);
      c = arrangementCost(trial, overlap);
      if (!best || c < best.cost || (c === best.cost && slot < best.slot)) best = { slot: slot, cost: c };
    }
    order.splice(best.slot, 0, pick);
    used[pick] = 1;
  }
  return order;
}
function twoOptCourseOrder(order, overlap) {
  var guard = 0, base, best, i, j, trial, c;
  order = order.slice();
  while (guard++ < order.length * 2) {
    base = arrangementCost(order, overlap);
    best = null;
    for (i = 0; i < order.length; i++) {
      for (j = i + 1; j < order.length; j++) {
        trial = order.slice();
        reverseRange(trial, i, j);
        c = arrangementCost(trial, overlap);
        if (c < base && (!best || c < best.cost || (c === best.cost && (i < best.i || (i === best.i && j < best.j))))) {
          best = { i: i, j: j, cost: c, order: trial };
        }
      }
    }
    if (!best) break;
    order = best.order;
  }
  return order;
}
function orderCourses(ids, overlap) {
  var courses = [], seen = {}, i, id;
  if (typeof overlap !== 'function') overlap = function() { return 0; };
  ids = Array.isArray(ids) ? ids : [];
  for (i = 0; i < ids.length; i++) {
    id = ids[i];
    if (typeof id !== 'string' || !id || seen[id]) continue;
    seen[id] = 1;
    courses.push(id);
  }
  courses.sort();
  if (courses.length <= 1) return courses;
  if (courses.length <= 8) return bruteCourseOrder(courses, overlap);
  return twoOptCourseOrder(greedyCourseOrder(courses, overlap), overlap);
}

/* Pool-adjacent violators: keep order, honor minimum gaps, stay near targets. */
function pavPositions(targets, seps, weights) {
  var n = targets.length, off = [0], i, bl = [], b, a, out = [], m, k;
  for (i = 1; i < n; i++) off[i] = off[i - 1] + seps[i - 1];
  for (i = 0; i < n; i++) {
    bl.push({ s: weights[i] * (targets[i] - off[i]), W: weights[i], n: 1 });
    while (bl.length > 1 && bl[bl.length - 2].s / bl[bl.length - 2].W > bl[bl.length - 1].s / bl[bl.length - 1].W) {
      b = bl.pop(); a = bl[bl.length - 1]; a.s += b.s; a.W += b.W; a.n += b.n;
    }
  }
  bl.forEach(function(block) {
    m = block.s / block.W;
    for (k = 0; k < block.n; k++) out.push(m + off[out.length]);
  });
  return out;
}
function meanOf(arr) {
  var s = 0, i;
  for (i = 0; i < arr.length; i++) s += arr[i];
  return arr.length ? s / arr.length : 0;
}
/* Horizontal positions for Methodical rows. layerOf uses the same numbers as
   assignRowLayers: a smaller layer is lower on the page. The top row is the
   skills with no follow-up above them, pulled toward bandOf. Each lower skill
   sits at the mean x of the follow-ups on the lowest of its follow-up rows. */
function placeMethodicalRows(ids, edges, layerOf, bandOf, sep) {
  var kids = {}, i, e, layers = [], seenL = {}, L, x = {};
  ids = Array.isArray(ids) ? ids.slice() : [];
  edges = Array.isArray(edges) ? edges : [];
  layerOf = layerOf || {};
  if (typeof bandOf !== 'function') bandOf = function() { return null; };
  if (!(sep > 0)) sep = 1;
  ids.forEach(function(id) { kids[id] = []; });
  for (i = 0; i < edges.length; i++) {
    e = edges[i];
    if (!e || kids[e[0]] == null) continue;
    if (kids[e[0]].indexOf(e[1]) < 0) kids[e[0]].push(e[1]);
  }
  ids.forEach(function(id) {
    L = layerOf[id] || 0;
    if (!seenL[L]) { seenL[L] = []; layers.push(L); }
    seenL[L].push(id);
  });
  layers.sort(function(a, b) { return b - a; });
  function targetOf(id) {
    var here = layerOf[id] || 0, above = [], closest, xs = [], b, placed = [], k;
    kids[id].forEach(function(c) {
      if ((layerOf[c] || 0) > here && x[c] != null) above.push(c);
    });
    if (!above.length) {
      b = bandOf(id);
      if (typeof b === 'number' && isFinite(b)) return b;
      for (k in x) placed.push(x[k]);
      return placed.length ? meanOf(placed) : 0;
    }
    closest = Infinity;
    above.forEach(function(c) { if (layerOf[c] < closest) closest = layerOf[c]; });
    above.forEach(function(c) { if (layerOf[c] === closest) xs.push(x[c]); });
    return meanOf(xs);
  }
  function spread(idsInRow) {
    var keyed, targets, seps, weights, out, n;
    if (!idsInRow.length) return;
    keyed = idsInRow.map(function(id) { return { id: id, t: targetOf(id) }; });
    keyed.sort(function(a, b) {
      if (a.t !== b.t) return a.t - b.t;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    targets = keyed.map(function(k) { return k.t; });
    seps = [];
    for (n = 1; n < keyed.length; n++) seps.push(sep);
    weights = keyed.map(function() { return 1; });
    out = pavPositions(targets, seps, weights);
    keyed.forEach(function(k, idx) { x[k.id] = out[idx]; });
  }
  for (i = 0; i < layers.length; i++) spread(seenL[layers[i]]);
  return x;
}

/* start-here always occupies the bottom row. Relative order of every other
   skill stays as assignRowLayers set it. */
function pinStartHereBottom(ids, layerOf, rootId) {
  var next = {}, list, minOther, any, minL, id;
  rootId = rootId || 'start-here';
  list = Array.isArray(ids) ? ids : [];
  layerOf = layerOf || {};
  list.forEach(function(sid) { next[sid] = layerOf[sid] != null ? layerOf[sid] : 0; });
  if (next[rootId] == null) return next;
  minOther = Infinity;
  any = false;
  list.forEach(function(sid) {
    if (sid === rootId) return;
    any = true;
    if (next[sid] < minOther) minOther = next[sid];
  });
  if (any && !(next[rootId] < minOther)) next[rootId] = minOther - 1;
  minL = Infinity;
  list.forEach(function(sid) { if (next[sid] < minL) minL = next[sid]; });
  if (minL !== 0 && minL !== Infinity) {
    list.forEach(function(sid) { next[sid] -= minL; });
  }
  return next;
}

/* start-here always counts as satisfied. No other prerequisite is special. */
function prereqGapIds(prereqs, lookup) {
  var playable, tier, ready, out, i, p;
  prereqs = Array.isArray(prereqs) ? prereqs : [];
  lookup = lookup || {};
  playable = typeof lookup.playable === 'function' ? lookup.playable : function() { return true; };
  tier = typeof lookup.tier === 'function' ? lookup.tier : function() { return 0; };
  ready = lookup.readyTier == null ? READY_TIER : lookup.readyTier;
  out = [];
  for (i = 0; i < prereqs.length; i++) {
    p = prereqs[i];
    if (p === 'start-here') continue;
    if (playable(p) && tier(p) < ready) out.push(p);
  }
  return out;
}

var api={simulate:simulate,addSample:addSample,estimate:estimate,normalizeTiming:normalizeTiming,mergeSamples:mergeSamples,sampleList:sampleList,fmtDuration:fmtDuration,
  assignRowLayers:assignRowLayers,orderCourses:orderCourses,placeMethodicalRows:placeMethodicalRows,pinStartHereBottom:pinStartHereBottom,prereqGapIds:prereqGapIds,
  localISODate:localISODate,parseISODate:parseISODate,addISODays:addISODays,daysBetween:daysBetween,
  studyDayCount:studyDayCount,studyDates:studyDates,examCountdown:examCountdown,
  sessionDayIndex:sessionDayIndex,sessionsOnDay:sessionsOnDay,nextSessionDay:nextSessionDay,
  spreadSessionIndexes:spreadSessionIndexes,orderSessionItems:orderSessionItems,
  datesForExamSessions:datesForExamSessions,mergeExamSessionPlans:mergeExamSessionPlans,
  splitSessionItems:splitSessionItems,
  savedExamPlanStale:savedExamPlanStale,planPaceStatus:planPaceStatus,
  knownOutsidePrereqs:knownOutsidePrereqs,planSkillGraph:planSkillGraph,untargetedExtras:untargetedExtras,
  READY_TIER:READY_TIER,DEFAULT_MIN:DEFAULT_MIN,MIN_SAMPLES:MIN_SAMPLES,MIN_SEC:MIN_SEC,CAP_SEC:CAP_SEC,MAX_SAMPLES:MAX_SAMPLES,MAX_STUDY_DAYS:MAX_STUDY_DAYS};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SkillSim=api;
})(typeof window!=='undefined'?window:this);
