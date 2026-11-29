exec(open(__file__.replace('ladder.py','model.py')).read().split("for n,s in [('status quo'")[0])
import copy, json
def ladder(final):
    cur=copy.deepcopy(sq); steps=[]; prev=run(cur)[1]
    def apply(key,name,fn):
        nonlocal prev
        fn(cur); t=run(cur)[1]; steps.append(dict(key=key,name=name,visitors=t['visitors']-prev['visitors'],spend=round(t['spend']-prev['spend']))); prev=t
    def trim(c):
        for ch in ['Paid Social','Creator Partners','Campus Ambassadors','Organic Search','Community Groups']: c['spend'][ch]=final['spend'][ch]
    apply('K','Kill list: cut broad paid prospecting & macro-creator posts',trim)
    apply('S1','Show-Up Engine',lambda c:(c.__setitem__('engine',final['engine']),c.__setitem__('engine_cost',final['engine_cost'])))
    apply('S2','Squad Pass referral loop',lambda c:c['spend'].__setitem__('Student Referrals',final['spend']['Student Referrals']))
    apply('S3','College Club Captains',lambda c:c['spend'].__setitem__('College Partnerships',final['spend']['College Partnerships']))
    apply('S4','Lead Rescue',lambda c:[c.__setitem__(k,final[k]) for k in ['lead_ratio','rescue','rescue_show','lead_spend']])
    apply('S5','Ambassadors paid per verified check-in',lambda c:c.__setitem__('extra',final['extra']))
    apply('M','Venue walk-ins, organic lift, test reserve',lambda c:[c.__setitem__('walkins',final['walkins']),c.__setitem__('organic_factor',final['organic_factor']),c.__setitem__('reserve',final['reserve'])])
    return steps, prev
out={}
for n,s in [('base',base),('stretch',stretch)]:
    st,t=ladder(s); out[n]=dict(steps=st,total=t,channels=run(s)[0]); print(n,t)
    for x in st: print('   %-4s %-55s %5d  ₹%7d  cpiv %s'%(x['key'],x['name'],x['visitors'],x['spend'], round(x['spend']/x['visitors']) if x['visitors']>0 else '-'))
out['sq']=run(sq)[1]
json.dump(out,open('ladder.json','w'),indent=1)
