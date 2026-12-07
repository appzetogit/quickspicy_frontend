/**
 * flutter_screenutil replacement (designSize 375 x 812, minTextAdapt: true).
 *
 *   16.w  → w(16)      16.h → h(16)      14.sp → sp(14)      12.r → r(12)
 *   1.sw  → sw()       1.sh → sh()
 */
import { Dimensions } from 'react-native';

const DESIGN_W = 375;
const DESIGN_H = 812;

function dims() {
  return Dimensions.get('window');
}

export const scaleWidth = () => dims().width / DESIGN_W;
export const scaleHeight = () => dims().height / DESIGN_H;
const scaleText = () => Math.min(scaleWidth(), scaleHeight());

export const w = (n: number) => n * scaleWidth();
export const h = (n: number) => n * scaleHeight();
export const sp = (n: number) => n * scaleText();
export const r = (n: number) => n * Math.min(scaleWidth(), scaleHeight());
/** Fraction of screen width / height (`0.5.sw`). */
export const sw = (f = 1) => dims().width * f;
export const sh = (f = 1) => dims().height * f;
