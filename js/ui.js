//////////////////////////////////////////////////////////////////////////////
//
//  ui.js — control panel wiring.  Reads / mutates App.State and the
//  selected object's material in place; the render loop picks changes up
//  on the next frame.
//
//////////////////////////////////////////////////////////////////////////////

var UI = (function () {

    function $(id) { return document.getElementById(id); }

    function rgbToHex(rgb) {
        var h = function (v) { var n = Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16); return n.length < 2 ? '0' + n : n; };
        return '#' + h(rgb[0]) + h(rgb[1]) + h(rgb[2]);
    }
    function hexToRgb(hex) {
        var n = parseInt(hex.slice(1), 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }

    function makeRow(labelText, controlEl, outputEl) {
        var row = document.createElement('div');
        row.className = 'row';
        var lab = document.createElement('span'); lab.className = 'lab'; lab.textContent = labelText;
        row.appendChild(lab);
        row.appendChild(controlEl);
        if (outputEl) row.appendChild(outputEl);
        return row;
    }

    function makeSlider(min, max, step, value, onChange) {
        var r = document.createElement('input');
        r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = value;
        var out = document.createElement('output'); out.textContent = value;
        r.addEventListener('input', function () {
            var v = parseFloat(r.value); out.textContent = v; onChange(v);
        });
        return { el: r, out: out };
    }

    function makeColor(value, onChange) {
        var c = document.createElement('input');
        c.type = 'color'; c.value = rgbToHex(value);
        c.addEventListener('input', function () { onChange(hexToRgb(c.value)); });
        return c;
    }

    function makeToggle(labelText, checked, onChange) {
        var lbl = document.createElement('label'); lbl.className = 'switch-row';
        var span = document.createElement('span'); span.textContent = labelText;
        var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = checked;
        var sw = document.createElement('span'); sw.className = 'switch';
        cb.addEventListener('change', function () { onChange(cb.checked); });
        lbl.appendChild(span); lbl.appendChild(cb); lbl.appendChild(sw);
        return lbl;
    }

    // ----------------------------- dynamic material panel for selection ----
    function buildMaterialPanel(obj) {
        var host = $('materialPanel');
        host.innerHTML = '';
        if (!obj) { host.innerHTML = '<div style="color:var(--muted);font-size:12px">点击场景中的物体以选中并调参</div>'; return; }
        var m = obj.mat;

        var kd = makeSlider('0', '1', '0.01', m.kd[0], function (v) { m.kd[0] = v; }); // placeholder, replaced below
        // diffuse color
        host.appendChild(makeRow('漫反射色', makeColor(m.kd, function (v) { m.kd = v; })));
        host.appendChild(makeRow('环境色', makeColor(m.ka, function (v) { m.ka = v; })));
        host.appendChild(makeRow('镜面色', makeColor(m.ks, function (v) { m.ks = v; })));

        var shin = makeSlider(1, 256, 1, m.shininess, function (v) { m.shininess = v; });
        host.appendChild(makeRow('高光指数', shin.el, shin.out));
        var amb = makeSlider(0, 2, 0.01, m.ambient, function (v) { m.ambient = v; });
        host.appendChild(makeRow('环境强度', amb.el, amb.out));
        var spc = makeSlider(0, 2, 0.01, m.spec, function (v) { m.spec = v; });
        host.appendChild(makeRow('镜面强度', spc.el, spc.out));
        var op = makeSlider(0.05, 1, 0.01, m.opacity, function (v) { m.opacity = v; });
        host.appendChild(makeRow('不透明度', op.el, op.out));
        var refl = makeSlider(0, 1, 0.01, m.reflectivity, function (v) { m.reflectivity = v; });
        host.appendChild(makeRow('反射率', refl.el, refl.out));

        if (obj.texture) host.appendChild(makeToggle('启用纹理贴图', obj.useTexture, function (c) { obj.useTexture = c; }));
        host.appendChild(makeToggle('启用法线贴图', obj.useNormalMap, function (c) { obj.useNormalMap = c; }));
        if (obj.useEnvMap || obj.reflectivity > 0) host.appendChild(makeToggle('启用环境反射', obj.useEnvMap, function (c) { obj.useEnvMap = c; }));
    }

    function updateLabels() {
        var S = App.State;
        var names = ['Phong', 'Blinn-Phong', 'Toon'];
        var lbl = S.splitCompare
            ? '分屏对比：Phong | ' + names[S.compareVariant]
            : names[S.shadingModel] + ' · 3D VIEW';
        $('viewLabel').textContent = lbl;
        var div = $('divider');
        if (S.splitCompare) div.classList.remove('hidden'); else div.classList.add('hidden');
        var cmpRow = $('compareRow');
        cmpRow.style.display = S.splitCompare ? '' : 'none';
    }

    function onSelect(obj) {
        $('selectedName').textContent = obj ? ('已选中：' + obj.name) : '未选中';
        buildMaterialPanel(obj);
    }

    function refresh() {
        var S = App.State;
        $('ambientOn').checked = S.ambientOn;
        $('diffuseOn').checked = S.diffuseOn;
        $('specularOn').checked = S.specularOn;
        $('shadingModel').value = String(S.shadingModel);
        $('splitCompare').checked = S.splitCompare;
        $('compareVariant').value = String(S.compareVariant);
        $('shadowsOn').checked = S.shadowsOn;
        $('texturesOn').checked = S.texturesOn;
        $('normalMapOn').checked = S.normalMapOn;
        $('envMapOn').checked = S.envMapOn;
        updateLabels();
    }

    function init() {
        var S = App.State;

        function chk(id, key) { $(id).addEventListener('change', function () { S[key] = this.checked; updateLabels(); }); }
        chk('ambientOn', 'ambientOn'); chk('diffuseOn', 'diffuseOn'); chk('specularOn', 'specularOn');
        chk('shadowsOn', 'shadowsOn'); chk('texturesOn', 'texturesOn');
        chk('normalMapOn', 'normalMapOn'); chk('envMapOn', 'envMapOn');
        chk('splitCompare', 'splitCompare');
        $('compareVariant').addEventListener('change', function () { S.compareVariant = parseInt(this.value); updateLabels(); });
        $('shadingModel').addEventListener('change', function () { S.shadingModel = parseInt(this.value); S.splitCompare = false; $('splitCompare').checked = false; updateLabels(); });

        $('dirInt').addEventListener('input', function () { S.dirIntensity = parseFloat(this.value); $('dirIntOut').textContent = this.value; });
        $('ptInt').addEventListener('input', function () {
            Scene.lights.point.intensity = parseFloat(this.value); $('ptIntOut').textContent = this.value;
        });
        $('ptH').addEventListener('input', function () {
            var h = parseFloat(this.value); $('ptHOut').textContent = this.value;
            Scene.lights.point.pos[1] = h;
            var marker = Scene.getObjectById(7); if (marker) marker.pos[1] = h;
        });

        $('shadowRange').addEventListener('input', function () {
            var r = parseFloat(this.value); $('shadowRangeOut').textContent = this.value;
            Scene.shadowCam.left = -r; Scene.shadowCam.right = r;
            Scene.shadowCam.bottom = -r; Scene.shadowCam.top = r;
        });
        $('shadowSize').addEventListener('change', function () {
            var sz = parseInt(this.value); $('shadowSizeOut').textContent = sz;
            App.rebuildShadow(sz);
        });

        $('autoRotate').addEventListener('change', function () { Camera.state.autoRotate = this.checked; });
        $('screenshotBtn').addEventListener('click', function () { App.screenshot(); });

        // initial selection panel
        onSelect(Scene.getObjectById(S.selectedId));
        updateLabels();
    }

    return { init: init, onSelect: onSelect, refresh: refresh };
})();
