// The part of Cairo that the cat's drawing uses, on a 2D canvas.
const TAU = Math.PI * 2;
const css = (r, g, b, a = 1) => `rgba(${r * 255},${g * 255},${b * 255},${a})`;

class RadialGradient {
    constructor(x0, y0, r0, x1, y1, r1) {
        this.circles = [x0, y0, r0, x1, y1, r1];
        this.stops = [];
    }

    addColorStopRGBA(at, r, g, b, a) {
        this.stops.push([at, css(r, g, b, a)]);
    }
}

export class Context {
    /** @param {CanvasRenderingContext2D} ctx */
    constructor(ctx) {
        this._ctx = ctx;
        this._groups = [];
        this._fresh = true; // the next arc starts a line of its own
        this._x = this._y = 0;
        ctx.beginPath();
    }

    save() { this._ctx.save(); }
    restore() { this._ctx.restore(); }
    translate(x, y) { this._ctx.translate(x, y); }
    rotate(a) { this._ctx.rotate(a); }
    scale(x, y) { this._ctx.scale(x, y); }

    newPath() {
        this._ctx.beginPath();
        this._fresh = true;
    }

    newSubPath() { this._fresh = true; }

    moveTo(x, y) {
        this._ctx.moveTo(x, y);
        this._fresh = false;
        this._x = x;
        this._y = y;
    }

    lineTo(x, y) {
        // Canvas would join it to the last point; Cairo starts afresh.
        if (this._fresh)
            this.moveTo(x, y);
        else
            this._ctx.lineTo(x, y);
    }

    curveTo(...points) {
        if (this._fresh)
            this.moveTo(points[0], points[1]);
        this._ctx.bezierCurveTo(...points);
    }

    // Always clockwise on screen from a to b, however far that is.
    arc(x, y, r, a, b) {
        while (b < a)
            b += TAU;
        if (this._fresh)
            this.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
        this._ctx.arc(x, y, r, a, b);
    }

    rectangle(x, y, w, h) {
        this._ctx.rect(x, y, w, h);
        this._fresh = true;
    }

    closePath() { this._ctx.closePath(); }

    setSourceRGB(r, g, b) { this.setSourceRGBA(r, g, b, 1); }
    setSourceRGBA(r, g, b, a) { this._ctx.fillStyle = this._ctx.strokeStyle = css(r, g, b, a); }

    setSource(gradient) {
        const g = this._ctx.createRadialGradient(...gradient.circles);
        for (const stop of gradient.stops)
            g.addColorStop(...stop);
        this._ctx.fillStyle = this._ctx.strokeStyle = g;
    }

    setLineWidth(w) { this._ctx.lineWidth = w; }
    setLineCap(cap) { this._ctx.lineCap = cap; }
    setLineJoin(join) { this._ctx.lineJoin = join; }

    fillPreserve() { this._ctx.fill(); }
    strokePreserve() { this._ctx.stroke(); }

    fill() {
        this._ctx.fill();
        this.newPath();
    }

    stroke() {
        this._ctx.stroke();
        this.newPath();
    }

    clip() {
        this._ctx.clip();
        this.newPath();
    }

    // What follows is drawn on a sheet of its own, to be faded as a whole.
    pushGroup() {
        const {canvas} = this._ctx, sheet = new OffscreenCanvas(canvas.width, canvas.height), ctx = sheet.getContext('2d');
        ctx.setTransform(this._ctx.getTransform());
        for (const key of ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'font'])
            ctx[key] = this._ctx[key];
        this._groups.push(this._ctx);
        this._ctx = ctx;
        this.newPath();
    }

    popGroupToSource() {
        this._sheet = this._ctx.canvas;
        this._ctx = this._groups.pop();
        this.newPath();
    }

    paintWithAlpha(alpha) {
        const ctx = this._ctx;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.drawImage(this._sheet, 0, 0);
        ctx.restore();
    }

    selectFontFace(family, _slant, weight) {
        this._font = `${weight} SIZE "Segoe UI", ${family === 'Sans' ? 'sans-serif' : family}`;
    }

    setFontSize(size) { this._ctx.font = this._font.replace('SIZE', `${size}px`); }

    textExtents(text) {
        const m = this._ctx.measureText(text);
        return {width: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, xBearing: -m.actualBoundingBoxLeft};
    }

    showText(text) {
        this._ctx.fillText(text, this._x, this._y);
        this.newPath();
    }
}

export default {
    Context,
    RadialGradient,
    LineCap: {BUTT: 'butt', ROUND: 'round', SQUARE: 'square'},
    LineJoin: {MITER: 'miter', ROUND: 'round', BEVEL: 'bevel'},
    FontSlant: {NORMAL: 'normal'},
    FontWeight: {NORMAL: 'normal', BOLD: 'bold'},
};
