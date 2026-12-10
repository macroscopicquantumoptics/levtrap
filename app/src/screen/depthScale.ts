/**
 * A sense of scale for the depth (#202): how deep is deep, in the same terms
 * as the start window's answer ("held firmly" from 10 k_BT, ask.ts).
 */

/** k_BT: below this the heat of the gas can knock the particle out. */
export const DEPTH_WEAK = 10;
/** k_BT: above this the trap holds through ordinary disturbances with a wide margin. */
export const DEPTH_DEEP = 100;

export type DepthScale = "weak" | "solid" | "deep";

export function depthScale(kT: number): DepthScale {
  return kT < DEPTH_WEAK ? "weak" : kT > DEPTH_DEEP ? "deep" : "solid";
}

export const DEPTH_SCALE_LABEL: Record<DepthScale, string> = { weak: "weak", solid: "solid", deep: "very deep" };

export const DEPTH_SCALE_HINT: Record<DepthScale, string> = {
  weak: `Weak: below ${DEPTH_WEAK} k_BT the heat of the gas can knock the particle out.`,
  solid: `Solid: between ${DEPTH_WEAK} and ${DEPTH_DEEP} k_BT, a gas molecule's kick is far too weak to knock it out.`,
  deep: `Very deep: above ${DEPTH_DEEP} k_BT, the trap holds with a wide margin.`,
};
