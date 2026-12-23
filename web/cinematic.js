import * as T from "three";

export const profiles = {
  Low: { ratio: 1, fps: 20, lights: 500, reflection: 0 },
  Medium: { ratio: 1.35, fps: 30, lights: 1350, reflection: 0.45 },
  High: { ratio: 2, fps: 60, lights: 2400, reflection: 0.85 },
};
export const palettes = {
  Day: ["#9eb7c4", "#3991af", "#5f9072", "#324b61", "#657580", 0, 0],
  Sunset: ["#35263e", "#4e537c", "#274b46", "#ffcb97", "#926571", 0.54, 1],
  Night: ["#061524", "#073657", "#0d3e39", "#81bad4", "#304863", 1, 0],
};
export const majorRoads = (roads) =>
  roads.filter((r) => r.major && r.length > 18);
export const band = (road, load) =>
  Math.min(2, Math.floor(((((road.id * 37) % 101) / 101) * load) / 33.34));
export function trafficStats(roads, load) {
  const totals = [0, 0, 0];
  for (const road of majorRoads(roads)) totals[band(road, load)] += road.length;
  const total = totals.reduce((a, b) => a + b, 0);
  return {
    total,
    totals,
    mean: total
      ? (totals.reduce((sum, m, i) => sum + m * [13, 7, 2][i], 0) * 3.6) / total
      : 0,
  };
}
// Only identify buildings that actually exist in this snapshot.
export function landmarks(buildings) {
  const known =
    /lotus tower|world trade cent|one galle face|gangaramaya|fort railway|old parliament|dutch hospital|seema malaka|colombo fort|galle face hotel|shangri.la|altair|red mosque|jami ul.alfar/i;
  const ordered = buildings
    .filter((b) => b.name)
    .sort(
      (a, b) =>
        Number(known.test(b.name)) - Number(known.test(a.name)) ||
        b.height - a.height,
    );
  const out = [];
  for (const b of ordered) {
    if (
      out.some(
        (o) =>
          o.name === b.name ||
          Math.hypot(o.center[0] - b.center[0], o.center[1] - b.center[1]) <
            175,
      )
    )
      continue;
    out.push(b);
    if (out.length === 12) break;
  }
  return out;
}
export const ease = (t) => t * t * (3 - 2 * t);
export const facade = {
  vertexShader: `
varying vec3 pos;
varying vec3 base;
void main(){
 pos=position; base=color;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`,
  fragmentShader: `
varying vec3 pos;
varying vec3 base;
uniform float darkness;
uniform float dusk;
float noiseCell(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
void main(){
 vec3 normal=normalize(cross(dFdx(pos),dFdy(pos)));
 vec2 uv=vec2(dot(pos.xz,normalize(vec2(normal.z,-normal.x)+vec2(.00001)))/2.65,pos.y/3.2);
 vec2 border=abs(fract(uv)-.5);
 float detail=1.-smoothstep(.32,1.4,max(fwidth(uv.x),fwidth(uv.y)));
 float face=1.-step(.6,abs(normal.y));
 float panes=(1.-smoothstep(.31,.43,border.x))*(1.-smoothstep(.22,.36,border.y));
 float seed=noiseCell(floor(uv));
 float light=step(.58,seed);
 vec3 glass=mix(vec3(.12,.32,.54),vec3(1.,.57,.21),step(.79,seed));
 vec3 rgb=base*mix(vec3(3.7,3.1,2.6),vec3(.64,.74,.89),darkness);
 rgb+=dusk*vec3(.46,.135,.04)*max(0.,normal.x*.9+normal.z*.4);
 rgb*=.65+.35*smoothstep(0.,20.,pos.y);
 rgb+=face*mix(.085*vec3(.65,.78,1.),glass*light*panes,detail)*darkness*(.18+.82*smoothstep(3.,35.,pos.y));
 rgb+=face*detail*panes*vec3(.04,.13,.17)*(1.-darkness);
 // View-dependent glass, floor bands and aluminium mullions.
 vec3 eye=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]));
 float grazing=pow(1.-clamp(abs(dot(normal,eye)),0.,1.),3.);
 vec3 horizon=mix(vec3(.25,.57,.83),vec3(.026,.098,.18),darkness);
 horizon=mix(horizon,vec3(.86,.31,.16),dusk*.64);
 float stripe=.6+.4*sin(pos.y*.11+normal.z*7.);
 float frame=smoothstep(.438,.49,max(border.x,border.y));
 float tower=face*smoothstep(4.,24.,pos.y);
 rgb+=tower*horizon*(.12+.58*grazing)*stripe;
 rgb=mix(rgb,vec3(.025,.055,.085),frame*detail*tower*.84);
 rgb+=tower*detail*panes*light*glass*darkness*.63;
 gl_FragColor=vec4(rgb,1.);
 #include <colorspace_fragment>
}`,
};
export const lake = {
  vertexShader: `
varying vec2 coord;
varying vec2 screen;
void main(){
 coord=position.xz;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 screen=.5+.5*gl_Position.xy/gl_Position.w;
}`,
  fragmentShader: `
varying vec2 coord;
varying vec2 screen;
uniform float waveTime;
uniform vec3 waterTint;
uniform float dusk;
uniform float reflectivity;
uniform sampler2D reflectionMap;
void main(){
 float w=sin(coord.y*.31+sin(coord.x*.041+waveTime)+waveTime*1.1)
       +.55*sin(coord.y*.72+coord.x*.06-waveTime*1.6);
 vec2 uv=clamp(screen+vec2(.0009,.0024)*w,vec2(0.),vec2(1.));
 vec3 rgb=waterTint*(.94+.08*w+.14*screen.y);
 vec4 reflection=texture2D(reflectionMap,uv);
 rgb=mix(rgb,reflection.rgb,reflection.a*reflectivity*.67);
 float sheen=pow(max(0.,w*.65),6.)*(.035+dusk*.31);
 rgb+=sheen*mix(vec3(.4,.83,1.),vec3(1.,.44,.15),dusk);
 gl_FragColor=vec4(rgb,1.);
 #include <colorspace_fragment>
}`,
};
// Extrude a soft ribbon on each side of the road centreline.
export function ribbons(roads, heat) {
  const v = [],
    colors = [],
    sides = [];
  for (const r of roads)
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        x = b[0] - a[0],
        y = b[1] - a[1],
        len = Math.hypot(x, y) || 1;
      for (const [p, s] of [
        [a, -1],
        [a, 1],
        [b, 1],
        [a, -1],
        [b, 1],
        [b, -1],
      ]) {
        v.push(p[0] - (s * y * 15) / len, 2, -p[1] - (s * x * 15) / len);
        sides.push(s);
        colors.push(0, 0, 0);
      }
    }
  const g = new T.BufferGeometry();
  for (const [name, data, n] of [
    ["position", v, 3],
    ["color", colors, 3],
    ["edge", sides, 1],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, n));
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      ...corridor,
      vertexColors: true,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  mesh.material.forceSinglePass = true;
  mesh.renderOrder = 1;
  return {
    mesh,
    update(load) {
      const attr = g.attributes.color;
      let k = 0;
      for (const r of roads) {
        const color = new T.Color(heat[band(r, load)]);
        for (let n = 0; n < 6 * (r.pts.length - 1); n++)
          attr.setXYZ(k++, color.r, color.g, color.b);
      }
      attr.needsUpdate = true;
    },
  };
}
export const corridor = {
  vertexShader: `
attribute float edge;
varying float sideDist;
varying vec3 glow;
void main(){
 sideDist=edge;glow=color;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`,
  fragmentShader: `
varying float sideDist;
varying vec3 glow;
void main(){
 float d=abs(sideDist);
 gl_FragColor=vec4(glow,.59*exp(-d*4.)+.37*(1.-smoothstep(.08,.15,d)));
 #include <colorspace_fragment>
}`,
};
export const lamp = {
  vertexShader: `
uniform float scale;
void main(){
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 gl_PointSize=scale;
}`,
  fragmentShader: `
uniform vec3 tint;
void main(){
 float d=length(gl_PointCoord-.5)*2.;
 gl_FragColor=vec4(tint,(1.-smoothstep(.06,.33,d))+.48*exp(-3.7*d));
 #include <colorspace_fragment>
}`,
};
