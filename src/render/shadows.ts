// Two shadow cascades out of plain three.js: directional light 0 = sharp map around the player, light 1 = wide map that is
// only refreshed now and then. The lighting chunk is patched once, so every lit material (ours and the workers') blends them.
import * as THREE from 'three';

/** Layers for things that only throw shadows: cheap stand-ins the camera never sees. NEAR = the sharp map, FAR = the wide one. */
export const SHADE_NEAR = 5, SHADE_FAR = 6;
export function shadeOnly<T extends THREE.Object3D>(o: T, near: boolean, far: boolean): T { o.layers.disableAll(); if (near) o.layers.enable(SHADE_NEAR); if (far) o.layers.enable(SHADE_FAR); o.castShadow = true; o.receiveShadow = false; return o; }

let done = false;
export function installCascades(): void {
  if (done) return; done = true;
  const src = THREE.ShaderChunk.lights_fragment_begin, a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), b = src.indexOf('#pragma unroll_loop_end', a), e = src.indexOf('#endif', b) + 6;
  if (a < 0 || b < 0) { console.warn('shadow cascades: unexpected three.js version'); return; }
  const own = /* glsl */`#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	{
		directionalLight = directionalLights[ 0 ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2
		if ( directLight.visible && receiveShadow ) {
			vec3 c0 = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; vec2 e0 = abs( c0.xy - 0.5 ) * 2.0; float in0 = 1.0 - smoothstep( 0.86, 0.98, max( e0.x, e0.y ) );
			if ( c0.z > 1.0 ) in0 = 0.0;
			float s = 0.0;
			if ( in0 > 0.0 ) { directionalLightShadow = directionalLightShadows[ 0 ]; s += in0 * getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] ); }
			if ( in0 < 1.0 ) {
				vec3 c1 = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w; vec2 e1 = abs( c1.xy - 0.5 ) * 2.0; float in1 = 1.0 - smoothstep( 0.8, 0.98, max( e1.x, e1.y ) );
				directionalLightShadow = directionalLightShadows[ 1 ];
				float f = in1 > 0.0 ? getShadow( directionalShadowMap[ 1 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
				s += ( 1.0 - in0 ) * mix( 1.0, f, in1 );
			}
			directLight.color *= s;
		}
		#elif defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
		directionalLightShadow = directionalLightShadows[ 0 ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		#if ( UNROLLED_LOOP_INDEX > 0 ) && ( ! defined( USE_SHADOWMAP ) || ( UNROLLED_LOOP_INDEX >= NUM_DIR_LIGHT_SHADOWS ) )
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		if ( dot( directionalLight.color, vec3( 1.0 ) ) > 0.0 && ! capyFarSun( directionalLight.color ) ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#endif
	}
	#pragma unroll_loop_end
#endif`;
  THREE.ShaderChunk.lights_fragment_begin = src.slice(0, a) + own.replace(' && ! capyFarSun( directionalLight.color )', '') + src.slice(e);
}

const _p = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Vector3();
/** The low sun with its two shadow maps. */
export class Sun {
  readonly near = new THREE.DirectionalLight(0xffffff, 1); readonly far = new THREE.DirectionalLight(0xffffff, 0);
  readonly dir = new THREE.Vector3(0, 1, 0);
  private readonly lastFar = new THREE.Vector3(1e9, 0, 0); private farAge = 0;
  constructor(readonly nearSize = 64, readonly farSize = 340) {
    for (const [l, half, range] of [[this.near, nearSize, 220], [this.far, farSize, 900]] as const) {
      l.castShadow = true; const s = l.shadow, c = s.camera; c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = range * 2; c.updateProjectionMatrix();   // three.js only does this for shadow maps it made itself
      s.bias = l === this.near ? -0.0004 : -0.0012; s.normalBias = l === this.near ? 0.06 : 0.6; s.radius = l === this.near ? 2.2 : 1.6; s.mapSize.set(l === this.near ? 2048 : 1024, l === this.near ? 2048 : 1024);
      l.matrixAutoUpdate = true; this.lean(l);
    }
    this.far.shadow.autoUpdate = false;
    this.near.shadow.camera.layers.enable(SHADE_NEAR); this.far.shadow.camera.layers.set(SHADE_FAR);
  }
  addTo(scene: THREE.Scene): void { scene.add(this.near, this.near.target, this.far, this.far.target); }
  set(dir: THREE.Vector3, color: THREE.ColorRepresentation, intensity: number): void { this.dir.copy(dir).normalize(); this.near.color.set(color); this.near.intensity = intensity; this.far.color.set(0); this.far.intensity = 0; this.refresh(); }
  shadowSize(px: number): void { const s = this.near.shadow; if (s.mapSize.x === px) return; s.mapSize.set(px, px); s.map?.depthTexture?.dispose(); s.map?.dispose(); this.lean(this.near); }
  /** Only the depth is ever read. three.js would add a colour picture of the same size, so the target is made here with the smallest format. */
  private lean(l: THREE.DirectionalLight): void {
    const s = l.shadow, m = new THREE.WebGLRenderTarget(s.mapSize.x, s.mapSize.y, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), d = m.depthTexture = new THREE.DepthTexture(s.mapSize.x, s.mapSize.y, THREE.UnsignedIntType);
    d.name = `${l.name}.shadowMap`; d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; s.map = m;
  }
  refresh(): void { this.lastFar.set(1e9, 0, 0); }
  private place(l: THREE.DirectionalLight, center: THREE.Vector3, half: number, dist: number): void {
    // move in whole texels so that edges do not crawl
    const texel = half * 2 / l.shadow.mapSize.x; _r.set(0, 1, 0).cross(this.dir).normalize(); _u.crossVectors(this.dir, _r);
    const a = Math.round(center.dot(_r) / texel) * texel, b = Math.round(center.dot(_u) / texel) * texel, c = center.dot(this.dir);
    _p.set(0, 0, 0).addScaledVector(_r, a).addScaledVector(_u, b).addScaledVector(this.dir, c);
    l.target.position.copy(_p); l.position.copy(_p).addScaledVector(this.dir, dist); l.target.updateMatrixWorld(); l.updateMatrixWorld();
  }
  /** focus = what the camera looks at, forward = travel direction on the ground */
  update(focus: THREE.Vector3, forward: THREE.Vector3): void {
    _c.copy(focus).addScaledVector(forward, this.nearSize * 0.62); this.place(this.near, _c, this.nearSize, 220);
    _c.copy(focus).addScaledVector(forward, this.farSize * 0.55);
    if (_c.distanceToSquared(this.lastFar) > 45 * 45 || ++this.farAge > 600) { this.lastFar.copy(_c); this.farAge = 0; this.place(this.far, _c, this.farSize, 700); this.far.shadow.needsUpdate = true; }
  }
  dispose(): void { this.near.dispose(); this.far.dispose(); }
}
