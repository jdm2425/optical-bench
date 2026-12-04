import { contentBounds, editorMarkup } from './render.js';

const MIN_SCALE = .08;
const MAX_SCALE = 8;
const RULER = 23;

export class BenchCanvas {
  constructor(svg, rulers, scaleBar, zoomLabel, onResize) {
    this.svg = svg;
    this.rulers = rulers;
    this.scaleBar = scaleBar;
    this.zoomLabel = zoomLabel;
    this.onResize = onResize;
    this.center = { x: 405, y: 250 };
    this.scale = 1;
    this.observer = new ResizeObserver(() => this.onResize());
    this.observer.observe(svg);
  }

  dimensions() {
    return { width: this.svg.clientWidth, height: this.svg.clientHeight };
  }

  bounds() {
    const { width, height } = this.dimensions();
    const w = Math.max(1, width) / this.scale;
    const h = Math.max(1, height) / this.scale;
    return { x: this.center.x - w / 2, y: this.center.y - h / 2, width: w, height: h };
  }

  fromClient(clientX, clientY) {
    const bounds = this.bounds();
    const { left, top } = this.svg.getBoundingClientRect();
    return { x: bounds.x + (clientX - left) / this.scale, y: bounds.y + (clientY - top) / this.scale };
  }

  fit(project) {
    const bounds = contentBounds(project);
    const { width, height } = this.dimensions();
    this.scale = Math.max(MIN_SCALE, Math.min(1.25,
      Math.max(1, width - Math.min(116, width * .20)) / bounds.width,
      Math.max(1, height - Math.min(145, height * .26)) / bounds.height));
    this.center = { x: bounds.x + bounds.width / 2 - 9 / this.scale, y: bounds.y + bounds.height / 2 - 8 / this.scale };
  }

  zoom(factor, anchor = this.center) {
    const previous = this.scale;
    this.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, previous * factor));
    this.center = {
      x: anchor.x + (this.center.x - anchor.x) * previous / this.scale,
      y: anchor.y + (this.center.y - anchor.y) * previous / this.scale,
    };
  }

  draw(project, trace, selection, showCrop) {
    const bounds = this.bounds();
    this.svg.setAttribute('viewBox', [bounds.x, bounds.y, bounds.width, bounds.height].join(' '));
    this.svg.innerHTML = editorMarkup(project, trace, bounds, this.scale, selection, showCrop);
    this.drawRulers(project.settings.grid);
    this.zoomLabel.textContent = Math.round(this.scale * 100) + '%';
    const distance = this.scale < .22 ? 500 : this.scale < .6 ? 200 : this.scale < 1.55 ? 100 : this.scale < 3.2 ? 50 : 20;
    this.scaleBar.firstElementChild.style.width = (distance * this.scale) + 'px';
    this.scaleBar.lastElementChild.textContent = distance + ' mm';
  }

  drawRulers(visible) {
    this.rulers.hidden = !visible;
    if (!visible) {
      this.rulers.innerHTML = '';
      return;
    }
    const { width, height } = this.dimensions();
    const bounds = this.bounds();
    const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
    const major = steps.find((step) => step * this.scale >= 73) ?? 2000;
    const minor = major / 5;
    const lines = [];
    const labels = [];
    for (let index = Math.ceil(bounds.x / minor); index * minor < bounds.x + bounds.width; index++) {
      const pixel = Math.round((index * minor - bounds.x) * this.scale) + .5;
      if (pixel < RULER + 4) continue;
      const labeled = index % 5 === 0;
      lines.push('M' + pixel + ' ' + (labeled ? 15 : 19) + 'V' + RULER);
      if (labeled) labels.push('<text x="' + pixel + '" y="12" text-anchor="middle">' + Math.round(index * minor) + '</text>');
    }
    for (let index = Math.ceil(bounds.y / minor); index * minor < bounds.y + bounds.height; index++) {
      const pixel = Math.round((index * minor - bounds.y) * this.scale) + .5;
      if (pixel < RULER + 8) continue;
      const labeled = index % 5 === 0;
      lines.push('M' + (labeled ? 16 : 19) + ' ' + pixel + 'H' + RULER);
      if (labeled) labels.push('<text transform="translate(11 ' + pixel + ') rotate(-90)" text-anchor="middle">' +
        Math.round(index * minor) + '</text>');
    }
    this.rulers.setAttribute('viewBox', '0 0 ' + Math.max(1, width) + ' ' + Math.max(1, height));
    this.rulers.innerHTML = '<path d="M0 0H' + width + 'V' + RULER + 'H' + RULER + 'V' + height +
      'H0Z" fill="#f5f6fb"/><path d="M' + width + ' ' + (RULER + .5) + 'H' + (RULER + .5) + 'V' + height +
      '" stroke="#e2e6f0" fill="none"/><path d="' + lines.join('') + '" stroke="#c8cfe1"/>' +
      '<g fill="#7886a1">' + labels.join('') + '</g><text x="5" y="14" fill="#68758e">mm</text>';
  }
}
