import argparse,hashlib,importlib.util,json,os
from pathlib import Path
os.environ['OPENBLAS_NUM_THREADS']='1';os.environ['OMP_NUM_THREADS']='1';os.environ['MKL_NUM_THREADS']='1'
from PIL import Image,ImageDraw,ImageFilter,ImageChops
spec=importlib.util.spec_from_file_location('mod_renderer','D:/qq-bot/temp/auto-localize-mod-card.py')
renderer=importlib.util.module_from_spec(spec);spec.loader.exec_module(renderer)

def is_requiem_mod(entry):
 categories=entry.get('subject',{}).get('categoryRefs',[])
 rarity=str(entry.get('rarity') or '').strip().lower()
 unique_name=str(entry.get('officialUniqueName') or '').lower()
 return 'requiemmod' in categories or rarity=='requiem' or unique_name.startswith('/lotus/upgrades/mods/immortal/')

def artwork_halo_style(entry,color):
 categories=entry.get('subject',{}).get('categoryRefs',[])
 rarity=str(entry.get('rarity') or '').strip().lower()
 unique_name=str(entry.get('officialUniqueName') or '').lower()
 if is_requiem_mod(entry):
  return 'requiem',(190,34,52)
 # Amalgam cards have their own rose frame glow even when their rarity is Rare.
 if 'amalgammod' in categories or unique_name.startswith('/lotus/upgrades/mods/dualsource/'):
  return 'amalgam',(225,156,160)
 if 'primemod' in categories or rarity=='legendary':return 'prime',(110,228,245)
 if rarity=='common':return 'bronze',(230,130,85)
 if rarity=='uncommon':return 'silver',(48,112,240)
 if rarity=='rare':return 'gold',(244,198,59)
 # Older maintained documents can omit rarity. The original card's title ink
 # still distinguishes copper (red), silver (neutral) and gold (yellow).
 r,g,b=color[:3]
 if max(r,g,b)-min(r,g,b)<=18:return 'silver',(48,112,240)
 if r-g>35 and r-b>45:return 'bronze',(230,130,85)
 return 'gold',(244,198,59)

def compose_requiem_rune_artwork(art,size,top_color,bottom_color,glow_color,art_top,panel_end):
 w,h=size
 bg=Image.new('RGBA',(w,h),(0,0,0,0))
 rgba=art.convert('RGBA')
 arr=renderer.np.array(rgba)
 # Official ImmortalRune exports are white strokes on black or transparent backgrounds.
 lum=arr[:,:,:3].max(axis=2)
 glyph_alpha=((lum.astype('float32')/255.0)*(arr[:,:,3].astype('float32')/255.0)*255.0).clip(0,255).astype('uint8')
 mask_img=Image.fromarray(glyph_alpha,'L')
 bbox=mask_img.getbbox()
 if bbox:
  mask_img=mask_img.crop(bbox)
 max_gw=round(w*0.58)
 max_gh=round(h*0.72)
 scale=min(max_gw/max(1,mask_img.width),max_gh/max(1,mask_img.height))
 gw=max(1,round(mask_img.width*scale))
 gh=max(1,round(mask_img.height*scale))
 mask_resized=mask_img.resize((gw,gh),Image.Resampling.LANCZOS)
 full_mask=Image.new('L',(w,h),0)
 gx=(w-gw)//2
 gy=(h-gh)//2
 full_mask.paste(mask_resized,(gx,gy))
 # Rich crimson outer glow matching official Requiem cards.
 wide_glow=full_mask.filter(ImageFilter.GaussianBlur(9))
 wide_arr=(renderer.np.array(wide_glow).astype('float32')*1.55).clip(0,255).astype('uint8')
 wide_glow=Image.fromarray(wide_arr,'L')
 inner_glow=full_mask.filter(ImageFilter.GaussianBlur(3))
 inner_arr=(renderer.np.array(inner_glow).astype('float32')*1.8).clip(0,255).astype('uint8')
 inner_glow=Image.fromarray(inner_arr,'L')
 bg.alpha_composite(Image.composite(Image.new('RGBA',(w,h),(195,22,42,255)),Image.new('RGBA',(w,h),(0,0,0,0)),wide_glow))
 bg.alpha_composite(Image.composite(Image.new('RGBA',(w,h),(245,52,68,255)),Image.new('RGBA',(w,h),(0,0,0,0)),inner_glow))
 bg.alpha_composite(Image.composite(Image.new('RGBA',(w,h),(255,246,232,255)),Image.new('RGBA',(w,h),(0,0,0,0)),full_mask))
 return bg

def build_requiem_obsidian_base(original,w,h,slot_top,slot_height,top_color,bottom_color):
 # Start from original Requiem obsidian stone card stretched gently to target height,
 # then softly blend a dark obsidian stone veil over the central text/art area so
 # the authentic cracked marble border & top/bottom edges remain completely seamless.
 base=original.resize((w,h),Image.Resampling.LANCZOS)
 base_arr=renderer.np.array(base).astype('float32')
 # Suppress original red/cream pixels in central area by taking low-frequency dark stone luminance.
 gray=(base_arr[:,:,0]*0.3+base_arr[:,:,1]*0.5+base_arr[:,:,2]*0.2)
 # Build smooth interior mask (0 on outer frame borders, 1 inside the stone face).
 yy,xx=renderer.np.mgrid[:h,:w]
 mx=renderer.np.clip((renderer.np.minimum(xx,w-1-xx)-10)/14.0,0.0,1.0)
 my_top=renderer.np.clip((yy-24)/18.0,0.0,1.0)
 my_bot=renderer.np.clip(((slot_top+slot_height)-yy)/14.0,0.0,1.0)
 interior=mx*my_top*my_bot
 # Dark obsidian gradient modulated with subtle stone grain derived from clean stone luminance.
 t=renderer.np.clip((yy-18)/max(1,slot_top+slot_height-18),0.0,1.0)
 grad_r=top_color[0]*(1-t)+bottom_color[0]*t
 grad_g=top_color[1]*(1-t)+bottom_color[1]*t
 grad_b=top_color[2]*(1-t)+bottom_color[2]*t
 # Subtle deterministic marbled variation without importing old text shapes.
 wave=(renderer.np.sin(xx*0.07+yy*0.035)*3.0+renderer.np.cos(xx*0.13-yy*0.09)*2.2)
 stone_r=renderer.np.clip(grad_r+wave,8,65)
 stone_g=renderer.np.clip(grad_g+wave,9,67)
 stone_b=renderer.np.clip(grad_b+wave*1.05,10,70)
 out_arr=base_arr.copy()
 out_arr[:,:,0]=base_arr[:,:,0]*(1-interior)+stone_r*interior
 out_arr[:,:,1]=base_arr[:,:,1]*(1-interior)+stone_g*interior
 out_arr[:,:,2]=base_arr[:,:,2]*(1-interior)+stone_b*interior
 return Image.fromarray(out_arr.clip(0,255).astype('uint8'),'RGBA')

def render(meta):
 entry=meta['entry'];w=250;left=12;right=238;width=right-left
 original=Image.open(meta['source']).convert('RGBA')
 original=original.resize((w,round(original.height*w/original.width)),Image.Resampling.LANCZOS)
 arr=renderer.np.array(original);layout=renderer.detect_layout(arr);slot=renderer.detect_type_slot(arr,layout['typeGroup'])
 raw_colors=layout['lineColors'][:layout['titleCount']]
 neutral=[c for c in raw_colors if max(c[:3])-min(c[:3])<=18]
 color=tuple(max(neutral or raw_colors,key=lambda c:sum(c[:3]))[:3])+(255,)
 requiem=is_requiem_mod(entry)
 silver=(not requiem) and (max(color[:3])-min(color[:3])<=18)
 if requiem:
  top_color,bottom_color=((40,42,45),(16,17,19))
 else:
  top_color,bottom_color=((38,43,45),(22,26,28)) if silver else ((80,65,44),(51,40,25))
 categories=entry.get('subject',{}).get('categoryRefs',[])
 label=meta.get('cardFaceLabel') or renderer.resolve_card_face_label(entry.get('officialUniqueName',''),categories)
 if label=='WARFRAME':label='战甲'
 if 'setmod' in categories and not label.startswith('组合：'):label='组合：'+label
 label=label or 'Mod'
 title_size=24;body_size=20;gap=4
 titles=renderer.wrap(entry['subject']['displayName'],width-8,title_size,color)
 title_images=[renderer.text_image(t,title_size,color) for t in titles]
 primary=renderer.effect_lines(entry);bonus=renderer.set_bonus_lines(entry)
 rich=renderer.compile_face_icon_lines(primary+bonus);primary=rich[:len(primary)];bonus=rich[len(primary):]
 body_lines=[x for effect in primary for x in renderer.wrap(effect,width-10,body_size,color)]
 bonus_lines=[x for effect in bonus for x in renderer.wrap(effect,width-10,body_size,color)]
 art=Image.open(meta['art']).convert('RGBA');art_native_size=list(art.size)
 art=art.resize((width,round(art.height*width/art.width)),Image.Resampling.LANCZOS)
 # Find the original horizontal top border. Raised emblems must not cause the
 # square artwork to start above the actual frame and spill into its corners.
 gray=renderer.cv2.cvtColor(arr[:min(75,arr.shape[0]),:,:3],renderer.cv2.COLOR_RGB2GRAY)
 horizontal=renderer.cv2.morphologyEx((gray>=105).astype('uint8'),renderer.cv2.MORPH_OPEN,renderer.np.ones((1,25),'uint8'))
 top_rows=[row for row in range(6,min(60,len(horizontal))) if int(horizontal[row,8:w-8].sum())>=round(w*.48)]
 art_top=(top_rows[0]+3) if top_rows else 18
 art_bottom=art_top+art.height;body_top=art_bottom-2
 title_h=sum(im.height for im in title_images)+2*max(0,len(title_images)-1)
 bar=renderer.detect_set_bar(arr,layout,slot) if bonus else None
 label_lines=renderer.wrap(label,206,17,color)
 label_images=[renderer.text_image(t,17,color,bold=True) for t in label_lines]
 slot_height=max(23,sum(im.height for im in label_images)+4)
 bottom=original.crop((0,slot[3]+1,w,original.height))
 # Keep the artwork aspect ratio and uniform fonts. Only the face copy is
 # shortened; the surrounding description continues to use the full entry.
 max_height=original.height
 original_line_count=len(body_lines)+len(bonus_lines)
 truncated=False
 def line_images(lines,ellipsis=False):
  result=[]
  for index,line in enumerate(lines):
   if ellipsis and index==len(lines)-1:
    line=line.rstrip().rstrip('.…')
    while line and renderer.text_image(line+'...',body_size,color,light=True).width>width-10:line=line[:-1].rstrip()
    line+='...'
   result.append(renderer.text_image(line,body_size,color,light=True))
  return result
 # Expanded artwork uses only spare space. Long descriptions return to the
 # source card's illustration boundary before their trailing lines are omitted.
 full_body=line_images(body_lines);full_bonus=line_images(bonus_lines)
 full_text_height=sum(im.height for im in full_body+full_bonus)+gap*(max(0,len(full_body)-1)+max(0,len(full_bonus)-1))
 if bar and full_bonus:full_text_height+=bar['image'].height+gap*2
 source_body_top=layout['lineBoxes'][0][1]
 minimum_art_height=max(7,min(art.height,source_body_top-art_top+2))
 available_art_height=max_height-art_top+2-title_h-5-full_text_height-10-slot_height-bottom.height
 art_height=max(minimum_art_height,min(art.height,available_art_height))
 if art.height>art_height:
  crop_top=(art.height-art_height)//2
  art=art.crop((0,crop_top,width,crop_top+art_height))
  art_bottom=art_top+art.height;body_top=art_bottom-2
 while True:
  body_images=line_images(body_lines,truncated and not bonus_lines)
  bonus_images=line_images(bonus_lines,truncated)
  visible_bar=bar if bonus_images else None
  body_h=sum(im.height for im in body_images)+gap*max(0,len(body_images)-1)
  bar_h=(visible_bar['image'].height+gap*2) if visible_bar else 0
  bonus_h=sum(im.height for im in bonus_images)+gap*max(0,len(bonus_images)-1)
  text_h=title_h+5+body_h+bar_h+bonus_h
  slot_top=body_top+text_h+10
  h=slot_top+slot_height+bottom.height
  if h<=max_height:break
  if bonus_lines:bonus_lines.pop()
  elif len(body_lines)>1:body_lines.pop()
  else:raise RuntimeError(f'插画、标题与类型槽无法容纳于常规卡片尺寸: {h}>{max_height}, body_top={body_top}, title={title_h}, footer={bottom.height}, slot={slot}')
  truncated=True
 bar=visible_bar
 # Independent exports omit the frame's peripheral light. All normal rarities
 # and Prime use the same edge mask with the appropriate frame palette.
 halo_style,halo_color=artwork_halo_style(entry,color)
 edge_width=14.0
 if requiem:
  art=compose_requiem_rune_artwork(Image.open(meta['art']),art.size,top_color,bottom_color,halo_color,art_top,slot_top+slot_height)
 else:
  yy,xx=renderer.np.mgrid[:art.height,:art.width]
  side=renderer.np.minimum(xx,art.width-1-xx)
  top=yy;lower=art.height-1-yy
  halo=1-(1-.46*renderer.np.exp(-side/edge_width))*(1-.52*renderer.np.exp(-top/edge_width))*(1-.35*renderer.np.exp(-lower/edge_width))
  edge_mask=Image.fromarray(renderer.np.round(255*halo).astype('uint8'))
  lit=ImageChops.screen(art,Image.new('RGBA',art.size,halo_color+(255,)))
  art=Image.composite(lit,art,edge_mask)
 canvas=Image.new('RGBA',(w,h),(0,0,0,0));draw=ImageDraw.Draw(canvas)
 if requiem:
  canvas=build_requiem_obsidian_base(original,w,h,slot_top,slot_height,top_color,bottom_color)
  draw=ImageDraw.Draw(canvas)
  canvas.alpha_composite(art,(left,art_top))
  transition_h=7
 else:
  for x1,x2 in [(0,left),(right,w)]:
   strip=original.crop((x1,30,x2,slot[1])).resize((x2-x1,slot_top+slot_height-30),Image.Resampling.LANCZOS)
   canvas.alpha_composite(strip,(x1,30))
  def panel_color(y):
   t=max(0,min(1,(y-18)/max(1,slot_top+slot_height-18)))
   return tuple(round(a*(1-t)+b*t) for a,b in zip(top_color,bottom_color))+(255,)
  for y in range(18,slot_top+slot_height):draw.line((left,y,right-1,y),fill=panel_color(y))
  canvas.alpha_composite(art,(left,art_top))
  transition_h=7;band_top=art_bottom-transition_h
  background=Image.new('RGBA',(width,transition_h));bd=ImageDraw.Draw(background)
  mask=Image.new('L',(width,transition_h));md=ImageDraw.Draw(mask)
  for row in range(transition_h):
   bd.line((0,row,width,row),fill=panel_color(band_top+row));progress=row/(transition_h-1)
   md.line((0,row,width,row),fill=round(255*progress*progress*(3-2*progress)))
  crop=(0,art.height-transition_h,width,art.height)
  softened=Image.composite(art.filter(ImageFilter.GaussianBlur(1)).crop(crop),art.crop(crop),mask)
  canvas.alpha_composite(Image.composite(background,softened,mask),(left,band_top))
  canvas.alpha_composite(original.crop((0,0,w,art_top)),(0,0))
  for x1,x2 in [(0,left),(right,w)]:canvas.alpha_composite(original.crop((x1,art_top,x2,50)),(x1,art_top))
  # Preserve raised top emblems (set/Prime frames) as foreground ornaments.
  # Select connected neutral metal seeded at the upper edge, never the art band.
  emblem_h=min(60,round(original.height*.15));ex1=round(w*.28);ex2=round(w*.72)
  emblem_arr=arr[:emblem_h,ex1:ex2].copy();rgb=emblem_arr[:,:,:3]
  metal=((rgb.max(axis=2)-rgb.min(axis=2)<=40)&(rgb.mean(axis=2)>=65)&(emblem_arr[:,:,3]>0)).astype('uint8')
  count,components=renderer.cv2.connectedComponents(metal)
  seeds=set(renderer.np.unique(components[:min(art_top+2,emblem_h)]).tolist())-{0}
  ornament=renderer.np.isin(components,list(seeds)).astype('uint8')
  ornament=renderer.cv2.dilate(ornament,renderer.np.ones((3,3),'uint8'))
  emblem_arr[:,:,3]=emblem_arr[:,:,3]*ornament
  if silver:canvas.alpha_composite(Image.fromarray(emblem_arr),(ex1,0))
  badge_box=(round(w*.79),round(original.height*.035),round(w*.968),round(original.height*.115))
  canvas.alpha_composite(original.crop(badge_box),(badge_box[0],badge_box[1]))
 y=body_top
 for im in title_images:canvas.alpha_composite(im,((w-im.width)//2,y));y+=im.height+2
 y+=3
 for index,im in enumerate(body_images):
  canvas.alpha_composite(im,((w-im.width)//2,y));y+=im.height+(gap if index<len(body_images)-1 else 0)
 if bar:
  y+=gap;canvas.alpha_composite(bar['image'],((w-bar['image'].width)//2,y));y+=bar['image'].height+gap
 for index,im in enumerate(bonus_images):
  canvas.alpha_composite(im,((w-im.width)//2,y));y+=im.height+(gap if index<len(bonus_images)-1 else 0)
 canvas.alpha_composite(bottom,(0,slot_top+slot_height))
 draw=ImageDraw.Draw(canvas);middle=slot_top+(slot_height-1)/2
 slot_fill=(14,15,17,255) if requiem else ((20,20,20,255) if silver else (20,18,13,255))
 slot_outline=(138,132,124,255) if requiem else color
 draw.polygon([(25,slot_top+2),(225,slot_top+2),(237,round(middle)),(225,slot_top+slot_height-3),(25,slot_top+slot_height-3),(13,round(middle))],fill=slot_fill,outline=slot_outline,width=1)
 label_y=slot_top+(slot_height-sum(im.height for im in label_images))/2
 for im in label_images:
  gx1,gy1,gx2,gy2=renderer.image_glyph_box(im)
  canvas.alpha_composite(im,(round((w-gx1-gx2)/2),round(label_y)));label_y+=im.height
 Path(meta['output']).parent.mkdir(parents=True,exist_ok=True)
 canvas.save(meta['output'])
 report={'method':'independent-mod-artwork-v1','bodyFontNativePx':body_size,'titleFontNativePx':title_size,'artworkSha256':hashlib.sha256(Path(meta['art']).read_bytes()).hexdigest(),'sourceSha256':hashlib.sha256(Path(meta['source']).read_bytes()).hexdigest(),'cardNativeSize':list(canvas.size),'maxCardNativeHeight':max_height,'originalDescriptionLineCount':original_line_count,'visibleDescriptionLineCount':len(body_images)+len(bonus_images),'artworkNativeSize':art_native_size,'artworkDisplaySize':list(art.size),'transitionHeight':transition_h,'descriptionTruncated':truncated,'typeLabel':label,'title':entry['subject']['displayName'],'effects':primary,'setBonus':bonus,'gapBeforeTypePx':slot_top-y}
 if report['gapBeforeTypePx']<4 or report['gapBeforeTypePx']>12:raise RuntimeError('正文与类型槽间距异常')
 report['artworkHalo']={'style':halo_style,'color':list(halo_color),'widthNativePx':edge_width}
 Path(meta['report']).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--input',required=True);args=parser.parse_args()
 render(json.loads(Path(args.input).read_text(encoding='utf-8')))
