// 背景試算：搭軌道時先跑兩場，估計秒數和會不會卡球，不拖慢畫面
importScripts('sim.js');
onmessage = e => {
  const t = Marble.buildTrack(Marble.expand(e.data)), rs = [1, 2].map(k => Marble.race(t, k * 977));
  postMessage({ code: e.data, sec: rs.reduce((a, r) => a + r.times[r.order[0]], 0) / 2, stuck: rs.reduce((a, r) => a + r.rescues + r.times.filter(x => !x).length, 0) });
};
