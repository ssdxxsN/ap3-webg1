//////////////////////////////////////////////////////////////////////////////
//
//  geometry.js — procedural mesh generators
//  Each generator returns a mesh object:
//    { positions:[...], normals:[...], texcoords:[...], tangents:[...], indices:[...] }
//  All arrays are flat lists of numbers (positions/normals/tangents = xyz,
//  texcoords = uv).  Meshes are indexed for gl.drawElements.
//
//////////////////////////////////////////////////////////////////////////////

var Geometry = (function () {

    // ---- helpers ----------------------------------------------------------
    function pushVec3(arr, x, y, z) { arr.push(x, y, z); }
    function pushVec2(arr, x, y) { arr.push(x, y); }

    // Given per-vertex positions/normals/texcoords and triangle indices,
    // compute per-vertex tangents (for normal mapping).  Returns flat xyz array.
    function computeTangents(positions, normals, texcoords, indices) {
        var vcount = positions.length / 3;
        var tan1 = new Float32Array(vcount * 3); // accumulated tangents
        var tan2 = new Float32Array(vcount * 3); // accumulated bitangents

        for (var i = 0; i < indices.length; i += 3) {
            var i0 = indices[i], i1 = indices[i + 1], i2 = indices[i + 2];

            var p0x = positions[i0 * 3], p0y = positions[i0 * 3 + 1], p0z = positions[i0 * 3 + 2];
            var p1x = positions[i1 * 3], p1y = positions[i1 * 3 + 1], p1z = positions[i1 * 3 + 2];
            var p2x = positions[i2 * 3], p2y = positions[i2 * 3 + 1], p2z = positions[i2 * 3 + 2];

            var w0x = p1x - p0x, w0y = p1y - p0y, w0z = p1z - p0z;
            var w1x = p2x - p0x, w1y = p2y - p0y, w1z = p2z - p0z;

            var s0 = texcoords[i1 * 2] - texcoords[i0 * 2];
            var t0 = texcoords[i1 * 2 + 1] - texcoords[i0 * 2 + 1];
            var s1 = texcoords[i2 * 2] - texcoords[i0 * 2];
            var t1 = texcoords[i2 * 2 + 1] - texcoords[i0 * 2 + 1];

            var det = s0 * t1 - s1 * t0;
            if (Math.abs(det) < 1e-8) continue;
            var inv = 1.0 / det;

            var tx = (w0x * t1 - w1x * t0) * inv;
            var ty = (w0y * t1 - w1y * t0) * inv;
            var tz = (w0z * t1 - w1z * t0) * inv;
            var bx = (w1x * s0 - w0x * s1) * inv;
            var by = (w1y * s0 - w0y * s1) * inv;
            var bz = (w1z * s0 - w0z * s1) * inv;

            tan1[i0 * 3] += tx; tan1[i0 * 3 + 1] += ty; tan1[i0 * 3 + 2] += tz;
            tan1[i1 * 3] += tx; tan1[i1 * 3 + 1] += ty; tan1[i1 * 3 + 2] += tz;
            tan1[i2 * 3] += tx; tan1[i2 * 3 + 1] += ty; tan1[i2 * 3 + 2] += tz;

            tan2[i0 * 3] += bx; tan2[i0 * 3 + 1] += by; tan2[i0 * 3 + 2] += bz;
            tan2[i1 * 3] += bx; tan2[i1 * 3 + 1] += by; tan2[i1 * 3 + 2] += bz;
            tan2[i2 * 3] += bx; tan2[i2 * 3 + 1] += by; tan2[i2 * 3 + 2] += bz;
        }

        var tangents = new Array(vcount * 3);
        for (var v = 0; v < vcount; v++) {
            var nx = normals[v * 3], ny = normals[v * 3 + 1], nz = normals[v * 3 + 2];
            var tx = tan1[v * 3], ty = tan1[v * 3 + 1], tz = tan1[v * 3 + 2];
            // Gram-Schmidt orthogonalise tangent against normal
            var dot = nx * tx + ny * ty + nz * tz;
            tx -= nx * dot; ty -= ny * dot; tz -= nz * dot;
            var len = Math.sqrt(tx * tx + ty * ty + tz * tz);
            if (len < 1e-8) { tx = 1; ty = 0; tz = 0; len = 1; }
            tangents[v * 3] = tx / len;
            tangents[v * 3 + 1] = ty / len;
            tangents[v * 3 + 2] = tz / len;
        }
        return tangents;
    }

    function finalize(mesh) {
        mesh.tangents = computeTangents(mesh.positions, mesh.normals, mesh.texcoords, mesh.indices);
        return mesh;
    }

    // ---- plane (XZ, normal +Y) --------------------------------------------
    function plane(size, segs) {
        size = size || 1; segs = segs || 1;
        var half = size / 2;
        var positions = [], normals = [], texcoords = [], indices = [];
        for (var z = 0; z <= segs; z++) {
            for (var x = 0; x <= segs; x++) {
                var px = (x / segs) * size - half;
                var pz = (z / segs) * size - half;
                pushVec3(positions, px, 0, pz);
                pushVec3(normals, 0, 1, 0);
                pushVec2(texcoords, x / segs, z / segs);
            }
        }
        for (var r = 0; r < segs; r++) {
            for (var c = 0; c < segs; c++) {
                var a = r * (segs + 1) + c;
                var b = a + 1;
                var d = a + (segs + 1);
                var e = d + 1;
                indices.push(a, d, b, b, d, e);
            }
        }
        return finalize({ positions: positions, normals: normals, texcoords: texcoords, indices: indices });
    }

    // ---- cube (centered, faces +-X +-Y +-Z) -------------------------------
    function cube(size) {
        size = size || 1;
        var h = size / 2;
        var positions = [], normals = [], texcoords = [], indices = [];

        function face(nx, ny, nz, corners) {
            var base = positions.length / 3;
            for (var i = 0; i < 4; i++) {
                var c = corners[i];
                pushVec3(positions, c[0] * h, c[1] * h, c[2] * h);
                pushVec3(normals, nx, ny, nz);
            }
            pushVec2(texcoords, 0, 0);
            pushVec2(texcoords, 1, 0);
            pushVec2(texcoords, 1, 1);
            pushVec2(texcoords, 0, 1);
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }

        face(0, 0, 1, [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]);   // +Z
        face(0, 0, -1, [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]); // -Z
        face(1, 0, 0, [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]);    // +X
        face(-1, 0, 0, [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]); // -X
        face(0, 1, 0, [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]);    // +Y
        face(0, -1, 0, [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]); // -Y
        return finalize({ positions: positions, normals: normals, texcoords: texcoords, indices: indices });
    }

    // ---- UV sphere --------------------------------------------------------
    function sphere(radius, segs, rings) {
        radius = radius || 1; segs = segs || 32; rings = rings || 16;
        var positions = [], normals = [], texcoords = [], indices = [];
        for (var y = 0; y <= rings; y++) {
            var v = y / rings;
            var phi = v * Math.PI;
            for (var x = 0; x <= segs; x++) {
                var u = x / segs;
                var theta = u * Math.PI * 2;
                var nx = -Math.cos(theta) * Math.sin(phi);
                var ny = Math.cos(phi);
                var nz = Math.sin(theta) * Math.sin(phi);
                pushVec3(positions, nx * radius, ny * radius, nz * radius);
                pushVec3(normals, nx, ny, nz);
                pushVec2(texcoords, u, v);
            }
        }
        for (var r = 0; r < rings; r++) {
            for (var c = 0; c < segs; c++) {
                var a = r * (segs + 1) + c;
                var b = a + segs + 1;
                indices.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        return finalize({ positions: positions, normals: normals, texcoords: texcoords, indices: indices });
    }

    // ---- cylinder (Y axis, centered at origin, with caps) -----------------
    function cylinder(radius, height, segs) {
        radius = radius || 1; height = height || 1; segs = segs || 32;
        var positions = [], normals = [], texcoords = [], indices = [];
        var hh = height / 2;

        // side
        var sideBase = 0;
        for (var i = 0; i <= segs; i++) {
            var u = i / segs;
            var theta = u * Math.PI * 2;
            var x = Math.cos(theta), z = Math.sin(theta);
            pushVec3(positions, x * radius, -hh, z * radius);
            pushVec3(positions, x * radius, hh, z * radius);
            pushVec3(normals, x, 0, z);
            pushVec3(normals, x, 0, z);
            pushVec2(texcoords, u, 0);
            pushVec2(texcoords, u, 1);
        }
        for (var j = 0; j < segs; j++) {
            var a = j * 2, b = a + 1, c = a + 2, d = a + 3;
            // winding must be CCW seen from outside so back-face culling
            // keeps the outer wall (a,bottom; b,top; c,next-bottom; d,next-top)
            indices.push(a, b, c, b, d, c);
        }

        // top cap
        var topBase = positions.length / 3;
        pushVec3(positions, 0, hh, 0); pushVec3(normals, 0, 1, 0); pushVec2(texcoords, 0.5, 0.5);
        for (var k = 0; k <= segs; k++) {
            var t = k / segs; var th = t * Math.PI * 2;
            pushVec3(positions, Math.cos(th) * radius, hh, Math.sin(th) * radius);
            pushVec3(normals, 0, 1, 0);
            pushVec2(texcoords, Math.cos(th) * 0.5 + 0.5, Math.sin(th) * 0.5 + 0.5);
        }
        for (var m = 0; m < segs; m++) {
            indices.push(topBase, topBase + m + 2, topBase + m + 1);
        }

        // bottom cap
        var botBase = positions.length / 3;
        pushVec3(positions, 0, -hh, 0); pushVec3(normals, 0, -1, 0); pushVec2(texcoords, 0.5, 0.5);
        for (var n = 0; n <= segs; n++) {
            var t2 = n / segs; var th2 = t2 * Math.PI * 2;
            pushVec3(positions, Math.cos(th2) * radius, -hh, Math.sin(th2) * radius);
            pushVec3(normals, 0, -1, 0);
            pushVec2(texcoords, Math.cos(th2) * 0.5 + 0.5, Math.sin(th2) * 0.5 + 0.5);
        }
        for (var p = 0; p < segs; p++) {
            indices.push(botBase, botBase + p + 1, botBase + p + 2);
        }

        return finalize({ positions: positions, normals: normals, texcoords: texcoords, indices: indices });
    }

    // ---- torus (in XY plane, Z thickness) ---------------------------------
    function torus(majorR, minorR, majorSeg, minorSeg) {
        majorR = majorR || 1; minorR = minorR || 0.3;
        majorSeg = majorSeg || 32; minorSeg = minorSeg || 16;
        var positions = [], normals = [], texcoords = [], indices = [];
        for (var i = 0; i <= majorSeg; i++) {
            var u = i / majorSeg;
            var phi = u * Math.PI * 2;
            for (var j = 0; j <= minorSeg; j++) {
                var v = j / minorSeg;
                var theta = v * Math.PI * 2;
                var cx = Math.cos(phi) * majorR;
                var cy = Math.sin(phi) * majorR;
                var x = (majorR + minorR * Math.cos(theta)) * Math.cos(phi);
                var y = (majorR + minorR * Math.cos(theta)) * Math.sin(phi);
                var z = minorR * Math.sin(theta);
                var nx = x - cx, ny = y - cy, nz = z;
                var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
                pushVec3(positions, x, y, z);
                pushVec3(normals, nx / nl, ny / nl, nz / nl);
                pushVec2(texcoords, u, v);
            }
        }
        for (var a = 0; a < majorSeg; a++) {
            for (var b = 0; b < minorSeg; b++) {
                var p = a * (minorSeg + 1) + b;
                var q = p + minorSeg + 1;
                indices.push(p, q, p + 1, q, q + 1, p + 1);
            }
        }
        return finalize({ positions: positions, normals: normals, texcoords: texcoords, indices: indices });
    }

    return {
        plane: plane,
        cube: cube,
        sphere: sphere,
        cylinder: cylinder,
        torus: torus
    };
})();
