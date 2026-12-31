import json,sys
D=sys.argv[1]=='2'; N=319 if D else 160; M=2 if D else 1
import base64
A='/home/user/masar-fitness/apps/web/src/assets/'; s=open('page.html',encoding='utf8').read(); l=open(A+'brand/logo-lockup.svg').read()
s=s.replace('@@RIYAL@@',base64.b64encode(open(A+'fonts/riyal-sign.woff2','rb').read()).decode()).replace('@@LOGO@@',l.replace('<svg','<svg role="img" aria-label="مسار الأبطال"',1)).replace('@@LOGOC@@',l.replace('no-arabic-line','nal2').replace('<svg','<svg class="l" aria-hidden="true"',1))
s=s.replace('@@CORNERS@@',open('corners.json' if D else 'corners160.json').read()).replace('@@CAMS@@',json.dumps(json.load(open('cams.json'))[::1 if D else 2],separators=(',',':'))).replace('@@N@@',str(N)).replace('@@M@@',str(M)).replace('@@LEN@@','820').replace('@@PACKS@@',open('packs%s.txt'%sys.argv[1]).read())
open('site2/index.html','w',encoding='utf8').write(s)
