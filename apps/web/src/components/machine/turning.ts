/** How fast one that goes round turns, in degrees a second: once round in 45 seconds, slow and calm. */
const SPEED = 8;
/** How fast it comes to that speed, and goes home: the share of the way it goes in a second, as rates. */
const [SETTLES, GOES_HOME] = [1.4, 5];

const share = (rate: number, seconds: number) => 1 - Math.exp(-rate * seconds);

/** Where a turning machine stands: how far round, in degrees, and how far the camera has stepped back, from 0 to 1, so no side of it is cut off. */
export type Turned = { yaw: number; back: number };

/**
 * How a machine turns by itself: slowly all the way round, always the same way.
 * `goHome` brings it back to its front the short way.
 */
export function turning() {
  let [yaw, back, speed] = [0, 0, 0];
  let home = false;
  const front = () => Math.round(yaw / 360) * 360;
  return {
    goHome: (on: boolean) => {
      home = on;
    },
    /** Whether it was sent home and is there. */
    isHome: () => home && Math.abs(yaw - front()) < 0.4 && back < 0.01,
    /** Goes on for `seconds`, and says where it stands. */
    step: (seconds: number): Turned => {
      if (home) {
        speed = 0;
        yaw += (front() - yaw) * share(GOES_HOME, seconds);
        back -= back * share(GOES_HOME, seconds);
      } else {
        speed += (SPEED - speed) * share(SETTLES, seconds);
        yaw += speed * seconds;
        back += (1 - back) * share(SETTLES, seconds);
      }
      return { yaw, back };
    },
  };
}
