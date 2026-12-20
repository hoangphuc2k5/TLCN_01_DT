const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

// Both views use the same models and relationships. Only the displayed fields differ.
export function buildScene(models, sourceRelations, groups, { compact = false } = {}) {
  const tableW = compact ? 330 : 540, headerH = 54, rowH = compact ? 26 : 21;
  const innerGap = compact ? 42 : 64, pad = 30, outerGap = 100;
  const panelW = 2*tableW + innerGap + 2*pad;
  const totalW = panelW*3 + outerGap*2 + 80;
  const positions = new Map(), domains = [];
  // Hubs in the middle; learning next to academics; finance above resources.
  const columnGroups = [[2,3],[0,4],[5,6,1]];
  const primaryNames = new Set(['_id','name','title','code','status','schoolId','classId','studentId','examId','homeworkId','subjectId','invoiceId','bookId','academicYearId']);
  for (let column=0; column<columnGroups.length; column++) {
    let top = 155;
    for (const group of columnGroups[column]) {
      const x = 40 + column*(panelW+outerGap);
      const items = models.filter(m=>m.group===group).map(m=>{
        let shown = m.fields;
        if (compact) {
          const keys=m.fields.filter(f=>f.path==='_id'||(f.ref&&!f.path.includes('.')));
          const other=m.fields.filter(f=>primaryNames.has(f.path)&&!keys.includes(f));
          shown=[...keys,...other].slice(0,4);
        }
        return {m,shown,height:headerH+shown.length*rowH+(compact?28:0)};
      }).sort((a,b)=>b.height-a.height || a.m.name.localeCompare(b.m.name));
      const lanes=[top+58,top+58];
      for (const item of items) {
        const lane=lanes[0]<=lanes[1]?0:1;
        const pos={name:item.m.name,group,x:x+pad+lane*(tableW+innerGap),y:lanes[lane],width:tableW,height:item.height,displayFields:item.shown.map(f=>f.path)};
        positions.set(item.m.name,pos);lanes[lane]+=item.height+44;
      }
      const bottom=Math.max(...lanes)+8;
      domains.push({...groups[group],group,x,y:top,width:panelW,height:bottom-top});
      top=bottom+70;
    }
  }
  const height=Math.max(...domains.map(d=>d.y+d.height))+40;
  const edges = compact ? aggregate(sourceRelations) : sourceRelations.map(r=>({...r}));
  const obstacles=[...positions.values()].map(p=>({x:p.x-8,y:p.y-8,w:p.width+16,h:p.height+16}));
  obstacles.push(...domains.map(d=>({x:d.x,y:d.y,w:d.width,h:40})),{x:0,y:0,w:totalW,h:120});
  const router = makeRouter(totalW,height,obstacles);
  let fallbacks=0;
  for (const edge of edges) {
    const a=positions.get(edge.from),b=positions.get(edge.to);
    const sideA=b.x>a.x?'right':b.x<a.x?'left':'right';
    const sideB=b.x>a.x?'left':b.x<a.x?'right':'right';
    const indexA=compact?-1:a.displayFields.indexOf(edge.field),indexB=compact?-1:b.displayFields.indexOf(edge.target);
    const sy=compact?a.y+headerH/2:a.y+headerH+(indexA+.5)*rowH;
    const ty=compact?b.y+headerH/2:b.y+headerH+(indexB+.5)*rowH;
    const p={x:sideA==='right'?a.x+a.width:a.x,y:sy},q={x:sideB==='right'?b.x+b.width:b.x,y:ty};
    const start={x:p.x+(sideA==='right'?27:-27),y:p.y},end={x:q.x+(sideB==='right'?27:-27),y:q.y};
    const route=router(start,end);
    if (!route) fallbacks++;
    edge.points=[p,...(route||[start,end]),q];edge.sourceSide=sideA;edge.targetSide=sideB;
  }
  const marker=`<defs><marker id="one" markerWidth="23" markerHeight="16" refX="23" refY="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M3 2V14" fill="none" stroke="#526276"/></marker><marker id="optional-one" markerWidth="23" markerHeight="16" refX="23" refY="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M3 2V14" fill="none" stroke="#526276"/><circle cx="14" cy="8" r="4" fill="white" stroke="#526276"/></marker><marker id="many" markerWidth="23" markerHeight="16" refX="23" refY="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M1 1L12 8L1 15M0 8H18" fill="none" stroke="#526276"/><circle cx="18" cy="8" r="3" fill="white" stroke="#526276"/></marker><marker id="ref-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10" fill="#7890a6"/></marker></defs>`;
  const edgeSvg=edges.map(r=>`<path id="${r.id}" class="relation ${r.declared?'declared':'logical'}" data-from="${r.from}" data-to="${r.to}" d="${r.points.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ')}" ${compact?'marker-end="url(#ref-arrow)"':`marker-start="url(#${r.unique&&!r.array?'optional-one':'many'})" marker-end="url(#${r.array?'many':r.required===true?'one':'optional-one'})"`}><title>${esc(r.from+' → '+r.to+(r.field?' / '+r.field:' / '+r.members.length+' tham chiếu'))}</title></path>`).join('');
  const byName=new Map(models.map(m=>[m.name,m]));
  const tableSvg=[...positions.values()].map(p=>{const m=byName.get(p.name);return `<g id="entity_${m.name}" class="entity" data-name="${m.name}" data-collection="${m.collection}" tabindex="0" role="button" aria-label="${m.name}"><rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}" rx="6" fill="white" stroke="#64748b"/><path d="M${p.x+6} ${p.y}H${p.x+p.width-6}Q${p.x+p.width} ${p.y} ${p.x+p.width} ${p.y+6}V${p.y+headerH}H${p.x}V${p.y+6}Q${p.x} ${p.y} ${p.x+6} ${p.y}" fill="${groups[m.group].color}"/><text x="${p.x+12}" y="${p.y+24}" font-size="${compact?19:17}" font-weight="700">${m.name}</text><text x="${p.x+12}" y="${p.y+43}" font-size="11" fill="#526276">${m.collection}</text>${p.displayFields.map((name,i)=>{const f=m.fields.find(f=>f.path===name),y=p.y+headerH+i*rowH;return `<g class="field"><title>${esc(f.path+' | '+f.type+(f.ref?' → '+f.ref:''))}</title><path d="M${p.x} ${y}H${p.x+p.width}" stroke="#e2e8f0"/><text x="${p.x+11}" y="${y+rowH-6}" font-size="${compact?14:12}">${esc(f.path)}</text>${compact?`<text x="${p.x+p.width-13}" y="${y+rowH-6}" text-anchor="end" font-size="10" fill="#64748b">${f.path==='_id'?'PK':f.ref?'REF':''}</text>`:`<text x="${p.x+p.width-180}" y="${y+rowH-6}" font-size="11" fill="#64748b">${esc(f.type)}</text><text x="${p.x+p.width-68}" y="${y+rowH-6}" font-size="10">${f.path==='_id'?'PK':f.ref?'REF':''}${f.required===true?' R':''}${f.unique?' U':''}</text>`}</g>`;}).join('')}${compact?`<text x="${p.x+11}" y="${p.y+p.height-9}" font-size="11" fill="#526276">${m.fields.length} thuộc tính · chọn để xem đầy đủ</text>`:''}</g>`;}).join('');
  const bg=domains.map(d=>`<rect x="${d.x}" y="${d.y}" width="${d.width}" height="${d.height}" rx="10" fill="${d.color}" fill-opacity=".22" stroke="#cbd5e1"/><text x="${d.x+16}" y="${d.y+28}" font-size="19" font-weight="700">${d.name}</text>`).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${height}" viewBox="0 0 ${totalW} ${height}"><style>text{font-family:Arial,sans-serif;fill:#172b40}.relation{fill:none;stroke:#8b9caf;stroke-width:1.1;opacity:.48}.relation.logical{stroke:#b7791f;stroke-dasharray:6 4}.entity{cursor:pointer}</style>${marker}<rect width="100%" height="100%" fill="white"/><text x="40" y="40" font-size="28" font-weight="700">EDUMOET — ERD ${compact?'TỔNG QUAN':'ĐẦY ĐỦ'}</text><text x="40" y="72" font-size="16">58 collection · 933 thuộc tính · 216 quan hệ · ${compact?'Khóa và trường liên kết, chi tiết mở khi chọn':'Toàn bộ thuộc tính schema'}</text><text x="40" y="100" font-size="13">${compact?'Đường nối gộp theo cặp collection; xem từng tham chiếu khi chọn bảng.':'PK: khóa chính · REF: Mongoose ref · R: bắt buộc · U: unique đơn. Nét đứt: quan hệ logic.'}</text><g class="domains">${bg}</g><g id="relations">${edgeSvg}</g><g id="entities">${tableSvg}</g></svg>`;
  return {svg,width:totalW,height,models:[...positions.values()],relations:edges,domains,routeFallbacks:fallbacks,headerH,rowH};
}

function aggregate(relations){const pairs=new Map();for(const r of relations){const key=r.from+'_'+r.to;if(!pairs.has(key))pairs.set(key,{id:'pair_'+key,from:r.from,to:r.to,declared:true,members:[]});const p=pairs.get(key);p.members.push(r.id);p.declared&&=r.declared;}return [...pairs.values()];}

// Grid A* keeps orthogonal connectors outside table rectangles and group headings.
function makeRouter(width,height,rects){
  const unit=10,w=Math.ceil(width/unit)+1,h=Math.ceil(height/unit)+1,size=w*h;
  const blocked=new Uint8Array(size),used=new Uint16Array(size),stamp=new Uint32Array(size),closed=new Uint32Array(size),cost=new Float64Array(size),parent=new Int32Array(size);let pass=0;
  for(const r of rects)for(let y=Math.max(0,Math.ceil(r.y/unit));y<=Math.min(h-1,Math.floor((r.y+r.h)/unit));y++)for(let x=Math.max(0,Math.ceil(r.x/unit));x<=Math.min(w-1,Math.floor((r.x+r.w)/unit));x++)blocked[y*w+x]=1;
  function cell(p){const x=Math.round(p.x/unit),y=Math.round(p.y/unit);for(let radius=0;radius<5;radius++)for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){const a=x+dx,b=y+dy;if(a>=0&&a<w&&b>=0&&b<h&&!blocked[b*w+a])return b*w+a;}return -1;}
  return (from,to)=>{const start=cell(from),end=cell(to);if(start<0||end<0)return null;pass++;const heap=[];const targetX=end%w,targetY=Math.floor(end/w);const heuristic=n=>Math.abs(n%w-targetX)+Math.abs(Math.floor(n/w)-targetY);
    const push=(n,f)=>{let i=heap.length;heap.push({n,f});while(i){const p=(i-1)>>1;if(heap[p].f<=f)break;heap[i]=heap[p];i=p;}heap[i]={n,f};};
    const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let c=i*2+1;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;if(last.f<=heap[c].f)break;heap[i]=heap[c];i=c;}heap[i]=last;}return top.n;};
    cost[start]=0;stamp[start]=pass;push(start,heuristic(start));let found=false;
    while(heap.length){const n=pop();if(closed[n]===pass)continue;closed[n]=pass;if(n===end){found=true;break;}const x=n%w,y=Math.floor(n/w);for(const next of [x? n-1:-1,x<w-1?n+1:-1,y?n-w:-1,y<h-1?n+w:-1]){if(next<0||blocked[next]||closed[next]===pass)continue;const turn=n!==start&&n-parent[n]!==next-n?2.4:0;const score=cost[n]+1+turn+Math.min(used[next]*.07,2);if(stamp[next]!==pass||score<cost[next]){stamp[next]=pass;cost[next]=score;parent[next]=n;push(next,score+heuristic(next));}}}
    if(!found)return null;const cells=[];for(let n=end;;n=parent[n]){cells.push(n);used[n]++;if(n===start)break;}cells.reverse();const points=cells.map(n=>({x:n%w*unit,y:Math.floor(n/w)*unit}));const simple=[];for(let i=0;i<points.length;i++){if(i&&i<points.length-1&&((points[i-1].x===points[i].x&&points[i].x===points[i+1].x)||(points[i-1].y===points[i].y&&points[i].y===points[i+1].y)))continue;simple.push(points[i]);}return [from,...simple,to];
  };
}
