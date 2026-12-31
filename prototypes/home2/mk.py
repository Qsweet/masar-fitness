import base64
A='/home/user/masar-fitness/apps/web/src/assets/'; s=open('page.html',encoding='utf8').read(); l=open(A+'brand/logo-lockup.svg').read()
s=s.replace('@@RIYAL@@',base64.b64encode(open(A+'fonts/riyal-sign.woff2','rb').read()).decode()).replace('@@LOGO@@',l.replace('<svg','<svg role="img" aria-label="مسار الأبطال"',1))
open('site/index.html','w',encoding='utf8').write(s)
