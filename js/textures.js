//////////////////////////////////////////////////////////////////////////////
//
//  textures.js — procedural texture generation (canvas -> WebGL)
//  All textures are generated in-memory with <canvas>, so the project needs
//  no external image files and runs fully offline.
//
//////////////////////////////////////////////////////////////////////////////

var Textures = (function () {

    // ---- deterministic value noise --------------------------------------
    function hash2(x, y) {
        var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
        return n - Math.floor(n);
    }
    function smooth(t) { return t * t * (3 - 2 * t); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function valueNoise(x, y) {
        var xi = Math.floor(x), yi = Math.floor(y);
        var xf = x - xi, yf = y - yi;
        var v00 = hash2(xi, yi), v10 = hash2(xi + 1, yi);
        var v01 = hash2(xi, yi + 1), v11 = hash2(xi + 1, yi + 1);
        var u = smooth(xf), v = smooth(yf);
        return lerp(lerp(v00, v10, u), lerp(v01, v11, u), v);
    }
    function fbm(x, y, octaves) {
        var total = 0, amp = 0.5, freq = 1, max = 0;
        for (var i = 0; i < (octaves || 4); i++) {
            total += valueNoise(x * freq, y * freq) * amp;
            max += amp;
            amp *= 0.5; freq *= 2;
        }
        return total / max;
    }

    // ---- canvas helpers --------------------------------------------------
    function makeCanvas(w, h) {
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        return c;
    }
    function upload2D(gl, canvas, flip) {
        var tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip ? 1 : 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);
        return tex;
    }

    // ---- stone paving (courtyard floor) ----------------------------------
    //  Square cut-stone slabs with mortar joints, per-slab tint variation and
    //  fine granite speckle, so the courtyard floor never reads as a checkerboard.
    function paving(gl, size, tiles) {
        size = size || 512; tiles = tiles || 4;
        var cv = makeCanvas(size, size);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#3a3b3f';                    // mortar / joint colour
        ctx.fillRect(0, 0, size, size);
        var cell = size / tiles;
        for (var y = 0; y < tiles; y++) {
            for (var x = 0; x < tiles; x++) {
                var shade = 146 + Math.floor(hash2(x + 3, y + 7) * 30);
                ctx.fillStyle = 'rgb(' + shade + ',' + (shade - 5) + ',' + (shade - 12) + ')';
                ctx.fillRect(x * cell + 3, y * cell + 3, cell - 6, cell - 6);
                // a few darker pits per slab
                for (var s = 0; s < 26; s++) {
                    var nx = x * cell + 6 + hash2(x * 31 + s, y * 17) * (cell - 12);
                    var ny = y * cell + 6 + hash2(y * 29 + s, x * 13) * (cell - 12);
                    ctx.fillStyle = 'rgba(0,0,0,0.07)';
                    ctx.fillRect(nx, ny, 2, 2);
                }
            }
        }
        // fine granite noise + slow weathering
        var img = ctx.getImageData(0, 0, size, size);
        var d = img.data;
        for (var i = 0; i < d.length; i += 4) {
            var px = (i / 4) % size, py = Math.floor(i / 4 / size);
            var grain = (hash2(px * 1.7, py * 1.9) - 0.5) * 16;
            var wear = (fbm(px * 0.01, py * 0.01, 3) - 0.5) * 26;
            var n = grain + wear;
            d[i] = Math.max(0, Math.min(255, d[i] + n));
            d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
            d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
        }
        ctx.putImageData(img, 0, 0);
        return upload2D(gl, cv, true);
    }

    // ---- lawn (grass ground) ---------------------------------------------
    function grass(gl, size) {
        size = size || 512;
        var cv = makeCanvas(size, size);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#41602c';
        ctx.fillRect(0, 0, size, size);
        // patchy tone variation
        for (var i = 0; i < 900; i++) {
            var px = hash2(i, 11) * size, py = hash2(i, 12) * size;
            var r = 6 + hash2(i, 13) * 22;
            var t = hash2(i, 14);
            ctx.fillStyle = 'rgba(' + Math.floor(50 + t * 40) + ',' + Math.floor(85 + t * 55) + ',' + Math.floor(35 + t * 30) + ',0.35)';
            ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
        }
        // individual blades
        for (var b = 0; b < 14000; b++) {
            var x = hash2(b, 21) * size, y = hash2(b, 22) * size;
            var g = 90 + hash2(b, 23) * 80;
            ctx.strokeStyle = 'rgb(' + Math.floor(g * 0.55) + ',' + Math.floor(g) + ',' + Math.floor(g * 0.3) + ')';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(x, y);
            ctx.lineTo(x + (hash2(b, 24) - 0.5) * 3, y - 3 - hash2(b, 25) * 5);
            ctx.stroke();
        }
        return upload2D(gl, cv, true);
    }

    // ---- leaf clumps (tree crown) ----------------------------------------
    function foliage(gl, size) {
        size = size || 512;
        var cv = makeCanvas(size, size);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#21361a';
        ctx.fillRect(0, 0, size, size);
        for (var i = 0; i < 2600; i++) {
            var x = hash2(i, 31) * size, y = hash2(i, 32) * size;
            var r = 4 + hash2(i, 33) * 11;
            var t = hash2(i, 34);
            ctx.fillStyle = 'rgba(' + Math.floor(38 + t * 55) + ',' + Math.floor(78 + t * 80) + ',' + Math.floor(28 + t * 40) + ',0.9)';
            ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        // leaf highlights
        for (var h = 0; h < 700; h++) {
            var hx = hash2(h, 41) * size, hy = hash2(h, 42) * size;
            ctx.fillStyle = 'rgba(150,200,110,0.35)';
            ctx.beginPath(); ctx.arc(hx, hy, 2 + hash2(h, 43) * 3, 0, Math.PI * 2); ctx.fill();
        }
        return upload2D(gl, cv, true);
    }

    // ---- flowering shrub (leaves + blossom dots) -------------------------
    function flower(gl, size) {
        size = size || 512;
        var cv = makeCanvas(size, size);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#2b4620';
        ctx.fillRect(0, 0, size, size);
        for (var i = 0; i < 1800; i++) {
            var x = hash2(i, 51) * size, y = hash2(i, 52) * size;
            var r = 4 + hash2(i, 53) * 9;
            var t = hash2(i, 54);
            ctx.fillStyle = 'rgba(' + Math.floor(48 + t * 50) + ',' + Math.floor(92 + t * 70) + ',' + Math.floor(36 + t * 34) + ',0.92)';
            ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        // blossoms: pink / white / yellow clusters
        var pal = [[236, 120, 160], [255, 245, 235], [255, 208, 92], [232, 96, 112]];
        for (var f = 0; f < 420; f++) {
            var fx = hash2(f, 61) * size, fy = hash2(f, 62) * size;
            var c = pal[Math.floor(hash2(f, 63) * pal.length)];
            var rad = 2.2 + hash2(f, 64) * 2.6;
            ctx.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',0.95)';
            for (var p = 0; p < 5; p++) {
                var a = p / 5 * Math.PI * 2;
                ctx.beginPath();
                ctx.arc(fx + Math.cos(a) * rad, fy + Math.sin(a) * rad, rad * 0.75, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = 'rgba(255,240,150,0.95)';
            ctx.beginPath(); ctx.arc(fx, fy, rad * 0.6, 0, Math.PI * 2); ctx.fill();
        }
        return upload2D(gl, cv, true);
    }

    // ---- wood grain (crate) ----------------------------------------------
    function wood(gl, size) {
        size = size || 512;
        var cv = makeCanvas(size, size);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#9c6b3f';
        ctx.fillRect(0, 0, size, size);
        var img = ctx.getImageData(0, 0, size, size);
        var d = img.data;
        for (var y = 0; y < size; y++) {
            for (var x = 0; x < size; x++) {
                var grain = Math.sin(x * 0.05 + fbm(x * 0.01, y * 0.02, 4) * 12) * 0.5 + 0.5;
                var noise = fbm(x * 0.03, y * 0.06, 3);
                var shade = 120 + grain * 90 + noise * 30;
                var idx = (y * size + x) * 4;
                d[idx] = Math.min(255, shade + 30);
                d[idx + 1] = Math.min(255, shade * 0.7);
                d[idx + 2] = Math.min(255, shade * 0.4);
            }
        }
        // planks separators
        for (var px = 0; px < size; px++) {
            for (var k = 0; k < 4; k++) {
                var py = Math.floor(size / 4 * k);
                if (py < size) {
                    var ii = (py * size + px) * 4;
                    d[ii] *= 0.5; d[ii + 1] *= 0.5; d[ii + 2] *= 0.5;
                }
            }
        }
        ctx.putImageData(img, 0, 0);
        return upload2D(gl, cv, true);
    }

    // ---- brick wall ------------------------------------------------------
    function brick(gl, size) {
        size = size || 512;
        var cv = makeCanvas(size, size);
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#6b6b70'; // mortar
        ctx.fillRect(0, 0, size, size);
        var rows = 10, cols = 8;
        var bh = size / rows, bw = size / cols;
        for (var r = 0; r < rows; r++) {
            var offset = (r % 2) * (bw / 2);
            for (var c = -1; c <= cols; c++) {
                var x = c * bw + offset + 2;
                var y = r * bh + 2;
                var w = bw - 4, h = bh - 4;
                var base = 140 + Math.floor(hash2(r, c) * 40);
                ctx.fillStyle = 'rgb(' + (base + 30) + ',' + (base - 30) + ',' + (base - 60) + ')';
                ctx.fillRect(x, y, w, h);
                // brick noise
                for (var s = 0; s < 60; s++) {
                    var nx = x + hash2(r * 13 + s, c * 7) * w;
                    var ny = y + hash2(c * 17 + s, r * 5) * h;
                    ctx.fillStyle = 'rgba(0,0,0,0.08)';
                    ctx.fillRect(nx, ny, 2, 2);
                }
            }
        }
        return upload2D(gl, cv, true);
    }

    // ---- procedural normal map (bumps) -----------------------------------
    function normalMap(gl, size) {
        size = size || 512;
        // build a heightmap with fBm bumps
        var height = new Float32Array(size * size);
        for (var y = 0; y < size; y++) {
            for (var x = 0; x < size; x++) {
                height[y * size + x] = fbm(x * 0.04, y * 0.04, 5);
            }
        }
        var cv = makeCanvas(size, size);
        var ctx = cv.getContext('2d');
        var img = ctx.createImageData(size, size);
        var d = img.data;
        var strength = 12.0;
        for (var yy = 0; yy < size; yy++) {
            for (var xx = 0; xx < size; xx++) {
                var xl = height[yy * size + (xx - 1 + size) % size];
                var xr = height[yy * size + (xx + 1) % size];
                var yl = height[((yy - 1 + size) % size) * size + xx];
                var yr = height[((yy + 1) % size) * size + xx];
                var dx = (xl - xr) * strength;
                var dy = (yl - yr) * strength;
                // normal = normalize(-dx, -dy, 1)
                var nz = 1.0;
                var len = Math.sqrt(dx * dx + dy * dy + nz * nz);
                var idx = (yy * size + xx) * 4;
                d[idx] = ((-dx / len) * 0.5 + 0.5) * 255;
                d[idx + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
                d[idx + 2] = ((nz / len) * 0.5 + 0.5) * 255;
                d[idx + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return upload2D(gl, cv, true);
    }

    // ---- sky/ground cubemap (6 faces) ------------------------------------
    function drawSkyFace(ctx, size, dir) {
        // vertical gradient: horizon -> zenith
        var g = ctx.createLinearGradient(0, size, 0, 0);
        g.addColorStop(0, '#cfe3f0'); // horizon
        g.addColorStop(0.5, '#8bb8e0');
        g.addColorStop(1, '#4a7fb8'); // zenith
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);

        // distant hills near horizon (skip top/bottom faces)
        if (dir !== 'top' && dir !== 'bottom') {
            ctx.fillStyle = 'rgba(120,140,120,0.55)';
            ctx.beginPath();
            ctx.moveTo(0, size * 0.62);
            for (var x = 0; x <= size; x += 8) {
                var h = size * 0.62 - (fbm(x * 0.01, dir.charCodeAt(0), 3)) * size * 0.12;
                ctx.lineTo(x, h);
            }
            ctx.lineTo(size, size); ctx.lineTo(0, size); ctx.closePath();
            ctx.fill();
        }
        // sun disc on faces that look roughly toward +X (sun direction)
        if (dir === 'px' || dir === 'pz' || dir === 'top') {
            ctx.fillStyle = 'rgba(255,245,210,0.95)';
            ctx.beginPath();
            ctx.arc(size * 0.72, size * 0.3, size * 0.09, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,245,210,0.25)';
            ctx.beginPath();
            ctx.arc(size * 0.72, size * 0.3, size * 0.2, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    function drawGroundFace(ctx, size) {
        ctx.fillStyle = '#7a8a5a';
        ctx.fillRect(0, 0, size, size);
        for (var i = 0; i < 4000; i++) {
            var x = hash2(i, 1) * size, y = hash2(i, 2) * size;
            var v = hash2(i, 3) * 80 + 40;
            ctx.fillStyle = 'rgb(' + (v + 40) + ',' + (v + 60) + ',' + v + ')';
            ctx.fillRect(x, y, 2, 2);
        }
    }
    function cubemap(gl, size) {
        size = size || 256;
        var faces = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
        var canvases = {};
        faces.forEach(function (f) {
            var cv = makeCanvas(size, size);
            var ctx = cv.getContext('2d');
            if (f === 'ny') drawGroundFace(ctx, size);
            else drawSkyFace(ctx, size, f);
            canvases[f] = cv;
        });
        var tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        var targets = [
            gl.TEXTURE_CUBE_MAP_POSITIVE_X, gl.TEXTURE_CUBE_MAP_NEGATIVE_X,
            gl.TEXTURE_CUBE_MAP_POSITIVE_Y, gl.TEXTURE_CUBE_MAP_NEGATIVE_Y,
            gl.TEXTURE_CUBE_MAP_POSITIVE_Z, gl.TEXTURE_CUBE_MAP_NEGATIVE_Z
        ];
        for (var i = 0; i < 6; i++) {
            gl.texImage2D(targets[i], 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvases[faces[i]]);
        }
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
        return tex;
    }

    return {
        paving: paving,
        grass: grass,
        foliage: foliage,
        flower: flower,
        wood: wood,
        brick: brick,
        normalMap: normalMap,
        cubemap: cubemap
    };
})();
