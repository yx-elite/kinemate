import { z } from "zod";

// The page may run its own program and nothing made on the spot. Zod tries that as soon as a shape
// is made, and Firefox then reports it, so `main.tsx` loads this file before every shape.
z.config({ jitless: true });
