# Build the Claude-preview copy of Cloud Garden from /tmp/sproutgarden/src into /home/user/sgpub
import os, shutil, json, base64, re, sys
SRC='/tmp/sproutgarden/src'; OUT='/home/user/sgpub'
meta=None
if os.path.exists(OUT+'/index.html'):
    m=re.search(r'<meta name="claude:search"[^>]*>', open(OUT+'/index.html').read()); meta=m.group(0) if m else None
shutil.rmtree(OUT, ignore_errors=True); shutil.copytree(SRC, OUT)
PART=900_000
def convert(gltf_path, out_name):
    d=os.path.dirname(gltf_path); j=json.load(open(gltf_path)); parts_all=[]
    for i,b in enumerate(j['buffers']):
        raw=open(os.path.join(d,b['uri']),'rb').read(); os.remove(os.path.join(d,b['uri']))
        stem=os.path.splitext(out_name)[0]; names=[]
        for k in range(0,len(raw),PART):
            nm=f'{stem}.b{i}p{k//PART}.txt'; open(os.path.join(d,nm),'w').write(base64.b64encode(raw[k:k+PART]).decode()); names.append(nm)
        parts_all.append(names); b['uri']='parts:'+stem
    j.setdefault('extras',{})['cgParts']=parts_all
    os.remove(gltf_path); json.dump(j,open(os.path.join(d,out_name),'w'),separators=(',',':'))
convert(OUT+'/floating_island.gltf','floating_island.json')
convert(OUT+'/floating_island_lite.gltf','floating_island_lite.json')
convert(OUT+'/floating_island_l2.gltf','floating_island_l2.json')
convert(OUT+'/floating_island_l2_lite.gltf','floating_island_l2_lite.json')
convert(OUT+'/floating_island_l3.gltf','floating_island_l3.json')
convert(OUT+'/floating_island_l3_lite.gltf','floating_island_l3_lite.json')
convert(OUT+'/creature/creature.gltf','creature.json')
for f in ['app.js','creature/creature.js']:
    p=OUT+'/'+f; s=open(p).read(); assert 'creature.gltf' in s, f; open(p,'w').write(s.replace('creature.gltf','creature.json'))
h=open(OUT+'/index.html').read()
h=h.replace("full: './floating_island.gltf', lite: './floating_island_lite.gltf'","full: './floating_island.json', lite: './floating_island_lite.json'")
h=h.replace("full: './floating_island_l2.gltf', lite: './floating_island_l2_lite.gltf'","full: './floating_island_l2.json', lite: './floating_island_l2_lite.json'")
h=h.replace("full: './floating_island_l3.gltf', lite: './floating_island_l3_lite.gltf'","full: './floating_island_l3.json', lite: './floating_island_l3_lite.json'")
assert "floating_island.json" in h and "floating_island_l2.json" in h and "floating_island_l3.json" in h
if 'artifact-thumbnail' not in h: h=h.replace('<title>', '<link rel="artifact-thumbnail" href="thumb.png">\n<title>',1)
if meta and 'claude:search' not in h: h=h.replace('<title>', meta+'\n<title>',1)
open(OUT+'/index.html','w').write(h)
shutil.copy('/mnt/project-files/cloud-garden/thumb.png', OUT+'/thumb.png')
os.rename(OUT+'/vendor/cannon-es/LICENSE', OUT+'/vendor/cannon-es/LICENSE.txt')
bad=[os.path.join(r,f) for r,_,fs in os.walk(OUT) for f in fs if f.endswith(('.gltf','.bin','.glb'))]
print('bad', bad); print(sum(os.path.getsize(os.path.join(r,f)) for r,_,fs in os.walk(OUT) for f in fs)//1000,'KB')
