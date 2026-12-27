#!/bin/sh
# Stamp a new version so installed phones refresh themselves, then publish. Usage: ./publish.sh "what changed"
set -e
cd "$(dirname "$0")"
v=$(date -u +%Y%m%d%H%M%S)
sed -i "s/<meta name=\"app-version\" content=\"[0-9]*\">/<meta name=\"app-version\" content=\"$v\">/" index.html
echo "$v" > version.txt
# What's new: news.json is the source. Raise its "id" to show it in the app and notify people; leave the id alone for small fixes
python3 - <<'E'
import json,re
n=json.load(open('news.json',encoding='utf8'));h=open('index.html',encoding='utf8').read()
h,k=re.subn(r'const NEWS=.*?;//news',lambda m:'const NEWS='+json.dumps(n,ensure_ascii=False,separators=(',',':'))+';//news',h);assert k==1 and n['ar']['items'] and n['en']['items']
open('index.html','w',encoding='utf8').write(h)
E
git add -A
git commit -qm "$1"
git push origin HEAD:main
