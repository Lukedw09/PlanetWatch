import { describe, expect, it } from "vitest";
import {
  compassHeadingFromAlpha,
  earthAlphaDeg,
  formatTiltCue,
  formatTurnCue,
  isLockedOn,
  pointingFromOrientation,
  pointingFromSample,
  shortestAngleDelta,
  smoothAngle,
  tiltCue,
  turnCue,
} from "../src/skyFinder";

describe("azimuth turn delta", () => {
  it("takes the short way across the 0°/360° wrap", () => {
    expect(shortestAngleDelta(10, 350)).toBeCloseTo(-20, 6);
    expect(shortestAngleDelta(350, 10)).toBeCloseTo(20, 6);
    expect(shortestAngleDelta(0, 180)).toBeCloseTo(180, 6);
    expect(shortestAngleDelta(90, 90)).toBeCloseTo(0, 6);
  });

  it("reports turn left, turn right, and aligned, including across north", () => {
    expect(turnCue(10, 350)).toEqual({ kind: "left", degrees: 20 });
    expect(turnCue(350, 10)).toEqual({ kind: "right", degrees: 20 });
    expect(turnCue(40, 58)).toEqual({ kind: "right", degrees: 18 });
    expect(turnCue(80, 38)).toEqual({ kind: "left", degrees: 42 });
    expect(turnCue(12, 14)).toEqual({ kind: "aligned" });
    expect(formatTurnCue(turnCue(40, 58))).toBe("Turn right 18°");
    expect(formatTurnCue(turnCue(80, 38))).toBe("Turn left 42°");
    expect(formatTurnCue(turnCue(12, 14))).toBe("Aligned");
  });
});

describe("W3C DeviceOrientation pointing", () => {
  it("reads 0° altitude with the phone upright facing the horizon", () => {
    const north = pointingFromOrientation(0, 90, 0);
    expect(north.altitudeDeg).toBeCloseTo(0, 5);
    expect(north.headingDeg).toBeCloseTo(0, 5);

    const east = pointingFromOrientation(270, 90, 0);
    expect(east.altitudeDeg).toBeCloseTo(0, 5);
    expect(east.headingDeg).toBeCloseTo(90, 5);
  });

  it("reads +45° when the upright phone is tilted 45° up", () => {
    const pose = pointingFromOrientation(0, 135, 0);
    expect(pose.altitudeDeg).toBeCloseTo(45, 5);
    expect(pose.headingDeg).toBeCloseTo(0, 5);
  });

  it("reads +90° when the phone is flat screen-down, camera at zenith", () => {
    const pose = pointingFromOrientation(0, 180, 0);
    expect(pose.altitudeDeg).toBeCloseTo(90, 5);
  });

  it("reads a negative altitude when the camera is tilted down", () => {
    const pose = pointingFromOrientation(0, 45, 0);
    expect(pose.altitudeDeg).toBeCloseTo(-45, 5);
    expect(pose.altitudeDeg).toBeLessThan(0);
  });

  it("converts iOS webkitCompassHeading into the same earth-frame pointing", () => {
    expect(earthAlphaDeg({ alpha: 12, beta: 90, gamma: 0, webkitCompassHeading: 90 })).toBe(270);
    const pose = pointingFromSample({
      alpha: 12,
      beta: 90,
      gamma: 0,
      webkitCompassHeading: 90,
    });
    expect(pose?.headingDeg).toBeCloseTo(90, 5);
    expect(pose?.altitudeDeg).toBeCloseTo(0, 5);
  });

  it("maps alpha to a compass heading and adjusts for screen orientation", () => {
    expect(compassHeadingFromAlpha(0)).toBe(0);
    expect(compassHeadingFromAlpha(270)).toBe(90);
    expect(compassHeadingFromAlpha(0, 90)).toBe(270);
  });
});

describe("lock-on threshold", () => {
  it("locks only when the planet is above the horizon and both axes are within ±5°", () => {
    expect(isLockedOn(50, 30, 52, 34)).toBe(true);
    expect(isLockedOn(50, 30, 56, 34)).toBe(false);
    expect(isLockedOn(50, 30, 52, 36)).toBe(false);
    expect(isLockedOn(10, 20, 350, 20)).toBe(false);
    expect(isLockedOn(2, 20, 358, 22)).toBe(true);
    expect(isLockedOn(50, 30, 52, -4)).toBe(false);
    expect(isLockedOn(50, -2, 50, -2)).toBe(false);
  });

  it("describes tilt cues around the horizon", () => {
    expect(formatTiltCue(tiltCue(10, 22))).toBe("Tilt up 12°");
    expect(formatTiltCue(tiltCue(20, 12))).toBe("Tilt down 8°");
    expect(formatTiltCue(tiltCue(18, 20))).toBe("On target");
  });
});

describe("heading smoothing", () => {
  it("crosses 359° to 0° without jumping the long way", () => {
    const next = smoothAngle(359, 1, 0.5);
    expect(next).toBeCloseTo(0, 6);
    expect(Math.abs(shortestAngleDelta(359, next))).toBeLessThan(2);
    expect(Math.abs(shortestAngleDelta(next, 1))).toBeLessThan(2);
  });
});
