"use client";

import { Lockup } from "@kinemate/design";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex flex-col items-center gap-4"
      >
        <h1>
          <Lockup theme="light" />
        </h1>
        <Button>It works</Button>
      </motion.div>
    </main>
  );
}
