// Each face has an outward normal. A dual turns the source solid's faces into vertices.
const tau = 2 * Math.PI;
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = a => a.map(x => x / Math.hypot(...a));
const mean = points => [0,1,2].map(i => points.reduce((sum,p) => sum+p[i], 0) / points.length);
const ring = (count, z, offset = 0) => Array.from({length: count}, (_, i) =>
  [Math.cos(tau*(i+offset)/count), Math.sin(tau*(i+offset)/count), z]);

function solid(vertices, indices) {
  const radius = Math.max(...vertices.map(p => Math.hypot(...p)));
  vertices = vertices.map(p => p.map(x => x/radius));
  const faces = indices.map((ids, i) => {
    const points = ids.map(j => vertices[j]);
    const center = mean(points);
    let normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    if (dot(normal, center) < 0) normal = normal.map(x => -x);
    return {ids, normal, center, value: i+1};
  });
  return {vertices, faces};
}

function antiprism(count, height, caps) {
  const vertices = [...ring(count,height), ...ring(count,-height,.5)];
  const faces = [];
  for (let i=0; i<count; i++) {
    const next = (i+1)%count;
    faces.push([i,next,count+i], [next,count+next,count+i]);
  }
  if (caps) {
    const top = vertices.push([0,0,Math.sqrt(1+height*height)])-1;
    const base = vertices.push([0,0,-Math.sqrt(1+height*height)])-1;
    for (let i=0; i<count; i++) faces.push([top,i,(i+1)%count], [base,count+i,count+(i+1)%count]);
  } else {
    faces.push(vertices.slice(0,count).map((_,i)=>i), vertices.slice(count).map((_,i)=>count+i));
  }
  return solid(vertices, faces);
}

function dual(source) {
  const vertices = source.faces.map(f => f.normal.map(x => x / dot(f.normal, f.center)));
  const faces = source.vertices.map((vertex, i) => {
    const axis = unit(vertex);
    const u = unit(cross(axis, Math.abs(axis[2]) < .9 ? [0,0,1] : [1,0,0]));
    const v = cross(axis, u);
    const angle = j => Math.atan2(dot(vertices[j], v), dot(vertices[j], u));
    return source.faces.flatMap((f,j) => f.ids.includes(i) ? [j] : []).sort((a,b) => angle(a)-angle(b));
  });
  return solid(vertices, faces);
}

const octa = solid([...ring(4,0),[0,0,1],[0,0,-1]],
  [4,5].flatMap(pole => [0,1,2,3].map(i => [pole,i,(i+1)%4])));
export const shapes = {
  4: solid([[1,1,1],[-1,-1,1],[-1,1,-1],[1,-1,-1]], [[0,1,2],[0,2,3],[0,3,1],[1,3,2]]),
  6: dual(octa),
  8: octa,
  10: dual(antiprism(5, .70, false)),
  12: dual(antiprism(5, .5, true))
};

// Rotate around y then x. These angles bring the numbered face towards the camera.
export function facing(sides, value) {
  const [x,y,z] = shapes[sides].faces[value-1].normal;
  return [Math.asin(y) + .13, -Math.atan2(x,z) + .10];
}

export function drawDie(canvas, sides, angles, palette, winningValue) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const size = canvas.width;
  ctx.clearRect(0,0,size,size);
  const [ax,ay] = angles;
  const cx=Math.cos(ax), sx=Math.sin(ax), cy=Math.cos(ay), sy=Math.sin(ay);
  function rotate([x,y,z]) {
    const depth = z*cy-x*sy;
    return [x*cy+z*sy, y*cx-depth*sx, y*sx+depth*cx];
  }
  const project = ([x,y]) => [size*(.5+.45*x), size*(.5-.45*y)];
  const shape = shapes[sides];
  const points = shape.vertices.map(p => project(rotate(p)));
  for (const face of shape.faces) {
    const [nx,ny,nz] = rotate(face.normal);
    if (nz <= .001) continue;
    ctx.beginPath();
    face.ids.forEach((id,i) => i ? ctx.lineTo(...points[id]) : ctx.moveTo(...points[id]));
    ctx.closePath();
    const winner = winningValue === face.value;
    ctx.fillStyle = winner ? palette.accent : palette.surface;
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,' + Math.max(0,.32-.18*nz-.1*ny+.08*nx) + ')';
    if (!winner) ctx.fill();
    ctx.lineWidth = size*.012;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = palette.edge;
    ctx.stroke();
    if (nz < .25) continue;
    const label = project(rotate(face.center));
    ctx.save();
    ctx.translate(...label);
    ctx.scale(Math.max(.45, Math.sqrt(1-nx*nx)), Math.max(.45, Math.sqrt(1-ny*ny)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + size*(sides >= 10 ? .17 : .22) + 'px monospace';
    ctx.fillStyle = winner ? palette.onAccent : palette.ink;
    ctx.fillText(String(face.value),0,0);
    ctx.restore();
  }
}
