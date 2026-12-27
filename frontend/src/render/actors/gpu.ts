import { reconstruct, type View } from './mesh';
import type { Pose } from './pose';

// Joint rotations in model space. UVs stay attached to the original garment.
const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec2 uv;
uniform vec4 orbit;
uniform vec4 walk;
uniform vec4 gesture;
uniform vec4 direction;
out vec2 tex;
mat2 rotate(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
void main(){
  tex=uv;
  vec3 v=position;
  v.x*=direction.x;
  float leg=1.-smoothstep(.32,.52,v.y);
  float side=smoothstep(-.042,.042,v.x)*2.-1.;
  float swing=walk.x*walk.y*side;
  float lift=max(0.,walk.z*side)*walk.y;
  float upper=smoothstep(.37,.72,v.y);
  float arm=smoothstep(.06,.185,abs(v.x))*smoothstep(.3,.48,v.y)*(1.-smoothstep(.66,.8,v.y));
  v.xz=rotate(direction.y)*v.xz;
  vec3 thigh=v-vec3(0.,.425,0.);
  thigh.yz=rotate(-swing*.31*direction.z)*thigh.yz;
  thigh.xy=rotate(swing*.092*direction.w)*thigh.xy;
  thigh.y+=.425;
  vec3 calf=thigh-vec3(0.,.20,0.);
  calf.yz=rotate(lift*.49)*calf.yz;
  calf.y+=.20;
  v=mix(v,mix(thigh,calf,1.-smoothstep(.13,.26,v.y)),leg);
  v.y+=leg*lift*.041;
  vec2 sleeve=rotate(.25*swing-.25*gesture.x+.17*gesture.y)*(v.yz-vec2(.67,0.));
  v.yz=mix(v.yz,sleeve+vec2(.67,0.),arm);
  v.xz=rotate((.056*walk.x*walk.y+gesture.z*.12+gesture.w)*upper)*v.xz;
  v.yz=rotate(upper*(.076*walk.y+.17*gesture.z+.074*gesture.x-.038*gesture.y))*(v.yz-vec2(.43,0.))+vec2(.43,0.);
  v.xz=rotate(-direction.y)*v.xz;
  v.y+=upper*walk.w + walk.y*.016*walk.z*walk.z;
  v.xz=rotate(orbit.x)*v.xz;
  v.yz=rotate(orbit.y)*(v.yz-vec2(.5,0.));
  float lens=1.-v.z*orbit.z;
  gl_Position=vec4(v.xy*orbit.w,-v.z,lens);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 tex;
uniform sampler2D art;
out vec4 color;
void main(){
  color=texture(art,tex);
  if(color.a<.012)discard;
}`;
export function renderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const uniform = (s: string) => gl.getUniformLocation(program, s);
  const orbit = uniform('orbit'),
    walk = uniform('walk'),
    gesture = uniform('gesture'),
    direction = uniform('direction');
  function upload(view: View, n: number) {
    const { vertices, indices, canvas } = reconstruct(view, n);
    const vao = gl!.createVertexArray(),
      points = gl!.createBuffer(),
      faces = gl!.createBuffer(),
      texture = gl!.createTexture();
    const g = gl!;
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, points);
    g.bufferData(g.ARRAY_BUFFER, vertices, g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 3, g.FLOAT, false, 20, 0);
    g.enableVertexAttribArray(1);
    g.vertexAttribPointer(1, 2, g.FLOAT, false, 20, 12);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, faces);
    g.bufferData(g.ELEMENT_ARRAY_BUFFER, indices, g.STATIC_DRAW);
    g.bindTexture(g.TEXTURE_2D, texture);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, canvas);
    for (const axis of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, axis, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.generateMipmap(g.TEXTURE_2D);
    return {
      vao,
      texture,
      count: indices.length,
      dispose() {
        g.deleteVertexArray(vao);
        g.deleteTexture(texture);
        g.deleteBuffer(points);
        g.deleteBuffer(faces);
      },
    };
  }
  const cache = new Map<string, ReturnType<typeof upload>>();
  return {
    canvas,
    draw(view: View, p: Pose, pitch: number, unit: boolean) {
      const cut = view.face;
      const key = [cut.image.src, cut.x, cut.y, unit].join('/');
      let shape = cache.get(key);
      if (!shape) {
        shape = upload(view, unit ? 44 : 100);
        if (cache.size >= 40) {
          const oldest = cache.keys().next().value!;
          cache.get(oldest)!.dispose();
          cache.delete(oldest);
        }
      }
      cache.delete(key);
      cache.set(key, shape);
      const size = unit ? 144 : 560;
      if (canvas.width !== size) canvas.width = canvas.height = size;
      gl.viewport(0, 0, size, size);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(shape.vao);
      gl.bindTexture(gl.TEXTURE_2D, shape.texture);
      const yaw = p.heading - view.heading;
      gl.uniform4f(orbit, yaw, pitch, Math.min(0.24, Math.hypot(Math.sin(yaw), pitch) * 0.55), 1.44);
      gl.uniform4f(direction, view.mirror ? -1 : 1, Math.PI / 2 - view.heading, p.forward, p.across);
      gl.uniform4f(
        walk,
        Math.cos(p.stride),
        view.seated ? 0 : view.side ? p.speed * 0.19 : p.speed,
        Math.sin(p.stride),
        Math.sin(p.time * 2.8) * 0.0035,
      );
      gl.uniform4f(gesture, p.strike, p.charge, p.evade, p.strike * (p.skill === 1 ? -0.105 : 0.065));
      gl.drawElements(gl.TRIANGLES, shape.count, gl.UNSIGNED_INT, 0);
    },
  };
}
