'use strict'
const screenCanvas = document.querySelector('canvas')
const button = document.querySelector('button')
const invitation = document.querySelector('section')
const still = document.querySelector('.still')
const clamp = x => Math.min(1,Math.max(0,x))
function smooth(a,b,t){
  const u = clamp((t-a)/(b-a))
  return u*u*(3-2*u)
}
async function garden(){
  const T=THREE
  const renderer=new T.WebGLRenderer({canvas:screenCanvas,alpha:false})
  renderer.outputColorSpace=T.LinearSRGBColorSpace
  const loader=new T.TextureLoader(), maps={}
  await Promise.all(Object.entries(paintings).map(async ([name,url])=>{
    const tex=await loader.loadAsync(url)
    maps[name]=tex
    tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy())
    tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping
  }))
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(58,1,.04,110)
  scene.background=new T.Color(.62,.73,.92)
  let seed=127
  function rand(){seed=seed*16807%2147483647;return seed/2147483647}
  const vec=(...a)=>new T.Vector3(...a)
  function mesh(geo,mat,x,y,z){
    const obj=new T.Mesh(geo,mat)
    obj.position.set(x,y,z)
    scene.add(obj)
    return obj
  }
  function paint(id,extra={}){
    return new T.MeshBasicMaterial({map:maps[id],...extra})
  }
  // Two mirrored banks around the pond keep the shoreline continuous during the turn.
  maps.bank.repeat.x=4
  const bank=mesh(new T.CylinderGeometry(33,33,22,128,1,true),paint('bank',{side:T.BackSide}),0,10.96,0)
  bank.rotation.y=.23
  const time={value:0}
  const vertexShader=`
    varying vec2 coord;
    void main(){
      coord=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`
  // A low-resolution inverted view supplies the colours of the actual
  // bridge and trees. Break the reflection into drifting horizontal strokes.
  const reflection=new T.WebGLRenderTarget(1,1)
  const resolution={value:new T.Vector2()}
  const noiseBytes=new Uint8Array(256*256)
  let state=763
  for(let i=0;i<noiseBytes.length;i++){
    state=state*16807%2147483647
    noiseBytes[i]=state%256
  }
  const noise=new T.DataTexture(noiseBytes,256,256,T.RedFormat)
  noise.minFilter=noise.magFilter=T.LinearFilter
  noise.wrapS=noise.wrapT=T.RepeatWrapping
  noise.needsUpdate=true
  const water=new T.ShaderMaterial({
    uniforms:{pool:{value:maps.pool},water:{value:maps.water},time,resolution,
      mirror:{value:reflection.texture},noise:{value:noise}},
    vertexShader,fragmentShader:`
    varying vec2 coord;
    uniform sampler2D pool,water,mirror,noise;
    uniform vec2 resolution;
    uniform float time;
    float wash(vec2 q){return texture2D(noise,(q+.5)/256.).r;}
    void main(){
      vec2 p=(coord-.5)*vec2(76.,-76.);
      vec2 q=vec2(dot(p,vec2(.447,-.894)),dot(p,vec2(.894,.447)));
      float t=time*.52;
      float swell=wash(q*vec2(1.3,2.4)+vec2(.23,-.52)*t)-.5;
      q.y+=.078*swell+.024*sin(q.x*3.2+t);
      float ripple=wash(q*vec2(3.2,11.)+vec2(-.32,.93)*t)-.5;
      float brush=wash(q*vec2(7.,23.)+vec2(.21,-.57)*t)-.5;
      float wave=swell*.56+ripple*.72+brush*.42;
      vec2 uv=gl_FragCoord.xy/resolution;
      vec2 drift=vec2(.014*ripple,.073*wave);
      vec3 trees=texture2D(mirror,uv+drift).rgb;
      vec2 stroke=q+vec2(.115*swell,.09*wave);
      vec3 colour=texture2D(pool,stroke*vec2(.081,.24)).rgb;
      vec3 blue=texture2D(water,stroke*vec2(.29,.52)).rgb;
      float patchiness=wash(q*.39+vec2(.04*t,0.));
      float openSky=smoothstep(.24,.83,patchiness+.22*wave);
      float light=smoothstep(.9,4.7,abs(p.x)+wave*.85);
      vec3 sky=mix(vec3(.29,.40,.65),vec3(.69,.78,.97),openSky);
      sky=mix(sky,blue,.36);
      vec3 c=mix(trees,sky,light*(.28+.47*openSky));
      c=mix(c,colour,.23+.18*brush);
      c*=mix(vec3(.53,.61,.8),vec3(1.),light);
      c+=vec3(.19,.16,.17)*wave;
      float glint=smoothstep(.36,.58,ripple+.58*brush+.23*swell);
      c=mix(c,vec3(1.,.92,.76),glint*.76*light);
      gl_FragColor=vec4(c,1.);
    }`})
  const pond=mesh(new T.PlaneGeometry(76,76),water,0,0,0)
  pond.rotation.x=-Math.PI/2

  const unit=new T.PlaneGeometry(1,1,6,6)
  let variationSeed=3971
  function vary(){variationSeed=variationSeed*16807%2147483647;return variationSeed/2147483647}
  // Isolated leaves sample the painted pad beside the pink flower.
  function leaf(x,z,size){
    const geo=new T.CircleGeometry(size,19,.17,5.98)
    const {position,uv}=geo.attributes
    for(let i=0;i<position.count;i++){
      const a=position.getX(i)/size,b=position.getY(i)/size
      uv.setXY(i,.208+a*.126,.674+b*.098)
      const r=.93+vary()*.13
      position.setXYZ(i,a*size*r,b*size*r,i?vary()*.014:0)
    }
    const pad=mesh(geo,paint('pink'),x,.026,z)
    pad.rotation.set(-Math.PI/2,vary()*6.28,0,'YXZ')
    pad.scale.y=.74+vary()*.33
  }
  function plant(key,x,y,z,w,h,angle,tilt=0){
    const obj=mesh(unit,paint(key,{alphaTest:.38,side:T.DoubleSide}),x,y,z)
    obj.scale.set(w,h,1)
    obj.rotation.set(tilt,angle,0,'YXZ')
    if(rand()<.5)obj.scale.x*=-1
    return obj
  }
  const heading=Math.atan2(18,9)
  for(let i=0;i<440;i++){
    const x=rand()*37-9,z=rand()*42-20,w=.62+rand()*1.45
    if(Math.abs(x)<1.9 && Math.abs(z)<9)continue
    const key=rand()<.54?'pink':'white',angle=heading+rand()-.5
    const group=plant(key,x,.048,z,w,w*(.43+.23*vary()),angle+vary()*.95-.48,-1.53)
    const bare=vary()<.31
    if(bare)scene.remove(group)
    const count=Math.floor(vary()*6)+1
    for(let j=0;j<count;j++){
      const a=vary()*Math.PI*2,r=w*(bare ? .36 : .51)*Math.sqrt(vary())
      leaf(x+Math.cos(a)*r,z+Math.sin(a)*r,w*(.053+.091*vary()))
    }
  }
  // Entrance framed by irises and overhanging willow leaves.

  function frame(key,side,d,offset,y,w,h){
    const x=18-d*Math.sin(heading)+side*offset*Math.cos(heading)
    const z=9-d*Math.cos(heading)-side*offset*Math.sin(heading)
    plant(key,x,y,z,w,h,heading)
  }
  for(const s of [-1,1]){
    frame('iris',s,3,1.3,.65,2.1,1.6)
    frame('branch',s,4.4,1.55,4.12,3.8,3.1)
    frame('branch',s,5.6,4.2,3.62,5.1,4.3)
    frame('branch',s,9,4.7,5.2,5.5,4.4)
    const land=mesh(new T.SphereGeometry(1,48,20),paint('bank'),0,-.55,s*20)
    land.scale.set(8,2,13)
    for(let i=0;i<46;i++){
      const x=rand()*9-4.5
      const z=7.85+rand()*4+x*x*.09
      const h=1.5+rand()*1.65
      plant('iris',x,h*.44,s*z,h*1.25,h,heading*.65)
    }
    plant('branch',s*3.1,4.2,s*10,8,6,.42)
    plant('branch',s*3.3,4.4,-3.6,5.9,4.6,.24)
    plant('branch',s*5.7,5,-7,7,5.4,.4)
  }

  // The arched deck runs along Z. Each beam follows the tangent of the arch.
  const deckY=z=>1.32-.018*z*z
  const cube=new T.BoxGeometry()
  const up=vec(0,1,0)
  function beam(a,b,w,d,id,light=1){
    const delta=b.clone().sub(a)
    const mat=paint(id)
    mat.color.setScalar(light)
    if(id==='oak'){
      mat.onBeforeCompile=shader=>{
        shader.uniforms.flecks={value:noise}
        shader.uniforms.pigment={value:maps.pool}
        shader.vertexShader='varying vec3 wood;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwood=(modelMatrix*vec4(position,1.)).xyz;')
        shader.fragmentShader='varying vec3 wood;uniform sampler2D flecks,pigment;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          vec2 uvWood=wood.xy+wood.z*vec2(.4,.8);
          float stain=texture2D(flecks,uvWood*vec2(.32,.54)).r;
          vec3 oil=texture2D(pigment,uvWood*vec2(.83,2.4)).rgb;
          float tray=1.-smoothstep(.025,.055,abs(wood.y-2.015));
          diffuseColor.rgb*=.78+.26*stain+.15*oil;
          diffuseColor.rgb=mix(diffuseColor.rgb,oil,smoothstep(.84-.22*tray,.99,stain));
        `)
      }
    }
    const obj=mesh(cube,mat,...a.clone().lerp(b,.5).toArray())
    obj.scale.set(w,delta.length()+.002,d)
    obj.quaternion.setFromUnitVectors(up,delta.normalize())
    return obj
  }
  function rail(x,h,z){
    return vec(x+.013*Math.sin(2.4*z+x),deckY(z)+h+.012*Math.sin(3*z+x),z)
  }
  for(let i=-40;i<=40;i++){
    const z=i*.2
    const plank=beam(vec(-1.16,deckY(z)+vary()*.014,z),vec(1.16,deckY(z)+vary()*.014,z),.13,.191+vary()*.009,'deck',.81+rand()*.25)
    plank.rotateOnWorldAxis(vec(1,0,0),Math.atan(.036*z))
  }
  for(const s of [-1,1]){
    const x=s*1.08
    for(let i=-5;i<=5;i++){
      const z=1.56*i+vary()*.054, lean=(vary()-.5)*.045
      beam(rail(x,-.1,z),rail(x+lean,1.1,z),.12+vary()*.016,.125,'rail',.89+vary()*.14)
      beam(rail(x+lean,1.08,z),rail(x+lean,1.14+vary()*.03,z),.145,.145,'rail',1.18)
      if(Math.abs(i)>=3)beam(vec(x,-.2,z),rail(x,0,z),.22,.25,'rail',.58)
    }
    for(const [h,w,d,light] of [[-.12,.2,.29,.67],[.52,.075,.09,.86],[1.01,.155,.125,1.08],[1.08,.16,.025,1.33]]){
      for(let i=-16;i<16;i++){
        const a=rail(x,h,i*.5),b=rail(x,h,i*.5+.5)
        beam(a,b,w,d,'rail',light+rand()*.08)
      }
    }
    beam(vec(s*.45+.018,1.38,.13),vec(s*.105,2.98,-.055),.068,.064,'oak')
  }
  beam(vec(0,1.38,-.55),vec(0,3.04,-.08),.065,.07,'oak',.73)
  beam(vec(0,1.58,0),vec(0,3.29,0),.073,.068,'oak',1.07)
  for(const [y,w,z] of [[1.63,.8,.15],[2.015,1.18,.096],[2.885,.24,.1]]){
    beam(vec(-w/2,y,z),vec(w/2,y,z),.055,.128,'oak',1.06)
  }
  mesh(new T.BoxGeometry(1.08,.81,.04),paint('canvas'),0,2.45,.085)
  mesh(new T.SphereGeometry(.023,12,8),paint('oak',{color:0x996633}),0,2.94,.05)

  // Batch static geometry by pigment. Project a continuous wash onto the
  // timber in world space so the grain never restarts at a plank joint.
  const batches=new Map()
  for(const obj of [...scene.children]){
    const id=Object.keys(maps).find(k=>maps[k]===obj.material.map)
    if(!['rail','deck','pink','white','iris','branch'].includes(id))continue
    const timber=id==='deck'||id==='rail'
    if(!batches.has(id))batches.set(id,{pos:[],uv:[],rgb:[],idx:[]})
    const {pos,uv,rgb,idx}=batches.get(id)
    obj.updateMatrix()
    const {position,normal,uv:coords}=obj.geometry.attributes
    const offset=pos.length/3
    const tint=.79+vary()*.32, warmth=vary()*.24-.12
    for(let i=0;i<position.count;i++){
      const v=vec().fromBufferAttribute(position,i).applyMatrix4(obj.matrix)
      const n=vec().fromBufferAttribute(normal,i).applyQuaternion(obj.quaternion)
      pos.push(v.x,v.y,v.z)
      if(timber){
        const k=obj.material.color.r*(.86+.21*n.y+.09*n.x+.04*n.z)
        const y=v.y-deckY(v.z)
        if(id==='deck'){
          uv.push(v.x*1.72+y,v.z*.37+y)
          rgb.push(k*1.06,k*.94,k*.95)
        }else{
          uv.push(v.z*.72+v.x*.62,y*1.72+v.x*.47)
          rgb.push(k*.78,k*.95,k*.76)
        }
      }else{
        uv.push(coords.getX(i),coords.getY(i))
        rgb.push(tint+warmth,tint,tint-warmth)
      }
    }
    for(const i of obj.geometry.index.array)idx.push(i+offset)
    scene.remove(obj)
  }
  for(const [id,{pos,uv,rgb,idx}] of batches){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geometry.setIndex(idx)
    if(rgb.length)geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    const material=paint(id==='rail'?'water':id,{vertexColors:true})
    if(id!=='rail'&&id!=='deck'){
      material.alphaTest=.38
      material.side=T.DoubleSide
      const floating=id==='pink'||id==='white'
      material.customProgramCacheKey=()=>id
      material.onBeforeCompile=shader=>{
        shader.uniforms.clock=time
        shader.vertexShader='uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          float breeze=sin(clock*.91+position.x*1.6+position.z*.85);
          ${floating ? `
            transformed.y+=.009*breeze+.004*sin(position.z*6.+clock);
            transformed.x+=.022*breeze;
          ` : `
            transformed.x+=.045*breeze*${id==='branch'?'(1.-uv.y)':'uv.y'};
          `}
        `)
      }
    }
    if(id==='rail'){
      material.onBeforeCompile=shader=>{
        shader.uniforms.paintDabs={value:maps.pool}
        shader.fragmentShader='uniform sampler2D paintDabs;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          vec3 daub=texture2D(paintDabs,vMapUv*vec2(.58,1.8)).rgb;
          diffuseColor.rgb*=vec3(.69,.72,.68)+daub*.43;
          diffuseColor.rgb+=vec3(.24,.15,.035)*smoothstep(.62,.89,daub.r);
        `)
      }
    }
    if(id==='deck'){
      material.onBeforeCompile=shader=>{
        shader.uniforms.dabs={value:maps.pool}
        shader.vertexShader='varying vec3 plank;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nplank=position;')
        shader.fragmentShader='varying vec3 plank;uniform sampler2D dabs;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          vec2 q=plank.xz;
          vec3 pigment=texture2D(dabs,q*vec2(.48,1.15)).rgb;
          float light=smoothstep(.22,.85,pigment.r+.12*sin(12.*q.x-4.*q.y));
          float seam=smoothstep(.42,.5,abs(fract(q.y*5.+.5)-.5));
          float shade=exp(-length((q-vec2(-.12,.1))*vec2(1.7,3.8))*1.6);
          shade+=.65*exp(-12.*length(vec2(abs(q.x)-.45,q.y-.13)));
          diffuseColor.rgb*=vec3(.87,.86,.92)+light*vec3(.38,.31,.16)-.29*seam-.58*shade;
        `)
      }
    }
    mesh(geometry,material,0,0,0)
  }
  // One canvas grain and broken paint edge treatment for every object.
  const target=new T.WebGLRenderTarget(1,1)
  const post=new T.Scene(), flat=new T.OrthographicCamera(-1,1,1,-1,0,2)
  const uniforms={frame:{value:target.texture},gray:{value:0},pixel:{value:new T.Vector2()},bounds:{value:new T.Vector4()}}
  post.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader:`
    varying vec2 coord;
    uniform sampler2D frame;
    uniform float gray;
    uniform vec2 pixel;
    uniform vec4 bounds;
    float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
    void main(){
      vec2 p=gl_FragCoord.xy;
      float grain=hash(p)-.5;
      float stroke=hash(floor(vec2(p.x+p.y*.47,p.y)/vec2(3.,6.)))-.5;
      vec2 uv=coord+pixel*vec2(stroke+grain,grain-stroke)*1.65;
      vec3 c=texture2D(frame,uv).rgb*.74;
      c+=.13*(texture2D(frame,uv+pixel).rgb+texture2D(frame,uv-pixel).rgb);
      float lum=dot(c,vec3(.27,.65,.08));
      float keep=step(bounds.x,uv.x)*step(bounds.y,uv.y)*step(uv.x,bounds.z)*step(uv.y,bounds.w);
      c=mix(c,vec3(.61*lum),gray*(1.-keep));
      c+=grain*.055+stroke*.037;
      c*=1.-.24*dot(coord-.5,coord-.5);
      gl_FragColor=vec4(c,1.);
    }`
  })))
  let width,height
  return seconds=>{
    if(width!==innerWidth||height!==innerHeight){
      width=innerWidth;height=innerHeight
      const ratio=Math.min(devicePixelRatio,2,Math.sqrt(1850000/(width*height)))
      renderer.setSize(width*ratio,height*ratio,false)
      target.setSize(screenCanvas.width,screenCanvas.height)
      resolution.value.set(target.width,target.height)
      reflection.setSize(Math.ceil(target.width*.42),Math.ceil(target.height*.42))
      uniforms.pixel.value.set(1/target.width,1/target.height)
      camera.aspect=width/height
    }
    const aspect=camera.aspect
    const t=clamp(seconds/21)
    const u=.5-.5*Math.cos(t*Math.PI)
    const approach=smooth(.3,1,u)
    const halfHeight=Math.max(1.13,.685/aspect)
    const endZ=.105+halfHeight/.553
    const x=18*Math.pow(1-u,2.1)
    const z=9+(endZ-9)*u
    const y=2.85-1.1*smooth(0,.39,u)+1.55*smooth(.37,.79,u)-.85*smooth(.79,1,u)
    camera.position.set(x,y,z)
    camera.fov=2*Math.atan(.553+Math.max(0,.247/aspect-.553)*(1-approach))*180/Math.PI
    camera.setViewOffset(width,height,0,height*(.14*approach),width,height)
    camera.lookAt(0,2.45-4.1*(1-smooth(0,.88,u)),0)
    camera.updateMatrixWorld()
    const lo=vec(-.54,2.045,.105).project(camera)
    const hi=vec(.54,2.855,.105).project(camera)
    uniforms.bounds.value.set(lo.x+1,lo.y+1,hi.x+1,hi.y+1).multiplyScalar(.5)
    time.value=performance.now()/1000
    uniforms.gray.value=smooth(21,23.5,seconds)
    pond.visible=false
    scene.scale.y=-1
    renderer.setRenderTarget(reflection)
    renderer.render(scene,camera)
    scene.scale.y=1
    pond.visible=true
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    renderer.render(post,flat)
  }
}

async function start(){
  let draw,seconds=0
  function fallback(){
    screenCanvas.hidden=true
    still.hidden=false
    draw=t=>still.classList.toggle('last',t>0)
  }
  try{
    draw=await garden()
    draw(0)
  }catch(e){console.error(e);fallback()}
  function show(t){
    seconds=t
    draw(t)
    invitation.style.opacity=smooth(21.5,24,t)
    invitation.setAttribute('aria-hidden',String(t<21.5))
  }
  window.addEventListener('resize',()=>show(seconds))
  screenCanvas.addEventListener('webglcontextlost',()=>{fallback();show(24)})
  button.disabled=false
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let idleFrame,lastDraw=0
  function idle(now){
    if(!still.hidden||reduced.matches)return
    if(now-lastDraw>=40){
      draw(0)
      lastDraw=now
    }
    idleFrame=requestAnimationFrame(idle)
  }
  idleFrame=requestAnimationFrame(idle)
  button.onclick=()=>{
    cancelAnimationFrame(idleFrame)
    button.disabled=true
    button.classList.add('played')
    let previous
    const skip=reduced.matches||!still.hidden
    seconds=skip?24:0
    function step(now){
      const dt=previous===undefined?0:Math.min(100,now-previous)
      previous=now
      show(Math.min(24,seconds+dt/1000))
      if(seconds<24)requestAnimationFrame(step)
      else{
        button.disabled=false
        button.setAttribute('aria-label','Fahrt wiederholen')
      }
    }
    requestAnimationFrame(step)
  }
}
start()

