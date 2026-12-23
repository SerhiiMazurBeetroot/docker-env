import assert from "node:assert/strict";
import test from "node:test";
import { cpuScale } from "../app/lib/chart.js";

test("an idle site's CPU chart keeps a 10% scale", () => {
	assert.equal(cpuScale([]), 10);
	assert.equal(cpuScale([0, 0]), 10);
	assert.equal(cpuScale([0.1, 0.1]), 10);
	assert.equal(cpuScale([10]), 10);
});

test("the scale grows in steps, then by whole cores", () => {
	assert.equal(cpuScale([1, 10.5]), 25);
	assert.equal(cpuScale([26]), 50);
	assert.equal(cpuScale([99.9]), 100);
	assert.equal(cpuScale([100.1]), 200);
	assert.equal(cpuScale([240, 3]), 300);
});

test("samples that are not numbers do not break the scale", () => {
	assert.equal(cpuScale([undefined, NaN, 30]), 50);
});
