'use strict';
// Research-only arithmetic. No clinical thresholds or product assumptions.
// Inputs: kg, mL/h, glucose g/100 mL, hours from start of the selected window.
// Constant rates, half-open intervals [start, end). Missing data => null.
function girTimeline(weightKg, infusions, duration = 24) {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 24) return null;
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Array.isArray(infusions)) return null;
  const points = new Set([0, duration]), rows = [];
  for (const row of infusions) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
    const {rate, glucose, start, hours} = row;
    if (![rate, glucose, start, hours].every(Number.isFinite) ||
        rate < 0 || glucose < 0 || glucose > 100 || start < 0 ||
        hours < 0 || start + hours > duration || (rate > 0 && hours === 0)) return null;
    const end = start + hours;
    if (hours > 0 && end <= start) return null;
    const gir = rate * glucose * 10 / (weightKg * 60);
    if (!Number.isFinite(gir)) return null;
    points.add(start); points.add(end);
    rows.push({start, end, gir});
  }
  const times = [...points].sort((a,b)=>a-b), segments = [];
  let peak = 0, area = 0;
  for (let i=1; i<times.length; i++) {
    const start=times[i-1], end=times[i];
    const gir=rows.reduce((sum,r)=>sum+(r.start<=start && r.end>=end ? r.gir : 0),0);
    area += gir*(end-start);
    peak = Math.max(peak,gir);
    segments.push({start,end,gir});
  }
  if (!Number.isFinite(area) || !Number.isFinite(peak)) return null;
  return {peak, average:area/duration, segments};
}
module.exports={girTimeline};
