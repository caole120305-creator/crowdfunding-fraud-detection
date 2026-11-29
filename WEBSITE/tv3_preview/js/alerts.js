(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className=cls; if(text != null)e.textContent=text; return e; };
  const states = {FROZEN:'HIGH',KYC_REQUIRED:'MEDIUM',NORMAL:'LOW'};
  let rows=[], selected=null, filter='all', generation=0, detailGeneration=0, timer;
  const source = r => r && r._source === 'api' ? 'API thật' : r ? 'Mock' : 'Không có API';
  const key = r => r.chain ? (states[r.chain.status] || 'UNSCORED') : r.risk ? states[Chain.statusFromScore(r.risk.risk_score)] : 'UNKNOWN';
  const score = r => r.chain && r.chain.isScored ? r.chain.riskScore : r.risk ? r.risk.risk_score : null;
  const actual = r => r.chain ? Chain.statusInfo(r.chain.status) : {cls:'gry',label:'Chưa xác nhận'};
  const when = t => t ? new Date(t).toLocaleString('vi-VN') : '–';
  const chainTime = r => r.chain && r.chain.isScored ? when(r.chain.lastUpdatedAt*1000) : '–';
  async function pool(items,fn){let i=0;const out=[]; await Promise.all(Array.from({length:Math.min(6,items.length)},async()=>{while(i<items.length){const k=i++;try{out[k]=await fn(items[k]);}catch(e){out[k]=null;}}}));return out;}
  function badge(r){ const a=actual(r); return a.label + (!r.chain && r.risk ? ' · dự báo '+key(r):''); }
  function render(){
    const count = status => rows.filter(r=>r.chain && r.chain.status===status).length;
    $('stHigh').textContent=count('FROZEN'); $('stMed').textContent=count('KYC_REQUIRED'); $('stLow').textContent=count('NORMAL'); $('stAlerts').textContent=count('FROZEN')+count('KYC_REQUIRED');
    if(!Chain.isReady() || rows.chainError) ['stHigh','stMed','stLow','stAlerts'].forEach(id=>$(id).textContent='–');
    document.querySelectorAll('#filters .chip').forEach(c=>{const k=c.dataset.filter;c.textContent=c.dataset.label+' ('+rows.filter(r=>k==='all'||key(r)===k).length+')';c.classList.toggle('on',k===filter);});
    const list=rows.filter(r=>filter==='all'||key(r)===filter);const box=$('alertRows');box.textContent='';
    list.slice(0,20).forEach(r=>{const a=actual(r),b=el('button','a-row a-grid'+(selected===r.id?' sel':''));b.type='button';b.dataset.id=r.id;b.appendChild(el('span','bd '+a.cls,badge(r)));const c=el('div');c.appendChild(el('div','a-name',r.id+' · '+Api.meta(r.id).title));c.appendChild(el('div','m',r.chain ? (r.chain.status==='KYC_REQUIRED'?(r.chain.kycVerified?'KYC đã ghi nhận':'KYC chưa ghi nhận'):'Trạng thái on-chain') : r.chainError?'Lỗi đọc RPC':'Chưa có trạng thái on-chain'));b.appendChild(c);b.appendChild(el('b','a-score '+a.cls,score(r)??'–'));b.appendChild(el('span','m',r.chain&&r.chain.isScored?'On-chain · '+chainTime(r):r.risk?source(r.risk)+' · '+when(r.risk.computed_at):'–'));b.onclick=()=>select(r.id);box.appendChild(b);});
    if(!list.length)box.appendChild(el('div','a-state','Không có chiến dịch trong bộ lọc.'));
    $('listNote').textContent='Hiển thị '+Math.min(20,list.length)+' / '+list.length+' · Thống kê chỉ tính trạng thái đã đọc từ chuỗi. Điểm chưa ghi chỉ là dự báo.';
    if(!list.some(r=>r.id===selected)) selected=list[0]?.id||null;
    if(selected) select(selected); else {++detailGeneration;['dName','dNote','dWallets','dSteps','dEvents','dMsg','dBadge'].forEach(id=>$(id).textContent='');$('dTitle').textContent='Chi tiết';$('dScore').textContent='–';$('btnRescore').disabled=true;}
  }
  function step(title,text){const x=el('div','a-step');x.appendChild(el('b','',title));x.appendChild(el('div','m',text));$('dSteps').appendChild(x);}
  function walletList(wallets, label){const box=$('dWallets');box.textContent='';box.appendChild(el('div','chain-source',label));if(!wallets.length)box.appendChild(el('div','m','Không có ví được cung cấp.'));wallets.forEach(w=>box.appendChild(el('div','a-w a-mono',w)));}
  async function select(id,msg){
    const r=rows.find(x=>x.id===id);if(!r)return;selected=id;const token=++detailGeneration;const c=r.chain,a=actual(r);document.querySelectorAll('#alertRows .a-row').forEach(b=>b.classList.toggle('sel',b.dataset.id===id));
    $('dTitle').textContent='Chi tiết '+id;$('dName').textContent=Api.meta(id).title;$('dBadge').className='bd '+a.cls;$('dBadge').textContent=badge(r);$('dScore').textContent=score(r)??'–';$('dScore').style.color='';$('dNote').textContent=c? a.note : 'Chưa xác nhận trạng thái từ hợp đồng. Không kết luận đã khóa hoặc đã KYC.';$('dLink').href='graph.html?id='+encodeURIComponent(id);$('dMsg').textContent=msg||'';$('btnRescore').disabled=!r.inApi;
    $('dSteps').textContent='';step('Điểm API / mock',r.risk?source(r.risk)+': '+r.risk.risk_score+' · nhãn AI '+(r.risk.risk_level_api||r.risk.risk_level):'Không có điểm API');
    step('Điểm đã ghi on-chain',c&&c.isScored?c.riskScore+' · '+chainTime(r):'Chưa có điểm đã xác nhận');step('KYC',c?(c.kycVerified?'Đã ghi nhận trên chuỗi':c.status==='KYC_REQUIRED'?'Chưa xác minh · owner có thể ghi nhận':'Chưa ghi nhận / không yêu cầu hiện tại'):'Không xác định');step('Khóa do rủi ro',c?(c.status==='FROZEN'?'Đã khóa vĩnh viễn; donor có thể yêu cầu hoàn tiền':'Không FROZEN; rút tiền vẫn phụ thuộc điều kiện hợp đồng'):'Không xác định');
    walletList(r.risk?.suspicious_wallets||[],source(r.risk)+' · dữ liệu gốc, không phải địa chỉ Ethereum đã xác minh');
    const box=$('dEvents');box.textContent='Đang đọc sự kiện…';if(!c){box.textContent='Chưa có dữ liệu chuỗi để xác nhận.';return;}
    try{const events=await Chain.getEvents({campaignId:id});if(token!==detailGeneration)return;box.textContent='';const latest=events.find(e=>e.name==='RiskScoreUpdated');if(latest)walletList(Array.from(latest.args.suspiciousWallets||[]),'Danh sách từ RiskScoreUpdated mới nhất (có thể là ví mô phỏng)');if(!events.length)box.textContent='Không có sự kiện.';events.slice(0,8).forEach(e=>{const line=el('div','a-step');line.appendChild(el('b','',e.name+(e.args.score!==undefined?' · '+e.args.score:'')));line.appendChild(el('div','m',when(e.time*1000)+' · block '+e.blockNumber));line.appendChild(el('div','chain-hash',e.txHash));box.appendChild(line);});}catch(e){if(token===detailGeneration)box.textContent='Không đọc được sự kiện: '+e.message;}
  }
  async function load(){const mine=++generation;$('alertRows').textContent='Đang tải…';const results=await Promise.allSettled([Api.listCampaigns(),Chain.init()]);if(mine!==generation)return;const list=results[0].status==='fulfilled'?results[0].value:[];let map={},chainError=false;try{if(Chain.isReady())map=await Chain.getAll();else chainError=true;}catch(e){chainError=true;}const risks=await pool(list,c=>Api.predict(c.campaign_id));if(mine!==generation)return;const by=new Map(list.map((c,i)=>[c.campaign_id,{id:c.campaign_id,inApi:true,risk:risks[i]||null,chain:map[c.campaign_id]||null,chainError}]));Object.values(map).forEach(c=>{if(!by.has(c.id))by.set(c.id,{id:c.id,inApi:false,risk:null,chain:c,chainError});});rows=Array.from(by.values()).sort((a,b)=>(score(b)??-1)-(score(a)??-1));rows.chainError=chainError;const b=$('modeBadge');b.hidden=false;b.className='a-mode '+(chainError?'warn':'ok');b.textContent=(chainError?'Không đọc được chuỗi':'Đã đọc Hardhat')+' · '+(results[0].status==='fulfilled'?source(list):'API không khả dụng');render();}
  async function rescore(){const id=selected,r=rows.find(x=>x.id===id);if(!r?.inApi)return;$('btnRescore').disabled=true;try{r.risk=await Api.predict(id);rows.sort((a,b)=>(score(b)??-1)-(score(a)??-1));render();if(selected===id)await select(id,'Chỉ chấm lại API; không ghi hoặc thay đổi trạng thái on-chain.');}catch(e){if(selected===id)$('dMsg').textContent=e.message;}finally{if(selected===id)$('btnRescore').disabled=false;}}
  document.addEventListener('DOMContentLoaded',()=>{const refresh=()=>load().catch(e=>$('alertRows').textContent=e.message);$('btnRefresh').onclick=refresh;$('btnRescore').onclick=rescore;$('filters').onclick=e=>{const b=e.target.closest('.chip');if(b){filter=b.dataset.filter;render();}};Chain.onEvent(()=>{clearTimeout(timer);timer=setTimeout(refresh,300);});refresh();});
})();
