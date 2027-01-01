#!/bin/sh
# Stamp a new version so installed phones refresh themselves, then publish. Usage: ./publish.sh "what changed"
set -e
cd "$(dirname "$0")"
v=$(date -u +%Y%m%d%H%M%S)
sed -i "s/<meta name=\"app-version\" content=\"[0-9]*\">/<meta name=\"app-version\" content=\"$v\">/" index.html
echo "$v" > version.txt
# What's new: news.json is the source. Raise its "id" to show it in the app and notify people; leave the id alone for small fixes
python3 - <<'E'
import json,re,subprocess,datetime
from zoneinfo import ZoneInfo
n=json.load(open('news.json',encoding='utf8'))
# "at": when the update notification starts going out (11 am - 9 pm Cairo). Set by itself whenever "id" goes up
old=json.loads(subprocess.run(['git','show','HEAD:news.json'],capture_output=True,text=True).stdout or '{}')
# No update push unless Mahdy asks (1 Jan 2027): news.json keeps the last sent id, and "app" is the in-app list. Next pushed id: 10 or more
# Before that: every update is announced (Mahdy, 31 Dec 2026): raise "id" in news.json, or QUIET=1 when nothing changes for people
import os,sys
if n['id']==old.get('id') and os.environ.get('QUIET')!='1':sys.exit('news.json: write the update and raise "id", or use QUIET=1')
if n['id']!=old.get('id'):
    # "old": the last updates, so whoever missed some sees them together
    if old.get('id'):n['old']=([{'id':old['id'],'ar':old['ar']['items'],'en':old['en']['items']}]+old.get('old',[]))[:3]
    z=ZoneInfo('Africa/Cairo');d=datetime.datetime.now(z)
    if not 11<=d.hour<=(23 if (d.month,d.day)==(12,31) else 20):d=(d+datetime.timedelta(days=d.hour>20)).replace(hour=11,minute=0,second=0,microsecond=0)
    n['at']=int(d.timestamp()*1000);open('news.json','w',encoding='utf8').write(json.dumps(n,ensure_ascii=False,indent=2)+'\n')
h=open('index.html',encoding='utf8').read()
h,k=re.subn(r'const NEWS=.*?;//news',lambda m:'const NEWS='+json.dumps(n.get('app') or n,ensure_ascii=False,separators=(',',':'))+';//news',h);assert k==1 and n['ar']['items'] and n['en']['items']
open('index.html','w',encoding='utf8').write(h)
E
git add -A
git commit -qm "$1"
git push origin HEAD:main
