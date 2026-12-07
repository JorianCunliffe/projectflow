import sys, pathlib, os, re, uuid, secrets, json, time
from playwright.sync_api import sync_playwright, expect
url=sys.argv[1]; testid=uuid.uuid4().hex[:13]; label='Release verification '+testid
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True)
 ctx=b.new_context(viewport={'width':1440,'height':1000}); page=ctx.new_page()
 from urllib.parse import urlsplit
 page.on('requestfailed',lambda req:print('Network',urlsplit(req.url).hostname,req.failure,flush=True))
 page.on('response',lambda resp:print('HTTP',urlsplit(resp.url).hostname,resp.status,flush=True) if urlsplit(resp.url).hostname.endswith('googleapis.com') else None)
 page.on('websocket',lambda ws:print('Database transport',urlsplit(ws.url).hostname,flush=True))
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_default_timeout(75000)
 try:
  page.goto(url,wait_until='domcontentloaded', timeout=90000)
  page.get_by_role('button',name='Need an account? Register').click()
  email='pf-release-'+testid+'@example.test';password=secrets.token_urlsafe(30)
  print('Temporary test label:',label,flush=True)
  page.locator('[name=email]').fill(email);page.locator('[name=password]').fill(password)
  page.get_by_role('button',name='Register with Email').click()
  page.locator('[name=orgName]').fill(label)
  page.get_by_role('button',name='Create Organization',exact=True).click()
  page.get_by_role('button',name='New Project').click()
  page.get_by_placeholder('e.g. Skyline Towers Phase 1').fill(label)
  page.get_by_role('button',name='Add Regular Payment').click()
  row=page.get_by_placeholder('e.g. Facility Interest, Council Rates, Site Security')
  row.fill('Verification premises rent')
  card=row.locator('xpath=ancestor::div[contains(@class,"rounded") and .//input[@type="date"]][1]')
  card.locator('input[type=number]').fill('125')
  card.locator('input[type=date]').nth(0).fill('2028-01-31')
  card.locator('input[type=date]').nth(1).fill('2028-03-31')
  page.get_by_role('button',name='Create Blank').click()
  expect(page.get_by_role('heading',name=label,exact=True)).to_be_visible(timeout=45000)
  page.wait_for_timeout(3500)
  import urllib.request as http, urllib.parse as query
  cfg=pathlib.Path('services/firebaseService.ts').read_text()
  api_key=re.search(r'apiKey: "([^"]+)"',cfg)[1]
  db=re.search(r'databaseURL: "(https://[^"]+)"',cfg)[1]
  def req(url, method='GET', val=None, headers={}):
   request=http.Request(url,data=json.dumps(val).encode() if val is not None else None,method=method,headers={'Content-Type':'application/json',**headers})
   with http.urlopen(request,timeout=30) as answer:return json.load(answer),answer.headers
  token,_=req('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+api_key,'POST',{'email':email,'password':password,'returnSecureToken':True})
  def endpoint(key):return db+'/'+key+'.json?'+query.urlencode({'auth':token['idToken']})
  account,_=req(endpoint('users/'+token['localId']));assert account['email']==email
  meta,_=req(endpoint('organizations/'+account['orgId']));assert meta['name']==label and meta['createdBy']==token['localId']
  url_db=endpoint('projects/'+account['orgId'])
  data,head=req(url_db,headers={'X-Firebase-ETag':'true'})
  assert isinstance(data['projects'],dict) and len(data['projects'])==1
  project=next(iter(data['projects'].values()));assert project['name']==label
  key='hyperflow-correspondence'; row='hf-release-test'
  milestone={'id':key,'name':'Correspondence','estimatedDuration':0,'subtasks':{row:{'id':row,'name':'Verify imported correspondence deletion','status':'Not started'}}}
  project.setdefault('milestones',{})[key]=milestone
  data['writeRevision']+=1
  req(url_db,'PUT',data,{'if-match':head['ETag']})
  page.reload(wait_until='domcontentloaded')
  page.get_by_role('button',name='Open Project',exact=True).click()
  page.get_by_text('Verify imported correspondence deletion',exact=False).first.click()
  page.get_by_role('button',name='Delete Task',exact=True).click()
  def records(v):return list(v.values()) if isinstance(v,dict) else (v or [])
  for _ in range(20):
   saved,_=req(url_db)
   if any(item.get('taskId')==row and item.get('action')=='deleted' for item in records(saved.get('activityLogs'))):break
   time.sleep(1)
  else:raise RuntimeError('The deletion audit record did not reach Firebase')
  assert not any(task['id']==row for p in records(saved['projects']) for m in records(p['milestones']) for task in records(m.get('subtasks')))
  page.reload(wait_until='domcontentloaded');page.get_by_role('button',name='Open Project',exact=True).click()
  expect(page.get_by_text('Verify imported correspondence deletion',exact=False)).to_have_count(0)
  assert 'Cloud save paused' not in page.locator('body').inner_text() and not errors
  print('PASS production browser: deleted imported task without persisted displayId; verified Firebase deletion, activity log and reload.',flush=True)
 except Exception:
  print('UI error:',page.get_by_text(re.compile('Firebase: Error')).all_text_contents());raise
 finally: b.close()





