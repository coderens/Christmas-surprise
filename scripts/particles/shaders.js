export const vertexShader = `
  attribute vec3 aPos, aCol, aVec;
  attribute vec2 aSF;
  uniform mat3 uR;
  uniform bool uFlowers;
  uniform float uT, uF, uAsp, uPs, uAlpha, uBias, uCamW, uCamY, uBloom;
  uniform mediump float uPass;
  varying mediump vec4 vC;

  vec3 flow(vec3 p, float t) {
    return vec3(
      sin(p.y*1.9+t*0.55)+0.6*sin(p.z*3.1+p.x*1.3+t*0.37),
      sin(p.x*2.2+t*0.47+1.7)+0.6*sin(p.z*2.7-t*0.41+p.y*0.9),
      sin(p.x*2.9+p.y*1.1+t*0.43)+0.6*sin(p.y*2.5-t*0.52));
  }

  void main() {
    float s = aSF.x;
    // Flower positions grow around one shared base. Petals open around
    // their individual stems, without rewinding the earlier growth.
    vec3 p;
    float unfurl;
    float fade;
    if (uFlowers) {
      float height = smoothstep(0., .64, uBloom);
      unfurl = smoothstep(.025, .69, uBloom);
      float delay = max(0., -1. - aSF.y);
      float opening = smoothstep(.27, .75, uBloom - delay);
      p = aPos + aVec * (1. - opening);
      p.xz *= mix(.14, 1., unfurl);
      p.y = mix(-1.12, -2.51, height) + (p.y + 2.51) * mix(.14, 1., height);
      float dust = (1. - smoothstep(.12,.67,uBloom)) * .22;
      p += dust * vec3(sin(s*253.), cos(s*82.), sin(s*135.));
      fade = smoothstep(.0, .16, uBloom - s*.065);
      if (uPass==1.) fade *= smoothstep(.73,1.,uBloom);
    } else {
      float hn = clamp((aPos.y+2.65)/4.97,0.,1.);
      float delay = hn*.17 + .035*length(aPos.xz);
      float b = clamp((uBloom-delay)/.49, 0., 1.);
      unfurl = 1.-pow(1.-b,3.);
      float opening = smoothstep(.43,.86,uBloom+min(0.,aSF.y+1.));
      p = aPos + aVec*(1.-opening);
      vec3 anchor = vec3(0.,-2.51,-.13);
      vec3 rel = p-anchor;
      float tw = (1.-unfurl)*1.26;
      rel.xz = mat2(cos(tw),-sin(tw),sin(tw),cos(tw))*rel.xz;
      rel.xz *= mix(.05,1.,unfurl);
      rel.y *= mix(.056,1.,smoothstep(0.,.97,unfurl));
      p = anchor+rel;
      float scatter = (1.-smoothstep(.02,.7,b))*(.12+.85*hn);
      p += scatter * vec3(sin(s*253.), cos(s*82.), sin(s*135.));
      fade = smoothstep(0., .20, b - .105 * s);
    }
    if (!uFlowers) p += .028*flow(p,uT) + .005*flow(p*3.7+4.,uT*1.9);
    if (!uFlowers) p += .0025*vec3(sin(uT*2.3+s*90.), cos(uT*2.9+s*70.), sin(uT*1.7+s*50.));
    vec3 q = uR*p;
    if (!uFlowers) q.x -= .055;
    float w = uCamW-q.z;
    gl_Position = vec4(q.x*uF/uAsp,(q.y+uCamY)*uF,(-q.z*.15-uBias)*w,w);
    float pulse = .91+.09*sin(2.*uT+429.*s);
    gl_PointSize = uPs*(.52+.58*unfurl)*uCamW/w*(.83+.32*s);
    if (uPass==2.) gl_PointSize *= (6.+3.*pulse)*(1.+.28*sin(uT*2.+s*101.));
    if (uFlowers) pulse += .40*sin(2.3*uT+s*117.);
    vC = vec4(aCol*(.22+.78*fade)*(.95+.09*pulse),uAlpha*fade);
  }
`;

export const fragmentShader = `
  precision mediump float;
  uniform mediump float uPass;
  varying mediump vec4 vC;

  void main() {
    if(vC.a<.001) discard;
    vec4 color = vC;
    if (uPass!=1.) {
      vec2 pos = gl_PointCoord*2.-1.;
      float r2 = dot(pos,pos);
      if (r2>1.) discard;
      if(uPass>1.5) color.a *= (1.-r2)*(1.-r2)*(1.-r2);
      else color.rgb *= 1.055-.14*r2;
    }
    gl_FragColor=color;
  }
`;
