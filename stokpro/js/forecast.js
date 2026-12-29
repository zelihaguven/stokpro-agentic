// All stock arithmetic lives here. No page, storage or model code.

const isCount = (n) => Number.isInteger(n) && n >= 0;

/** Below 10% of the order, measured usage is noise, so the planned usage is used. */
const isEarly = (sewn, qty) => sewn * 10 < qty;

export const roundUpToPack = (n, packSize) => Math.ceil(n / packSize) * packSize;

/**
 * Returns the reason a count cannot be right, or null when it is acceptable.
 * `count.receivedAtCount` is what had been received when the count was made.
 * `previous` is the last count of an earlier day, or null.
 */
export function checkCount({ qty, material, count, previous = null }) {
  const { day, sewn, left, lost, receivedAtCount } = count;
  const unit = material.unit;
  for (const [value, name] of [[sewn, "Shirts sewn in total"], [left, `${unit[0].toUpperCase()}${unit.slice(1)} left in the box`], [lost, `${unit[0].toUpperCase()}${unit.slice(1)} lost`]]) {
    if (!isCount(value)) return `${name}: type a whole number, zero or more.`;
  }
  if (!Number.isInteger(day) || day < 1) return "The day must be 1 or more.";
  if (sewn > qty) return `The order is only ${qty} shirts.`;
  if (previous && day <= previous.day) return `Day ${previous.day} is already counted. Use a later day.`;
  if (previous && sewn < previous.sewn) {
    return `${previous.sewn} shirts were already sewn by day ${previous.day}. Enter the total so far, not just today.`;
  }
  if (left + lost > receivedAtCount) {
    return `Only ${receivedAtCount} ${unit} were received. Left and lost add up to ${left + lost}.`;
  }
  if (previous) {
    const delivered = receivedAtCount - previous.receivedAtCount;
    const foundAgain = Math.max(0, previous.lost - lost);
    if (left > previous.left + delivered + foundAgain) {
      return `There were only ${previous.left} ${unit} left on day ${previous.day}, so ${left} fits only if a delivery arrived. If day ${previous.day} was wrong, press Fix last count.`;
    }
  }
  const used = receivedAtCount - left - lost;
  const minimum = sewn * material.plannedPerShirt;
  if (used < minimum) {
    return `${sewn} shirts need at least ${minimum} ${unit}, but only ${used} are gone. Check both numbers.`;
  }
  return null;
}

/**
 * Labels that vanished since the previous count beyond what the sewing explains, when that
 * is enough to look like a typing mistake: over 5% of the order, and over twice the rate
 * so far. Labels reported as lost are not included. Null when nothing looks odd.
 */
export function suspiciousWaste({ qty, material, count, previous = null }) {
  const gone = (c) => (c ? c.receivedAtCount - c.left - c.lost : 0);
  const waste = (c) => (c ? gone(c) - c.sewn * material.plannedPerShirt : 0);
  const shirts = count.sewn - (previous?.sewn ?? 0);
  const wasted = waste(count) - waste(previous);
  const usual = previous?.sewn ? (waste(previous) / previous.sewn) * shirts : 0;
  return wasted > Math.max(qty * 0.05, 2 * usual) ? { shirts, used: gone(count) - gone(previous), wasted } : null;
}

/** Expects a count that passed checkCount. */
export function forecast({ qty, material, count, onOrder = 0 }) {
  const { received, packSize, plannedPerShirt } = material;
  const { day, sewn, left, lost, receivedAtCount } = count;
  const used = receivedAtCount - left - lost;
  const early = isEarly(sewn, qty);

  let needed;
  let lastShirt;
  if (early) {
    needed = receivedAtCount - left + Math.ceil(plannedPerShirt * (qty - sewn));
    lastShirt = sewn + Math.floor((left + received - receivedAtCount) / plannedPerShirt);
  } else {
    needed = Math.ceil((used * qty) / sewn) + lost;
    lastShirt = Math.floor(((received - lost) * sewn) / used);
  }

  const short = Math.max(0, needed - received - onOrder);
  const runsOutAt = lastShirt < qty ? lastShirt : null;
  const daysLeft = runsOutAt === null || sewn === 0 ? null : (runsOutAt - sewn) / (sewn / day);
  return { early, used, needed, short, order: roundUpToPack(short, packSize), runsOutAt, daysLeft };
}

/** True or false, or null when the sewing pace is not known yet. */
export function arrivesInTime(leadDays, { runsOutAt, daysLeft }) {
  if (runsOutAt === null) return true;
  return daysLeft === null ? null : leadDays <= daysLeft;
}

/** The same shortage as a buyer's sum: labels still needed, less what is there or coming. */
export function buyerSum({ qty, material, count, onOrder = 0 }) {
  const gone = count.receivedAtCount - count.left;
  const { needed, short } = forecast({ qty, material, count, onOrder });
  return {
    shirtsToSew: qty - count.sewn,
    toFinish: needed - gone,
    have: material.received - gone,
    onOrder,
    short,
    spoiled: gone - count.sewn * material.plannedPerShirt,
  };
}
