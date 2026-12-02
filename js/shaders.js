//////////////////////////////////////////////////////////////////////////////
//
//  shaders.js — GLSL ES 1.00 shader sources (run under a WebGL2 context,
//  which remains backward compatible with #version 100).
//
//  Three programs:
//    1. main   — Phong / Blinn-Phong / Toon with texture, normal map,
//                environment reflection, shadow mapping, and an outline mode.
//    2. depth  — writes scene depth from the light's point of view (shadow pass).
//    3. pick   — renders each object in a flat id-colour (colour-coded picking).
//
//  install() injects the sources into hidden <script> tags so the textbook's
//  initShaders() can compile them.
//
//////////////////////////////////////////////////////////////////////////////

var Shaders = (function () {

    // =====================================================================
    //  1. MAIN PROGRAM
    // =====================================================================
    var mainVS = [
        "attribute vec4 aPosition;",
        "attribute vec3 aNormal;",
        "attribute vec2 aTexCoord;",
        "attribute vec3 aTangent;",
        "",
        "uniform mat4 uModelMatrix;",
        "uniform mat4 uViewMatrix;",
        "uniform mat4 uProjectionMatrix;",
        "uniform mat3 uNormalMatrix;",
        "uniform mat4 uLightSpaceMatrix;",
        "uniform vec3 uViewPos;",
        "uniform float uOutline;",
        "",
        "varying vec3 vWorldPos;",
        "varying vec3 vNormal;",
        "varying vec2 vTexCoord;",
        "varying vec4 vLightSpacePos;",
        "varying vec3 vTangent;",
        "varying vec3 vViewDir;",
        "",
        "void main() {",
        "    vec3 pos = aPosition.xyz + aNormal * uOutline;",
        "    vec4 worldPos = uModelMatrix * vec4(pos, 1.0);",
        "    vWorldPos = worldPos.xyz;",
        "    vNormal = normalize(uNormalMatrix * aNormal);",
        "    vTangent = normalize(uNormalMatrix * aTangent);",
        "    vTexCoord = aTexCoord;",
        "    vLightSpacePos = uLightSpaceMatrix * worldPos;",
        "    vViewDir = uViewPos - worldPos.xyz;",
        "    gl_Position = uProjectionMatrix * uViewMatrix * worldPos;",
        "}"
    ].join("\n");

    var mainFS = [
        "precision highp float;",
        "",
        "varying vec3 vWorldPos;",
        "varying vec3 vNormal;",
        "varying vec2 vTexCoord;",
        "varying vec4 vLightSpacePos;",
        "varying vec3 vTangent;",
        "varying vec3 vViewDir;",
        "",
        "uniform sampler2D uTexture;",
        "uniform sampler2D uNormalMap;",
        "uniform samplerCube uEnvMap;",
        "uniform sampler2D uShadowMap;",
        "",
        "uniform vec3 uKa;",
        "uniform vec3 uKd;",
        "uniform vec3 uKs;",
        "uniform float uShininess;",
        "uniform float uAmbientStrength;",
        "uniform float uSpecStrength;",
        "uniform float uReflectivity;",
        "",
        "uniform int uAmbientOn;",
        "uniform int uDiffuseOn;",
        "uniform int uSpecularOn;",
        "uniform int uUseTexture;",
        "uniform int uUseNormalMap;",
        "uniform int uUseEnvMap;",
        "uniform int uShadowsOn;",
        "uniform int uReceiveShadow;",
        "uniform int uShadingModel;",   // 0 Phong, 1 Blinn-Phong, 2 Toon
        "uniform float uOpacity;",
        "uniform vec2 uTexRepeat;",       // per-axis tiling so long walls keep square bricks
        "uniform vec3 uOutlineColor;",
        "uniform float uOutline;",
        "uniform int uEmissiveOn;",
        "uniform vec3 uEmissiveColor;",
        "",
        "uniform vec3 uLightDir;",      // direction TO the directional light
        "uniform vec3 uLightColor;",
        "uniform vec3 uPointPos;",
        "uniform vec3 uPointColor;",
        "uniform float uPointIntensity;",
        "uniform float uPointLinear;",
        "uniform float uPointQuad;",
        "",
        "uniform vec2 uShadowMapSize;",
        "",
        "float calcShadow(vec4 lightSpacePos, vec3 N, vec3 L) {",
        "    vec3 proj = lightSpacePos.xyz / lightSpacePos.w;",
        "    proj = proj * 0.5 + 0.5;",
        "    if (proj.z > 1.0 || proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0) return 0.0;",
        "    float currentDepth = proj.z;",
        "    float bias = max(0.0015 * (1.0 - dot(N, L)), 0.0003);",
        "    float shadow = 0.0;",
        "    vec2 texel = 1.0 / uShadowMapSize;",
        "    for (int x = -1; x <= 1; x++) {",
        "        for (int y = -1; y <= 1; y++) {",
        "            float pcf = texture2D(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel).r;",
        "            shadow += (currentDepth - bias > pcf) ? 1.0 : 0.0;",
        "        }",
        "    }",
        "    return shadow / 9.0;",
        "}",
        "",
        "void main() {",
        "    if (uOutline > 0.0) { gl_FragColor = vec4(uOutlineColor, 1.0); return; }",
        "    if (uEmissiveOn == 1) { gl_FragColor = vec4(pow(uEmissiveColor, vec3(1.0/2.2)), 1.0); return; }",
        "",
        "    vec3 baseColor = uKd;",
        "    if (uUseTexture == 1) baseColor *= texture2D(uTexture, vTexCoord * uTexRepeat).rgb;",
        "",
        "    vec3 N = normalize(vNormal);",
        "    if (uUseNormalMap == 1) {",
        "        vec3 T = normalize(vTangent);",
        "        T = normalize(T - dot(T, N) * N);",
        "        vec3 B = cross(N, T);",
        "        mat3 TBN = mat3(T, B, N);",
        "        vec3 nm = texture2D(uNormalMap, vTexCoord * uTexRepeat).rgb * 2.0 - 1.0;",
        "        N = normalize(TBN * nm);",
        "    }",
        "    vec3 V = normalize(vViewDir);",
        "",
        "    // --- directional light ---",
        "    vec3 L = normalize(uLightDir);",
        "    float NdotL = max(dot(N, L), 0.0);",
        "    float dirDiff;",
        "    if (uShadingModel == 2) {",
        "        float bands = 4.0;",
        "        dirDiff = floor(NdotL * bands) / bands;",
        "    } else {",
        "        dirDiff = NdotL;",
        "    }",
        "    vec3 R = reflect(-L, N);",
        "    float specVal;",
        "    if (uShadingModel == 1) {",
        "        vec3 H = normalize(L + V);",
        "        specVal = pow(max(dot(N, H), 0.0), uShininess * 4.0);",
        "    } else {",
        "        specVal = pow(max(dot(R, V), 0.0), uShininess);",
        "    }",
        "    if (uShadingModel == 2) specVal = (specVal > 0.5) ? 1.0 : 0.0;",
        "",
        "    float shadow = 0.0;",
        "    if (uShadowsOn == 1 && uReceiveShadow == 1) shadow = calcShadow(vLightSpacePos, N, L);",
        "    float lit = 1.0 - shadow;",
        "",
        "    vec3 ambient = uKa * uAmbientStrength * baseColor;",
        "    vec3 diffuse = baseColor * dirDiff * uLightColor;",
        "    vec3 specular = uKs * specVal * uLightColor * uSpecStrength;",
        "",
        "    // --- point light ---",
        "    vec3 toP = uPointPos - vWorldPos;",
        "    float dist = length(toP);",
        "    vec3 pL = toP / max(dist, 0.0001);",
        "    float pNdotL = max(dot(N, pL), 0.0);",
        "    float pDiff = (uShadingModel == 2) ? floor(pNdotL * 4.0) / 4.0 : pNdotL;",
        "    vec3 pR = reflect(-pL, N);",
        "    float pSpec = (uShadingModel == 1)",
        "        ? pow(max(dot(N, normalize(pL + V)), 0.0), uShininess * 4.0)",
        "        : pow(max(dot(pR, V), 0.0), uShininess);",
        "    if (uShadingModel == 2) pSpec = (pSpec > 0.5) ? 1.0 : 0.0;",
        "    float att = 1.0 / (1.0 + uPointLinear * dist + uPointQuad * dist * dist);",
        "    vec3 pDiffuse = baseColor * pDiff * uPointColor * uPointIntensity * att;",
        "    vec3 pSpecular = uKs * pSpec * uPointColor * uPointIntensity * uSpecStrength * att;",
        "",
        "    vec3 color = vec3(0.0);",
        "    if (uAmbientOn == 1) color += ambient;",
        "    if (uDiffuseOn == 1) color += lit * diffuse + pDiffuse;",
        "    if (uSpecularOn == 1) color += lit * specular + pSpecular;",
        "",
        "    // --- environment reflection ---",
        "    if (uUseEnvMap == 1) {",
        "        vec3 reflDir = reflect(-V, N);",
        "        vec3 envColor = textureCube(uEnvMap, reflDir).rgb;",
        "        color = mix(color, envColor, uReflectivity);",
        "    }",
        "",
        "    color = pow(color, vec3(1.0 / 2.2));",
        "    gl_FragColor = vec4(color, uOpacity);",
        "}"
    ].join("\n");

    // =====================================================================
    //  2. DEPTH PROGRAM (shadow pass)
    // =====================================================================
    var depthVS = [
        "attribute vec4 aPosition;",
        "uniform mat4 uModelMatrix;",
        "uniform mat4 uLightSpaceMatrix;",
        "void main() {",
        "    gl_Position = uLightSpaceMatrix * uModelMatrix * aPosition;",
        "}"
    ].join("\n");

    var depthFS = [
        "precision highp float;",
        "void main() {}"
    ].join("\n");

    // =====================================================================
    //  3. PICK PROGRAM (colour-coded picking)
    // =====================================================================
    var pickVS = [
        "attribute vec4 aPosition;",
        "uniform mat4 uModelMatrix;",
        "uniform mat4 uViewMatrix;",
        "uniform mat4 uProjectionMatrix;",
        "void main() {",
        "    gl_Position = uProjectionMatrix * uViewMatrix * uModelMatrix * aPosition;",
        "}"
    ].join("\n");

    var pickFS = [
        "precision highp float;",
        "uniform vec3 uPickColor;",
        "void main() {",
        "    gl_FragColor = vec4(uPickColor, 1.0);",
        "}"
    ].join("\n");

    // inject sources into hidden <script> tags so initShaders() can load them
    function install() {
        var defs = {
            mainVS: ["x-shader/x-vertex", mainVS],
            mainFS: ["x-shader/x-fragment", mainFS],
            depthVS: ["x-shader/x-vertex", depthVS],
            depthFS: ["x-shader/x-fragment", depthFS],
            pickVS: ["x-shader/x-vertex", pickVS],
            pickFS: ["x-shader/x-fragment", pickFS]
        };
        for (var id in defs) {
            if (document.getElementById(id)) continue;
            var s = document.createElement('script');
            s.id = id;
            s.type = defs[id][0];
            s.textContent = defs[id][1];
            document.head.appendChild(s);
        }
    }

    return { install: install };
})();
