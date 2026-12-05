import json,re,sys
r=json.load(open('strings.json'))
EN=set("the a an is are was were not with without failed error errors session request blocked threw allow sign signed cookie token user users header headers missing invalid only must should cannot can't don't does undefined null true false function return returns this that it in on of for from by and or be been has have set get use used using new please try again auth http https api json response url id key value preview iframe popup pop-ups window origin".split())
DA=re.compile(r"[æøåÆØÅ]|\b(og|at|er|den|det|en|et|til|af|på|med|ikke|der|som|kan|du|vi|har|skal|eller|fra|ved|når|så|hvis|ny|nye|alle|vis|gem|slet|spiller|spillere|kamp|kampe|hold|tavle|tavlen|bord|regler|vælg|tilføj|fjern|ingen|mål|runde|sæt|sejr|tab|uafgjort|tid|point|start|slut|pause|stilling|turnering|resultat|resultater|indstillinger|navn|klub|side|sider|billede|logo|sponsor|over|under|ud|op|ind|hent|henter|åbn|luk|ret|tilbage|næste|forrige|fortryd|annullér|annuller|bekræft|godkend|afvis|live|offentlig|privat|konto|log|kode|adgangskode|mail|telefon|adresse|by|postnr|land|dato|hvem|hvad|hvor|hvorfor|hvordan|mere|mindre|før|efter|om|ja|nej|alle|eget|egen|egne|antal|først|sidste|bedst|vinder|vinderen|taber|straf|kort|gult|rødt|frispark|hjørne|skud|pile|kugle|kugler|stød|skæve|kegle|bande|sæt|parti|frame|game|leg|legs|set|sets|match|kampen|holdet|spilleren)\b",re.I)
keep=[]
for x in r:
  k=x['k']; f=x['f']
  if all(re.search(r'lib/auth/|multiplayer|__grok|preview-host|isolation|gate-|popup|lib/db|env-guard|blob.server|cache.server',p) for p in f): continue
  if re.fullmatch(r"[a-z0-9]+",k) and not re.search(r"[æøå]",k): continue
  if re.fullmatch(r"[A-Z]{2,6}",k): continue  # FIFA, NBA etc
  words=re.findall(r"[A-Za-zæøåÆØÅ]+",k.lower())
  en=sum(w in EN for w in words); 
  if not DA.search(k) and en>=1 and len(words)>1: continue
  if not re.search(r"[A-Za-zæøåÆØÅ]{2}",k): continue
  keep.append(x)
json.dump(keep,open('strings2.json','w'),ensure_ascii=False,indent=1)
print(len(keep), sum(len(x['k']) for x in keep))
