// v2.57 (preview): the pixel look. The world is drawn as before, then set in chunky pixels at half size: colours are
// stepped with a fine dither, and every person gets a dark outline, a lit top edge and a shaded bottom edge.
// Words, the HUD and menus stay sharp on top. Made the same way as Hoop Havoc's pixel courts (a small shader over
// the drawn frame), written fresh for The Overrun.
import { VIEW_W as VW, VIEW_H as VH } from './config.js';
import { makeCanvas } from './art.js';

const PW = VW / 2, PH = VH / 2;          // 480 x 270: each pixel of the look is 2 x 2 screen pixels
// v2.57: every place uses the pixel look (it can be turned off in Settings)
const OUT = [0.04, 0.03, 0.08];           // outline ink
const RIM = [0.75, 0.82, 0.95];           // cold top-edge light
const LV = 20, LV_FIG = 10;               // colour steps for the world and for people

const FRAG = `precision mediump float;varying vec2 v;uniform sampler2D B,F;uniform vec2 R;uniform vec3 O,K;
float bay(vec2 p){p=mod(floor(p),4.);float a=mod(p.x,2.),b=mod(p.y,2.),c=floor(p.x*.5),d=floor(p.y*.5);float m=mod(a+b,2.)*2.+b;float n=mod(c+d,2.)*2.+d;return(m*4.+n)/16.-.47;}
float fa(vec2 q){return texture2D(F,q/R).a;}
vec3 lum3=vec3(.3,.59,.11);
void main(){vec2 q=floor(v*R)+.5;float by=bay(q);vec3 c=texture2D(B,q/R).rgb;
float f=fa(q),n=fa(q+vec2(0.,-1.)),s=fa(q+vec2(0.,1.)),e=fa(q+vec2(1.,0.)),w=fa(q+vec2(-1.,0.));
if(f>.5){vec3 k=texture2D(F,q/R).rgb;c=k*clamp(.62+.6*dot(c,lum3),.55,1.2);if(n<.5)c=c*1.15+K*.1;else if(s<.5)c*=.8;c=floor(c*${LV_FIG}.+.5)/${LV_FIG}.;}
else{c=floor(c*${LV}.+by*.55+.5)/${LV}.;if(max(max(n,s),max(e,w))>.5)c=mix(c*.25,O,.7);}
gl_FragColor=vec4(c,1.);}`;

function bay(x, y) {
  x &= 3; y &= 3; const a = x & 1, b = y & 1, c = x >> 1, d = y >> 1;
  const m = ((a + b) & 1) * 2 + b, n = ((c + d) & 1) * 2 + d; return (m * 4 + n) / 16 - 0.47;
}

export class Pixel {
  constructor() {
    this.fgC = makeCanvas(PW, PH); this.fg = this.fgC.getContext('2d'); // people are drawn small, straight into pixels, like Hoop Havoc's players
    this.gl = null; this.glC = null; this.tried = false;
  }

  on(sv) {
    if (typeof window !== 'undefined' && window.__pxOff) return false;
    return !(sv && sv.settings && sv.settings.pixel === 'off');
  }

  // people are drawn on their own clear layer (so the look knows where to outline), then copied onto the frame
  begin(cam, Z) { const g = this.fg, z = Z / 2; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, PW, PH); g.setTransform(z, 0, 0, z, -cam.x * z, -cam.y * z); g.lineJoin = 'round'; g.lineCap = 'round'; return g; }
  blit(g) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = false; g.drawImage(this.fgC, 0, 0, VW, VH); g.restore(); g.imageSmoothingEnabled = true; }

  initGL() {
    this.tried = true;
    if (typeof document === 'undefined' || (typeof window !== 'undefined' && window.__pxCPU)) return;
    try {
      const c = document.createElement('canvas'); c.width = PW; c.height = PH;
      const gl = c.getContext('webgl', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true }); if (!gl) return;
      c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; });
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const P = gl.createProgram();
      gl.attachShader(P, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0.,1.);}'));
      gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(P);
      if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error('link');
      gl.useProgram(P); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(P, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      this.tex = [0, 1].map((i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
        // linear sampling at the middle of each 2 x 2 block averages its four pixels
        const f = i ? gl.NEAREST : gl.LINEAR; for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val); return t; });
      gl.uniform1i(gl.getUniformLocation(P, 'B'), 0); gl.uniform1i(gl.getUniformLocation(P, 'F'), 1);
      gl.uniform2f(gl.getUniformLocation(P, 'R'), PW, PH); gl.uniform3fv(gl.getUniformLocation(P, 'O'), OUT); gl.uniform3fv(gl.getUniformLocation(P, 'K'), RIM);
      gl.viewport(0, 0, PW, PH); this.gl = gl; this.glC = c;
    } catch (e) { this.gl = null; }
  }

  // set the frame drawn so far in pixels
  compose(g) {
    if (!this.tried) this.initGL();
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.canvas);
      gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.fgC);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.paste(g, this.glC); return;
    }
    if (typeof window !== 'undefined' && window.__pxCPU) { this.cpu(g); return; }
    // no WebGL: a plain half-size copy still gives the chunky pixels
    const L = this.low || (this.low = makeCanvas(PW, PH)), lg = L.getContext('2d');
    lg.imageSmoothingEnabled = true; lg.drawImage(g.canvas, 0, 0, PW, PH); this.paste(g, L);
  }

  paste(g, src) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.globalAlpha = 1; g.globalCompositeOperation = 'copy'; g.drawImage(src, 0, 0, VW, VH); g.restore(); g.imageSmoothingEnabled = true; }

  // the same steps as the shader, on the processor (for pictures made without WebGL)
  cpu(g) {
    const B = g.getImageData(0, 0, VW, VH).data, F = this.fg.getImageData(0, 0, PW, PH).data;
    const L = this.low || (this.low = makeCanvas(PW, PH)), lg = L.getContext('2d'), out = lg.createImageData(PW, PH), o = out.data;
    const fa = (x, y) => (x < 0 || y < 0 || x >= PW || y >= PH ? 0 : F[(y * PW + x) * 4 + 3] / 255);
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const i = (y * 2 * VW + x * 2) * 4, j = i + VW * 4, by = bay(x, y);
      let c = [0, 1, 2].map((k) => (B[i + k] + B[i + 4 + k] + B[j + k] + B[j + 4 + k]) / 1020);
      const f = fa(x, y), n = fa(x, y - 1), s = fa(x, y + 1), e = fa(x + 1, y), w = fa(x - 1, y);
      if (f > 0.5) { const fi = (y * PW + x) * 4, lb = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], lk = Math.max(0.55, Math.min(1.2, 0.62 + 0.6 * lb)); c = [0, 1, 2].map((k) => (F[fi + k] / 255) * lk); if (n < 0.5) c = c.map((v, k) => v * 1.15 + RIM[k] * 0.1); else if (s < 0.5) c = c.map((v) => v * 0.8); c = c.map((v) => Math.floor(v * LV_FIG + 0.5) / LV_FIG); }
      else { c = c.map((v) => Math.floor(v * LV + by * 0.55 + 0.5) / LV); if (Math.max(n, s, e, w) > 0.5) c = c.map((v, k) => v * 0.25 * 0.3 + OUT[k] * 0.7); }
      const p = (y * PW + x) * 4; o[p] = Math.max(0, Math.min(255, c[0] * 255)); o[p + 1] = Math.max(0, Math.min(255, c[1] * 255)); o[p + 2] = Math.max(0, Math.min(255, c[2] * 255)); o[p + 3] = 255;
    }
    lg.putImageData(out, 0, 0); this.paste(g, L);
  }
}
