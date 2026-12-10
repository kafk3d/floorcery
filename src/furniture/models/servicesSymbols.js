import { serviceMounting } from './serviceTypes.js';

const ink = '#3f3f46',
  water = '#3477b6';
export function servicesPlanSymbol(type, w, d) {
  const mounting = serviceMounting[type];
  if (!mounting) return null;
  const r = Math.max(Math.min(w, d) / 2, 160),
    stroke = Math.max(6, r * 0.12),
    color = mounting.trade === 'plumbing' ? water : ink;
  const line = `stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" fill="none"`;
  const disc = (fill = '#fff') =>
    `<ellipse cx="0" cy="0" rx="${r}" ry="${r}" fill="${fill}" stroke="${color}" stroke-width="${stroke}"/>`;
  if (type === 'socket')
    return `<path d="M${-r} ${r * 0.35}A${r} ${r} 0 0 1 ${r} ${r * 0.35}Z" fill="#fff" stroke="${color}" stroke-width="${stroke}"/><path d="M${-r * 0.35} ${-r * 0.15}V${r * 0.2}M${r * 0.35} ${-r * 0.15}V${r * 0.2}" ${line}/>`;
  if (type === 'switch')
    return `${disc()}<path d="M${-r * 0.2} ${r * 0.45}L${r * 0.85} ${-r * 1.1}H${r * 1.25}" ${line}/>`;
  if (type === 'dataoutlet')
    return `<path d="M0 ${-r}L${r} ${r * 0.75}H${-r}Z" fill="#fff" stroke="${color}" stroke-width="${stroke}"/><path d="M${-r * 0.35} ${r * 0.25}H${r * 0.35}" ${line}/>`;
  if (type === 'sconce')
    return `<path d="M${-r} ${r * 0.35}A${r} ${r} 0 0 1 ${r} ${r * 0.35}Z" fill="#fff8e6" stroke="${color}" stroke-width="${stroke}"/><path d="M${-r * 0.5} ${-r * 0.45}L${r * 0.5} ${r * 0.3}M${r * 0.5} ${-r * 0.45}L${-r * 0.5} ${r * 0.3}" ${line}/>`;
  if (type === 'ceilinglight')
    return `${disc('#fff8e6')}<path d="M${-r * 0.7} ${-r * 0.7}L${r * 0.7} ${r * 0.7}M${r * 0.7} ${-r * 0.7}L${-r * 0.7} ${r * 0.7}" ${line}/>`;
  if (type === 'extractorfan')
    return `${disc()}<path d="M0 0C${r * 0.2} ${-r * 0.7} ${r * 0.75} ${-r * 0.55} ${r * 0.55} ${-r * 0.1}M0 0C${-r * 0.2} ${r * 0.7} ${-r * 0.75} ${r * 0.55} ${-r * 0.55} ${r * 0.1}" ${line}/>`;
  if (type === 'waterpoint')
    return `${disc('#e8f1fa')}<path d="M${-r * 0.5} 0H${r * 0.5}M0 ${-r * 0.5}V${r * 0.5}" ${line}/>`;
  return `${disc('#e8f1fa')}<path d="M${-r * 0.55} ${-r * 0.25}H${r * 0.55}M${-r * 0.55} ${r * 0.25}H${r * 0.55}" ${line}/>`;
}
