import assert from 'node:assert/strict'
import fs,{appendFile,mkdir,readFile,rm,stat,symlink,utimes,writeFile} from 'node:fs/promises'
import {syncBuiltinESMExports} from 'node:module'
import {join} from 'node:path'
import {fixture,gate,sleep} from './harness.mjs'
let failures=0,passed=0
let caseIndex=0
const test=async(name,fn,seed)=>{if(++caseIndex>Number(process.env.DMB_REGRESSION_CASE_LIMIT??Infinity))return;let f;try{f=await fixture(seed);await fn(f);passed++;console.log('PASS '+name)}catch(e){failures++;console.error('FAIL '+name+': '+e.message)}finally{await f?.close()}}
await test('DSH 0.4 resolves the main directory from the default environment',async f=>{
 delete f.workspace.path
 f.workspace.defaultEnvironmentId='env-1'
 f.ctx.workspaceRegistry.environments={mainDirectory(id){assert.equal(id,'env-1');return f.ws}}
 const canonicalWs=await fs.realpath(f.ws)
 const listed=await f.call('list_workspaces')
 assert.equal(listed.body[0].path,f.ws)
 const sessions=await f.call('list_sessions',{workspace:f.ws})
 assert.equal(sessions.body.workspace.path,f.ws)
 const started=await f.call('run_task',{task:'use the default workspace'})
 assert.equal(started.body.status,'done')
 assert.equal(started.body.workspace.path,canonicalWs)
 // Also verify canonicalized stored mainDirectory matches uncanonicalized / 8.3 queries.
 f.ctx.workspaceRegistry.environments={mainDirectory(){return canonicalWs}}
 const byAlias=await f.call('list_sessions',{workspace:f.ws})
 assert.equal(byAlias.error,false)
 assert.equal(byAlias.body.workspace.path,canonicalWs)
})
await test('DSH 0.4 broken or empty workspace does not break listing, status, valid lookup, or creation',async f=>{
 const validDir=join(f.home,'valid-ws'),createdDir=join(f.home,'created-ws')
 await mkdir(validDir);await mkdir(createdDir)
 const canonicalValid=await fs.realpath(validDir),canonicalCreated=await fs.realpath(createdDir)
 const brokenMissing={id:'ws-broken-missing',title:'BrokenMissing',defaultEnvironmentId:'env-missing',sessionIds:[],async attachSession(){}}
 const brokenEmpty={id:'ws-broken-empty',title:'BrokenEmpty',defaultEnvironmentId:'env-empty',sessionIds:[],async attachSession(){}}
 const valid={id:'ws-valid',title:'Valid',defaultEnvironmentId:'env-valid',sessionIds:[],async attachSession(id){this.sessionIds.push(String(id))}}
 const workspaces=[brokenMissing,brokenEmpty,valid]
 f.ctx.workspaceRegistry.list=()=>workspaces
 f.ctx.workspaceRegistry.get=id=>workspaces.find(w=>w.id===id)
 f.ctx.workspaceRegistry.resolveByPath=async p=>workspaces.find(w=>w.defaultEnvironmentId==='env-valid'&&p===canonicalValid)
 f.ctx.workspaceRegistry.create=async p=>{const w={id:'ws-created',title:'Created',defaultEnvironmentId:'env-created',sessionIds:[],async attachSession(id){this.sessionIds.push(String(id))}};workspaces.push(w);return w}
 f.ctx.workspaceRegistry.environments={mainDirectory(id){
  if(id==='env-missing')throw new Error(`no environment has the id '${id}'`)
  if(id==='env-empty')return ''
  if(id==='env-valid')return validDir
  if(id==='env-created')return canonicalCreated
  throw new Error(`unknown env ${id}`)
 }}
 f.values.defaultWorkspace='ws-broken-missing'
 const st=await f.call('harness_status')
 assert.equal(st.error,false)
 assert.deepEqual(st.body.defaultWorkspace,{id:'ws-broken-missing',title:'BrokenMissing',path:null})
 const listed=await f.call('list_workspaces')
 assert.equal(listed.error,false)
 assert.equal(listed.body.find(w=>w.id==='ws-broken-missing').path,null)
 assert.equal(listed.body.find(w=>w.id==='ws-broken-empty').path,null)
 assert.equal(listed.body.find(w=>w.id==='ws-valid').path,validDir)
 const foundValid=await f.call('run_task',{task:'use valid by path',workspace:validDir})
 assert.equal(foundValid.body.status,'done')
 assert.equal(foundValid.body.workspace.id,'ws-valid')
 assert.equal(foundValid.body.workspace.path,canonicalValid)
 const created=await f.call('run_task',{task:'create new workspace',workspace:createdDir})
 assert.equal(created.body.status,'done')
 assert.equal(created.body.workspace.id,'ws-created')
 assert.equal(created.body.workspace.path,canonicalCreated)
 // Targeting a broken workspace directly where a concrete cwd is required must still fail explicitly.
 const brokenById=await f.call('run_task',{task:'target broken',workspace:'ws-broken-missing'})
 assert.equal(brokenById.error,true)
 assert.match(String(brokenById.body),/没有可用的主目录/)
 const brokenByDefault=await f.call('run_task',{task:'target broken default'})
 assert.equal(brokenByDefault.error,true)
 assert.match(String(brokenByDefault.body),/没有可用的主目录/)
})
await test('DSH 0.4 SQLite sessionPersistence (rootPath without root) passes storage checks',async f=>{
 const root=f.ctx.sessionPersistence.root
 await mkdir(root,{recursive:true})
 delete f.ctx.sessionPersistence.root
 f.ctx.sessionPersistence.rootPath=root
 f.ctx.sessionPersistence.persistenceId=JSON.stringify(['sqlite',root])
 const doc=await f.call('bridge_doctor')
 assert.equal(doc.error,false)
 assert.equal(doc.body.storage.rootValid,true)
 const listed=await f.call('list_sessions',{workspace:'ws'})
 assert.equal(listed.error,false)
})
await test('new MCP sessions apply official permission presets including sandbox and approval',async f=>{
 for(const preset of ['read-only','workspace-write','danger-full-access']){
  f.values.newSessionPermission=preset
  const r=await f.call('run_task',{task:'permission preset '+preset})
  assert.equal(r.body.status,'done');assert.equal(r.body.approval.preset,preset);assert.equal(r.body.approval.sandbox,preset)
  assert.equal(r.body.approval.mode,preset==='danger-full-access'?'never':'ask');assert.equal(r.body.approval.source,'toolbar-new-session-preset')
 }
})
await test('changing new-session permissions preserves an existing session and human tightening',async f=>{
 f.values.newSessionPermission='danger-full-access';const first=await f.call('run_task',{task:'new full access'}),id=first.body.sessionId
 f.ctx.permissionPresets.set(f.live.get(id).session,'read-only')
 const continued=await f.call('run_task',{task:'continue with human permission',sessionId:id})
 assert.equal(continued.body.approval.preset,'read-only');assert.equal(continued.body.approval.sandbox,'read-only');assert.equal(continued.body.approval.mode,'ask');assert.equal(continued.body.approval.source,'stored-session')
})
await test('cold resume preserves stored permission instead of the new-session default',async f=>{
 f.values.newSessionPermission='danger-full-access'
 const r=await f.call('run_task',{task:'resume read only',sessionId:'session-cold-permission'})
 assert.equal(r.body.status,'done');assert.equal(r.body.approval.preset,'read-only');assert.equal(r.body.approval.mode,'ask')
},async f=>{
 await f.sessionFile('session-cold-permission',{mcp:true})
 f.saved.set('session-cold-permission',{events:[{type:'permission/preset',data:{preset:'read-only'}},{type:'sandbox/mode',data:{mode:'read-only'}},{type:'approval/policy',data:{policy:'ask'}}],messages:[]})
})
await test('unavailable permission preset fails before a model request',async f=>{
 f.values.newSessionPermission='read-only';delete f.ctx.permissionPresets.presets['read-only']
 const r=await f.call('run_task',{task:'missing preset'});assert.equal(r.body.status,'failed');assert.match(r.body.error,/PERMISSION_PRESET_UNAVAILABLE/);assert.equal(f.requests.length,0)
})
await test('permission changes during creation reject stale setup before sending',async f=>{
 f.values.newSessionPermission='read-only';f.createGate=gate();const t=await f.call('start_task',{task:'permission changed during create'});await sleep(20);f.values.newSessionPermission='danger-full-access';f.createGate.resolve()
 const r=await f.call('wait_task',{taskId:t.body.taskId});assert.equal(r.body.status,'failed');assert.match(r.body.error,/CONFIG_CONFLICT/);assert.equal(f.requests.length,0)
})
await test('Harness future-session default is honored without changing the global default',async f=>{
 f.defaultPermission='read-only'
 const inherited=await f.call('run_task',{task:'inherit Harness future-session default'})
 assert.equal(inherited.body.approval.preset,'read-only');assert.equal(inherited.body.approval.source,'harness-new-session-default')
 f.values.newSessionPermission='danger-full-access';const explicit=await f.call('run_task',{task:'MCP only explicit full access'})
 assert.equal(explicit.body.approval.preset,'danger-full-access');assert.equal(f.ctx.permissionPresets.defaultPreset,'read-only')
})
await test('explicit new-session preset takes precedence over legacy approval-only configuration',async f=>{
 f.values.approvalMode='never'
 const legacy=await f.call('run_task',{task:'legacy deny approvals'});assert.equal(legacy.body.approval.mode,'never');assert.equal(legacy.body.approval.sandbox,'workspace-write')
 f.values.newSessionPermission='workspace-write'
 const current=await f.call('run_task',{task:'explicit complete permission preset'});assert.equal(current.body.approval.preset,'workspace-write');assert.equal(current.body.approval.mode,'ask')
})
await test('changed Harness default during creation cannot silently start with stale permissions',async f=>{
 f.createGate=gate();const t=await f.call('start_task',{task:'default changed during create'});await sleep(20);f.defaultPermission='read-only';f.createGate.resolve()
 const r=await f.call('wait_task',{taskId:t.body.taskId});assert.equal(r.body.status,'failed');assert.match(r.body.error,/CONFIG_CONFLICT/);assert.equal(f.requests.length,0)
})
await test('provider defaults are constraints until override is explicitly enabled',async f=>{
 f.values.mode='provider';let r=await f.call('run_task',{task:'no fee',model:'b'});assert.equal(r.error,true);assert.match(String(r.body),/CONFIG_CONFLICT/);assert.equal(f.requests.length,0)
 f.values.providerAllowOverrides=true;r=await f.call('run_task',{task:'explicit',model:'b',reasoningEffort:'high'});assert.equal(r.body.status,'done');assert.deepEqual(f.requests.at(-1).model,'b')
})
await test('owned continuation changes the actual persistent-header request',async f=>{
 let r=await f.call('run_task',{task:'initial'});const id=r.body.sessionId
 f.values.singleProvider='q';f.values.singleModel='c';f.values.singleEffort='low'
 r=await f.call('run_task',{task:'continued',sessionId:id});assert.equal(r.body.status,'done');assert.equal(f.requests.at(-1).provider,'q');assert.equal(f.requests.at(-1).model,'c');assert.equal(r.body.effectiveSelection.provider,'q')
})
await test('unowned live agents are not modified or disposed',async f=>{
 const id='session-external';const a=f.agent(id,{provider:'q',model:'c'});f.live.set(id,a)
 const r=await f.call('run_task',{task:'unowned',sessionId:id});assert.ok(r.error||r.body.status==='failed');assert.equal(f.requests.length,0);assert.equal(f.live.get(id),a)
})
await test('two queued turns reserve their idle handle against release and LRU, then run with independent boundaries',async f=>{
 const id=(await f.call('run_task',{task:'anchor'})).body.sessionId,agent=f.live.get(id)
 const baseline=agent.session.deriveMessages().length,eventBaseline=agent.session.seq
 const oldestIdle=(await f.call('run_task',{task:'oldest idle'})).body.sessionId
 for(let i=0;i<6;i++)await f.call('run_task',{task:'fill '+i})
 // The ninth handle will force eviction before either continuation can enter the semaphore.
 f.config.maxConcurrentTasks=1;f.createGate=gate()
 const blocker=await f.call('start_task',{task:'force eviction'})
 let first,second
 try{
  first=(await f.call('start_task',{task:'approval slow:100 first',sessionId:id})).body
  second=(await f.call('start_task',{task:'slow:80 second',sessionId:id})).body
  assert.deepEqual([first.status,second.status,agent.status],['queued','queued','idle'])
  const release=await Promise.race([f.call('release_session',{sessionId:id}),sleep(1500)])
  assert.equal(release?.error,true);assert.match(release.body,/SESSION_BUSY/)
 }finally{f.createGate.resolve()}
 assert.equal((await f.call('wait_task',{taskId:blocker.body.taskId})).body.status,'done')
 const a=(await f.call('wait_task',{taskId:first.taskId})).body
 const b=(await f.call('wait_task',{taskId:second.taskId})).body
 assert.deepEqual([a.status,b.status],['done','done']);assert.ok(a.finishedAt<=b.startedAt)
 assert.equal(f.live.get(id),agent);assert.ok(!f.live.has(oldestIdle))
 assert.deepEqual(f.requests.filter(r=>r.id===id).map(r=>r.text),['anchor',first.task,second.task])
 assert.deepEqual([a.baseline,b.baseline],[baseline,baseline+2])
 const starts=agent.session.snapshotEvents(eventBaseline).filter(e=>e.type==='turn/start')
 assert.deepEqual([a.eventBaseline,b.eventBaseline],starts.map(e=>e.seq))
 assert.deepEqual([a.progress.steps,b.progress.steps],[1,1]);assert.ok(a.approvalDiagnostics.length);assert.equal(b.approvalDiagnostics,undefined)
})
await test('cancelled turn holds its successor through drain and slow terminal persistence',async f=>{
 const id=(await f.call('run_task',{task:'anchor'})).body.sessionId,agent=f.live.get(id)
 const drain=gate(),writing=gate(),commit=gate(),idle=agent.whenIdle,rename=fs.rename
 agent.whenIdle=async()=>{await idle();await drain.promise}
 let first,second
 try{
  first=(await f.call('start_task',{task:'slow:3000 cancel me',sessionId:id})).body
  for(let i=0;i<200&&!f.requests.some(r=>r.text===first.task);i++)await sleep(5)
  assert.equal(agent.status,'running')
  second=(await f.call('start_task',{task:'after cancellation',sessionId:id})).body
  const cancelled=await f.call('cancel_task',{taskId:first.taskId})
  assert.equal(cancelled.body.status,'cancelled');assert.equal(cancelled.body.settling,true)
  assert.equal((await f.call('get_task',{taskId:second.taskId})).body.status,'queued')
  // Pause only this fixture's terminal snapshot, after cancel_task's own flush.
  fs.rename=async(from,to)=>{
   if(to===join(f.home,'mcp-bridge','tasks.json')){writing.resolve();await commit.promise}
   return rename(from,to)
  }
  syncBuiltinESMExports();drain.resolve()
  assert.equal(await Promise.race([writing.promise.then(()=>true),sleep(1500)]),true)
  const settling=(await f.call('get_task',{taskId:first.taskId})).body
  assert.equal(settling.termination.kind,'aborted');assert.equal(settling.settling,true);assert.ok(settling.finishedAt)
  assert.equal((await f.call('get_task',{taskId:second.taskId})).body.status,'queued')
  assert.ok(!f.sent.some(r=>r.text===second.task))
 }finally{
  fs.rename=rename;syncBuiltinESMExports();agent.whenIdle=idle;drain.resolve();commit.resolve()
 }
 const a=(await f.call('wait_task',{taskId:first.taskId})).body
 const b=(await f.call('wait_task',{taskId:second.taskId})).body
 assert.equal(a.status,'cancelled');assert.equal(a.settling,undefined);assert.equal(b.status,'done')
 assert.equal(b.termination.kind,'completed');assert.equal(f.requests.filter(r=>r.text===second.task).length,1)
})
await test('cancelled task waiting for the same session never sends',async f=>{
 const first=await f.call('run_task',{task:'initial'}),id=first.body.sessionId
 const a=await f.call('start_task',{task:'slow:180',sessionId:id});await sleep(25)
 const b=await f.call('start_task',{task:'must-not-send',sessionId:id});await sleep(25)
 await f.call('cancel_task',{taskId:b.body.taskId});await f.call('wait_task',{taskId:a.body.taskId});await sleep(50)
 const end=await f.call('wait_task',{taskId:b.body.taskId});assert.equal(end.body.status,'cancelled');assert.ok(!f.sent.some(s=>s.text==='must-not-send'))
})
await test('creation cancellation persists through async setup',async f=>{
 f.createGate=gate();const r=await f.call('start_task',{task:'no-create-prompt'});await f.call('cancel_task',{taskId:r.body.taskId});f.createGate.resolve();await sleep(60);assert.equal(f.requests.length,0);assert.equal((await f.call('get_task',{taskId:r.body.taskId})).body.status,'cancelled')
})
await test('queued tasks re-resolve current settings before dispatch',async f=>{
 f.config.maxConcurrentTasks=1;const a=await f.call('start_task',{task:'slow:130'});await sleep(25);const b=await f.call('start_task',{task:'queued'});assert.equal(b.body.effectiveSelection??null,null)
 f.values.singleProvider='q';f.values.singleModel='c';f.values.singleEffort='low';await f.call('wait_task',{taskId:a.body.taskId});const r=await f.call('wait_task',{taskId:b.body.taskId});assert.equal(r.body.status,'done');assert.equal(f.requests.find(x=>x.text==='queued').provider,'q');assert.equal(f.requests.find(x=>x.text==='slow:130').provider,'p')
})
await test('idle after a fatal error is failed; recoverable errors still succeed',async f=>{
 let r=await f.call('run_task',{task:'fatal'});assert.equal(r.body.status,'failed');assert.equal(r.body.termination.error.code,'AUTH')
 r=await f.call('run_task',{task:'retry'});assert.equal(r.body.status,'done')
 r=await f.call('run_task',{task:'external-stop'});assert.equal(r.body.status,'cancelled')
})
await test('deletion rejects traversal and preserves an outside marker',async f=>{
 await mkdir(join(f.home,'sessions','fixture'),{recursive:true})
 const outside=join(f.home,'outside');await mkdir(outside);await writeFile(join(outside,'marker'),'keep')
 for(const id of ['../../outside','..\\..\\outside',outside,'session/a','C:\\outside','CON']){const r=await f.call('delete_session',{sessionId:id,confirm:true});assert.equal(r.error,true)}
 assert.equal(await readFile(join(outside,'marker'),'utf8'),'keep')
})
await test('junction and projection-cache escape are refused',async f=>{
 const id='session-junction',outside=join(f.home,'outside');await mkdir(outside);await writeFile(join(outside,'marker'),'keep');await mkdir(join(f.home,'sessions','fixture'),{recursive:true});await symlink(outside,join(f.home,'sessions','fixture',id),process.platform==='win32'?'junction':'dir');f.workspace.sessionIds.push(id)
 const r=await f.call('delete_session',{sessionId:id,confirm:true});assert.equal(r.error,true);assert.equal(await readFile(join(outside,'marker'),'utf8'),'keep')
})
await test('default batch scope is MCP only and confirmation binds IDs',async f=>{
 await f.call('run_task',{task:'create managed'});await f.sessionFile('session-personal')
 const p=await f.call('manage_sessions',{workspace:'ws',action:'archive'});assert.equal(p.body.count,1);assert.ok(p.body.previewToken)
 await f.call('run_task',{task:'created after preview'})
 const r=await f.call('manage_sessions',{workspace:'ws',action:'archive',confirm:true,previewToken:p.body.previewToken});assert.equal(r.body.done,1);assert.ok(f.workspace.sessionIds.includes('session-personal'));assert.equal(f.workspace.sessionIds.length,3);assert.equal(f.archived.length,1);assert.ok(!f.archived.includes('session-personal'))
})
await test('old directory with freshly appended log is not expired',async f=>{
 const t=await f.call('run_task',{task:'create active history'}),id=t.body.sessionId;await f.live.get(id).whenIdle();f.live.delete(id)
 const file=join(f.home,'sessions','fixture',id,'session.v4.jsonl'),old=new Date(Date.now()-20*86400000);await utimes(join(file,'..'),old,old);await appendFile(file,'{}\n')
 const r=await f.call('manage_sessions',{workspace:'ws',action:'delete',olderThanDays:7});assert.equal(r.body.count,0)
})
await test('single-mode explicit provider and effort conflicts dispatch nothing',async f=>{
 for(const args of [{provider:'q'},{reasoningEffort:'low'},{model:'b'}]){const r=await f.call('run_task',{task:'conflict',...args});assert.equal(r.error,true);assert.match(r.body,/CONFIG_CONFLICT/)}assert.equal(f.requests.length,0)
})
await test('settings changed during create fail before a request',async f=>{
 f.createGate=gate();const t=await f.call('start_task',{task:'create-change'});await sleep(20);f.values.singleModel='b';f.createGate.resolve();const r=await f.call('wait_task',{taskId:t.body.taskId});assert.equal(r.body.status,'failed');assert.match(r.body.error,/CONFIG_CONFLICT/);assert.equal(r.body.effectiveSelection,null);assert.equal(f.requests.length,0)
})
await test('queued explicit selection conflicting with new config is refused',async f=>{
 f.config.maxConcurrentTasks=1;const a=await f.call('start_task',{task:'slow:120'});await sleep(25);const b=await f.call('start_task',{task:'queued-explicit',model:'a'});f.values.singleModel='b';await f.call('wait_task',{taskId:a.body.taskId});const r=await f.call('wait_task',{taskId:b.body.taskId});assert.equal(r.body.status,'failed');assert.match(r.body.error,/CONFIG_CONFLICT/);assert.ok(!f.requests.some(x=>x.text==='queued-explicit'))
})
await test('disk resume applies actual routing and the current managed approval mode',async f=>{
 const first=await f.call('run_task',{task:'initial'}),id=first.body.sessionId;f.live.delete(id)
 // Eviction by the bridge happens at eight idle handles. Exercise the actual resume branch.
 for(let i=0;i<9;i++)await f.call('run_task',{task:'evict '+i})
 f.values.singleModel='b';f.values.approvalMode='never';const r=await f.call('run_task',{task:'approval resumed',sessionId:id});assert.equal(r.body.status,'done');assert.equal(f.requests.at(-1).model,'b');assert.equal(r.body.approval.mode,'never');assert.equal(r.body.approvalDiagnostics.at(-1).outcome,'rejected')
})
await test('resume cancellation never sends its prompt',async f=>{
 const id='session-cold';f.resumeGate=gate();const t=await f.call('start_task',{task:'resume-cancel',sessionId:id});await sleep(15);await f.call('cancel_task',{taskId:t.body.taskId});f.resumeGate.resolve();const r=await f.call('wait_task',{taskId:t.body.taskId});assert.equal(r.body.status,'cancelled');assert.equal(f.requests.length,0)
},async f=>{await f.sessionFile('session-cold',{mcp:true})})
await test('resume auto-wakes are gated before its Promise resolves',async f=>{
 const original=f.ctx.agents.resume.bind(f.ctx.agents),returnGate=gate(),started=gate()
 f.ctx.agents.resume=async options=>{
  let handle
  try{handle=await original(options);handle.agent.followup({content:[{type:'text',text:'persisted inbox auto-wake'}]})}
  finally{started.resolve()}
  await returnGate.promise
  return handle
 }
 const t=await f.call('start_task',{task:'new resume prompt',sessionId:'session-cold'});await started.promise;await sleep(20);assert.equal(f.requests.length,0);await f.call('cancel_task',{taskId:t.body.taskId});returnGate.resolve();const r=await f.call('wait_task',{taskId:t.body.taskId});assert.equal(r.body.status,'cancelled');assert.equal(f.requests.length,0);assert.ok(!f.sent.some(x=>x.text==='new resume prompt'))
},async f=>{await f.sessionFile('session-cold',{mcp:true})})
await test('running cancellation and approval cancellation remain cancelled',async f=>{
 const asked=gate();f.answer=()=>{asked.resolve();return new Promise(()=>{})};const t=await f.call('start_task',{task:'approval pending'});await asked.promise;await sleep(5);await f.call('cancel_task',{taskId:t.body.taskId});const r=await f.call('wait_task',{taskId:t.body.taskId});assert.equal(r.body.status,'cancelled');assert.equal(r.body.termination.kind,'aborted');assert.equal(r.body.approvalDiagnostics.at(-1).outcome,'cancelled')
})
await test('real approval decisions repeat once grants and distinguish expanded operations',async f=>{
 const t=await f.call('run_task',{task:'approval first'}),id=t.body.sessionId
 await f.call('run_task',{task:'approval same',sessionId:id});await f.call('run_task',{task:'approval expanded',sessionId:id});assert.equal(f.asked,3)
 f.values.approvalMode='never';const r=await f.call('run_task',{task:'approval denied',sessionId:id});assert.equal(f.asked,3);assert.equal(r.body.approvalDiagnostics.at(-1).outcome,'rejected');assert.equal(r.body.approval.persistentGrants,false)
 f.values.approvalMode='ask';await f.call('run_task',{task:'approval ask again',sessionId:id});assert.equal(f.asked,4)
})
await test('changed session version invalidates an executable archive confirmation',async f=>{
 const t=await f.call('run_task',{task:'initial'});const p=await f.call('manage_sessions',{workspace:'ws',action:'archive'});await f.call('run_task',{task:'changed',sessionId:t.body.sessionId});const r=await f.call('manage_sessions',{workspace:'ws',action:'archive',confirm:true,previewToken:p.body.previewToken});assert.equal(r.error,true);assert.match(r.body,/SESSION_CHANGED/);assert.ok(f.workspace.sessionIds.includes(t.body.sessionId))
})
await test('batch deletion always refuses and personal archival still requires a preview token',async f=>{
 await f.call('run_task',{task:'initial'});const r=await f.call('manage_sessions',{workspace:'ws',action:'delete',confirm:true});assert.equal(r.error,true);assert.match(r.body,/PERMANENT_DELETE_UNSUPPORTED/);const personal=await f.call('manage_sessions',{workspace:'ws',action:'archive',mcpOnly:false,confirm:true});assert.equal(personal.error,true);assert.match(personal.body,/CONFIRMATION_REQUIRED/)
})
await test('unsupported deletion never disposes a writer or triggers its final flush',async f=>{
 const original=f.ctx.agents.create.bind(f.ctx.agents)
 let disposed=0
 f.ctx.agents.create=async options=>{const handle=await original(options),dispose=handle.dispose;handle.dispose=async()=>{disposed++;await dispose();await appendFile(join(f.home,'sessions','fixture',options.sessionId,'session.v4.jsonl'),'{}\n')};return handle}
 const t=await f.call('run_task',{task:'fixture owner flush'}),id=t.body.sessionId,p=await f.call('manage_sessions',{workspace:'ws',action:'delete'});const r=await f.call('manage_sessions',{workspace:'ws',action:'delete',confirm:true,previewToken:p.body.previewToken});assert.equal(r.error,true);assert.match(r.body,/PERMANENT_DELETE_UNSUPPORTED/);assert.equal(disposed,0);assert.ok(f.live.has(id));assert.ok(await stat(join(f.home,'sessions','fixture',id,'session.v4.jsonl')))
})
await test('projection cache junction is checked before removing session files',async f=>{
 const id='session-cache',file=await f.sessionFile(id),outside=join(f.home,'outside-cache');await mkdir(outside);await writeFile(join(outside,id+'.json'),'keep');await mkdir(join(f.home,'storages','session_projcache'),{recursive:true});await symlink(outside,join(f.home,'storages','session_projcache','sessions'),process.platform==='win32'?'junction':'dir');const r=await f.call('delete_session',{sessionId:id,confirm:true});assert.equal(r.error,true);assert.ok(await stat(file));assert.equal(await readFile(join(outside,id+'.json'),'utf8'),'keep')
})
await test('directory existence and workspace membership do not prove a real session',async f=>{
 const id='session-fake',dir=join(f.home,'sessions','fixture',id);await mkdir(dir,{recursive:true});await writeFile(join(dir,'marker'),'keep');f.workspace.sessionIds.push(id);const r=await f.call('delete_session',{sessionId:id,confirm:true});assert.equal(r.error,true);assert.equal(await readFile(join(dir,'marker'),'utf8'),'keep')
})
await test('a different backend root cannot authorize deleting a same-ID local directory',async f=>{
 const id='session-other-root',file=await f.sessionFile(id);f.ctx.sessionPersistence.root=join(f.home,'other-sessions');const r=await f.call('delete_session',{sessionId:id,confirm:true});assert.equal(r.error,true);assert.match(r.body,/PERMANENT_DELETE_UNSUPPORTED/);const preview=await f.call('delete_session',{sessionId:id,confirm:false});assert.equal(preview.error,true);assert.match(preview.body,/UNSUPPORTED_SESSION_STORAGE/);assert.ok(await stat(file))
})
await test('task acceptance failure starts no agent and is explicit',async f=>{
 const path=join(f.home,'mcp-bridge','tasks.json');await rm(path);await mkdir(path);try{const r=await f.call('start_task',{task:'must-not-start'});assert.equal(r.error,true);assert.match(r.body,/STORAGE_WRITE_FAILED/);assert.equal(f.sent.length,0);assert.equal(f.live.size,0)}finally{await rm(path,{recursive:true});await writeFile(path,'[]')}
})
await test('recovery reconstructs a pending approval and reserves the concurrency slot',async f=>{
 const r=await f.call('get_task',{taskId:'task-recovered'});assert.equal(r.body.status,'waiting_approval');assert.equal(r.body.progress.pendingApproval.toolName,'write')
 const same=await f.call('start_task',{task:'continue recovered',sessionId:r.body.sessionId})
 assert.equal(same.body.status,'queued')
 const t=await f.call('start_task',{task:'after-recovered'});await sleep(25);assert.ok(!f.sent.some(x=>x.text==='after-recovered'));f.recoveryAnswer.resolve('allowed-once');await f.call('wait_task',{taskId:'task-recovered'});const next=await f.call('wait_task',{taskId:t.body.taskId});assert.equal(next.body.status,'done')
 const continued=await f.call('wait_task',{taskId:same.body.taskId})
 assert.equal(continued.body.status,'done');assert.equal(continued.body.approvalDiagnostics,undefined)
},async f=>{
 f.config.maxConcurrentTasks=1;f.recoveryAnswer=gate();f.answer=()=>f.recoveryAnswer.promise
 const id='session-recovered';await f.sessionFile(id,{mcp:true});const agent=f.agent(id,{provider:'p',model:'a',reasoningEffort:'high'});f.live.set(id,agent);agent.followup({content:[{type:'text',text:'approval slow:100'}]});await sleep(10)
 await writeFile(join(f.home,'mcp-bridge','tasks.json'),JSON.stringify([{id:'task-recovered',sessionId:id,status:'waiting_approval',createdAt:Date.now(),provider:'p',model:'a',reasoningEffort:'high',task:'fixture recovery',baseline:0,eventBaseline:0,progress:{steps:0,toolCalls:0,lastActivityAt:Date.now()}}]))
})
await test('automatic archive distinguishes fresh and old current logs without deleting either',async f=>{
 const a=await f.call('run_task',{task:'old directory, fresh log'}),b=await f.call('run_task',{task:'genuinely old log'})
 for(let i=0;i<9;i++)await f.call('run_task',{task:'evict '+i})
 const old=new Date(Date.now()-20*86400000),dir=id=>join(f.home,'sessions','fixture',id),file=id=>join(dir(id),'session.v4.jsonl')
 await utimes(dir(a.body.sessionId),old,old);await appendFile(file(a.body.sessionId),'{}\n');await utimes(file(b.body.sessionId),old,old);await utimes(dir(b.body.sessionId),old,old)
 await f.ctx.settings.update('mcp-bridge',{autoCleanupDays:7,command:JSON.stringify({id:'disabled-cleanup',at:Date.now(),action:'cleanup-now'})});for(let i=0;i<100&&!f.values.commandResult;i++)await sleep(10)
 const result=JSON.parse(f.values.commandResult);assert.equal(result.ok,true);assert.equal(result.result.archived,1);assert.equal(result.result.deleted,0);assert.ok(!f.archived.includes(a.body.sessionId));assert.ok(f.archived.includes(b.body.sessionId));assert.ok(await stat(file(a.body.sessionId)));assert.ok(await stat(file(b.body.sessionId)))
 const preview=await f.call('manage_sessions',{workspace:'ws',action:'delete',olderThanDays:7});assert.deepEqual(preview.body.targets.map(t=>t.sessionId),[b.body.sessionId])
})
await test('a terminal persistence failure is reported without falsifying the task result',async f=>{
 const t=await f.call('start_task',{task:'slow:120'});for(let i=0;i<100&&!f.requests.length;i++)await sleep(5)
 const path=join(f.home,'mcp-bridge','tasks.json');await rm(path);await mkdir(path)
 try{const r=await f.call('wait_task',{taskId:t.body.taskId});assert.equal(r.body.status,'done');assert.equal(r.body.durability,'degraded');assert.equal(r.body.persistenceError,'STORAGE_WRITE_FAILED')}finally{await rm(path,{recursive:true});await writeFile(path,'[]')}
})
await test('tampered and legacy pending-delete paths never remove an outside marker',async f=>{
 await sleep(5200);assert.equal(await readFile(join(f.home,'outside-pending','marker'),'utf8'),'keep');assert.ok(f.logs.some(l=>l.includes('pending records retained; no deletion attempted')))
},async f=>{
 const outside=join(f.home,'outside-pending');await mkdir(outside);await writeFile(join(outside,'marker'),'keep');await mkdir(join(f.home,'mcp-bridge'),{recursive:true});await writeFile(join(f.home,'mcp-bridge','pending-deletes.json'),JSON.stringify([{id:'../../outside-pending',directory:outside},{id:'session-legacy',directory:outside,version:'forged'}]))
})
// ---- Wave 1C: Issue #1 adoption / release matrix ------------------------------
await test('unowned ledger idle session continues when live route matches the toolbar (omitted effort = defaultEffort)',async f=>{
 f.values.singleEffort='low'
 const id='session-adopted-idle'
 const r=await f.call('run_task',{task:'adopted resume',sessionId:id})
 assert.equal(r.body.status,'done');assert.ok(f.live.has(id))
 assert.equal(r.body.effectiveSelection.reasoningEffort,'low');assert.equal(f.requests.at(-1).reasoningEffort,'low')
 const row=(await f.call('list_sessions',{workspace:'ws'})).body.sessions.find(s=>s.sessionId===id)
 assert.deepEqual([row.owned,row.live,row.liveStatus],[false,true,'idle'])
},async f=>{
 await f.sessionFile('session-adopted-idle',{mcp:true})
 // No reasoningEffort: the live route equals the catalog default ('low'), so it
 // matches the toolbar only through normalizeLiveSelection.
 f.live.set('session-adopted-idle',f.agent('session-adopted-idle',{provider:'p',model:'a'}))
})
await test('unowned ledger idle session with another route is refused and left untouched',async f=>{
 const id='session-adopted-mismatch',live=f.live.get(id)
 const before=live.session.snapshotEvents().length
 const r=await f.call('run_task',{task:'must not run',sessionId:id})
 assert.equal(r.body.status,'failed');assert.match(String(r.body.error),/CONFIG_CONFLICT/);assert.match(String(r.body.error),/p\/b/)
 assert.equal(f.requests.length,0);assert.equal(live.session.snapshotEvents().length,before)
 assert.ok(f.sent.every(s=>s.text!=='must not run'));assert.equal(f.live.get(id),live)
},async f=>{
 await f.sessionFile('session-adopted-mismatch',{mcp:true})
 f.live.set('session-adopted-mismatch',f.agent('session-adopted-mismatch',{provider:'p',model:'b',reasoningEffort:'high'}))
})
await test('unowned ledger running session is busy, not a config conflict and not touched',async f=>{
 const id='session-adopted-busy',live=f.live.get(id)
 const before=live.session.seq
 const r=await f.call('run_task',{task:'busy adopted',sessionId:id})
 assert.equal(r.body.status,'failed');assert.match(String(r.body.error),/SESSION_BUSY/);assert.ok(!/CONFIG_CONFLICT/.test(String(r.body.error)))
 assert.equal(live.status,'running');assert.equal(live.session.seq,before);assert.equal(f.cancels.length,0)
 assert.equal(f.requests.length,0);assert.equal(f.live.get(id),live)
},async f=>{
 await f.sessionFile('session-adopted-busy',{mcp:true})
 const live=f.agent('session-adopted-busy',{provider:'p',model:'a',reasoningEffort:'high'});live.status='running'
 f.live.set('session-adopted-busy',live)
})
await test('only ledger-owned root sessions can be resumed or adopted',async f=>{
 const personal='session-personal-only'
 let r=await f.call('run_task',{task:'personal',sessionId:personal})
 assert.equal(r.body.status,'failed');assert.match(String(r.body.error),/SESSION_NOT_MANAGED/)
 r=await f.call('run_task',{task:'subagent disk',sessionId:'session-subagent-disk'})
 assert.equal(r.body.status,'failed');assert.match(String(r.body.error),/SUBAGENT_NOT_CONTINUABLE/)
 r=await f.call('run_task',{task:'subagent live',sessionId:'session-subagent-live'})
 assert.equal(r.body.status,'failed');assert.match(String(r.body.error),/SUBAGENT_NOT_CONTINUABLE/)
 assert.equal(f.requests.length,0)
},async f=>{
 await f.sessionFile('session-personal-only')
 await f.sessionFile('session-subagent-disk',{mcp:true,origin:'subagent'})
 await f.sessionFile('session-subagent-live',{mcp:true})
 f.live.set('session-subagent-live',f.agent('session-subagent-live',{},[],[],{origin:'subagent'}))
})
await test('unowned live policy conflict refuses instead of silently rewriting approval',async f=>{
 f.values.approvalMode='ask'
 const id='session-adopted-policy',live=f.live.get(id)
 const before=live.session.snapshotEvents().length
 const r=await f.call('run_task',{task:'policy conflict',sessionId:id})
 assert.equal(r.body.status,'failed');assert.match(String(r.body.error),/CONFIG_CONFLICT/);assert.match(String(r.body.error),/审批/)
 assert.equal(live.session.snapshotEvents().length,before);assert.equal(f.asked,0);assert.equal(f.requests.length,0)
},async f=>{
 await f.sessionFile('session-adopted-policy',{mcp:true})
 const live=f.agent('session-adopted-policy',{provider:'p',model:'a',reasoningEffort:'high'})
 live.session.append('approval/policy',{policy:'never'})
 f.live.set('session-adopted-policy',live)
})
await test('plugin unload cancels the owned session queue without dispatching its next turn',async f=>{
 const id=(await f.call('run_task',{task:'anchor'})).body.sessionId
 const active=await f.call('start_task',{task:'slow:3000 owned',sessionId:id})
 for(let i=0;i<200&&f.live.get(id).status!=='running';i++)await sleep(5)
 assert.equal(f.live.get(id).status,'running')
 const queued=await f.call('start_task',{task:'queued owned',sessionId:id})
 await f.disposePlugin()
 const records=JSON.parse(await readFile(join(f.home,'mcp-bridge','tasks.json'),'utf8'))
 for(const task of [active,queued]){
  const record=records.find(r=>r.id===task.body.taskId)
  assert.equal(record.status,'cancelled');assert.ok(record.finishedAt)
 }
 assert.ok(!f.sent.some(s=>s.text==='queued owned'))
})
await test('plugin unload detaches an adopted running session without cancelling or disposing it',async f=>{
 const id='session-adopted-unload',live=f.live.get(id)
 f.config.maxConcurrentTasks=1
 await f.call('start_task',{task:'slow:3000',sessionId:id})
 await sleep(80)
 assert.equal(live.status,'running')
 const queued=await f.call('start_task',{task:'queued on session',sessionId:id})
 const waiting=await f.call('start_task',{task:'queued on semaphore'})
 await f.disposePlugin()
 const records=JSON.parse(await readFile(join(f.home,'mcp-bridge','tasks.json'),'utf8'))
 for(const task of [queued,waiting]){
  const record=records.find(r=>r.id===task.body.taskId)
  assert.equal(record.status,'interrupted');assert.ok(record.finishedAt)
 }
 assert.deepEqual(f.sent.map(s=>s.text),['slow:3000'])
 assert.equal(f.cancels.length,0)
 assert.equal(f.live.get(id),live)
 assert.ok(!live.session.snapshotEvents().some(e=>e.type==='turn/end'))
 live.cancel({kind:'disposed'})
 await live.whenIdle()
},async f=>{
 await f.sessionFile('session-adopted-unload',{mcp:true})
 f.live.set('session-adopted-unload',f.agent('session-adopted-unload',{provider:'p',model:'a',reasoningEffort:'high'}))
})
await test('release_session only releases idle bridge-owned handles and refuses to detach others',async f=>{
 const missing='session-release-not-live';await f.sessionFile(missing,{mcp:true})
 let r=await f.call('release_session',{sessionId:missing})
 assert.equal(r.error,false);assert.deepEqual(r.body,{sessionId:missing,released:false,reason:'not-live'})
 const unowned='session-release-unowned';await f.sessionFile(unowned,{mcp:true})
 const unownedLive=f.agent(unowned,{provider:'p',model:'a'});f.live.set(unowned,unownedLive)
 r=await f.call('release_session',{sessionId:unowned})
 assert.equal(r.error,true);assert.match(String(r.body),/UNOWNED_LIVE_SESSION/);assert.equal(f.live.get(unowned),unownedLive)
 const ownedId=(await f.call('run_task',{task:'owned release'})).body.sessionId
 r=await f.call('release_session',{sessionId:ownedId})
 assert.equal(r.error,false);assert.deepEqual(r.body,{sessionId:ownedId,released:true})
 assert.ok(!f.live.has(ownedId));assert.ok(!f.archived.includes(ownedId))
 const released=(await f.call('list_sessions',{workspace:'ws'})).body.sessions.find(s=>s.sessionId===ownedId)
 assert.deepEqual([released.live,released.owned],[false,false])
 const running=await f.call('start_task',{task:'slow:3000'}),runningId=running.body.sessionId
 await sleep(80)
 r=await f.call('release_session',{sessionId:runningId})
 assert.equal(r.error,true);assert.match(String(r.body),/SESSION_BUSY/)
 await f.call('cancel_task',{taskId:running.body.taskId});await f.call('wait_task',{taskId:running.body.taskId})
})
await test('list_sessions reports bridge ownership and live status',async f=>{
 const ownedId=(await f.call('run_task',{task:'owned row'})).body.sessionId
 const liveId='session-row-live';await f.sessionFile(liveId,{mcp:true})
 const live=f.agent(liveId,{provider:'p',model:'a'});f.live.set(liveId,live)
 const diskId='session-row-disk';await f.sessionFile(diskId,{mcp:true})
 const byId=async id=>(await f.call('list_sessions',{workspace:'ws'})).body.sessions.find(s=>s.sessionId===id)
 assert.deepEqual([(await byId(ownedId)).owned,(await byId(ownedId)).live,(await byId(ownedId)).liveStatus],[true,true,'idle'])
 assert.deepEqual([(await byId(liveId)).owned,(await byId(liveId)).live,(await byId(liveId)).liveStatus],[false,true,'idle'])
 assert.deepEqual([(await byId(diskId)).owned,(await byId(diskId)).live,(await byId(diskId)).liveStatus],[false,false,null])
 live.status='running'
 const running=await byId(liveId)
 assert.deepEqual([running.owned,running.live,running.liveStatus],[false,true,'running'])
})
await test('remember() refreshes recency so a continuously used bridge session survives eviction',async f=>{
 const anchor=(await f.call('run_task',{task:'anchor'})).body.sessionId
 const spill0=(await f.call('run_task',{task:'spill 0'})).body.sessionId
 for(let i=1;i<9;i++){
  await f.call('run_task',{task:'spill '+i})
  const continued=await f.call('run_task',{task:'anchor '+i,sessionId:anchor})
  assert.equal(continued.body.status,'done')
 }
 await sleep(50)
 assert.ok(f.live.has(anchor));assert.ok(!f.live.has(spill0))
 const row=(await f.call('list_sessions',{workspace:'ws'})).body.sessions.find(s=>s.sessionId===anchor)
 assert.deepEqual([row.owned,row.live,row.liveStatus],[true,true,'idle'])
})
await test('bridge_doctor reports live session reconciliation, disabled warning and hides secrets',async f=>{
 const ownedId=(await f.call('run_task',{task:'doctor owned'})).body.sessionId
 const doc=await f.call('bridge_doctor')
 assert.equal(doc.error,false);assert.equal(doc.body.status,'ok')
 assert.equal(doc.body.sessions.ownedLiveCount,1);assert.equal(doc.body.sessions.unownedLedgerLiveCount,1);assert.equal(doc.body.sessions.externalLiveCount,1)
 assert.equal(doc.body.models.ok,true);assert.equal(doc.body.transport.tokenPresent,true)
 assert.ok(!JSON.stringify(doc.body).includes('offline-fixture-only'))
 f.values.enabled=false
 const disabledDoc=await f.call('bridge_doctor')
 assert.equal(disabledDoc.error,false);assert.equal(disabledDoc.body.status,'warn');assert.equal(disabledDoc.body.enabled,false)
},async f=>{
 await f.sessionFile('session-doc-ledger-live',{mcp:true})
 f.live.set('session-doc-ledger-live',f.agent('session-doc-ledger-live',{provider:'p',model:'a'}))
 f.live.set('session-doc-external',f.agent('session-doc-external',{provider:'q',model:'c'}))
})
await test('list_tasks filters by status and cancel_task exposes settling while draining',async f=>{
 await f.call('run_task',{task:'finished-one'})
 const slow=await f.call('start_task',{task:'slow:400'});await sleep(25)
 const cancelling=await f.call('cancel_task',{taskId:slow.body.taskId})
 assert.equal(cancelling.body.status,'cancelled')
 const doneOnly=await f.call('list_tasks',{status:['done']})
 assert.equal(doneOnly.body.length,1);assert.equal(doneOnly.body[0].status,'done')
 const cancelledOnly=await f.call('list_tasks',{status:['cancelled']})
 assert.equal(cancelledOnly.body.length,1);assert.equal(cancelledOnly.body[0].taskId,slow.body.taskId)
 await f.call('wait_task',{taskId:slow.body.taskId})
})
await test('summarize records truncation metadata when text or tool calls exceed bounds',async f=>{
 const long='x'.repeat(20500)
 const calls=Array.from({length:55},(_,i)=>({type:'tool-call',name:'tool_'+i,arguments:'{}'}))
 const first=await f.call('run_task',{task:'init trunc'})
 const id=first.body.sessionId
 const live=f.live.get(id)
 const origIdle=live.whenIdle.bind(live)
 live.whenIdle=async()=>{await origIdle();live.inject({role:'assistant',content:[...calls,{type:'text',text:long}]})}
 const r=await f.call('run_task',{task:'truncate check',sessionId:id})
 assert.equal(r.body.status,'done',JSON.stringify(r.body))
 assert.equal(r.body.result.textTruncated,true);assert.equal(r.body.result.totalTextLength,20500);assert.equal(r.body.result.finalText.length,20000)
 assert.equal(r.body.result.toolCallsTruncated,true);assert.equal(r.body.result.totalToolCalls,55);assert.equal(r.body.result.toolCalls.length,50)
})
// ---- Wave 5A: wait_any, compact task views, get_session_result, TRANSPORT retry ----
// The offline fixture cannot raise a real transport error, so the test turns the
// fixture's thrown stream error into the official turn/end reason the retry watches.
const transportFixture=(f,{failAttempts=1,onFailureEnd}={})=>{
 const state={attempts:0,failAttempts}
 f.ctx.on('llm/stream',(_request,next)=>{state.attempts++;if(state.attempts<=state.failAttempts)throw new Error('TRANSPORT: fixture connection reset');return next()})
 const create=f.ctx.agents.create
 f.ctx.agents.create=async options=>{
  const handle=await create(options),session=handle.agent.session,append=session.append.bind(session)
  session.append=(type,data)=>{
   if(type==='turn/end'&&data?.reason?.kind==='error'&&String(data.reason.error?.message??'').startsWith('TRANSPORT')){
    data={...data,reason:{...data.reason,error:{...data.reason.error,code:'TRANSPORT'}}}
    onFailureEnd?.()
   }
   return append(type,data)
  }
  return handle
 }
 return state
}
await test('wait_any returns the first finished task while the rest keep running',async f=>{
 const first=await f.call('start_task',{task:'slow:150 first'}),second=await f.call('start_task',{task:'slow:900 second'})
 const r=await f.call('wait_any',{taskIds:[first.body.taskId,second.body.taskId]})
 assert.equal(r.error,false);assert.equal(r.body.timedOut,false);assert.equal(r.body.completed.length,1);assert.equal(r.body.completed[0].taskId,first.body.taskId)
 const view=r.body.completed[0]
 assert.equal(view.status,'done');assert.equal(typeof view.taskPreview,'string');assert.equal(view.task,undefined);assert.equal(view.result.toolCalls,undefined);assert.ok(Array.isArray(view.result.recentTools))
 assert.equal(r.body.pending.length,1);assert.equal(r.body.pending[0].taskId,second.body.taskId);assert.ok(['queued','running'].includes(r.body.pending[0].status));assert.ok(r.body.pending[0].summary)
 assert.equal(r.body.nextAction,undefined)
 assert.equal((await f.call('wait_task',{taskId:second.body.taskId})).body.status,'done')
})
await test('wait_any timeout reports the pending tasks without cancelling them',async f=>{
 const a=await f.call('start_task',{task:'slow:700 a'}),b=await f.call('start_task',{task:'slow:800 b'})
 const r=await f.call('wait_any',{taskIds:[a.body.taskId,b.body.taskId],timeoutSec:0.15})
 assert.equal(r.body.timedOut,true);assert.deepEqual(r.body.completed,[]);assert.equal(r.body.pending.length,2);assert.equal(r.body.nextAction,'wait_any')
 assert.equal((await f.call('get_task',{taskId:a.body.taskId})).body.status,'running')
 assert.equal((await f.call('wait_task',{taskId:a.body.taskId})).body.status,'done')
 assert.equal((await f.call('wait_task',{taskId:b.body.taskId})).body.status,'done')
})
await test('wait_any rejects an unknown task id before waiting',async f=>{
 const r=await f.call('wait_any',{taskIds:['task-does-not-exist']})
 assert.equal(r.error,true);assert.match(String(r.body),/不存在/)
})
await test('wait_task and get_task default to the full view and honour verbose:false',async f=>{
 const task='v'.repeat(200)
 const run=await f.call('run_task',{task}),id=run.body.taskId
 assert.equal(run.body.task,task)
 const full=await f.call('get_task',{taskId:id})
 assert.equal(full.body.task,task);assert.ok(Array.isArray(full.body.result.toolCalls))
 const compact=await f.call('get_task',{taskId:id,verbose:false})
 assert.equal(compact.body.task,undefined);assert.equal(compact.body.taskPreview.length,120);assert.match(compact.body.taskPreview,/^v{120}$/)
 assert.equal(compact.body.result.toolCalls,undefined);assert.ok(Array.isArray(compact.body.result.recentTools));assert.match(compact.body.result.finalText,/fixture completed/)
 const waited=await f.call('wait_task',{taskId:id,verbose:false})
 assert.equal(waited.body.task,undefined);assert.equal(waited.body.taskPreview.length,120)
})
await test('wait_task timeout on a live task points at wait_task again',async f=>{
 const t=await f.call('start_task',{task:'slow:400 later'})
 const r=await f.call('wait_task',{taskId:t.body.taskId,timeoutSec:0.1})
 assert.equal(r.body.nextAction,'wait_task');assert.equal(r.body.status,'running');assert.ok(r.body.summary)
 const done=await f.call('wait_task',{taskId:t.body.taskId})
 assert.equal(done.body.status,'done');assert.equal(done.body.nextAction,undefined)
})
await test('get_session_result reads terminal results, live output and disk-only sessions',async f=>{
 const run=await f.call('run_task',{task:'session result terminal'}),id=run.body.sessionId
 const compact=await f.call('get_session_result',{sessionId:id})
 assert.equal(compact.body.status,'done');assert.equal(compact.body.task,undefined);assert.equal(typeof compact.body.taskPreview,'string')
 assert.equal(compact.body.result.toolCalls,undefined);assert.ok(Array.isArray(compact.body.result.recentTools))
 const full=await f.call('get_session_result',{sessionId:id,verbose:true})
 assert.equal(full.body.status,'done');assert.ok(Array.isArray(full.body.result.toolCalls));assert.equal(full.body.task,'session result terminal')
 const liveId='session-wave5-live'
 f.live.set(liveId,f.agent(liveId,{provider:'p',model:'a'},[],[{role:'user',content:[{type:'text',text:'hi'}]},{role:'assistant',content:[{type:'text',text:'live output only'}]}]))
 const live=await f.call('get_session_result',{sessionId:liveId})
 assert.equal(live.body.sessionId,liveId);assert.equal(live.body.taskId,undefined);assert.equal(live.body.result.finalText,'live output only')
 await f.sessionFile('session-wave5-disk',{mcp:true})
 const disk=await f.call('get_session_result',{sessionId:'session-wave5-disk'})
 assert.deepEqual([disk.body.status,disk.body.result],['disk-only',null])
 const missing=await f.call('get_session_result',{sessionId:'session-wave5-missing'})
 assert.equal(missing.error,true);assert.match(String(missing.body),/SESSION_NOT_FOUND/)
})
await test('a TRANSPORT failure retries once and keeps the final result',async f=>{
 const transport=transportFixture(f,{failAttempts:1})
 const r=await f.call('run_task',{task:'transport retry once'})
 assert.equal(r.body.status,'done');assert.equal(r.body.transportRetries,1);assert.match(r.body.result.finalText,/fixture completed/)
 assert.equal(transport.attempts,2);assert.equal(f.requests.length,1);assert.equal(f.requests[0].text,'transport retry once')
})
await test('two consecutive TRANSPORT failures stay failed without another request',async f=>{
 const transport=transportFixture(f,{failAttempts:2})
 const r=await f.call('run_task',{task:'transport fails twice'})
 assert.equal(r.body.status,'failed');assert.equal(r.body.termination.kind,'error');assert.match(String(r.body.error),/TRANSPORT/)
 assert.equal(r.body.transportRetries,1);assert.equal(transport.attempts,2);assert.equal(f.requests.length,0)
})
await test('cancelling during the TRANSPORT backoff never sends the retry',async f=>{
 const ended=gate()
 const transport=transportFixture(f,{failAttempts:2,onFailureEnd:()=>ended.resolve()})
 const t=await f.call('start_task',{task:'transport cancel backoff'})
 await ended.promise
 await f.call('cancel_task',{taskId:t.body.taskId})
 const r=await f.call('wait_task',{taskId:t.body.taskId})
 assert.equal(r.body.status,'cancelled');assert.equal(r.body.transportRetries,undefined);assert.equal(transport.attempts,1);assert.equal(f.requests.length,0)
})
// ---- Batch 1: route reset after cancel/failure, settling-aware waits ---------
const idleWithin=async(agent,ms=2000)=>{let timer;const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve('timeout'),ms)});const outcome=await Promise.race([agent.whenIdle().then(()=> 'idle'),timeout]);clearTimeout(timer);return outcome}
await test('a cancelled MCP task cannot poison a later Harness UI turn on the owned handle',async f=>{
 const t=await f.call('start_task',{task:'slow:5000 cancelled route'})
 for(let i=0;i<200&&!f.requests.some(x=>x.text==='slow:5000 cancelled route');i++)await sleep(5)
 assert.ok(f.requests.some(x=>x.text==='slow:5000 cancelled route'))
 await f.call('cancel_task',{taskId:t.body.taskId})
 const cancelled=await f.call('wait_task',{taskId:t.body.taskId})
 assert.equal(cancelled.body.status,'cancelled')
 const id=t.body.sessionId,agent=f.live.get(id)
 assert.ok(agent,'the owned handle stays live after a cancelled task')
 const before=agent.session.snapshotEvents().length
 agent.followup({content:[{type:'text',text:'ui turn after cancel'}]})
 assert.equal(await idleWithin(agent),'idle','UI turn did not finish: the cancelled task signal still gates it')
 const end=agent.session.snapshotEvents(before).filter(e=>e.type==='turn/end').at(-1)
 assert.equal(end.data.reason.kind,'completed')
 assert.equal(f.requests.filter(x=>x.text==='ui turn after cancel').length,1)
 const again=await f.call('run_task',{task:'mcp turn after cancel',sessionId:id})
 assert.equal(again.body.status,'done')
 assert.equal(f.requests.at(-1).text,'mcp turn after cancel')
})
await test('a failure before activate does not leave the pre-step gate pending',async f=>{
 const id='session-gate-cold'
 const unarchive=f.ctx.workspaceRegistry.unarchiveSession.bind(f.ctx.workspaceRegistry)
 f.ctx.workspaceRegistry.unarchiveSession=async()=>{throw new Error('fixture unarchive failure')}
 const t=await f.call('start_task',{task:'unarchive fails',sessionId:id})
 const failed=await f.call('wait_task',{taskId:t.body.taskId})
 assert.equal(failed.body.status,'failed');assert.match(String(failed.body.error),/fixture unarchive failure/)
 assert.equal(f.requests.length,0)
 const agent=f.live.get(id)
 assert.ok(agent,'the resumed handle stays live after the pre-activate failure')
 const before=agent.session.snapshotEvents().length
 agent.followup({content:[{type:'text',text:'ui turn after resume failure'}]})
 assert.equal(await idleWithin(agent),'idle','UI turn hung on a never-activated control.ready')
 const end=agent.session.snapshotEvents(before).filter(e=>e.type==='turn/end').at(-1)
 assert.equal(end.data.reason.kind,'completed')
 assert.equal(f.requests.filter(x=>x.text==='ui turn after resume failure').length,1)
 f.ctx.workspaceRegistry.unarchiveSession=unarchive
 f.archived.splice(f.archived.indexOf(id),1)
 const again=await f.call('run_task',{task:'mcp turn after resume failure',sessionId:id})
 assert.equal(again.body.status,'done');assert.equal(f.requests.at(-1).text,'mcp turn after resume failure')
},async f=>{await f.sessionFile('session-gate-cold',{mcp:true});f.archived.push('session-gate-cold')})
await test('wait_task and wait_any wait for a cancelled runtime and return its full termination',async f=>{
 const fast=await f.call('run_task',{task:'already done before cancel'})
 const drain=gate()
 const create=f.ctx.agents.create
 f.ctx.agents.create=async opts=>{const handle=await create(opts);const agent=handle.agent,idle=agent.whenIdle.bind(agent);agent.whenIdle=async()=>{await idle();await drain.promise};return handle}
 const t=await f.call('start_task',{task:'slow:5000 settling task'})
 for(let i=0;i<200&&!f.requests.some(x=>x.text==='slow:5000 settling task');i++)await sleep(5)
 assert.ok(f.requests.some(x=>x.text==='slow:5000 settling task'))
 const cancelled=await f.call('cancel_task',{taskId:t.body.taskId})
 assert.equal(cancelled.body.status,'cancelled');assert.equal(cancelled.body.settling,true)
 assert.equal(cancelled.body.summary,'停止中（等待智能体排空）')
 const listed=await f.call('list_tasks',{limit:10})
 assert.equal(listed.body.find(row=>row.taskId===t.body.taskId)?.summary,'停止中（等待智能体排空）')
 // The cancelled-but-draining record is not a completed task yet.
 const mixed=await f.call('wait_any',{taskIds:[t.body.taskId,fast.body.taskId]})
 assert.equal(mixed.body.timedOut,false)
 assert.deepEqual(mixed.body.completed.map(row=>row.taskId),[fast.body.taskId])
 assert.equal(mixed.body.pending.length,1);assert.equal(mixed.body.pending[0].taskId,t.body.taskId);assert.equal(mixed.body.pending[0].settling,true)
 // Neither wait_* may return the half-settled view before runtime.done settles.
 const waitingTask=f.call('wait_task',{taskId:t.body.taskId})
 assert.equal(await Promise.race([waitingTask.then(()=> 'returned'),sleep(80).then(()=> 'waiting')]),'waiting')
 const waitingAny=f.call('wait_any',{taskIds:[t.body.taskId]})
 await sleep(30)
 // A timed-out wait must still report the cancelled runtime as settling, not done.
 const timedOut=await f.call('wait_task',{taskId:t.body.taskId,timeoutSec:0.05})
 assert.equal(timedOut.body.status,'cancelled');assert.equal(timedOut.body.settling,true);assert.equal(timedOut.body.nextAction,'wait_task')
 drain.resolve()
 const waited=await waitingTask
 assert.equal(waited.body.status,'cancelled');assert.equal(waited.body.termination.kind,'aborted');assert.equal(waited.body.settling,undefined)
 const any=await waitingAny
 assert.equal(any.body.completed.length,1);assert.equal(any.body.completed[0].taskId,t.body.taskId)
 assert.equal(any.body.completed[0].status,'cancelled');assert.equal(any.body.completed[0].termination.kind,'aborted');assert.deepEqual(any.body.pending,[])
 assert.equal((await f.call('get_task',{taskId:t.body.taskId})).body.settling,undefined)
})
await test('origin side and rewind sessions are refused with NON_CONTINUABLE_ORIGIN',async f=>{
 for(const origin of ['side','rewind']){
  const liveReply=await f.call('run_task',{task:'continue',sessionId:`session-live-${origin}`})
  assert.equal(liveReply.body.status,'failed');assert.match(String(liveReply.body.error),/NON_CONTINUABLE_ORIGIN/)
  const diskReply=await f.call('run_task',{task:'continue',sessionId:`session-disk-${origin}`})
  assert.equal(diskReply.body.status,'failed');assert.match(String(diskReply.body.error),/NON_CONTINUABLE_ORIGIN/)
 }
 assert.equal(f.requests.length,0)
},async f=>{
 for(const origin of ['side','rewind']){
  const liveId=`session-live-${origin}`
  await f.sessionFile(liveId,{mcp:true,origin})
  f.live.set(liveId,f.agent(liveId,{provider:'p',model:'a',reasoningEffort:'high'},[],[],{origin}))
  const diskId=`session-disk-${origin}`
  await f.sessionFile(diskId,{mcp:true,origin})
  f.saved.set(diskId,{header:{id:diskId,cwd:f.ws,origin}})
 }
})
await test('0.3.0 TurnEndReason interrupted and forked produce explicit messages',async f=>{
 for(const [kind,expected] of [['interrupted','Turn interrupted before completion'],['forked','Turn closed at fork boundary']]){
  const create=f.ctx.agents.create
  f.ctx.agents.create=async opts=>{
   const handle=await create(opts)
   const append=handle.agent.session.append.bind(handle.agent.session)
   handle.agent.session.append=(type,data)=>type==='turn/end'?append(type,{...data,reason:{kind}}):append(type,data)
   return handle
  }
  const done=await f.call('run_task',{task:`end-${kind}`})
  assert.equal(done.body.status,'interrupted')
  assert.equal(done.body.error,expected)
  assert.equal(done.body.termination.kind,kind)
  f.ctx.agents.create=create
 }
})
await test('bridge_doctor reports runtime versions without exposing secrets',async f=>{
 const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'))
 const r=await f.call('bridge_doctor')
 assert.equal(r.error,false)
 assert.equal(r.body.runtime.bridgeVersion,pkg.version)
 assert.equal(r.body.runtime.nodeVersion,process.version)
 assert.equal(r.body.runtime.dshVersion,'0.4.0-rc.2')
})
console.log(`REGRESSION ${passed} passed, ${failures} failed`)
process.exitCode=failures?1:0
