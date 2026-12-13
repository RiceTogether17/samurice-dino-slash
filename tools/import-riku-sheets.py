from pathlib import Path
import json, math, sys
from PIL import Image
media=Path(sys.argv[1]); out=Path(sys.argv[2]); files=json.loads(media.read_text())
def prep(path):
 return Image.open(path).convert('RGBA')
def export(frame, name, mode):
 a=frame.getchannel('A')
 box=a.point(lambda x:255 if x>45 else 0).getbbox()
 if not box: raise ValueError(name+' is blank')
 if any([box[0]<=2,box[1]<=2,box[2]>=frame.width-2,box[3]>=frame.height-2]) and mode in ('actor','strike'):
  print('art touched a crop edge',name,frame.size,box)
 frame=frame.crop(box)
 if mode=='actor':
  dims=(427,640); maxW=408; maxH=370; y=552
 elif mode=='strike':
  dims=(560,319); maxW=540; maxH=240; y=307
 elif mode=='card':
  dims=(256,256); maxW=232; maxH=232; y=0
 else:
  dims=(640,640) if mode=='title' else (320,320); maxW=dims[0]-24;maxH=dims[1]-24;y=0
 if name.endswith('riku-land') or name.endswith('riku-land-left'):maxH=337
 scale=min(maxW/frame.width,maxH/frame.height)
 frame=frame.resize((round(frame.width*scale),round(frame.height*scale)),Image.Resampling.LANCZOS)
 block=Image.new('RGBA',dims)
 block.paste(frame,((dims[0]-frame.width)//2, y-frame.height if y else (dims[1]-frame.height)//2))
 p=out/(name+'.webp');p.parent.mkdir(exist_ok=True,parents=True)
 block.save(p,'WEBP',quality=86,method=4)
def split(key, cols, rows, names, mode):
 im=prep(files[key]);W,H=im.size
 for i,name in enumerate(names):
  if not name: continue
  col,row=i%cols,i//cols
  frame=im.crop((round(col*W/cols),round(row*H/rows),round((col+1)*W/cols),round((row+1)*H/rows)))
  export(frame,name,mode)

if sys.argv[3]=='core':
 for direction in ['right','left']:
  suffix='-left' if direction=='left' else ''
  path=lambda s:'assets/sprites/riku-'+s+suffix
  split('walk-'+direction,3,2,[path(x) for x in ['idle','walk-1','walk-2','walk-3','walk-4','run']],'actor')
  split('action-'+direction,3,2,[path(x) if x else None for x in ['jump-1','fall','land','hurt',None,'windup']],'actor')
 im=prep(files['action-right']); W,H=im.size
 export(im.crop((round(W/3),round(H/2),round(2*W/3),H)),'assets/sprites/riku-victory','title')
 export(prep(files['title']),'assets/sprites/riku-title','title')
 split('flyer',2,1,['assets/dash/dash-riku-ptero-1','assets/dash/dash-riku-ptero-2'],'flyer')
 split('cards2',3,1,['assets/words/'+x for x in ['bit','fix','him']],'card')
elif sys.argv[3]=='finish':
 split('strikeclean' if files.get('strikeclean') else 'strike',2,2,['assets/sprites/riku-'+x for x in ['strike','recover','strike-left','recover-left']],'strike')
 if files.get('cards1plain'):
  split('cards1plain',3,2,['assets/words/'+x for x in ['hop','dig','run','sit','win','wet']],'card')
