// Python that imports every module of the worker and the tool box, so a package one of them uses but
// the desktop app's private Python lacks fails with its name.
export const EVERY_MODULE = [
  "import importlib, pkgutil, kinemate_worker, kinemate_toolbox",
  "for p in (kinemate_worker, kinemate_toolbox):",
  "    for m in pkgutil.walk_packages(p.__path__, p.__name__ + '.'):",
  "        if not m.name.endswith('__main__'): importlib.import_module(m.name)",
].join("\n");
