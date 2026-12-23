// The scale of the CPU charts, in percent. Pure, unit tested.

const CPU_STEPS = [10, 25, 50, 100];

// The top of a CPU chart: the first step the highest sample fits under, then whole cores
// (Docker counts 100% per core). A fixed floor keeps an idle site's line at the bottom;
// scaled to its own highest sample, 0.1% looked like a full load.
export function cpuScale(values = []) {
	const highest = Math.max(0, ...values.map(Number).filter(Number.isFinite));
	return CPU_STEPS.find((step) => highest <= step) || Math.ceil(highest / 100) * 100;
}
