export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function enemySurfaceDistance(player, enemy) {
  const half = enemy.size / 2;
  const nearestX = Math.max(enemy.x - half, Math.min(player.x, enemy.x + half));
  const nearestY = Math.max(enemy.y - half, Math.min(player.y, enemy.y + half));
  return { dx: nearestX - player.x, dy: nearestY - player.y, distance: Math.hypot(nearestX-player.x, nearestY-player.y) };
}

// Keep the player's circular body outside the enemy's solid square.
export function resolveEnemyCollision(player, enemy) {
  if (enemy.hp <= 0) return;
  const half = enemy.size / 2;
  const left = enemy.x - half, right = enemy.x + half;
  const top = enemy.y - half, bottom = enemy.y + half;
  const qx = Math.max(left, Math.min(player.x, right));
  const qy = Math.max(top, Math.min(player.y, bottom));
  let dx = player.x - qx, dy = player.y - qy;
  let d = Math.hypot(dx, dy);
  if (d >= player.radius) return;
  if (d > 0.0001) {
    const push = player.radius - d;
    player.x += dx / d * push;
    player.y += dy / d * push;
    return;
  }
  // If the center somehow enters the box, eject through its nearest face.
  const exits = [
    { amount: player.x - left, x: left - player.radius, y: player.y },
    { amount: right - player.x, x: right + player.radius, y: player.y },
    { amount: player.y - top, x: player.x, y: top - player.radius },
    { amount: bottom - player.y, x: player.x, y: bottom + player.radius }
  ];
  exits.sort((a, b) => a.amount - b.amount);
  player.x = exits[0].x;
  player.y = exits[0].y;
}

// Route around the enemy using a visibility graph around its expanded bounds.
export function segmentHitsRect(a, b, r) {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x-r.left], [dx, r.right-a.x], [-dy, a.y-r.top], [dy, r.bottom-a.y]]) {
    if (Math.abs(p) < 1e-8) { if (q < 0) return false; }
    else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return t1 > 0.0001 && t0 < 0.9999;
}

export function buildPath(player, enemy, destination) {
  const start = { x: player.x, y: player.y };
  if (enemy.hp <= 0) return [destination];
  const pad = player.radius + 5, half = enemy.size / 2;
  const rect = { left: enemy.x-half-pad, right: enemy.x+half+pad, top: enemy.y-half-pad, bottom: enemy.y+half+pad };
  if (!segmentHitsRect(start, destination, rect)) return [destination];
  const margin = 3;
  const nodes = [start, destination,
    {x:rect.left-margin,y:rect.top-margin}, {x:rect.right+margin,y:rect.top-margin},
    {x:rect.right+margin,y:rect.bottom+margin}, {x:rect.left-margin,y:rect.bottom+margin}];
  const n = nodes.length, dist = Array(n).fill(Infinity), prev = Array(n).fill(-1), used = Array(n).fill(false);
  dist[0] = 0;
  for (let k=0;k<n;k++) {
    let u=-1;
    for(let i=0;i<n;i++) if(!used[i] && (u<0 || dist[i]<dist[u])) u=i;
    if(u<0 || !Number.isFinite(dist[u])) break;
    if(u===1) break;
    used[u]=true;
    for(let v=0;v<n;v++) {
      if(v===u || used[v] || segmentHitsRect(nodes[u],nodes[v],rect)) continue;
      const nd=dist[u]+distance(nodes[u],nodes[v]);
      if(nd<dist[v]) { dist[v]=nd; prev[v]=u; }
    }
  }
  if (!Number.isFinite(dist[1])) return [destination];
  const route=[]; let at=1;
  while(at>0) { route.push(nodes[at]); at=prev[at]; if(at<0) return [destination]; }
  route.reverse();
  return route;
}

export function attackApproachPoint(player, enemy, range) {
  const half=enemy.size/2;
  const qx=Math.max(enemy.x-half,Math.min(player.x,enemy.x+half));
  const qy=Math.max(enemy.y-half,Math.min(player.y,enemy.y+half));
  let dx=player.x-qx,dy=player.y-qy,d=Math.hypot(dx,dy);
  if(d<0.001) { dx=player.x-enemy.x;dy=player.y-enemy.y;d=Math.hypot(dx,dy)||1; }
  const offset=player.radius+range-12;
  return {x:qx+dx/d*offset,y:qy+dy/d*offset};
}
