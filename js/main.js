//////////////////////////////////////////////////////////////////////////////
//
//  main.js — entry point, WebGL2 setup, render loop, input.
//
//  Render pipeline each frame:
//    1. (if shadows on) shadow pass : render depth -> shadow FBO
//    2. main pass                  : render scene (opaque -> transparent)
//                                    with optional split-screen compare
//    3. (if selection) outline pass: draw silhouette highlight
//
//  Colour-coded picking runs on demand (click), not every frame.
//
//////////////////////////////////////////////////////////////////////////////

var App = (function () {

    // ---- public / shared state (ui.js reads & mutates these) -------------
    var State = {
        ambientOn: true,
        diffuseOn: true,
        specularOn: true,
        shadowsOn: true,
        texturesOn: true,
        normalMapOn: true,
        envMapOn: true,
        shadingModel: 0,        // 0 Phong, 1 Blinn-Phong, 2 Toon
        splitCompare: false,    // E3: left=Phong, right=compareVariant
        compareVariant: 1,      // 1 Blinn, 2 Toon
        selectedId: 2,          // default selected object
        dirIntensity: 1.0
    };

    var gl, canvas, dpr;
    var programs = {}, locs = {};
    var meshCache = {};        // mesh type -> buffer object
    var textures = {};

    // ---------------------------------------------------------------- init
    function init() {
        canvas = document.getElementById('scene');
        gl = WebGLUtils.setupWebGL(canvas, { antialias: true, alpha: false });
        if (!gl) { alert('WebGL2 不可用'); return; }
        if (!gl.drawBuffers) { alert('需要 WebGL2 上下文'); return; }

        dpr = Math.min(window.devicePixelRatio || 1, 2);
        resize();
        window.addEventListener('resize', resize);

        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.clearColor(0.55, 0.72, 0.9, 1.0);

        // shaders
        Shaders.install();
        programs.main = initShaders(gl, 'mainVS', 'mainFS');
        programs.depth = initShaders(gl, 'depthVS', 'depthFS');
        programs.pick = initShaders(gl, 'pickVS', 'pickFS');
        // initShaders returns -1 on compile/link failure (which is truthy)
        if (!programs.main || programs.main === -1 ||
            !programs.depth || programs.depth === -1 ||
            !programs.pick || programs.pick === -1) return;

        cacheLocations();
        buildMeshes();
        buildTextures();

        Shadow.init(gl, Scene.shadowCam.size);
        Picking.init(gl, canvas.width, canvas.height);

        // set sampler units once (0 base texture, 1 normal, 2 env, 3 shadow)
        gl.useProgram(programs.main);
        gl.uniform1i(locs.main.uTexture, 0);
        gl.uniform1i(locs.main.uNormalMap, 1);
        gl.uniform1i(locs.main.uEnvMap, 2);
        gl.uniform1i(locs.main.uShadowMap, 3);

        bindInput();

        if (window.UI && UI.init) UI.init();

        requestAnimFrame(frame);
    }

    function resize() {
        var rect = canvas.getBoundingClientRect();
        canvas.width = Math.max(1, Math.floor(rect.width * dpr));
        canvas.height = Math.max(1, Math.floor(rect.height * dpr));
        if (Picking && Picking.resize) Picking.resize(gl, canvas.width, canvas.height);
    }

    // --------------------------------------------------------- uniform cache
    function cacheLocations() {
        function L(prog, names) {
            var o = {};
            for (var i = 0; i < names.length; i++) o[names[i]] = gl.getUniformLocation(prog, names[i]);
            return o;
        }
        locs.main = L(programs.main, [
            'uModelMatrix', 'uViewMatrix', 'uProjectionMatrix', 'uNormalMatrix',
            'uLightSpaceMatrix', 'uViewPos', 'uTexRepeat',
            'uKa', 'uKd', 'uKs', 'uShininess', 'uAmbientStrength', 'uSpecStrength',
            'uReflectivity', 'uOpacity',
            'uAmbientOn', 'uDiffuseOn', 'uSpecularOn', 'uUseTexture', 'uUseNormalMap',
            'uUseEnvMap', 'uShadowsOn', 'uReceiveShadow', 'uShadingModel',
            'uOutline', 'uOutlineColor', 'uEmissiveOn', 'uEmissiveColor',
            'uLightDir', 'uLightColor', 'uPointPos', 'uPointColor',
            'uPointIntensity', 'uPointLinear', 'uPointQuad',
            'uShadowMapSize',
            'uTexture', 'uNormalMap', 'uEnvMap', 'uShadowMap'
        ]);
        locs.depth = L(programs.depth, ['uModelMatrix', 'uLightSpaceMatrix']);
        locs.pick = L(programs.pick, ['uModelMatrix', 'uViewMatrix', 'uProjectionMatrix', 'uPickColor']);
    }

    // ------------------------------------------------------------ mesh build
    function meshBuffers(mesh) {
        var b = {
            position: gl.createBuffer(),
            normal: gl.createBuffer(),
            texcoord: gl.createBuffer(),
            tangent: gl.createBuffer(),
            index: gl.createBuffer(),
            count: mesh.indices.length
        };
        gl.bindBuffer(gl.ARRAY_BUFFER, b.position);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.positions), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.normal);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.normals), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.texcoord);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.texcoords), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.tangent);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.tangents), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.index);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.indices), gl.STATIC_DRAW);
        return b;
    }

    function buildMeshes() {
        meshCache.plane = meshBuffers(Geometry.plane(1, 1));
        meshCache.cube = meshBuffers(Geometry.cube(1));
        meshCache.sphere = meshBuffers(Geometry.sphere(1, 40, 24));
        meshCache.cylinder = meshBuffers(Geometry.cylinder(1, 1, 40));
        meshCache.torus = meshBuffers(Geometry.torus(1, 0.32, 48, 24));
        App.objects.forEach(function (o) { o.buffers = meshCache[o.mesh]; });
    }

    function bindAttribs(prog, buf) {
        var a, loc;
        loc = gl.getAttribLocation(prog, 'aPosition');
        if (loc >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.position); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); }
        loc = gl.getAttribLocation(prog, 'aNormal');
        if (loc >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.normal); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); }
        loc = gl.getAttribLocation(prog, 'aTexCoord');
        if (loc >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.texcoord); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); }
        loc = gl.getAttribLocation(prog, 'aTangent');
        if (loc >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.tangent); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); }
    }

    function buildTextures() {
        textures.paving = Textures.paving(gl, 512, 4);
        textures.grass = Textures.grass(gl, 512);
        textures.foliage = Textures.foliage(gl, 512);
        textures.flower = Textures.flower(gl, 512);
        textures.wood = Textures.wood(gl, 512);
        textures.brick = Textures.brick(gl, 512);
        textures.normalMap = Textures.normalMap(gl, 512);
        textures.cubemap = Textures.cubemap(gl, 256);
        textures.white = solidTexture(gl, 255, 255, 255);
    }
    function solidTexture(gl, r, g, b) {
        var cv = document.createElement('canvas'); cv.width = 2; cv.height = 2;
        var c = cv.getContext('2d'); c.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
        c.fillRect(0, 0, 2, 2);
        var t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return t;
    }

    // ----------------------------------------------------------- render loop
    var lastTime = performance.now();
    function frame(now) {
        var dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        Camera.update(dt);
        render();
        requestAnimFrame(frame);
    }

    function render() {
        var lightSpace = Shadow.getLightSpaceMatrix();
        gl.clearColor(0.55, 0.72, 0.9, 1.0);   // (re)set in case pick pass changed it

        // ---- pass 1: shadow ----
        if (State.shadowsOn) renderShadowPass(lightSpace);

        // ---- pass 2/3: main (split compare optional) ----
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        var w = canvas.width, h = canvas.height;

        if (State.splitCompare) {
            var half = Math.floor(w / 2);
            gl.enable(gl.SCISSOR_TEST);
            gl.viewport(0, 0, half, h); gl.scissor(0, 0, half, h);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            renderScene(lightSpace, 0);

            gl.viewport(half, 0, w - half, h); gl.scissor(half, 0, w - half, h);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            renderScene(lightSpace, State.compareVariant);
            gl.disable(gl.SCISSOR_TEST);
        } else {
            gl.viewport(0, 0, w, h);
            gl.disable(gl.SCISSOR_TEST);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            renderScene(lightSpace, State.shadingModel);
        }

        // ---- outline for selected object ----
        if (State.selectedId) {
            gl.viewport(0, 0, w, h);
            gl.disable(gl.SCISSOR_TEST);
            renderOutline(lightSpace);
        }
    }

    function renderShadowPass(lightSpace) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, Shadow.getFBO());
        gl.viewport(0, 0, Shadow.getSize(), Shadow.getSize());
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(programs.depth);
        gl.uniformMatrix4fv(locs.depth.uLightSpaceMatrix, false, flatten(lightSpace));
        gl.enable(gl.DEPTH_TEST);
        for (var i = 0; i < App.objects.length; i++) {
            var o = App.objects[i];
            if (!o.castShadow) continue;
            bindAttribs(programs.depth, o.buffers);
            gl.uniformMatrix4fv(locs.depth.uModelMatrix, false, flatten(Scene.buildModelMatrix(o)));
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.buffers.index);
            gl.drawElements(gl.TRIANGLES, o.buffers.count, gl.UNSIGNED_SHORT, 0);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function renderScene(lightSpace, shadingModel) {
        gl.useProgram(programs.main);

        var view = Camera.getViewMatrix();
        var proj = Camera.getProjectionMatrix(canvas.width / canvas.height);
        var eye = Camera.getEye();

        gl.uniformMatrix4fv(locs.main.uViewMatrix, false, flatten(view));
        gl.uniformMatrix4fv(locs.main.uProjectionMatrix, false, flatten(proj));
        gl.uniformMatrix4fv(locs.main.uLightSpaceMatrix, false, flatten(lightSpace));
        gl.uniform3fv(locs.main.uViewPos, new Float32Array(eye));

        // shared per-frame light uniforms
        var dl = Scene.lights.directional;
        gl.uniform3fv(locs.main.uLightDir, new Float32Array(dlll(dl.dir)));
        gl.uniform3fv(locs.main.uLightColor, new Float32Array(
            [dl.color[0] * State.dirIntensity, dl.color[1] * State.dirIntensity, dl.color[2] * State.dirIntensity]));
        gl.uniform2fv(locs.main.uShadowMapSize, new Float32Array([Shadow.getSize(), Shadow.getSize()]));
        var pl = Scene.lights.point;
        gl.uniform3fv(locs.main.uPointPos, new Float32Array(pl.pos));
        gl.uniform3fv(locs.main.uPointColor, new Float32Array(pl.color));
        gl.uniform1f(locs.main.uPointIntensity, pl.intensity);
        gl.uniform1f(locs.main.uPointLinear, pl.linear);
        gl.uniform1f(locs.main.uPointQuad, pl.quad);

        // bind shared textures (normal map unit1, env unit2, shadow unit3)
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.normalMap);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_CUBE_MAP, textures.cubemap);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, Shadow.getDepthTexture());
        gl.activeTexture(gl.TEXTURE0);

        // ---- opaque pass ----
        var opaque = [], transparent = [];
        for (var i = 0; i < App.objects.length; i++) {
            var o = App.objects[i];
            if (o.mat.opacity < 1.0) transparent.push(o); else opaque.push(o);
        }
        for (i = 0; i < opaque.length; i++) drawObject(opaque[i], shadingModel);

        // ---- transparent pass ----
        if (transparent.length) {
            // sort back-to-front by distance to camera
            transparent.sort(function (a, b) {
                return dist2(b.pos, eye) - dist2(a.pos, eye);
            });
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);
            for (i = 0; i < transparent.length; i++) drawObject(transparent[i], shadingModel);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
        }
    }

    function drawObject(o, shadingModel) {
        var model = Scene.buildModelMatrix(o);
        gl.uniformMatrix4fv(locs.main.uModelMatrix, false, flatten(model));
        gl.uniformMatrix3fv(locs.main.uNormalMatrix, false, flatten(normalMatrix(model)));

        var m = o.mat;
        gl.uniform3fv(locs.main.uKa, new Float32Array(m.ka));
        gl.uniform3fv(locs.main.uKd, new Float32Array(m.kd));
        gl.uniform3fv(locs.main.uKs, new Float32Array(m.ks));
        gl.uniform1f(locs.main.uShininess, m.shininess);
        gl.uniform1f(locs.main.uAmbientStrength, m.ambient);
        gl.uniform1f(locs.main.uSpecStrength, m.spec);
        gl.uniform1f(locs.main.uOpacity, m.opacity);
        gl.uniform1f(locs.main.uReflectivity, m.reflectivity);
        var rep = o.texRepeat || [o.textureRepeat || 1, o.textureRepeat || 1];
        gl.uniform2fv(locs.main.uTexRepeat, new Float32Array(rep));

        gl.uniform1i(locs.main.uAmbientOn, State.ambientOn ? 1 : 0);
        gl.uniform1i(locs.main.uDiffuseOn, State.diffuseOn ? 1 : 0);
        gl.uniform1i(locs.main.uSpecularOn, State.specularOn ? 1 : 0);
        gl.uniform1i(locs.main.uUseTexture, (o.useTexture && State.texturesOn) ? 1 : 0);
        gl.uniform1i(locs.main.uUseNormalMap, (o.useNormalMap && State.normalMapOn) ? 1 : 0);
        gl.uniform1i(locs.main.uUseEnvMap, (o.useEnvMap && State.envMapOn) ? 1 : 0);
        gl.uniform1i(locs.main.uShadowsOn, State.shadowsOn ? 1 : 0);
        gl.uniform1i(locs.main.uReceiveShadow, o.receiveShadow ? 1 : 0);
        gl.uniform1i(locs.main.uShadingModel, shadingModel);
        gl.uniform1f(locs.main.uOutline, 0);
        gl.uniform1i(locs.main.uEmissiveOn, o.emissive ? 1 : 0);
        if (o.emissive) gl.uniform3fv(locs.main.uEmissiveColor, new Float32Array(o.emissive));

        // base color texture on unit 0
        var t = (o.useTexture && State.texturesOn && o.texture) ? textures[o.texture] : textures.white;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, t);

        bindAttribs(programs.main, o.buffers);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.buffers.index);
        gl.drawElements(gl.TRIANGLES, o.buffers.count, gl.UNSIGNED_SHORT, 0);
    }

    function renderOutline(lightSpace) {
        var o = Scene.getObjectById(State.selectedId);
        if (!o) return;
        gl.useProgram(programs.main);
        var model = Scene.buildModelMatrix(o);
        gl.uniformMatrix4fv(locs.main.uModelMatrix, false, flatten(model));
        gl.uniformMatrix3fv(locs.main.uNormalMatrix, false, flatten(normalMatrix(model)));
        gl.uniformMatrix4fv(locs.main.uViewMatrix, false, flatten(Camera.getViewMatrix()));
        gl.uniformMatrix4fv(locs.main.uProjectionMatrix, false, flatten(Camera.getProjectionMatrix(canvas.width / canvas.height)));
        gl.uniform1f(locs.main.uOutline, 0.06);
        gl.uniform3fv(locs.main.uOutlineColor, new Float32Array([1.0, 0.85, 0.2]));
        gl.uniform1i(locs.main.uEmissiveOn, 0);
        gl.uniform1i(locs.main.uShadowsOn, 0);

        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-1, -1);
        gl.cullFace(gl.FRONT);
        bindAttribs(programs.main, o.buffers);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.buffers.index);
        gl.drawElements(gl.TRIANGLES, o.buffers.count, gl.UNSIGNED_SHORT, 0);
        gl.cullFace(gl.BACK);
        gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // -------------------------------------------------------------- picking
    function pickAt(clientX, clientY) {
        var rect = canvas.getBoundingClientRect();
        var x = Math.floor((clientX - rect.left) * (canvas.width / rect.width));
        var y = Math.floor((clientY - rect.top) * (canvas.height / rect.height));
        var fbY = canvas.height - y - 1;
        if (x < 0 || x >= canvas.width || fbY < 0 || fbY >= canvas.height) return;

        gl.bindFramebuffer(gl.FRAMEBUFFER, Picking.getFBO());
        gl.viewport(0, 0, Picking.getWidth(), Picking.getHeight());
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);

        gl.useProgram(programs.pick);
        gl.uniformMatrix4fv(locs.pick.uViewMatrix, false, flatten(Camera.getViewMatrix()));
        gl.uniformMatrix4fv(locs.pick.uProjectionMatrix, false, flatten(Camera.getProjectionMatrix(canvas.width / canvas.height)));

        for (var i = 0; i < App.objects.length; i++) {
            var o = App.objects[i];
            if (o.mat.opacity < 0.5) continue; // skip very transparent
            var c = Picking.encodeId(o.id);
            gl.uniform3fv(locs.pick.uPickColor, new Float32Array(c));
            gl.uniformMatrix4fv(locs.pick.uModelMatrix, false, flatten(Scene.buildModelMatrix(o)));
            bindAttribs(programs.pick, o.buffers);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.buffers.index);
            gl.drawElements(gl.TRIANGLES, o.buffers.count, gl.UNSIGNED_SHORT, 0);
        }

        var px = new Uint8Array(4);
        gl.readPixels(x, fbY, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        var id = Picking.decodeId(px[0], px[1], px[2]);
        selectObject(id);
    }

    function selectObject(id) {
        var o = (id > 0) ? Scene.getObjectById(id) : null;
        State.selectedId = o ? o.id : null;
        if (window.UI && UI.onSelect) UI.onSelect(o);
    }

    // ---------------------------------------------------------------- input
    function bindInput() {
        var dragging = false, button = 0, lastX = 0, lastY = 0, moved = 0;
        canvas.addEventListener('mousedown', function (e) {
            dragging = true; button = e.button; moved = 0;
            lastX = e.clientX; lastY = e.clientY;
            canvas.style.cursor = 'grabbing';
        });
        window.addEventListener('mousemove', function (e) {
            if (!dragging) return;
            var dx = e.clientX - lastX, dy = e.clientY - lastY;
            lastX = e.clientX; lastY = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
            if (button === 2) Camera.pan(dx, dy); else Camera.orbit(dx, dy);
        });
        window.addEventListener('mouseup', function (e) {
            if (!dragging) return;
            dragging = false;
            canvas.style.cursor = 'grab';
            if (moved < 5 && e.target === canvas) pickAt(e.clientX, e.clientY);
        });
        canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        canvas.addEventListener('wheel', function (e) {
            e.preventDefault(); Camera.zoom(e.deltaY);
        }, { passive: false });

        window.addEventListener('keydown', function (e) {
            switch (e.key) {
                case '1': State.shadingModel = 0; State.splitCompare = false; if (UI) UI.refresh(); break;
                case '2': State.shadingModel = 1; State.splitCompare = false; if (UI) UI.refresh(); break;
                case '3': State.shadingModel = 2; State.splitCompare = false; if (UI) UI.refresh(); break;
                case 'n': State.normalMapOn = !State.normalMapOn; if (UI) UI.refresh(); break;
                case 'c': State.splitCompare = !State.splitCompare; if (UI) UI.refresh(); break;
                case 'p': case 'P': screenshot(); break;
            }
        });
        canvas.style.cursor = 'grab';
    }

    function screenshot() {
        var a = document.createElement('a');
        a.download = 'ap3-screenshot.png';
        a.href = canvas.toDataURL('image/png');
        a.click();
    }

    // ------------------------------------------------------------- helpers
    function dlll(v) { var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
    function dist2(a, b) { var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]; return dx * dx + dy * dy + dz * dz; }

    // expose to ui.js
    return {
        State: State,
        objects: null,
        init: init,
        screenshot: screenshot,
        selectObject: selectObject,
        rebuildShadow: function (size) { Shadow.init(gl, size); },
        getGL: function () { return gl; },
        getCanvas: function () { return canvas; }
    };
})();

App.objects = Scene.objects;
window.addEventListener('load', App.init);
