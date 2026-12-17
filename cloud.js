'use strict';
// つみき: Supabase 同期。公開用キーのみ使用し、資料は必要時に取得。
const CLOUD_PROJECT_URL = 'https://mgynltvdpckqsaowbrgu.supabase.co'; // Supabase の Project URL。空欄なら設定画面で入力。
const CLOUD_PUBLISHABLE_KEY = 'sb_publishable_M5b-k_d20-1B0X0brkagwA_FOrFDOad';
const CLOUD_REDIRECT = 'https://naruse8.github.io/tsumiki/';
const CLOUD_BUCKET = 'tsumiki-files';
const C = {client:null,user:null,mode:'local',base:null,dirty:false,conflict:false,busy:false,pushing:null,pull:false,ready:false,status:'端末内に保存',error:'',timer:null,project:'',locked:false};
const localKey='tsumiki-v1', prefKey='tsumiki-cloud-mode', urlKey='tsumiki-cloud-url';
const clone=x=>JSON.parse(JSON.stringify(x));
const localState=()=>{try{return {...clone(defaults),...JSON.parse(localStorage.getItem(localKey)||'{}')}}catch{return clone(defaults)}};
const projectURL=()=>CLOUD_PROJECT_URL||localStorage.getItem(urlKey)||'';
const validURL=v=>/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(v);
function journalKey(){return 'tsumiki-cloud-pending:'+C.project+':'+C.user.id}
function checkResult(r){if(r.error)throw Error(r.error.message||String(r.error));return r.data}
function refs(state){const map=new Map();function walk(x){if(!x||typeof x!=='object')return;if(Array.isArray(x)){x.forEach(walk);return}if(Array.isArray(x.files))x.files.forEach(f=>{if(f&&typeof f.id==='string'&&typeof f.name==='string')map.set(f.id,f.name)});Object.values(x).forEach(walk)}walk(state);return map}
function safeID(id){if(typeof id!=='string'||!/^[-a-zA-Z0-9_.]+$/.test(id)||id==='.'||id==='..')throw Error('資料IDが不正です');return id}
function pathFor(id){if(!C.user||!C.client)throw Error('ログインしてください');return C.user.id+'/'+safeID(id)}
function cloudBucket(){return C.client.storage.from(CLOUD_BUCKET)}
async function cloudPut(f,upsert=false){let type=f.blob.type||(/\.pdf$/i.test(f.name)?'application/pdf':'application/octet-stream');checkResult(await cloudBucket().upload(pathFor(f.id),f.blob,{contentType:type,cacheControl:'0',upsert}))}
async function cloudGet(id,name){let blob=checkResult(await cloudBucket().download(pathFor(id)));return {id,name:name||'資料',blob}}
async function getRow(){return checkResult(await C.client.from('tsumiki_data').select('data,updated_at').eq('user_id',C.user.id).maybeSingle())}
function rowTime(){return new Date(Math.max(Date.now(),C.base?new Date(C.base).getTime()+1:0)).toISOString()}
function writeJournal(){if(!C.user)return;try{if(C.dirty)localStorage.setItem(journalKey(),JSON.stringify({base:C.base,state:S}));else localStorage.removeItem(journalKey())}catch{C.error='端末の空き容量不足で未同期記録を一時保存できません。この画面を閉じずに再同期してください。'}}
function status(s,e=''){C.status=s;C.error=e;updateStatus()}
function updateStatus(){let el=$('cloudStatus');if(el){el.textContent=C.status+(C.error?'：'+C.error:'');el.style.color=C.error||C.conflict?'#b94b4b':'#777'}let d=$('cloudDetail');if(d)d.textContent=C.status+(C.error?'：'+C.error:'');let a=$('cloudConflict');if(a)a.hidden=!C.conflict}
function schedulePush(){clearTimeout(C.timer);C.timer=setTimeout(()=>flushCloud(),400)}
function cloudSave(){if(C.mode==='local'){saveLocal();return}if(!C.ready||!C.user){alert('クラウドに接続してから編集してください。');return}C.dirty=true;writeJournal();status('同期待ち',C.error);if(!C.conflict)schedulePush()}
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x}
function equalState(a,b){return JSON.stringify(canonical(a))===JSON.stringify(canonical(b))}
async function flushCloud(){
 if(C.pushing)return C.pushing;
 if(!C.ready||!C.user||!C.dirty||C.conflict||C.busy)return !C.dirty;
 const job=async()=>{while(C.dirty&&!C.conflict&&C.ready){let snap=clone(S),base=C.base;status('同期中…');try{
  let t=rowTime(),res=await C.client.from('tsumiki_data').update({data:snap,updated_at:t}).eq('user_id',C.user.id).eq('updated_at',base).select('updated_at');
  let rows=checkResult(res);
  if(rows.length===0){let remote=await getRow();if(remote&&equalState(remote.data,snap)){C.base=remote.updated_at}else{C.conflict=true;writeJournal();status('同期が競合しています','別の端末に更新があります。設定から確認してください。');return false}}
  else C.base=rows[0].updated_at;
  C.dirty=!equalState(S,snap);writeJournal();
  if(!C.dirty)status('同期済み');
 }catch(e){writeJournal();status('未同期・再試行待ち',e.message);return false}}
 return !C.dirty};
 C.pushing=job();try{return await C.pushing}finally{C.pushing=null}
}
async function refreshCloud(force=false){
 if(!C.ready||!C.user||C.busy||C.pull||C.pushing||C.conflict||document.hidden)return;
 if(C.dirty){await flushCloud();return}
 if(!force&&document.querySelector('dialog[open]'))return;
 if(!force&&['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
 C.pull=true;try{let row=await getRow();if(!C.ready||C.dirty||C.busy||C.pushing||document.querySelector('dialog[open]')||(!force&&['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)))return;
 if(!row)throw Error('クラウドの記録が見つかりません');
 if(row.updated_at!==C.base){S={...clone(defaults),...row.data};C.base=row.updated_at;clearViewIfMissing();render()}
 status('同期済み');
 }catch(e){status('接続できません',e.message)}finally{C.pull=false}
}
function clearViewIfMissing(){const map={subject:'subjects',lesson:'lessons',grade:'subjects',course:'courses',unit:'units'};if(view&&map[view]&&!get(map[view],selected)){view='';selected=''}}
function cloudHeader(){return '<div class="cloud-line"><span id="cloudStatus"></span>'+B('同期設定 ›','navTo(5)')+'</div>'}
function cloudSettings(){if(C.mode==='local')return section('クラウド同期', '<p class="muted">同じメールアドレスでスマホとタブレットの記録・資料を共有できます。</p>'+B('ログイン・新規登録 ›','startCloud()'));
 return section('クラウド同期','<p>'+esc(C.user?.email||'')+'</p><p class="muted" id="cloudDetail">'+esc(C.status+(C.error?'：'+C.error:''))+'</p>'+B('今すぐ同期','manualSync()')+'<div id="cloudConflict" '+(C.conflict?'':'hidden')+'><p class="red">別の端末で更新がありました。自動上書きはしません。</p>'+B('未同期の記録をバックアップ','backup()')+'<br>'+B('クラウドの最新版を使う','resolveCloud(false)')+'<br>'+B('この端末の変更で上書きする','resolveCloud(true)','danger')+'</div><p class="muted">PDF・写真は表示するときだけ読み込みます。以前の端末内データは自動削除しません。</p>'+B('ログアウト','logoutCloud()','danger'))}
function manualSync(){if(C.conflict){alert('同期の競合を解消してください。');return}if(C.dirty)flushCloud();else refreshCloud(true)}
async function resolveCloud(overwrite){
 if(!C.conflict||C.busy)return;
 if(!confirm(overwrite?'別端末の変更をこの端末の内容で置き換えます。事前にバックアップを取りましたか？':'この端末の未同期の変更を破棄して、クラウドの最新版を読み込みます。よろしいですか？'))return;
 C.busy=true;try{let row=await getRow();if(!row)throw Error('クラウドに記録がありません');C.base=row.updated_at;C.conflict=false;
 if(!overwrite){S={...clone(defaults),...row.data};C.dirty=false;clearViewIfMissing()}writeJournal();status(overwrite?'同期待ち':'同期済み');render()
 }catch(e){status('解決できません',e.message)}finally{C.busy=false}if(overwrite)flushCloud()
}
function showGate(body){$('main').innerHTML=H('つみき')+body;$('nav').innerHTML='';$('nav').hidden=true}
function gateMessage(message,retry){showGate('<section class="section"><h2>クラウド同期</h2><p>'+esc(message)+'</p>'+(retry?B('再試行','connectCloud()'):'')+'<br>'+B('端末内の記録を使う','useLocal()')+'</section>')}
function authPage(message=''){
 C.ready=false;C.mode='cloud';let p=projectURL();showGate('<section class="section"><h2>ログイン</h2><p class="muted">すでにアカウントがある場合は、同じメールアドレス・パスワードでログインしてください。</p><form id="cloudAuth">'+(CLOUD_PROJECT_URL?'':'<label>Supabase Project URL<input id="projectUrl" type="url" placeholder="https://xxxx.supabase.co" value="'+esc(p)+'" required></label>')+'<label>メールアドレス<input id="cloudEmail" type="email" autocomplete="email" required></label><label>パスワード<input id="cloudPassword" type="password" autocomplete="current-password" minlength="6" required></label><button class="primary" type="submit">ログイン</button><button type="button" class="blue" id="cloudRegister">初めての方：新規登録</button><p id="authMessage" class="muted">'+esc(message)+'</p></form>'+B('端末内の記録を使う','useLocal()')+'</section>');
 $('cloudAuth').onsubmit=e=>{e.preventDefault();authenticate(false)};$('cloudRegister').onclick=()=>{if($('cloudAuth').reportValidity())authenticate(true)}
}
let sdkPromise;
function loadSDK(){if(window.supabase?.createClient)return Promise.resolve(window.supabase);if(!sdkPromise)sdkPromise=new Promise((res,rej)=>{let tag=document.createElement('script'),timeout=setTimeout(()=>{tag.remove();rej(Error('接続ライブラリの読み込みがタイムアウトしました'))},12000);tag.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1';tag.onload=()=>{clearTimeout(timeout);window.supabase?.createClient?res(window.supabase):rej(Error('接続ライブラリを読み込めません'))};tag.onerror=()=>{clearTimeout(timeout);tag.remove();rej(Error('接続ライブラリを読み込めません'))};document.head.append(tag)}).catch(e=>{sdkPromise=null;throw e});return sdkPromise}
async function initClient(url){if(!validURL(url))throw Error('https://〇〇.supabase.co の形式で入力してください。');if(C.client&&C.project===url)return C.client;if(C.client)C.client.auth.stopAutoRefresh();let sdk=await loadSDK();C.project=url;C.client=sdk.createClient(url,CLOUD_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'},global:{fetch:(url,opts)=>fetch(url,{...opts,cache:'no-store'})}});const client=C.client;client.auth.onAuthStateChange?.((event,session)=>{setTimeout(()=>{if(C.client!==client||C.busy||C.mode!=='cloud'||!C.ready)return;if(event==='SIGNED_OUT'||(session?.user&&session.user.id!==C.user?.id)){writeJournal();C.ready=false;C.user=null;C.dirty=false;C.conflict=false;clearTimeout(C.timer);S=localState();authPage('ログイン状態が変わりました。もう一度ログインしてください。')}},0)});return C.client}
async function authenticate(register){
 if(C.busy)return;let email=$('cloudEmail').value.trim(),password=$('cloudPassword').value,url=(CLOUD_PROJECT_URL||$('projectUrl').value).trim().replace(/\/+$/,'');
 C.busy=true;let msg=$('authMessage');msg.textContent='接続中…';let buttons=$('cloudAuth').querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
 try{let c=await initClient(url);localStorage.setItem(urlKey,url);localStorage.setItem(prefKey,'cloud');let r=register?await c.auth.signUp({email,password,options:{emailRedirectTo:CLOUD_REDIRECT}}):await c.auth.signInWithPassword({email,password});let data=checkResult(r);
 if(!data.session){msg.textContent='確認メールを送信しました。メール内のリンクを開いてからログインしてください。';return}
 await loadAccount(data.session.user)
 }catch(e){msg.textContent='接続できません：'+e.message}finally{C.busy=false;buttons.forEach(b=>b.disabled=false)}
}
function startCloud(){localStorage.setItem(prefKey,'cloud');authPage()}
async function connectCloud(){
 if(C.busy)return;C.mode='cloud';C.ready=false;let url=projectURL();if(!url){authPage();return}
 C.busy=true;gateMessage('クラウドに接続中…',false);try{let c=await initClient(url);let d=checkResult(await c.auth.getSession());if(d.session)await loadAccount(d.session.user);else authPage()}catch(e){gateMessage('接続できません：'+e.message,true)}finally{C.busy=false}
}
async function loadAccount(user){
 C.user=user;C.base=null;C.dirty=false;C.conflict=false;C.ready=false;let pending=null;
 try{pending=JSON.parse(localStorage.getItem(journalKey())||'null')}catch{}
 gateMessage('記録を読み込み中…',false);
 let row;try{row=await getRow()}catch(e){gateMessage('記録を読み込めません：'+e.message,true);return}
 if(!row){
  if(pending){gateMessage('未同期の記録がありますが、クラウドの記録が見つかりません。再試行してください。',true);return}
  showGate(section('最初の同期','<p>'+esc(user.email)+'</p><p class="muted">すでにこの端末でつみきを使っている場合は、記録・資料をクラウドへ移行します。既存の端末内データは消しません。記録が別端末にある場合は、先にその端末から移行してください。</p><button class="primary" onclick="initialCloud(true)">この端末の記録を移行</button><button class="blue" onclick="initialCloud(false)">空のクラウドを開始</button><br>'+B('ログアウト','logoutCloud()')));return
 }
 C.base=row.updated_at;
 if(pending?.state){S={...clone(defaults),...pending.state};C.dirty=true;
 if(equalState(row.data,S)){C.dirty=false;writeJournal();status('同期済み')}
 else if(pending.base!==row.updated_at){C.conflict=true;status('同期が競合しています','設定から確認してください。')}
 else status('未同期の記録を再開');
 }else{S={...clone(defaults),...row.data};status('同期済み')}
 C.ready=true;page=0;view='';selected='';render();if(C.dirty&&!C.conflict)schedulePush()
}
async function initialCloud(migrate){
 if(C.busy||!C.user)return;if(!confirm(migrate?'この端末の記録と資料をクラウドにコピーします。元の記録は残ります。':'空のクラウド記録を開始します。この端末の元の記録は残ります。'))return;
 C.busy=true;let state=migrate?localState():clone(defaults);try{
 gateMessage('クラウドを準備中…',false);let existing=await getRow();if(existing){await loadAccount(C.user);return}
 if(migrate){let all=[...refs(state)];for(let i=0;i<all.length;i++){let [id,name]=all[i];gateMessage('資料を移行中 '+(i+1)+' / '+all.length,false);let file=await localDB('get',id);if(!file?.blob)throw Error('元の資料が見つかりません：'+name);await cloudPut(file,true)}}
 let result=checkResult(await C.client.from('tsumiki_data').insert({user_id:C.user.id,data:state,updated_at:new Date().toISOString()}).select('updated_at'));
 C.base=result[0].updated_at;S=state;C.ready=true;C.dirty=false;status('同期済み');page=0;view='';selected='';render()
 }catch(e){gateMessage('移行できません：'+e.message,true)}finally{C.busy=false}
}
function useLocal(){
 if(C.busy)return;if(C.mode==='cloud'&&C.user&&C.ready){alert('ログアウトしてから切り替えてください。');return}
 C.mode='local';C.user=null;C.ready=false;C.dirty=false;C.conflict=false;C.error='';localStorage.setItem(prefKey,'local');S=localState();page=0;view='';selected='';render()
}
async function logoutCloud(){
 if(C.busy)return;if(C.ready&&C.dirty){if(C.conflict||!(await flushCloud())){alert('未同期の変更があります。同期または競合を解消してからログアウトしてください。');return}}
 if(!confirm('ログアウトしますか？クラウドの記録は残ります。'))return;
 C.busy=true;try{checkResult(await C.client.auth.signOut({scope:'local'}));C.ready=false;C.user=null;C.base=null;C.conflict=false;C.dirty=false;S=localState();authPage('ログアウトしました。')}catch(e){alert('ログアウトできません：'+e.message)}finally{C.busy=false}
}
async function db(op,value){if(C.mode==='local')return localDB(op,value);if(!C.ready||!C.user)throw Error('クラウドに接続してください');if(op==='put'){await cloudPut(value);return value.id}if(op==='get')return cloudGet(value,refs(S).get(value));throw Error('未対応の操作')}
async function allFiles(state=S){if(C.mode==='local')return localAllFiles();let result=[];for(let [id,name] of refs(state))result.push(await cloudGet(id,name));return result}
async function cloudBackup(){
 if(C.busy)return;C.busy=true;let snapshot=clone(S);try{let a=await allFiles(snapshot),files=[];for(let x of a)files.push({id:x.id,name:x.name,data:await dataURL(x.blob)});download(JSON.stringify({version:1,state:snapshot,files}),'つみき-'+today()+'.json','application/json')}catch(e){alert('バックアップ失敗：'+e.message)}finally{C.busy=false;if(C.dirty)schedulePush()}
}
async function cloudRestore(f){
 if(!f||C.busy)return;if(C.mode==='cloud'&&(C.conflict||C.dirty||C.pushing)){alert('復元する前に同期を完了してください。');return}
 C.busy=true;$('main').inert=true;$('nav').inert=true;try{let b=JSON.parse(await f.text());if(b.version!==1||!b.state||!Array.isArray(b.files)||!Array.isArray(b.state.subjects))throw Error('形式が違います');
 if(!confirm('現在の記録をバックアップの内容に置き換えますか？'))return;
 let state={...clone(defaults),...b.state};if(C.mode==='cloud'){
  // 新IDでアップロードし、既存クラウド資料を上書きしない。
  let map=new Map(),byId=new Map(b.files.map(x=>[x.id,x]));for(let [old,name] of refs(state)){let x=byId.get(old);if(!x)throw Error('バックアップに資料がありません：'+name);let id=uid(),blob=await (await fetch(x.data)).blob();await cloudPut({id,name,blob});map.set(old,id)}
  function walk(x){if(!x||typeof x!=='object')return;if(Array.isArray(x)){x.forEach(walk);return}if(Array.isArray(x.files))x.files.forEach(f=>{if(map.has(f.id))f.id=map.get(f.id)});Object.values(x).forEach(walk)}walk(state)
 }else for(let x of b.files){let blob=await(await fetch(x.data)).blob();await localDB('put',{id:x.id,name:x.name,blob})}
 S=state;save();page=0;view='';selected='';render()
 }catch(e){alert('復元失敗：'+e.message)}finally{C.busy=false;if(C.dirty)schedulePush();$('main').inert=false;$('nav').inert=false}
}
function bootCloud(){if(localStorage.getItem(prefKey)==='cloud'||/access_token=|error_code=/.test(location.hash)){C.mode='cloud';connectCloud()}else{C.mode='local';render()}}
window.addEventListener('online',()=>{if(C.ready)manualSync();else if(C.mode==='cloud'&&!C.user&&!$('cloudAuth'))connectCloud()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&C.ready)refreshCloud()});
setInterval(()=>{if(C.ready)refreshCloud()},12000);
