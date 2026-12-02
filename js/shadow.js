//////////////////////////////////////////////////////////////////////////////
//
//  shadow.js — directional-light shadow mapping.
//
//  Two-pass algorithm (textbook Ch8.8):
//    Pass 1: render the scene from the light's point of view into a depth
//            texture attached to an FBO.  Only objects with castShadow=true
//            are drawn.  The depth shader writes no colour, only depth.
//    Pass 2: render the scene normally.  Each fragment is projected into
//            light space; if its depth is greater than the stored depth
//            (plus a bias) the fragment is in shadow.  A 3x3 PCF filter
//            softens the shadow edge.
//
//////////////////////////////////////////////////////////////////////////////

var Shadow = (function () {

    var fbo = null;
    var depthTexture = null;
    var size = 2048;

    function init(gl, shadowSize) {
        size = shadowSize || 2048;
        fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

        depthTexture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, depthTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0,
            gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT,
            gl.TEXTURE_2D, depthTexture, 0);
        gl.drawBuffers([gl.NONE]);   // depth-only FBO, no colour buffer
        gl.readBuffer(gl.NONE);

        var status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        if (status !== gl.FRAMEBUFFER_COMPLETE) {
            console.error('Shadow FBO incomplete: 0x' + status.toString(16));
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // light-space = lightProjection * lightView  (model applied in shader)
    function getLightSpaceMatrix() {
        var dir = Scene.lights.directional.dir;
        var len = Math.sqrt(dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]);
        var d = [dir[0] / len, dir[1] / len, dir[2] / len];
        var target = [0, 1.2, 0];
        var dist = 22;
        var eye = [target[0] + d[0] * dist, target[1] + d[1] * dist, target[2] + d[2] * dist];
        var sc = Scene.shadowCam;
        var proj = ortho(sc.left, sc.right, sc.bottom, sc.top, sc.near, sc.far);
        var view = lookAt(vec3(eye[0], eye[1], eye[2]),
            vec3(target[0], target[1], target[2]), vec3(0, 1, 0));
        return mult(proj, view);
    }

    return {
        init: init,
        getFBO: function () { return fbo; },
        getDepthTexture: function () { return depthTexture; },
        getSize: function () { return size; },
        getLightSpaceMatrix: getLightSpaceMatrix
    };
})();
