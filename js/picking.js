//////////////////////////////////////////////////////////////////////////////
//
//  picking.js — colour-coded picking (textbook Ch3.9 idea).
//
//  A separate offscreen FBO (RGBA8 colour + depth) is sized to the canvas.
//  On a click, the scene is re-rendered with the pick program: every object
//  is drawn in a unique flat colour derived from its id.  A 1x1 readPixels
//  at the cursor recovers the id.  id 0 == background (nothing hit).
//
//////////////////////////////////////////////////////////////////////////////

var Picking = (function () {

    var fbo = null, colorTex = null, depthRb = null, width = 1, height = 1;

    function encodeId(id) {
        return [
            (id & 0xff) / 255,
            ((id >> 8) & 0xff) / 255,
            ((id >> 16) & 0xff) / 255
        ];
    }
    function decodeId(r, g, b) {
        return r + g * 256 + b * 65536;
    }

    function init(gl, w, h) {
        fbo = gl.createFramebuffer();
        resize(gl, w, h);
    }

    function resize(gl, w, h) {
        width = w; height = h;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

        if (colorTex) gl.deleteTexture(colorTex);
        colorTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, colorTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);

        if (depthRb) gl.deleteRenderbuffer(depthRb);
        depthRb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    return {
        init: init,
        resize: resize,
        getFBO: function () { return fbo; },
        encodeId: encodeId,
        decodeId: decodeId,
        getWidth: function () { return width; },
        getHeight: function () { return height; }
    };
})();
