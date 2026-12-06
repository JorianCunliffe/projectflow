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
  page.reload(wait_until='commit',timeout=90000)
  settings=page.get_by_role('button',name=re.compile('^Project Settings$',re.I),exact=True)
  if page.get_by_role('button', name=re.compile('^Open Project$',re.I)).or_(settings).first.wait_for(state='visible',timeout=90000) is None and not settings.is_visible():
   try: page.get_by_role('button',name=re.compile('^Open Project$',re.I)).first.click(timeout=18000)
   except: pass
  settings.click()
  expect(page.get_by_placeholder('e.g. Facility Interest, Council Rates, Site Security')).to_have_value('Verification premises rent')
  expect(page.get_by_text('3 projected payments',exact=False).first).to_be_visible()
  print('PASS Chromium: signed in, created dedicated organisation and project, added recurring expense, saved and verified three payments after a full reload.',flush=True)
  page.get_by_role('button',name='Cancel',exact=True).click()
  page.get_by_role('button',name='Reports',exact=True).click()
  page.get_by_role('button',name='Cash Flow Report',exact=True).click()
  import csv,io,zipfile
  with page.expect_download(timeout=30000) as csv_evt:
   page.get_by_title('Download CSV',exact=True).click()
  with open(csv_evt.value.path(),encoding='utf-8-sig') as f: rows=list(csv.DictReader(f))
  matches=[row for row in rows if row['Description']=='Verification premises rent']
  assert len(matches)==3 and len({row['Date'] for row in matches})==3
  assert all(float(row['Amount ($)'])==125 and float(row['Net Amount ($)'])==-125 and row['Status']=='Projected' for row in matches)
  print('PASS CSV: three distinct projected expenses of $125, net -$375.',flush=True)
  with page.expect_download(timeout=45000) as xls_evt:
   page.get_by_role('button',name='Export to Excel',exact=True).click()
  import openpyxl
  with open(xls_evt.value.path(),'rb') as f:
   wb=openpyxl.load_workbook(f,read_only=True)
   matches=[row for sheet in wb for row in sheet.values if any(isinstance(x,str) and 'Verification premises rent' in x for x in row)]
   assert len(matches)>=3 and sum(any(x in (125,-125) for x in row) for row in matches)>=3
   print('PASS Excel: workbook opens and contains the three scheduled expense amounts.',flush=True)
  assert not errors,errors
 except Exception:
  print('UI error:',page.get_by_text(re.compile('Firebase: Error')).all_text_contents());raise
 finally: b.close()




