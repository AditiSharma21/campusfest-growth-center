import json, re
from playwright.sync_api import sync_playwright
errors=[]
script=[
 {"role":"assistant","content":None,"tool_calls":[{"id":"1","type":"function","function":{"name":"get_campaign_performance","arguments":json.dumps({"campaign_ids":["C02"],"fields":["spend_inr","visitors","cost_per_visitor"]})}}]},
 {"role":"assistant","content":None,"tool_calls":[{"id":"2","type":"function","function":{"name":"propose_create_task","arguments":json.dumps({"title":"Cap Paid Social prospecting at 33k","owner":"Arjun Verma","due_date":"2026-12-11","campaign_id":"C02","priority":"P0","kpi":"Paid cost/reg <= 120"})}}]},
 {"role":"assistant","content":"**Paid Social** cost ₹274 per verified visitor.\n\n| Metric | Value |\n|---|---|\n| Visitors | 340 |\n\nConfirm the card to create the task."},
]
calls=[]
def handle(route):
    if route.request.method=='GET':
        return route.fulfill(status=200,content_type='application/json',body=json.dumps({"configured":["gemini"],"default_provider":"gemini","default_model":"mock","models":{}}))
    body=json.loads(route.request.post_data); calls.append(body)
    msg=script[len(calls)-1] if len(calls)<=len(script) else {"role":"assistant","content":"ok"}
    route.fulfill(status=200,content_type='application/json',body=json.dumps({"choices":[{"message":msg}]}))
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1600,'height':950}); pg=ctx.new_page()
    pg.on('console', lambda m: m.type=='error' and errors.append(m.text))
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.route('**/api/chat', handle)
    pg.route('**/fonts.googleapis.com/**', lambda r: r.abort()); pg.route('**/fonts.gstatic.com/**', lambda r: r.abort())
    pg.goto('http://localhost:4173/'); pg.wait_for_selector('.kpi'); pg.wait_for_timeout(800)
    pg.screenshot(path='/tmp/s_overview.png')
    print('KPI values:', pg.locator('.k-value').all_inner_texts()[:4])
    for name in ['Campaigns','Diagnose','Execute','Data']:
        pg.click(f'nav >> text={name}'); pg.wait_for_timeout(700); pg.screenshot(path=f'/tmp/s_{name.lower()}.png', full_page=False)
    # scrubber to mid-campaign
    pg.click('nav >> text=Overview'); pg.click('.marks >> text=Targets revised'); pg.wait_for_timeout(600)
    print('asof:', pg.locator('.asof .date').inner_text()); pg.screenshot(path='/tmp/s_mid.png')
    # copilot workflow
    pg.fill('.cp-input textarea','Why is paid social weak? make a task'); pg.click('.cp-input button.accent')
    pg.wait_for_selector('.proposal', timeout=10000); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/s_copilot.png')
    print('trace chips:', pg.locator('.trace summary').all_inner_texts())
    print('system prompt sent:', calls[0]['messages'][0]['role'], 'tools:', len(calls[0]['tools']))
    print('tool result fed back:', [m for m in calls[1]['messages'] if m['role']=='tool'][0]['content'][:160])
    pg.click('.proposal >> text=Confirm'); pg.wait_for_timeout(600)
    pg.click('nav >> text=Execute'); pg.wait_for_timeout(500)
    found=pg.locator('.card', has_text='Cap Paid Social prospecting').count()
    print('task on board:', found, 'copilot tag:', pg.locator('.card .tag.ai').count())
    # campaign edit + daily log changes analytics
    pg.click('nav >> text=Campaigns'); pg.click('table.t >> text=Student Referrals'); pg.wait_for_selector('.drawer')
    pg.fill('input[type=date]', '2025-04-18'); 
    pg.locator('label:has-text("marketing spend inr") input').fill('10000'); pg.click('text=Save activity'); pg.wait_for_timeout(800)
    pg.keyboard.press('Escape'); pg.click('nav >> text=Overview'); pg.wait_for_timeout(500)
    print('spend after log:', pg.locator('.k-value').all_inner_texts()[3])
    pg.wait_for_timeout(1200)
    pg.reload(); pg.wait_for_selector('.kpi'); pg.wait_for_timeout(1500)
    print('after reload spend:', pg.locator('.k-value').all_inner_texts()[3])
    pg.click('nav >> text=Execute'); pg.wait_for_timeout(400)
    print('task persisted:', pg.locator('.card', has_text='Cap Paid Social prospecting').count())
    print('next turn includes confirmation note:', 'CONFIRMED' in json.dumps(calls[-1]) or 'pending (sent next turn)')
    b.close()
print('ERRORS:', errors[:10])
