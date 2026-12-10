export const serviceMounting = Object.freeze({
  socket: { elev: 300, h: 80, trade: 'electrical' },
  switch: { elev: 1050, h: 80, trade: 'electrical' },
  dataoutlet: { elev: 300, h: 80, trade: 'electrical' },
  sconce: { elev: 1800, h: 150, trade: 'electrical' },
  ceilinglight: { elev: 2650, h: 150, trade: 'electrical', ceiling: true },
  extractorfan: { elev: 2700, h: 100, trade: 'ventilation', ceiling: true },
  waterpoint: { elev: 500, h: 60, trade: 'plumbing' },
  drain: { elev: 0, h: 20, trade: 'plumbing' },
});
export const serviceTypes = Object.freeze(Object.keys(serviceMounting));
export const isServicePoint = (item) => Object.hasOwn(serviceMounting, item?.type);
export function mountServicePoint(item, ceilingHeight) {
  const mounting = serviceMounting[item?.type];
  if (!mounting?.ceiling || !Number.isFinite(ceilingHeight)) return item;
  item.elev = Math.max(0, Math.round(ceilingHeight - (Number(item.h) || mounting.h)));
  return item;
}
