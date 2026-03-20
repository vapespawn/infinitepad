/**
 * exportCanvas.js
 * Full-canvas export as interactive HTML with Canvas2D rendering.
 *
 * Instead of embedding SVG paths (which break at extreme zoom due to browser
 * renderer limits), we embed raw stroke DATA as JSON and re-render in screen
 * space on every frame — exactly like the app does with react-native-svg.
 *
 * This means perfect curves at ANY zoom level: the Catmull-Rom → Bézier
 * conversion happens in screen pixel coordinates every frame, so there are
 * never any precision or tessellation artifacts.
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { CANVAS_BG } from '../config/theme';

const PADDING  = 80;
const BG_COLOR = CANVAS_BG;

// ─── Bounding box ─────────────────────────────────────────────────────────────

function getContentBounds(strokes, images) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for (const stroke of strokes) {
    for (const pt of stroke.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  for (const img of images) {
    if (img.x < minX) minX = img.x;
    if (img.y < minY) minY = img.y;
    if (img.x + img.width  > maxX) maxX = img.x + img.width;
    if (img.y + img.height > maxY) maxY = img.y + img.height;
  }

  if (!isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

// ─── Serialize strokes to compact JSON ───────────────────────────────────────

function serializeStrokes(strokes) {
  return strokes.map(s => {
    // Pre-compute bounding box for viewport culling in the viewer
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of s.points) {
      if (p.x < x0) x0 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.x > x1) x1 = p.x;
      if (p.y > y1) y1 = p.y;
    }
    return {
      // Compact: [x, y, pressure] per point
      p: s.points.map(p => [p.x, p.y, p.pressure ?? 0.5]),
      c: s.color,
      w: s.baseWidth,
      o: s.opacity,
      t: s.tool,
      d: s.drawingScale || 1, // zoom level when stroke was drawn
      a: s.nibAngle,          // calligraphy nib angle (radians)
      b: [x0, y0, x1, y1],
    };
  });
}

// ─── HTML builder with Canvas2D renderer ─────────────────────────────────────

function buildHTML(strokeData, bounds) {
  const bX = bounds.minX - PADDING;
  const bY = bounds.minY - PADDING;
  const bW = bounds.maxX - bounds.minX + PADDING * 2;
  const bH = bounds.maxY - bounds.minY + PADDING * 2;

  // JSON-encode stroke data (will be embedded in the HTML)
  const json = JSON.stringify(strokeData);

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<title>InfinitePad Export</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:100%;height:100%;overflow:hidden;background:${BG_COLOR};touch-action:none}
  canvas{position:absolute;top:0;left:0}
  #hud{
    position:fixed;bottom:16px;left:50%;transform:translateX(-50%);
    background:rgba(0,0,0,0.6);color:#fff;padding:6px 14px;
    border-radius:20px;font:13px/1 system-ui,sans-serif;
    pointer-events:none;z-index:10;white-space:nowrap;
  }
</style>
</head>
<body>
<canvas id="c"></canvas>
<div id="hud">100%</div>
<script>
(function(){
  var BG='${BG_COLOR}';
  var strokes=${json};
  var canvas=document.getElementById('c');
  var ctx=canvas.getContext('2d');
  var hud=document.getElementById('hud');

  // World bounds
  var WX=${bX},WY=${bY},WW=${bW},WH=${bH};

  // Viewport: screen = world * S + [TX, TY]
  var S=1,TX=0,TY=0,initS=1;
  var sw,sh,dpr;
  var dirty=true;

  function resize(){
    sw=window.innerWidth; sh=window.innerHeight;
    dpr=window.devicePixelRatio||1;
    canvas.width=sw*dpr; canvas.height=sh*dpr;
    canvas.style.width=sw+'px'; canvas.style.height=sh+'px';
    dirty=true;
  }

  function fit(){
    resize();
    S=Math.min(sw/WW,sh/WH)*0.95;
    TX=(sw-WW*S)/2-WX*S;
    TY=(sh-WH*S)/2-WY*S;
    initS=S;
    dirty=true;
  }
  fit();

  // ── Pressure width (matches app's strokePath.js) ──────────────────
  function pressureWidth(pr,bw,tool){
    var p=pr||0.5;
    if(tool==='marker') return bw*(0.9+p*0.2);
    if(tool==='eraser') return bw;
    if(tool==='pencil') return Math.max(1,bw*(0.2+p*0.6));
    if(tool==='calligraphy') return Math.max(0.5,bw*(0.1+p*1.4));
    if(tool==='fineliner') return Math.max(0.5,bw*0.15);
    if(tool==='highlighter') return bw*(2.5+p*0.5);
    if(tool==='airbrush') return bw*(1.2+p*0.8);
    return Math.max(1, bw*(0.3+p*0.9));
  }

  // ── Pressure opacity (matches app's strokePath.js) ─────────────────
  function pressureOpacity(pr,baseO,tool){
    var p=pr||0.5;
    if(tool==='pencil') return baseO*(0.3+p*0.7);
    if(tool==='airbrush') return baseO*(0.15+p*0.85);
    return baseO;
  }

  // ── Per-tool linecap/linejoin ───────────────────────────────────────
  var CAPS={highlighter:'butt'};
  var JOINS={highlighter:'bevel'};
  function getCap(t){return CAPS[t]||'round'}
  function getJoin(t){return JOINS[t]||'round'}

  // ── Calligraphy: quad-stamp rendering (matches strokePath.js) ────
  // Renders many small quads (one per point pair) instead of one big
  // polygon. All quads wound CW → nonzero fill never cancels on overlap.
  function renderCalligraphy(pts,baseW,color,opacity,nibAngle){
    if(pts.length===0) return;
    ctx.globalAlpha=opacity;
    ctx.fillStyle=color;
    if(pts.length===1){
      var px=pts[0][0]*S+TX, py=pts[0][1]*S+TY;
      var r=Math.max(1,baseW*(pts[0][2]||0.5)*0.7);
      ctx.beginPath(); ctx.arc(px,py,r,0,6.2832); ctx.fill();
      return;
    }
    var NIB=nibAngle!=null?nibAngle:Math.PI/4;
    var total=pts.length;
    var nc=Math.cos(NIB), ns=Math.sin(NIB);
    // Convert to screen coords + smoothed half-widths
    var sx=new Array(total),sy=new Array(total),hw=new Array(total);
    for(var i=0;i<total;i++){
      sx[i]=pts[i][0]*S+TX; sy[i]=pts[i][1]*S+TY;
      var p0=pts[Math.max(0,i-1)][2]||0.5;
      var p1=pts[i][2]||0.5;
      var p2=pts[Math.min(total-1,i+1)][2]||0.5;
      hw[i]=baseW*((p0+p1*2+p2)/4)*0.75;
    }
    ctx.beginPath();
    for(var i=0;i<total-1;i++){
      var w1=hw[i],w2=hw[i+1];
      var ax=sx[i]+nc*w1,ay=sy[i]+ns*w1;
      var bx=sx[i]-nc*w1,by=sy[i]-ns*w1;
      var cx=sx[i+1]+nc*w2,cy=sy[i+1]+ns*w2;
      var ex=sx[i+1]-nc*w2,ey=sy[i+1]-ns*w2;
      // Signed area → ensure CW winding
      var area=(ax*cy-cx*ay)+(cx*ey-ex*cy)+(ex*by-bx*ey)+(bx*ay-ax*by);
      if(area>0){
        ctx.moveTo(ax,ay);ctx.lineTo(bx,by);ctx.lineTo(ex,ey);ctx.lineTo(cx,cy);
      } else {
        ctx.moveTo(ax,ay);ctx.lineTo(cx,cy);ctx.lineTo(ex,ey);ctx.lineTo(bx,by);
      }
      ctx.closePath();
    }
    ctx.fill(); // Canvas2D default fill = nonzero winding
  }

  // ── Airbrush: overlapping wide path segments for spray + buildup ──
  function renderAirbrush(pts,baseW,color,baseO){
    var SEG=12, sw=baseW*2.5;
    ctx.strokeStyle=color; ctx.fillStyle=color;
    ctx.lineCap='round'; ctx.lineJoin='round'; ctx.lineWidth=sw;
    for(var si=0;si<pts.length;si+=SEG){
      var start=Math.max(0,si-1);
      var end=Math.min(pts.length,si+SEG);
      var seg=pts.slice(start,end);
      var sumP=0;
      for(var i=0;i<seg.length;i++) sumP+=seg[i][2]||0.5;
      var avgP=sumP/seg.length;
      ctx.globalAlpha=baseO*(0.08+avgP*0.12);
      if(seg.length===1){
        var px=seg[0][0]*S+TX, py=seg[0][1]*S+TY;
        ctx.beginPath(); ctx.arc(px,py,sw/2,0,6.2832); ctx.fill();
      } else if(seg.length<4){
        ctx.beginPath();
        ctx.moveTo(seg[0][0]*S+TX,seg[0][1]*S+TY);
        for(var i=1;i<seg.length;i++) ctx.lineTo(seg[i][0]*S+TX,seg[i][1]*S+TY);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(seg[0][0]*S+TX,seg[0][1]*S+TY);
        for(var i=0;i<seg.length-1;i++){
          var p0=seg[Math.max(0,i-1)],p1=seg[i],p2=seg[i+1],p3=seg[Math.min(seg.length-1,i+2)];
          var p1x=p1[0]*S+TX,p1y=p1[1]*S+TY,p2x=p2[0]*S+TX,p2y=p2[1]*S+TY;
          var p0x=p0[0]*S+TX,p0y=p0[1]*S+TY,p3x=p3[0]*S+TX,p3y=p3[1]*S+TY;
          ctx.bezierCurveTo(p1x+(p2x-p0x)/6,p1y+(p2y-p0y)/6,p2x-(p3x-p1x)/6,p2y-(p3y-p1y)/6,p2x,p2y);
        }
        ctx.stroke();
      }
    }
  }

  // ── Pen (paintbrush): 4-layer smooth filled outlines ─────────────
  // Matches the app's buildPaintbrushPath: smooth Catmull-Rom edges with
  // per-layer waviness + center drift. Very low outer opacity so boundary
  // edges are nearly invisible. Uses ctx.fill() — zoom-proof, no strokeWidth.
  function pbSmooth(edge0,edge1,x){
    var t=Math.max(0,Math.min(1,(x-edge0)/(edge1-edge0)));
    return t*t*(3-2*t);
  }
  function pbTaper(i,total){
    if(total<=2) return 1;
    var t=i/(total-1);
    var fi=pbSmooth(0,0.1,t);
    var fo=pbSmooth(0,0.12,1-t);
    return (0.15+0.85*fi)*(0.15+0.85*fo);
  }
  function renderPBLayer(pts,baseW,widthScale,waveSeed,layerIdx,color,opacity){
    if(pts.length<2) return;
    var total=pts.length;
    var li=layerIdx||0;
    var left=[],right=[];
    for(var i=0;i<total;i++){
      var px=pts[i][0]*S+TX, py=pts[i][1]*S+TY;
      // Smoothed pressure (3-point weighted average)
      var p0=(pts[Math.max(0,i-1)][2]||0.5);
      var p1=(pts[i][2]||0.5);
      var p2=(pts[Math.min(total-1,i+1)][2]||0.5);
      var sp=(p0+p1*2+p2)/4;
      var rawHW=baseW*(0.3+sp*0.9)*widthScale/2;
      var taper=pbTaper(i,total);
      // Edge waviness decorrelated per layer
      var wave=1+Math.sin(i*2.3+li*8.7)*0.12*taper;
      var hw=Math.max(0.3,rawHW*taper*wave);
      // Direction
      var dx,dy;
      if(i===0){dx=(pts[1][0]*S+TX)-px;dy=(pts[1][1]*S+TY)-py;}
      else if(i===total-1){dx=px-(pts[i-1][0]*S+TX);dy=py-(pts[i-1][1]*S+TY);}
      else{dx=(pts[i+1][0]*S+TX)-(pts[i-1][0]*S+TX);dy=(pts[i+1][1]*S+TY)-(pts[i-1][1]*S+TY);}
      var len=Math.sqrt(dx*dx+dy*dy)||1;
      var nx=-dy/len, ny=dx/len;
      // Center drift decorrelated per layer
      var drift=Math.sin(i*1.1+li*5.9)*baseW*0.03*taper;
      var cx=px+nx*drift, cy=py+ny*drift;
      left.push([cx+nx*hw,cy+ny*hw]);
      right.push([cx-nx*hw,cy-ny*hw]);
    }
    ctx.globalAlpha=opacity;
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.moveTo(right[0][0],right[0][1]);
    if(right.length>=4){
      for(var i=0;i<right.length-1;i++){
        var r0=right[Math.max(0,i-1)],r1=right[i],r2=right[i+1],r3=right[Math.min(right.length-1,i+2)];
        ctx.bezierCurveTo(r1[0]+(r2[0]-r0[0])/6,r1[1]+(r2[1]-r0[1])/6,
          r2[0]-(r3[0]-r1[0])/6,r2[1]-(r3[1]-r1[1])/6,r2[0],r2[1]);
      }
    } else { for(var i=1;i<right.length;i++) ctx.lineTo(right[i][0],right[i][1]); }
    var ll=left[left.length-1]; ctx.lineTo(ll[0],ll[1]);
    if(left.length>=4){
      for(var i=left.length-1;i>0;i--){
        var l0=left[Math.min(left.length-1,i+1)],l1=left[i],l2=left[i-1],l3=left[Math.max(0,i-2)];
        ctx.bezierCurveTo(l1[0]+(l2[0]-l0[0])/6,l1[1]+(l2[1]-l0[1])/6,
          l2[0]-(l3[0]-l1[0])/6,l2[1]-(l3[1]-l1[1])/6,l2[0],l2[1]);
      }
    } else { for(var i=left.length-2;i>=0;i--) ctx.lineTo(left[i][0],left[i][1]); }
    ctx.closePath(); ctx.fill();
  }
  function renderPaintbrush(pts,scaledW,color,baseO){
    if(pts.length<2){renderStroke(pts,{t:'pen',c:color,o:baseO},scaledW);return;}
    renderPBLayer(pts,scaledW,1.0,0,0,color,baseO);
  }

  // ── Standard stroked path ─────────────────────────────────────────
  function renderStroke(pts,s,scaledW){
    var sumP=0;
    for(var i=0;i<pts.length;i++) sumP+=pts[i][2];
    var avgP=sumP/pts.length;
    var lw=pressureWidth(avgP,scaledW,s.t);
    var color=s.t==='eraser'?BG:s.c;
    ctx.globalAlpha=pressureOpacity(avgP,s.o,s.t);
    ctx.strokeStyle=color;
    ctx.fillStyle=color;
    ctx.lineWidth=lw;
    ctx.lineCap=getCap(s.t);
    ctx.lineJoin=getJoin(s.t);
    // Pencil grain via dash pattern
    if(s.t==='pencil'){
      ctx.setLineDash([Math.max(1,lw*0.6),Math.max(0.5,lw*0.25)]);
    } else {
      ctx.setLineDash([]);
    }
    if(pts.length===1){
      var px=pts[0][0]*S+TX, py=pts[0][1]*S+TY;
      ctx.beginPath(); ctx.arc(px,py,lw/2,0,6.2832); ctx.fill();
    } else if(pts.length<4){
      ctx.beginPath();
      ctx.moveTo(pts[0][0]*S+TX, pts[0][1]*S+TY);
      for(var i=1;i<pts.length;i++) ctx.lineTo(pts[i][0]*S+TX, pts[i][1]*S+TY);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0][0]*S+TX, pts[0][1]*S+TY);
      for(var i=0;i<pts.length-1;i++){
        var p0=pts[Math.max(0,i-1)],p1=pts[i],p2=pts[i+1],p3=pts[Math.min(pts.length-1,i+2)];
        var p1x=p1[0]*S+TX,p1y=p1[1]*S+TY,p2x=p2[0]*S+TX,p2y=p2[1]*S+TY;
        var p0x=p0[0]*S+TX,p0y=p0[1]*S+TY,p3x=p3[0]*S+TX,p3y=p3[1]*S+TY;
        ctx.bezierCurveTo(p1x+(p2x-p0x)/6,p1y+(p2y-p0y)/6,p2x-(p3x-p1x)/6,p2y-(p3y-p1y)/6,p2x,p2y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // ── Render one frame ──────────────────────────────────────────────
  function render(){
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.fillStyle=BG;
    ctx.fillRect(0,0,sw,sh);

    for(var si=0;si<strokes.length;si++){
      var s=strokes[si];
      var pts=s.p;
      if(pts.length===0) continue;

      // Scale width by zoom ratio so strokes maintain proportions
      var scaledW=s.w*S/(s.d||1);

      // Viewport culling via pre-computed bounding box
      var bb=s.b;
      var sx0=bb[0]*S+TX, sy0=bb[1]*S+TY;
      var sx1=bb[2]*S+TX, sy1=bb[3]*S+TY;
      var margin=Math.min(scaledW*3,200)+40;
      if(sx1<-margin||sy1<-margin||sx0>sw+margin||sy0>sh+margin) continue;

      var color=s.t==='eraser'?BG:s.c;
      var sumP=0;
      for(var i=0;i<pts.length;i++) sumP+=pts[i][2];
      var avgP=sumP/pts.length;
      var opacity=pressureOpacity(avgP,s.o,s.t);

      if(s.t==='calligraphy'){
        renderCalligraphy(pts,scaledW,color,opacity,s.a);
      } else if(s.t==='airbrush'){
        renderAirbrush(pts,scaledW,color,s.o);
      } else if(s.t==='pen'&&pts.length>=2){
        renderPaintbrush(pts,scaledW,color,s.o);
      } else {
        renderStroke(pts,s,scaledW);
      }
    }
    ctx.globalAlpha=1;

    // HUD
    var pct=S/initS*100;
    var label;
    if(pct>=1e9)       label=(pct/1e9).toFixed(1)+'B%';
    else if(pct>=1e6)  label=(pct/1e6).toFixed(1)+'M%';
    else if(pct>=1e4)  label=(pct/1e3).toFixed(1)+'k%';
    else if(pct>=10)   label=Math.round(pct)+'%';
    else               label=pct.toFixed(1)+'%';
    hud.textContent=label;
  }

  // ── Render loop (only when dirty) ─────────────────────────────────
  function loop(){
    if(dirty){dirty=false;render();}
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window.addEventListener('resize',function(){resize();dirty=true;});

  // ── Touch: pinch zoom + drag ──────────────────────────────────────
  var isDrag=false,lx,ly;
  var sDist,sMidX,sMidY,sS,sTX,sTY;

  function tdist(a,b){var dx=a.clientX-b.clientX,dy=a.clientY-b.clientY;return Math.sqrt(dx*dx+dy*dy)}

  document.addEventListener('touchstart',function(e){
    e.preventDefault();
    if(e.touches.length>=2){
      isDrag=false;
      sDist=tdist(e.touches[0],e.touches[1]);
      sMidX=(e.touches[0].clientX+e.touches[1].clientX)/2;
      sMidY=(e.touches[0].clientY+e.touches[1].clientY)/2;
      sS=S;sTX=TX;sTY=TY;
    }else if(e.touches.length===1){
      isDrag=true;lx=e.touches[0].clientX;ly=e.touches[0].clientY;
    }
  },{passive:false});

  document.addEventListener('touchmove',function(e){
    e.preventDefault();
    if(e.touches.length>=2){
      isDrag=false;
      var d=tdist(e.touches[0],e.touches[1]);
      var mx=(e.touches[0].clientX+e.touches[1].clientX)/2;
      var my=(e.touches[0].clientY+e.touches[1].clientY)/2;
      var newS=sS*(d/sDist);
      var wx=(sMidX-sTX)/sS;
      var wy=(sMidY-sTY)/sS;
      TX=mx-wx*newS;TY=my-wy*newS;S=newS;
      dirty=true;
    }else if(e.touches.length===1&&isDrag){
      var cx=e.touches[0].clientX,cy=e.touches[0].clientY;
      TX+=cx-lx;TY+=cy-ly;lx=cx;ly=cy;
      dirty=true;
    }
  },{passive:false});

  document.addEventListener('touchend',function(e){
    if(e.touches.length===0)isDrag=false;
    if(e.touches.length===1){isDrag=true;lx=e.touches[0].clientX;ly=e.touches[0].clientY;}
  });

  // ── Mouse wheel zoom (desktop) ────────────────────────────────────
  document.addEventListener('wheel',function(e){
    e.preventDefault();
    var factor=e.deltaY>0?0.9:1.1;
    var newS=S*factor;
    var wx=(e.clientX-TX)/S;var wy=(e.clientY-TY)/S;
    TX=e.clientX-wx*newS;TY=e.clientY-wy*newS;S=newS;
    dirty=true;
  },{passive:false});

  // ── Mouse drag (desktop) ──────────────────────────────────────────
  var md=false,mmx,mmy;
  document.addEventListener('mousedown',function(e){md=true;mmx=e.clientX;mmy=e.clientY});
  document.addEventListener('mousemove',function(e){
    if(!md)return;
    TX+=e.clientX-mmx;TY+=e.clientY-mmy;mmx=e.clientX;mmy=e.clientY;
    dirty=true;
  });
  document.addEventListener('mouseup',function(){md=false});
})();
</script>
</body>
</html>`;
}

// ─── Public: export as interactive HTML (Canvas2D, infinite zoom) ────────────

export async function exportSVG(strokes, images) {
  if (strokes.length === 0 && images.length === 0) {
    throw new Error('Canvas is empty — nothing to export.');
  }

  const bounds = getContentBounds(strokes, images);
  if (!bounds) throw new Error('Canvas is empty.');

  const strokeData = serializeStrokes(strokes);
  const html = buildHTML(strokeData, bounds);

  const fileName = `infinitepad_${Date.now()}.html`;
  const filePath = FileSystem.cacheDirectory + fileName;
  await FileSystem.writeAsStringAsync(filePath, html);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) throw new Error('Sharing not available on this device.');

  await Sharing.shareAsync(filePath, {
    mimeType: 'text/html',
    dialogTitle: 'Export canvas (interactive — open in browser)',
  });
}
