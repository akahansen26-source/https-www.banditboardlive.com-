import json,glob,os,sys
HERE=os.path.dirname(os.path.abspath(__file__))
src=open(os.path.join(HERE,'src.txt')).read().split('\n')
for lang in sys.argv[1:]:
  d={}
  for f in sorted(glob.glob(os.path.join(HERE,'tr',lang,'*.tsv'))):
    for line in open(f):
      line=line.rstrip('\n')
      if not line.strip(): continue
      n,t=line.split('\t',1)
      k=src[int(n)-1]
      if t and (t!=k or '{0}' in k):
        # placeholder sanity
        import re
        if sorted(re.findall(r'\{\d+\}',k))!=sorted(re.findall(r'\{\d+\}',t)): print('PH',lang,n,k,'|',t); continue
        d[k]=t
  json.dump(d,open(os.path.join(HERE,'..','public','i18n',lang+'.json'),'w'),ensure_ascii=False,separators=(',',':'))
  print(lang,len(d))
