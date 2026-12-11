/**
 * Frame silhouettes traced from the owner's studio reference photos. The script that produced them
 * was retired with the fairing pass, so a re-trace starts from the old tool in git history rather
 * than from a command in this repo - until then these outlines are hand-kept data.
 *
 * Each d is the photo's outline (threshold, components, Moore-walk,
 * Douglas-Peucker) in trace-pixel space; the transform next to it maps that
 * space onto the rig: the rear axle onto x=86, the front onto x=244, the
 * tire contact line onto the ground. The wheels the rig draws are the ones
 * the reader picked, so rig.tsx masks the two wheel regions out of the
 * silhouette at runtime - archCut is the largest radius that mask must
 * clear, scaled into rig units.
 *
 * The e-moto used to have an entry here. It is painted from the hero's picture instead, because
 * a dirt bike is mostly gaps and an outline of it loses them - see `pictureSprung` in `rig.tsx`.
 */
export interface FrameTrace {
  /** Multi-subpath outline, closed, trace pixel space. */
  d: string;
  /** Rigid-ish mapping into rig space: X = sx*p.x + tx, Y = sy*p.y + ty. */
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  /** Rear and front wheel radii in rig units: the arch-cut floor. */
  rearR: number;
  frontR: number;
}

export const TRACES: Record<"fat-tire" | "minibike", FrameTrace> = {
  "fat-tire": {
    d: "M 215.0 18.0 L 217.0 18.0 L 219.0 26.0 L 231.0 36.0 L 235.0 46.0 L 233.0 68.0 L 222.0 84.0 L 226.0 87.0 L 239.0 86.0 L 256.0 89.0 L 274.0 98.0 L 247.0 93.0 L 231.0 95.0 L 228.0 98.0 L 234.0 113.0 L 237.0 115.0 L 250.0 111.0 L 262.0 111.0 L 277.0 115.0 L 296.0 129.0 L 305.0 145.0 L 307.0 152.0 L 307.0 169.0 L 304.0 179.0 L 297.0 191.0 L 289.0 199.0 L 275.0 207.0 L 269.0 210.0 L 261.0 208.0 L 244.0 207.0 L 235.0 209.0 L 228.0 206.0 L 231.0 203.0 L 237.0 203.0 L 237.0 201.0 L 226.0 200.0 L 213.0 202.0 L 215.0 198.0 L 219.0 196.0 L 235.0 196.0 L 219.0 184.0 L 213.0 176.0 L 207.0 161.0 L 207.0 141.0 L 210.0 132.0 L 218.0 119.0 L 228.0 110.0 L 220.0 96.0 L 216.0 93.0 L 202.0 111.0 L 209.0 91.0 L 215.0 86.0 L 214.0 82.0 L 202.0 94.0 L 174.0 134.0 L 166.0 139.0 L 158.0 140.0 L 149.0 152.0 L 151.0 159.0 L 153.0 161.0 L 158.0 161.0 L 157.0 166.0 L 141.0 167.0 L 142.0 162.0 L 146.0 160.0 L 143.0 153.0 L 113.0 166.0 L 120.0 172.0 L 126.0 184.0 L 121.0 191.0 L 123.0 197.0 L 185.0 197.0 L 157.0 201.0 L 127.0 199.0 L 113.0 203.0 L 112.0 208.0 L 109.0 205.0 L 116.0 200.0 L 114.0 198.0 L 112.0 200.0 L 98.0 199.0 L 80.0 202.0 L 93.0 205.0 L 90.0 209.0 L 80.0 205.0 L 36.0 207.0 L 40.0 204.0 L 34.0 200.0 L 43.0 198.0 L 31.0 192.0 L 21.0 183.0 L 13.0 170.0 L 10.0 160.0 L 11.0 139.0 L 20.0 121.0 L 35.0 108.0 L 48.0 103.0 L 66.0 102.0 L 84.0 108.0 L 84.0 98.0 L 99.0 110.0 L 102.0 103.0 L 108.0 99.0 L 111.0 101.0 L 111.0 97.0 L 113.0 96.0 L 101.0 91.0 L 89.0 82.0 L 84.0 86.0 L 65.0 76.0 L 63.0 74.0 L 65.0 70.0 L 61.0 67.0 L 55.0 69.0 L 51.0 61.0 L 54.0 57.0 L 52.0 55.0 L 53.0 52.0 L 56.0 49.0 L 60.0 49.0 L 84.0 57.0 L 148.0 61.0 L 151.0 64.0 L 153.0 73.0 L 164.0 74.0 L 174.0 62.0 L 169.0 60.0 L 166.0 50.0 L 181.0 45.0 L 185.0 39.0 L 193.0 35.0 L 196.0 39.0 L 203.0 37.0 L 207.0 32.0 L 199.0 28.0 L 202.0 25.0 L 199.0 18.0 L 202.0 14.0 L 213.0 15.0 L 215.0 10.0 Z M 181.0 73.0 L 191.0 73.0 L 190.0 81.0 L 193.0 83.0 L 198.0 74.0 L 207.0 74.0 L 210.0 83.0 L 200.0 93.0 L 191.0 87.0 L 176.0 87.0 L 149.0 123.0 L 147.0 130.0 L 141.0 128.0 L 143.0 118.0 L 180.0 74.0 Z M 121.0 137.0 L 125.0 137.0 L 123.0 149.0 L 126.0 156.0 L 136.0 163.0 L 113.0 173.0 L 110.0 170.0 L 110.0 151.0 L 107.0 141.0 L 120.0 138.0 Z M 109.0 177.0 L 117.0 187.0 L 114.0 194.0 L 117.0 196.0 L 116.0 205.0 L 97.0 206.0 L 101.0 205.0 L 103.0 203.0 L 102.0 201.0 L 92.0 204.0 L 83.0 204.0 L 96.0 195.0 L 108.0 178.0 Z M 215.0 37.0 L 226.0 45.0 L 232.0 53.0 L 230.0 65.0 L 228.0 69.0 L 224.0 71.0 L 220.0 71.0 L 219.0 66.0 L 227.0 67.0 L 229.0 65.0 L 229.0 55.0 L 227.0 53.0 L 219.0 54.0 L 216.0 59.0 L 209.0 57.0 L 208.0 53.0 L 216.0 38.0 Z M 111.0 84.0 L 132.0 87.0 L 122.0 92.0 L 122.0 95.0 L 127.0 99.0 L 125.0 98.0 L 124.0 101.0 L 119.0 100.0 L 102.0 90.0 L 104.0 86.0 L 110.0 85.0 Z M 280.0 138.0 L 285.0 145.0 L 277.0 151.0 L 272.0 152.0 L 270.0 150.0 L 265.0 153.0 L 265.0 151.0 L 279.0 139.0 Z M 143.0 99.0 L 148.0 102.0 L 141.0 111.0 L 132.0 107.0 L 132.0 105.0 L 134.0 106.0 L 138.0 101.0 L 142.0 100.0 Z",
    sx: 0.74528, sy: 0.74528, tx: 56.19, ty: 17.29,
    rearR: 26.8, frontR: 35.8,
  },
  "minibike": {
    d: "M 251.0 41.0 L 254.0 43.0 L 253.0 46.0 L 196.0 119.0 L 191.0 122.0 L 192.0 124.0 L 186.0 132.0 L 181.0 135.0 L 181.0 138.0 L 168.0 155.0 L 159.0 165.0 L 151.0 166.0 L 146.0 159.0 L 142.0 144.0 L 143.0 141.0 L 140.0 137.0 L 137.0 127.0 L 138.0 124.0 L 136.0 123.0 L 130.0 106.0 L 124.0 84.0 L 150.0 71.0 L 185.0 58.0 L 227.0 46.0 L 250.0 42.0 Z M 109.0 90.0 L 113.0 90.0 L 114.0 92.0 L 131.0 143.0 L 139.0 178.0 L 121.0 178.0 L 93.0 175.0 L 90.0 173.0 L 80.0 174.0 L 62.0 172.0 L 56.0 171.0 L 57.0 169.0 L 55.0 167.0 L 49.0 170.0 L 42.0 166.0 L 39.0 163.0 L 40.0 159.0 L 37.0 153.0 L 108.0 91.0 Z",
    sx: 0.78, sy: 0.78, tx: 35, ty: 35,
    rearR: 26, frontR: 26,
  },
};
