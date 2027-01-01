import "react";

declare module "react" {
  // A style may set variables of our own, such as `--i`.
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
