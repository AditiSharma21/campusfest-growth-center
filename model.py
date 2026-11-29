import json
# 2025 actuals per channel (external, deduped, verified): spend, regs, visitors
B={'Student Referrals':(19000,350,275),'College Partnerships':(31000,450,385),'Campus Ambassadors':(42000,520,390),
   'Organic Search':(14000,250,195),'Community Groups':(16000,200,165),'Creator Partners':(59000,350,175),'Paid Social':(93000,680,340)}
E=0.7; CAP=0.92
def run(sc):
    out={}; regs=0; vis=0; spend=0
    for ch,(S0,R0,V0) in B.items():
        S1=sc['spend'][ch]; sr0=V0/R0
        R1 = R0*sc.get('organic_factor',1.0) if ch=='Organic Search' else R0*(S1/S0)**E
        sr=min(sr0+sc['engine']+sc.get('extra',{}).get(ch,0),CAP)
        V1=R1*sr; out[ch]=dict(spend=S1,regs=round(R1),show=round(sr,3),visitors=round(V1),cpv=round(S1/V1))
        regs+=R1; vis+=V1; spend+=S1
    # lead rescue
    pool=regs*sc['lead_ratio']; rr=sc['rescue']*pool; rv=rr*sc['rescue_show']
    out['Lead Rescue']=dict(spend=sc['lead_spend'],regs=round(rr),visitors=round(rv),pool=round(pool))
    spend+=sc['lead_spend']+sc['engine_cost']+sc['reserve']; regs+=rr; vis+=rv
    vis+=sc['walkins']
    return out, dict(spend=spend,regs=round(regs),visitors=round(vis),walkins=sc['walkins'],cpv=round(spend/vis),show=round((vis-sc['walkins'])/regs,3))
sq={'spend':{k:v[0]*300000/274000 for k,v in B.items()},'engine':0,'engine_cost':0,'reserve':0,'lead_ratio':0,'rescue':0,'rescue_show':0,'lead_spend':0,'walkins':125}
base={'spend':{'Student Referrals':50000,'College Partnerships':60000,'Campus Ambassadors':42000,'Organic Search':14000,'Community Groups':16000,'Creator Partners':35000,'Paid Social':33000},
      'engine':0.05,'engine_cost':20000,'reserve':15000,'extra':{'Campus Ambassadors':0.04},'lead_ratio':0.25,'rescue':0.15,'rescue_show':0.65,'lead_spend':15000,'walkins':150,'organic_factor':1.0}
stretch={'spend':{'Student Referrals':75000,'College Partnerships':85000,'Campus Ambassadors':50000,'Organic Search':14000,'Community Groups':16000,'Creator Partners':35000,'Paid Social':33000},
      'engine':0.09,'engine_cost':25000,'reserve':0,'extra':{'Campus Ambassadors':0.06},'lead_ratio':0.25,'rescue':0.25,'rescue_show':0.70,'lead_spend':20000,'walkins':175,'organic_factor':1.2}
for n,s in [('status quo',sq),('base',base),('stretch',stretch)]:
    o,t=run(s); print('=====',n,t)
    for k,v in o.items(): print('  ',k,v)
# contributions: isolated deltas vs a 'reallocation-only' ladder (sequential in rank order)
def ladder(final):
    import copy
    steps=[]
    cur=copy.deepcopy(sq); cur['spend']=dict(sq['spend'])
    prev=run(cur)[1]['visitors']
    # step0: kill list cut (paid->33k, creator->35k) money held
    def apply(name,fn):
        nonlocal prev
        fn(cur); v=run(cur)[1]['visitors']; steps.append((name,v-prev)); prev=v
    apply('Kill list: cut broad paid + macro creators',lambda c:(c['spend'].__setitem__('Paid Social',final['spend']['Paid Social']),c['spend'].__setitem__('Creator Partners',final['spend']['Creator Partners'])))
    apply('S1 Show-Up Engine',lambda c:(c.__setitem__('engine',final['engine']),c.__setitem__('engine_cost',final['engine_cost'])))
    apply('S2 Squad Pass referrals',lambda c:c['spend'].__setitem__('Student Referrals',final['spend']['Student Referrals']))
    apply('S3 College Club Captains',lambda c:c['spend'].__setitem__('College Partnerships',final['spend']['College Partnerships']))
    apply('S4 Ambassadors paid per check-in',lambda c:(c['spend'].__setitem__('Campus Ambassadors',final['spend']['Campus Ambassadors']),c.__setitem__('extra',final['extra'])))
    apply('S5 Lead Rescue',lambda c:[c.__setitem__(k,final[k]) for k in ['lead_ratio','rescue','rescue_show','lead_spend']])
    apply('Market: walk-ins + organic',lambda c:[c.__setitem__('walkins',final['walkins']),c.__setitem__('organic_factor',final['organic_factor']),c['spend'].__setitem__('Organic Search',final['spend']['Organic Search']),c['spend'].__setitem__('Community Groups',final['spend']['Community Groups']),c.__setitem__('reserve',final['reserve'])])
    return steps, run(cur)[1]
for n,s in [('base',base),('stretch',stretch)]:
    st,t=ladder(s); print(n,t); [print('   ',a,round(b)) for a,b in st]
import copy
print('\n=== leave-one-out marginal contributions')
def without(s, strat):
    c=copy.deepcopy(s)
    if strat=='S1': c['engine']=0; c['engine_cost']=0
    if strat=='S2': c['spend']['Student Referrals']=19000
    if strat=='S3': c['spend']['College Partnerships']=31000
    if strat=='S4': c['extra']={}
    if strat=='S5': c['rescue']=0; c['lead_spend']=0
    return c
res={}
for n,s in [('base',base),('stretch',stretch)]:
    tot=run(s)[1]
    for st in ['S1','S2','S3','S4','S5']:
        w=run(without(s,st))[1]; dv=tot['visitors']-w['visitors']; ds=tot['spend']-w['spend']
        res.setdefault(st,{})[n]=dict(visitors=dv,spend=ds,cpiv=round(ds/dv) if dv else None)
        print(n,st,dv,ds, round(ds/dv) if dv else '-')
    print(n,'sum of marginals',sum(res[x][n]['visitors'] for x in res),'total uplift vs SQ',tot['visitors']-run(sq)[1]['visitors'])
# capacity
for n,s in [('base',base),('stretch',stretch)]:
    v=run(s)[1]['visitors']; both=725/2050; d1=1430/2050
    print(n,'day1 uniques',round(v*d1),'day2',round(v*1345/2050),'admissions',round(v*3250/2050))
# funnel back-calc
for n,s in [('base',base),('stretch',stretch)]:
    t=run(s)[1]; regs=t['regs']; people=regs/(2800/3625); sessions=people*(24645/3500)
    print(n,'regs',regs,'identified people',round(people),'sessions',round(sessions),'clicks',round(sessions/0.77))
json.dump({'base':run(base),'stretch':run(stretch),'sq':run(sq),'marg':res},open('model_out.json','w'),indent=1,default=str)
