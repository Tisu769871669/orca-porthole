// 那颗四芒星：发送键、选模型里的每个模型、设置里的小样，画的是同一颗。
export const STAR_PATH = {
  solid: 'M0-27C1-7.5 3.4-3 18 0 3.4 3 1 7.5 0 27-1 7.5-3.4 3-18 0-3.4-3-1-7.5 0-27z',
  hollow: 'M0-22C.9-6.5 3-2.6 15 0 3 2.6.9 6.5 0 22-.9 6.5-3 2.6-15 0-3-2.6-.9-6.5 0-22z',
};

export function drawStar(g, x, y, r, color, opacity = 1) {
  g.save();
  g.translate(x, y);
  g.globalAlpha *= opacity;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, -r * 1.5);
  g.quadraticCurveTo(r * 0.1, -r * 0.1, r, 0);
  g.quadraticCurveTo(r * 0.1, r * 0.1, 0, r * 1.5);
  g.quadraticCurveTo(-r * 0.1, r * 0.1, -r, 0);
  g.quadraticCurveTo(-r * 0.1, -r * 0.1, 0, -r * 1.5);
  g.fill();
  g.restore();
}
