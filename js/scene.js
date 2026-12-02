//////////////////////////////////////////////////////////////////////////////
//
//  scene.js — courtyard scene definition (objects + lights + materials)
//  Each object holds its transform and material; the UI edits the currently
//  selected object's material in place.
//
//////////////////////////////////////////////////////////////////////////////

var Scene = (function () {

    // ---- model matrix from object transform (translate -> rotate -> scale)
    function buildModelMatrix(obj) {
        var m = mat4();
        m = mult(m, translate(obj.pos[0], obj.pos[1], obj.pos[2]));
        m = mult(m, rotateX(obj.rot[0]));
        m = mult(m, rotateY(obj.rot[1]));
        m = mult(m, rotateZ(obj.rot[2]));
        m = mult(m, scale(obj.scale[0], obj.scale[1], obj.scale[2]));
        return m;
    }

    function defaultMat(o) {
        return {
            ka: o.ka || [0.25, 0.25, 0.25],
            kd: o.kd || [0.8, 0.8, 0.8],
            ks: o.ks || [0.5, 0.5, 0.5],
            shininess: o.shininess || 32,
            ambient: o.ambient || 0.4,
            spec: o.spec || 0.6,
            opacity: o.opacity || 1.0,
            reflectivity: o.reflectivity || 0.0
        };
    }

    var rawObjects = [
        {
            id: 1, name: '庭院草地', mesh: 'plane',
            pos: [0, 0, 0], rot: [0, 0, 0], scale: [26, 1, 26],
            texture: 'grass', texRepeat: [8, 8],
            castShadow: false, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.2, 0.22, 0.2], kd: [1, 1, 1], ks: [0.03, 0.03, 0.03],
            shininess: 6, ambient: 0.45, spec: 0.08, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 2, name: '木箱', mesh: 'cube',
            pos: [-3.5, 1, 1.5], rot: [0, 28, 0], scale: [2, 2, 2],
            texture: 'wood', textureRepeat: 1,
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.2, 0.15, 0.1], kd: [1, 1, 1], ks: [0.3, 0.25, 0.2],
            shininess: 16, ambient: 0.4, spec: 0.4, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 3, name: '金属球', mesh: 'sphere',
            pos: [3.2, 1.4, 0.5], rot: [0, 0, 0], scale: [1.4, 1.4, 1.4],
            texture: null, textureRepeat: 1,
            castShadow: true, receiveShadow: true,
            useTexture: false, useNormalMap: false, useEnvMap: true, emissive: null,
            ka: [0.1, 0.1, 0.12], kd: [0.15, 0.16, 0.2], ks: [1, 1, 1],
            shininess: 128, ambient: 0.25, spec: 1.0, opacity: 1.0, reflectivity: 0.9
        },
        {
            id: 4, name: '石柱', mesh: 'cylinder',
            pos: [0, 0, 3.2], rot: [0, 0, 0], scale: [0.55, 3, 0.55],
            texture: null, textureRepeat: 1,
            castShadow: true, receiveShadow: true,
            useTexture: false, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.3, 0.3, 0.32], kd: [0.72, 0.7, 0.66], ks: [0.2, 0.2, 0.2],
            shininess: 12, ambient: 0.4, spec: 0.3, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 5, name: '圆环', mesh: 'torus',
            pos: [0, 1.95, 3.2], rot: [90, 0, 15], scale: [1, 1, 1],
            texture: 'paving', texRepeat: [3, 1.5],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: true, useEnvMap: false, emissive: null,
            ka: [0.2, 0.18, 0.16], kd: [0.9, 0.85, 0.8], ks: [0.6, 0.55, 0.5],
            shininess: 48, ambient: 0.4, spec: 0.7, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 6, name: '玻璃球', mesh: 'sphere',
            pos: [-0.6, 0.95, -0.8], rot: [0, 0, 0], scale: [0.95, 0.95, 0.95],
            texture: null, textureRepeat: 1,
            castShadow: false, receiveShadow: false,
            useTexture: false, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.15, 0.2, 0.25], kd: [0.4, 0.6, 0.85], ks: [1, 1, 1],
            shininess: 96, ambient: 0.5, spec: 1.0, opacity: 0.35, reflectivity: 0.0
        },
        {
            id: 7, name: '点光源标记', mesh: 'sphere',
            pos: [-2.6, 2.6, -1.4], rot: [0, 0, 0], scale: [0.22, 0.22, 0.22],
            texture: null, textureRepeat: 1,
            castShadow: false, receiveShadow: false,
            useTexture: false, useNormalMap: false, useEnvMap: false,
            emissive: [1.0, 0.75, 0.35],
            ka: [0, 0, 0], kd: [1, 0.75, 0.35], ks: [0, 0, 0],
            shininess: 1, ambient: 0, spec: 0, opacity: 1.0, reflectivity: 0.0
        },
        // ---- courtyard enclosure: brick walls on three sides, front open ----
        {
            id: 8, name: '后围墙', mesh: 'cube',
            pos: [0, 1.2, -7.6], rot: [0, 0, 0], scale: [17, 2.4, 0.5],
            texture: 'brick', texRepeat: [4.7, 0.92],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.22, 0.21, 0.2], kd: [1, 1, 1], ks: [0.05, 0.05, 0.05],
            shininess: 6, ambient: 0.4, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 9, name: '左围墙', mesh: 'cube',
            pos: [-8.4, 1.2, -1.0], rot: [0, 0, 0], scale: [0.5, 2.4, 14],
            texture: 'brick', texRepeat: [3.9, 0.92],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.22, 0.21, 0.2], kd: [1, 1, 1], ks: [0.05, 0.05, 0.05],
            shininess: 6, ambient: 0.4, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 10, name: '右围墙', mesh: 'cube',
            pos: [8.4, 1.2, -1.0], rot: [0, 0, 0], scale: [0.5, 2.4, 14],
            texture: 'brick', texRepeat: [3.9, 0.92],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.22, 0.21, 0.2], kd: [1, 1, 1], ks: [0.05, 0.05, 0.05],
            shininess: 6, ambient: 0.4, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        // ---- central stone-paved patio laid over the lawn ----
        {
            id: 11, name: '石板铺装', mesh: 'plane',
            pos: [0, 0.02, 1.0], rot: [0, 0, 0], scale: [13, 1, 10],
            texture: 'paving', texRepeat: [3.25, 2.5],
            castShadow: false, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.2, 0.2, 0.2], kd: [1, 1, 1], ks: [0.08, 0.08, 0.08],
            shininess: 10, ambient: 0.45, spec: 0.12, opacity: 1.0, reflectivity: 0.0
        },
        // ---- greenery: two trees (trunk + crown) and flowering shrubs ----
        {
            id: 12, name: '树干 A', mesh: 'cylinder',
            pos: [-6.3, 0.85, -5.6], rot: [0, 0, 0], scale: [0.22, 1.7, 0.22],
            texture: 'wood', texRepeat: [2, 3],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.18, 0.14, 0.1], kd: [0.8, 0.7, 0.6], ks: [0.05, 0.05, 0.05],
            shininess: 6, ambient: 0.4, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 13, name: '树冠 A', mesh: 'sphere',
            pos: [-6.3, 2.15, -5.6], rot: [0, 25, 0], scale: [1.25, 1.0, 1.25],
            texture: 'foliage', texRepeat: [2, 2],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.16, 0.2, 0.14], kd: [1, 1, 1], ks: [0.06, 0.06, 0.06],
            shininess: 8, ambient: 0.42, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 14, name: '树干 B', mesh: 'cylinder',
            pos: [6.3, 0.85, -5.4], rot: [0, 0, 0], scale: [0.22, 1.7, 0.22],
            texture: 'wood', texRepeat: [2, 3],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.18, 0.14, 0.1], kd: [0.8, 0.7, 0.6], ks: [0.05, 0.05, 0.05],
            shininess: 6, ambient: 0.4, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 15, name: '树冠 B', mesh: 'sphere',
            pos: [6.3, 2.1, -5.4], rot: [0, -35, 0], scale: [1.15, 0.95, 1.15],
            texture: 'foliage', texRepeat: [2, 2],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.16, 0.2, 0.14], kd: [1, 1, 1], ks: [0.06, 0.06, 0.06],
            shininess: 8, ambient: 0.42, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 16, name: '花丛 A', mesh: 'sphere',
            pos: [-3.2, 0.3, -6.2], rot: [0, 10, 0], scale: [0.85, 0.48, 0.85],
            texture: 'flower', texRepeat: [2, 1.5],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.18, 0.2, 0.16], kd: [1, 1, 1], ks: [0.06, 0.06, 0.06],
            shininess: 8, ambient: 0.45, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 17, name: '花丛 B', mesh: 'sphere',
            pos: [1.6, 0.28, -6.3], rot: [0, 40, 0], scale: [0.72, 0.42, 0.72],
            texture: 'flower', texRepeat: [2, 1.5],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.18, 0.2, 0.16], kd: [1, 1, 1], ks: [0.06, 0.06, 0.06],
            shininess: 8, ambient: 0.45, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 18, name: '花丛 C', mesh: 'sphere',
            pos: [-7.2, 0.32, -1.6], rot: [0, -20, 0], scale: [0.62, 0.44, 0.62],
            texture: 'flower', texRepeat: [2, 1.5],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.18, 0.2, 0.16], kd: [1, 1, 1], ks: [0.06, 0.06, 0.06],
            shininess: 8, ambient: 0.45, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        },
        {
            id: 19, name: '花丛 D', mesh: 'sphere',
            pos: [7.0, 0.28, -3.2], rot: [0, 60, 0], scale: [0.7, 0.4, 0.7],
            texture: 'flower', texRepeat: [2, 1.5],
            castShadow: true, receiveShadow: true,
            useTexture: true, useNormalMap: false, useEnvMap: false, emissive: null,
            ka: [0.18, 0.2, 0.16], kd: [1, 1, 1], ks: [0.06, 0.06, 0.06],
            shininess: 8, ambient: 0.45, spec: 0.1, opacity: 1.0, reflectivity: 0.0
        }
    ];

    // finalise material defaults (in case fields are missing)
    rawObjects.forEach(function (o) { o.mat = defaultMat(o); });

    var lights = {
        directional: { dir: [0.55, 1.0, 0.4], color: [1.0, 0.97, 0.9], ambient: 0.35 },
        point: {
            pos: [-2.6, 2.6, -1.4],
            color: [1.0, 0.55, 0.2],
            intensity: 2.2,
            linear: 0.12,
            quad: 0.04
        }
    };

    // shadow camera (directional light orthographic frustum) — adjustable via UI
    var shadowCam = {
        left: -10, right: 10, bottom: -10, top: 10, near: 0.5, far: 40,
        size: 2048
    };

    return {
        objects: rawObjects,
        lights: lights,
        shadowCam: shadowCam,
        buildModelMatrix: buildModelMatrix,
        getObjectById: function (id) {
            for (var i = 0; i < rawObjects.length; i++) {
                if (rawObjects[i].id === id) return rawObjects[i];
            }
            return null;
        }
    };
})();
