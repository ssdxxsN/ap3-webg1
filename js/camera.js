//////////////////////////////////////////////////////////////////////////////
//
//  camera.js — orbit camera (mouse drag to rotate, wheel to zoom,
//  right-drag to pan).  Produces view / projection matrices with MV.js.
//
//////////////////////////////////////////////////////////////////////////////

var Camera = (function () {

    var state = {
        yaw: 35,          // degrees, around Y
        pitch: 22,        // degrees, from horizontal
        distance: 13,
        target: [0, 1.2, 0],
        fovy: 50,
        near: 0.1,
        far: 200,
        autoRotate: false,
        autoSpeed: 6      // deg / sec
    };

    function getEye() {
        var y = radians(state.yaw);
        var p = radians(state.pitch);
        var cp = Math.cos(p);
        return [
            state.target[0] + state.distance * cp * Math.sin(y),
            state.target[1] + state.distance * Math.sin(p),
            state.target[2] + state.distance * cp * Math.cos(y)
        ];
    }

    function getViewMatrix() {
        var e = getEye();
        return lookAt(vec3(e[0], e[1], e[2]),
            vec3(state.target[0], state.target[1], state.target[2]),
            vec3(0, 1, 0));
    }

    function getProjectionMatrix(aspect) {
        return perspective(state.fovy, aspect, state.near, state.far);
    }

    function update(dt) {
        if (state.autoRotate) state.yaw += state.autoSpeed * dt;
    }

    function orbit(dx, dy) {
        state.yaw -= dx * 0.4;
        state.pitch += dy * 0.4;
        if (state.pitch > 89) state.pitch = 89;
        if (state.pitch < -89) state.pitch = -89;
    }

    function zoom(delta) {
        state.distance *= (delta > 0) ? 1.1 : 0.9;
        if (state.distance < 2) state.distance = 2;
        if (state.distance > 40) state.distance = 40;
    }

    function pan(dx, dy) {
        // move target perpendicular to view direction
        var y = radians(state.yaw);
        var right = [Math.cos(y), 0, -Math.sin(y)];
        var fwd = [Math.sin(y), 0, Math.cos(y)];
        var s = state.distance * 0.0015;
        state.target[0] += (-right[0] * dx + fwd[0] * dy) * s;
        state.target[1] += dy * s * 0.6;
        state.target[2] += (-right[2] * dx + fwd[2] * dy) * s;
    }

    return {
        state: state,
        getEye: getEye,
        getViewMatrix: getViewMatrix,
        getProjectionMatrix: getProjectionMatrix,
        update: update,
        orbit: orbit,
        zoom: zoom,
        pan: pan
    };
})();
