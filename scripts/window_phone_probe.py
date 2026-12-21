"""Samsung window geometry regression. Requires an already approved, restricted test app.
No permission grants, content collection, sign-ins or changes to app selections.
"""
import argparse
import datetime
import hashlib
import json
import re
import subprocess
import time
from pathlib import Path

PACKAGE = 'com.anonymous.APP'
CALC = 'com.sec.android.app.popupcalculator'
TARGETS = ['com.google.android.youtube','com.instagram.android','com.linkedin.android',
           'com.reddit.frontpage','com.twitter.android','com.android.chrome']
def shell(cmd):
    return subprocess.check_output(['adb','shell',cmd],text=True,timeout=35).strip()

def tasks(name):
    rows=shell('dumpsys activity activities | grep "Task{.*visible=true"')
    return re.findall(r'#(\d+) .*?A=\d+:'+re.escape(name)+r' .*?mode=([\w-]+)',rows)

def task(name,mode):
    matches=set(i for i,m in tasks(name) if m==mode)
    if len(matches)!=1: raise RuntimeError('Expected one '+mode+' task for '+name)
    return next(iter(matches))

def bounds(line):
    m=re.search(r' frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]',line)
    return list(map(int,m.groups())) if m else None

def measure(name):
    lines=shell('dumpsys input | grep -E "name=Embedded\\{\\}|'+name+'/|'+CALC+'/" | grep "frame=" | grep -vE "NOT_VISIBLE|NO_INPUT_CHANNEL|NOT_TOUCHABLE"').splitlines()
    covers=[bounds(l) for l in lines if 'name=Embedded{}' in l and 'TRUSTED_OVERLAY' in l]
    app=[bounds(l) for l in lines if name+'/' in l]
    control=[bounds(l) for l in lines if CALC+'/' in l]
    full=shell('dumpsys window windows|grep -c "package=com.anonymous.APP appop=SYSTEM_ALERT_WINDOW" || true')
    return dict(target=app,allowed=control,covers=covers,fullscreen=full=='1')

def run(args):
    sha=hashlib.sha256(args.apk.read_bytes()).hexdigest()
    if shell('getprop ro.product.model')!='SM-E556B': raise RuntimeError('Wrong phone')
    installed=shell('pm path '+PACKAGE+' |cut -d: -f2|xargs sha256sum|cut -d" " -f1')
    if sha!=installed: raise RuntimeError('Installed APK differs')
    if shell('wm size')!='Physical size: 1080x2400': raise RuntimeError('Unexpected display size')
    if shell('dumpsys activity services '+PACKAGE+'|grep -c "ServiceRecord.*ShieldService"')!='2':
        raise RuntimeError('Check both services')
    path=Path('qa/fortress/window-'+sha[:8])
    path.mkdir(parents=True,exist_ok=True)
    target=args.app
    def sample(label,mode):
        time.sleep(2)
        result=measure(target)
        if mode=='fullscreen':
            ok=result['fullscreen'] and not result['covers'] and bool(result['target'])
        elif mode=='control':
            ok=not result['fullscreen'] and not result['covers'] and bool(result['allowed'])
        else:
            ok=(not result['fullscreen'] and len(result['covers'])==1 and bool(result['allowed'])
                and len(result['target'])==1 and result['target'][0] and result['target']==result['covers'])
        row=dict(time=datetime.datetime.now().astimezone().isoformat(),sha=sha,app=target,case=label,
                 frame_match=bool(ok),**result)
        with (path/'measurements.jsonl').open('a') as out: print(json.dumps(row),file=out)
        print(label,bool(ok),result,flush=True)
        return ok
    def launch(name,mode=1):
        if 'showing=false' not in shell('dumpsys window policy|grep "showing="'): raise RuntimeError('Phone locked')
        cmd='am start -W --windowingMode '+str(mode)+' '
        cmd+=('-n '+CALC+'/.Calculator' if name==CALC else '-a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p '+name)
        if 'Status: ok' not in shell(cmd): raise RuntimeError('App not launched')
    def split(i):
        shell('cmd window shell splitscreen moveToSideStage '+i+' 1')
        time.sleep(1)
        task(target,'multi-window')
    def restore():
        layouts=tasks(target)
        if any(m=='freeform' for _,m in layouts):
            i=task(target,'freeform')
            shell('am task resize '+i+' 100 320 810 1250')
            time.sleep(.7)
            split(i)
        if any(m=='multi-window' for _,m in tasks(target)):
            shell('cmd window shell splitscreen exitSplitScreen '+task(target,'multi-window'))
            time.sleep(1)
    try:
        launch(target)
        if not sample('fullscreen','fullscreen'): return
        i=task(target,'fullscreen')
        launch(CALC)
        if not sample('control','control'): return
        split(i)
        sample('bottom','mixed')
        shell('cmd window shell splitscreen switchSplitPosition')
        sample('top','mixed')
        restore()
        sample('exit split','fullscreen')
        launch(CALC)
        time.sleep(.8)
        launch(target,5)
        sample('popup','mixed')
        for name,rect in [('grow','180 460 1040 1940'),('shrink','220 480 730 1240'),('move','80 600 590 1360')]:
            shell('am task resize '+task(target,'freeform')+' '+rect)
            sample(name,'mixed')
        restore()
        sample('restore','fullscreen')
    finally:
        try: restore()
        finally: shell('am start -W -a android.intent.action.VIEW -d "focus://timer?view=wellbeing" -p '+PACKAGE)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('apk',type=Path)
    parser.add_argument('app',choices=TARGETS)
    run(parser.parse_args())
